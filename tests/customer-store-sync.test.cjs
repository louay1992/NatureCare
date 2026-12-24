// The store's conditional read (customer_store_sync): a device that kept a store names the answer it holds by its hash,
// and the server, which computes the store of this moment as customer_store does, says «same» in a few bytes when nothing
// a customer sees has changed. The comparison is of the whole answer, so no change can be missed: price, offer,
// availability, a product hidden or shown, the seller's arrangement, and a store paused or closed.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const ROSE=id(1);

test('customer store sync | «same» only while every byte a customer sees is the same',async t=>{
 const {c,codes}=await shop(t);
 const as=async(sql,params)=>{
  await c.db.exec('reset role');
  await c.db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");
  await c.db.exec('set role anon');
  try{return (await c.db.query(sql,params)).rows[0].r;}finally{await c.db.exec('reset role');}
 };
 const whole=code=>as('select customer_store($1) r',[code]);
 const sync=(code,known=null)=>as('select customer_store_sync($1,$2) r',[code,known]);

 const first=await sync(codes.sara);
 const {hash,...read}=first;
 assert.match(hash,/^[0-9a-f]{32}$/);
 assert.deepEqual(read,await whole(codes.sara),'a device without a copy gets the store as customer_store gives it');

 await t.test('nothing changed: a few bytes, and nothing of the store',async()=>{
  assert.deepEqual(await sync(codes.sara,hash),{status:'same',hash});
  assert.deepEqual(await sync(codes.sara,hash),{status:'same',hash},'and again');
 });
 await t.test('a hash that is not this store\'s answer brings the whole store',async()=>{
  for(const other of ['','0'.repeat(32),hash.toUpperCase(),'x'.repeat(5000)])assert.deepEqual(await sync(codes.sara,other),first,other.slice(0,40));
 });

 let known=hash;
 const changes=async(name,change)=>t.test(name,async()=>{
  await change();
  const next=await sync(codes.sara,known);
  assert.notEqual(next.status,'same',name);
  const {hash:now,...rest}=next;
  assert.deepEqual(rest,await whole(codes.sara));
  assert.notEqual(now,known);
  assert.deepEqual(await sync(codes.sara,now),{status:'same',hash:now});
  known=now;
 });
 await changes('a price',()=>c.raw('update products set price=price+7 where id=$1',[ROSE]));
 await changes('a description',()=>c.raw("update products set description='وصف جديد' where id=$1",[ROSE]));
 await changes('an offer that starts',()=>c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
  values($1,'Store-wide','discount','all','percent',10,99,true,now(),array['customer','personal'])`,[id(9903)]));
 await changes('an offer that ends',()=>c.raw('update product_offers set active=false where id=$1',[id(9903)]));
 await changes('a product hidden',()=>c.raw('update products set app_published=false where id=$1',[ROSE]));
 await changes('and shown again',()=>c.raw('update products set app_published=true where id=$1',[ROSE]));
 await changes('her own arrangement, published',async()=>{
  const s=await c.call('Sara','select showcase_open()');
  await c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,pins:[{id:ROSE,note:'المفضّل'}]}),s.draft_revision]);
  await c.call('Sara','select showcase_publish($1)',[(await c.call('Sara','select showcase_open()')).draft_revision]);
 });
 await t.test('what does not reach a customer is no change: her draft, before she publishes it',async()=>{
  const s=await c.call('Sara','select showcase_open()');
  await c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,identity:{...s.draft.identity,bio:'مسودة'}}),s.draft_revision]);
  assert.deepEqual(await sync(codes.sara,known),{status:'same',hash:known});
 });
 await t.test('a store she pauses, one that closes and a wrong code are answered as before, whatever the device holds',async()=>{
  await c.call('Sara','select showcase_set_status($1)',['paused']);
  assert.deepEqual(await sync(codes.sara,known),await whole(codes.sara));
  assert.equal((await sync(codes.sara,known)).status,'paused');
  await c.call('Sara','select showcase_set_status($1)',['active']);
  assert.deepEqual(await sync(codes.sara,known),{status:'same',hash:known},'back as it was');
  await c.raw("update marketers set active=false where name='Sara'");
  assert.deepEqual(await sync(codes.sara,known),{status:'closed'});
  for(const bad of ['ZZZZZ9','abc',"' or 1=1 --",'',null])assert.deepEqual(await sync(bad,known),{status:'not_found'});
 });
 await t.test('it runs with the caller\'s own rights and adds none: guests and customers may call it, nobody through PUBLIC',async()=>{
  const [f]=await c.raw(`select prosecdef definer,proconfig config,proacl::text acl from pg_proc where oid='public.customer_store_sync(text,text)'::regprocedure`);
  assert.equal(f.definer,false);
  assert.deepEqual(f.config,['search_path=""']);
  assert.doesNotMatch(f.acl,/[{,]=X/,'not granted to PUBLIC');
  for(const role of ['anon','authenticated'])assert.match(f.acl,new RegExp(`${role}=X`));
 });
});
