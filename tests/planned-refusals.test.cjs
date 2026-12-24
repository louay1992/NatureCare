// A refusal that is planned (the assistant is switched off, the month's paid calls are used up) is not a fault of the
// server: the error centre does not record it, so a real outage is not hidden among them.
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('only a real fault of a function reaches the error centre',async t=>{
 let serve;const sent=[];
 globalThis.Deno={serve:h=>{serve=h;},env:{get:name=>name==='SUPABASE_URL'?'https://project.test':'key'}};
 t.mock.method(globalThis,'fetch',async(url,init)=>{sent.push(JSON.parse(init.body).p_event.error_code);return new Response();});
 const {serveWithDiagnostics,planned}=await import('../supabase/functions/_shared/serve-diagnostics.ts');
 let answer;serveWithDiagnostics('admin-ai',async()=>answer);
 answer=Response.json({code:'disabled'},{status:503,headers:planned});
 assert.equal((await serve(new Request('https://x.test'))).status,503);
 assert.deepEqual(sent,[]);
 answer=new Response(null,{status:503});await serve(new Request('https://x.test'));
 assert.deepEqual(sent,['HTTP_503']);
});

test('admin-ai switched off answers a planned refusal',async()=>{
 const {createAdminAiHandler}=await import('../supabase/functions/admin-ai/handler.js');
 const off=await createAdminAiHandler({origin:'https://a.test',enabled:false})(new Request('https://x.test',{method:'POST'}));
 assert.deepEqual([off.status,off.headers.get('x-planned')],[503,'1']);
});
