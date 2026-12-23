/* One renderer follows the flower into the close-up. Never spin a hidden or idle scene. */
;(function(){
'use strict'
const clamp=(x,a,b)=>Math.min(Math.max(x,a),b)
const curve=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
const zeros=()=>new Float32Array(8)
const rest=[.055,-.07]
const posterKey=i=>'assets/bloom-'+i+'.webp'
function mount(host,select,showPeek){
 const root=document.documentElement
 const reduced=()=>NC.config.flower==='static'||NC.reduced()
 const orbit=host.closest('.bl-orbit')
 const mark=document.createElement('div')
 mark.className='bl-sculpture'
 const canvas=document.createElement('canvas')
 const backup=new Image()
 backup.alt='';backup.decoding='async';backup.loading='lazy';backup.width=backup.height=560;backup.draggable=false
 backup.src=posterKey(0)
 mark.append(backup,canvas);host.append(mark)
 const atlas=new Image()
 const seen=zeros(),bend=zeros(),weak=(navigator.deviceMemory||8)<=3||(navigator.hardwareConcurrency||8)<=3
 let peek=-1,pressure=0,pressAt=-1e5
 let started=false,live=false,inSight=false,request=0,first=true,ready=false
 let index=0,hover=-1,gl=null,zoomed=false,zoom=1,focus=null,pointer=null
 let birth=-1e5,tap=-1e5,celebrate=-1e5,last=0,animateTo=0
 let from=zeros(),lift=zeros(),gold=zeros(),aim=[...rest],tilt=[...rest],pan=[0,0]
 lift[0]=gold[0]=1
 let oldGold=gold.slice()
 const time=()=>performance.now()
 function enabled(){return NC.config.flower!=='static'&&root.dataset.lite!=='true'&&!root.hasAttribute('data-still')&&!navigator.connection?.saveData}
 function hint(){
  if(!focus)return
  focus.textContent=zoom>1?'اسحبي لتفحّص التفاصيل':live?'اسحبي لتدوير الزهرة':'كبّري الزهرة لتشوفي التفاصيل'
 }
 function queue(ms=0){
  if(document.hidden||!(inSight||zoomed)||!gl||!live)return
  animateTo=Math.max(animateTo,time()+ms)
  if(!request)request=requestAnimationFrame(frame)
 }
 function frame(stamp){
  request=0
  if(document.hidden||!(inSight||zoomed)||!gl||!live)return
  const quiet=reduced(),dt=Math.max(.001,Math.min(.08,(stamp-last)*.001))
  last=stamp
  const q=quiet?1:curve((stamp-tap)/390)
  const on=(stamp-tap)/710, opening=quiet?2:Math.max(0,(stamp-birth)/810)
  const force=quiet?0:Math.exp(-4.3*on)*Math.sin(Math.PI*clamp(on,0,1)*2)
  const base=quiet?1:1-Math.exp(-dt*13)
  let moving=false
  for(let i=0;i<2;i++){
   tilt[i]+=(aim[i]-tilt[i])*base
   if(Math.abs(tilt[i]-aim[i])>.0006)moving=true
  }
  const heights=zeros(),color=zeros()
  for(let i=0;i<8;i++){
   const target=i===index?1:0
   lift[i]=from[i]*(1-q)+target*q
   gold[i]=oldGold[i]*(1-q)+target*q
   const wave=quiet?0:Math.sin(Math.PI*clamp((stamp-celebrate-i*67)/445,0,1))
   const push=peek===i?1.05+pressure*.31:i===hover?.24+pressure*.5:0
   bend[i]+=(push-bend[i])*(quiet?1:1-Math.exp(-dt*21))
   if(Math.abs(push-bend[i])>.002)moving=true
   heights[i]=zoomed?0:Math.max(lift[i]*(peek<0?1:.16)+target*force*.61,bend[i])+wave*.58
   color[i]=zoomed?0:Math.max(gold[i]*(peek<0?1:.14),wave*.59,bend[i]*.86)
  }
  const spread=1-curve(opening/1.30)
  const x=tilt[0]-.29*spread,y=tilt[1]+.22*spread
  const light=[-.64+x*.59,.75+y*.53,.98]
  const sheen=quiet?4:peek>=0?-1.45+(stamp-pressAt)*.009:opening<1.5?-1.8+opening*2.55:-1.6+on*3.1
  const side=clamp(Math.round((mark.clientWidth||268)*(weak?1.35:Math.max(1.6,Math.min(2.45,devicePixelRatio||1)))),290,zoomed?1350:805)
  if(canvas.width!==side)canvas.width=canvas.height=side
  const curl=quiet||zoomed?0:Math.max(...bend)*.082
  gl.draw({seen,bend:curl,roll:curl*x,show:opening,lift:heights,gold:color,tilt:[x,y],light,sheen,scale:zoomed?.933*zoom:.889,pan})
  if(!mark.classList.contains('is-live'))mark.classList.add('is-live')
  if(!quiet&&(moving||stamp<animateTo||opening<1.51))request=requestAnimationFrame(frame)
 }
 function fallback(reason){
  cancelAnimationFrame(request);request=0
  live=false;mark.classList.remove('is-live');mark.dataset.renderer=reason;hint()
  backup.src=posterKey(index)
 }
 function init(){
  if(!ready||gl||!enabled()||!(inSight||zoomed))return
  try{
   gl=NCRelief(canvas,atlas,matchMedia('(max-width:740px)').matches?.83:1)
   live=true;mark.dataset.renderer='webgl2'
   if(first&&!zoomed&&!reduced())birth=time()
   first=false;hint();queue(20)
  }catch{fallback('webp')}
 }
 function sync(){
  if(!enabled()){
   if(gl){gl.release();gl=null}
   fallback('lite');return
  }
  if(!(inSight||zoomed))return
  if(started){init();queue(10);return}
  started=true
  atlas.onload=()=>{ready=true;init()}
  atlas.onerror=()=>{started=false;fallback('webp')}
  atlas.src='assets/leaf-atlas.webp'
 }
 function stop(){
  cancelAnimationFrame(request);request=0
 }
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();gl=null;fallback('lost')})
 canvas.addEventListener('webglcontextrestored',()=>{sync()})
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else sync()})
 if('IntersectionObserver' in window){
  new IntersectionObserver(([entry])=>{
   inSight=entry.isIntersecting
   if(inSight||zoomed)sync();else stop()
  },{threshold:.05}).observe(host)
 }else{inSight=true;sync()}
 if('ResizeObserver' in window)new ResizeObserver(()=>queue()).observe(mark)
 new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['data-lite','data-pace','data-still']})
 matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',sync)
 function choose(i,initial=false,all=false,marked=new Set()){
  for(let k=0;k<8;k++)seen[k]=marked.has(k)?1:0
  const now=time()
  from=lift.slice();oldGold=gold.slice()
  if(peek===i){
   // Preserve the lifted pose at release, then settle directly onto the latched petal.
   from.fill(0);oldGold.fill(0);from[i]=Math.max(.86,bend[i]);oldGold[i]=1
  }
  index=i;host.dataset.choice=String(i)
  if(!live||zoomed)backup.src=posterKey(index)
  if(!initial){tap=now;if(all)celebrate=now}
  queue(all?1050:775)
 }
 function locationOf(e){
  const r=host.getBoundingClientRect()
  const x=2*(e.clientX-r.left)/r.width-1,y=2*(e.clientY-r.top)/r.height-1
  const d=Math.hypot(x,y)
  const i=(Math.floor(Math.atan2(y,x)*4/Math.PI)+10)%8
  return {x,y,d,i}
 }
 host.addEventListener('click',e=>{
  if(zoomed)return
  const {d,i}=locationOf(e)
  if(d<.133){open();return}
  if(d<.97)select(i)
 })
 // An angular gesture is armed by a horizontal start. Vertical panning always stays native.
 let drag=null,ghost=false
 function preview(i){
  if(peek===i)return
  peek=i
  if(!live)backup.src=posterKey(i<0?index:i)
  orbit.classList.toggle('is-peeking',i>=0)
  for(const el of orbit.querySelectorAll('[data-petal]'))el.classList.toggle('is-peek',Number(el.dataset.petal)===i)
  showPeek(i)
  pressAt=time()
  queue(300)
 }
 function resetPointer(){
  if(zoomed||drag)return
  hover=-1;pressure=0;aim=[...rest];queue(300)
 }
 function end(success=false){
  if(!drag)return
  const {id,holder,active}=drag,choice=peek
  drag=null
  if(active||!success)ghost=true
  if(holder.hasPointerCapture(id))holder.releasePointerCapture(id)
  if(active){
   if(success&&choice>=0)select(choice)
   preview(-1)
  }
  resetPointer()
 }
 const cancel=()=>end(false)
 window.addEventListener('pointerdown',e=>{
  if(drag&&drag.id!==e.pointerId)cancel()
 },true)
 orbit.addEventListener('pointerdown',e=>{
  if(zoomed||drag||!e.isPrimary||e.button!==0)return
  ghost=false
  const holder=e.target.closest('.bl-mark,.bl-leaf')
  if(!holder)return
  const {d,i}=locationOf(e)
  if(holder===host&&d<.133)return
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,holder,active:false,outer:holder!==host}
  holder.setPointerCapture(e.pointerId)
  hover=holder===host?i:Number(holder.dataset.petal);pressure=.5
  queue(170)
 })
 orbit.addEventListener('pointermove',e=>{
  if(zoomed)return
  const {d,x,y,i}=locationOf(e)
  if(!drag){
   if(e.pointerType==='touch'||reduced()||!host.contains(e.target))return
   hover=d>=.133&&d<.95?i:-1;host.classList.toggle('is-lens',d<.133)
   aim=[rest[0]+x*.188,rest[1]-y*.188];queue(96)
   return
  }
  if(drag.id!==e.pointerId)return
  if(!drag.active){
   const dx=Math.abs(e.clientX-drag.x),dy=Math.abs(e.clientY-drag.y)
   if(Math.hypot(dx,dy)<(e.pointerType==='touch'?9:5))return
   if(e.pointerType==='touch'&&dy>dx)return cancel()
   drag.active=true
  }
  if(d<.135||d>(drag.outer?1.53:1.01))return cancel()
  pressure=clamp(e.pressure||.45,.25,.95)
  aim=reduced()?[...rest]:[rest[0]+x*.185,rest[1]-y*.185]
  hover=-1
  preview(i);queue(135)
 })
 orbit.addEventListener('pointerup',e=>{
  if(drag?.id!==e.pointerId)return
  if(drag.active){
   const {d,i}=locationOf(e)
   if(d<.135||d>(drag.outer?1.53:1.01))return cancel()
   preview(i)
  }
  end(true)
 })
 for(const type of ['pointercancel','lostpointercapture'])orbit.addEventListener(type,e=>{if(drag?.id===e.pointerId)cancel()})
 orbit.addEventListener('click',e=>{
  if(e.detail&&ghost){e.preventDefault();e.stopImmediatePropagation();ghost=false}
 },true)
 window.addEventListener('blur',cancel)
 window.addEventListener('resize',cancel)
 window.addEventListener('scroll',cancel,{passive:true})
 window.addEventListener('keydown',e=>{if(e.key==='Escape')cancel()})
 document.addEventListener('visibilitychange',cancel)
 host.addEventListener('pointerleave',resetPointer)
 for(const el of orbit.querySelectorAll('[data-petal]')){
  el.addEventListener('pointerenter',e=>{
   if(zoomed||drag||reduced()||e.pointerType==='touch')return
   hover=+el.dataset.petal
   const angle=(hover+.5)*Math.PI/4
   aim=[rest[0]+.12*Math.sin(angle),rest[1]+.12*Math.cos(angle)]
   queue(135)
  })
  el.addEventListener('pointerleave',resetPointer)
 }
 const expand=document.querySelector('.bl-expand')
 expand.addEventListener('click',open)
 function pose(){
  if(!live){
   backup.style.transform='translate('+(pan[0]*50)+'%,'+(-pan[1]*50)+'%) scale('+zoom+')'
  }else backup.style.transform=''
  queue()
 }
 function open(){
  if(zoomed)return
  cancel();zoomed=true;pointer=null;hover=-1;zoom=1;aim=[-.235,.16];birth=tap=celebrate=-1e5
  backup.src=posterKey(index)
  // Keep the in-page dial visible under the soft backdrop while the active canvas moves.
  const seat=backup.cloneNode()
  seat.loading='eager';seat.className='bl-seat';host.append(seat)
  const d=NC.modal({title:'زهرة NatureCare',className:'bl-view',width:650,
   body:'<div class="bl-space" tabindex="0" role="group" aria-label="مجسّم الزهرة" aria-describedby="bl-hint"></div><p id="bl-hint"></p>',
   footer:'<button type="button" data-fit>'+NC.icon('refresh')+' للوضع الأصلي</button><div dir="ltr"><button type="button" data-less aria-label="تصغير">'+NC.icon('minus')+'</button><output>100%</output><button type="button" data-more aria-label="تكبير">'+NC.icon('plus')+'</button></div>',
   onClose(){
    zoomed=false;pointer=focus=null;aim=[...rest];pan=[0,0];zoom=1
    host.append(mark);seat.remove();backup.style.transform=''
    queue(450)
   }
  })
  const space=d.querySelector('.bl-space'),less=d.querySelector('[data-less]'),more=d.querySelector('[data-more]')
  space.append(mark);focus=d.querySelector('#bl-hint');sync();pose()
  function resize(z){
   zoom=clamp(z,1,2.5)
   if(zoom===1)pan=[0,0];else{pan=pan.map(x=>clamp(x,1-zoom,zoom-1))}
   d.querySelector('output').value=Math.round(100*zoom)+'%'
   less.disabled=zoom<=1;more.disabled=zoom>=2.5
   space.dataset.drag=String(zoom>1||live)
   hint();pose()
  }
  function move(dx,dy){
   if(zoom>1){
    pan[0]=clamp(pan[0]+dx*2,1-zoom,zoom-1)
    pan[1]=clamp(pan[1]-dy*2,1-zoom,zoom-1)
   }else{
    aim=[clamp(aim[0]-dx*2.36,-1.12,1.12),clamp(aim[1]+dy*2.36,-1.12,1.12)]
   }
   pose()
  }
  more.onclick=()=>resize(zoom+.5);less.onclick=()=>resize(zoom-.5)
  d.querySelector('[data-fit]').onclick=()=>{aim=[...rest];resize(1)}
  space.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return
   pointer={x:e.clientX,y:e.clientY,id:e.pointerId}
   space.setPointerCapture(e.pointerId)
  }
  space.onpointermove=e=>{
   if(pointer?.id!==e.pointerId)return
   move((e.clientX-pointer.x)/space.clientWidth,(e.clientY-pointer.y)/space.clientHeight)
   pointer.x=e.clientX;pointer.y=e.clientY
  }
  space.onpointerup=space.onpointercancel=space.onlostpointercapture=e=>{if(e.pointerId===pointer?.id)pointer=null}
  space.onkeydown=e=>{
   const dir={ArrowLeft:[-.09,0],ArrowRight:[.09,0],ArrowUp:[0,-.09],ArrowDown:[0,.09]}[e.key]
   if(dir){e.preventDefault();move(...dir)}
   else if(e.key==='+'||e.key==='-'){e.preventDefault();resize(zoom+(e.key==='+'?.5:-.5))}
  }
  resize(1)
 }
 return {choose}
}
window.NCFlower=mount
})()
