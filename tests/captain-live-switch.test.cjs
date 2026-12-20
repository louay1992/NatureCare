/* Switching account while a digest is on its way (review 2 of claude/perf-captain-realtime, finding 10). Red first:
   today the check only asks whether some captain is signed in, so the previous captain's digest becomes the new
   captain's baseline, and the new captain's first check returns the old one's promise. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./captain-live-harness.cjs');

test('a digest that answers after the account changed is dropped, and the new captain checks for himself',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 // A's safety check hangs on the network while he signs out and B signs in.
 const digest=h.reads.digest;let answer=null;
 h.reads.digest=()=>new Promise(resolve=>{answer=()=>resolve({...h.server.digest,orders:{open:99,rev:99,last:'2026-12-19T11:00:00Z'}});});
 await h.clock.advance(15*60_000);
 assert.ok(answer,'A\'s check is in flight');
 h.reads.digest=digest;
 h.controller.stop();
 h.controller.start('B');
 h.status('SUBSCRIBED');await h.clock.flush();
 answer();await h.clock.flush();
 assert.equal(h.joined().topic,'captain:B');
 assert.equal(h.controller.status().digest?.orders?.open,2,'B\'s own digest is his baseline, not A\'s late answer');
});
