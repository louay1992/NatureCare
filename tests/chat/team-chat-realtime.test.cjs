/* Team chat on Realtime (20261220100100_team_chat_realtime.sql, spec C1.2, 1.2a and 1.3 with both review resolutions).
   One small company on the real chain with the Realtime stub: team A (supervisor sup) with marketers m1 and m2, team B
   (supervisor supB) with m3, a sales manager, a captain, the administration and a signed-in stranger.
   - Who may receive and send Presence on team:<room>: exactly the two people the RPC lets into that room, always equal
     to "team_chat on that room succeeds" (parity), before and after a transfer, a relink, a supervisor change, a revoke,
     a deactivation, a role change and a banned supervisor. Nobody broadcasts on a team topic.
   - Signals: {kind,id,revision} only (no text, names or phones), one per message, one per read, a lane above ten, none
     on rollback or with signals off, access to the OLD room on every change that moves a room.
   - Sequence: commit-ordered per room, carried by every message and read mark; the delta read returns only what changed.
   Every policy case runs as `set role authenticated` (or anon) with the caller's claims, never as the owner. */
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {claims,seedSession}=require('../database-fixture.cjs');
const {company,id}=require('../goals-fixture.cjs');
const {REALTIME_STUB}=require('../realtime-stub.cjs');

let shared;
async function setup(){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 let stubbed=false;
 const c=await company('trt',db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await db.exec(REALTIME_STUB);}}});
 c.m1=await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 c.m2=await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 c.m3=await c.marketer('m3',id(63),id(73),'Dima','0933000073',c.teams.B,'supB');
 await c.raw("insert into auth.users(id,email,email_confirmed_at) values($1,'trt-stranger@test',now())",[id(79)]);
 await seedSession(db,id(79));
 c.stranger={email:'trt-stranger@test',uid:id(79)};
 return c;
}
const company1=async()=>{shared??=setup();return shared;};
after(async()=>{if(shared)await (await shared).db.close();});

const who=(c,w)=>typeof w==='string'?c.who(w):w;
// Runs fn as the caller with realtime.topic set, inside a transaction that is rolled back. w null = anon.
async function under(c,w,topic,fn){
 const db=c.db;
 await db.exec('reset role');
 await db.exec('begin');
 try{
  const p=w&&who(c,w);
  await db.query("select set_config('request.jwt.claims',$1,true)",[p?claims(p.email,p.uid):'']);
  await db.query("select set_config('realtime.topic',$1,true)",[topic??'']);
  await db.exec(`set local role ${p?'authenticated':'anon'}`);
  return await fn();
 }finally{await db.exec('rollback');}
}
const seed=async(c,topics)=>{
 await c.raw('delete from realtime.messages');
 for(const t of topics)for(const e of ['broadcast','presence'])
  await c.raw("insert into realtime.messages(topic,extension,payload,event,private) values($1,$2,'{}','changed',true)",[t,e]);
};
const tryInsert=(c,w,topic,extension)=>under(c,w,topic,async()=>{
 try{await c.db.query("insert into realtime.messages(topic,extension,payload,event,private) values($1,$2,'{}','x',true)",[topic,extension]);return true;}
 catch(e){return /row-level security/.test(e.message)?false:e.message;}
});
// What the caller may do on that topic: receive (select), Presence insert, broadcast insert.
async function rights(c,w,topic){
 await seed(c,[topic]);
 const receive=await under(c,w,topic,async()=>(await c.db.query('select count(*)::int n from realtime.messages where topic=$1',[topic])).rows[0].n>0);
 return {receive,presence:await tryInsert(c,w,topic,'presence'),broadcast:await tryInsert(c,w,topic,'broadcast')};
}
const allowed=(c,w,topic)=>under(c,w,topic,async()=>(await c.db.query('select public.live_topic_allowed() r')).rows[0].r);

// The RPC, as the apps call it. pair = [team, member] for a supervisor, [null, null] for the marketer herself.
const visit=w=>id(7100+(typeof w==='string'?w.length+w.charCodeAt(w.length-1):9));
async function chat(c,w,pair,args={}){
 const p=who(c,w);
 await c.db.exec('reset role;set role authenticated');
 await c.db.query("select set_config('request.jwt.claims',$1,false)",[claims(p.email,p.uid)]);
 const {thread=null,seen=null,body=null,key=null,after=undefined,receipts=null}=args;
 const sql=after===undefined
  ?'select team_chat(p_team=>$1,p_member=>$2,p_thread=>$3,p_visit=>$4,p_seen=>$5,p_body=>$6,p_key=>$7,p_receipts=>$8) r'
  :'select team_chat(p_team=>$1,p_member=>$2,p_thread=>$3,p_visit=>$4,p_seen=>$5,p_body=>$6,p_key=>$7,p_receipts=>$8,p_after=>$9) r';
 const params=[...pair,thread,visit(w),seen,body,key,receipts];
 if(after!==undefined)params.push(after);
 try{return (await c.db.query(sql,params)).rows[0].r;}finally{await c.db.exec('reset role');}
}
// A read answers the caller's current room (C1-R2): she is in `room` only when the page names it.
const opens=async(c,w,pair,room)=>{try{return (await chat(c,w,pair,{thread:room})).thread===room;}catch{return false;}};
// Parity: the dispatcher answers exactly what the RPC does on that room.
async function parity(c,w,pair,room){
 const a=await allowed(c,w,'team:'+room),o=await opens(c,w,pair,room);
 assert.equal(a,o,`parity for ${JSON.stringify(w)} on ${room}`);
 return a;
}
// Signals sent by fn (which commits its own work), as [topic,payload] in send order.
async function signals(c,fn){
 await exec(c,'delete from realtime.messages;delete from realtime.stub_sends');
 await fn();
 return (await c.raw('select m.topic,m.payload from realtime.messages m join realtime.stub_sends s on s.message=m.id order by s.n')).map(r=>[r.topic,r.payload]);
}
const exec=async(c,sql)=>{await c.db.exec('reset role');await c.db.exec(sql);};
const roomSeq=async(c,room)=>Number((await c.raw('select coalesce(max(seq),0) n from naturecare_private.team_room_seq where thread=$1',[room]))[0].n);

test('receive, Presence and broadcast on a team room: only the marketer and her supervisor, the dispatcher equals the RPC',async()=>{
 const c=await company1();
 const A=[c.teams.A,c.m1];
 const room=(await chat(c,'m1',[null,null])).thread;
 assert.match(room,/^[0-9a-f]{32}$/);
 const topic='team:'+room;
 const expected={m1:true,sup:true,m2:false,supB:false,m3:false,manager:false,deputy:false,cap1:false,admin:false};
 for(const [w,ok] of Object.entries(expected))
  assert.deepEqual(await rights(c,w,topic),{receive:ok,presence:ok,broadcast:false},w);
 assert.deepEqual(await rights(c,c.stranger,topic),{receive:false,presence:false,broadcast:false},'stranger');
 assert.deepEqual(await rights(c,null,topic),{receive:false,presence:false,broadcast:false},'anon');
 // Parity on the room for each party that can name it.
 assert.equal(await parity(c,'m1',[null,null],room),true);
 assert.equal(await parity(c,'sup',A,room),true);
 assert.equal(await parity(c,'supB',A,room),false);
 assert.equal(await parity(c,'m2',[null,null],room),false);
 assert.equal(await parity(c,'manager',A,room),false);
 // Malformed topics and the reserved group family: refused, never an error.
 for(const t of ['team:'+room.toUpperCase(),'team:'+room+':x','team:'+'0'.repeat(32),'team:','Team:'+room,
  'group:'+id(1)+':1','group:'+id(1)])
  for(const w of ['m1','sup',null])assert.deepEqual(await rights(c,w,t),{receive:false,presence:false,broadcast:false},`${w} ${t}`);
});

test('a manager acting as a team supervisor stays outside team chat (parity with the RPC, D6)',async()=>{
 const c=await company1();
 const room3=(await chat(c,'m3',[null,null])).thread;
 const mgr=c.who('manager');
 await c.raw(`insert into naturecare_private.sales_profiles(user_id,assigned_by) values($1,$2) on conflict do nothing`,[mgr.uid,c.who('admin').uid]).catch(()=>{});
 await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[mgr.uid,c.teams.B]);
 try{
  const managerRoom=(await c.raw(`select md5(concat_ws('/',t.id,t.supervisor_auth_id,m.id,m.auth_user_id,mp.id)) r from sales_teams t
   join marketer_memberships m on m.team_id=t.id join naturecare_private.membership_periods mp on mp.member_id=m.id and mp.ended_at is null
   where m.id=$1`,[c.m3]))[0].r;
  assert.equal(await parity(c,'manager',[c.teams.B,c.m3],managerRoom),false);
  assert.equal(await parity(c,'m3',[null,null],managerRoom),false,'the marketer cannot use the manager room either');
  assert.notEqual(managerRoom,room3);
 }finally{await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('supB').uid,c.teams.B]);}
 assert.equal(await parity(c,'m3',[null,null],room3),true,'restored');
});

test('signals carry only {kind,id,revision}: one per message, one per read, a lane above ten, none on rollback or when off',async()=>{
 const c=await company1();
 const A=[c.teams.A,c.m1];
 const room=(await chat(c,'m1',[null,null])).thread;
 const topic='team:'+room;
 const before=await roomSeq(c,room);
 let page;
 const sent=await signals(c,async()=>{page=await chat(c,'m1',[null,null],{thread:room,body:'مرحبا 0933000071 Lina',key:id(8001)});});
 const msg=page.messages.find(m=>m.key===id(8001));
 assert.ok(msg,'own message carries its client key');
 assert.equal(msg.seq,before+1);
 assert.equal(page.seq,before+1,'the page returns the room sequence');
 assert.equal(page.topic,topic);
 assert.deepEqual(sent,[[topic,{kind:'message',id:msg.id,revision:before+1}]]);
 // The supervisor sees no client key on the marketer's messages.
 const supPage=await chat(c,'sup',A,{thread:room});
 assert.ok(supPage.messages.every(m=>m.mine?true:m.key===null||m.key===undefined));
 // Three messages read in one call: three read signals with the same new revision.
 const ids=[];
 for(let i=0;i<3;i++)ids.push((await chat(c,'m1',[null,null],{thread:room,body:'رسالة '+i,key:id(8010+i)})).messages[0].id);
 const s0=await roomSeq(c,room);
 const read=await signals(c,()=>chat(c,'sup',A,{thread:room,seen:ids}));
 assert.deepEqual(read.map(r=>r[1]).sort((a,b)=>a.id.localeCompare(b.id)),ids.map(i=>({kind:'read',id:i,revision:s0+1})).sort((a,b)=>a.id.localeCompare(b.id)));
 assert.ok(read.every(r=>r[0]===topic));
 // Seen again: nothing changes, no signal, no new sequence.
 assert.deepEqual(await signals(c,()=>chat(c,'sup',A,{thread:room,seen:ids})),[]);
 assert.equal(await roomSeq(c,room),s0+1);
 // Eleven reads in one call: one lane signal.
 const many=[];
 for(let i=0;i<11;i++)many.push((await chat(c,'m1',[null,null],{thread:room,body:'دفعة '+i,key:id(8100+i)})).messages[0].id);
 const lane=await signals(c,()=>chat(c,'sup',A,{thread:room,seen:many}));
 assert.deepEqual(lane,[[topic,{kind:'read',id:null,revision:await roomSeq(c,room)}]]);
 // Rolled back: none. Off for the transaction: none, but the message and its sequence are stored.
 const p=c.who('m1');
 const call=`select set_config('request.jwt.claims','${claims(p.email,p.uid)}',true);set local role authenticated;
  select team_chat(p_team=>null,p_member=>null,p_thread=>'${room}',p_visit=>'${id(7999)}',p_body=>'x',p_key=>`;
 assert.deepEqual(await signals(c,()=>c.db.exec(`begin;${call}'${id(8200)}');rollback;`)),[]);
 assert.deepEqual(await signals(c,()=>c.db.exec(`begin;set local naturecare.realtime='off';${call}'${id(8201)}');commit;`)),[]);
 await c.db.exec('reset role');
 assert.equal(Number((await c.raw('select count(*) n from naturecare_private.team_messages where client_key=$1 and seq is not null',[id(8201)]))[0].n),1);
 // No payload anywhere carries text, a name or a phone.
 const all=(await c.raw('select payload from realtime.messages')).map(r=>r.payload);
 for(const pl of [...all,...sent.map(s=>s[1]),...read.map(s=>s[1])])assert.deepEqual(Object.keys(pl).sort(),['id','kind','revision']);
});

test('the sequence: commit-ordered per room, the delta read returns only newer messages and read marks, gaps repair',async()=>{
 const c=await company1();
 const A=[c.teams.A,c.m1];
 const first=await chat(c,'m1',[null,null]);
 const room=first.thread;
 const last=first.seq;
 assert.equal(typeof last,'number');
 const a=(await chat(c,'sup',A,{thread:room,body:'أولى',key:id(8300)})).messages[0];
 const b=(await chat(c,'m1',[null,null],{thread:room,body:'ثانية',key:id(8301)})).messages[0];
 assert.deepEqual([a.seq,b.seq],[last+1,last+2],'strictly increasing');
 // A client at `last` missed two signals (a gap): one delta read returns exactly those two.
 const delta=await chat(c,'m1',[null,null],{thread:room,after:last});
 assert.deepEqual(delta.messages.map(m=>m.id).sort(),[a.id,b.id].sort());
 assert.equal(delta.seq,last+2);
 assert.equal(delta.delta,true);
 // Nothing new: empty delta.
 assert.deepEqual((await chat(c,'m1',[null,null],{thread:room,after:last+2})).messages,[]);
 // A read mark is a change too: the read message comes back with its read flag.
 const r=await chat(c,'m1',[null,null],{thread:room,seen:[a.id]});
 assert.equal(r.seq,last+3,'own read returns the new sequence (the echo to ignore)');
 const d2=await chat(c,'sup',A,{thread:room,after:last+2,receipts:[a.id]});
 assert.deepEqual(d2.messages.map(m=>[m.id,m.read]),[[a.id,true]]);
 // The page also carries the per-family switch.
 assert.equal(d2.live.team,true);
 // The old call, by name without p_after, still returns the full page.
 const full=await chat(c,'m1',[null,null],{thread:room});
 assert.ok(full.messages.length>=2&&full.delta!==true);
 // More than 50 seen ids is refused.
 await assert.rejects(chat(c,'m1',[null,null],{thread:room,seen:Array.from({length:51},(_,i)=>id(9000+i))}));
});

test('the read-only statement is the locking statement of the supervisor workspace verbatim, without its lock clause',async()=>{
 const c=await company1();
 const m1=fs.readFileSync(path.join(__dirname,'../../supabase/migrations/20261215021000_supervisor_team_workspace.sql'),'utf8');
 const original=m1.match(/  select t\.id,t\.supervisor_auth_id[\s\S]*?for share of t,m,mp,mk,a;/)[0];
 const src=(await c.raw(`select string_agg(p.prosrc,E'\\n') s from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','naturecare_private') and p.proname in ('team_conversation','team_conversation_page')`))[0].s;
 const statements=src.match(/  select t\.id,t\.supervisor_auth_id[\s\S]*?;/g);
 assert.equal(statements.length,2,'one locking and one read-only statement');
 const locking=statements.find(s=>s.includes('for share'));
 const reading=statements.find(s=>!s.includes('for share'));
 assert.equal(locking,original);
 assert.equal(reading,original.replace(/\n  for share of t,m,mp,mk,a;$/,';'));
});

test('online is a 45-second lease in the RPC and in team_chat_leave',async()=>{
 const c=await company1();
 const A=[c.teams.A,c.m1];
 const room=(await chat(c,'m1',[null,null])).thread;
 const uid=c.who('m1').uid;
 await c.raw("update naturecare_private.team_chat_presence set seen_at=clock_timestamp()-interval '30 seconds' where actor=$1 and thread=$2",[uid,room]);
 assert.equal((await chat(c,'sup',A,{thread:room})).online,true,'30 s old: still online');
 await c.raw("update naturecare_private.team_chat_presence set seen_at=clock_timestamp()-interval '46 seconds' where actor=$1 and thread=$2",[uid,room]);
 assert.equal((await chat(c,'sup',A,{thread:room})).online,false,'46 s old: offline');
 const src=(await c.raw("select prosrc from pg_proc where proname='team_chat_leave'"))[0].prosrc;
 assert.match(src,/interval '45 seconds'/);
});

test('private pieces stay private: no grant on the sequence table, the room helpers, the hook or the switches',async()=>{
 const c=await company1();
 const fns=(await c.raw(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='naturecare_private' and (p.proname like 'team\\_room\\_%' or p.proname like 'team\\_rt\\_%'
   or p.proname in ('team_member_left','team_conversation_page','live_on'))`)).map(r=>r.f);
 for(const f of ['naturecare_private.team_room_of(uuid,uuid,uuid,uuid)','naturecare_private.team_room_allowed(text)',
  'naturecare_private.team_member_left(uuid,uuid)','naturecare_private.team_conversation_page(uuid,uuid,text,uuid,uuid[],text,uuid,bigint)'])
  assert.ok(fns.includes(f),f+' exists');
 for(const f of fns)for(const role of ['anon','authenticated','public'].filter(r=>r!=='public'))
  assert.equal((await c.raw('select has_function_privilege($1,$2,\'execute\') ok',[role,f]))[0].ok,false,`${role} ${f}`);
 for(const t of ['naturecare_private.team_room_seq','naturecare_private.live_switches'])
  for(const role of ['anon','authenticated'])
   assert.equal((await c.raw("select has_table_privilege($1,$2,'select') or has_table_privilege($1,$2,'insert') ok",[role,t]))[0].ok,false,`${role} ${t}`);
 await assert.rejects(c.call('m1','select count(*) from naturecare_private.team_room_seq'));
 // Only the two wrappers are callable from a policy.
 assert.deepEqual((await c.raw(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
  and p.proname like 'live\\_%' and has_function_privilege('authenticated',p.oid,'execute') order by 1`)).map(r=>r.proname),
  ['live_presence_allowed','live_topic_allowed']);
 // The C3 hook is called by the team-change triggers.
 const hooks=(await c.raw(`select count(*) n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='naturecare_private'
  and p.proname like 'team\\_rt\\_%' and p.prosrc like '%team_member_left%'`))[0].n;
 assert.ok(Number(hooks)>=2,'the membership and period triggers call the hook');
});

// The access changes. Each one sends `access` to the OLD room and leaves the dispatcher equal to the RPC.
test('a transfer moves the room: access to the old room, the old room closes, the new supervisor opens the new room',async()=>{
 const c=await company1();
 const mem=await c.marketer('t1',id(64),id(74),'Hala','0933000074',c.teams.A,'sup');
 const old=(await chat(c,'t1',[null,null])).thread;
 // The database path every transfer takes (the membership's team changes; its trigger ends and opens the periods).
 const got=await signals(c,()=>c.raw('update marketer_memberships set team_id=$1 where id=$2',[c.teams.B,mem]));
 assert.ok(got.some(([t,p])=>t==='team:'+old&&p.kind==='access'),'access to the old room');
 assert.ok(got.every(([,p])=>Object.keys(p).sort().join()==='id,kind,revision'));
 assert.equal(await parity(c,'t1',[null,null],old),false);
 assert.equal(await parity(c,'sup',[c.teams.A,mem],old),false);
 const fresh=(await chat(c,'t1',[null,null])).thread;
 assert.notEqual(fresh,old);
 assert.equal(await parity(c,'supB',[c.teams.B,mem],fresh),true);
 assert.equal(await parity(c,'sup',[c.teams.A,mem],fresh),false);
 assert.equal((await rights(c,'supB','team:'+old)).receive,false);
});

test('a relink to a new account: the old account loses the room, the new account gets a new room',async()=>{
 const c=await company1();
 const mem=await c.marketer('r1',id(65),id(75),'Huda','0933000075',c.teams.A,'sup');
 const old=(await chat(c,'r1',[null,null])).thread;
 const oldUser=c.who('r1');
 const fresh={email:'trt-relinked@test',uid:id(76)};
 await c.raw("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[fresh.uid,fresh.email]);
 await seedSession(c.db,fresh.uid);
 const got=await signals(c,()=>c.raw('update marketer_memberships set auth_user_id=$1 where id=$2',[fresh.uid,mem]));
 assert.deepEqual(got.filter(([,p])=>p.kind==='access').map(([t])=>t),['team:'+old]);
 assert.equal(await parity(c,oldUser,[null,null],old),false);
 assert.equal(await parity(c,'sup',[c.teams.A,mem],old),false);
 const room=(await chat(c,fresh,[null,null])).thread;
 assert.notEqual(room,old);
 assert.equal(await parity(c,fresh,[null,null],room),true);
 assert.equal(await parity(c,'sup',[c.teams.A,mem],room),true);
});

test('a revoked member gets an access signal on her room and can no longer join or read it',async()=>{
 const c=await company1();
 const mem=await c.marketer('v1',id(66),id(77),'Nour','0933000077',c.teams.A,'sup');
 const room=(await chat(c,'v1',[null,null])).thread;
 const all=await signals(c,()=>c.raw("update marketer_memberships set status='suspended' where id=$1",[mem]));
 // The console's home page counts memberships waiting for a supervisor, so it hears of a status change too.
 const got=all.filter(([topic])=>topic!=='console:home');
 assert.equal(got.length,1);
 assert.equal(got[0][0],'team:'+room);
 assert.equal(got[0][1].kind,'access');
 assert.equal(got[0][1].id,null);
 for(const [w,pair] of [['v1',[null,null]],['sup',[c.teams.A,mem]]]){
  assert.equal(await parity(c,w,pair,room),false,w);
  assert.deepEqual(await rights(c,w,'team:'+room),{receive:false,presence:false,broadcast:false},w);
 }
});

test('a deactivated marketer, a stopped team, a supervisor whose role changed and a banned supervisor all lose the room',async()=>{
 const c=await company1();
 const mem=await c.marketer('d1',id(67),id(78),'Rima','0933000078',c.teams.A,'sup');
 const room=(await chat(c,'d1',[null,null])).thread;
 const pair=[c.teams.A,mem];
 const check=async(label,on,off)=>{
  const got=await signals(c,()=>c.raw(on));
  try{
   assert.equal(await parity(c,'d1',[null,null],room),false,label+' marketer');
   assert.equal(await parity(c,'sup',pair,room),false,label+' supervisor');
   return got;
  }finally{await c.raw(off);}
 };
 const mk=(await c.raw('select marketer_id from marketer_memberships where id=$1',[mem]))[0].marketer_id;
 const s=c.who('sup').uid;
 const got1=await check('inactive marketer',`update marketers set active=false where id='${mk}'`,`update marketers set active=true where id='${mk}'`);
 assert.ok(got1.some(([t,p])=>t==='team:'+room&&p.kind==='access'));
 const got2=await check('stopped team',`update sales_teams set active=false where id='${c.teams.A}'`,`update sales_teams set active=true where id='${c.teams.A}'`);
 assert.ok(got2.some(([t,p])=>t==='team:'+room&&p.kind==='access'));
 const got3=await check('role changed',`update naturecare_private.staff_accounts set role='deputy' where user_id='${s}'`,
  `update naturecare_private.staff_accounts set role='supervisor' where user_id='${s}'`);
 assert.ok(got3.some(([t,p])=>t==='team:'+room&&p.kind==='access'));
 await check('banned supervisor',`update auth.users set banned_until=now()+interval '1 day' where id='${s}'`,`update auth.users set banned_until=null where id='${s}'`);
 assert.equal(await parity(c,'d1',[null,null],room),true,'restored');
});

test('a supervisor change: access to every old room, the old room closes for both, the new supervisor gets the new room',async()=>{
 const c=await company1();
 const mem=await c.marketer('s1',id(68),id(80),'Salma','0933000080',c.teams.A,'sup');
 const old=(await chat(c,'s1',[null,null])).thread;
 const got=await signals(c,()=>c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('supB').uid,c.teams.A]));
 try{
  assert.ok(got.some(([t,p])=>t==='team:'+old&&p.kind==='access'));
  assert.equal(await parity(c,'sup',[c.teams.A,mem],old),false);
  assert.equal(await parity(c,'supB',[c.teams.A,mem],old),false);
  // The client still holds the old room: its read (a delta after its last sequence, or the full page after `access`)
  // answers the new room and its topic, so the client rejoins there (rev 4, N7; review C1-R2).
  const moved=await chat(c,'s1',[null,null],{thread:old,after:0});
  assert.notEqual(moved.thread,old);
  assert.equal(moved.topic,'team:'+moved.thread);
  // Her sequence belongs to the old room: the new room comes as a full page, never as a delta after a foreign sequence.
  assert.equal(moved.delta,false);
  const page=await chat(c,'s1',[null,null],{thread:old});
  assert.equal(page.thread,moved.thread);
  const marks=await chat(c,'s1',[null,null],{thread:old,seen:[id(8999)]});
  assert.equal(marks.thread,moved.thread,'a read mark with the old room reads the new one and marks nothing there');
  // Only a room she was in (her presence row there) moves her: someone else's room stays refused, never "her own".
  await assert.rejects(chat(c,'m2',[null,null],{thread:old}),/المحادثة غير متاحة/);
  await assert.rejects(chat(c,'m2',[null,null],{thread:moved.thread,after:0}),/المحادثة غير متاحة/);
  // A send never lands in a room the sender did not see.
  await assert.rejects(chat(c,'s1',[null,null],{thread:old,body:'إلى الغرفة القديمة',key:id(8998)}),/المحادثة غير متاحة/);
  await assert.rejects(chat(c,'supB',[c.teams.A,mem],{thread:old,body:'x',key:id(8997)}),/المحادثة غير متاحة/);
  // The old supervisor's read is refused: the member is no longer hers.
  await assert.rejects(chat(c,'sup',[c.teams.A,mem],{thread:old}),/المحادثة غير متاحة/);
  const fresh=(await chat(c,'s1',[null,null])).thread;
  assert.equal(fresh,moved.thread);
  assert.equal(await parity(c,'supB',[c.teams.A,mem],fresh),true);
  assert.equal(await parity(c,'sup',[c.teams.A,mem],fresh),false);
 }finally{await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('sup').uid,c.teams.A]);}
});

test('a supervisor change on a 100-member team: access signals first and capped, the transaction stays cheap',async()=>{
 const c=await company1();
 await exec(c,`set session_replication_role=replica;
  insert into auth.users(id,email,email_confirmed_at)
   select ('00000000-0000-4000-9000-'||lpad(g::text,12,'0'))::uuid,'bulk'||g||'@trt.test',now() from generate_series(1,100) g;
  insert into marketers(id,name) select ('00000000-0000-4000-9100-'||lpad(g::text,12,'0'))::uuid,'b'||g from generate_series(1,100) g;
  insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id)
   select ('00000000-0000-4000-9200-'||lpad(g::text,12,'0'))::uuid,('00000000-0000-4000-9000-'||lpad(g::text,12,'0'))::uuid,
    '${c.teams.B}','b'||g,'09330'||lpad(g::text,5,'0'),'${c.province}','approved',('00000000-0000-4000-9100-'||lpad(g::text,12,'0'))::uuid
   from generate_series(1,100) g;
  insert into naturecare_private.membership_periods(member_id,team_id,started_at)
   select ('00000000-0000-4000-9200-'||lpad(g::text,12,'0'))::uuid,'${c.teams.B}',now()-interval '1 day' from generate_series(1,100) g;
  set session_replication_role=origin;`);
 await exec(c,'delete from realtime.messages;delete from realtime.stub_sends');
 const started=Date.now();
 await exec(c,`begin;update sales_teams set supervisor_auth_id='${c.who('sup').uid}' where id='${c.teams.B}';
  update sales_teams set supervisor_auth_id='${c.who('supB').uid}' where id='${c.teams.B}';commit;`);
 const ms=Date.now()-started;
 const per=await c.raw('select count(*)::int n from realtime.stub_sends group by txid');
 assert.ok(per.every(r=>r.n<=50),'at most 50 access signals in one transaction: '+JSON.stringify(per));
 const kinds=(await c.raw("select distinct payload->>'kind' k from realtime.messages")).map(r=>r.k);
 assert.deepEqual(kinds,['access']);
 console.log(`# 100-member supervisor change (two updates, one transaction): ${ms} ms, sends ${JSON.stringify(per.map(r=>r.n))}`);
 // The supervisor's join on one of 100 rooms is one set-based query.
 const anyRoom=(await c.raw(`select md5(concat_ws('/',t.id,t.supervisor_auth_id,m.id,m.auth_user_id,mp.id)) r from sales_teams t
  join marketer_memberships m on m.team_id=t.id join naturecare_private.membership_periods mp on mp.member_id=m.id and mp.ended_at is null
  where t.id=$1 limit 1`,[c.teams.B]))[0].r;
 // The bulk members have no session, so only the supervisor side is checked here.
 const t0=Date.now();
 assert.equal(await allowed(c,'supB','team:'+anyRoom),true);
 console.log(`# supervisor join check on a 101-member team: ${Date.now()-t0} ms`);
});
