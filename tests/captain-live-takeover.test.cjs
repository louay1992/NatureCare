/* realtime-js retries a failing channel about every 10 s without end, waking every radio at once after a shared
   outage (review 2 of claude/perf-captain-realtime, finding 5). Red first: today the controller lets it. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./captain-live-harness.cjs');

test('after three errors in a row the controller releases the channel and rejoins on its own back-off',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 for(let i=0;i<3;i++){h.status('CHANNEL_ERROR');await h.clock.advance(10_000);}
 assert.equal(h.joins[0].left,true,'released after the third error');
 assert.equal(h.controller.status().state,'fallback');
 const joins=h.joins.length;
 await h.clock.advance(20_000);
 assert.equal(h.joins.length,joins+1,'one new join after the back-off');
});
