// A full return of an order whose delivery an offer waived (migration-reviewer, 23 December 2026). The company bears the
// waived delivery and the captain's wage stays the whole delivery fee (20261207150000, rules 6 and 7), so after the
// return the company owes him the waived part. His custody today goes back to 0, not below it, so he would lose it: the
// console's reconciliation must read «not balanced» on this order until the custody is settled, not hide the gap.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer money | a full return of a free-delivery order is flagged while the captain is short his wage',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.call('admin','select admin_save_customer_threshold($1,$2::jsonb)',[null,JSON.stringify({active:true,title:'توصيل مجاني',min_total:100,free_delivery:true})]);
 const ahmad=await customer('0944300011','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000c411',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300011'},address:'المزة'})])).order;
 await c.deliver(o.id);
 await c.giveBack(o.id);
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o.id]);
 // She gets back all she paid; the captain collected 223 for the products and gave them back, and kept nothing of his 7.
 assert.deepEqual(r.customer,{paid:230,returned:230,net:0});
 assert.deepEqual(r.captain,{collected:223,returned:223,owes:0});
 assert.equal(r.fees.total,7);
 assert.equal(r.balanced,false);
});
