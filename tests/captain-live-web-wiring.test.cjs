/* The web captain app's wiring of the live controller (captain-app.js), after the review of
   claude/perf-captain-realtime (review 2, findings 1, 6, 7, 9): his own order action reads that order once from its
   signal instead of the full refresh, the order lane uses the helpers the native app shares, a failed lane is named
   back to the controller, the reads start at the margin cursor, and the private channel is captain-live.js's shared
   transport. The browser app has no module system here, so its source is checked for the contract. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'..','captain-app.js'),'utf8');

test('the web captain app reads his own order once while live and shares the order-lane helpers',()=>{
 assert.match(app,/function afterOwn\(id\)\{if\(live&&liveState==="live"&&id&&live\.expect\("order",id\)\)return;refresh\(\);\}/);
 for(const call of ['p_status:k,p_note:null}),k==="in_delivery"','"restore_order"','"update_order_prices"','p_status:k,p_note:note||null'])
  assert.ok(app.includes(call),call);
 assert.equal((app.match(/afterOwn\(id\)/g)||[]).length,7,'quick (2), restore, prices, status (2) and the definition');
 assert.match(app,/const plan=CaptainLive\.ordersPlan\(D\.orders,delta\);/);
 assert.match(app,/CaptainLive\.ordersMerge\(D\.orders,plan\.stale,rows,delta\.open,\{closed:closedStatus\}\)/);
 assert.match(app,/try\{await liveLane\(who,lane,ctx\)\}catch\(e\)\{failed\.push\(lane\)\}/);
 assert.match(app,/p_since:ctx\.from\.orders\?\?null/);
 // The private channel is the transport both captain apps share (captain-live.js, tests/captain-live-transport.test.cjs).
 assert.match(app,/transport:CaptainLive\.createTransport\(sb\),/);
 assert.doesNotMatch(app,/sb\.channel\(topic/,'no channel of its own');
});
