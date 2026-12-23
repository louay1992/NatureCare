// What the console stores when a photo is chosen: a WebP copy sized for screens under the public address, and the original
// beside it (the owner's decision of 19 December 2026: keep the original).
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('a photo is stored as WebP for the screens, with its original kept aside',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const uploads=[];
 const backend=new ConsoleBackend({storage:{from:()=>({
  upload:async(path,body,options)=>{uploads.push({path,body,type:options.contentType});return {error:null};},
  getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}}),
 })}});
 const photo={type:'image/jpeg',size:900_000,name:'photo.jpg'},copy={size:120_000,type:'image/webp'};
 const stored=await backend.uploadPicture(photo,{shrink:async()=>({blob:copy,width:1600,height:1200})});
 const id=/^https:\/\/assets\.example\/([0-9a-f-]{36})\.webp$/.exec(stored.url)?.[1];
 assert.ok(id,stored.url);
 assert.deepEqual([stored.mime,stored.bytes,stored.width,stored.height],['image/webp',120_000,1600,1200]);
 assert.deepEqual(uploads,[{path:id+'.webp',body:copy,type:'image/webp'},{path:'originals/'+id+'.jpg',body:photo,type:'image/jpeg'}]);
});

test('a photo whose original cannot be kept is not saved in silence',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 let tries=0;
 const backend=new ConsoleBackend({storage:{from:()=>({
  upload:async path=>path.startsWith('originals/')&&++tries?{error:{message:'full'}}:{error:null},
  getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}}),
 })}});
 await assert.rejects(backend.uploadPicture({type:'image/jpeg',size:900_000},{shrink:async()=>({blob:{size:1},width:1,height:1})}),/الأصل/);
 assert.equal(tries,2);
});

test('an original that was stored although its answer was lost counts as kept',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const kept=new Set();
 const backend=new ConsoleBackend({storage:{from:()=>({
  upload:async path=>{
   if(!path.startsWith('originals/'))return {error:null};
   if(kept.has(path))return {error:{statusCode:'409',message:'The resource already exists'}};
   kept.add(path);return {error:{message:'Network request failed'}};
  },
  getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}}),
 })}});
 const stored=await backend.uploadPicture({type:'image/jpeg',size:900_000},{shrink:async()=>({blob:{size:1},width:1,height:1})});
 assert.match(stored.url,/\.webp$/);
});
