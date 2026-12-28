// The guest store's read is stopped by the server after 3 seconds, and a store of the whole catalogue took over 2
// (20261224030000). The two functions it rewrites answer exactly as the ones they replace: every store as a customer sees
// it, every seller's showcase, and the price lines with no saved profits, no published prices and hidden products.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chainAround}=require('./support/catalogue-delta-fixture.cjs');

const MIGRATION=fs.readdirSync(path.join(__dirname,'../supabase/migrations')).find(f=>/_customer_store_quick\.sql$/.test(f));
const ROLLBACK=path.join(__dirname,'../docs/verification/customer-store-quick-rollback.sql');
const BODIES=`select p.proname,p.prosrc,p.provolatile,p.prosecdef,p.proconfig::text,p.proacl::text,l.lanname from pg_proc p join pg_language l on l.oid=p.prolang
 where p.oid in ('naturecare_private.store_card(jsonb,jsonb,jsonb)'::regprocedure,'naturecare_private.showcase_lines(jsonb,jsonb,jsonb,jsonb,jsonb,boolean)'::regprocedure) order by 1`;
const LINES='select naturecare_private.showcase_lines($1::jsonb,$2::jsonb,$3::jsonb,$4::jsonb,$5::jsonb,$6) r';

test('a store, a showcase and its price lines answer as they did',async t=>{
 assert.ok(MIGRATION,'the migration is there');
 let catalog,prices,bodies;
 const read=async c=>{
  const out={},ask=async(key,sql,args)=>{out[key]=(await c.db.query(sql,args)).rows[0].r;};
  // As a guest: a call that carries a seller's claims can be priced as hers.
  await c.db.exec("reset role;select set_config('request.jwt.claims','',false)");
  const {rows:stores}=await c.db.query('select code from seller_stores order by code');
  for(const s of stores)await ask('store '+s.code,'select customer_store($1) r',[s.code]);
  const ids=catalog.products.map(p=>p.id),some=JSON.stringify(ids.filter((_,i)=>i%7===0)),none='[]';
  for(const [key,args] of Object.entries({
   published:[catalog,prices,prices,none,none,true],
   hidden:[catalog,prices,prices,some,some,true],
   draft:[catalog,prices,{},some,none,false],
   'no profits':[catalog,null,null,null,null,true],
   'over the ceiling':[catalog,Object.fromEntries(Object.keys(prices).map(k=>[k,100000])),prices,none,none,true],
   'JSON null':[catalog,'null','null','null','null',true],
   'a list for the profits':[catalog,[],['x'],none,none,true],
   'a text for the profits':[catalog,'"x"','"x"',none,none,true],
   'no products':[{products:[]},prices,prices,none,none,true],
   'no catalogue':[{},prices,prices,none,none,null]}))
   await ask('lines '+key,LINES,args.map(a=>a&&typeof a==='object'?JSON.stringify(a):a));
  for(const role of ['A2','B1','sup','supB']){
   // The checks of her published offers came later (20261227000000).
   const {published_offer_checks:_,...showcase}=await c.call(role,'select showcase_open()');out['showcase '+role]=showcase;
  }
  await c.db.exec('reset role');
  return out;
 };
 // Compare through the last migration before global profit bands deliberately changed which products are priced.
 const {c,state}=await chainAround(t,{before:MIGRATION,until:'20261231035800_list_sorts.sql',inside:async c=>{
  const {rows:[p]}=await c.db.query('select jsonb_object_agg(id,3) prices from products');
  prices=p.prices;
  catalog=await c.call('A2','select commerce_catalog()');
  if(!catalog.products)catalog=Object.values(catalog)[0];
  await c.raw(`update seller_showcases set prices=$1::jsonb,published=(select published from seller_showcases where published is not null limit 1)
   ||jsonb_build_object('hidden',jsonb_build_array($2::text),'hidden_offers','[]'::jsonb)`,[JSON.stringify(prices),catalog.products[3].id]);
  await c.raw("update seller_stores set status='active',published_revision=1");
  bodies=(await c.db.query(BODIES)).rows;
  return read(c);
 }});
 const shown=Object.entries(state).filter(([k,v])=>k.startsWith('store ')&&v.products?.length>100);
 assert.ok(shown.length>=3,'the stores show the whole catalogue');
 assert.ok(shown.some(([,v])=>v.products.some(p=>p.deals.length))&&shown.some(([,v])=>v.products.some(p=>p.options.length>1)),'with offers and options');
 assert.ok(new Set(state['lines hidden'].map(l=>l.status)).size>1&&state['lines draft'].every(l=>!l.live),'hidden and unpublished lines');
 assert.deepEqual(state['lines no products'],[]);
 await c.db.exec('reset role;begin');
 assert.deepEqual(await read(c),state);
 const after=(await c.db.query(BODIES)).rows;
 assert.deepEqual(after.map(f=>[f.proacl,f.provolatile,f.prosecdef,f.proconfig]),bodies.map(f=>[f.proacl,f.provolatile,f.prosecdef,f.proconfig]),'the same rights');
 assert.ok(after.every((f,i)=>f.prosrc!==bodies[i].prosrc));
 await c.db.exec(fs.readFileSync(ROLLBACK,'utf8'));
 assert.deepEqual((await c.db.query(BODIES)).rows,bodies,'the rollback puts both back');
 assert.deepEqual(await read(c),state);
 await c.db.exec('commit');
});
