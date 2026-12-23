// «أعد الطلب» while new customer orders are paused, and after a return (A25; customer_submit_order's intake_paused):
// no quote is kept for an order that could not be confirmed, and pieces she sent back are not bought again by default.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

test('customer reorder | paused intake reads «intake_paused» with no quote kept; returned pieces are left out of the new order',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:3}]),'{}']);
 const old=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000f051',q.quote.id,JSON.stringify(contact)])).order;
 await c.deliver(old.id);
 // She sent one rose back.
 const ctx=await c.call('admin','select order_return_context($1)',[old.id]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',
  [id(192),old.id,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'أعادت قطعة']);

 await c.raw('update customer_app_settings set intake_paused=true');
 const quotes=await c.count('select count(*) n from customer_quotes');
 const paused=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.deepEqual([paused.status,paused.area.now.id,paused.store.name,paused.quote],['intake_paused',c.area,'معرض سارة',undefined]);
 assert.equal(await c.count('select count(*) n from customer_quotes'),quotes);

 await c.raw("update customer_app_settings set intake_paused=false, paused_areas=array[$1::uuid]",[c.area]);
 assert.equal((await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}'])).status,'intake_paused');

 await c.raw("update customer_app_settings set paused_areas='{}'");
 const r=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.equal(r.status,'ok');
 assert.deepEqual(r.lines.map(l=>[l.product_id,l.qty,l.then_unit_price,l.change]),[[id(1),2,115,'same']]);
 assert.deepEqual(r.request.items,[{product_id:id(1),qty:2}]);
});
