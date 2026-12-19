/* The captain apps' live controller (captain-live.js): one state machine for the native and the web captain apps. It
   joins the private topic captain:<id>, turns content-free signals into targeted reads, catches up with a small digest,
   and polls only while the channel is not live, at a period that keeps an Express offer inside its acceptance window. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
// The browser script, a fake clock and a controller wired to a fake channel and server (captain-live-harness.cjs).
const {live,harness}=require('./captain-live-harness.cjs');

test('it joins only the private topic captain:<id>, catches up at once, and polls only the 15-minute safety check while live',async()=>{
 const h=harness();
 h.controller.start('A');
 assert.equal(h.joins.length,1);
 assert.equal(h.joined().topic,'captain:A');
 h.status('SUBSCRIBED');
 await h.clock.flush();
 assert.equal(h.controller.status().state,'live');
 assert.deepEqual(h.digests,[0],'catch-up on the first SUBSCRIBED, without jitter');
 await h.clock.advance(15*60_000-1);
 assert.equal(h.digests.length,1,'no poll while live before the safety check');
 await h.clock.advance(1);
 assert.deepEqual(h.digests,[0,15*60_000]);
 await h.clock.advance(60*60_000);
 assert.equal(h.digests.length,6,'four safety checks per live hour');
 assert.equal(h.full.length,0);
});

test('a signal becomes one targeted read after a short debounce; repeats and older revisions are dropped',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 const local={'order:o1':3};
 h.controller.revisions((kind,id)=>local[kind+':'+id]);
 h.send({kind:'order',id:'o1',revision:4});
 h.send({kind:'order',id:'o1',revision:5});
 h.send({kind:'payment',id:'p1',revision:null});
 h.send({kind:'order',id:'o1',revision:2});
 await h.clock.advance(249);
 assert.equal(h.signals.length,0,'debounced');
 await h.clock.advance(1);
 assert.deepEqual(h.signals.map(s=>[s.kind,s.id,s.revision]),[['order','o1',5],['payment','p1',null]]);
 local['order:o1']=5;
 h.send({kind:'order',id:'o1',revision:5});
 await h.clock.advance(1000);
 assert.equal(h.signals.length,2,'his own read already applied this revision: no second read');
 assert.equal(h.digests.length,1,'a signal never triggers the digest or a full reload');
 assert.equal(h.full.length,0);
});

test('a burst over ten rows, a lane signal and stock read their lane once; an access signal re-checks everything',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 for(let i=0;i<11;i++)h.send({kind:'order',id:'o'+i,revision:1});
 h.send({kind:'stock',id:'p1',revision:null});h.send({kind:'stock',id:'p2',revision:null});
 h.send({kind:'payment',id:null,revision:null});
 await h.clock.advance(300);
 assert.deepEqual(h.signals,[],'no per-row read for a burst');
 assert.deepEqual(h.lanes.map(l=>l.list),[['orders','payments','stock']]);
 assert.equal(h.lanes[0].ctx.since.orders,'2026-12-19T09:00:00Z','the delta starts at the last applied digest');
 h.send({kind:'access',id:'A',revision:null});
 await h.clock.advance(300);
 assert.equal(h.full.length,1);
});

test('a safety check reads only the lanes whose fingerprint changed',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 const baseline=h.lanes.length;
 await h.clock.advance(15*60_000);
 assert.equal(h.lanes.length,baseline,'nothing changed: no lane read');
 h.server.digest.orders={open:3,rev:4,last:'2026-12-19T10:05:00Z'};
 h.server.digest.stock.h='bbb';
 await h.clock.advance(15*60_000);
 assert.deepEqual(h.lanes.at(-1).list,['orders','stock']);
 assert.equal(h.lanes.at(-1).ctx.since.orders,'2026-12-19T09:00:00Z','delta since the digest that was applied');
});

// Red first (review 2, finding 1): today a failed lane read still moves the baseline, so nothing reads it again.
test('a lane read that fails is read again soon, from the same cursor',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 h.server.digest.orders={open:3,rev:4,last:'2026-12-19T10:05:00Z'};
 const lanes=h.apply.lanes;let failures=1;
 h.apply.lanes=async(list,ctx)=>{if(failures-->0)throw Error('offline');return lanes(list,ctx);};
 await h.clock.advance(15*60_000);
 assert.equal(h.lanes.length,0,'the read failed');
 await h.clock.advance(20_000);
 assert.deepEqual(h.lanes.map(l=>l.list),[['orders']],'read again within one fallback period, not after 15 minutes');
 assert.ok(Date.parse(h.lanes[0].ctx.since.orders)<=Date.parse('2026-12-19T09:00:00Z'),'from the cursor before the failed read');
});

test('when the channel fails it polls the digest every 20 s and stops polling once live again',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 h.status('CHANNEL_ERROR');await h.clock.flush();
 assert.equal(h.controller.status().state,'fallback');
 const from=h.digests.length;
 await h.clock.advance(60_000);
 assert.equal(h.digests.length-from,3,'fallback digest every 20 s');
 h.status('SUBSCRIBED');await h.clock.flush();
 assert.equal(h.controller.status().state,'live');
 const before=h.digests.length;
 await h.clock.advance(14*60_000);
 assert.equal(h.digests.length-before,1,'live again: one catch-up, then no 20 s poll');
});

test('in the background the channel is closed and no timer runs',async()=>{
 const h=harness();
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 h.controller.foreground(false);
 assert.equal(h.joins[0].left,true);
 assert.equal(h.controller.status().state,'paused');
 await h.clock.advance(3*60*60_000);
 assert.equal(h.digests.length,1,'no request while paused');
 assert.equal(h.clock.pending(),0,'no timer left running');
});

test('the Express safety and fallback periods keep an offer inside its acceptance window',()=>{
 assert.equal(live.expressSafetyMs(600),290_000);
 assert.equal(live.expressSafetyMs(60),20_000);
 assert.equal(live.expressSafetyMs(3600),15*60_000);
 assert.equal(live.fallbackMs(60),20_000);
 assert.equal(live.fallbackMs(600),20_000);
 assert.equal(live.fallbackMs(40),10_000);
 assert.equal(live.SAFETY_MS,15*60_000);
});
