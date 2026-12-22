// A cash shipping order on the console's reconciliation (docs/customer-app-plan.ar.md, phase 4): the shipping company
// collects the whole total from the customer and keeps the delivery and collection fees; the captain owes the products.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {shop,id}=require('./customer-fixture.cjs');

test('customer money | a cash shipping order shows the collection fee and what the shipping company collects and keeps',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const zone=await c.call('admin','select commerce_save($1,null,$2::jsonb)',['area',JSON.stringify({name:'Qudsaya',province_id:c.province,delivery_fee:15})]);
 const carrier=await c.call('admin','select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'Zajil',remit_days:5,cod_fee_percent:2})]);
 await c.call('admin','select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[zone],'shipping',carrier,id(2),15,3]);
 await c.call('cap1','select captain_save_shipping_fees($1,null,$2::jsonb)',[carrier,JSON.stringify([{from:0,to:null,fee:5}])]);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,zone,JSON.stringify([{product_id:id(1),qty:1}]),JSON.stringify({payment_method:'cash'})]);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000c801',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'قدسيا'})])).order;
 await c.call('cap1','select shipping_contact($1,$2,null,true,true)',[o.id,'confirmed']);
 const receipt=randomUUID();
 await c.raw(`insert into naturecare_private.shipping_receipts(id,order_id,actor_id,request_id,object_name,file_name,mime_type,size_bytes,kind,confirmed_at)
  values($1,$2,$3,$4,$5,'notice.jpg','image/jpeg',1000,'handoff',now())`,[receipt,o.id,c.who('cap1').uid,randomUUID(),o.id+'/'+receipt]);
 await c.call('cap1','select shipping_handoff($1,$2,$3,null)',[o.id,'ZJ-8001',receipt]);
 await c.call('cap1','select shipping_deliver($1,null)',[o.id]);
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o.id]);
 assert.deepEqual(r.fees,{area:18,door:0,collection:5,total:23});
 assert.deepEqual(r.carrier,{collects:138,keeps:23,state:'settled'});
 assert.deepEqual(r.customer,{paid:138,returned:0,net:138});
 assert.deepEqual(r.captain,{collected:115,returned:0,owes:115});
 assert.equal(r.carrier.collects-r.carrier.keeps,r.captain.owes);
 assert.equal(r.balanced,true);
});
