// One decoded image per worker. No network, storage or access to the console session.
self.onmessage=async({data:{file,side,quality}})=>{
 let bitmap;
 try{
  bitmap=await createImageBitmap(file);
  const {width,height}=bitmap,scale=Math.min(1,side/Math.max(width,height));
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await canvas.convertToBlob({type:'image/webp',quality});
  self.postMessage({width,height,blob});
 }catch{self.postMessage(null);}
 finally{bitmap?.close();}
};
