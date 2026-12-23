/* One short-lived rig for the macro opening and the handle. The page always owns scrolling. */
;(()=>{
'use strict'
const $=q=>document.querySelector(q),root=document.documentElement
const home=$('#home'),mark=$('#nc-nav .brand img'),bar=$('#nc-nav'),skip=$('#skip-intro'),replay=$('.ne-intro')
if(NC.config.intro===false||NC.config.flower==='static'){replay.hidden=true;skip.hidden=true;return}
const {ease,opening,pull}=NCKinetics,{min,max,sin,PI,exp}=Math
const reduced=NC.reduced
const still=()=>root.hasAttribute('data-still'),pct=n=>min(1,max(0,n)),lerp=(a,b,t)=>a+(b-a)*t
const src=n=>'assets/bud-'+n+'.webp'
const scene=document.createElement('div')
scene.className='nc-germ';scene.hidden=true
scene.innerHTML='<div class="ng-set"></div><div class="ng-final" aria-hidden="true"><img alt="" src="assets/logo.webp"><canvas hidden></canvas></div><div dir="ltr" class="ng-mark">NatureCare</div><div class="ng-ins"><b>اسحبي لتفتّح الزهرة</b><span><i></i></span></div><div class="ng-track"><i></i></div>'
skip.innerHTML+=' '+NC.icon('left')
const speaker=document.createElement('button')
speaker.type='button';speaker.className='ng-audio'
speaker.innerHTML=NC.icon('sound')+'شغّلي الصوت'
speaker.addEventListener('click',()=>{
 if(!NC.sound())NC.toggleSound()
 speaker.hidden=true
})
scene.append(skip,speaker);document.body.append(scene)
const shield=scene.querySelector('.ng-set')
shield.addEventListener('click',()=>{if(mode==='open')interrupt()})
const plane=$('.ng-final'),poster=$('.ng-final img'),canvas=$('.ng-final canvas'),name=$('.ng-mark'),cue=$('.ng-ins b'),line=$('.ng-track')
const grip=document.createElement('button'),encore=document.createElement('button')
grip.className='he-pull';grip.title='اسحبي لتفتّح الزهرة';grip.setAttribute('aria-label','اسحبي للأسفل أو اضغطي لتفتّح الزهرة');grip.innerHTML=NC.icon('down')
encore.className='he-encore';encore.innerHTML=NC.icon('refresh')+' عيدي المقدّمة'
for(const e of [replay,grip,encore])e.type='button'
bar.append(grip);home.append(encore)
let rig=null,frame=0,seq=0,mode='',input=null,progress=0,photo=-1,restoreFocus=false,lastDrag=-1e4
let iris=null,cache=[],width=0,height=0,radius=0,from=0,startTime=-1
function controls(){
 const off=reduced()||still()
 replay.hidden=off;grip.hidden=off||scrollY>16;encore.hidden=off||!!mode
}
function reset(){
 const was=mode;mode='';seq++;cancelAnimationFrame(frame);frame=0
 if(input&&grip.hasPointerCapture(input.id))grip.releasePointerCapture(input.id)
 input=null;progress=0
 if(was){
  if(restoreFocus||document.activeElement===skip||document.activeElement===speaker)mark.closest('a').focus({preventScroll:true})
  restoreFocus=false
  scene.hidden=true;skip.hidden=true;scene.removeAttribute('data-arm')
  iris?.cancel();iris=null
  root.removeAttribute('data-germ');home.classList.remove('he-opening')
  home.style.removeProperty('--he-rise');home.style.removeProperty('--he-shown')
 }
 if(rig){rig.release();rig=null;canvas.width=canvas.height=1}
 cache=[];controls()
}
// Settles when the flower can be drawn, by either renderer. The frames count as ready once the first four are in.
function prime(){
 const ticket=seq
 canvas.hidden=true;poster.hidden=false
 if(root.dataset.pace==='light'||!window.NCRelief)return preload()
 const photo=NCPage.leaf||new Image()
 if(!photo.src)photo.src='assets/leaf-atlas.webp'
 return photo.decode().then(()=>{
  if(seq!==ticket||!mode)return
  if(startTime>=0&&performance.now()-startTime>380&&mode==='open')return preload()
  const d=min(innerWidth<=650?780:1100,max(500,Math.ceil(min(devicePixelRatio,2)*max(radius,min(innerWidth,innerHeight)))))
  canvas.width=canvas.height=d
  const gl=NCRelief(canvas,photo,innerWidth<=650?.77:1)
  if(gl)rig=gl
  if(!gl)return preload()
 }).catch(()=>{if(ticket===seq)return preload()})
}
function preload(){
 if(!cache.length&&mode)for(let i=0;i<=15;i++){const img=new Image();img.src=src(i);cache.push(img)}
 return Promise.all(cache.slice(0,4).map(img=>img.decode().catch(()=>{})))
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();rig=null;preload()})
function paint(s,n,x,y,size,mask=false){
 plane.style.transform='translate3d('+(x-size/2)+'px,'+(y-size/2)+'px,0) scale('+size/100+')'
 plane.style.maskImage=mask?'radial-gradient(closest-side,#000 84%,transparent 100%)':'none'
 if(rig){
  try{rig.draw(s);poster.hidden=true;canvas.hidden=false;scene.dataset.renderer='webgl2';return}
  catch{rig.release();rig=null;preload()}
 }
 if(n!==photo){poster.src=src(n);photo=n}
 poster.hidden=false;canvas.hidden=true;scene.dataset.renderer='frames'
}
function box(){
 width=innerWidth;height=innerHeight;radius=min(width*.88,height*.545,535)
 name.style.top=(height*.446+radius*.50+10)+'px'
}
function place(d){
 const a=mark.getBoundingClientRect()
 const w=a.width||38,x=a.left+w*.5,y=a.top+w*.5
 return [lerp(width*.5,x,d)+min(width*.076,52)*sin(PI*d),lerp(height*.446,y,d)-min(78,height*.083)*sin(PI*d),lerp(radius,w*1.062,d)]
}
function prop(key,val){scene.style.setProperty('--'+key,String(val))}
function chart(t,pose){
 const t2=pose==='blossom'?t*1.39:t
 const fly=ease(1.52,2.20,t2),back=ease(1.46,2.03,t2),arrive=ease(.30,1,t2)
 const [dx,dy,diam]=place(fly)
 let s,n,y=dy,side=diam
 if(pose==='blossom'){
  const r=1-ease(.06,1.39,t2)-.053*sin(PI*ease(.83,1.56,t2))
  s=pull(r*from);n=15-Math.round(5*max(0,r*from))
 }else{
  const cover=max(width,height)*1.13
  side=lerp(cover,diam,ease(.62,1.13,t))
  y=lerp(height*.5,dy,arrive)
  const ratio=lerp(min(2.75,max(1,cover/min(width,height)/1.26)),1,arrive)
  s=opening(t,ratio);n=min(15,Math.round(t*10))
 }
 shield.style.pointerEvents=t2<1.74?'auto':'none'
 prop('wax',1-back);prop('echo',0);prop('name',ease(.93,1.28,t2)*(1-ease(1.42,1.72,t2)))
 prop('lift',12*(1-ease(.93,1.3,t2))+'px');prop('line',pct(t2/2.2))
 home.style.setProperty('--he-rise',46*(1-ease(1.39,2.18,t2))+'px')
 home.style.setProperty('--he-shown',ease(1.42,2.07,t2))
 skip.hidden=t2>1.87
 speaker.hidden=skip.hidden||pose!=='open'||NC.sound()
 paint(s,n,dx,y,side,pose==='open'&&t>.55&&t<1.11)
}
function drag(f,echo=true){
 shield.style.pointerEvents='none'
 const travel=ease(0,.86,f),[x,y,size]=place(1-travel)
 prop('wax',.94*travel);prop('echo',echo?ease(.22,.65,f):0);prop('name',0);prop('line',pct(f/.83))
 const arm=f>=.83
 if(scene.hasAttribute('data-arm')!==arm){
  scene.toggleAttribute('data-arm',arm);cue.textContent=arm?'فلّتي لتتفتّح':'اسحبي لتفتّح الزهرة'
 }
 const s=pull(f)
 paint(s,15-Math.round(5*pct(f)),x,y,size)
}
function run(ts){
 if(!mode)return
 if(startTime<0){
  startTime=ts
 }
 const t=max(0,(ts-startTime)/1000)
 if(mode==='pull'){
  drag(progress);frame=0;return
 }
 if(mode==='return'){
  if(t>.47)return reset()
  drag(max(0,from*exp(-10*t)*(Math.cos(t*11)+.91*Math.sin(t*11))),false)
 }else{
  if(t>=2.2/(mode==='blossom'?1.39:1))return reset()
  chart(t,mode)
 }
 frame=requestAnimationFrame(run)
}
function begin(kind,first=false){
 if(reduced()||still()||document.hidden)return
 reset();mode=kind;box();photo=-1;startTime=-1
 if(kind==='open'){
  if(scrollY>0)scrollTo({top:0,behavior:'instant'})
  remember()
 }
 home.classList.add('he-opening');root.setAttribute('data-germ','')
 scene.hidden=false;speaker.hidden=true;line.hidden=kind!=='open';skip.hidden=kind!=='open'
 controls()
 const flower=prime()
 if(first)NC.part=wait=>enter(wait,flower)
 else if(kind==='open'){chart(0,kind);frame=requestAnimationFrame(run)}else drag(0)
}
function remember(){if(!NCPage.preview)try{sessionStorage.setItem('nc4.intro','seen')}catch{}}
// The first opening stays behind the waiting screen until its flower can be drawn, then a circle grows from the logo and
// lets it through. The clock starts with the circle. A flower that is still late gives up its turn and the page opens.
const leave=NC.part
async function enter(wait,flower){
 const ticket=seq,since=performance.now()
 const drawn=await Promise.race([flower.then(()=>true),new Promise(done=>setTimeout(done,500))])
 if(seq!==ticket||!mode)return leave(wait)
 if(!drawn){reset();return leave(wait)}
 // The circle covers the still close-up at the start, and the wait for the flower comes off the opening, not on top of it.
 const now=performance.now(),lead=min(500,max(200,now-since))
 startTime=now-lead;chart(lead/1000,mode);frame=requestAnimationFrame(run)
 const logo=wait.querySelector('img').getBoundingClientRect(),x=logo.x+logo.width/2,y=logo.y+logo.height/2
 const far=Math.hypot(max(x,innerWidth-x),max(y,innerHeight-y)),at=r=>({clipPath:'circle('+r+'px at '+x+'px '+y+'px)'})
 wait.style.pointerEvents='none';scene.style.zIndex=9001
 // The full circle stays on until the scene closes: lifting it mid-way counts as a layout shift.
 iris=scene.animate([at(logo.width/2),at(far)],{duration:420,easing:'cubic-bezier(.77,0,.175,1)',fill:'forwards'})
 await iris.finished.catch(()=>{})
 scene.style.zIndex=''
 if(!mode)return leave(wait)
}
function repeat(e){
 if(reduced())return
 begin('open')
 if(e?.detail===0&&mode){restoreFocus=true;skip.focus({preventScroll:true})}
}
skip.addEventListener('click',reset);replay.addEventListener('click',repeat);encore.addEventListener('click',repeat)
grip.addEventListener('click',e=>{if(!e.detail||performance.now()-lastDrag>420)repeat(e)})
grip.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0||mode||scrollY>16||reduced())return
 begin('pull');if(!mode)return
 input={id:e.pointerId,y:e.clientY}
 grip.setPointerCapture(e.pointerId)
})
grip.addEventListener('pointermove',e=>{
 if(!input||input.id!==e.pointerId)return
 progress=pct((e.clientY-input.y)/min(114,max(80,innerHeight*.135)))
 if(progress>.085)input.pulled=true
 if(!frame)frame=requestAnimationFrame(run)
})
function release(e){
 if(!input||input.id!==e.pointerId)return
 const ok=e.type==='pointerup',moved=input.pulled
 input=null;lastDrag=performance.now()
 if(grip.hasPointerCapture(e.pointerId))grip.releasePointerCapture(e.pointerId)
 if(ok&&!moved&&progress<.055){repeat();return}
 from=progress;startTime=-1
 mode=ok&&progress>=.83?'blossom':'return'
 if(!frame)frame=requestAnimationFrame(run)
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])grip.addEventListener(type,release)
function interrupt(){if(mode)reset()}
addEventListener('wheel',interrupt,{passive:true,capture:true})
addEventListener('touchmove',e=>{if(mode&&!input)interrupt()},{passive:true,capture:true})
addEventListener('scroll',()=>{if(scrollY>2&&mode)reset();controls()},{passive:true})
addEventListener('resize',()=>{if(mode){box();if(input&&!frame)frame=requestAnimationFrame(run)}})
addEventListener('keydown',e=>{if(mode&&e.key!=='Enter'&&e.key!==' ')interrupt()},true)
addEventListener('pointerdown',e=>{if(mode&&!input&&!scene.contains(e.target)&&!grip.contains(e.target))interrupt()},true)
addEventListener('nc:modal',e=>{if(e.detail)interrupt()})
addEventListener('pagehide',interrupt)
document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt()})
const motion=matchMedia('(prefers-reduced-motion: reduce)')
function prefs(){if(reduced())interrupt();controls()}
motion.addEventListener('change',prefs)
new MutationObserver(prefs).observe(root,{attributes:true,attributeFilter:['data-lite','data-pace','data-still']})
controls()
if(!NCPage.opened&&!window.ncReviewAnchor&&(!location.hash||location.hash==='#home')&&scrollY<=2){if(NCPage.quick)begin('open',true);else remember()}
const end=$('.ne-text img')
let footerPlayed=false
if(end&&window.IntersectionObserver){
 const watcher=new IntersectionObserver(entries=>{
  if(footerPlayed||!entries[0].isIntersecting||reduced())return
  footerPlayed=true;watcher.disconnect()
  const img=end.getAttribute('src')
  end.classList.add('ne-sprout')
  let prior=-1,stamp=performance.now()
  function fan(now){
   const t=(now-stamp)/880
   if(t>=1||document.hidden||reduced()||end.getBoundingClientRect().top>innerHeight){end.src=img;return}
   const n=10+Math.floor(5*ease(0,.86,t))
   if(n!==prior){end.src=src(n);prior=n}
   requestAnimationFrame(fan)
  }
  requestAnimationFrame(fan)
 },{threshold:.28})
 watcher.observe(end)
}
})()
