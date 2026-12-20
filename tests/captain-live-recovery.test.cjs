/* Recovery of the captain live controller (captain-live.js) from failed reads and closed channels (review 2 of
   claude/perf-captain-realtime): no change may be lost because one read failed or the server closed the channel. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./captain-live-harness.cjs');

test('a signal whose row read fails has its lane read again soon',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 h.apply.signal=async()=>{throw Error('offline');};
 h.send({kind:'payment',id:'p1',revision:null});
 await h.clock.advance(20_300);
 assert.deepEqual(h.lanes.map(l=>l.list),[['payments']],'its lane is read within one fallback period even though the digest did not move');
});

// Red first (review 2, finding 4): realtime-js drops a channel the server closes and never rejoins it; today the
// controller keeps that dead handle and polls its fallback until the app goes to the background.
test('a channel the server closes is joined again after a short back-off',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 h.status('CLOSED');await h.clock.flush();
 assert.equal(h.controller.status().state,'fallback');
 assert.equal(h.joins[0].left,true,'the closed channel is released');
 await h.clock.advance(10_000);
 assert.equal(h.joins.length,2,'a new join within about 5 s');
 h.status('SUBSCRIBED');await h.clock.flush();
 assert.equal(h.controller.status().state,'live');
});
