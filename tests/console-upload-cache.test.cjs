// Catalogue media (PR 10 of the performance plan, audit E38): every upload gets a new random name and never overwrites
// (upsert:false), so the file behind a URL never changes. Storage serves it with a year of caching instead of the
// default hour, and a product image is not downloaded again each time the console, the store or the apps open it.
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('a catalogue upload is immutable and cached for a year', async () => {
 const {ConsoleBackend}=await import('../console-data.js');
 const uploads=[];
 const client={storage:{from:bucket=>({
  upload:async(path,file,options)=>{uploads.push({bucket,path,file,options});return {error:null};},
  getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}}),
 })}};
 const backend=new ConsoleBackend(client);
 const file={type:'image/webp',size:1024,name:'cover.webp'};
 const first=await backend.uploadMedia(file),second=await backend.uploadMedia(file);
 assert.equal(uploads.length,2);
 assert.notEqual(first,second,'each upload gets its own name');
 for(const {bucket,path,file:sent,options} of uploads){
  assert.equal(bucket,'catalogue-media');
  assert.match(path,/^[0-9a-f-]{36}\.webp$/);
  assert.equal(sent,file);
  assert.deepEqual(options,{contentType:'image/webp',upsert:false,cacheControl:'31536000'});
 }
});
