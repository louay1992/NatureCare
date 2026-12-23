// «أعد الطلب» to another area, to an area nobody serves now, and from a paused store (A25: «تغير المنطقة»).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

test('customer reorder | another area she names is priced with its fee and said changed; an unserved area and a paused store create no quote',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const old=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000f041',q.quote.id,JSON.stringify(contact)])).order;
 await c.deliver(old.id);
 const area=async(name,fee)=>{
  await c.call('admin','select commerce_save($1,$2,$3::jsonb)',['area',null,JSON.stringify({name,province_id:c.province,delivery_fee:fee})]);
  return (await c.raw('select id from delivery_areas where name=$1',[name]))[0].id;
 };
 const kafar=await area('Kafarsouseh',9), far=await area('Faraway',4);
 await c.call('admin','select save_captain_areas($1,$2,$3)',[id(2),[kafar],[]]);

 const moved=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,JSON.stringify({area:kafar})]);
 assert.equal(moved.status,'ok');
 assert.deepEqual([moved.area.changed,moved.area.then.name,moved.area.now.name],[true,'Mazza','Kafarsouseh']);
 assert.deepEqual([moved.totals.then_delivery,moved.totals.now_delivery,moved.quote.total],[7,9,124]);
 assert.equal(moved.request.area,kafar);

 const unserved=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,JSON.stringify({area:far})]);
 assert.deepEqual([unserved.status,unserved.area.now.name,unserved.quote],['area_unserved','Faraway',undefined]);
 await assert.rejects(call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,JSON.stringify({area:'nowhere'})]),/AREA/);

 await c.call('Sara','select showcase_set_status($1)',['paused']);
 const paused=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.deepEqual([paused.status,paused.store.name,paused.quote],['paused','معرض سارة',undefined]);
});
