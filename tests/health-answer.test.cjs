// The HTTP side of /api/health: an uptime service needs only the status, and asking often must cost the server nothing.
const {test}=require('node:test');
const assert=require('node:assert/strict');
test('200 while the service works, 503 when it does not, and the site keeps each answer 15 seconds',async()=>{
 const {healthResponse}=await import('../netlify/health.mjs');
 const good=healthResponse({ok:true,parts:[]}),bad=healthResponse({ok:false,parts:[]});
 assert.deepEqual([good.status,bad.status],[200,503]);
 assert.deepEqual(await bad.json(),{ok:false,parts:[]});
 assert.equal(good.headers.get('netlify-cdn-cache-control'),'public, durable, max-age=15');
 assert.equal(good.headers.get('netlify-vary'),'query=none','one copy, whatever is added to the address');
 assert.equal(good.headers.get('cache-control'),'no-store');
});
