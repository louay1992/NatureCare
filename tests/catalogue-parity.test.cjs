// The set-based offer engine (20261219140000_set_based_offers.sql, docs/offer-engine-performance.ar.md) changes how
// the catalogues are computed, never what they answer. The old answers are read in bootstrap's beforeMigration hook,
// on the chain as it stood before the migration, inside the transaction that then runs the migration, so now() is the
// same instant for both. Every RPC whose answer goes through the replaced functions is asked by every role of the
// performance plan's matrix, and the JSON text must be identical, errors included.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {P,OURS,permissions,beforeAndAfter}=require('./catalogue-offer-fixture.cjs');

test('catalogue parity | the set-based offer engine answers every catalogue exactly as before',async t=>{
 const {db,c,before,rights,after}=await beforeAndAfter(t);
 assert.ok(before,`${OURS} ran on the chain`);

 await t.test('every RPC, every role: the same JSON text and the same errors',()=>{
  assert.deepEqual(Object.keys(after),Object.keys(before));
  for(const key of Object.keys(before))assert.equal(after[key],before[key],key);
 });
 await t.test('permissions: unchanged everywhere; the two new helpers are callable by no role',async()=>{
  const now=await permissions(db), added={};
  for(const f of Object.keys(now.functions).filter(f=>!(f in rights.functions))){added[f]=now.functions[f].callers;delete now.functions[f];}
  assert.deepEqual({added,...now},{added:{'naturecare_private.attach_deal_offers(jsonb,jsonb,jsonb,uuid)':[],
   'naturecare_private.offer_map(text,uuid[],text[])':[]},...rights});
 });
 await t.test('account switch: B, asked right after A in the same session, gets her own team\'s prices',()=>{
  // Rose at the 10% offer (admin price 90): team A pins 14% on Rose (103), team B's default is 12% (101).
  const rose=key=>JSON.parse(after[key]).products.find(p=>p.id===P(1));
  assert.deepEqual([rose('A1 · commerce_catalog').price,rose('B1 · commerce_catalog').price,rose('B1 · commerce_catalog').offer.id],
   [103,101,c.offers[1]]);
 });
 await t.test('money rule: a discount whose team price rounds below the offer price hides the product from team sellers',()=>{
  // Drop costs 2 and its offer takes 40% off: 1.2. A team margin of 10% or 12% gives 1.32 or 1.34, rounded to 1, below
  // 1.2, so supervisor_unit_price has no price for it. The old loops skipped such a product; so must the new layers.
  for(const [when,answers] of [['before',before],['after',after]]){
   const ids=key=>JSON.parse(answers[key]).products.map(p=>p.id);
   const drop=JSON.parse(answers['cap1 · captain_catalog']).products.find(p=>p.id===P(25));
   assert.deepEqual(drop&&[drop.admin_price,drop.offer.id],[1.2,c.offers[19]],`${when}: the captain sees Drop at the offer price`);
   for(const key of ['A1 · commerce_catalog','B1 · commerce_catalog','cap1 · captain_catalog(marketer order)','A1 · personal_order_context']){
    assert.ok(ids(key).includes(P(20)),`${when}: ${key} lists the products`);
    assert.ok(!ids(key).includes(P(25)),`${when}: ${key} hides Drop`);
   }
  }
 });
 await db.exec('rollback');
});
