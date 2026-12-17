// «يظهر في تطبيق الزبون» (docs/customer-app-plan.ar.md §5.6; the owner, 17 December 2026): NatureCare may keep one of its
// offers out of the customer app. Such an offer is not named in the customer's store, not in her seller's showcase or
// list of NatureCare's offers, and not applied to the customer's quote or order; the sellers' own orders keep it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const ROSE=id(1);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();

test('customer app offers | an offer kept out of the customer app is neither shown nor applied there; the seller\'s own order keeps it',async t=>{
 const s=await shop(t);
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const card=async()=>(await s.call(ahmad,'select customer_store($1)',[s.codes.sara])).products.find(p=>p.id===ROSE);
 const quote=()=>s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [s.codes.sara,s.c.province,s.c.area,JSON.stringify([{product_id:ROSE,qty:1}]),'{}']);
 const sellerQuote=()=>s.c.call('Sara','select commerce_quote_order($1,$2,$3::jsonb)',[s.c.province,s.c.area,JSON.stringify([{product_id:ROSE,qty:1,profit:5}])]);
 const listed=async()=>(await s.c.call('Sara','select showcase_open()')).company_offers.map(o=>o.id);
 const offer=await s.c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'خصم الورد',description:'',kind:'discount',
  scope:'products',product_ids:[ROSE],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true})]);
 assert.equal(offer.customer_app,true,'shown in the customer app unless the console says otherwise');
 const shown=await card();
 assert.equal(shown.offer.id,offer.id);
 const discounted=(await quote()).lines[0].unit_price;
 assert.ok(discounted<115);
 assert.deepEqual(await listed(),[offer.id]);
 const seller=(await sellerQuote()).items[0].unit_price;

 const off=await s.c.call('admin','select admin_offer_customer_app($1,$2)',[offer.id,false]);
 assert.equal(off.customer_app,false);
 const hidden=await card();
 assert.deepEqual([hidden.offer,hidden.regular_price,hidden.price],[null,null,115]);
 assert.deepEqual((await quote()).lines.map(l=>[l.unit_price,l.offer??null]),[[115,null]]);
 assert.deepEqual(await listed(),[],'not in her list of NatureCare offers: her customers never see it');
 assert.equal((await sellerQuote()).items[0].unit_price,seller,'her own orders keep it');
 // Only the console's administration may change it.
 await assert.rejects(s.c.call('Sara','select admin_offer_customer_app($1,$2)',[offer.id,true]));
 assert.equal((await s.c.call('admin','select admin_offer_customer_app($1,$2)',[offer.id,true])).customer_app,true);
 assert.equal((await card()).offer.id,offer.id);
});
