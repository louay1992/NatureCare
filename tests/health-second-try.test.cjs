// Seen on the deploy preview, 23 December 2026: the first question after a quiet time took over 3 seconds, and the page
// said that the service was down.
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('a part that fails once and answers at the second try is up',async()=>{
 const {checkHealth}=await import('../netlify/health.mjs');
 const asked=new Set();
 const fetch=async url=>{if(!asked.has(url)){asked.add(url);throw Error('slow');}return new Response('{}');};
 assert.equal((await checkHealth({config:{supabaseUrl:'https://example.supabase.co',supabaseAnonKey:'x'},fetch})).ok,true);
});
