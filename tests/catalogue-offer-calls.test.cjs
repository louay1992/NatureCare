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
 // The unchanged tier and deal lists (order_tiers, basket_tiers, daily_deals, combo_offers) count their own limited
 // offers once each, so one call may ask offer_used at most twice per limited live offer, never once per product.
 const limited=Number((await db.query(`select count(*) n from product_offers f where f.active and f.starts_at<=now()
  and (f.ends_at is null or f.ends_at>now()) and f.total_limit is not null`)).rows[0].n);
 for(const [role,rpc,sql,args] of [['A1','commerce_catalog','select commerce_catalog()'],
  ['sup','supervisor_storefront_catalog','select supervisor_storefront_catalog()'],['cap1','captain_catalog','select captain_catalog(null)'],
  ['cap1','captain_catalog','select captain_catalog($1)',[c.orders.A1]],['admin','admin_catalogue','select admin_catalogue()'],
  ['anon','customer_store','select customer_store($1)',[c.code]],['A1','personal_order_context','select personal_order_context(null)']]){
  await db.exec('begin');
  await c.as(role,rpc);
  const n=await calls(db,()=>db.query(sql,args||[]));
  await db.exec('reset role');
  await db.exec('rollback');
  assert.deepEqual({...n,offer_used:n.offer_used<=2*limited},
   {offer_used:true,offer_covers:0,offer_covers_before_customer_app:0,offer_for:0,free_offer_for:0,multibuy_for:0,delivery_offer_for:0},
   `${role} ${sql} ${JSON.stringify(n)} (limited ${limited})`);
 }
});
