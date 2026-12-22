// The copy kept on the phone when a load ends while a wide event waits (review of the combined version, 22 December 2026).
// The waits' narrow parts are on screen but her cursor is still the old one, and the delta since that cursor does not name
// a top-level key that went back to its value there (a basket tier that started and ended), nor a card of a wide page whose
// base is still the event before her cursor. Written together, the later content and the earlier cursor left an ended tier
// in the cart, or an ended offer on 177 products, and no later sync repaired it. The copy is therefore the one at the
// cursor (workspaceSync.ts copyAtCursor). Driven by the app's own sync, merge and paged copy
// against the real server functions.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {isDeepStrictEqual}=require('node:util');
const {syncFixture}=require('./support/catalogue-sync-client.cjs');
const {P,D}=require('./support/catalogue-delta-fixture.cjs');

for(const ready of [0,1])test(`catalogue sync | a copy kept while a wide event waits is exact after a relaunch, also when values went back (${ready} pages of the event ready)`,async t=>{
 const live='../apps/marketer/src/live/';
 const {createCatalogueSync}=await import(live+'catalogueSync/sync.ts');
 const {emptyState}=await import(live+'catalogueSync/merge.ts');
 const {catalogueStart,copyAtCursor,keptCursor}=await import(live+'workspaceSync.ts');
 const {createSnapshotPages}=await import(live+'cataloguePages.ts');
 const {c}=await syncFixture(t);
 const io={call:(name,a)=>c.call('A1',`select ${name}($1,$2)`,[a.p_cursor,a.p_page]),fallback:async()=>{throw Error('no full read')},sleep:async()=>{},random:()=>0.5};
 const run=state=>createCatalogueSync(io).run(state,{supervisorSale:false});
 // As the server sends it: the app marks each product with its own `open_profit`.
 const served=x=>JSON.parse(JSON.stringify(x??null),(k,v)=>k==='open_profit'?undefined:v);
 const wrong=async state=>{const truth=await c.call('A1','select commerce_catalog()');
  return Object.keys(truth).filter(k=>!isDeepStrictEqual(served(state.catalog[k]),truth[k]));};
 const held=(await run(emptyState())).state;
 assert.equal(copyAtCursor(held),held,'no wait: the copy is what she holds');
 // A store-wide offer whose pages no free slot computes, and a basket tier.
 const slot=await c.one(`select pg_get_functiondef('naturecare_private.catalogue_wide_slot(uuid,"char")'::regprocedure) d`);
 await c.raw('create sequence naturecare_private.test_slots');
 await c.raw(`create or replace function naturecare_private.catalogue_wide_slot(p_aud uuid,p_kind "char") returns boolean language sql volatile
  as 'select nextval(''naturecare_private.test_slots'')<=${ready}'`);
 await c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
  values($1,'Store-wide','discount','all','percent',4,1,true,now()-interval '1 hour',array['customer','personal'])`,[D(510)]);
 await c.raw(`insert into product_offers(id,title,kind,scope,min_total,discount_type,discount_value,position,active,starts_at,channels)
  values($1,'Basket tier','basket','all',150,'percent',7,1,true,now()-interval '1 hour',array['customer','personal'])`,[D(511)]);
 const out=await run(held);
 assert.equal(out.mode,'wait');
 const priced=state=>state.catalog.products.filter(p=>p.offer?.id===D(510)).length;
 assert.equal(priced(out.state)>0,ready>0,'the offer is on the cards of a ready page, and only there');
 assert.match(JSON.stringify(out.state.catalog.order_offers),/Basket tier/,'the tier is on her screen during the wait');
 // What App.tsx save() writes, through the real paged copy.
 const kept=copyAtCursor(out.state),records=new Map(),json=x=>JSON.parse(JSON.stringify(x));
 const pages={readManifest:async()=>records.get('m')??null,readPage:async n=>records.get(n),writePage:async(n,x)=>{records.set(n,json(x));},
  writeManifest:async m=>{records.set('m',json(m));},sweep:async()=>{}};
 await createSnapshotPages().write('workspace.x',{at:1,supervisorSale:false,snapshot:{profile:{},catalog:kept.catalog,orders:[]},
  catalogue:{cursor:kept.cursor,labels:kept.labels,nextChangeAt:kept.nextChangeAt}},pages);
 // The app is closed; both end; she opens it again.
 await c.raw(slot);
 await c.raw('update product_offers set active=false where id=any($1::uuid[])',[[D(510),D(511)]]);
 const copy=await createSnapshotPages().read('workspace.x',pages);
 copy.cursor=keptCursor(copy,null);
 let again=await run(catalogueStart({held:null,onScreen:undefined,kept:copy,supervisorSale:false}));
 assert.equal(again.mode,'delta','a relaunch is a delta, not a complete set');
 assert.deepEqual(await wrong(again.state),[]);
 await c.raw("update products set description='x' where id=$1",[P(5)]);
 again=await run(again.state);
 assert.deepEqual(await wrong(again.state),[]);
});

// The second reproducer of the review: another wide change commits between two pages of her run, so the next page is
// computed for that call and not kept, and the base of that page stays the event before her cursor.
test('catalogue sync | a copy kept during an event edited between two of its pages is exact once the event is over and she opens the app again',async t=>{
 const live='../apps/marketer/src/live/';
 const {createCatalogueSync}=await import(live+'catalogueSync/sync.ts');
 const {emptyState}=await import(live+'catalogueSync/merge.ts');
 const {catalogueStart,copyAtCursor}=await import(live+'workspaceSync.ts');
 const {c,db}=await syncFixture(t);
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  select ('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,'Extra '||lpad(n::text,3,'0'),20+n,5,$1,20,true,now()-interval '9 days','e' from generate_series(1,400) n`,[c.care]);
 await c.raw('select naturecare_private.refresh_catalogue_ranks()');
 // `n` wide slots are free, one per call; then every one is held by another connection.
 await c.raw('create table naturecare_private.test_free(n integer not null)');
 await c.raw('insert into naturecare_private.test_free values(1000000)');
 await db.exec(`reset role;alter function naturecare_private.catalogue_wide_slot(uuid,"char") rename to catalogue_wide_slot_free;
  create function naturecare_private.catalogue_wide_slot(p_aud uuid,p_kind "char") returns boolean language plpgsql volatile security definer set search_path='' as $$
  begin
   if current_setting('test.slot',true)='on' then return true; end if;
   update naturecare_private.test_free set n=n-1 where n>0;
   if not found then return false; end if;
   perform set_config('test.slot','on',true);
   return true;
  end $$;`);
 const free=n=>c.raw('update naturecare_private.test_free set n=$1',[n]);
 const offer=(n,title,percent)=>c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
  values($1,$2,'discount','all','percent',$3,0,true,now()-interval '1 hour',array['customer','personal'])`,[D(n),title,percent]);
 for(const [role,full,n] of [['A1','commerce_catalog',5000],['sup','supervisor_storefront_catalog',5010]]){
  let calls=0,between=null;
  const run=state=>createCatalogueSync({call:async(name,a)=>{if(calls++===1&&between)await between();return c.call(role,`select ${name}($1,$2)`,[a.p_cursor,a.p_page],name);},
   fallback:async()=>{throw Error('no full read')},sleep:async()=>{},random:()=>0.5}).run(state,{supervisorSale:role==='sup'});
  const settle=async state=>{await free(1000000);for(let i=0;i<20;i++){const out=await run(state);state=out.state;if(out.mode!=='wait')return state;}throw Error('never settled');};
  const served=x=>JSON.parse(JSON.stringify(x??null),(k,v)=>k==='open_profit'?undefined:v);
  const wrong=async state=>{const truth=served(await c.call(role,`select ${full}()`)),shown=served(state.catalog),by=new Map(shown.products.map(p=>[p.id,p]));
   return [...truth.products.filter(p=>!isDeepStrictEqual(p,by.get(p.id))).map(p=>p.name),...Object.keys(truth).filter(k=>k!=='products'&&!isDeepStrictEqual(shown[k],truth[k]))];};
  let held=await settle(emptyState());
  await offer(n,'Earlier event',2);
  held=await settle(held);
  await offer(n+1,'Flash',6);
  await free(2);calls=0;between=()=>c.raw('update product_offers set discount_value=8 where id=$1',[D(n+1)]);
  const out=await run(held);between=null;
  assert.equal(out.mode,'wait',role);assert.ok(out.state.wait.page>=1,'a page of the event was ready');
  const kept=JSON.parse(JSON.stringify(copyAtCursor(out.state)));
  await c.raw('update product_offers set active=false where id=$1',[D(n+1)]);
  let again=await settle(catalogueStart({held:null,onScreen:undefined,kept:{supervisorSale:role==='sup',cursor:kept.cursor,snapshot:{catalog:kept.catalog},catalogue:{labels:kept.labels}},supervisorSale:role==='sup'}));
  assert.deepEqual(await wrong(again),[],role+': after the relaunch');
  await c.raw("update products set description=description||'.' where id=$1",[P(5)]);
  again=await settle(again);
  assert.deepEqual(await wrong(again),[],role+': after another sync');
 }
});
