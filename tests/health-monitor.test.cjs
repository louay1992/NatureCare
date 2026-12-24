// /api/health for an uptime service: many of them ask with HEAD.
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('a monitor may ask with HEAD',async()=>{
 const {config}=await import('../netlify/functions/health.mjs');
 assert.deepEqual(config.method,['GET','HEAD']);
});
