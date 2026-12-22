// The newest event rules the order screen (docs/customer-app-plan.ar.md, section 4.4; phase 4): a missed call after a
// postponement shows the missed call, and the captain snoozing his reminder (which moves no delivery window) does not
// bring the older window back.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer orders | a snoozed reminder after a missed call keeps the missed call and shows no window',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000c701',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة'})])).order;
 const from=new Date(Date.now()+2*86400000), to=new Date(from.getTime()+3*3600000), remind=new Date(Date.now()+86400000);
 const window=await c.call('cap1','select captain_postpone_order($1,$2,$3,$4,$5,$6,$7,false,$8)',
  [o.id,'customer_request',null,null,from.toISOString(),to.toISOString(),remind.toISOString(),id(90)]);
 await c.call('cap1',"select set_order_status($1,'no_answer',null)",[o.id]);
 await c.call('cap1','select captain_snooze_followup($1,15)',[window.id]);
 const seen=(await call(ahmad,'select customer_order_view($1)',[o.id])).order;
 assert.deepEqual([seen.stage,seen.appointment],['missed_call',null]);
 const card=(await call(ahmad,"select customer_my_orders('active')")).orders[0];
 assert.deepEqual([card.stage,card.appointment],['missed_call',null]);
});
