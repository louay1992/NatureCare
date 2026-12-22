// The owner's correction §20.4 of the change-only catalogue: a one-product change must not recompute the catalogue on
// the server. On the delta fixture grown to 2,000 and then 5,200 SKUs, the seller catalogue run for one family
// (naturecare.catalogue_fams) is measured as database work, not only bytes: rows read from products and its scans
// (pg_stat_xact_user_tables), shared buffers hit and read (EXPLAIN ANALYZE BUFFERS), and the call counts of offer_used,
// the price helpers, team_margin and every layer (pg_stat_xact_user_functions). That work is bounded by the family and
// its expansions and does not grow with the catalogue beyond index depth, while the full path (the old reload) grows
// with every SKU. The numbers are printed as a diagnostic for the performance notes.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');
const {deltaCatalogue,P,id}=require('./support/catalogue-delta-fixture.cjs');

const FUNCTIONS=['offer_used','offer_map','supervisor_unit_price','team_price_valid','team_margin','marketer_ceiling',
 'marketer_limited_ceiling','attach_deal_offers','with_rankings','with_options','with_deal_offers','seller_catalog',
 'commerce_catalog_before_club','commerce_catalog_before_rankings','commerce_catalog_before_offers',
 'commerce_catalog_before_options','commerce_catalog_before_free_pieces','commerce_catalog_before_basket',
 // The top-level keys' builders: called only when the top-level keys are rebuilt.
 'basket_tiers','order_tiers','daily_deals','combo_list','price_guidance'];
const TOP=['basket_tiers','order_tiers','daily_deals','combo_list','price_guidance'];
const topCalls=calls=>TOP.reduce((n,f)=>n+Number(calls[f]??0),0);

// Grow the catalogue to `total` SKUs: families of three (a head and two options, with stock) and standalone products
// in both categories, each head complementing the previous one, a third of them pinned by team B, published long ago.
async function grow(c,total){
 const have=Number((await c.raw('select count(*) n from products'))[0].n);
 const n=total-have;
 if(n<=0)return;
 // Every block of 6 starts with a head and its two options; the other three stand alone. Each call starts a new block.
 const start=c.grown??0;
 const ids=Array.from({length:n},(_,i)=>id(200000+start+i));
 c.grown=start+Math.ceil(n/6)*6;
 const role=i=>{const k=i%6;return k===0?'head':k<3?'option':'solo';};
 const heads=[],isHead=[],options=[];
 ids.forEach((x,i)=>{if(role(i)==='option')options.push([x,i]);else{heads.push(x);isHead.push(role(i)==='head');}});
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,family_name,option_name,option_value,option_position)
  select g.id,'Grown '||lpad((g.n+$5)::text,5,'0'),15+(g.n*13)%600,5+(g.n*7)%90,case when g.n%2=0 then $2::uuid else $3::uuid end,20,true,
   now()-interval '40 days','grown '||g.n,
   case when g.head then 'Grown '||g.n end,case when g.head then 'الحجم' end,case when g.head then 'صغير' end,0
  from unnest($1::uuid[],$4::boolean[]) with ordinality g(id,head,n)`,[heads,c.care,c.hair,isHead,start]);
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,family_id,option_value,option_position)
  select o.id,'Grown option '||o.i,20+(o.i*11)%500,6,$3::uuid,20,true,now()-interval '40 days','option '||o.i,o.head,'خيار '||o.k,o.k
  from unnest($1::uuid[],$2::uuid[],$4::int[],$5::int[]) o(id,head,i,k)`,
  [options.map(([x])=>x),options.map(([,i])=>ids[i-(i%6)]),c.care,options.map(([,i])=>start+i),options.map(([,i])=>i%6)]);
 await c.raw('insert into stock(warehouse_id,product_id,qty) select $1,x,4 from unnest($2::uuid[]) x',[id(3),ids]);
 await c.raw(`insert into team_product_margins(team_id,product_id,margin) select $1,x,6+(n%9) from unnest($2::uuid[]) with ordinality u(x,n) where n%3=0`,
  [c.teams.B,heads]);
 await c.raw(`insert into product_relations(product_id,related_id,kind,position)
  select h.x,lag(h.x) over (order by h.n),'complement',0 from unnest($1::uuid[]) with ordinality h(x,n) offset 1`,[heads]);
 await c.raw('select naturecare_private.refresh_catalogue_ranks()');
 await c.raw('analyze');
}

async function stats(db){
 const r=(await db.query(`select
   (select coalesce(sum(seq_scan),0) from pg_stat_xact_user_tables where schemaname='public' and relname='products')::int seq,
   (select coalesce(sum(coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0)),0) from pg_stat_xact_user_tables where schemaname='public' and relname='products')::int rows,
   (select coalesce(jsonb_object_agg(funcname,calls),'{}') from pg_stat_xact_user_functions where funcname = any($1)) calls`,[FUNCTIONS])).rows[0];
 return r;
}

// The database work of one catalogue read as the viewer, with or without a family set.
async function work(c,role,rpc,fams){
 const db=c.db;
 await db.exec("reset role;begin;set local track_functions='all'");
 try{
  if(fams)await db.query("select set_config('naturecare.catalogue_fams',$1,true)",[`{${fams.join(',')}}`]);
  await c.as(role,rpc);await db.exec('reset role');
  const a=await stats(db);
  await c.as(role,rpc);
  const started=Date.now();
  const plan=(await db.query(`explain (analyze, buffers, format json) select ${rpc}()`)).rows[0]['QUERY PLAN'][0].Plan;
  const ms=Date.now()-started;
  await db.exec('reset role');
  const b=await stats(db);
  await c.as(role,rpc);
  const bytes=Number((await db.query(`select octet_length(${rpc}()::text) b`)).rows[0].b);
  const calls=Object.fromEntries(FUNCTIONS.map(f=>[f,Number(b.calls[f]??0)-Number(a.calls[f]??0)]));
  return {products_seq_scans:b.seq-a.seq,products_rows:b.rows-a.rows,buffers:Number(plan['Shared Hit Blocks']??0)+Number(plan['Shared Read Blocks']??0),ms,bytes,calls};
 }finally{await db.exec('reset role;rollback');}
}

// The viewer's cursor as of now: every page of a sync from her last cursor (the first time, a complete set).
const cursors=new Map();
async function cursorOf(c,role,rpc){
 const prev=cursors.get(role)??null;
 let a=await c.call(role,`select ${rpc}($1,null)`,[prev],rpc);
 while(a.page)a=await c.call(role,`select ${rpc}($1,$2)`,[prev,a.page],rpc);
 cursors.set(role,a.cursor);
 return a.cursor;
}
// A sale of a limited card offer (a 'u' row): one order line naming the offer.
let sales=0;
async function sale(c){
 const offer=await c.one(`select id from product_offers where total_limit is not null and kind='discount' and style='regular' and active
  and scope in ('products','category') and total_limit-naturecare_private.offer_used(id)>=10 order by total_limit-naturecare_private.offer_used(id) desc, id limit 1`);
 assert.ok(offer,'the fixture has a limited card offer');
 const product=await c.one(`select coalesce(o.product_ids[1],(select p.id from products p where p.category_id=o.category_id
  and p.archived_at is null order by p.id limit 1)) from product_offers o where o.id=$1`,[offer]);
 const order=id(900000+(++sales));
 await c.raw(`insert into orders(id,customer_name,customer_phone,status,items_total,total,list_total) values($1,'Load','0933000000','new',0,0,0)`,[order]);
 await c.raw(`insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty,offer)
  values($1,$2,1,1,1,0,jsonb_build_object('id',$3::text,'role','discounted'))`,[order,product,offer]);
}
// The database work of one sync call from a cursor, measured like work().
async function syncWork(c,role,rpc,cursor){
 const db=c.db;
 await db.exec("reset role;begin;set local track_functions='all'");
 try{
  const a=await stats(db);
  await c.as(role,rpc);
  const started=Date.now();
  const plan=(await db.query(`explain (analyze, buffers, format json) select ${rpc}($1,null)`,[cursor])).rows[0]['QUERY PLAN'][0].Plan;
  const ms=Date.now()-started;
  await db.exec('reset role');
  const b=await stats(db);
  await c.as(role,rpc);
  const answer=(await db.query(`select ${rpc}($1,null) r`,[cursor])).rows[0].r;
  const calls=Object.fromEntries(FUNCTIONS.map(f=>[f,Number(b.calls[f]??0)-Number(a.calls[f]??0)]));
  return {products_seq_scans:b.seq-a.seq,products_rows:b.rows-a.rows,buffers:Number(plan['Shared Hit Blocks']??0)+Number(plan['Shared Read Blocks']??0),
   ms,bytes:Buffer.byteLength(JSON.stringify(answer)),calls,top:!!answer.top,cards:(answer.cards||[]).length};
 }finally{await db.exec('reset role;rollback');}
}

test('catalogue subset work | one family costs the same database work at 2,000 and 5,200 SKUs',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await deltaCatalogue(db);
 for(const role of ['A2','B1','sup','supB'])await c.call(role,'select showcase_open()');
 const famOf=async x=>(await c.raw('select coalesce(family_id,id) f from products where id=$1',[x]))[0].f;
 const cases=[['A1','commerce_catalog','Rose',[await famOf(P(1))]],['B1','commerce_catalog','Rose',[await famOf(P(1))]],
  ['A1','commerce_catalog','Drop999 family',[c.drop]],['B1','commerce_catalog','Drop999 family (dropped for B)',[c.drop]],['sup','supervisor_storefront_catalog','Rose',[await famOf(P(1))]],
  ['A1','commerce_catalog','a grown family',null]];
 const out={};const flips={};
 for(const size of [2000,5200]){
  await grow(c,size);
  const grownHead=id(200006);  // the second grown family, there at both sizes
  const row={};
  // A first read in a session plans every layer and reads the system catalogues; measure warm reads only.
  for(const [role,rpc] of [['A1','commerce_catalog'],['sup','supervisor_storefront_catalog']])await work(c,role,rpc,[c.drop]);
  for(const [role,rpc,label,fams] of cases)row[`${role} ${label}`]=await work(c,role,rpc,fams??[grownHead]);
  row['A1 full (before)']=await work(c,'A1','commerce_catalog',null);
  row['sup full (before)']=await work(c,'sup','supervisor_storefront_catalog',null);
  // The real RPC, not only the layer chain (review finding): a viewer's catalogue_sync after one product's price
  // change, and after a limited card offer's sale (the remaining lane), from a cursor taken just before.
  for(const [role,rpc] of [['A1','catalogue_sync'],['sup','supervisor_catalogue_sync']]){
   const before=await cursorOf(c,role,rpc);
   // +1000 hides no card from any team (gap plan step 2): no `ord`, so the top-level keys are not rebuilt.
   await c.raw('update products set price=price+1000 where id=$1',[id(200009)]);
   row[`${role} sync one price`]=await syncWork(c,role,rpc,before);
   const sold=await cursorOf(c,role,rpc);
   await sale(c);
   row[`${role} sync limited sale`]=await syncWork(c,role,rpc,sold);
  }
  // A price that flips the drop rule for team B (Drop999 at 999 is dropped for B, at 1000 it is not, and back) still
  // rebuilds the top-level keys: the card may appear in or vanish from B's collections and rankings.
  const flipFrom=await cursorOf(c,'B1','catalogue_sync');
  await c.raw('update products set price=case when price=999 then 1000 else 999 end where id=$1',[c.drop]);
  flips[size]=await syncWork(c,'B1','catalogue_sync',flipFrom);
  await c.raw('update products set price=case when price=999 then 1000 else 999 end where id=$1',[c.drop]);  // back: dropped for B
  out[size]=row;
 }
 for(const size of [2000,5200])assert.ok(topCalls(flips[size].calls)>0,`${size}: a flipping price rebuilds the top-level keys`);
 t.diagnostic(JSON.stringify(out));
 const subsets=Object.keys(out[2000]).filter(k=>!k.includes('(before)'));
 for(const key of subsets){
  const [small,large]=[out[2000][key],out[5200][key]];
  // A sync after a price change rebuilds the top-level keys (the price can hide a card from a team); at 2,000 SKUs the
  // planner may read the small products table whole for the basket tiers' gifts, cheaper than index lookups there. The
  // bound that matters is the large size: no sequential scan, and a fixed number of product rows.
  const sizes=key.includes(' sync ')?[large]:[small,large];
  for(const w of sizes){
   assert.equal(w.products_seq_scans,0,`${key}: no sequential scan of products`);
   assert.ok(w.products_rows<=300,`${key}: ${w.products_rows} product rows read`);
   assert.ok(w.bytes<20000,`${key}: ${w.bytes} bytes`);
   if(key.includes(' sync '))assert.equal(w.top,false,`${key}: the top-level keys are not recomputed`);
  }
  assert.ok(large.products_rows<=small.products_rows+5,`${key}: rows ${small.products_rows} → ${large.products_rows}`);
  assert.ok(large.buffers<=small.buffers*1.15+40,`${key}: buffers ${small.buffers} → ${large.buffers}`);
  assert.deepEqual(large.calls,small.calls,`${key}: the same function calls at both sizes`);
  if(key.includes(' sync '))assert.equal(large.cards,0,`${key}: no full card is sent`);
  // A price that hides nothing and a sale of a card offer rebuild no top-level key, and read a bounded number of
  // product rows at both sizes (gap plan step 2).
  if(key.includes(' sync '))for(const w of [small,large]){
   assert.equal(topCalls(w.calls),0,`${key}: no top-level key is rebuilt (${JSON.stringify(w.calls)})`);
   assert.ok(w.products_rows<=200,`${key}: ${w.products_rows} product rows read`);
  }
  for(const f of ['offer_used','team_margin','supervisor_unit_price','marketer_ceiling'])
   assert.ok(large.calls[f]<=40,`${key}: ${f} called ${large.calls[f]} times`);
 }
 // The old full read grows with the catalogue: it reads every product.
 for(const key of ['A1 full (before)','sup full (before)']){
  assert.ok(out[2000][key].products_rows>=2000&&out[5200][key].products_rows>=5200,`${key}: ${out[2000][key].products_rows} → ${out[5200][key].products_rows}`);
  assert.ok(out[5200][key].buffers>out[2000][key].buffers*2,`${key}: buffers grow`);
 }
});

// Re-measure of 21 Dec (doc §21.7): on the load seed a narrow sync read about 1,000 product rows whatever the change,
// because offer_map looked up the family of every product listed by a live offer (or in its collection) before
// joining the few asked products. With 450 listed products and a 300-item collection on offer, a sync after one price,
// and after five descriptions and five prices (the load model's «small» change), still reads a bounded number.
test('catalogue subset work | a narrow sync reads few product rows however many products the live offers list',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await deltaCatalogue(db);
 await grow(c,2000);
 const solos=(await c.raw("select id from products where name like 'Grown %' and family_id is null and family_name is null order by id")).map(r=>r.id);
 const options=(await c.raw("select p.id from products p join products h on h.id=p.family_id where h.name like 'Grown %' order by p.id")).map(r=>r.id);
 assert.ok(solos.length>=320&&options.length>=450,`${solos.length} solos, ${options.length} options`);
 const listed=[...solos.slice(0,300),...options.slice(0,150)];
 await c.raw(`insert into product_offers(id,title,kind,scope,product_ids,discount_type,discount_value,position,active,starts_at,channels)
  select md5('listed-offer'||g.n)::uuid,'Listed '||g.n,'discount','products',($1::uuid[])[g.n*3+1:g.n*3+3],'amount',1,100+g.n,true,
   now()-interval '1 day',array['customer','personal']
  from generate_series(0,149) g(n)`,[listed]);
 await c.raw("insert into product_collections(id,name,kind,position,active) values(md5('big-collection')::uuid,'Big','curated',9,true)");
 await c.raw("insert into product_collection_items(collection_id,product_id,position) select md5('big-collection')::uuid,x,k from unnest($1::uuid[]) with ordinality u(x,k)",
  [options.slice(150,450)]);
 await c.raw(`insert into product_offers(id,title,kind,scope,collection_id,discount_type,discount_value,position,active,starts_at,channels)
  values(md5('big-offer')::uuid,'Big -1','discount','collection',md5('big-collection')::uuid,'amount',1,99,true,now()-interval '1 day',array['customer','personal'])`);
 await c.raw('analyze');
 const singles=solos.slice(300);
 const out={};
 for(const [role,rpc] of [['A1','catalogue_sync'],['sup','supervisor_catalogue_sync']]){
  await cursorOf(c,role,rpc);
  let before=await cursorOf(c,role,rpc);
  await c.raw('update products set price=price+1000 where id=$1',[singles[20]]);
  out[`${role} one price`]=await syncWork(c,role,rpc,before);
  before=await cursorOf(c,role,rpc);
  await c.raw("update products set description=description||' ' where id=any($1)",[singles.slice(0,5)]);
  await c.raw('update products set price=price+1000 where id=any($1)',[singles.slice(5,10)]);
  out[`${role} small`]=await syncWork(c,role,rpc,before);
 }
 t.diagnostic(JSON.stringify(Object.fromEntries(Object.entries(out).map(([k,w])=>[k,{rows:w.products_rows,ms:w.ms,cards:w.cards,top:w.top}]))));
 for(const [k,w] of Object.entries(out)){
  assert.equal(w.top,false,`${k}: the top-level keys are not recomputed`);
  assert.ok(w.products_rows<=300,`${k}: ${w.products_rows} product rows read`);
 }
});
