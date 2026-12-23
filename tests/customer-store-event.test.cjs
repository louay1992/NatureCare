// The customer's store during a store-wide event (review of 22 December 2026): a product hidden and shown again while the
// event's pages are still being computed for the sellers is back at the very next read, at the event's price.
//
// How that store reads the catalogue (apps/customer/src/useStore.ts, api.ts): one call for each visit
// and each retry, which reads the seller's whole catalogue as of that moment and the prices she published. It has no
// cursor, no page, no memo and no `wait`, so the sellers' sync (catalogue_sync) and its event never hold it back.
// customer_store_sync computes that same whole answer and only leaves it out when the device already holds it
// (tests/customer-store-sync.test.cjs); customer_store itself is what it asks on a server without that function.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {shop,id}=require('./customer-fixture.cjs');

const ROSE=id(1),EVENT='00000000-0000-4000-8000-000000009903';

test('customer store | hidden then shown during a store-wide event: back at the next read, at the event\'s price',async t=>{
 const {c,codes,publish}=await shop(t);
 const guest=async code=>{
  await c.db.exec('reset role');
  await c.db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");
  await c.db.exec('set role anon');
  return (await c.db.query('select customer_store($1) r',[code])).rows[0].r;
 };
 codes.sup=await publish('sup','معرض المشرفة');
 // Rose is pinned in both stores, so it has more than one place to be back in.
 for(const name of ['Sara','sup']){
  const s=await c.call(name,'select showcase_open()');
  await c.call(name,'select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,pins:[{id:ROSE,note:'المفضّل'}]}),s.draft_revision]);
  await c.call(name,'select showcase_publish($1)',[(await c.call(name,'select showcase_open()')).draft_revision]);
 }
 const stores=Object.entries({Sara:codes.sara,sup:codes.sup});
 const rose=store=>store.products.find(p=>p.id===ROSE);
 const before={};
 for(const [name,code] of stores){before[name]=await guest(code);assert.ok(rose(before[name]),name);assert.deepEqual(before[name].pins.map(p=>p.id),[ROSE]);}
 const cursor={Sara:(await c.call('Sara','select catalogue_sync(null,null)')).cursor,sup:(await c.call('sup','select supervisor_catalogue_sync(null,null)')).cursor};
 // Every slot that computes an event's pages is held by other connections: the sellers' own sync answers `wait`.
 await c.db.exec(`reset role;create or replace function naturecare_private.catalogue_wide_slot(p_aud uuid,p_kind "char") returns boolean
  language sql volatile security definer set search_path='' as $$ select false $$`);
 await c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
  values($1,'Store-wide','discount','all','percent',10,99,true,now(),array['customer','personal'])`,[EVENT]);
 const waits=async()=>{for(const [name,rpc] of [['Sara','catalogue_sync'],['sup','supervisor_catalogue_sync']])
  assert.equal((await c.call(name,`select ${rpc}($1,null)`,[cursor[name]])).mode,'wait',name+': the event is still being prepared');};
 await waits();
 const during={};
 for(const [name,code] of stores){
  during[name]=rose(await guest(code));
  assert.equal(during[name].offer.id,EVENT,name);
  assert.ok(during[name].price<rose(before[name]).price,name+': the event\'s price, at once');
  // What the seller's own full read has at this moment, and the profit of 5 she published.
  const own=await c.call(name,`select ${name==='sup'?'supervisor_storefront_catalog':'commerce_catalog'}()`);
  assert.equal(during[name].price,own.products.find(p=>p.id===ROSE).price+5,name);
 }
 await c.raw('update products set app_published=false where id=$1',[ROSE]);
 for(const [name,code] of stores){const s=await guest(code);assert.equal(rose(s),undefined,name+': hidden');assert.deepEqual(s.pins,[],name);}
 await c.raw('update products set app_published=true where id=$1',[ROSE]);
 await waits();
 for(const [name,code] of stores){
  const s=await guest(code);
  assert.deepEqual(rose(s),during[name],name+': back before the event ends, as it was');
  assert.deepEqual(s.pins.map(p=>p.id),[ROSE],name);
 }
 // So is the end of the event.
 await c.raw('update product_offers set active=false where id=$1',[EVENT]);
 for(const [name,code] of stores)assert.deepEqual(rose(await guest(code)),rose(before[name]),name+': the event is over');
});

test('customer store | one answer of this moment for each visit: the store asks customer_store(_sync), never the sellers\' sync',()=>{
 const src=path.join(__dirname,'../apps/customer/src');
 const files=fs.readdirSync(src,{recursive:true}).filter(f=>/\.tsx?$/.test(f));
 const rpcs=new Set(files.flatMap(f=>[...fs.readFileSync(path.join(src,f),'utf8').matchAll(/rpc\/(\w+)/g)].map(m=>m[1])));
 assert.ok(rpcs.has('customer_store'));
 assert.ok(rpcs.has('customer_store_sync'));
 assert.deepEqual([...rpcs].filter(n=>/catalog/.test(n)),[]);
});
