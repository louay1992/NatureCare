// A cash shipping order on the receipt (docs/customer-app-plan.ar.md, phase 4): the collection fee is part of the total,
// so the receipt names it and its amounts add up to the total; the lines carry no console list price.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer order receipt | a cash shipping order names its collection fee and its amounts add up to the total',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const zone=await c.call('admin','select commerce_save($1,null,$2::jsonb)',['area',JSON.stringify({name:'Qudsaya',province_id:c.province,delivery_fee:15})]);
 const carrier=await c.call('admin','select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'Zajil',remit_days:5,cod_fee_percent:2})]);
 await c.call('admin','select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[zone],'shipping',carrier,id(2),15,3]);
 await c.call('cap1','select captain_save_shipping_fees($1,null,$2::jsonb)',[carrier,JSON.stringify([{from:0,to:null,fee:5}])]);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,zone,JSON.stringify([{product_id:id(1),qty:1}]),JSON.stringify({payment_method:'cash'})]);
 const placed=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000c301',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'قدسيا'})])).order;
 const {money,lines}=(await call(ahmad,'select customer_order_view($1)',[placed.id])).order;
 assert.deepEqual([money.items_total,money.area_fee,money.door_fee,money.collection_fee,money.total],[115,18,0,5,138]);
 assert.equal(money.items_total-money.discount+money.area_fee+money.door_fee+money.collection_fee-money.delivery_discount,money.total);
 assert.ok(lines.length===1&&lines.every(l=>!('list_price' in l)));
});
