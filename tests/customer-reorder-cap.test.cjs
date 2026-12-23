// «أعد الطلب» of a line with more than 99 pieces (migration-reviewer, 23 December 2026): a new order takes at most 99 of
// a line, so the comparison shows 99 then and now, never 99 now against every piece then.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer reorder | a line above 99 pieces is compared at the 99 a new order takes',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300021','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const old=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000f021',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300021'},address:'المزة'})])).order;
 await c.deliver(old.id);
 // An older order (the console's or a past app's) that carried 120 pieces of the line.
 await c.raw("set session_replication_role=replica");
 await c.raw('update order_items set qty=120 where order_id=$1',[old.id]);
 await c.raw("set session_replication_role=origin");
 const r=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.equal(r.status,'ok');
 assert.deepEqual(r.lines.map(l=>[l.qty,l.then_unit_price,l.then_line_total,l.now_line_total,l.change]),[[99,115,11385,11385,'same']]);
});
