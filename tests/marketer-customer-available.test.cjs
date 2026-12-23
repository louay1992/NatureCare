// The seller reads that her customer asked to be called now, and the time that suits her («يناسبها»), on the order's
// follow-up (phase 4.2, A16); it is not the order's window.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('marketer follow-up | the seller reads that the customer is available now and when it suits her',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300110','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9973),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300110'},address:'المزة'})])).order;
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'no_answer']);
 const at=async h=>(await c.raw("select ((date_trunc('day',now() at time zone 'Asia/Damascus')+interval '1 day'+make_interval(hours=>$1)) at time zone 'Asia/Damascus')::text t",[h]))[0].t;
 await call(ahmad,'select customer_available_now($1,$2::jsonb)',[o.id,JSON.stringify({from:await at(10),to:await at(12)})]);
 const f=await c.call('Sara','select marketer_order_followup($1)',[o.id]);
 assert.equal(f.customer_available,true);
 assert.ok(f.suits_from&&f.suits_to);
 assert.equal(f.postponed,false);
});
