/* The captain's own action (status, delivery, price request, payment, Express step) must not reload twice: while the
   channel is live his app skips the full refresh and reads only the touched row once, from the signal his own write
   sent, or after 5 s when that signal never arrives. Off the live channel the app keeps today's refresh. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./captain-live-harness.cjs');

test('his own action reads the touched row once and never reloads everything',async()=>{
 const h=harness();
 assert.equal(h.controller.expect('order','o1'),false,'not live yet: the app refreshes as today');
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 assert.equal(h.controller.expect('order','o1'),true);
 await h.clock.advance(400);
 h.send({kind:'order',id:'o1',revision:7});
 await h.clock.advance(5000);
 assert.deepEqual(h.signals.map(s=>[s.kind,s.id]),[['order','o1']],'one targeted read from his own signal');
 assert.equal(h.controller.expect('payment','p1'),true);
 await h.clock.advance(4999);
 assert.equal(h.signals.length,1);
 await h.clock.advance(1);
 await h.clock.advance(300);
 assert.deepEqual(h.signals.map(s=>[s.kind,s.id]),[['order','o1'],['payment','p1']],'signal lost: read anyway after 5 s');
 assert.equal(h.full.length,0);
});
