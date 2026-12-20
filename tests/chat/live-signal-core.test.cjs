/* The shared Realtime signal core (20261220100000_live_signal_core.sql, spec 1.1, 1.2 and 1.9 with both review
   resolutions): a per-transaction outbox flushed once at commit (access signals first with their own cap of 50, then at
   most 20 others, deduped and coalesced into lane signals), two parameterless public wrappers that are the only thing
   the realtime.messages policies call, and exactly five policies on realtime.messages after the whole chain, the
   captain's own receive policy included. PGlite has no realtime schema, so tests/realtime-stub.cjs adds a stub of
   realtime.messages, realtime.topic() and realtime.send() that also records every send with its transaction.
   Every policy case runs as `set role authenticated` (or anon) with claims, never as the owner. */
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,seedAccount,userId}=require('../database-fixture.cjs');
const {bootstrapRealtime}=require('../realtime-stub.cjs');
const {as,canReceive,canSend,sends,signalled}=require('../realtime-helpers.cjs');

const W=id(9401),CAP=id(9402),OTHER_CAP=id(9403);
const people={seller:'live-seller@example.test',other:'live-other@example.test',captain:'live-captain@example.test',
 captain2:'live-captain2@example.test'};
const uuid=n=>id(9500+n);
const room='0123456789abcdef0123456789abcdef';

let shared;
async function database(){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 await bootstrapRealtime(db);
 for(const email of Object.values(people))await seedAccount(db,email);
 await db.exec(`set session_replication_role=replica;
  insert into public.warehouses(id,name) values('${W}','live');
  insert into public.captains(id,name,email,auth_user_id,active,warehouse_id) values
   ('${CAP}','c','${people.captain}','${userId(people.captain)}',true,'${W}'),
   ('${OTHER_CAP}','d','${people.captain2}','${userId(people.captain2)}',true,'${W}');
  set session_replication_role=origin;`);
 return db;
}
const live=async()=>{shared??=database();return shared;};
after(async()=>{if(shared)await (await shared).close();});

const seller=email=>'seller:'+userId(email);
// One stored message of each extension on each topic, written as the owner (the database sender bypasses row-level
// security), so a receive check sees a row exactly when the policies let the caller read that topic.
async function seedMessages(db,topics){
 await db.exec('delete from realtime.messages');
 for(const topic of topics)for(const extension of ['broadcast','presence'])
  await db.query("insert into realtime.messages(topic,extension,payload,event,private) values($1,$2,'{}','changed',true)",[topic,extension]);
}
const enqueue=(topic,kind,idv,rev)=>`select naturecare_private.live_enqueue(${topic===null?'null':`'${topic}'`},'${kind}',${idv?`'${idv}'`:'null'},${rev??'null'});`;

test('the seller family: only the signed-in seller herself receives seller:<her auth id>, nobody sends on it, and no Presence',async()=>{
 const db=await live();
 const own=seller(people.seller);
 const topics=[own,seller(people.other),own.toUpperCase(),'SELLER:'+userId(people.seller),own+':1','seller:{'+userId(people.seller)+'}',
  ' '+own,own+' ','seller:',seller(people.captain)];
 await seedMessages(db,topics);
 const got={};
 for(const t of topics)got[t]=await canReceive(db,people.seller,t);
 assert.deepEqual(got,Object.fromEntries(topics.map(t=>[t,t===own])));
 assert.deepEqual({other:await canReceive(db,people.other,own),captain:await canReceive(db,people.captain,own),anon:await canReceive(db,null,own),
  captainOwnSellerTopic:await canReceive(db,people.captain,seller(people.captain))},
 {other:false,captain:false,anon:false,captainOwnSellerTopic:false});
 assert.deepEqual({broadcast:await canSend(db,people.seller,own),presence:await canSend(db,people.seller,own,'presence')},
  {broadcast:false,presence:false});
});

test('team, chat and the reserved group family stay closed in this migration, malformed and unknown topics are refused without an error',async()=>{
 const db=await live();
 const topics=['team:'+room,'team:'+room.toUpperCase(),'team:'+room+':x','team:','chat:'+uuid(1)+':1','chat:'+uuid(1),
  'group:'+uuid(2)+':1','group:'+uuid(2),'foo:1','','captain','team','Team:'+room,'GROUP:'+uuid(2)+':1'];
 await seedMessages(db,topics);
 for(const email of [people.seller,people.captain,null])for(const t of topics){
  assert.equal(await canReceive(db,email,t),false,`${email} receive ${t}`);
  assert.equal(await canSend(db,email,t,'presence'),false,`${email} presence ${t}`);
  assert.equal(await canSend(db,email,t),false,`${email} broadcast ${t}`);
 }
 // The wrappers answer false, never an error, for every one of them and for no topic at all.
 for(const t of [...topics,null]){
  const r=await as(db,people.seller,t,async()=>(await db.query('select public.live_topic_allowed() r,public.live_presence_allowed() p')).rows[0]);
  assert.deepEqual(r,{r:false,p:false},String(t));
 }
});

test('the captain keeps his own topic: he alone receives it, nobody sends on it, and the wrappers never open it',async()=>{
 const db=await live();
 const own='captain:'+CAP,other='captain:'+OTHER_CAP;
 await seedMessages(db,[own,other]);
 assert.deepEqual({own:await canReceive(db,people.captain,own),other:await canReceive(db,people.captain,other),
  seller:await canReceive(db,people.seller,own),anon:await canReceive(db,null,own)},{own:true,other:false,seller:false,anon:false});
 assert.deepEqual({send:await canSend(db,people.captain,own),presence:await canSend(db,people.captain,own,'presence')},{send:false,presence:false});
 assert.deepEqual(await as(db,people.captain,own,async()=>(await db.query('select public.live_topic_allowed() r,public.live_presence_allowed() p')).rows[0]),
  {r:false,p:false});
});

test('a later careless permissive policy opens no family topic: the generic restrictive policies guard select and broadcast insert',async()=>{
 const db=await live();
 const topics=['captain:'+CAP,seller(people.other),'team:'+room,'chat:'+uuid(1)+':1','group:'+uuid(2)+':1','Captain:'+CAP,'other:1'];
 await seedMessages(db,topics);
 await db.exec(`create policy test_open_select on realtime.messages for select to authenticated using (true);
  create policy test_open_insert on realtime.messages for insert to authenticated with check (true)`);
 try{
  const recv={},send={};
  for(const t of topics){recv[t]=await canReceive(db,people.seller,t);send[t]=await canSend(db,people.seller,t);}
  assert.deepEqual(recv,Object.fromEntries(topics.map(t=>[t,t==='other:1'])));
  assert.deepEqual(send,Object.fromEntries(topics.map(t=>[t,t==='other:1'])));
  assert.equal(await canReceive(db,people.captain,'captain:'+CAP),true,'the captain still receives his own');
 }finally{await db.exec('drop policy test_open_select on realtime.messages;drop policy test_open_insert on realtime.messages');}
});

test('the outbox sends once per transaction at commit, only {kind,id,revision}, and nothing on rollback',async()=>{
 const db=await live();
 const t=seller(people.seller);
 await db.exec('delete from realtime.messages;delete from realtime.stub_sends');
 await db.exec('begin');
 await db.exec(enqueue(t,'message',uuid(10),1)+enqueue(t,'message',uuid(11),2)+enqueue(t,'read',null,3));
 assert.equal((await db.query('select count(*)::int n from realtime.messages')).rows[0].n,0,'nothing before commit');
 assert.equal((await db.query('select count(*)::int n from naturecare_private.live_flush')).rows[0].n,1,'one marker row');
 await db.exec('commit');
 const rows=(await db.query('select topic,event,private,extension,payload from realtime.messages order by payload->>\'revision\'')).rows;
 assert.deepEqual(rows.map(r=>[r.topic,r.event,r.private,r.extension,r.payload]),[
  [t,'changed',true,'broadcast',{kind:'message',id:uuid(10),revision:1}],
  [t,'changed',true,'broadcast',{kind:'message',id:uuid(11),revision:2}],
  [t,'changed',true,'broadcast',{kind:'read',id:null,revision:3}]]);
 assert.deepEqual((await db.query('select count(distinct txid)::int tx,count(*)::int n from realtime.stub_sends')).rows[0],{tx:1,n:3});
 assert.equal((await db.query('select count(*)::int n from naturecare_private.live_flush')).rows[0].n,0,'the marker is gone');
 // Rolled back: no send, no marker.
 assert.deepEqual(await signalled(db,`begin;${enqueue(t,'message',uuid(12),4)}rollback;`),[]);
 assert.equal((await db.query('select count(*)::int n from naturecare_private.live_flush')).rows[0].n,0);
 // A rolled-back savepoint drops only its own signals.
 assert.deepEqual(await signalled(db,`begin;${enqueue(t,'message',uuid(13),5)}savepoint s;${enqueue(t,'message',uuid(14),6)}rollback to savepoint s;commit;`),
  [[t,{kind:'message',id:uuid(13),revision:5}]]);
 // Switched off for one transaction: nothing.
 assert.deepEqual(await signalled(db,`begin;set local naturecare.realtime='off';${enqueue(t,'message',uuid(15),7)}commit;`),[]);
 // Flushed early by `set constraints all immediate`, the outbox starts again and flushes once more at commit.
 assert.deepEqual(await signalled(db,`begin;${enqueue(t,'message',uuid(16),8)}set constraints all immediate;set constraints all deferred;${enqueue(t,'message',uuid(17),9)}commit;`),
  [[t,{kind:'message',id:uuid(16),revision:8}],[t,{kind:'message',id:uuid(17),revision:9}]]);
});

test('dedupe keeps the highest revision, more than 10 ids of one kind become one lane signal, and a queued lane covers its ids',async()=>{
 const db=await live();
 const t=seller(people.seller);
 assert.deepEqual(await signalled(db,`begin;${enqueue(t,'message',uuid(20),3)}${enqueue(t,'message',uuid(20),9)}${enqueue(t,'message',uuid(20),5)}commit;`),
  [[t,{kind:'message',id:uuid(20),revision:9}]]);
 const ten=Array.from({length:10},(_,i)=>enqueue(t,'read',uuid(30+i),i+1)).join('');
 assert.equal((await signalled(db,`begin;${ten}commit;`)).length,10,'ten ids stay ten signals');
 const eleven=Array.from({length:11},(_,i)=>enqueue(t,'read',uuid(30+i),i+1)).join('');
 assert.deepEqual(await signalled(db,`begin;${eleven}commit;`),[[t,{kind:'read',id:null,revision:11}]]);
 assert.deepEqual(await signalled(db,`begin;${enqueue(t,'read',uuid(50),4)}${enqueue(t,'read',null,2)}${enqueue(t,'message',uuid(51),6)}commit;`),
  [[t,{kind:'read',id:null,revision:4}],[t,{kind:'message',id:uuid(51),revision:6}]]);
});

test('caps: access signals go first with their own cap of 50, then at most 20 others, never more than 60 sends in all; topics and kinds outside the families are dropped',async()=>{
 const db=await live();
 const topic=n=>'team:'+String(n).padStart(32,'0');
 const others=Array.from({length:60},(_,i)=>enqueue(topic(i),'message',uuid(100),i+1)).join('');
 const got=await signalled(db,`begin;${others}${enqueue(topic(999),'access',null,1)}commit;`);
 assert.equal(got.length,21);
 assert.deepEqual(got[0],[topic(999),{kind:'access',id:null,revision:1}],'the access signal survives a 60-signal transaction and goes first');
 assert.deepEqual(got.slice(1).map(g=>g[0]),Array.from({length:20},(_,i)=>topic(i)),'the first 20 others in queue order');
 const accesses=Array.from({length:70},(_,i)=>enqueue(topic(i),'access',null,1)).join('');
 const capped=await signalled(db,`begin;${accesses}${others}commit;`);
 assert.equal(capped.filter(g=>g[1].kind==='access').length,50);
 // Each realtime.send is a subtransaction with its own XID: 60 in all keeps them under the 64-entry cache (R8, C1-R6).
 assert.equal(capped.filter(g=>g[1].kind!=='access').length,10,'others fill only what the 60-send budget leaves');
 assert.deepEqual(capped.filter(g=>g[1].kind!=='access').map(g=>g[0]),Array.from({length:10},(_,i)=>topic(i)));
 assert.equal((await sends(db,`begin;${accesses}${others}commit;`)),60,'one realtime.send per signal, 60 at most in a transaction');
 const fortyFive=Array.from({length:45},(_,i)=>enqueue(topic(i),'access',null,1)).join('');
 const mixed=await signalled(db,`begin;${fortyFive}${others}commit;`);
 assert.deepEqual([mixed.filter(g=>g[1].kind==='access').length,mixed.filter(g=>g[1].kind!=='access').length],[45,15]);
 // F18: the flush re-validates every queued topic and kind before it sends.
 const bad=['SELLER:'+userId(people.seller),'team:'+room+':1','foo:1','chat:'+uuid(1),'captain:'+CAP.toUpperCase(),'team:'+room.toUpperCase()];
 const okTopics=['captain:'+CAP,seller(people.seller),'team:'+room,'chat:'+uuid(1)+':3','group:'+uuid(2)+':1'];
 const got2=await signalled(db,`begin;${[...bad,...okTopics].map((t,i)=>enqueue(t,'message',null,i)).join('')}${enqueue(seller(people.seller),'Bad Kind',null,1)}${enqueue(null,'message',null,1)}commit;`);
 assert.deepEqual(got2.map(g=>g[0]),okTopics);
});

test('grants: authenticated and anon cannot run the private sender or touch the marker table; only the two wrappers are callable',async()=>{
 const db=await live();
 const priv=['naturecare_private.live_signals_off()','naturecare_private.live_enqueue(text,text,uuid,bigint)',
  'naturecare_private.live_flush_commit()','naturecare_private.team_room_allowed(text)'];
 for(const role of ['anon','authenticated','public'])for(const f of priv)
  assert.equal((await db.query('select has_function_privilege($1,$2,\'execute\') ok',[role,f])).rows[0].ok,false,`${role} ${f}`);
 for(const role of ['anon','authenticated'])for(const p of ['select','insert','update','delete'])
  assert.equal((await db.query('select has_table_privilege($1,\'naturecare_private.live_flush\',$2) ok',[role,p])).rows[0].ok,false,`${role} ${p}`);
 for(const f of ['public.live_topic_allowed()','public.live_presence_allowed()']){
  assert.deepEqual((await db.query(`select has_function_privilege('authenticated',$1,'execute') a,has_function_privilege('anon',$1,'execute') n`,[f])).rows[0],{a:true,n:false},f);
  const meta=(await db.query(`select p.prosecdef d,p.provolatile v,p.proconfig c,p.pronargs n from pg_proc p where p.oid=$1::regprocedure`,[f])).rows[0];
  assert.deepEqual(meta,{d:true,v:'s',c:['search_path=""'],n:0},f);
 }
 assert.equal((await db.query("select relpersistence p,relrowsecurity r from pg_class where oid='naturecare_private.live_flush'::regclass")).rows[0].p,'u','unlogged');
 assert.equal((await db.query("select relrowsecurity r from pg_class where oid='naturecare_private.live_flush'::regclass")).rows[0].r,true,'row-level security on');
 // Tried for real, as a signed-in user.
 const err=await as(db,people.seller,'',async()=>{try{await db.query(enqueue(seller(people.seller),'message',null,1));return null;}catch(e){return e.message;}});
 assert.match(err,/permission denied/);
 const err2=await as(db,people.seller,'',async()=>{try{await db.query('insert into naturecare_private.live_flush default values');return null;}catch(e){return e.message;}});
 assert.match(err2,/permission denied/);
});

test('exactly five policies on realtime.messages after the whole chain, and nothing but those policies calls the wrappers',async()=>{
 const db=await live();
 const policies=(await db.query(`select policyname n,permissive p,cmd c,roles::text[] r from pg_policies where schemaname='realtime' and tablename='messages' order by 1`)).rows;
 assert.deepEqual(policies.map(p=>[p.n,p.p,p.c,[...p.r].sort()]),[
  ['captain_live_receive','PERMISSIVE','SELECT',['authenticated']],
  ['live_no_client_broadcast','RESTRICTIVE','INSERT',['anon','authenticated']],
  ['live_receive_only_allowed','RESTRICTIVE','SELECT',['anon','authenticated']],
  ['nc_live_presence','PERMISSIVE','INSERT',['authenticated']],
  ['nc_live_receive','PERMISSIVE','SELECT',['authenticated']]]);
 const callers=(await db.query(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname not in ('pg_catalog','information_schema') and (p.prosrc ~ 'live_topic_allowed' or p.prosrc ~ 'live_presence_allowed')`)).rows;
 assert.deepEqual(callers,[],'no function body calls a wrapper (realtime.topic() stays set after realtime.send)');
 const inPolicies=(await db.query(`select policyname n from pg_policies where schemaname='realtime'
  and (coalesce(qual,'')||coalesce(with_check,'')) ~ 'live_(topic|presence)_allowed' order by 1`)).rows.map(r=>r.n);
 assert.deepEqual(inPolicies,['live_receive_only_allowed','nc_live_presence','nc_live_receive']);
 assert.equal((await db.query("select count(*)::int n from pg_publication_tables where pubname='supabase_realtime'")).rows[0].n,0,'publication stays empty');
});

test('without a realtime schema the chain builds, the outbox is silent, the wrappers answer false and no policy exists',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 try{
  await bootstrap(db);
  await seedAccount(db,people.seller);
  await db.exec(`begin;${enqueue(seller(people.seller),'message',null,1)}commit;`);
  assert.equal((await db.query('select count(*)::int n from naturecare_private.live_flush')).rows[0].n,0);
  const r=await as(db,people.seller,seller(people.seller),async()=>(await db.query('select public.live_topic_allowed() r,public.live_presence_allowed() p')).rows[0]);
  assert.deepEqual(r,{r:false,p:false});
  assert.equal((await db.query("select to_regclass('realtime.messages') t")).rows[0].t,null);
 }finally{await db.close();}
});
