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
 'commerce_catalog_before_options','commerce_catalog_before_free_pieces','commerce_catalog_before_basket'];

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
 const out={};
 for(const size of [2000,5200]){
  await grow(c,size);
  const grownHead=id(200006);  // the second grown family, there at both sizes
  const row={};
  // A first read in a session plans every layer and reads the system catalogues; measure warm reads only.
  for(const [role,rpc] of [['A1','commerce_catalog'],['sup','supervisor_storefront_catalog']])await work(c,role,rpc,[c.drop]);
  for(const [role,rpc,label,fams] of cases)row[`${role} ${label}`]=await work(c,role,rpc,fams??[grownHead]);
  row['A1 full (before)']=await work(c,'A1','commerce_catalog',null);
  row['sup full (before)']=await work(c,'sup','supervisor_storefront_catalog',null);
  out[size]=row;
 }
 t.diagnostic(JSON.stringify(out));
 const subsets=Object.keys(out[2000]).filter(k=>!k.includes('(before)'));
 for(const key of subsets){
  const [small,large]=[out[2000][key],out[5200][key]];
  for(const w of [small,large]){
   assert.equal(w.products_seq_scans,0,`${key}: no sequential scan of products`);
   assert.ok(w.products_rows<=300,`${key}: ${w.products_rows} product rows read`);
   assert.ok(w.bytes<20000,`${key}: ${w.bytes} bytes`);
  }
  assert.ok(large.products_rows<=small.products_rows+5,`${key}: rows ${small.products_rows} → ${large.products_rows}`);
  assert.ok(large.buffers<=small.buffers*1.15+40,`${key}: buffers ${small.buffers} → ${large.buffers}`);
  assert.deepEqual(large.calls,small.calls,`${key}: the same function calls at both sizes`);
  for(const f of ['offer_used','team_margin','supervisor_unit_price','marketer_ceiling'])
   assert.ok(large.calls[f]<=40,`${key}: ${f} called ${large.calls[f]} times`);
 }
 // The old full read grows with the catalogue: it reads every product.
 for(const key of ['A1 full (before)','sup full (before)']){
  assert.ok(out[2000][key].products_rows>=2000&&out[5200][key].products_rows>=5200,`${key}: ${out[2000][key].products_rows} → ${out[5200][key].products_rows}`);
  assert.ok(out[5200][key].buffers>out[2000][key].buffers*2,`${key}: buffers grow`);
 }
});
