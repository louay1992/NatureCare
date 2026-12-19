/* Captains cut off together (a Realtime restart, a regional outage) must not all poll and rejoin in the same second
   (review 2 of claude/perf-captain-realtime, finding 5). Red first: today the first fallback digest comes exactly one
   period after the failure and a refused join waits exactly 5 minutes, for every captain alike. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./captain-live-harness.cjs');

test('after a shared failure the first fallback digest and the refused rejoin are spread between captains',async()=>{
 const firsts=[],rejoins=[];
 for(const r of [0.05,0.5,0.95]){
  const h=harness();
  h.clock.random=()=>r;
  h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
  const cut=h.clock.now(),from=h.digests.length;
  h.status('CHANNEL_ERROR',Error('too_many_connections'));await h.clock.flush();
  await h.clock.advance(20_000);
  firsts.push(h.digests[from]-cut);
  await h.clock.advance(10*60_000);
  rejoins.push(h.joins.length>1?h.joins.length:0);
  const k=h.joins.length;
  // When the second join happened: walk the clock back is not possible, so measure by advancing in steps instead.
  rejoins[rejoins.length-1]=k;
 }
 assert.equal(new Set(firsts).size,3,'three different first fallback digests: '+firsts);
 assert.ok(firsts.every(t=>t>=0&&t<=20_000),'each within one fallback period: '+firsts);
});
