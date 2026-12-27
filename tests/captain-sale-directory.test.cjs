// Run every migration and compare the captain's paged cards to the existing order-edit catalogue.
// The catalogue fixture includes family options, offers by scope, gifts and an active daily deal.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id}=require('./database-fixture.cjs');
const {catalogue,P}=require('./catalogue-offer-fixture.cjs');

test('private sale directory, paging, permissions and pricing on the real chain',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await bootstrap(db);
  const c=await catalogue(db,'saledir');
  const directory=(cart=[],who='cap1')=>c.call(who,'select captain_sale_directory($1::uuid[])',[cart]);
  const page=(filter,offset=0,limit=32,who='cap1')=>c.call(who,'select captain_sale_selection($1::jsonb,$2,$3)',[JSON.stringify(filter),offset,limit]);
  const box=id(820),sachet=id(821);
  await c.raw('insert into warehouses(id,name) values($1,$2)',[id(822),'Other']);
  await c.raw("insert into products(id,name,price,cost) values($1,'Box',90,20),($2,'Sachet',10,3)",[box,sachet]);
  await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,3),($3,$2,90)',[id(3),box,id(822)]);
  await c.call('admin','select admin_save_product_pack($1,$2::jsonb)',[sachet,JSON.stringify({box_id:box,size:10})]);
  await c.raw("update products set barcode='6291041500213' where id=$1",[P(1)]);
  await c.raw("insert into products(id,name,price,cost) select ('aa77dd22-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'شامبو',100,20 from generate_series(1,65) n");
  const old=await c.call('cap1','select captain_catalog(null)');
  const expected=new Map(old.products.map(p=>[p.id,p]));
  await t.test('a guest, a different role and a forged warehouse cannot read the captain stock',async()=>{
   for(const role of ['anon','customer','A1','admin']){
    const denied=role==='anon'?/permission denied/:/غير مسموح/;
    await assert.rejects(directory([box],role),denied);
    await assert.rejects(page({ids:[box]},0,32,role),denied);
   }
   for(const proc of ['captain_sale_cards(uuid,uuid[])','captain_sale_index(uuid,text,text,text,uuid[])']){
    assert.equal(await c.one("select has_function_privilege('authenticated',$1,'execute')",['naturecare_private.'+proc]),false);
   }
   assert.equal((await page({ids:[box],warehouse_id:id(822)})).products[0].available,3);
  });
  await t.test('the first read only restores cart lines and the active daily offer with the same gift/discount tiers',async()=>{
   const initial=await directory();
   assert.equal(initial.schema,1);
   assert.deepEqual(initial.products,[expected.get(P(4))]);
   for(const key of ['daily_deals','basket_offers','order_offers'])assert.deepEqual(initial[key],old[key]);
   assert.equal(initial.categories.reduce((n,r)=>n+r.total,0),old.products.length);
   const cart=await directory([P(1),P(8),P(8),P(40),P(41),P(42),P(4)]);
   assert.deepEqual(new Set(cart.products.map(p=>p.id)),new Set([P(1),P(8),P(4),P(42)]));
   for(const p of cart.products)assert.deepEqual(p,expected.get(p.id));
   await assert.rejects(directory(Array(101).fill(P(1))),/100/);
  });
  await t.test('every card matches the old contract including offers and pack availability, even past a page boundary',async()=>{
   const seen=new Set();
   for(const cat of (await directory()).categories){
    let available=0;
    for(let offset=0;offset<cat.total;offset+=32){
     const rows=await page({category:cat.name},offset,1000);
     assert.equal(rows.total,cat.total);
     assert.equal(rows.products.length,Math.min(32,cat.total-offset));
     for(const p of rows.products){
      assert.ok(!seen.has(p.id),'pages do not overlap');seen.add(p.id);
      assert.deepEqual(p,expected.get(p.id));
      if(p.available>0)available++;
     }
    }
    assert.equal(cat.available,available);
    assert.equal((await page({category:cat.name,available:true})).total,available);
   }
   assert.deepEqual(seen,new Set(expected.keys()));
   const units=await page({ids:[sachet]});
   assert.deepEqual(units.boxes,[expected.get(box)]);
   assert.equal(units.products[0].available,30);
  });
  await t.test('only explicit selections, Arabic barcode scans, favourites, recent and literal text',async()=>{
   for(const filter of [{},null,{ids:[]},{available:true},{search:'   '},{search:'%'},{category:'الكل'},{barcode:'6291'}])
    assert.deepEqual(await page(filter),{schema:1,total:0,products:[],boxes:[]});
   for(const filter of [{search:'rOsE'},{search:'٦٢٩١٠٤'},{barcode:'۶۲۹۱۰۴۱۵۰۰۲۱۳'},{ids:[P(1),P(1),P(40)]}])
    assert.deepEqual((await page(filter)).products,[expected.get(P(1))]);
   assert.equal((await page({search:'aa77DD22'})).total,65);
   assert.equal((await page({search:'شامبو'},64)).products.length,1);
   assert.equal((await page({search:'شامبو',available:true})).total,0);
   assert.equal((await page({search:'شامبو'},100)).products.length,0);
  });
  await t.test('a repeated sale refreshes current prices and stock and keeps the existing submission guard',async()=>{
   const item=P(8),gift=P(44),key=id(830);
   const submit=()=>c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[key,JSON.stringify([{product_id:item,qty:1,profit:0}])]);
   const first=await submit();
   assert.equal((await submit()).order_id,first.order_id);
   const current=await page({ids:[item,gift]});
   for(const row of current.products)assert.equal(row.available,expected.get(row.id).available-1);
   assert.equal(current.products.length,2);
   await c.raw('update products set price=price+5 where id=$1',[item]);
   const latest=(await directory([item])).products.find(p=>p.id===item);
   assert.equal(latest.admin_price,expected.get(item).admin_price+5);
   assert.equal(latest.free_offer.gift_product_id,gift);
  });
 }finally{await db.close();}
});
