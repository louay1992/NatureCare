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
