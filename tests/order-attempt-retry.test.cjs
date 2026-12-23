// A retry of the same attempt is not a new attempt (phase 4.2): an app that sends the same call again, the same status,
// result and note, a moment later (a lost reply), records nothing more. One event, the same attempt_at, no new notice to
// the seller, and the customer's «أنا متاح الآن» for that attempt stays the one request.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('order attempts | a retry of the same attempt records no second attempt and tells nobody again',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300111','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9974),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300111'},address:'المزة'})])).order;
 const facts=async()=>(await c.raw("select (select count(*)::int from order_events where order_id=$1 and status='no_answer') events,(select attempt_at::text from orders where id=$1) at,(select count(*)::int from naturecare_private.marketer_notices where order_id=$1) notices",[o.id]))[0];
 await c.call('cap1','select set_order_status(p_order=>$1,p_status=>$2,p_note=>$3)',[o.id,'no_answer',null]);
 const first=await facts();
 const asked=await call(ahmad,'select customer_available_now($1)',[o.id]);
 const afterAsk=await facts();
 await c.call('cap1','select set_order_status(p_order=>$1,p_status=>$2,p_note=>$3)',[o.id,'no_answer',null]);
 assert.deepEqual(await facts(),afterAsk);
 assert.equal(first.events,1);
 assert.deepEqual(await call(ahmad,'select customer_available_now($1)',[o.id]),asked);
});
