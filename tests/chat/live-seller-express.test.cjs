/* The seller's Express receipt on Realtime (20261220100200_seller_live_express.sql, spec C1.3 with both review
   resolutions). One small company on the real chain with the Realtime stub: team A with marketers m1 and m2, its
   supervisor, a manager, a captain, the administration and a signed-in stranger; Express on in the company's area.
   - Who may receive seller:<auth id>: only the signed-in seller herself (current_business_auth_id and sales_actor);
     nobody broadcasts on it and nobody sends Presence on it.
   - Signals: {kind:'express',id:<order>,revision} only, on every contract update (accept, depart, complete: none of
     them bumps the contract revision), on every Express event, and on an order's status, total or fee change; none for
     an ordinary order, on rollback, with signals off, or with the seller family switched off.
   - express_my_order: next_change_at is the earliest future boundary, including a risk or can_share flip that no row
     write announces; safety_s keeps a read inside the acceptance window with Realtime down (owner decision 12).
   - A 50-expiry worker tick makes at most 20 seller sends (its time is printed).
   Every policy case runs as `set role authenticated` (or anon) with the caller's claims, never as the owner. */
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {claims,seedSession}=require('../database-fixture.cjs');
const {company,id}=require('../goals-fixture.cjs');
const {REALTIME_STUB}=require('../realtime-stub.cjs');

const items=[{product_id:id(1),qty:2,profit:10}];
let shared;
async function setup(){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 let stubbed=false;
 const c=await company('lse',db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await db.exec(REALTIME_STUB);}}});
 c.m1=await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 c.m2=await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 await c.raw("insert into auth.users(id,email,email_confirmed_at) values($1,'lse-stranger@test',now())",[id(79)]);
 await seedSession(db,id(79));
 c.stranger={email:'lse-stranger@test',uid:id(79)};
 // A fixed local time of day, as tests/express.test.cjs does, so the run does not depend on the clock.
 await c.raw("create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 12:00' $$");
 await c.raw('update commerce_settings set availability_gate=true');
 await c.call('admin','select express_admin($1,$2)',['save',{area:c.area,enabled:true,starts:0,closes:1440,capacity:20}]);
 await c.call('cap1','select express_captain($1,$2)',['shift',{areas:[c.area],minutes:600}]);
 // The captain's call cuts a shift at the next local midnight of the real clock; keep it open whatever the hour.
 await c.raw("update naturecare_private.express_shift set until_at=now()+interval '10 hours'");
 return c;
}
const company1=async()=>{shared??=setup();return shared;};
after(async()=>{if(shared)await (await shared).db.close();});

// An Express order placed by the seller through the app's own calls. payer 'regular' adds no supplement and no offer.
async function express(c,role,n,payer='profit'){
 await c.as(role);
 const q=await c.one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,JSON.stringify(items),'{}']);
 const policy=(await c.one('select express_areas()'))[c.area];
 const extra=payer==='regular'?0:7;
 return c.one('select express_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,false,$8::jsonb)',[id(n),q.revision,c.province,c.area,
  JSON.stringify({name:'Adel',phone:'0933'+String(n).padStart(6,'0'),address:'Mazza street 1',note:''}),JSON.stringify(items),
  JSON.stringify({payer,extra,method:'seller',updated:policy.updated,total:q.total+(payer==='customer'?extra:0)}),'{}']);
}
// A failed script never leaves the shared connection inside an aborted transaction.
const exec=async(c,sql)=>{
 await c.db.exec('reset role');
 try{await c.db.exec(sql);}catch(e){await c.db.exec('rollback').catch(()=>{});await c.db.exec('reset role');throw e;}
};
// Signals sent while fn runs (fn commits its own work), as [topic,payload] in send order.
async function signals(c,fn,family='seller'){
 await exec(c,'delete from realtime.messages;delete from realtime.stub_sends');
 await fn();
 return (await c.raw(`select m.topic,m.payload from realtime.messages m join realtime.stub_sends s on s.message=m.id
  where $1::text is null or m.topic like $1||':%' order by s.n`,[family])).map(r=>[r.topic,r.payload]);
}
const topicOf=(c,role)=>'seller:'+c.who(role).uid;
const myOrder=(c,role,o)=>c.call(role,'select express_my_order($1)',[o]);
const contract=async(c,o)=>(await c.raw('select * from naturecare_private.express_contract where id=$1',[o]))[0];

// Runs fn as the caller with realtime.topic set, inside a transaction that is rolled back. w null = anon.
async function under(c,w,topic,fn,{session}={}){
 const db=c.db;
 await db.exec('reset role');
 await db.exec('begin');
 try{
  const p=w&&(typeof w==='string'?c.who(w):w);
  await db.query("select set_config('request.jwt.claims',$1,true)",[p?claims(p.email,p.uid,session?{session}:{}):'']);
  await db.query("select set_config('realtime.topic',$1,true)",[topic??'']);
  await db.exec(`set local role ${p?'authenticated':'anon'}`);
  return await fn();
 }finally{await db.exec('rollback');}
}
async function rights(c,w,topic,options){
 await exec(c,'delete from realtime.messages');
 for(const e of ['broadcast','presence'])
  await c.raw("insert into realtime.messages(topic,extension,payload,event,private) values($1,$2,'{}','changed',true)",[topic,e]);
 const receive=await under(c,w,topic,async()=>(await c.db.query('select count(*)::int n from realtime.messages where topic=$1',[topic])).rows[0].n>0,options);
 const insert=extension=>under(c,w,topic,async()=>{
  try{await c.db.query("insert into realtime.messages(topic,extension,payload,event,private) values($1,$2,'{}','x',true)",[topic,extension]);return true;}
  catch(e){return /row-level security/.test(e.message)?false:e.message;}
 },options);
 return {receive,presence:await insert('presence'),broadcast:await insert('broadcast')};
}

test('seller:<auth id> is received only by the signed-in seller herself; nobody broadcasts or sends Presence on it',async()=>{
 const c=await company1();
 const topic=topicOf(c,'m1');
 const expected={m1:true,m2:false,sup:false,supB:false,manager:false,deputy:false,cap1:false,admin:false};
 for(const [w,ok] of Object.entries(expected))
  assert.deepEqual(await rights(c,w,topic),{receive:ok,presence:false,broadcast:false},w);
 assert.deepEqual(await rights(c,c.stranger,topic),{receive:false,presence:false,broadcast:false},'stranger');
 assert.deepEqual(await rights(c,null,topic),{receive:false,presence:false,broadcast:false},'anon');
 // The same person through a session that is not hers (current_business_auth_id is null): refused.
 assert.deepEqual(await rights(c,'m1',topic,{session:id(9901)}),{receive:false,presence:false,broadcast:false},'foreign session');
 // Her own topic is hers alone: m2 receives her own, never m1's.
 assert.equal((await rights(c,'m2',topicOf(c,'m2'))).receive,true);
});

test('accept, depart and complete each signal the seller with {kind,id,revision} only; other sellers and ordinary orders stay silent',async()=>{
 const c=await company1();
 const x=await express(c,'m1',601);
 const topic=topicOf(c,'m1');
 const check=(sent,label)=>{
  assert.ok(sent.length>=1,label+': at least one signal');
  for(const [t,p] of sent){
   assert.equal(t,topic,label);
   assert.deepEqual(Object.keys(p).sort(),['id','kind','revision'],label);
   assert.equal(p.kind,'express',label);
   assert.equal(p.id,x,label);
   assert.equal(typeof p.revision,'number',label);
   assert.doesNotMatch(JSON.stringify(p),/0933|Adel|Mazza/,label);
  }
  assert.equal(new Set(sent.map(s=>s[1].id)).size,sent.length,label+': one signal per order per transaction');
 };
 const rev0=(await contract(c,x)).revision;
 const accepted=await signals(c,()=>c.call('cap1','select express_captain($1,$2)',['accept',{order:x}]));
 check(accepted,'accept');
 const departed=await signals(c,()=>c.call('cap1','select set_order_status($1,$2,null)',[x,'in_delivery']));
 check(departed,'depart');
 assert.ok(departed[0][1].revision>=accepted[0][1].revision,'revisions never go back');
 const completed=await signals(c,()=>c.call('cap1','select captain_deliver_order($1,(select content_revision from orders where id=$1),null)',[x]));
 check(completed,'complete');
 assert.equal((await contract(c,x)).revision,rev0,'none of these bumped the contract revision');
 assert.equal((await myOrder(c,'m1',x)).phase,'completed');
 // An Express event on its own (no contract write) signals too.
 check(await signals(c,()=>c.raw("insert into naturecare_private.express_events(sale,event) values($1,'note')",[x])),'event');
 // Events without an order (settings, pause) signal nobody but the administration's own console (20261224040000).
 assert.deepEqual((await signals(c,()=>c.call('admin','select express_admin($1,$2)',['pause',{}]),null)).filter(([t])=>t!=='console:express'),[]);
 await c.call('admin','select express_admin($1,$2)',['resume',{}]);
 // Another seller's order signals her topic only.
 const y=await signals(c,()=>express(c,'m2',602));
 assert.ok(y.length>=1&&y.every(([t])=>t===topicOf(c,'m2')),'m2 only');
 // An ordinary order (no contract): placing it and moving it signals no seller at all.
 const plain=await signals(c,async()=>{
  const o=await c.place('m1',id(603),items);
  await c.call('cap1','select set_order_status($1,$2,null)',[o,'in_delivery']);
 });
 assert.deepEqual(plain,[]);
});

test('an order status, total or fee change on an Express order signals the seller by itself',async()=>{
 const c=await company1();
 const x=await express(c,'m1',611,'regular');
 const cap=c.who('cap1');
 const topic=topicOf(c,'m1');
 // Only the orders trigger is left on, so this proves its own path (the contract and event triggers are tested above).
 const only=async sql=>signals(c,()=>exec(c,`begin;
  alter table naturecare_private.express_contract disable trigger seller_rt_express_contract_upd;
  alter table naturecare_private.express_events disable trigger seller_rt_express_events_ins;
  ${sql};
  reset role;
  alter table naturecare_private.express_contract enable trigger seller_rt_express_contract_upd;
  alter table naturecare_private.express_events enable trigger seller_rt_express_events_ins;
  commit;`));
 const fee=await only(`select set_config('request.jwt.claims','${claims(cap.email,cap.uid)}',true);set local role authenticated;
  select set_order_status('${x}','in_delivery',null)`);
 assert.equal(fee.length,1);
 assert.equal(fee[0][0],topic);
 assert.deepEqual(Object.keys(fee[0][1]).sort(),['id','kind','revision']);
 assert.deepEqual([fee[0][1].kind,fee[0][1].id],['express',x]);
 // A write that changes none of them: silent.
 assert.deepEqual(await only(`update public.orders set delivery_fee=delivery_fee where id='${x}'`),[]);
});

test('no signal on rollback, with signals off for the transaction, or with the seller family switched off',async()=>{
 const c=await company1();
 const x=await express(c,'m1',621,'regular');
 const touch=`update naturecare_private.express_contract set readiness='now' where id='${x}'`;
 assert.equal((await signals(c,()=>exec(c,`begin;${touch};commit;`))).length,1,'the write itself signals');
 assert.deepEqual(await signals(c,()=>exec(c,`begin;${touch};rollback;`)),[]);
 assert.deepEqual(await signals(c,()=>exec(c,`begin;set local naturecare.realtime='off';${touch};commit;`)),[]);
 await c.raw('update naturecare_private.live_switches set seller=false');
 try{
  assert.deepEqual(await signals(c,()=>exec(c,`begin;${touch};commit;`)),[]);
  assert.equal((await myOrder(c,'m1',x)).live.seller,false,'the read tells the app to poll instead of joining');
 }finally{await c.raw('update naturecare_private.live_switches set seller=true');}
 assert.equal((await myOrder(c,'m1',x)).live.seller,true);
 // The read stays the seller's own.
 assert.equal(await myOrder(c,'m2',x),null);
});

test('next_change_at is the earliest future boundary, including risk and can_share flips that no write announces',async()=>{
 const c=await company1();
 const x=await express(c,'m1',631,'regular');
 const set=sql=>c.raw(`update naturecare_private.express_contract set ${sql} where id=$1`,[x]);
 const at=async()=>{const r=await myOrder(c,'m1',x);return {r,next:r.next_change_at&&new Date(r.next_change_at).getTime()};};
 const ms=async sql=>new Date((await c.raw(`select (${sql}) t from naturecare_private.express_contract where id=$1`,[x]))[0].t).getTime();
 // Shifts every instant of the contract back by the given interval: the same as that much time passing, with no write
 // that a trigger could announce.
 const pass=sec=>set(`offered_until=offered_until-make_interval(secs=>${sec}),start_by=start_by-make_interval(secs=>${sec}),
  due=due-make_interval(secs=>${sec}),expires=expires-make_interval(secs=>${sec}),contacted=contacted-make_interval(secs=>${sec})`);
 const left=async()=>((await at()).next-Date.now())/1000;
 try{
  // Offered: the risk flag turns on alert_minutes (30) before the reply deadline. That is the first boundary.
  await set(`phase='offered',offered_until=now()+interval '40 minutes',start_by=now()+interval '50 minutes',due=now()+interval '3 hours',
   expires=now()+interval '7 days',contacted=null`);
  let s=await at();
  assert.equal(s.next,await ms("offered_until-interval '30 minutes'"));
  assert.equal(s.r.response.risk,false);
  await pass(Math.floor(await left())-2);
  assert.equal((await at()).r.response.risk,false,'just before the boundary');
  await pass(4);
  s=await at();
  assert.equal(s.r.response.risk,true,'the flag flipped with no write');
  assert.equal(s.next,await ms('offered_until'),'next: the reply deadline itself');
  // Regular, waiting for the customer: can_share ends when the link expires.
  await set(`phase='regular',approval='pending',decision_at=null,departed=null,offered_until=null,start_by=null,due=null,
   expires=now()+interval '5 minutes',contacted=null`);
  s=await at();
  assert.equal(s.r.response.can_share,true);
  assert.equal(s.next,await ms('expires'));
  await pass(Math.floor(await left())+2);
  assert.equal((await at()).r.response.can_share,false,'can_share flipped with no write');
  // Contacted: the cool-down ends first.
  await set(`expires=now()+interval '7 days',contacted=now()-interval '1 minute'`);
  assert.equal((await at()).next,await ms("contacted+make_interval(mins=>(policy->>'cooldown')::int)"));
  // Nothing ahead: null.
  await set(`phase='completed',expires=now()-interval '1 minute',contacted=null`);
  assert.equal((await at()).r.next_change_at,null);
 }finally{
  await set(`phase='regular',approval='pending',expires=now()+interval '7 days',contacted=null`);
 }
});

test('with Realtime down an offer is still seen within its acceptance window: safety_s keeps a read inside it',async()=>{
 const c=await company1();
 const x=await express(c,'m1',641);
 const set=sql=>c.raw(`update naturecare_private.express_contract set ${sql} where id=$1`,[x]);
 const safety=async()=>(await myOrder(c,'m1',x)).safety_s;
 // The captain's period while not live: clamp(floor((W - 20 s) / 2), 10 s, 20 s), W = seconds to the phase deadline.
 const cases=[["phase='offered',offered_until=now()+interval '62 seconds'",20],["phase='offered',offered_until=now()+interval '45 seconds'",12],
  ["phase='offered',offered_until=now()+interval '5 seconds'",10],["phase='accepted',start_by=now()+interval '30 seconds'",10],
  ["phase='moving',due=now()+interval '10 minutes'",20],["phase='regular'",900]];
 try{
  for(const [sql,want] of cases){await set(sql);assert.equal(await safety(),want,sql);}
  // The shortest reply window an area can have is one minute (express_policy.reply > 0 minutes): two reads at most
  // safety_s apart fit inside it, and the reply deadline is itself a next_change_at boundary.
  for(const W of [60,90,600]){
   await set(`phase='offered',offered_until=now()+make_interval(secs=>${W}),start_by=now()+interval '1 hour'`);
   const r=await myOrder(c,'m1',x);
   assert.ok(2*r.safety_s+20<=W,`W=${W}: two safety reads fit before the deadline`);
   assert.ok(new Date(r.next_change_at).getTime()<=new Date((await contract(c,x)).offered_until).getTime());
  }
 }finally{await set("phase='offered',offered_until=now()+interval '10 minutes',start_by=now()+interval '30 minutes'");}
 // No signal reaches anyone (Realtime down): the captain still accepts, and the seller's next read shows it.
 const cap=c.who('cap1');
 const sent=await signals(c,()=>exec(c,`begin;set local naturecare.realtime='off';
  select set_config('request.jwt.claims','${claims(cap.email,cap.uid)}',true);set local role authenticated;
  select express_captain('accept','{"order":"${x}"}');commit;`),null);
 assert.deepEqual(sent,[]);
 assert.equal((await myOrder(c,'m1',x)).phase,'accepted');
 // The captain's own fallback (captain Realtime, #495) still knows his shortest reply window.
 const digest=await c.call('cap1','select captain_live_digest()');
 assert.equal(digest.express.reply_s,600);
 assert.ok(Math.max(10,Math.min(20,Math.floor((digest.express.reply_s-20)/2)))*2+20<=digest.express.reply_s);
});

test('a 50-expiry worker tick makes at most 20 seller sends',async()=>{
 const c=await company1();
 const orders=[];
 for(let i=0;i<50;i++)orders.push(await express(c,i%2?'m2':'m1',700+i,'regular'));
 await exec(c,`begin;set local naturecare.realtime='off';update naturecare_private.express_contract set phase='offered',
  offered_until=now()-interval '1 minute',start_by=now()+interval '1 hour' where id in (${orders.map(o=>`'${o}'`).join(',')});commit;`);
 await exec(c,'delete from realtime.messages;delete from realtime.stub_sends');
 const t0=process.hrtime.bigint();
 await c.raw("select express_worker('tick')");
 const took=Number(process.hrtime.bigint()-t0)/1e6;
 const per=await c.raw(`select count(*) filter (where topic like 'seller:%')::int seller,count(*)::int total
  from realtime.stub_sends group by txid order by 2 desc limit 1`);
 const expired=Number((await c.raw(`select count(*) n from naturecare_private.express_contract where phase='review' and id=any($1::uuid[])`,[orders]))[0].n);
 console.log(`50-expiry tick: ${took.toFixed(0)} ms on PGlite, ${per[0]?.seller} seller sends, ${per[0]?.total} sends in all (captain senders included)`);
 assert.equal(expired,50,'the tick expired all fifty');
 assert.ok(per[0].seller>=1&&per[0].seller<=20,'seller sends capped');
 const sellerSignals=(await c.raw("select payload from realtime.messages where topic like 'seller:%'")).map(r=>r.payload);
 assert.ok(sellerSignals.every(p=>p.kind==='express'&&p.id===null),'25 orders per seller: one lane signal each');
});
