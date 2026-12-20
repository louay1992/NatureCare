// Transparent gallery derivatives. The source and its normal thumbnail never change.
// Operates in the admin browser, never in the sales apps. No model or remote image service.
export const defaults = Object.freeze({mode:'auto',scale:100,x:0,y:0,tolerance:20});
const clamp = (x,min,max) => Math.min(max,Math.max(min,x));
export function controls(value={}) {
 const n=(k,min,max)=>Number.isFinite(value[k])?clamp(Math.round(value[k]),min,max):defaults[k];
 return {mode:['auto','frame','original'].includes(value.mode)?value.mode:'auto',scale:n('scale',65,115),
  x:n('x',-18,18),y:n('y',-18,18),tolerance:n('tolerance',6,52)};
}

// A narrow bottle should read a little taller than a carton. Fit both dimensions,
// centre by the silhouette, line up the bottoms, and clamp every manual adjustment.
export function placement(width,height,settings={},side=480) {
 if(!(width>0&&height>0&&side>0))throw Error('أبعاد الصورة غير صالحة.');
 const {scale,x,y}=controls(settings), ratio=width/height;
 const gain=clamp(.85-.14*ratio,.68,.81), fit=Math.min(.85/width,gain/height)*scale/100;
 const factor=Math.min(.94/width,.94/height,fit);
 const w=width*factor,h=height*factor;
 return {left:side*clamp((1-w)/2+x/100,.03,.97-w),top:side*clamp(.87-h+y/100,.03,.97-h),width:w*side,height:h*side};
}

// A transparent card can occupy fewer pixels than the square. Size it from
// the actual silhouette, never by enlarging an old 480px saved card.
export function coverSide(width,height,settings={}) {
 for(const side of [1080,720]){
  const box=placement(width,height,settings,side);
  if(box.width<=width&&box.height<=height)return side;
 }
 return 480;
}

const med=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
// Remove only a connected background. An enclosed white label or reflection is
// never selected by its colour alone. Keep dark, noisy or edge-touching photos intact.
export function isolate(data,w,h,settings={}) {
 if(w<2||h<2||data.length!==w*h*4)throw Error('تعذّرت قراءة الصورة.');
 const {mode,tolerance}=controls(settings), count=w*h;
 const keep=reason=>({state:reason==='original'?'original':'review',reason,box:[0,0,w,h]});
 if(mode==='original')return keep('original');
 if(mode==='frame')return {state:'frame',box:[0,0,w,h]};
 const borders=[];
 for(let x=0;x<w;x++){borders.push(x,count-w+x);}
 for(let y=1;y<h-1;y++){borders.push(w*y,w*y+w-1);}
 const clear=borders.filter(i=>data[4*i+3]<30).length/borders.length;
 const transparent=clear>.94;
 if(!transparent&&(w<48||h<48))return keep('resolution');
 let bg=[255,255,255],mask;
 if(!transparent){
  if(clear>.025)return keep('edges');
  bg=bg.map((_,c)=>med(borders.map(i=>data[i*4+c])));
  if(Math.min(...bg)<164||Math.max(...bg)-Math.min(...bg)>44)return keep('scene');
  const distance=i=>Math.max(Math.abs(data[i*4]-bg[0]),Math.abs(data[i*4+1]-bg[1]),Math.abs(data[i*4+2]-bg[2]));
  const diff=(i,j)=>Math.max(Math.abs(data[i*4]-data[j*4]),Math.abs(data[i*4+1]-data[j*4+1]),Math.abs(data[i*4+2]-data[j*4+2]));
  if(borders.filter(i=>distance(i)>tolerance).length>borders.length*.025)return keep('edges');
  const queue=new Int32Array(count);let head=0,end=0;
  mask=new Uint8Array(count);
  const admit=(i,from)=>{
   if(mask[i]||distance(i)>tolerance||diff(i,from)>Math.max(5,tolerance*.46))return;
   mask[i]=1;queue[end++]=i;
  };
  for(const i of borders)admit(i,i);
  while(head<end){
   const i=queue[head++],x=i%w;
   if(x)admit(i-1,i);
   if(x<w-1)admit(i+1,i);
   if(i>=w)admit(i-w,i);
   if(i<count-w)admit(i+w,i);
  }
  if(end<count*.12||end>count*.985)return keep('coverage');
 }
 // Find separate foreground components. Ignore tiny isolated compression specks,
 // but do not discard separate packages, caps or accessories.
 const seen=new Uint8Array(count),group=new Int32Array(count);
 const fore=i=>data[4*i+3]>16&&(!mask||mask[i]===0);
 let left=w,right=0,top=h,bottom=0,pixels=0,groups=0,largest=0;
 for(let i=0;i<count;i++){
  if(seen[i]||!fore(i))continue;
  let head=0,end=1,l=w,r=0,t=h,b=0;
  group[0]=i;seen[i]=1;
  const scan=j=>{if(!seen[j]&&fore(j)){group[end++]=j;seen[j]=1;}};
  while(head<end){
   const j=group[head++],x=j%w,y=Math.floor(j/w);
   l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
   if(x)scan(j-1);
   if(x<w-1)scan(j+1);
   if(y)scan(j-w);
   if(y<h-1)scan(j+w);
  }
  if(end<Math.max(3,count*.00016)){for(let j=0;j<end;j++)seen[group[j]]=2;continue;}
  if(end>count*.002)groups++;
  pixels+=end;largest=Math.max(end,largest);
  left=Math.min(l,left);top=Math.min(t,top);right=Math.max(r,right);bottom=Math.max(b,bottom);
 }
 const bw=right-left+1,bh=bottom-top+1;
 if(pixels<count*.018||bw<4||bh<4)return keep('empty');
 if(!transparent&&(groups>6||largest<pixels*.39||pixels<bw*bh*.54||left===0||right===w-1||top===0||bottom===h-1))return keep('uncertain');
 // Only alpha changes. A short inside feather reduces JPEG halos without washing out lettering.
 const alpha=new Uint8ClampedArray(count);
 for(let i=0;i<count;i++){
  if(seen[i]!==1)continue;
  let opacity=data[i*4+3];
  if(mask&&(mask[i-1]||mask[i+1]||mask[i-w]||mask[i+w])){
   const delta=Math.max(...bg.map((v,k)=>Math.abs(data[i*4+k]-v)));
   opacity=Math.round(opacity*clamp(delta/(tolerance+12),.3,1));
  }
  alpha[i]=opacity;
 }
 return {state:'ready',reason:transparent?'alpha':'connected',alpha,box:[left,top,bw,bh]};
}

function canvas(w,h){
 const result=document.createElement('canvas');result.width=w;result.height=h;return result;
}
export async function decodeCover(source){
 const img=new Image();
 if(typeof source!=='string'||!source)throw Error('اختر صورة صالحة.');
 if(!source.startsWith('blob:')&&!source.startsWith('https://'))throw Error('اختر صورة آمنة.');
 img.referrerPolicy='no-referrer';img.crossOrigin='anonymous';img.decoding='async';
 let timer;
 try{
  img.src=source;
  await Promise.race([img.decode(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('تعذّر تحميل صورة الغلاف.')),15000);})]);
  const sw=img.naturalWidth,sh=img.naturalHeight;
  if(!sw||!sh||sw*sh>80000000)throw Error('حجم الصورة غير مناسب.');
  const factor=Math.min(1,1440/Math.max(sw,sh)),w=Math.max(2,Math.round(sw*factor)),h=Math.max(2,Math.round(sh*factor));
  const ctx=canvas(w,h).getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,w,h);
  return ctx.getImageData(0,0,w,h);
 }finally{clearTimeout(timer);img.removeAttribute('src');}
}

export function paintCover(input,settings={},result){
 const {data,width:w,height:h}=input;
 const cut=result||isolate(data,w,h,settings);
 const source=canvas(w,h),ctx=source.getContext('2d');
 const copy=new ImageData(new Uint8ClampedArray(data),w,h);
 if(cut.alpha)for(let i=0;i<cut.alpha.length;i++)copy.data[i*4+3]=cut.alpha[i];
 ctx.putImageData(copy,0,0);
 const [x,y,bw,bh]=cut.box;
 const fixed=['original','review'].includes(cut.state);
 const side=fixed?480:coverSide(bw,bh,settings),unit=side/480;
 const output=canvas(side,side),dst=output.getContext('2d');
 const box=placement(bw,bh,fixed?defaults:settings,side);
 dst.imageSmoothingEnabled=true;dst.imageSmoothingQuality='high';
 if(cut.state==='ready'){
  const cy=Math.min(471*unit,box.top+box.height),cx=box.left+box.width/2;
  dst.save();dst.translate(cx,cy);dst.scale(Math.min(box.width*.54,212*unit),12*unit);
  const shadow=dst.createRadialGradient(0,0,0,0,0,1);
  shadow.addColorStop(0,'rgba(18,51,31,0.16)');shadow.addColorStop(1,'rgba(18,51,31,0)');
  dst.fillStyle=shadow;dst.fillRect(-1,-1,2,2);dst.restore();
 }
 dst.drawImage(source,x,y,bw,bh,box.left,box.top,box.width,box.height);
 return {output,cut};
}
function encode(output){
 return new Promise((resolve,reject)=>output.toBlob(blob=>{
  if(!blob?.size||!['image/webp','image/png'].includes(blob.type))return reject(Error('تعذّر حفظ غلاف المعرض.'));
  resolve(blob);
 },'image/webp',.94));
}

// Standalone covers have a single public slot. Keep their transfer bounded
// without touching the full-resolution original, even on PNG-only browsers.
export async function encodeCover(output){
 let blob=await encode(output);
 for(const side of [720,480]){
  if(blob.size<=100*1024)break;
  if(side>=output.width)continue;
  const smaller=canvas(side,side),ctx=smaller.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(output,0,0,side,side);
  blob=await encode(smaller);
 }
 return blob;
}
