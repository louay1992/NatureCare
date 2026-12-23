// An order already 'closed' before attempts carried a result (migration-reviewer, 23 December 2026): writing 'closed'
// on it again (a shipping contact, the console) is accepted, and it reads phone_off from then on.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('order attempts | an order closed before attempts had results takes a new closed write',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const who=await customer('0944300121','أحمد');
 await call(who,'select customer_link($1,false)',[codes.sara]);
 const q=await call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(who,'select customer_submit_order($1,$2,$3::jsonb)',[id(9981),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300121'},address:'المزة'})])).order;
 await c.raw('set session_replication_role=replica');
 await c.raw("update orders set status='closed',attempt_result=null,attempt_at=null where id=$1",[o.id]);
 await c.raw('set session_replication_role=origin');
 await c.raw("update orders set status='closed',captain_note='مرة ثانية' where id=$1",[o.id]);
 const [r]=await c.raw('select status,attempt_result from orders where id=$1',[o.id]);
 assert.deepEqual([r.status,r.attempt_result],['closed','phone_off']);
});
