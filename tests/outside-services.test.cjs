// How the Edge Functions call other companies' services (_shared/outside.ts).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../supabase/functions/_shared/outside.ts');

test('a service that says it is busy is asked once more; one that took or refused the request is not',async()=>{
 const {sendTwice}=await load();
 const ask=async(...answers)=>{let sent=0;const answer=await sendTwice(async()=>new Response(null,{status:answers[sent++]}),1);return [sent,answer.status];};
 assert.deepEqual(await ask(503,200),[2,200]);
 assert.deepEqual(await ask(429,503,200),[2,503],'never a third time');
 assert.deepEqual(await ask(200),[1,200]);
 assert.deepEqual(await ask(400),[1,400]);
});
