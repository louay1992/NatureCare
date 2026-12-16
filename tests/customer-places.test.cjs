// Where a customer can have her order delivered (docs/customer-app-plan.ar.md §5.1, A15): the areas her store serves,
// how (to the street, to the door, by a shipping company) and at what fee, and a clear refusal for an area nobody serves.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer places | she sees each active area with its fee, the door option, and whether it is served',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.raw('update commerce_settings set door_delivery_enabled=true, door_delivery_fee=8');
 await c.call('admin','select commerce_save($1,$2,$3::jsonb)',['area',null,JSON.stringify({name:'Kafarsouseh',province_id:c.province,delivery_fee:9})]);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const places=await call(ahmad,'select customer_places($1)',[codes.sara]);
 assert.equal(places.door_fee,8);
 const [province]=places.provinces;
 assert.equal(province.name,'Damascus');
 assert.deepEqual(province.areas.map(a=>[a.name,a.fee,a.door,a.served,a.fulfillment]).sort(),
  [['Kafarsouseh',9,true,false,'delivery'],['Mazza',7,true,true,'delivery']]);
});

test('customer places | a quote for an area nobody serves is refused by its name, before anything is priced',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const empty=await c.call('admin','select commerce_save($1,$2,$3::jsonb)',['area',null,JSON.stringify({name:'Kafarsouseh',province_id:c.province,delivery_fee:9})]);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 await assert.rejects(call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,empty,JSON.stringify([{product_id:id(1),qty:1}]),'{}']),
  e=>/AREA_UNSERVED/.test(e.message)&&/Kafarsouseh/.test(e.detail));
 assert.equal(await c.count('select count(*) n from customer_quotes'),0);
 await assert.rejects(call(ahmad,'select customer_places($1)',['ZZZZZ9']),/NOT_LINKED/);
});
