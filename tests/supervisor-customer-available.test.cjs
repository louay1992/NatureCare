// A supervisor who sells from her own store hears that her customer is available now (the seller is told), in her
// notices, once per attempt (migration-reviewer, 23 December 2026).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('supervisor notices | the supervisor whose store sold the order is told her customer is available now',async t=>{
 const {c,customer,call,publish}=await shop(t);
 const code=await publish('sup','معرض المشرفة');
 const who=await customer('0944300122','أحمد');
 await call(who,'select customer_link($1,false)',[code]);
 const q=await call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[code,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(who,'select customer_submit_order($1,$2,$3::jsonb)',[id(9982),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300122'},address:'المزة'})])).order;
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'no_answer']);
 await call(who,'select customer_available_now($1)',[o.id]);
 await call(who,'select customer_available_now($1)',[o.id]);
 const [{n}]=await c.raw("select count(*)::int n from naturecare_private.leader_notices where order_id=$1 and body like '%متاح الآن%'",[o.id]);
 assert.equal(n,1);
});
