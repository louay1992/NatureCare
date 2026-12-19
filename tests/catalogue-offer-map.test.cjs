// The set-based offer engine (docs/offer-engine-performance.ar.md): naturecare_private.offer_map answers, for every
// product at once, exactly what the per-product functions answer one product at a time. The per-product functions stay
// for quotes and orders, so this test also catches a later change to one of them that offer_map does not follow.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');
const {catalogue,P}=require('./catalogue-offer-fixture.cjs');

test('offer engine | offer_map equals offer_for, free_offer_for, multibuy_for and delivery_offer_for on every product',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await catalogue(db);
 const products=(await c.raw('select id from products order by id')).map(r=>r.id);
 assert.equal(products.length,33);
 // created_at breaks a tie of position (and of price or discount) before the id: in each pair below the older offer
 // has the larger id, so an engine that skipped created_at would pick the other one.
 const winners=Object.fromEntries((await db.query(`select product_id,discount->>'id' discount,free->>'id' free,
   multibuy->>'id' multibuy,delivery->>'id' delivery from naturecare_private.offer_map('customer')`)).rows.map(r=>[r.product_id,r]));
 assert.deepEqual([winners[P(13)]?.discount,winners[P(17)]?.free,winners[P(16)]?.multibuy,winners[P(18)]?.delivery],
  [c.offers[62],c.offers[64],c.offers[66],c.offers[67]]);
 // Both channels, and both audiences: the sellers' (every offer) and the customer app's (customer_app offers only).
 for(const audience of ['','customer_app'])for(const channel of ['customer','personal']){
  await db.exec('begin');
  await db.query("select set_config('naturecare.offer_audience',$1,true)",[audience]);
  const rows=await db.query(`select p.id,naturecare_private.offer_for(p.id,$1,null) discount,naturecare_private.free_offer_for(p.id,$1) free,
    naturecare_private.multibuy_for(p.id,$1) multibuy,naturecare_private.delivery_offer_for(p.id,$1) delivery from products p order by p.id`,[channel]);
  const expected=Object.fromEntries(rows.rows.filter(r=>r.discount||r.free||r.multibuy||r.delivery).map(r=>[r.id,r]));
  const map=await db.query('select product_id id,discount,free,multibuy,delivery from naturecare_private.offer_map($1) order by product_id',[channel]);
  const got=Object.fromEntries(map.rows.map(r=>[r.id,r]));
  assert.deepEqual(got,expected,`${channel} channel, audience «${audience||'sellers'}»`);
  // The JSON text too: the catalogues send these objects as they are.
  for(const id of Object.keys(expected))for(const k of ['discount','free','multibuy','delivery'])
   assert.equal(JSON.stringify(got[id][k]),JSON.stringify(expected[id][k]));
  // A subset of products, and one kind at a time, give the same rows.
  const some=products.filter((_,i)=>i%3===0);
  const part=await db.query('select product_id id,discount,free,multibuy,delivery from naturecare_private.offer_map($1,$2::uuid[]) order by product_id',[channel,some]);
  assert.deepEqual(Object.fromEntries(part.rows.map(r=>[r.id,r])),Object.fromEntries(Object.entries(expected).filter(([id])=>some.includes(id))));
  for(const kind of ['discount','free','multibuy','delivery']){
   const one=await db.query(`select product_id id,${kind} v from naturecare_private.offer_map($1,null,array[$2]) where ${kind} is not null order by product_id`,[channel,kind]);
   assert.deepEqual(Object.fromEntries(one.rows.map(r=>[r.id,r.v])),
    Object.fromEntries(Object.entries(expected).filter(([,r])=>r[kind]).map(([id,r])=>[id,r[kind]])),kind);
  }
  await db.exec('rollback');
 }
});
