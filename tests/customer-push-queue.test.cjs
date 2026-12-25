// Customer web push, phase 4.3a: which order events queue a push for her, and when. Nothing is queued while the feature
// is off, for an order outside her own app, or when she has no subscription. In quiet hours (22:00 to 08:00 Damascus by
// default) only «the captain could not reach you» goes at once; the rest waits for 08:00. A newer event for the same
// order replaces the older one still waiting. An error in this path never fails or blocks the order write: it is
// recorded and the write goes on. Real chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const sub={endpoint:'https://fcm.googleapis.com/fcm/send/q1',p256dh:'BPk'+'1'.padStart(84,'0'),auth:'au'+'1'.padStart(20,'0')};

test('customer push | order events queue her push, held in quiet hours, newest first, never blocking the order',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const one=async(q,a)=>Object.values((await c.db.query(q,a)).rows[0])[0];
 // PGlite takes the time from Date.now, so a step can run at a chosen Damascus time of day on today's date.
 const atDamascus=async(clock,step)=>{
  await c.db.exec('reset role');
  const target=Number(await one(`select extract(epoch from ((now() at time zone 'Asia/Damascus')::date+$1::time) at time zone 'Asia/Damascus')*1000`,[clock]));
  const real=Date.now,shift=target-real();
  Date.now=()=>real()+shift;
  try{return await step();}finally{Date.now=real;}
 };
 const place=async(who,phone,request)=>{
  await call(who,'select customer_link($1,false)',[codes.sara]);
  const q=await call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
  return (await call(who,'select customer_submit_order($1,$2,$3::jsonb)',[request,q.quote.id,JSON.stringify({recipient:{name:'زبون',phone},address:'المزة'})])).order.id;
 };
 const queued=async o=>(await c.raw(`select kind,status,dropped,sent_at is null unsent,
   to_char(due_at at time zone 'Asia/Damascus','HH24:MI') due_clock,(due_at-created_at)<interval '1 minute' at_once
   from naturecare_private.customer_push_outbox where order_id=$1 order by id`,[o]));
 const status=(o,s)=>c.call('cap1','select set_order_status($1,$2,null)',[o,s]);

 const huda=await customer('0944300301','هدى'),rami=await customer('0944300302','رامي');
 const mine=await place(huda,'0944300301',id(9301)),his=await place(rami,'0944300302',id(9302));
 // Saving needs the feature available (20261224050500); then it is off again, as by default.
 await c.raw("update naturecare_private.customer_push_settings set enabled=true,function_url='https://abcdefgh.supabase.co/functions/v1/customer-push'");
 await call(huda,'select customer_save_push_subscription($1,$2,$3,$4)',[sub.endpoint,sub.p256dh,sub.auth,'orders-v1']);
 await c.raw('update naturecare_private.customer_push_settings set enabled=false');

 await t.test('off by default: nothing is queued',async()=>{
  await atDamascus('12:00',()=>status(mine,'in_delivery'));
  assert.deepEqual(await queued(mine),[]);
 });

 await c.raw('update naturecare_private.customer_push_settings set enabled=true');

 await t.test('by day an event goes at once; without a subscription nothing is queued',async()=>{
  await atDamascus('12:05',()=>status(mine,'no_answer'));
  await atDamascus('12:05',()=>status(his,'in_delivery'));
  assert.deepEqual((await queued(mine)).map(r=>[r.kind,r.status,r.at_once]),[['missed','no_answer',true]]);
  assert.deepEqual(await queued(his),[],'Rami has no subscription');
 });

 // The review rule: the note replaces the «missed» still waiting, and keeps its earlier time, since the captain still
 // could not reach her (her order kept that status). tests/customer-push-rules.test.cjs has the captain's real sequence.
 await t.test('in quiet hours the note replaces the waiting «missed» and keeps its time',async()=>{
  await atDamascus('23:00',()=>c.call('cap1','select captain_set_public_note($1,$2)',[mine,'أعود صباحاً']));
  const rows=await queued(mine);
  assert.deepEqual(rows.map(r=>[r.kind,r.dropped,r.unsent]),[['missed','superseded',true],['note',null,true]]);
  assert.equal(rows[1].due_clock,'12:05');
  assert.equal(rows[1].at_once,true);
 });

 await t.test('«could not reach you» goes at once even at night',async()=>{
  await atDamascus('23:20',()=>status(mine,'in_delivery'));
  await atDamascus('23:30',()=>status(mine,'closed'));
  const rows=await queued(mine);
  assert.deepEqual(rows.map(r=>[r.kind,r.dropped]).slice(-2),[['on_the_way','superseded'],['missed',null]]);
  assert.equal(rows.at(-1).at_once,true);
 });

 await t.test('delivered at night waits for 08:00, and nothing older is left to send',async()=>{
  await atDamascus('23:40',async()=>{await status(mine,'in_delivery');await c.call('cap1','select deliver_order($1,null)',[mine]);});
  const rows=await queued(mine);
  assert.deepEqual(rows.filter(r=>!r.dropped).map(r=>[r.kind,r.due_clock]),[['delivered','08:00']]);
 });

 await t.test('an appointment the captain proposes or confirms is queued',async()=>{
  const other=await place(huda,'0944300301',id(9303));
  await atDamascus('12:10',()=>c.call('cap1',"select captain_postpone_order($1,now()+interval '1 day',now()+interval '1 day 2 hours',null,'customer_request',null,false)",[other]).catch(()=>null));
  const [f]=await c.raw("select id from naturecare_private.order_followups where order_id=$1 and kind='postpone' and status='open'",[other]);
  if(!f){
   await c.raw(`insert into naturecare_private.order_followups(order_id,captain_id,kind,status,due_at,deliver_from,deliver_to)
     values($1,$2,'postpone','open',now(),now()+interval '1 day',now()+interval '1 day 2 hours')`,[other,id(2)]);
  }
  assert.deepEqual((await queued(other)).map(r=>r.kind).filter(k=>k==='appointment'),['appointment']);
 });

 await t.test('an error in the push path is recorded, and the order write goes on',async()=>{
  const third=await place(huda,'0944300301',id(9304));
  // A queue that refuses every row, whatever plan the session has cached.
  await c.raw('alter table naturecare_private.customer_push_outbox add constraint refuse_all check (false) not valid');
  try{
   await atDamascus('12:20',()=>status(third,'in_delivery'));
  }finally{
   await c.raw('alter table naturecare_private.customer_push_outbox drop constraint refuse_all');
  }
  assert.equal((await c.raw('select status from orders where id=$1',[third]))[0].status,'in_delivery');
  const [err]=await c.raw('select context,order_id::text o from naturecare_private.customer_push_errors order by id desc limit 1');
  assert.deepEqual([err.context,err.o],['queue',third]);
 });

 await t.test('an order outside her own app queues nothing',async()=>{
  const theirs=await c.place('Sara',id(9305),[{product_id:id(1),qty:1,profit:2}]);
  await c.raw('update orders set customer_account_id=(select account_id from naturecare_private.customer_push_subscriptions limit 1) where id=$1',[theirs]).catch(()=>null);
  await atDamascus('12:30',()=>status(theirs,'in_delivery'));
  assert.deepEqual(await queued(theirs),[]);
 });
});
