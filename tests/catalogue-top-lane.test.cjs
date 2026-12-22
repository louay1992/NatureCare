// A daily deal's sale moves only its remaining count (gap plan step 3c). The top-level keys show the live daily deal
// with `remaining`, and the `remaining` lane already carries that count by offer id; the client sets it on every
// object of the top-level keys with that id (never below 0, as daily_deals shows it). A sale of a daily deal therefore
// no longer rebuilds the top-level keys: the answer is the lane alone, and the assembled catalogue stays deep-equal to a
// fresh read. A basket or order tier's sale still rebuilds them (its gift count and its presence depend on the sales).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture}=require('./support/catalogue-sync-client.cjs');
const {P,D,id}=require('./support/catalogue-delta-fixture.cjs');

test('catalogue top lane | a daily deal sale is its remaining count only',async t=>{
 const {c,check}=await syncFixture(t,{viewers:['A1','sup']});
 const deal=id(506);  // the fixture's live daily deal, limited to 10
 await check('first download');
 const left=async()=>Number(await c.one('select total_limit-naturecare_private.offer_used(id) from product_offers where id=$1',[deal]));
 const sale=async(n,qty)=>{
  await c.raw(`insert into orders(id,customer_name,customer_phone,status,items_total,total,list_total)
   values($1,'Deal '||$2,'09330000'||lpad($2::text,2,'0'),'new',0,0,0)`,[D(940+n),n]);
  await c.raw(`insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty,offer)
   values($1,$2,$3,1,1,0,jsonb_build_object('id',$4::text,'role','discounted'))`,[D(940+n),P(4),qty,deal]);
 };

 await t.test('a sale that leaves units: the lane only, no top-level keys',async()=>{
  const before=await left();
  assert.ok(before>=3,`${before} left`);
  await sale(1,1);
  const s=await check('one sold');
  for(const [v,x] of Object.entries(s)){
   assert.equal(x.answers[0].remaining?.[deal],before-1,`${v}: the remaining lane`);
   assert.ok(!('top' in x.answers[0]),`${v}: the top-level keys are not rebuilt`);
  }
 });

 await t.test('the last units: still deep-equal (remaining 0 on the deal, its cards patched)',async()=>{
  await sale(2,await left());
  await check('sold out');
 });
});
