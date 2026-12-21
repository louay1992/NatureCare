// A geography change is processed in the background (owner's decision of 2026-12-20; review findings
// exactness-geography-slices-never-finish, night-perf-3, wide-geo-memo-1): past naturecare.catalogue_label_slice_over
// stale labels no sync computes them all; each writable sync runs one step of the labels' lap instead. So a few viewers
// who keep syncing long after the `A` row has left their window still end with every label right, and no device is left
// on a label from before the change. The thresholds are lowered so that the fixture's ~330 labels take several steps.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {isDeepStrictEqual}=require('node:util');
const {syncFixture,sync,assembleLabels}=require('./support/catalogue-sync-client.cjs');

const VIEWERS=['A1','sup'];

test('catalogue label lap | a geography change finishes through the syncs alone',async()=>{
 const t={after:()=>{}};
 const {c,states}=await syncFixture(t,{viewers:VIEWERS});
 await c.raw(`select set_config('naturecare.catalogue_label_slice_over','20',false),
  set_config('naturecare.catalogue_label_slice','40',false),set_config('naturecare.catalogue_label_lap_max','40',false),
  set_config('naturecare.catalogue_label_lap_every','0',false)`);
 const now=async v=>{const r=await c.call(v,'select marketer_availability_catalogue()');return {products:r.products,multi_provinces:r.multi_provinces};};
 const syncAll=async()=>{
  let right=true;
  for(const v of VIEWERS){
   const r=await sync(c,v,states[v]);states[v]=r.state;
   if(!isDeepStrictEqual(assembleLabels(states[v]),await now(v)))right=false;
  }
  return right;
 };
 await syncAll();
 // The only delivery area closes: nearly every label flips.
 await c.raw('update delivery_areas set active=false where id=$1',[c.area]);
 let rounds=0;
 while(rounds<30&&!(await syncAll()))rounds++;
 assert.ok(rounds>=2&&rounds<30,`every viewer's labels right after ${rounds} rounds of syncs (no single sync computes them all)`);
});

// At 10,000 sessions the syncs come many a second: the lap takes at most one step per naturecare.catalogue_label_lap_every
// (default 1 s), so its checks and labels stay a small, steady background load instead of one step in every sync.
test('catalogue label lap | one step per interval, whatever the number of syncs',async()=>{
 const t={after:()=>{}};
 const {c,states}=await syncFixture(t,{viewers:VIEWERS});
 await c.raw(`select set_config('naturecare.catalogue_label_slice_over','20',false),
  set_config('naturecare.catalogue_label_lap_max','40',false),set_config('naturecare.catalogue_label_lap_every','1 hour',false)`);
 for(const v of VIEWERS){const r=await sync(c,v,states[v]);states[v]=r.state;}
 await c.raw('update delivery_areas set active=false where id=$1',[c.area]);
 const pos=async()=>(await c.raw('select pos from naturecare_private.catalogue_label_lap'))[0].pos;
 const steps=[];
 for(const v of [...VIEWERS,...VIEWERS]){const r=await sync(c,v,states[v]);states[v]=r.state;steps.push(await pos());}
 assert.deepEqual(new Set(steps).size,1,`four syncs within the interval took one lap step: ${steps.join(', ')}`);
});
