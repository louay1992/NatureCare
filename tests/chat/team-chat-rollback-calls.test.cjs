/* The rollback keeps the old calls working (docs/verification/team-chat-realtime-rollback.sql, spec C1.2f and C1.6).
   One small company on the real chain with C1 and the Realtime stub writes chat messages and an Express order while
   C1 is on; then the rollback script runs on that same database. After it:
   - the marketer and her supervisor still read, send and mark read through team_chat called by name exactly as the
     apps before C1 called it, and every message written while C1 was on is still there;
   - a call with p_after is refused as an unknown function, which is what sends a new app to its legacy 6 s polling;
   - express_my_order and express_areas answer as before C1 (no next_change_at, safety_s or live);
   - nothing is signalled any more and no C1 function, table or trigger is left;
   - the four C1 versions leave supabase_migrations.schema_migrations (where it exists), and nothing older does. */
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {company,id}=require('../goals-fixture.cjs');
const {REALTIME_STUB}=require('../realtime-stub.cjs');

const root=path.join(__dirname,'../..');
const items=[{product_id:id(1),qty:2,profit:10}];
const ARGS='p_team=>$1,p_member=>$2,p_thread=>$3,p_visit=>$4,p_seen=>$5,p_body=>$6,p_key=>$7,p_receipts=>$8';
let shared;
async function setup(){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 let stubbed=false;
 const c=await company('trb',db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await db.exec(REALTIME_STUB);}}});
 c.m1=await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.raw("create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 12:00' $$");
 await c.raw('update commerce_settings set availability_gate=true');
 await c.call('admin','select express_admin($1,$2)',['save',{area:c.area,enabled:true,starts:0,closes:1440,capacity:20}]);
 await c.call('cap1','select express_captain($1,$2)',['shift',{areas:[c.area],minutes:600}]);
 await c.raw("update naturecare_private.express_shift set until_at=now()+interval '10 hours'");
 return c;
}
const company1=async()=>{shared??=setup();return shared;};
after(async()=>{if(shared)await (await shared).db.close();});

// team_chat as the apps call it: by name, the marketer with no team or member, the supervisor with both.
const chat=(c,role,args,extra='')=>c.call(role,`select team_chat(${ARGS}${extra}) r`,args);
const marketer=(thread,{seen=[],body=null,key=null}={})=>[null,null,thread,id(7101),seen,body,key,null];
const supervisor=(c,thread,{seen=[],body=null,key=null}={})=>[c.teams.A,c.members.m1,thread,id(7102),seen,body,key,null];

async function express(c,n){
 await c.as('m1');
 const q=await c.one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,JSON.stringify(items),'{}']);
 const policy=(await c.one('select express_areas()'))[c.area];
 return c.one('select express_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,false,$8::jsonb)',[id(n),q.revision,c.province,c.area,
  JSON.stringify({name:'Adel',phone:'0933'+String(n).padStart(6,'0'),address:'Mazza street 1',note:''}),JSON.stringify(items),
  JSON.stringify({payer:'profit',extra:7,method:'seller',updated:policy.updated,total:q.total}),'{}']);
}

test('after the rollback the old calls still work on data written while C1 was on, and the new argument is gone',async()=>{
 const c=await company1();
 // While C1 is on: a conversation with sequence numbers and a delta read, and an Express order with its next change.
 const opened=await chat(c,'m1',marketer(null));
 const thread=opened.thread;
 await chat(c,'m1',marketer(thread,{body:'مرحبا من المسوّقة',key:id(9001)}));
 const reply=await chat(c,'sup',supervisor(c,thread,{body:'أهلاً من المشرفة',key:id(9002)}));
 assert.equal(typeof reply.seq,'number','C1 is on: pages carry the room sequence');
 const delta=await chat(c,'m1',[...marketer(thread),reply.seq-1],',p_after=>$9');
 assert.equal(delta.delta,true);
 const order=await express(c,801);
 assert.ok('next_change_at' in await c.call('m1','select express_my_order($1)',[order]),'C1 is on: express_my_order has its next change');
 const before=await c.count('select count(*) n from naturecare_private.team_messages');

 // The migration ledger as Supabase keeps it, with the four C1 versions and an older one.
 const C1=['20261220100000','20261220100100','20261220100200','20261220100300'];
 await c.db.exec('reset role');
 await c.db.exec(`create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,statements text[],name text);
  insert into supabase_migrations.schema_migrations(version) values ${[...C1,'20261220090000'].map(v=>`('${v}')`).join(',')}`);
 // The console's signals (20261225130000, then 20261224040000) are built on C1, so their rollbacks come first.
 await c.db.exec(fs.readFileSync(path.join(root,'docs/verification/console-stock-rollback.sql'),'utf8'));
 await c.db.exec(fs.readFileSync(path.join(root,'docs/verification/console-realtime-rollback.sql'),'utf8'));
 await c.db.exec(fs.readFileSync(path.join(root,'docs/verification/team-chat-realtime-rollback.sql'),'utf8'));
 await c.raw('delete from realtime.messages');
 assert.deepEqual((await c.raw('select version from supabase_migrations.schema_migrations order by 1')).map(r=>r.version),['20261220090000'],
  'the four C1 versions leave the ledger, so the md5 guard sees the database as before C1; older ones stay');

 // Old calls, by name, as the apps before C1 make them.
 const page=await chat(c,'m1',marketer(thread));
 assert.equal(page.thread,thread,'the same room');
 assert.deepEqual(page.messages.map(m=>m.body).sort(),['أهلاً من المشرفة','مرحبا من المسوّقة'].sort(),'messages written while C1 was on are kept');
 assert.ok(!('seq' in page)&&!('topic' in page)&&!('delta' in page),'the page has its old shape');
 assert.ok(page.messages.every(m=>!('seq' in m)&&!('key' in m)));
 const peer=page.messages.find(m=>!m.mine);
 await chat(c,'m1',marketer(thread,{seen:[peer.id],body:'رسالة بعد التراجع',key:id(9003)}));
 const seen=await chat(c,'sup',supervisor(c,thread));
 assert.equal(seen.messages.length,3,'a send after the rollback reaches the supervisor');
 assert.equal(seen.messages.find(m=>m.id===peer.id).read,true,'and her read mark too');
 assert.equal(await c.count('select count(*) n from naturecare_private.team_messages'),before+1);
 await c.call('m1','select team_chat_leave($1,$2)',[thread,id(7101)]);

 // A new app asks with p_after: an unknown function (PostgREST answers PGRST202), so it falls back to legacy polling.
 await assert.rejects(chat(c,'m1',[...marketer(thread),0],',p_after=>$9'),/function .*team_chat.* does not exist/);

 // Express reads as before C1.
 const mine=await c.call('m1','select express_my_order($1)',[order]);
 assert.equal(typeof mine.phase,'string','the order is still read');
 for(const key of ['next_change_at','safety_s','live'])assert.ok(!(key in mine),'express_my_order without '+key);
 const areas=await c.call('m1','select express_areas()');
 assert.ok(c.area in areas&&!('next_change_at' in areas),'express_areas without next_change_at');

 // Nothing signalled, nothing of C1 left.
 assert.equal(await c.count('select count(*) n from realtime.messages'),0,'no signal after the rollback');
 assert.equal(await c.count(`select count(*) n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
  where s.nspname in ('public','naturecare_private') and (p.proname like 'live\\_%' or p.proname like 'team\\_room\\_%'
   or p.proname like 'team\\_rt\\_%' or p.proname like 'seller\\_rt\\_%')`),0);
 assert.equal(await c.count(`select count(*) n from pg_trigger where not tgisinternal and (tgname like 'team\\_rt\\_%' or tgname like 'seller\\_rt\\_%' or tgname like 'live\\_%')`),0);
});
