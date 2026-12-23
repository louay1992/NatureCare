// «أعد الطلب» of a line above 99 pieces from an order with an order discount (migration-reviewer, 23 December 2026):
// the discount it earned on all its pieces comes off the 99 compared in the same share, so the totals then are what
// those 99 cost then, never more than they would now with the same offer, and never below zero.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer reorder | an order discount on a line above 99 pieces comes off the 99 in proportion',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300041','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const old=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000f041',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300041'},address:'المزة'})])).order;
 await c.deliver(old.id);
 // An older order of 120 pieces at 115 with a 20% order discount (2760) and the area fee 7.
 await c.raw("set session_replication_role=replica");
 await c.raw('update order_items set qty=120 where order_id=$1',[old.id]);
 await c.raw('update orders set items_total=13800,list_total=13800,discount=2760,total=11047 where id=$1',[old.id]);
 await c.raw("set session_replication_role=origin");
 const r=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.equal(r.status,'ok');
 // 99 pieces at 115 less 20%: 11385 - 2277.
 assert.deepEqual([r.totals.then_items,r.totals.then_delivery,r.totals.then_total],[9108,7,9115]);
});
