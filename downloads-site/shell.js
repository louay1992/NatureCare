(()=>{
'use strict'
const root=document.documentElement,store=window.NCConfig,s=store.effective()
const paths={
 close:'M6 6l12 12M6 18 18 6',left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',down:'m5 9 7 7 7-7',up:'m5 15 7-7 7 7',
 plus:'M3 12h18M12 3v18',minus:'M3 12h18',check:'m4 12 5 5L20 6',play:'M7 4v16l13-8Z',pause:'M8 4v16M16 4v16',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4', link:'M10 13a4.5 4.5 0 0 0 6.5 0l3-3a4.6 4.6 0 0 0-6.5-6.5L11 5.4M14 11a4.5 4.5 0 0 0-6.5 0l-3 3a4.6 4.6 0 0 0 6.5 6.5l2-1.9',
 arrow:'M20 12H4m7-7-7 7 7 7',phone:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2ZM10 5h4m-3 14h2',
 cart:'M2 3h3l2 13h12l3-10H6M8 20a1 1 0 1 0 2 0 1 1 0 1 0-2 0M16 20a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
 bag:'M5 7h14l2 14H3ZM9 10V6a3 3 0 0 1 6 0v4',home:'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9',
 bot:'M7 6h10q4 0 4 4v6q0 4-4 4H7q-4 0-4-4v-6q0-4 4-4ZM12 2v4m-4 5v1m8-1v1m-6 4q2 1 4 0M1 11v4m22-4v4',
 message:'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10q0 2-2 2H9l-6 4ZM7 9h10M7 13h6',send:'M21 3 3 10l8 3 3 8ZM11 13 21 3',
 help:'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4 3q-1 0-1 2m0 3v.2',
 team:'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20a7 6 0 0 1 14 0M16 4a4 4 0 0 1 0 8m2 2a6 6 0 0 1 4 6',
 chart:'M3 3v18h18M8 17v-5m5 5V7m5 10V4',wallet:'M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h15v10H5q-2 0-2-2V7m18 6h-5v4h5',
 camera:'M3 6h5l2-3h4l2 3h5v14H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',copy:'M9 9h12v12H9zM5 15H3V3h12v2',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c6 5 6 15 0 20-6-5-6-15 0-20Z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
 moon:'M20 15a9 9 0 0 1-11-12 9.5 9.5 0 1 0 11 12Z',
 spark:'M10 3q0 8 8 9-8 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6m-3 12v4m-2-2h4',
 sound:'M3 9h4l6-5v16l-6-5H3ZM16 8q4 4 0 8m3-11q7 7 0 14',mute:'M3 9h4l6-5v16l-6-5H3ZM16 9l6 6m0-6-6 6',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2',refresh:'M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6M21 14a9 9 0 0 1-16 4l-2-3m0 6v-6h6',
 gift:'M3 8h18v5H3zM5 13v8h14v-8m-7 8V8q-4-8-7-4-2 4 7 4 9 0 7-4-3-4-7 4Z',heart:'M12 21 4 13C-2 5 7-1 12 6c5-7 14-1 8 7Z',
 edit:'M15 5l4 4m-1-7 4 4L8 20l-6 2 2-6Z',trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
 eye:'M2 12Q12-4 22 12 12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',share:'M8 11l8-5m-8 7 8 5M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
 shield:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6',settings:'M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
 mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
 image:'M3 3h18v18H3zM3 17l5-5 4 4 3-3 6 6M17 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',star:'m12 2 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z',
 target:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 12v.1',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v6m0-10v.2',bolt:'M14 2 4 14h7l-1 8 10-12h-7Z',
 menu:'M3 5h18M3 12h18M3 19h11',qr:'M3 3h6v6H3ZM15 3h6v6h-6ZM3 15h6v6H3ZM15 15h2v2h-2zM21 15v3m-6 3h6',
 expand:'M3 9V3h6m6 0h6v6M9 21H3v-6m12 6h6v-6',pin:'M12 22Q4 13 4 10a8 8 0 1 1 16 0q0 4-8 12ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
 truck:'M2 17V5h12v12H8m6-9h4l4 5v4h-2m-12 1a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
 user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21q0-7 8-7t8 7',mail:'M3 5h18v14H3zM3 6l9 7 9-7',save:'M4 3h13l4 4v14H3V3ZM8 3v6h8V3M8 21v-8h8v8',
 leaf:'M21 3C2 3 2 13 6 18 11 22 21 21 21 3ZM3 21 14 10'
}
const $=(q,node=document)=>node.querySelector(q)
const esc=t=>String(t??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[a])
function icon(name){return '<svg class="nc-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+(paths[name]||paths.spark)+'"/></svg>'}
const segments=Array.from({length:8},(_,i)=>{
 const ang=(i+.5)*Math.PI/4
 const ray=d=>[50+80*Math.cos(d),50+80*Math.sin(d)].map(x=>x.toFixed(2)+'%').join(' ')
 return '<i style="--i:'+i+';--dx:'+Math.cos(ang).toFixed(3)+';--dy:'+Math.sin(ang).toFixed(3)+';clip-path:polygon(50% 50%,'+ray(ang-Math.PI/8-.002)+','+ray(ang+Math.PI/8+.002)+')"></i>'
}).join('')
function logo(size=40,mode='idle'){
 return '<span aria-hidden="true" class="nc-logo nc-logo-'+esc(mode)+'" style="--size:'+(+size||40)+'px">'+(mode==='idle'?'':segments)+'<img alt="" src="assets/logo.webp" width="100" height="100"></span>'
}
const previewPrefs={}
function get(key,def){if(NCPage.preview)return previewPrefs[key]??def;try{return localStorage.getItem('nc4.'+key)??def}catch{return def}}
function set(key,v){if(NCPage.preview){previewPrefs[key]=String(v);return}try{localStorage.setItem('nc4.'+key,String(v))}catch{}}
const prefers=matchMedia('(prefers-reduced-motion:reduce)'),dark=matchMedia('(prefers-color-scheme: dark)')
const theme=()=>{const t=get('theme',s.theme);return t==='auto'?(dark.matches?'dark':'light'):t}
const reduced=()=>s.motion==='reduced'||prefers.matches||root.dataset.lite==='true'||root.dataset.pace==='calm'||root.hasAttribute('data-still')
root.dataset.theme=theme();root.dataset.lite=String(s.lite||navigator.connection?.saveData===true||get('lite','')==='true')
root.dataset.density=s.density
dark.addEventListener?.('change',()=>{root.dataset.theme=theme()})
// Every visit opens silent. Sound belongs to the visitor who asks for it, and then only to an outcome:
// the other names passed to fx() mark steps that already answer on screen.
const outcomes=/^(coin|done|goal|ok|bloom|error)$/
const map={ok:'otp_ok'}
const media=new Map()
let enabled=false,lastAction=-100,toastJob,seq=0
function fx(name){
 // One foreground effect at a time. Never queue audio that belongs to an old gesture.
 if(!outcomes.test(name)||document.hidden||root.hasAttribute('data-still'))return
 const now=performance.now()
 if(name===fx.previous&&now-lastAction<145)return
 fx.previous=name;lastAction=now
 if(name!=='error'&&navigator.userActivation?.hasBeenActive&&get('haptic','on')==='on'&&!reduced()&&navigator.vibrate&&matchMedia('(pointer:coarse)').matches){
  try{navigator.vibrate(name==='done'||name==='bloom'?[12,48,14]:12)}catch{}
 }
 if(!enabled||!fx.canPlay?.()||name==='bloom'&&root.dataset.lite==='true')return
 const gain=Math.min(1,Math.max(0,Number(get('effects','85'))/100))
 if(!gain)return
 const tag=map[name]||name
 let clip=media.get(tag)
 if(!clip){
  clip=new Audio('fx/'+tag+'.mp3')
  media.set(tag,clip)
 }
 fx.stop()
 fx.current=clip
 try{
  clip.volume=(name==='bloom'?.45:.48)*gain
  clip.currentTime=0
  clip.play().catch(()=>{})
 }catch{}
}
fx.stop=()=>{
 fx.current?.pause()
 fx.current=null
}
function toggleSound(){
 if(s.sound===false)return
 enabled=!enabled
 window.dispatchEvent(new CustomEvent('nc:sound',{detail:enabled}))
 if(enabled)fx('ok');else fx.stop()
 return enabled
}
const settleCurve='cubic-bezier(.22,1,.36,1)',sheetCurve='cubic-bezier(.32,.72,0,1)'
function play(el,frames,ms=400,easing=settleCurve){
 if(!el?.animate)return
 if(!reduced())return el.animate(frames,{duration:ms,easing})
 if(root.dataset.lite==='true'||root.hasAttribute('data-still'))return
 // Less motion keeps the change readable: the same step arrives as a short fade, with no travel.
 const fade=frames.map(f=>({opacity:Number(f.opacity??1)}))
 if(fade.some(f=>f.opacity!==fade[0].opacity))return el.animate(fade,{duration:Math.min(ms,150),easing:'ease-out'})
}
// One spring for whatever a finger can throw: it starts at the finger's speed and stops wherever it is caught.
// `near` is the distance that counts as arrived, `response` the pace in seconds. Returns the stop.
function spring({at,speed=0,to=0,damping=1,response=.34,near=.001,draw,done}){
 const w=2*Math.PI/response
 let then=performance.now()
 let frame=requestAnimationFrame(function step(now){
  const h=Math.min(.034,Math.max(0,(now-then)/1000))/4
  then=now
  for(let i=0;i<4;i++){speed-=(w*w*(at-to)+2*damping*w*speed)*h;at+=speed*h}
  if(Math.abs(at-to)<near&&Math.abs(speed)<near*20){draw(to,0);done?.();return}
  draw(at,speed)
  frame=requestAnimationFrame(step)
 })
 return ()=>cancelAnimationFrame(frame)
}
// A folded block opens and closes along its own height, and turns back from wherever it is.
const folds=new WeakMap()
const unfolded=d=>d.open&&d.dataset.fold!=='out'
function fold(d,open=!unfolded(d)){
 if(open===unfolded(d))return
 const from=d.getBoundingClientRect().height
 folds.get(d)?.cancel();folds.delete(d);delete d.dataset.fold
 if(reduced()||!from||!d.animate){d.open=open;return}
 let to
 if(open){d.open=true;to=d.offsetHeight}
 else{
  const head=$('summary',d),box=getComputedStyle(d)
  to=head.getBoundingClientRect().bottom-d.getBoundingClientRect().top+parseFloat(getComputedStyle(head).marginBottom)+parseFloat(box.paddingBottom)+parseFloat(box.borderBottomWidth)
 }
 d.dataset.fold=open?'in':'out'
 const a=d.animate([{height:from+'px'},{height:to+'px'}],{duration:open?240:180,easing:settleCurve,fill:'forwards'})
 folds.set(d,a)
 a.onfinish=()=>{
  if(folds.get(d)!==a)return
  folds.delete(d);delete d.dataset.fold
  if(!open)d.open=false
  a.cancel()
 }
}
document.addEventListener('click',e=>{
 const head=e.target.closest?.('summary')
 if(!head||e.defaultPrevented||head.parentNode.tagName!=='DETAILS')return
 e.preventDefault();fold(head.parentNode)
})
function toast(text,kind='success'){
 let node=$('.nc-toast')
 if(!node){node=document.createElement('div');node.className='nc-toast';node.setAttribute('role','status')}
 const at=$('dialog[open]')||document.body
 if(node.parentNode!==at)at.append(node)
 node.classList.toggle('is-error',kind==='error')
 node.innerHTML=icon(kind==='error'?'info':'check')+'<span>'+esc(text)+'</span>'
 // A message already on screen keeps its place and changes its words. One on its way out turns back.
 if(node.classList.contains('is-on'))play($('span',node),[{opacity:.3},{opacity:1}],180)
 else{node.getBoundingClientRect();node.classList.add('is-on')}
 clearTimeout(toastJob)
 toastJob=setTimeout(()=>{node.classList.remove('is-on');toastJob=setTimeout(()=>node.remove(),220)},3700)
}
function go(id){
 const section=document.getElementById(id.replace(/^#/,''))
 if(!section||section.hidden){toast('هالقسم مو متاح حالياً.','error');return}
 section.scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'})
}
// A first window comes from where it leaves: the bottom edge on a phone, the middle of the page elsewhere.
// A window that takes another's place keeps the veil and the surface, and only its contents step across.
const docked=matchMedia('(max-width:640px)')
function arrive(d,from,back=false){
 d.toggleAttribute('data-next',!!from)
 if(!from){
  if(docked.matches&&!reduced())play(d,[{transform:'translateY(100%)'},{transform:'none'}],320,sheetCurve)
  else play(d,[{opacity:.2,transform:'translateY(22px) scale(.965)'},{opacity:1,transform:'none'}],385)
  return
 }
 for(const part of d.children)play(part,[{opacity:.1,transform:'translateX('+(back?18:-18)+'px)'},{opacity:1,transform:'none'}],240)
 if(!docked.matches||reduced())return
 // The sheet starts at the height the last one had, once its own contents are in. When it shrinks, its own
 // surface fills the gap below it.
 queueMicrotask(()=>{
  if(!d.open)return
  const box=d.getBoundingClientRect(),gap=from.top-box.top
  if(Math.abs(gap)<2)return
  const base=gap<0?{boxShadow:'0 '+-gap+'px 0 var(--s42-base,var(--surface))'}:{}
  play(d,[{transform:'translateY('+gap+'px)',...base},{transform:'none',...base}],260)
 })
}
// `still` leaves the entrance to the caller. `leave` may take over the closing: it returns a promise, or nothing for the usual way out.
function modal({title='',body='',footer='',className='',width=560,onClose,still,leave}={}){
 const prev=$('dialog.nc-modal[open]'),origin=prev?._origin||window.NCSheet42?.origin()||document.activeElement
 const from=prev?.getBoundingClientRect()
 const resume=prev?(window.NCSheet42?NCSheet42.replace(prev,className):prev.close()):null
 const d=document.createElement('dialog'),id='nc-title'+(++seq)
 d.className='nc-modal '+className
 d.setAttribute('aria-labelledby',id);d.setAttribute('dir','rtl');d._origin=origin
 d.style.setProperty('--dialog-w',(parseFloat(width)||560)+'px')
 d.innerHTML='<div class="nc-head"><h2 class="nc-title" id="'+id+'">'+esc(title)+'</h2><button class="nc-x" type="button" data-nc-close aria-label="إغلاق">'+icon('close')+'</button></div><div class="nc-body">'+body+'</div><div class="nc-foot">'+footer+'</div>'
 let ending=false
 const sheet=window.NCSheet42?.attach(d,finish)
 if(resume)sheet?.remember(resume)
 function exit(){if(sheet)sheet.request();else finish()}
 // A sheet the finger already carried off the screen closes where it is.
 function finish(gone=false){
  if(ending||!d.open)return
  ending=true
  if(gone){d.close();closed();return}
  const own=leave?.()
  if(own){own.then(()=>d.close());return}
  const slide=docked.matches&&!reduced()
  // One closing frame: it leaves from wherever the window is, even halfway through its arrival.
  const out=slide?{transform:'translateY(100%)'}:{transform:'translateY(22px) scale(.98)',opacity:0}
  const a=play(d,reduced()?[{opacity:1},{opacity:0}]:[out],slide?200:155)
  a?.effect.updateTiming({fill:'forwards'})
  if(a)a.finished.then(()=>d.close()).catch(()=>d.close());else d.close()
 }
 let backdrop=false
 d.addEventListener('pointerdown',e=>{backdrop=e.target===d})
 d.addEventListener('click',e=>{if(e.target.closest('[data-nc-close]')||(backdrop&&e.target===d))exit()})
 d.addEventListener('cancel',e=>{if(!e.defaultPrevented){e.preventDefault();exit()}})
 const viewport=window.visualViewport
 function fit(){
   d.style.setProperty('--vvh',(viewport?.height||innerHeight)+'px')
   const offset=(viewport?.offsetTop||0)
   d.style.top=offset+'px'
   d.style.bottom=Math.max(0,innerHeight-offset-(viewport?.height||innerHeight))+'px'
 }
 // Runs once: at once when another window takes over, so no frame shows the page between them.
 let over=false
 function closed(){
  if(over)return
  over=true
  viewport?.removeEventListener('resize',fit);viewport?.removeEventListener('scroll',fit)
  d.remove();onClose?.();sheet?.done();window.dispatchEvent(new CustomEvent('nc:modal',{detail:!!$('dialog[open]')}))
  if(!$('dialog[open]')&&origin?.isConnected)origin.focus?.({preventScroll:true})
 }
 d.addEventListener('close',closed,{once:true})
 document.body.appendChild(d)
 viewport?.addEventListener('resize',fit);viewport?.addEventListener('scroll',fit);fit()
 d.showModal()
 window.dispatchEvent(new CustomEvent('nc:modal',{detail:true}))
 if(from||!still)arrive(d,from)
 return d
}
const replacements=Object.fromEntries(Object.entries(s.screens).map(([name,id])=>[name,NCPage.asset(id)]))
const original=k=>'screens/'+encodeURIComponent(k)+'.webp'
const shot=k=>replacements[k]||original(k)
// Keep the original role-specific screenshot if an uploaded image stops loading.
document.addEventListener('error',e=>{
 const img=e.target
 if(img?.tagName!=='IMG')return
 const key=Object.keys(replacements).find(k=>img.src===replacements[k])
 if(key)img.src=original(key)
},true)
const ready=Promise.resolve()
// What sits below the first screen waits for the first touch, or for a quiet moment once the page has loaded.
const waiting=[],nudges=['pointerdown','touchstart','wheel','keydown','scroll']
function later(fn){if(root.hasAttribute('data-far'))waiting.push(fn);else fn()}
function near(){
 if(!root.hasAttribute('data-far'))return
 root.removeAttribute('data-far')
 for(const type of nudges)removeEventListener(type,near,true)
 for(const fn of waiting.splice(0))fn()
}
function settle(){
 if(root.hasAttribute('data-germ')||root.hasAttribute('data-parting')){setTimeout(settle,250);return}
 if(window.requestIdleCallback)requestIdleCallback(near,{timeout:1500});else setTimeout(near,300)
}
for(const type of nudges)addEventListener(type,near,{capture:true,passive:true})
if(document.readyState==='complete')settle();else addEventListener('load',settle,{once:true})
// A list that is drawn again from scratch after a row left or came back. The row that left fades where it stood, the
// others slide over from their old places, and only what is new fades in. `gone` and `added` count among `rows`.
function relist(find,rows,{gone=-1,added=-1},redraw){
 const named=skip=>{
  const seen={};let n=0
  return [...find().children].map(el=>{
   if(el.matches(rows)&&n++===skip)return ['',el,el.getBoundingClientRect()]
   const key=el.className||el.tagName
   seen[key]=(seen[key]||0)+1
   return [key+seen[key],el,el.getBoundingClientRect()]
  })
 }
 const before=named(gone),old=new Map(before.map(([key,,box])=>[key,box.top])),was=find().closest('dialog').getBoundingClientRect()
 redraw()
 const home=find().closest('dialog')
 for(const a of home.getAnimations())a.cancel()
 const now=named(added),[,row,at]=before.find(([key])=>!key)||[]
 const main=$('.nc-body',home),edge=home.getBoundingClientRect(),view=main.getBoundingClientRect()
 // The window changes height with its list, so its edge slides along and the rows count from there. On the phone its
 // buttons stay where they are.
 const gap=reduced()?0:was.top-edge.top
 if(Math.abs(gap)>1){
  play(home,[{height:was.height+'px'},{height:edge.height+'px'}],260)
  main.animate([{flexGrow:1},{flexGrow:1}],260)
 }
 for(const [key,el,box] of now){
  const by=old.get(key)-box.top-gap
  if(!key||Number.isNaN(by))play(el,[{opacity:0},{opacity:1}],200)
  else if(Math.abs(by)>1)play(el,[{transform:'translateY('+by.toFixed(1)+'px)'},{transform:'none'}],260)
 }
 if(!row)return
 row.inert=true;row.setAttribute('aria-hidden','true');row.classList.add('nc-gone')
 row.style.cssText='left:'+(at.x-edge.x-home.clientLeft)+'px;top:'+(at.y-edge.y-gap-home.clientTop)+'px;width:'+at.width+'px;height:'+at.height+'px;clip-path:inset('+Math.max(0,view.y+gap-at.y)+'px -20px '+Math.max(0,at.bottom-view.bottom)+'px)'
 home.append(row)
 const fade=play(row,[{opacity:1,transform:'none'},{opacity:0,transform:'translateX(-16px)'}],160)
 if(!fade){row.remove();return}
 fade.effect.updateTiming({fill:'forwards'})
 fade.finished.catch(()=>{}).then(()=>row.remove())
}
// Leaving the waiting screen. The opening replaces this with its own way in when it is about to play.
const part=wait=>{wait.style.pointerEvents='none';return play(wait,[{opacity:1},{opacity:0}],160,'ease-out')?.finished}
window.NC={later,part,relist,esc,logo,icon,modal,go,fx,toast,reduced,play,spring,fold,arrive,get,set,theme,shot,ready,config:s,track:store.track,toggleSound,sound:()=>enabled}
})()
