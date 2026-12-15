// «طلب أنقذته» (owner, 13 December 2026: option a): an in-app recognition, no extra amount. A delivered order that had
// stalled (no answer, phone closed, or a postponement for one of those) and that the captain really followed up
// (a call result, an agreed appointment, a follow-up he closed himself) is recorded once, while an incentive cycle runs.
// It counts in the cycle as the one delivery it is, and the captain sees «أنقذت طلباً اليوم» once, on one of his devices.
// Runs on the real migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');

const emails={sami:'saved-sami@test',nour:'saved-nour@test'};
const C={sami:id(2),nour:id(6)};

async function setup(){
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 await bootstrap(db,{beforeMigration:async name=>{if(name.endsWith('_captain_payment_requests.sql'))await installPeerStorageFixture(db);}});
 for(const e of Object.values(emails))await seedAccount(db,e);
 await db.exec(`insert into warehouses(id,name) values('${id(3)}','W1');
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
   ('${C.sami}','Sami','0944000001','${emails.sami}','${id(3)}','${userId(emails.sami)}',0),
   ('${C.nour}','Nour','0944000002','${emails.nour}','${id(3)}','${userId(emails.nour)}',0);
  insert into naturecare_private.captain_incentive_cycles(captain_id,starts_at,ends_at,tiers,plan_source,sla_hours,currency)
   select c,now()-interval '1 day',naturecare_private.incentive_cycle_end(now()-interval '1 day'),naturecare_private.incentive_cap_plan(2500),
    'captain',48,naturecare_private.currency_label() from unnest(array['${C.sami}','${C.nour}']::uuid[]) c;`);
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 // An order on its way, optionally stalled (an order event) and followed up (a follow-up row), then delivered.
 const order=async(n,{captain=C.sami,stall=null,followup=null}={})=>{
  await raw(`insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,status_at)
   values('${id(n)}','Fixture ${n}','0933000000','${captain}','in_delivery',1000,1000,1000,now()-interval '3 hours',now()-interval '3 hours')`);
  if(stall)await raw(`insert into order_events(order_id,status,created_at) values('${id(n)}','${stall}',now()-interval '2 hours')`);
  if(followup)await raw(`insert into naturecare_private.order_followups(order_id,captain_id,kind,status,due_at,deliver_from,deliver_to,confirmed,reason,outcome,close_reason,created_at)
   values('${id(n)}','${captain}','${followup.kind||'call'}','${followup.status||'open'}',now()-interval '1 hour',
    ${followup.kind==='postpone'?"now()-interval '1 hour',now()":'null,null'},${followup.confirmed??'null'},${followup.reason?`'${followup.reason}'`:'null'},
    ${followup.outcome?`'${followup.outcome}'`:'null'},${followup.close?`'${followup.close}'`:'null'},now()-interval '90 minutes')`);
 };
 const deliver=n=>raw(`update orders set status='delivered',delivered_at=now(),status_at=now() where id='${id(n)}'`);
 const saved=async()=>(await raw('select order_id,captain_id from naturecare_private.incentive_saved_orders order by order_id')).map(r=>r.order_id);
 return {db,as,one,raw,order,deliver,saved};
}

test('a stalled order the captain followed up and delivered is recorded once as a saved order',async()=>{
 const t=await setup();
 try{
  await t.order(10,{stall:'no_answer',followup:{outcome:'agreed'}});
  await t.order(11,{stall:'closed',followup:{kind:'postpone',confirmed:true,reason:'unreachable'}});
  await t.order(12,{followup:{kind:'postpone',confirmed:true,reason:'no_answer'}});
  await t.order(13,{stall:'no_answer'});
  await t.order(14,{stall:'no_answer',followup:{status:'open'}});
  await t.order(15,{followup:{kind:'postpone',confirmed:true,reason:'customer_request'}});
  await t.order(16);
  await t.order(17,{stall:'no_answer',followup:{status:'done',close:'order_delivered'}});
  for(const n of [10,11,12,13,14,15,16,17])await t.deliver(n);
  assert.deepEqual(await t.saved(),[id(10),id(11),id(12)],
   'a no-answer or closed phone, or a postponement for one of them, followed by a call result or an agreed appointment');
  await t.raw(`update orders set status='in_delivery' where id='${id(10)}'`);
  await t.deliver(10);
  assert.deepEqual(await t.saved(),[id(10),id(11),id(12)],'delivering it again records nothing new');
 }finally{await t.db.close();}
});

test('the cycle counts each saved order as the one delivery it is, and a return takes it out',async()=>{
 const t=await setup();
 try{
  await t.order(10,{stall:'no_answer',followup:{outcome:'agreed'}});
  await t.order(11,{stall:'no_answer',followup:{outcome:'call_again'}});
  await t.order(12);
  for(const n of [10,11,12])await t.deliver(n);
  await t.as('sami');
  let home=await t.one('select captain_incentives(null)');
  assert.equal(home.summary.delivered,3,'no delivery is counted twice');
  assert.equal(home.saved.count,2);
  assert.deepEqual(home.saved.orders.map(o=>o.order_id).sort(),[id(10),id(11)]);
  await t.raw(`update orders set status='returned' where id='${id(11)}'`);
  await t.as('sami');
  home=await t.one('select captain_incentives(null)');
  assert.deepEqual([home.summary.delivered,home.saved.count],[2,1]);
 }finally{await t.db.close();}
});

test('«أنقذت طلباً اليوم» shows once, on one device, only to its captain',async()=>{
 const t=await setup();
 try{
  await t.order(10,{stall:'no_answer',followup:{outcome:'agreed'}});
  await t.order(11,{captain:C.nour,stall:'no_answer',followup:{outcome:'agreed'}});
  await t.deliver(10);await t.deliver(11);
  await t.as('sami');
  const moment=await t.one('select captain_saved_order($1)',['phone-a']);
  assert.deepEqual([moment.title,moment.count,moment.orders.map(o=>o.order_id)],['أنقذت طلباً اليوم',1,[id(10)]]);
  assert.match(moment.body,/تابعته/);
  assert.equal(await t.one('select captain_saved_order($1)',['phone-b']),null,'another phone waits while the first one shows it');
  await t.one('select captain_saved_order_seen($1)',['phone-a']);
  assert.equal(await t.one('select captain_saved_order($1)',['phone-a']),null,'never again');
  await t.raw(`update naturecare_private.incentive_saved_orders set claimed_at=now()-interval '3 minutes'`);
  await t.as('sami');
  assert.equal(await t.one('select captain_saved_order($1)',['phone-b']),null,'seen on one phone is seen on all');
  await t.as('nour');
  assert.deepEqual((await t.one('select captain_saved_order($1)',['phone-n'])).orders.map(o=>o.order_id),[id(11)]);
  await assert.rejects(t.one('select count(*) from naturecare_private.incentive_saved_orders'),/permission denied/);
 }finally{await t.db.close();}
});
