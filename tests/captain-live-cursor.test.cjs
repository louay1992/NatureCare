/* The delta cursor of the captain live controller (review 2 of claude/perf-captain-realtime, finding 6): the digest's
   "last" is the newest write time it saw, but tracking_updated_at is the write's clock time and created_at its
   transaction start, so a transaction that wrote before that digest and committed after it would be skipped by "> since".
   Red first: today the lane reads get only the bare cursor. The reads start two minutes earlier (ctx.from); the merge by
   id drops what they already have. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./captain-live-harness.cjs');

test('lane reads start two minutes before the cursor of the last applied digest',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 h.server.digest.orders={open:3,rev:4,last:'2026-12-19T10:05:00Z'};
 h.server.digest.notices={n:4,last:'2026-12-19T10:05:00Z'};
 await h.clock.advance(15*60_000);
 const ctx=h.lanes.at(-1).ctx;
 assert.equal(ctx.since.orders,'2026-12-19T09:00:00Z');
 assert.equal(ctx.from.orders,'2026-12-19T08:58:00.000Z');
 assert.equal(ctx.from.notices,'2026-12-19T08:58:00.000Z');
 assert.equal(ctx.from.prices,null,'no cursor yet: everything');
});
