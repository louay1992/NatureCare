// Images leave the console as WebP. The decode and resize run on one worker at a time (console-thumbnail-worker.js), so
// several photos chosen together never freeze the page or fill a phone's memory.
let queue=Promise.resolve();
/** {width, height, blob}: the image's own size, and a WebP copy whose longer side is at most `side`. Null when this browser
 *  cannot make one (or the file is not an image it reads); the caller then keeps the original. */
export function webpCopy(file,side,quality){
 if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined')return Promise.resolve(null);
 const job=queue.then(()=>new Promise(resolve=>{
  let worker,timer;
  const finish=value=>{clearTimeout(timer);worker?.terminate();resolve(value?.blob?.type==='image/webp'?value:null);};
  try{
   worker=new Worker(new URL('./console-thumbnail-worker.js',import.meta.url));
   timer=setTimeout(()=>finish(null),side>480?20000:10000);
   worker.onmessage=event=>finish(event.data);
   worker.onerror=event=>{event.preventDefault();finish(null);};
   worker.onmessageerror=()=>finish(null);
   worker.postMessage({file,side,quality});
  }catch{finish(null);}
 }));
 queue=job.then(()=>undefined);
 return job;
}
/** What a customer's screen loads: at most 1600 pixels (more only where the caller says), as WebP, and never larger than the
 *  file it came from. Null for a file that is already WebP or AVIF, a video, or a copy that would save nothing. */
export async function forScreens(file,side=1600){
 if(!['image/jpeg','image/png'].includes(file.type))return null;
 const copy=await webpCopy(file,side,.86);
 if(!copy||copy.blob.size>=file.size)return null;
 const scale=Math.min(1,side/Math.max(copy.width,copy.height));
 return {blob:copy.blob,width:Math.round(copy.width*scale),height:Math.round(copy.height*scale)};
}
