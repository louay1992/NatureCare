// «أعد الطلب» after a campaign ended (A25: «لا يعاد استخدام كود حملة انتهت»): the old order's discount is not carried
// into today's price; she sees what it cost then and what it costs now.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

test('customer reorder | an ended discount from the old order is not applied now',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const offer=await c.call('admin','select admin_save_offer($1,$2::jsonb)',[null,JSON.stringify({title:'خصم الورد',description:'',kind:'discount',
  scope:'products',product_ids:[id(1)],discount_type:'percent',discount_value:20,starts_at:new Date(Date.now()-86400000).toISOString(),
  ends_at:new Date(Date.now()+86400000).toISOString(),active:true})]);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 assert.deepEqual(q.lines.map(l=>[l.unit_price,l.offer?.title]),[[93,'خصم الورد']]);
 const old=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000f031',q.quote.id,JSON.stringify(contact)])).order;
 await c.deliver(old.id);

 await c.call('admin','select admin_offer_action($1,$2)',[offer.id,'end']);
 const r=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.equal(r.status,'ok');
 assert.deepEqual(r.lines.map(l=>[l.then_unit_price,l.now_unit_price,l.change]),[[93,115,'up']]);
 assert.deepEqual(r.quote.lines.map(l=>[l.unit_price,l.offer??null]),[[115,null]]);
 assert.deepEqual([r.totals.then_total,r.totals.now_total],[193,237]);
});
