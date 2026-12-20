/* Signals that never arrive while the channel says SUBSCRIBED (review 1 of claude/perf-captain-realtime, finding 1):
   realtime.send() turns a refused insert into a WARNING, so the server can stop sending while every app stays "live"
   on its 15-minute safety check. Red first: today a safety check that finds a change no signal announced changes
   nothing. It must drop to the 20 s fallback poll, channel kept, until a signal proves the channel works again. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./captain-live-harness.cjs');

test('a change the safety check finds without its signal drops to the fallback poll until a signal arrives',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 h.server.digest.orders={open:3,rev:4,last:'2026-12-19T10:05:00Z'};
 await h.clock.advance(15*60_000);
 assert.equal(h.controller.status().state,'fallback','the channel is not trusted any more');
 assert.equal(h.joins.length,1,'the channel is kept');
 assert.equal(h.joins[0].left,false);
 const from=h.digests.length;
 await h.clock.advance(60_000);
 assert.ok(h.digests.length-from>=3,'polled at least every 20 s');
 h.send({kind:'payment',id:'p1',revision:null});await h.clock.advance(300);
 assert.equal(h.controller.status().state,'live','a signal proves the channel again');
 const after=h.digests.length;
 await h.clock.advance(10*60_000);
 assert.equal(h.digests.length,after,'back to the 15-minute safety check');
});
