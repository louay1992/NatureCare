// Review 2, BLOCKER 1: after the night (reconcile) and a prune whose cutoff passes every label's snapshot, the first
// download must not compute every label again in the viewer's call: the night keeps the label cache fresh.
const W='./support/';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync,assembleLabels}=require(W+'catalogue-sync-client.cjs');
const {D}=require(W+'catalogue-delta-fixture.cjs');
test('the night refreshes the label cache, so a first download after the prune computes no label',async t=>{
 const {c,check}=await syncFixture(t,{viewers:['A1']});
 await check('first download');
 const stale=async()=>(await c.raw(`select count(*)::int n from naturecare_private.catalogue_label_cache k
   where k.snap is null or pg_snapshot_xmin(k.snap) < (select pruned_through from naturecare_private.catalogue_log_state)`))[0].n;
 // The labels were computed at the first download, more than a week ago; a change from yesterday is in the window.
 // The night (00:30 UTC) runs the reconciler; the prune (01:20 UTC) then cuts below yesterday's change, which is above
 // every label computed at the first download.
 await c.raw(`update naturecare_private.catalogue_changes set at=at-interval '8 days'`);
 await c.raw(`update products set description=description||'.' where id=(select id from products order by id limit 1)`);
 await c.raw('call naturecare_private.catalogue_reconcile()');
 await c.raw('select naturecare_private.catalogue_prune()');
 const n=await stale();
 const total=(await c.raw('select count(*)::int n from naturecare_private.catalogue_label_cache'))[0].n;
 assert.ok(total>0);
 assert.equal(n,0,'no cached label is older than the prune cutoff after the night');
});

// Review finding night-perf-6: after a week with no change at all, the prune's cutoff must not pass the labels the
// night just kept (it was the current xmin, above every one of them, so every label became stale).
test('after a quiet week, the night and the prune leave no cached label stale',async t=>{
 const {c,check}=await syncFixture(t,{viewers:['A1']});
 await check('first download');
 await c.raw(`update naturecare_private.catalogue_changes set at=at-interval '8 days'`);
 await c.raw('call naturecare_private.catalogue_reconcile()');
 await c.raw('select naturecare_private.catalogue_prune()');
 assert.equal((await c.raw(`select count(*)::int n from naturecare_private.catalogue_label_cache k
   where k.snap is null or pg_snapshot_xmin(k.snap) < (select pruned_through from naturecare_private.catalogue_log_state)`))[0].n,0);
});

// The prune guard on the labels (review finding of 2026-12-21, mutation m8): a kept label whose input change was pruned
// (its `a` row folded into catalogue_compact, which catalogue_label_stale does not read) must be computed again, not
// answered from the cache. Here no night runs between the change and the prune, so nothing computed the label again: the
// guard (a label snapshot older than the log, and the prune clearing such snapshots) is all that marks it stale.
test('a label whose input change was pruned is computed again, not answered from the cache',async t=>{
 const {c,states}=await syncFixture(t,{viewers:['A1']});
 const p=D(150);
 await c.raw('update stock set qty=50 where product_id=$1',[p]);
 states.A1=(await sync(c,'A1',states.A1)).state;
 const truth=async()=>(await c.call('A1','select marketer_availability_catalogue()')).products[p];
 const kept=(await c.raw('select label,snap is not null kept from naturecare_private.catalogue_label_cache where product_id=$1',[p]))[0];
 assert.equal(kept.kept,true,'precondition: the label is kept with its snapshot');
 assert.deepEqual(assembleLabels(states.A1).products[p],kept.label,'precondition: A1 holds the kept label');

 await c.raw('update stock set qty=0 where product_id=$1',[p]);
 const fresh=(await c.raw('select label from naturecare_private.catalogue_labels(array[$1::uuid])',[p]))[0].label;
 assert.notDeepEqual(fresh,kept.label,'precondition: selling out changes the label');
 await c.raw(`update naturecare_private.catalogue_changes set at=at-interval '8 days'`);
 await c.raw('select naturecare_private.catalogue_prune()');
 assert.equal((await c.raw(`select count(*)::int n from naturecare_private.catalogue_changes where key=$1 and kind='a'`,[p]))[0].n,0,
  'precondition: the sell-out\'s `a` row was pruned');

 assert.deepEqual(await c.raw('select unnest(naturecare_private.catalogue_label_stale(array[$1::uuid])) id',[p]),[{id:p}],
  'the kept label is stale after the prune');
 assert.deepEqual(await truth(),fresh,'a full read answers the label computed now, not the kept one');
 states.A1=(await sync(c,'A1',states.A1)).state;
 assert.deepEqual(assembleLabels(states.A1).products[p],fresh,'and A1 is sent it at her next sync');
});
