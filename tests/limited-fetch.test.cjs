// The time limit on every request of the captain app, the customer store and the console. A request that never answers used
// to leave the screen waiting for good; it now fails as a lost connection does, which every screen already handles.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../packages/naturecare-ui/src/limited-fetch.js');

test('a request that never answers ends as a lost connection, and is cancelled',{timeout:5000},async()=>{
 const {limitedFetch}=await load();
 let signal;
 const hangs=(_url,init)=>new Promise((_resolve,reject)=>{signal=init?.signal;signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));setTimeout(()=>reject(Error('never limited')),500).unref();});
 await assert.rejects(limitedFetch(hangs,30)('https://project.supabase.co/rest/v1/rpc/any'),{name:'TypeError',message:'Network request failed'});
 assert.equal(signal.aborted,true);
});

test('a large upload gets the time a slow line needs',{timeout:5000},async t=>{
 const {limitedFetch}=await load();
 t.mock.timers.enable({apis:['setTimeout']});
 let signal,arrived;
 const slow=(_url,init)=>new Promise(resolve=>{signal=init.signal;arrived=()=>resolve(new Response('{}'));});
 const done=limitedFetch(slow)('https://project.supabase.co/storage/v1/object/catalogue-media/a.mp4',{method:'POST',body:{size:50_000_000}});
 t.mock.timers.tick(20*60_000);
 assert.equal(signal.aborted,false);
 arrived();await done;
});

test('an answer that stops halfway ends as a lost connection too',{timeout:5000},async()=>{
 const {limitedFetch}=await load();
 const halfway=async(_url,init)=>new Response(new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('[1,'));
  const over=setTimeout(()=>c.close(),500);init.signal.addEventListener('abort',()=>{clearTimeout(over);c.error(new DOMException('Aborted','AbortError'));});}}));
 const answer=await limitedFetch(halfway,30)('https://project.supabase.co/rest/v1/rpc/any');
 await assert.rejects(answer.text(),{name:'TypeError',message:'Network request failed'});
});
