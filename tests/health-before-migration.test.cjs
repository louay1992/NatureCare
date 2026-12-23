// The site deploys before the database has service_health(): an answer of "no such function" is still an answer.
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('a database without service_health yet is up',async()=>{
 const {checkHealth}=await import('../netlify/health.mjs');
 const fetch=async url=>new Response('{"code":"PGRST202"}',{status:String(url).includes('/rest/')?404:200});
 assert.equal((await checkHealth({config:{supabaseUrl:'https://example.supabase.co',supabaseAnonKey:'x'},fetch})).ok,true);
});
