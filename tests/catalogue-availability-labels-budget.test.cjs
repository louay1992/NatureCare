// T11, part 2 (catalogue-delta spec §5.6, §7, §12): the labels at 5,200 SKUs on a heavy geography (ten warehouses,
// six governorates, three of them served by several warehouses, forty sets of warehouses with stock, manual labels,
// open orders, reservations and boxes with sachets).
// - catalogue_labels(null) still equals marketer_availability_catalogue();
// - the work of a subset is bounded by the subset: availability_label runs once per exception and once per set of
//   warehouses among the ids, never for the whole catalogue;
// - a stock change that flips no label sends no labels lane, even to the sync that computes it again; one that flips
//   one product's label gives a labels lane of one product.
// The times (all products, 1,000 ids, one id, the old full read, one sync) are printed for the performance notes; the
// §12 budget (≤ 30 ms per 1,000 ids, ≤ 800 ms for all) is stated for production Postgres, not for PGlite, so only
// hardware-independent bounds are asserted here.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync,assembleLabels}=require('./support/catalogue-sync-client.cjs');
const {heavyGeography}=require('./support/catalogue-label-seed.cjs');

const median=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
async function timed(fn,n=3){const ms=[];let r;for(let i=0;i<n;i++){const t=performance.now();r=await fn();ms.push(performance.now()-t);}return {ms:Math.round(median(ms)),r};}

// availability_label calls of one catalogue_labels() run.
async function calls(c,ids){
 const db=c.db;
 await db.exec("reset role;begin;set local track_functions='all'");
 try{
  const before=Number((await db.query("select coalesce(sum(calls),0) n from pg_stat_xact_user_functions where funcname='availability_label'")).rows[0].n);
  await db.query('select count(*) from naturecare_private.catalogue_labels($1::uuid[])',[ids]);
  return Number((await db.query("select coalesce(sum(calls),0) n from pg_stat_xact_user_functions where funcname='availability_label'")).rows[0].n)-before;
 }finally{await db.exec('rollback');}
}

test('catalogue labels budget | 5,200 SKUs on a heavy geography',async t=>{
 const f=await syncFixture(t,{viewers:['A1']});
 const {c}=f;
 const seed=await heavyGeography(c,5200);
 const full=(await c.call('A1','select marketer_availability_catalogue()')).products;
 const mapOf=ids=>c.raw(`select coalesce(jsonb_object_agg(product_id,label),'{}') m from naturecare_private.catalogue_labels($1::uuid[])`,[ids]).then(r=>r[0].m);
 assert.deepEqual(await mapOf(null),full,'catalogue_labels(null) equals marketer_availability_catalogue at 5,200 SKUs');
 const visible=Object.keys(full);
 assert.ok(visible.length>=5000,`${visible.length} visible products`);
 assert.ok(new Set(Object.values(full).map(l=>JSON.stringify(l))).size>=8,'varied labels');

 // Work bounded by the subset.
 const ids=visible.filter((_,i)=>i%5===0).slice(0,1000);
 const bound=Number((await c.raw(`with s as (select unnest($1::uuid[]) id),
   e as (select id from s where id in (select product_id from product_availability union select product_id from stock_reservations
    union select i.product_id from order_items i join orders o on o.id=i.order_id where o.status in ('new','assigned')
    union select product_id from order_supply_claims where status='open'
    union select id from products where pack_of is not null union select pack_of from products where pack_of is not null)),
   w as (select s.id,coalesce(array_agg(k.warehouse_id order by k.warehouse_id) filter (where k.warehouse_id is not null),'{}') ws
    from s left join stock k on k.product_id=s.id and k.qty>0 where s.id not in (select id from e) group by s.id)
  select (select count(*) from e)+(select count(distinct ws) from w) n`,[ids]))[0].n);
 const work={all:await calls(c,null),thousand:await calls(c,ids),one:await calls(c,[ids[1]])};
 assert.ok(work.thousand<=bound,`1,000 ids: ${work.thousand} label runs, bound ${bound}`);
 assert.ok(work.one<=1,`one id: ${work.one}`);
 assert.ok(work.thousand<work.all,`1,000 ids (${work.thousand}) cost less than all (${work.all})`);

 const old=await timed(()=>c.call('A1','select marketer_availability_catalogue()'));
 const all=await timed(()=>mapOf(null));
 const thousand=await timed(()=>mapOf(ids));
 const one=await timed(()=>mapOf([ids[1]]),5);
 assert.ok(thousand.ms<all.ms,`1,000 ids (${thousand.ms} ms) faster than all (${all.ms} ms)`);

 // A stock change that flips no label: the sync computes the label again and sends nothing (the owner's condition:
 // only the availability states that changed).
 await sync(c,'A1',f.states.A1).then(r=>{f.states.A1=r.state;});
 const quiet=await timed(()=>c.call('A1','select catalogue_sync($1,null)',[f.states.A1.cursor]),3);
 await c.raw('update stock set qty=qty+1 where product_id=$1 and qty>0',[seed.sample]);
 const started=performance.now();
 const r=await sync(c,'A1',f.states.A1);
 const syncMs=Math.round(performance.now()-started);
 f.states.A1=r.state;
 assert.equal(r.stats.answers[0].labels,undefined,'a stock change that flips no label sends no labels lane');
 assert.deepEqual(assembleLabels(f.states.A1).products,(await c.call('A1','select marketer_availability_catalogue()')).products);
 // The lane after one stock change that flips a label (the product sold out everywhere): one product, a few hundred
 // bytes. Its stock is then put back as it was.
 const held=await c.raw('select warehouse_id,qty from stock where product_id=$1',[seed.sample]);
 await c.raw('update stock set qty=0 where product_id=$1',[seed.sample]);
 assert.notDeepEqual((await c.call('A1','select marketer_availability_catalogue()')).products[seed.sample],full[seed.sample],'precondition: the label flipped');
 const flip=await sync(c,'A1',f.states.A1);
 f.states.A1=flip.state;
 const lane=flip.stats.answers[0].labels;
 assert.ok(lane&&!lane.all&&Object.keys(lane.set).length+(lane.del||[]).length<=3,'a one-product lane');
 assert.ok(seed.sample in lane.set,'the flipped label is sent');
 assert.deepEqual(assembleLabels(f.states.A1).products,(await c.call('A1','select marketer_availability_catalogue()')).products);
 for(const h of held)await c.raw('update stock set qty=$3 where product_id=$1 and warehouse_id=$2',[seed.sample,h.warehouse_id,h.qty]);
 // Every label after a one-product change: only that product's label is computed again (the per-product cache), so
 // the first viewer after the change pays about what the next ones pay, far less than the old full read. (Since
 // catalogue_label_batch, computing every label is itself a few times cheaper than the old read, so the lane is
 // compared with the read it replaces.)
 await c.raw('update stock set qty=qty+1 where product_id=$1 and qty>0',[seed.sample]);
 const allLane=await timed(()=>c.raw('select octet_length(naturecare_private.catalogue_label_lane(null)::text) b'),1);
 const memoLane=await timed(()=>c.raw('select octet_length(naturecare_private.catalogue_label_lane(null)::text) b'),5);
 assert.ok(all.ms*2<old.ms,`computing every label (${all.ms} ms) is much cheaper than the old full read (${old.ms} ms)`);
 assert.ok(allLane.ms*4<old.ms,`every label after one change (${allLane.ms} ms) is much cheaper than the old full read (${old.ms} ms)`);
 assert.ok(memoLane.ms*4<old.ms,`every label from the cache (${memoLane.ms} ms) is much cheaper than the old full read (${old.ms} ms)`);

 console.log('catalogue labels budget',JSON.stringify({products:visible.length,
  distinct_labels:new Set(Object.values(full).map(l=>JSON.stringify(l))).size,exceptions:seed.exceptions,
  label_runs:work,label_run_bound_1000:bound,
  ms:{old_full_read:old.ms,labels_all:all.ms,labels_1000:thousand.ms,labels_one:one.ms,lane_all_computed:allLane.ms,lane_all_memo:memoLane.ms,sync_nothing:quiet.ms,sync_one_stock_change:syncMs},
  bytes:{lane_all:Number(allLane.r[0].b),lane_one:Buffer.byteLength(JSON.stringify(lane)),old_full_read:Buffer.byteLength(JSON.stringify(full))}}));
});
