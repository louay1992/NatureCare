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
