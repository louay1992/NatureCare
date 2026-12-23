// «أعد الطلب» (docs/customer-app-plan.ar.md, phase 4; A25): an old order at today's prices, shown before anything is
// created. Confirming it is the existing customer_submit_order with the fresh quote.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

test('customer reorder | the same prices read «same» with a fresh quote, nothing is created until she confirms it',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const old=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000f001',q.quote.id,JSON.stringify(contact)])).order;
 await c.deliver(old.id);
 const orders=await c.count('select count(*) n from orders');
 const items=await c.count('select count(*) n from order_items');

 const r=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.equal(r.status,'ok');
 assert.deepEqual(r.lines.map(l=>[l.product_id,l.option_id??null,l.qty,l.then_unit_price,l.now_unit_price,l.change]),[[id(1),null,2,115,115,'same']]);
 assert.deepEqual(r.missing,[]);
 assert.deepEqual([r.totals.then_total,r.totals.now_total],[237,237]);
 assert.deepEqual([r.area.changed,r.area.then.id,r.area.now.id],[false,c.area,c.area]);
 assert.deepEqual([r.store.name,r.store.changed],['معرض سارة',false]);
 assert.equal(r.quote.status,'ok');
 assert.equal(r.quote.total,237);
 assert.ok(r.quote.quote.id);
 // The preview writes no order and no line.
 assert.equal(await c.count('select count(*) n from orders'),orders);
 assert.equal(await c.count('select count(*) n from order_items'),items);

 // Her yes is the existing submit with the fresh quote: a new order with a new number, the old one as it was.
 const done=await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000f002',r.quote.quote.id,JSON.stringify(contact)]);
 assert.equal(done.status,'ok');
 assert.notEqual(done.order.order_no,old.order_no);
 const [was]=await c.raw('select status,total::float8 total from orders where id=$1',[old.id]);
 assert.deepEqual(was,{status:'delivered',total:237});
});
