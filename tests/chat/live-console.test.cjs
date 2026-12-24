/* The console's operational sections on Realtime (20261224040000_console_live_signals.sql, docs/console-realtime.ar.md).
   One small company on the real chain with the Realtime stub, plus console staff who hold one section each.
   - Who may receive console:<section>: exactly the accounts that may read that section in the console, by the same
     rules as its RPCs; nobody broadcasts on it and nobody sends Presence on it; with the family switched off, no one.
   - Signals: {kind,id,revision} only, one kind per section, from the calls the apps make (an order placed, moved,
     edited, cancelled, a price request, a postponement, a decision request, a declared payment, Express).
   - One transaction sends at most three ids per section, then one lane signal (id null), whatever its size, and the
     console never takes the place of a captain, seller or team signal.
   Every policy case runs as `set role authenticated` (or anon) with the caller's claims, never as the owner. */
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {claims,seedAccount,userId}=require('../database-fixture.cjs');
const {company,id}=require('../goals-fixture.cjs');
const {REALTIME_STUB}=require('../realtime-stub.cjs');

const SECTIONS=['orders','followups','decisions','captain-requests','express'];
const KIND={orders:'order',followups:'followup',decisions:'decision','captain-requests':'request',express:'express'};
const topic=section=>'console:'+section;
const items=[{product_id:id(1),qty:1,profit:2}];
// Console staff by the grants of their row in public.admins.
const STAFF={reader:['console:orders:read'],writer:['console:orders:write'],follow:['console:followups:read'],
 decide:['console:decisions:write'],requests:['console:captain-requests:read'],finance:['console:finance:read'],
 stock:['console:stock:write','console:invoices:read'],every:SECTIONS.filter(s=>s!=='express').map(s=>`console:${s}:read`)};

let shared;
async function setup(){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 let stubbed=false;
 const c=await company('lcn',db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await db.exec(REALTIME_STUB);}}});
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 c.staff={};
 for(const [role,perms] of Object.entries(STAFF)){
  const email=`lcn-${role}@test`;
  await db.exec('reset role');
  await seedAccount(db,email);
  await c.raw('insert into admins(email,auth_user_id,perms) values($1,$2,$3)',[email,userId(email),perms]);
  c.staff[role]={email,uid:userId(email)};
 }
 // A customer of the store and a telecom agent: signed in, and never staff.
 for(const role of ['customer','telecom']){
  const email=`lcn-${role}@example.test`;
  await seedAccount(db,email);
  c.staff[role]={email,uid:userId(email)};
 }
 await c.raw("insert into customer_accounts(user_id,phone,name) values($1,'0933000099','customer')",[c.staff.customer.uid]);
 await c.raw("insert into naturecare_private.telecom_providers(id,name,mode) values($1,'telecom','credit')",[id(691)]);
 await c.raw(`insert into naturecare_private.telecom_members(provider_id,user_id,email,name,status,invited_by,expires_at)
  values($1,$2,$3,'agent','active',$2,now()+interval '1 day')`,[id(691),c.staff.telecom.uid,c.staff.telecom.email]);
 return c;
}
const live=async()=>{shared??=setup();return shared;};
after(async()=>{if(shared)await (await shared).db.close();});

// A failed script never leaves the shared connection inside an aborted transaction.
const exec=async(c,sql)=>{
 await c.db.exec('reset role');
 try{await c.db.exec(sql);}catch(e){await c.db.exec('rollback').catch(()=>{});await c.db.exec('reset role');throw e;}
};
// Signals sent while fn runs (it commits its own work), as [topic,payload] in send order.
async function signals(c,fn,family='console'){
 await exec(c,'delete from realtime.messages;delete from realtime.stub_sends');
 await fn();
 return (await c.raw(`select m.topic,m.payload from realtime.messages m join realtime.stub_sends s on s.message=m.id
  where $1::text is null or m.topic like $1||':%' order by s.n`,[family])).map(r=>[r.topic,r.payload]);
}
// The ids that reached a section, with the shape of every payload checked on the way.
const heard=(sent,section)=>sent.filter(([t])=>t===topic(section)).map(([,p])=>{
 assert.deepEqual(Object.keys(p).sort(),['id','kind','revision']);
 assert.equal(p.kind,KIND[section]);
 assert.equal(typeof p.revision,'number');
 return p.id;
});
let next=700;
// An order placed by the marketer through the app's own calls, and plain rows written without signals.
const order=c=>c.place('m1',id(++next),items);
async function blank(c,count){
 const ids=Array.from({length:count},()=>id(++next));
 await exec(c,`begin;set local naturecare.realtime='off';insert into orders(id,customer_name,customer_phone) values ${ids.map(i=>`('${i}','x${i.slice(-6)}','0999555000')`).join(',')};commit;`);
 return ids;
}
// Runs fn as the person (null: anon) with realtime.topic set, inside a transaction that is rolled back.
async function under(c,person,t,fn){
 const db=c.db;
 await db.exec('reset role');await db.exec('begin');
 try{
  await db.query("select set_config('request.jwt.claims',$1,true),set_config('realtime.topic',$2,true)",[person?claims(person.email,person.uid):'',t]);
  await db.exec(`set local role ${person?'authenticated':'anon'}`);
  return await fn();
 }finally{await db.exec('rollback');}
}
async function rights(c,person,t){
 await exec(c,'delete from realtime.messages');
 for(const e of ['broadcast','presence'])
  await c.raw("insert into realtime.messages(topic,extension,payload,event,private) values($1,$2,'{}','changed',true)",[t,e]);
 const receive=await under(c,person,t,async()=>(await c.db.query('select count(*)::int n from realtime.messages where topic=$1',[t])).rows[0].n>0);
 const insert=extension=>under(c,person,t,async()=>{
  try{await c.db.query("insert into realtime.messages(topic,extension,payload,event,private) values($1,$2,'{}','x',true)",[t,extension]);return true;}
  catch(e){return /row-level security/.test(e.message)?false:e.message;}
 });
 return {receive,presence:await insert('presence'),broadcast:await insert('broadcast')};
}
// The sections a person receives, checking on the way that they can send on none.
const receives=async(c,person)=>{
 const got=[];
 for(const s of SECTIONS){
  const r=await rights(c,person,topic(s));
  assert.equal(r.presence,false,s+' presence');assert.equal(r.broadcast,false,s+' broadcast');
  if(r.receive)got.push(s);
 }
 return got;
};

test('each section is received by the accounts that may read it in the console, and by no one else; nobody sends',async()=>{
 const c=await live();
 assert.deepEqual(await receives(c,c.who('admin')),SECTIONS,'a full administration account');
 assert.deepEqual(await receives(c,c.staff.reader),['orders']);
 assert.deepEqual(await receives(c,c.staff.writer),['orders']);
 assert.deepEqual(await receives(c,c.staff.follow),['followups']);
 assert.deepEqual(await receives(c,c.staff.decide),['decisions']);
 assert.deepEqual(await receives(c,c.staff.requests),['captain-requests']);
 // The declared payments are read by the finance section too (captain_requests_access).
 assert.deepEqual(await receives(c,c.staff.finance),['captain-requests']);
 assert.deepEqual(await receives(c,c.staff.stock),[]);
 // Express is the full administration's alone (express_admin), whatever sections a person holds.
 assert.deepEqual(await receives(c,c.staff.every),SECTIONS.filter(s=>s!=='express'));
 for(const role of ['cap1','m1','sup','manager','deputy'])assert.deepEqual(await receives(c,c.who(role)),[],role);
 for(const role of ['customer','telecom'])assert.deepEqual(await receives(c,c.staff[role]),[],role);
 assert.deepEqual(await receives(c,null),[],'anon');
});

test('a malformed or unknown console topic is refused without an error, for the administration too',async()=>{
 const c=await live();
 for(const t of ['console:','console','console:stock','console:Orders','CONSOLE:orders','console:orders ',' console:orders','console:orders:1',
  'console:captain_requests','console:finance'])
  assert.deepEqual(await rights(c,c.who('admin'),t),{receive:false,presence:false,broadcast:false},t);
});

test('access follows the grants at once: revoked grants and a switched-off family close the section',async()=>{
 const c=await live();
 const w=c.staff.reader;
 await c.raw('update admins set perms=$2 where email=$1',[w.email,['console:stock:read']]);
 assert.deepEqual(await receives(c,w),[]);
 await c.raw('update admins set perms=$2 where email=$1',[w.email,STAFF.reader]);
 assert.deepEqual(await receives(c,w),['orders']);
 await c.raw('update naturecare_private.live_switches set console=false where id');
 try{
  assert.deepEqual(await receives(c,c.who('admin')),[]);
  assert.deepEqual(await signals(c,()=>order(c)),[],'nothing is sent while the family is off');
 }finally{await c.raw('update naturecare_private.live_switches set console=true where id');}
});

test('a placed, moved, edited, noted and cancelled order each signal the orders section once, with its id only',async()=>{
 const c=await live();
 let o;
 const once=async(fn,label)=>{
  const sent=await signals(c,fn);
  assert.deepEqual(heard(sent,'orders'),[o],label);
  assert.equal(sent.length,1,label+': no other section');
  assert.doesNotMatch(JSON.stringify(sent),/Adel|0933|Mazza/,label);
 };
 await once(async()=>{o=await order(c);},'placed');
 await once(()=>c.call('cap1','select set_order_status($1,$2,null)',[o,'in_delivery']),'out for delivery');
 await once(()=>c.call('admin','select set_order_note($1,$2)',[o,'اتصل قبل الوصول']),'note');
 await once(()=>c.call('admin','select cancel_order($1,$2)',[o,'طلب الزبون']),'cancelled');
 // A line written without its order's row.
 [o]=await blank(c,1);
 await once(()=>c.raw('insert into order_items(order_id,product_id,qty,unit_price,list_price) values($1,$2,1,50,50)',[o,id(4)]),'a line added');
 await once(()=>c.raw('update order_items set qty=2 where order_id=$1',[o]),'a line changed');
 await once(()=>c.raw('delete from order_items where order_id=$1',[o]),'a line removed');
});

test('a price request signals the orders section with the order, when it is made and when it is decided',async()=>{
 const c=await live();
 const o=await order(c);
 const made=await signals(c,()=>c.raw("insert into price_requests(order_id,captain_id,items,reason) values($1,$2,'[]','خصم')",[o,id(2)]));
 assert.deepEqual(heard(made,'orders'),[o]);
 const decided=await signals(c,()=>c.raw("update price_requests set status='rejected',decided_at=now() where order_id=$1",[o]));
 assert.deepEqual(heard(decided,'orders'),[o]);
});

test('a postponed order signals the deferred section with the follow-up, and so does its end',async()=>{
 const c=await live();
 const o=await order(c);
 await c.call('cap1','select set_order_status($1,$2,null)',[o,'in_delivery']);
 const at=hours=>new Date(Date.now()+hours*36e5).toISOString();
 const sent=await signals(c,()=>c.call('cap1','select captain_postpone_order($1,$2,null,null,$3,$4,$5,true,$6)',[o,'customer_request',at(30),at(33),at(28),id(++next)]));
 const f=(await c.raw("select id from naturecare_private.order_followups where order_id=$1 and status='open'",[o]))[0].id;
 assert.deepEqual(heard(sent,'followups'),[f]);
 assert.doesNotMatch(JSON.stringify(sent),/Adel|0933|customer_request/);
 const ended=await signals(c,()=>c.call('cap1','select captain_resume_order($1)',[o]));
 assert.deepEqual(heard(ended,'followups'),[f]);
});

test('a decision request and its answer signal the decisions section only',async()=>{
 const c=await live();
 const o=await order(c);
 await c.call('cap1','select set_order_status($1,$2,null)',[o,'in_delivery']);
 let d;
 const asked=await signals(c,async()=>{d=(await c.call('cap1','select captain_request_decision($1,$2,$3,$4)',[o,'price','الزبون يطلب خصماً',id(++next)])).id;});
 assert.deepEqual(heard(asked,'decisions'),[d]);
 const answered=await signals(c,()=>c.call('admin','select admin_answer_decision($1,$2,false)',[d,'لا خصم على هذا الطلب']));
 assert.deepEqual(heard(answered,'decisions'),[d]);
 for(const s of ['followups','captain-requests','express'])assert.deepEqual(heard([...asked,...answered],s),[],s);
});

test('a declared payment and its decision signal the captain requests section, never its amount',async()=>{
 const c=await live();
 const r=id(++next);
 const sent=await signals(c,()=>c.raw("insert into naturecare_private.captain_payment_requests(id,captain_id,actor_id,kind,method,amount) values($1,$2,$3,'transfer','cash',4321)",[r,id(2),c.who('cap1').uid]));
 assert.deepEqual(heard(sent,'captain-requests'),[r]);
 assert.equal(sent.length,1);
 assert.deepEqual(Object.keys(sent[0][1]).sort(),['id','kind','revision'],'no amount');
 const decided=await signals(c,()=>c.raw("update naturecare_private.captain_payment_requests set status='rejected',decided_at=now(),reason='غير صحيح' where id=$1",[r]));
 assert.deepEqual(heard(decided,'captain-requests'),[r]);
});

test('an Express contract, its events, its order and the settings signal the Express section',async()=>{
 const c=await live();
 const o=await order(c);
 // An ordinary order never reaches it.
 assert.deepEqual(heard(await signals(c,()=>c.call('admin','select set_order_note($1,$2)',[o,'x'])),'express'),[]);
 const made=await signals(c,()=>c.raw(`insert into naturecare_private.express_contract(id,seller,policy,selection,payer,extra,original_total,base_fee,base_profit,phase,products,required)
  values($1,$2,'{}','{}','regular',0,107,7,2,'offered','[]',false)`,[o,c.who('m1').uid]));
 assert.deepEqual(heard(made,'express'),[o]);
 assert.deepEqual(heard(await signals(c,()=>c.raw("update naturecare_private.express_contract set phase='accepted' where id=$1",[o])),'express'),[o]);
 assert.deepEqual(heard(await signals(c,()=>c.raw("insert into naturecare_private.express_events(sale,event) values($1,'x')",[o])),'express'),[o]);
 const moved=await signals(c,()=>c.call('admin','select cancel_order($1,$2)',[o,'طلب الزبون']));
 assert.deepEqual(heard(moved,'express'),[o]);assert.deepEqual(heard(moved,'orders'),[o]);
 // Pausing the service belongs to no order: one signal without an id.
 assert.deepEqual(heard(await signals(c,()=>c.call('admin',"select express_admin('pause','{}')")),'express'),[null]);
 await c.call('admin',"select express_admin('resume','{}')");
});

test('a removed order signals the orders section, so it leaves the list',async()=>{
 const c=await live();
 const [o]=await blank(c,1);
 assert.deepEqual(heard(await signals(c,()=>c.raw('delete from orders where id=$1',[o])),'orders'),[o]);
});

test('one transaction sends three ids at most, then one lane signal, in one statement or in a long loop',async()=>{
 const c=await live();
 const ids=await blank(c,40);
 const touch=list=>`update orders set note=coalesce(note,'')||'.' where id in (${list.map(i=>`'${i}'`).join(',')});`;
 const run=async sql=>heard(await signals(c,()=>exec(c,sql)),'orders');
 assert.deepEqual((await run(touch(ids.slice(0,3)))).sort(),ids.slice(0,3).sort());
 assert.deepEqual(await run(touch(ids.slice(0,4))),[null]);
 assert.deepEqual(await run(touch(ids)),[null]);
 assert.deepEqual(await run('begin;'+ids.map(i=>touch([i])).join('')+'commit;'),[null],'a loop of single updates');
 // The same order written many times in one transaction is one signal.
 assert.deepEqual(await run('begin;'+touch([ids[0]]).repeat(12)+'commit;'),[ids[0]]);
 // Rolled back, or silenced for the transaction: nothing. A rolled-back savepoint takes back only its own.
 assert.deepEqual(await run('begin;'+touch(ids.slice(0,2))+'rollback;'),[]);
 assert.deepEqual(await run("begin;set local naturecare.realtime='off';"+touch(ids.slice(0,2))+'commit;'),[]);
 assert.deepEqual(await run(`begin;${touch([ids[0]])}savepoint s;${touch(ids)}rollback to savepoint s;commit;`),[ids[0]]);
});

test('the console comes after the other families and never takes their place',async()=>{
 const c=await live();
 const queue=(t,k,n)=>`select naturecare_private.live_enqueue('${t}','${k}','${id(n)}',1);`;
 const others=Array.from({length:22},(_,i)=>queue('seller:'+id(9000+i),'express',i+1)).join('');
 const [o]=await blank(c,1);
 const touch=`update orders set note=coalesce(note,'')||'.' where id='${o}';`;
 // The console's signal is queued first and still goes last; the others keep their twenty.
 const sent=await signals(c,()=>exec(c,`begin;${touch}${others}commit;`),null);
 assert.equal(sent.filter(([t])=>t.startsWith('seller:')).length,20);
 assert.deepEqual(heard(sent,'orders'),[o]);
 assert.equal(sent.at(-1)[0],topic('orders'));
 // With fifty access signals, sixty sends stay the limit of one transaction.
 const access=Array.from({length:55},(_,i)=>queue('seller:'+id(9100+i),'access',i+1)).join('');
 const full=await signals(c,()=>exec(c,`begin;${access}${others}${touch}commit;`),null);
 assert.equal(full.length,60);
 assert.equal(full.filter(([,p])=>p.kind==='access').length,50);
});

test('what was there stays: five policies on realtime.messages, the four older switches, and no client right on the new parts',async()=>{
 const c=await live();
 const policies=await c.raw("select policyname n,permissive p,cmd c from pg_policies where schemaname='realtime' and tablename='messages' order by 1");
 assert.deepEqual(policies.map(p=>`${p.n} ${p.p} ${p.c}`),['captain_live_receive PERMISSIVE SELECT','live_no_client_broadcast RESTRICTIVE INSERT',
  'live_receive_only_allowed RESTRICTIVE SELECT','nc_live_presence PERMISSIVE INSERT','nc_live_receive PERMISSIVE SELECT']);
 // The apps read live_families(): it keeps its four keys, so nothing they get changes.
 assert.deepEqual((await c.raw('select naturecare_private.live_families() f'))[0].f,{team:true,chat:true,group:true,seller:true});
 const open=await c.raw(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='naturecare_private' and (p.proname like 'console\\_rt\\_%' or p.proname like 'console\\_topic\\_%' or p.proname like 'live\\_%')
   and (has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('anon',p.oid,'execute'))`);
 assert.deepEqual(open,[]);
});
