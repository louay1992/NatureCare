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

// After a geography change each session gets only the labels that changed (re-measure, section 21: every label went
// to every session once, about 117 KB gzip a session at 5,200 SKUs, 1.2 GB per change for 10,050 sessions). The `A`
// row no longer makes the lane carry every label: the lap and the syncs keep each recomputed label and log `L` for those
// that flipped, and the lane sends those, with the governorates' list. Every role ends exact, and so does a device that
// was offline across the changes.
test('catalogue label lap | a geography change sends only the labels that changed',async()=>{
 const t={after:()=>{}};
 const all=['A1','B1','sup','supB'],online=['A1','B1','sup'];
 const {c,states}=await syncFixture(t,{viewers:all});
 await c.raw("select set_config('naturecare.catalogue_label_lap_every','0',false)");
 const now=async v=>{const r=await c.call(v,'select marketer_availability_catalogue()');return {products:r.products,multi_provinces:r.multi_provinces};};
 const sent={};let watching=false;
 const syncOne=async v=>{
  const r=await sync(c,v,states[v]);states[v]=r.state;
  for(const a of r.stats.answers)if(a.labels&&watching){
   assert.notEqual(a.labels.all,true,`${v}: no lane of every label after a geography change`);
   sent[v]=(sent[v]||0)+Object.keys(a.labels.set||{}).length;
  }
 };
 for(const v of all)await syncOne(v);
 watching=true;
 const flips=async since=>Number((await c.raw(`select count(distinct key) n from naturecare_private.catalogue_changes where kind='L' and xid>$1::xid8`,[since]))[0].n);
 const xid=async()=>(await c.raw('select pg_current_xact_id()::text x'))[0].x;

 // A geography change that flips no label (a warehouse renamed): no label travels.
 const first=await xid();let since=first;
 await c.raw("update warehouses set name=name||' (renamed)' where id=(select id from warehouses order by id limit 1)");
 for(let round=0;round<3;round++)for(const v of online)await syncOne(v);
 assert.equal(await flips(since),0,'nothing flipped');
 for(const v of online){
  assert.equal(sent[v]||0,0,`${v}: no label sent for a change that flipped none`);
  assert.deepEqual(assembleLabels(states[v]),await now(v),`${v}: labels right after the rename`);
 }

 // A second warehouse serves a new area of the same governorate: the list of governorates changes, and some labels.
 since=await xid();
 for(const v of online)sent[v]=0;
 const w2=(await c.raw(`insert into warehouses(id,name,province_id) values(gen_random_uuid(),'W2',$1) returning id`,[c.province]))[0].id;
 const cap=(await c.raw(`insert into captains(id,name,phone,email,warehouse_id,delivery_fee,active)
  values(gen_random_uuid(),'Captain W2','0945000999','cap-w2@test',$1,0,true) returning id`,[w2]))[0].id;
 const area=await c.save('area',null,{name:'Kafr Souseh',province_id:c.province,delivery_fee:5});
 await c.call('admin','select save_captain_areas($1,$2,$3)',[cap,[area],[]]);
 await c.raw('insert into stock(warehouse_id,product_id,qty) select $1,x,4 from unnest($2::uuid[]) x',[w2,c.bulk.slice(0,30)]);
 let rounds=0;
 const right=async()=>{for(const v of online)if(!isDeepStrictEqual(assembleLabels(states[v]),await now(v)))return false;return true;};
 do{for(const v of online)await syncOne(v);rounds++;}while(rounds<10&&!(await right()));
 assert.ok(await right(),`every role's labels right after ${rounds} rounds`);
 const flipped=await flips(since);
 assert.ok(flipped>0,'some labels flipped');
 for(const v of online)assert.ok(sent[v]<=flipped,`${v}: ${sent[v]} labels sent for ${flipped} that flipped`);
 assert.ok((await now('A1')).multi_provinces.length>0,'the governorate now has two warehouses');

 // The offline device, across both changes: one sync, every label right, no lane of every label.
 await syncOne('supB');
 assert.deepEqual(assembleLabels(states.supB),await now('supB'),'the offline device is exact');
 assert.ok((sent.supB||0)<=await flips(first),`the offline device: ${sent.supB} labels sent for ${await flips(first)} that flipped`);
});
