// The labels lane sends only the availability states that changed (owner's condition). Every order and stock move
// touches its products' labels (an `a` row), and the first sync after it computes those labels again; most come out as
// the kept label. That sync, like every other viewer, is sent only the labels a device may not hold: those that
// flipped (an `L` row in its window, or a recomputed label that differs from the kept one) and those no device was
// sent yet. Every viewer ends exact: one that recomputes, one whose cursor predates the kept labels, and a fresh install.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync,assembleLabels,empty}=require('./support/catalogue-sync-client.cjs');
const {D}=require('./support/catalogue-delta-fixture.cjs');
const {id}=require('./database-fixture.cjs');

const labels=async(c,role)=>{const r=await c.call(role,'select marketer_availability_catalogue()');delete r.checked_at;return r;};
const sent=lanes=>[...new Set(lanes.flatMap(l=>[...Object.keys(l.set||{}),...(l.del||[])]))].sort();

test('catalogue labels | only the labels that changed are sent, to every viewer',async t=>{
 const {c,states}=await syncFixture(t,{viewers:['A1','A2','sup','B1']});
 const one=async(v,label)=>{
  const r=await sync(c,v,states[v]);states[v]=r.state;
  assert.deepEqual(assembleLabels(states[v]),await labels(c,v),`${label} · ${v}: labels exact`);
  assert.ok(r.stats.answers.every(a=>!a.labels||a.labels.all!==true)||label==='first download',`${label} · ${v}: no lane of every label`);
  return sent(r.stats.answers.map(a=>a.labels).filter(Boolean));
 };
 for(const v of ['A1','A2','sup','B1'])await one(v,'first download');

 // A captain of the main warehouse: its open orders in an area count as demand there. (A captain is a geography
 // change, an `A` row: the stock round below takes it, so that the orders' syncs are plain subset lanes.)
 const cap=(await c.raw(`insert into captains(id,name,phone,email,warehouse_id,delivery_fee,active)
  values(gen_random_uuid(),'Captain labels','0945000888','cap-labels@test',$1,0,true) returning id`,[id(3)]))[0].id;
 // N products with plenty of stock and k with a single unit left, all in the main warehouse.
 const plenty=[150,151,152,153,154,155].map(D),last=[160,161].map(D);
 await c.raw('update stock set qty=50 where product_id=any($1::uuid[])',[plenty]);
 await c.raw('update stock set qty=1 where product_id=any($1::uuid[])',[last]);
 for(const v of ['A1','A2','sup','B1'])await one(v,'stock set');

 let n=0;
 const order=async products=>{
  n++;
  await c.raw(`insert into orders(id,customer_name,customer_phone,status,items_total,total,list_total,captain_id,area_id)
   values($1,'Changed '||$2,'09450000'||lpad($2::text,2,'0'),'new',0,0,0,$3,$4)`,[D(980+n),n,cap,c.area]);
  await c.raw(`insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty)
   select $1,x,1,1,1,0 from unnest($2::uuid[]) x`,[D(980+n),products]);
 };
 const stale=async ids=>(await c.raw('select count(*)::int n from unnest(naturecare_private.catalogue_label_stale($1::uuid[]))',[ids]))[0].n;
 const snapshot=async()=>(await labels(c,'A1')).products;

 await t.test('an order touching N products where no label flips sends no label, even to the sync that recomputes them',async()=>{
  const before=await snapshot();
  await order(plenty);
  const after=await snapshot();
  for(const p of plenty)assert.deepEqual(after[p],before[p],'precondition: no label flipped');
  assert.equal(await stale(plenty),plenty.length,'precondition: the order made every touched label stale');
  assert.deepEqual(await one('A1','no flip'),[],'A1 recomputed the N labels and is sent none of them');
  assert.equal(await stale(plenty),0,'A1 computed and kept them');
  for(const v of ['A2','sup'])assert.deepEqual(await one(v,'no flip'),[],`${v}: no label sent`);
 });

 await t.test('an order where k of its products flip sends exactly those k, to every viewer',async()=>{
  const before=await snapshot();
  await order([...plenty,...last]);
  const after=await snapshot();
  for(const p of plenty)assert.deepEqual(after[p],before[p],'precondition: the plenty labels did not flip');
  for(const p of last)assert.notDeepEqual(after[p],before[p],'precondition: the last-unit labels flipped');
  for(const v of ['A1','A2','sup'])assert.deepEqual(await one(v,'k flip'),[...last].sort(),`${v}: exactly the k flips`);
 });

 await t.test('a viewer whose cursor predates the kept labels recomputes them and is sent only the flips',async()=>{
  // B1 last synced before both orders. Another order makes the plenty labels stale again; B1 syncs first and computes
  // them itself (none flips against the kept label), while its window holds the `L` rows of the k flips.
  await order(plenty);
  assert.equal(await stale(plenty),plenty.length,'precondition: stale again');
  assert.deepEqual(await one('B1','late viewer'),[...last].sort(),'B1: the k flips it missed, not the N it recomputed');
  for(const v of ['A1','A2','sup'])assert.deepEqual(await one(v,'after the late viewer'),[],`${v}: no label sent`);
 });

 await t.test('a fresh install gets every label, exact',async()=>{
  states.A2=empty();
  const r=await sync(c,'A2',states.A2);states.A2=r.state;
  assert.ok(r.stats.answers.some(a=>a.labels&&a.labels.all===true),'a complete set carries every label');
  assert.deepEqual(assembleLabels(states.A2),await labels(c,'A2'),'fresh install exact');
 });
});
