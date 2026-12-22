// The labels lane sends flips only (gap plan step 4). Every order touches its products' labels (an `a` row), but most
// orders change no label. The session that computes a touched product's label again logs an `L` row for it when the
// label's key differs from the cached one (or the product had none); the lane then carries:
//   (i)  the products with an `L` row in the viewer's window (compact rows too, for a cursor older than the log),
//   (ii) the products this call computed again itself whose label differs from the kept one (or had none),
// and `del` for touched products that can no longer be shown and whose label a device may hold. A touched product whose
// cached label is fresh and did not flip is not sent. After every step the merged labels equal
// marketer_availability_catalogue() for every viewer.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync,assembleLabels}=require('./support/catalogue-sync-client.cjs');
const {D}=require('./support/catalogue-delta-fixture.cjs');

const labels=async(c,role)=>{const r=await c.call(role,'select marketer_availability_catalogue()');delete r.checked_at;return r;};

test('catalogue label flips | the labels lane carries the labels that changed',async t=>{
 const {c,states,viewers}=await syncFixture(t,{viewers:['A1','A2','sup']});
 const run=async label=>{
  const out={};
  for(const v of viewers){
   const r=await sync(c,v,states[v]);states[v]=r.state;out[v]=r.stats;
   assert.deepEqual(assembleLabels(states[v]),await labels(c,v),`${label} · ${v}`);
   out[v].lane=out[v].answers.map(a=>a.labels).filter(Boolean);
  }
  return out;
 };
 const sent=lane=>new Set(lane.flatMap(l=>[...Object.keys(l.set||{}),...(l.del||[])]));
 await run('first download');

 // Two products with plenty of stock, one with a single unit left.
 const [plenty,other,last]=[D(150),D(151),D(152)];
 await c.raw('update stock set qty=50 where product_id=any($1::uuid[])',[[plenty,other]]);
 await c.raw('update stock set qty=1 where product_id=$1',[last]);
 await run('stock set');
 let n=0;
 const order=async(product,qty=1)=>{
  n++;
  await c.raw(`insert into orders(id,customer_name,customer_phone,status,items_total,total,list_total)
   values($1,'Flip '||$2,'09440000'||lpad($2::text,2,'0'),'new',0,0,0)`,[D(960+n),n]);
  await c.raw('insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty) values($1,$2,$3,1,1,0)',[D(960+n),product,qty]);
 };

 await t.test('an order that changes no label sends no label',async()=>{
  const before=(await labels(c,'A1')).products[plenty];
  await order(plenty);
  assert.deepEqual((await labels(c,'A1')).products[plenty],before,'precondition: the label did not change');
  const s=await run('no flip');
  // The first viewer computed it again and found the kept label: no viewer is told anything.
  for(const v of viewers)assert.ok(!sent(s[v].lane).has(plenty),`${v}: ${JSON.stringify(s[v].lane)}`);
 });

 await t.test('a stock move that sells out sends exactly that product to every viewer',async()=>{
  const before=(await labels(c,'A1')).products[last];
  await c.raw('update stock set qty=0 where product_id=$1',[last]);
  assert.notDeepEqual((await labels(c,'A1')).products[last],before,'precondition: the label flipped');
  const s=await run('flip');
  for(const v of viewers)assert.deepEqual([...sent(s[v].lane)],[last],`${v}: ${JSON.stringify(s[v].lane)}`);
 });
});
