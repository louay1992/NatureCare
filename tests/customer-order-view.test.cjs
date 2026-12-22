// The order screen (docs/customer-app-plan.ar.md, section 4.4; phase 4): only the customer who confirmed an order reads
// it. Anyone else, and an order the seller typed on her phone (ق8), reads exactly like an order that does not exist.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

test('customer order view | another customer and an order the seller typed on her phone read as not found',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const order=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000e001',q.quote.id,JSON.stringify(contact)])).order;
 await c.place('Sara',id(70),[{product_id:id(1),qty:1,profit:2}]);
 await c.raw("update orders set customer_phone='0944300001' where entry_channel='seller'");
 const seller=(await c.raw("select id from orders where entry_channel='seller'"))[0].id;
 assert.deepEqual((await call(ahmad,'select customer_my_orders($1,null,20)',['all'])).orders.map(o=>o.id),[order.id]);
 const reem=await customer('0944300002','ريم');
 assert.deepEqual((await call(reem,'select customer_my_orders($1,null,20)',['all'])).orders,[]);
 assert.equal((await call(ahmad,'select customer_order_view($1)',[order.id])).status,'ok');
 assert.deepEqual(await call(reem,'select customer_order_view($1)',[order.id]),{status:'not_found'});
 assert.deepEqual(await call(ahmad,'select customer_order_view($1)',[seller]),{status:'not_found'});
 assert.deepEqual(await call(ahmad,'select customer_order_view($1)',['00000000-0000-4000-8000-0000000000ff']),{status:'not_found'});
});
