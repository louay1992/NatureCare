// «الزبون متاح الآن» holds only while the call is due (migration-reviewer, 23 December 2026): when the captain moves her
// request's call to later, the seller no longer reads that her customer is available now.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('marketer follow-up | the seller stops reading «متاح الآن» once the captain moves the call later',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const who=await customer('0944300124','أحمد');
 await call(who,'select customer_link($1,false)',[codes.sara]);
 const q=await call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(who,'select customer_submit_order($1,$2,$3::jsonb)',[id(9985),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300124'},address:'المزة'})])).order;
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'no_answer']);
 await call(who,'select customer_available_now($1)',[o.id]);
 assert.equal((await c.call('Sara','select marketer_order_followup($1)',[o.id])).customer_available,true);
 const [f]=await c.raw("select version from naturecare_private.order_followups where order_id=$1 and status='open'",[o.id]);
 await c.call('cap1','select captain_set_call_reminder($1,$2,$3,$4)',[o.id,new Date(Date.now()+7200000).toISOString(),id(9986),f.version]);
 assert.equal((await c.call('Sara','select marketer_order_followup($1)',[o.id])).customer_available,false);
});
