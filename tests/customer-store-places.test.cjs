// The guest's places (owner's assignment of 25 December 2026, "Customer store v2"): before she gives a phone number, a
// guest of an open store picks her area. customer_store_places(code) answers, for anon and signed-in callers alike,
// what customer_places answers a linked customer (door_fee, provinces, areas with fee, fulfillment, shipping company,
// door, served), with no link and no account; a store that is not open is refused. customer_places is unchanged. An
// area's fee is never missing in the data (delivery_areas.delivery_fee is not null): a 0 is a fee the administration
// saved, and it comes back as 0.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer store places | a guest reads the places of an open store, as a linked customer does',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.raw("update commerce_settings set door_delivery_enabled=true,door_delivery_fee=8");
 await c.call('admin','select commerce_save($1,$2,$3::jsonb)',['area',null,JSON.stringify({name:'Free area',province_id:c.province,delivery_fee:0})]);
 const guest=async code=>{
  await c.db.exec('reset role');
  await c.db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");
  await c.db.exec('set role anon');
  try{return (await c.db.query('select customer_store_places($1) r',[code])).rows[0].r;}finally{await c.db.exec('reset role');}
 };
 const layla=await customer('0944500001','ليلى');
 await call(layla,'select customer_link($1,false)',[codes.sara]);
 const linked=await call(layla,'select customer_places($1)',[codes.sara]);
 const open=await guest(codes.sara);
 assert.deepEqual(open,linked);
 assert.equal(open.door_fee,8);
 const areas=open.provinces.flatMap(p=>p.areas);
 assert.ok(areas.length>=2);
 assert.equal(areas.find(a=>a.name==='Free area').fee,0);
 for(const a of areas)assert.deepEqual(Object.keys(a).filter(k=>!['id','name','fee','fulfillment','shipping_company','door','served'].includes(k)),[]);
 // Signed in, not linked: the same answer.
 const muna=await customer('0944500003','منى');
 assert.deepEqual(await call(muna,'select customer_store_places($1)',[codes.sara]),linked);
 // Not open, or not a store: refused.
 await c.call('Sara','select showcase_set_status($1)',['paused']);
 await assert.rejects(()=>guest(codes.sara),e=>e.code==='55000');
 await assert.rejects(()=>guest('ZZZZZ9'),e=>e.code==='55000');
 await assert.rejects(()=>guest("' or 1=1"),e=>e.code==='55000');
 const [r]=await c.raw(`select has_function_privilege('anon','public.customer_store_places(text)','execute') anon,
  has_function_privilege('authenticated','public.customer_store_places(text)','execute') auth`);
 assert.deepEqual(r,{anon:true,auth:true});
 assert.equal(await c.count("select count(*) n from pg_attribute where attrelid='public.delivery_areas'::regclass and attname='delivery_fee' and attnotnull"),1);
});
