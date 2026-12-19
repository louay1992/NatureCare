// Call-count guard for the set-based offer engine (docs/offer-engine-performance.ar.md), independent of the machine:
// function calls counted by PostgreSQL (track_functions) inside one transaction. Before the engine, one catalogue
// asked offer_used and offer_covers once per product and offer (185,520 and 991,524 calls for 5,200 products).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');
const {catalogue}=require('./catalogue-offer-fixture.cjs');

const WATCHED=['offer_used','offer_covers','offer_covers_before_customer_app','offer_for','free_offer_for','multibuy_for','delivery_offer_for'];
// Calls made by one statement, read from the transaction's own counters before and after it.
async function calls(db,run){
 const read=async()=>Object.fromEntries((await db.query('select funcname f,calls n from pg_stat_xact_user_functions where funcname=any($1)',[WATCHED])).rows.map(r=>[r.f,Number(r.n)]));
 const a=await read();await run();const b=await read();
 return Object.fromEntries(WATCHED.map(f=>[f,(b[f]||0)-(a[f]||0)]));
}

test('offer engine calls | offer_map counts each limited live offer once and asks offer_covers never',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 await catalogue(db);
 await db.exec("set track_functions='all'");
 for(const [channel,audience] of [['customer',''],['customer','customer_app'],['personal','']]){
  await db.exec('begin');
  await db.query("select set_config('naturecare.offer_audience',$1,true)",[audience]);
  const limited=Number((await db.query(`select count(*) n from product_offers f where f.active and f.starts_at<=now()
   and (f.ends_at is null or f.ends_at>now()) and $1=any(f.channels) and f.total_limit is not null
   and f.kind in ('discount','bundle','gift','multibuy') and (f.customer_app or $2<>'customer_app')`,[channel,audience])).rows[0].n);
  assert.deepEqual(await calls(db,()=>db.query('select * from naturecare_private.offer_map($1)',[channel])),
   {offer_used:limited,offer_covers:0,offer_covers_before_customer_app:0,offer_for:0,free_offer_for:0,multibuy_for:0,delivery_offer_for:0},
   `${channel} ${audience}`);
  await db.exec('rollback');
 }
});

test('offer engine calls | no catalogue asks the per-product offer functions, and offer_used stays per offer',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await catalogue(db);
 await db.exec("set track_functions='all'");
 // offer_used, exactly. The sellers' catalogues ask offer_map for three kinds, which count each limited live offer of
 // those kinds once: 5 discounts (1, 3, 6, 7, 18), 3 bundles and gifts (21, 23, 28) and 2 multibuys (33, 34). The
 // unchanged basket, tier, deal and combo lists count their own offers (4 more; 6 more for personal orders, which ask
 // the basket lists twice and have no multibuy layer). The console's discount column asks for discounts only. One
 // call more than these is a regression; before the engine the same calls made hundreds (437 for commerce_catalog).
 for(const [role,rpc,sql,args,used] of [['A1','commerce_catalog','select commerce_catalog()',[],14],
  ['sup','supervisor_storefront_catalog','select supervisor_storefront_catalog()',[],14],
  ['cap1','captain_catalog','select captain_catalog(null)',[],14],['cap1','captain_catalog','select captain_catalog($1)',[c.orders.A1],14],
  ['admin','admin_catalogue','select admin_catalogue()',[],5],['anon','customer_store','select customer_store($1)',[c.code],14],
  ['A1','personal_order_context','select personal_order_context(null)',[],14]]){
  await db.exec('begin');
  await c.as(role,rpc);
  const n=await calls(db,()=>db.query(sql,args));
  await db.exec('reset role');
  await db.exec('rollback');
  assert.deepEqual(n,
   {offer_used:used,offer_covers:0,offer_covers_before_customer_app:0,offer_for:0,free_offer_for:0,multibuy_for:0,delivery_offer_for:0},
   `${role} ${sql}`);
 }
});
