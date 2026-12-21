// Review 2, BLOCKER 1: after the night (reconcile) and a prune whose cutoff passes every label's snapshot, the first
// download must not compute every label again in the viewer's call: the night keeps the label cache fresh.
const W='./support/';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture}=require(W+'catalogue-sync-client.cjs');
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
