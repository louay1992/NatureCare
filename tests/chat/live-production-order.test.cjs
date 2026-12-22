/* The six Realtime migrations on a company built in production's real order (owner, 21 December 2026): the chain up to
   the order review of #521 (20261221234500, after the NatureCare AI files up to 20261221023000, NatureCare AI on the web
   20261221120500 and the daily initiative of #512, 20261221135500 and 20261221135600) without the six, a migration
   journal like Supabase's, then the six through the guarded scripts of scripts/realtime-production-apply.cjs. On that database:
   - each signal family stops without a build or a rollback, while the apps' polling reads still answer:
     team chat and the seller's Express through naturecare_private.live_switches (team=false, seller=false), which
     never touches the captains; every family, captains included, through naturecare.realtime='off' for one transaction
     (`set local`) or for a whole session (the same setting as a role or database default); off means no realtime.send()
     and no live_flush marker row;
   - between those switches and a rollback, the trigger switches of scripts/realtime-production-apply.cjs --rollback:
     the captains' 18 captain_rt_* triggers disabled stop every captain send (team chat and the seller go on), and the
     four access_revoked triggers disabled queue no push to send-push; switched on again, every trigger is as before and
     sends again;
   - the guarded rollback scripts (the rollback files of docs/verification inside the generator's guard) run in reverse
     order (team chat, the access_revoked push, the captain channels) and give back exactly the schema production has
     today, NatureCare AI included. The team chat script removes its four journal rows (an owner decision); the other
     two leave theirs (20261220090000 and 20261220093000), so the production checker still accepts the journal but it
     names two migrations whose objects are gone. */
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {company,id}=require('../goals-fixture.cjs');
const {REALTIME_STUB}=require('../realtime-stub.cjs');
const {sourceMigrationFiles,migrationDirectory,productionMigrationPlan}=require('../../scripts/production-ads-plan.cjs');
const {productionReleaseState}=require('../../scripts/production-owner-access-plan.cjs');
const {realtimeRollout,applyScripts,rollbackScripts,killSwitchScripts}=require('../../scripts/realtime-production-apply.cjs');

const root=path.join(__dirname,'../..');
const {latest,migrations}=realtimeRollout();
const six=migrations.map(m=>m.file);
const files=sourceMigrationFiles.filter(f=>f.slice(0,14)<=latest);
const productionBase=files.filter(f=>!six.includes(f));
const plan=productionMigrationPlan(files);
const items=[{product_id:id(1),qty:2,profit:10}];
const ARGS='p_team=>$1,p_member=>$2,p_thread=>$3,p_visit=>$4,p_seen=>$5,p_body=>$6,p_key=>$7,p_receipts=>$8';
const accepted={adsState:'applied',ownerAccessState:'applied'};

const schema=async db=>{
 const q=async s=>(await db.query(s)).rows;
 const own="n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg\\_%'";
 return {
  functions:await q(`select n.nspname s,p.proname n,pg_get_function_identity_arguments(p.oid) a,md5(p.prosrc) b,p.prosecdef d,
   p.proconfig c,p.provolatile v,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${own} order by 1,2,3`),
  triggers:await q(`select c.oid::regclass::text t,g.tgname n,pg_get_triggerdef(g.oid) d,g.tgenabled e from pg_trigger g
   join pg_class c on c.oid=g.tgrelid where not g.tgisinternal order by 1,2`),
  policies:await q('select schemaname,tablename,policyname,permissive,roles::text,cmd,qual,with_check from pg_policies order by 1,2,3'),
  columns:await q(`select table_schema,table_name,column_name,data_type,is_nullable,column_default from information_schema.columns
   where table_schema not in ('pg_catalog','information_schema') and table_schema<>'supabase_migrations' order by 1,2,3`),
  indexes:await q(`select schemaname,tablename,indexname,indexdef from pg_indexes where schemaname not in ('pg_catalog','information_schema') order by 1,2,3`),
  tables:await q(`select n.nspname,c.relname,c.relkind,c.relrowsecurity,c.relpersistence,c.relacl::text from pg_class c
   join pg_namespace n on n.oid=c.relnamespace where ${own} and c.relkind in ('r','p','v','m','S') order by 1,2`),
 };
};
const journal=async c=>(await c.raw('select version,name from supabase_migrations.schema_migrations order by version'));

let shared;
async function setup(){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const seen=[];
 let stubbed=false;
 const c=await company('lpo',db,{migrationFiles:productionBase,beforeMigration:async f=>{
  seen.push(f);
  if(!stubbed){stubbed=true;await db.exec(REALTIME_STUB);}
 }});
 c.seen=seen;
 await db.exec(`reset role;create schema supabase_migrations;
  create table supabase_migrations.schema_migrations(version text primary key,statements text[],name text)`);
 for(const f of productionBase)await db.query('insert into supabase_migrations.schema_migrations(version,name,statements) values($1,$2,$3)',
  [f.slice(0,14),f.slice(15,-4),[fs.readFileSync(path.join(migrationDirectory,f),'utf8')]]);
 // A fixed local time of day, as tests/express.test.cjs does, so the run does not depend on the clock.
 await c.raw("create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 12:00' $$");
 c.today=await schema(db);
 c.todayJournal=await journal(c);
 for(const s of applyScripts()){await db.exec('reset role');await db.exec(s.sql);}
 c.m1=await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.raw('update commerce_settings set availability_gate=true');
 await c.call('admin','select express_admin($1,$2)',['save',{area:c.area,enabled:true,starts:0,closes:1440,capacity:20}]);
 await c.call('cap1','select express_captain($1,$2)',['shift',{areas:[c.area],minutes:600}]);
 await c.raw("update naturecare_private.express_shift set until_at=now()+interval '10 hours'");
 return c;
}
const company1=async()=>{shared??=setup();return shared;};
after(async()=>{if(shared)await (await shared).db.close();});

const chat=(c,role,args)=>c.call(role,`select team_chat(${ARGS}) r`,args);
const marketer=(thread,{body=null,key=null}={})=>[null,null,thread,id(7101),[],body,key,null];
const supervisor=(c,thread)=>[c.teams.A,c.members.m1,thread,id(7102),[],null,null,null];
async function express(c,n){
 await c.as('m1');
 const q=await c.one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,JSON.stringify(items),'{}']);
 const policy=(await c.one('select express_areas()'))[c.area];
 return c.one('select express_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,false,$8::jsonb)',[id(n),q.revision,c.province,c.area,
  JSON.stringify({name:'Adel',phone:'0933'+String(n).padStart(6,'0'),address:'Mazza street 1',note:''}),JSON.stringify(items),
  JSON.stringify({payer:'regular',extra:0,method:'seller',updated:policy.updated,total:q.total}),'{}']);
}
// What one write sent, by family, and how many live_flush marker rows its transaction held before commit. `mute` is
// 'local' (set local in the write's transaction) or null; the write runs as `role` with the caller's claims.
async function sent(c,{role=null,sql,args=[],mute=null}){
 const db=c.db;
 await db.exec('reset role;delete from realtime.messages;delete from realtime.stub_sends');
 await db.exec('begin');
 try{
  if(mute==='local')await db.exec("set local naturecare.realtime='off'");
  if(role)await c.as(role);
  await db.query(sql,args);
  await db.exec('reset role');
  const markers=(await db.query('select count(*)::int n from naturecare_private.live_flush')).rows[0].n;
  await db.exec('commit');
  const rows=(await db.query(`select split_part(m.topic,':',1) family,count(*)::int n from realtime.stub_sends s
   join realtime.messages m on m.id=s.message group by 1 order by 1`)).rows;
  return {markers,families:Object.fromEntries(rows.map(r=>[r.family,r.n]))};
 }catch(e){await db.exec('rollback').catch(()=>{});await db.exec('reset role');throw e;}
}

test('the company runs on production\'s chain without the six, then the guarded scripts add them in order',async()=>{
 const c=await company1();
 assert.deepEqual(c.seen,productionBase,'the chain stops at NatureCare AI without the six Realtime files');
 assert.ok(!c.today.functions.some(f=>f.n==='captain_live_digest'||f.n==='live_enqueue'),'none of the six before the scripts');
 assert.equal(c.todayJournal.at(-1).version,latest);
 assert.deepEqual(c.todayJournal.slice(-4).map(r=>r.version),['20261221120500','20261221135500','20261221135600','20261221234500'],'production\'s last four');
 const rows=await journal(c);
 assert.deepEqual(rows.filter(r=>migrations.some(m=>m.version===r.version)),migrations.map(({version,name})=>({version,name})));
 assert.deepEqual(productionReleaseState(rows,plan),accepted);
 assert.deepEqual((await c.raw("select policyname from pg_policies where schemaname='realtime' order by 1")).map(r=>r.policyname),
  ['captain_live_receive','live_no_client_broadcast','live_receive_only_allowed','nc_live_presence','nc_live_receive']);
});

test('each family stops without a build while the polling reads answer; the family switches never touch the captains',async()=>{
 const c=await company1();
 const thread=(await chat(c,'m1',marketer(null))).thread;
 const say=(n,mute)=>({role:'m1',sql:`select team_chat(${ARGS})`,args:marketer(thread,{body:'رسالة '+n,key:id(9100+n)}),mute});
 const x=await express(c,801);
 const touch=n=>({sql:`update naturecare_private.express_contract set readiness='${n%2?'now':'later'}' where id='${x}'`});
 const plain=await c.place('m1',id(802),items);
 assert.equal(await c.count('select count(*) n from orders where id=$1 and captain_id is not null',[plain]),1,'the order is the captain\'s');
 // An order write the captain is signalled for (the captain-family path of tests/captain-realtime-rollback.test.cjs).
 const move=n=>({sql:`update public.orders set note='captain ${n}' where id='${plain}'`});

 // On: each family signals, through the outbox where it uses one.
 const on=await sent(c,say(1));
 assert.ok(on.families.team>=1&&on.markers===1,'team chat signals through the outbox');
 assert.equal((await sent(c,touch(1))).families.seller,1,'the seller signals');
 assert.ok((await sent(c,move(1))).families.captain>=1,'the captain signals');

 // team=false: no team send and no marker; the supervisor still reads the message and is told to poll.
 await c.raw('update naturecare_private.live_switches set team=false');
 try{
  assert.deepEqual(await sent(c,say(2)),{markers:0,families:{}});
  const page=await chat(c,'sup',supervisor(c,thread));
  assert.ok(page.messages.some(m=>m.body==='رسالة 2'),'the polling read has the message');
  assert.equal(page.live.team,false);
  assert.ok((await sent(c,touch(2))).families.seller===1,'the seller family is not touched');
  assert.ok((await sent(c,move(2))).families.captain>=1,'the captains are not touched');
 }finally{await c.raw('update naturecare_private.live_switches set team=true');}

 // seller=false: no seller send and no marker; express_my_order still answers and tells the app to poll.
 await c.raw('update naturecare_private.live_switches set seller=false');
 try{
  // The contract's own captain signal (captain_rt_express) is the captain family's and goes on.
  const off=await sent(c,touch(3));
  assert.equal(off.markers,0);
  assert.deepEqual(Object.keys(off.families).filter(f=>f!=='captain'),[]);
  const mine=await c.call('m1','select express_my_order($1)',[x]);
  assert.equal(typeof mine.phase,'string');
  assert.equal(mine.live.seller,false);
  assert.ok((await sent(c,move(3))).families.captain>=1,'the captains are not touched');
 }finally{await c.raw('update naturecare_private.live_switches set seller=true');}

 // naturecare.realtime='off' for one transaction: nothing from any family, captains included.
 for(const write of [say(3,'local'),{...touch(4),mute:'local'},{...move(4),mute:'local'}]){
  assert.deepEqual(await sent(c,write),{markers:0,families:{}},write.sql);
 }
 // For the whole session, which is how a role or database default of the same setting reaches every transaction.
 await c.raw("set naturecare.realtime='off'");
 try{
  for(const write of [say(4),touch(5),move(5)])assert.deepEqual(await sent(c,write),{markers:0,families:{}},write.sql);
 }finally{await c.raw('reset naturecare.realtime');}
 // The captain's polling reads answer while he is muted, and every family signals again once the setting is gone.
 const digest=await c.call('cap1','select captain_live_digest()');
 assert.equal(digest.allowed,true);
 assert.ok(digest.orders.open>=1);
 const since=await c.call('cap1','select captain_orders_since(null)');
 assert.ok(since.rows.some(r=>r.id===plain),'the delta read has the muted change');
 assert.ok((await sent(c,say(5))).families.team>=1);
 assert.equal((await sent(c,touch(6))).families.seller,1);
 assert.ok((await sent(c,move(6))).families.captain>=1);
});

test('the captain and access_revoked trigger switches stop their sends and come back exactly as they were',async()=>{
 const c=await company1();
 const kill=killSwitchScripts();
 assert.deepEqual(Object.keys(kill),['kill-captain-off','kill-captain-on','kill-access-revoked-off','kill-access-revoked-on']);
 for(const sql of Object.values(kill))assert.ok(/^begin;$/m.test(sql)&&sql.includes("set local lock_timeout = '3s';")&&sql.endsWith('commit;\n'));
 const triggers=like=>c.raw(`select quote_ident(n.nspname)||'.'||quote_ident(r.relname) t,g.tgname,g.tgenabled from pg_trigger g
  join pg_class r on r.oid=g.tgrelid join pg_namespace n on n.oid=r.relnamespace where not g.tgisinternal and g.tgname like $1 order by 1,2`,[like]);
 const captains=await triggers('captain\\_rt\\_%');
 assert.equal(captains.length,18);
 assert.ok(captains.every(r=>r.tgenabled==='O'));
 for(const r of captains)assert.ok(kill['kill-captain-off'].includes(`alter table ${r.t} disable trigger ${r.tgname};`),r.tgname);
 const revoked=(await triggers('nc\\_%access\\_revoked')).filter(r=>r.tgname!=='nc_reset_access_signal');
 assert.equal(revoked.length,4);
 for(const r of revoked)assert.ok(kill['kill-access-revoked-off'].includes(`alter table ${r.t} disable trigger ${r.tgname};`),r.tgname);
 const all=()=>c.raw("select tgrelid::regclass::text t,tgname,tgenabled from pg_trigger where not tgisinternal order by 1,2");
 const before=await all();

 const thread=(await chat(c,'m1',marketer(null))).thread;
 const say=n=>({role:'m1',sql:`select team_chat(${ARGS})`,args:marketer(thread,{body:'مفتاح '+n,key:id(9300+n)})});
 const x=await express(c,803);
 const touch=n=>({sql:`update naturecare_private.express_contract set readiness='${n%2?'now':'later'}' where id='${x}'`});
 const plain=await c.place('m1',id(804),items);
 const move=n=>({sql:`update public.orders set note='switch ${n}' where id='${plain}'`});

 // Captains off: no captain send from any of their tables; team chat and the seller go on; the reads answer.
 await c.db.exec('reset role;'+kill['kill-captain-off']);
 try{
  assert.ok((await triggers('captain\\_rt\\_%')).every(r=>r.tgenabled==='D'));
  assert.deepEqual(await sent(c,move(1)),{markers:0,families:{}});
  const seller=await sent(c,touch(1));
  assert.deepEqual(seller.families,{seller:1},'the seller signals, the contract\'s captain signal does not');
  assert.ok((await sent(c,say(1))).families.team>=1);
  assert.equal((await c.call('cap1','select captain_live_digest()')).allowed,true);
  assert.ok((await c.call('cap1','select captain_orders_since(null)')).rows.some(r=>r.id===plain));
 }finally{await c.db.exec('reset role;'+kill['kill-captain-on']);}
 assert.deepEqual(await all(),before,'every trigger as before');
 assert.ok((await sent(c,move(2))).families.captain>=1,'the captains signal again');

 // access_revoked off: a suspended membership queues nothing; on again, it queues the push.
 const member=await c.marketer('m9',id(69),id(79),'Huda','0933000079',c.teams.B,'supB');
 const uid=c.who('m9').uid;
 await c.raw("insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value");
 await c.raw("select native_device_action($1::uuid,'marketer',$2,'bind',$3,$4)",[id(91),'b'.repeat(64),'fcm-'+id(91),uid]);
 await c.raw('update native_push_devices set access_signal=true where installation_id=$1',[id(91)]);
 const pushes=async()=>(await c.raw("select payload from net.calls where payload->>'kind'='access_revoked'")).length;
 const suspend=async()=>{const n=await pushes();await c.raw("update marketer_memberships set status='suspended' where id=$1",[member]);
  const queued=await pushes()-n;await c.raw("update marketer_memberships set status='approved' where id=$1",[member]);return queued;};
 assert.equal(await suspend(),1,'the push is queued while the triggers are on');
 await c.db.exec('reset role;'+kill['kill-access-revoked-off']);
 try{
  assert.ok((await triggers('nc\\_%access\\_revoked')).filter(r=>r.tgname!=='nc_reset_access_signal').every(r=>r.tgenabled==='D'));
  assert.equal(await suspend(),0,'nothing queued while they are off');
 }finally{await c.db.exec('reset role;'+kill['kill-access-revoked-on']);}
 assert.deepEqual(await all(),before,'every trigger as before');
 assert.equal(await suspend(),1,'queued again');
});

test('the guarded rollback scripts run in reverse order and give back production\'s schema of today, NatureCare AI included',async()=>{
 const c=await company1();
 const thread=(await chat(c,'m1',marketer(null))).thread;
 await chat(c,'m1',marketer(thread,{body:'قبل التراجع',key:id(9200)}));
 const [team,access,captain]=rollbackScripts();
 const run=s=>c.db.exec('reset role;'+s.sql);

 await run(team);
 const versions=rows=>rows.map(r=>r.version).filter(v=>migrations.some(m=>m.version===v));
 assert.deepEqual(versions(await journal(c)),['20261220090000','20261220093000'],'the team chat script removes its four rows');
 assert.deepEqual(productionReleaseState(await journal(c),plan),accepted);
 await run(access);
 await run(captain);

 const rolled=await schema(c.db);
 for(const part of Object.keys(c.today))assert.deepEqual(rolled[part],c.today[part],part);
 const rows=await journal(c);
 assert.deepEqual(versions(rows),['20261220090000','20261220093000'],'the access_revoked and captain scripts leave their rows');
 assert.deepEqual(rows.filter(r=>!migrations.some(m=>m.version===r.version)),c.todayJournal,'nothing else in the journal moved');
 assert.deepEqual(productionReleaseState(rows,plan),accepted);

 // The apps' earlier reads still answer, and nothing is signalled.
 await c.db.exec('reset role;delete from realtime.messages;delete from realtime.stub_sends');
 const page=await chat(c,'m1',marketer(thread,{body:'بعد التراجع',key:id(9201)}));
 assert.ok(page.messages.some(m=>m.body==='قبل التراجع')&&page.messages.some(m=>m.body==='بعد التراجع'));
 assert.ok(await c.count('select count(*) n from orders')>=1);
 assert.ok(Number(await c.call('cap1','select count(*) from orders'))>=1,'the captain reads his orders as before');
 assert.equal(await c.count('select count(*) n from realtime.stub_sends'),0);
});
