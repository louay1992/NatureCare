// «أعد الطلب» of a line above 99 pieces (migration-reviewer, 23 December 2026): the totals then are those of the pieces
// compared, so the difference sentence never reads «less than your previous order» only because a new order takes 99.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer reorder | the totals then follow the 99 pieces a new order takes',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300031','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const old=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000f031',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300031'},address:'المزة'})])).order;
 await c.deliver(old.id);
 // An older order that carried 120 pieces of the line (its totals as they were then).
 await c.raw("set session_replication_role=replica");
 await c.raw('update order_items set qty=120 where order_id=$1',[old.id]);
 await c.raw('update orders set items_total=13800,list_total=13800,total=13807 where id=$1',[old.id]);
 await c.raw("set session_replication_role=origin");
 const r=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.equal(r.status,'ok');
 assert.deepEqual([r.totals.then_items,r.totals.now_items,r.totals.then_total,r.totals.now_total],[11385,11385,11392,11392]);
});
