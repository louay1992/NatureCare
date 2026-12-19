/* Old servers and old apps: a new captain app on a server that predates 20261219180000 (no captain_live_digest) must
   behave exactly as today, with its own 20 s refresh, and the controller must not keep a channel or a timer. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./captain-live-harness.cjs');

test('a refused join (connection cap or policy) falls back to the digest and retries the channel only after 5 minutes',async()=>{
 const h=harness();
 h.controller.start('A');
 h.status('CHANNEL_ERROR',Error('too_many_connections'));await h.clock.flush();
 assert.equal(h.controller.status().state,'fallback');
 assert.equal(h.joins[0].left,true,'the refused channel is removed instead of rejoining at once');
 await h.clock.advance(5*60_000-1);
 assert.equal(h.joins.length,1);
 assert.ok(h.digests.length>=14,'a digest at least every 20 s meanwhile');
 await h.clock.advance(1);
 assert.equal(h.joins.length,2,'one new join after the back-off');
});

test('on a server without the digest it leaves the channel and hands back to the legacy refresh',async()=>{
 const h=harness({legacy:true});
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 assert.equal(h.controller.status().state,'legacy');
 assert.equal(h.joins[0].left,true);
 await h.clock.advance(60*60_000);
 assert.equal(h.digests.length,1,'the legacy 20 s refresh belongs to the app, not to the controller');
});
