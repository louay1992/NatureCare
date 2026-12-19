/* The captain live controller (captain-live.js) coming back to the foreground (review 2 of
   claude/perf-captain-realtime, finding 3): the catch-up must not wait for the channel, because a join that hangs
   while Realtime is down would otherwise hold an Express offer back past its acceptance window. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./captain-live-harness.cjs');

test('back in front it catches up within seconds even while the join hangs, and polls meanwhile',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 h.controller.foreground(false);
 await h.clock.advance(60*60_000);
 h.server.digest.express={...h.server.digest.express,jobs:1,rev:1,h:'offer'};
 const back=h.clock.now(),from=h.digests.length;
 h.controller.foreground(true);
 assert.equal(h.joins.length,2,'it joins again');
 await h.clock.advance(5_000);
 assert.equal(h.digests.length-from,1,'one catch-up digest within 5 s, without SUBSCRIBED');
 assert.deepEqual(h.lanes.at(-1).list,['express']);
 assert.ok(h.lanes.at(-1).at-back<=5_000);
 await h.clock.advance(40_000);
 assert.ok(h.digests.length-from>=3,'still joining: it keeps polling at the fallback period');
});
