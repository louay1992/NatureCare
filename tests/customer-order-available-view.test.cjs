// Her order says whether she already told the captain she is available for this attempt (phase 4.2b): the screen shows
// «أبلغنا الكابتن» and the time that suits her instead of the button, after a reload too. A newer attempt asks again.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer orders | the order view carries her request for the current attempt, and a newer attempt clears it',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const who=await customer('0944300126','أحمد');
 await call(who,'select customer_link($1,false)',[codes.sara]);
 const q=await call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(who,'select customer_submit_order($1,$2,$3::jsonb)',[id(9988),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300126'},address:'المزة'})])).order;
 const view=async()=>(await call(who,'select customer_order_view($1)',[o.id])).order;
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'no_answer']);
 assert.equal((await view()).available,null);
 const asked=await call(who,'select customer_available_now($1)',[o.id]);
 const v=await view();
 assert.deepEqual(v.available,{requested_at:asked.requested_at,suits:null});
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'in_delivery']);
 assert.equal((await view()).available,null);
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'closed']);
 assert.equal((await view()).available,null);
});
