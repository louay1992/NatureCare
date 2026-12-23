/* NatureCare · From first order to team. Presentation only. The account remains the sole source of app eligibility. */
(()=>{
'use strict'
const {esc,icon:I,logo:L,get,set,go,fx,play,modal,track,shot,reduced}=NC
const $=(s,n=document)=>n.querySelector(s),all=(s,n=document)=>Array.from(n.querySelectorAll(s))
const root=document.documentElement,hero=$('#home'),show=$('#showroom'),hub=$('#journeys')
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const enabled=k=>!NC.config.hidden.includes(k)
const still=root.hasAttribute('data-still')
const btn=(kind,title,icon,props)=>'<button class="'+kind+'" '+props+'>'+I(icon)+title+'</button>'
const previewAction=fn=>{if(typeof fn==='function')fn();else NC.toast('تعذّر تحميل الأداة. حدّثي الصفحة وجرّبي مجدداً.','error')}
// Music follows the active chapter. Each melody is written on the same 20-second, 96 BPM cycle.
const soundLimits=()=>root.dataset.lite==='true'||root.hasAttribute('data-still')||document.hidden
const videoActive=()=>all('video').some(v=>!v.paused&&!v.ended)
const level=(key,defaultValue)=>{const n=Number(get(key,defaultValue));return Number.isFinite(n)?clamp(n,0,100):Number(defaultValue)}
let started=false,chapter=0,baseTime=0,musicRAF=0,duck=false,lastSample=0
const records=['garden','score','twilight'].map((name)=>({name,clip:null,fade:0,goal:0}))
let season=null,seasonTimeout=0
function refreshSeason(){
 clearTimeout(seasonTimeout)
 const next=NCConfig.effective().season
 if(JSON.stringify(season)!==JSON.stringify(next)){
  season=next
  $('.he-season')?.remove()
  delete root.dataset.season
  if(next){
   root.dataset.season=next.background
   const tag=document.createElement('span')
   tag.className='he-season';tag.textContent=next.name
   $('.he-eyebrow').append(tag)
  }
  soundtrack()
 }
 const record=NCConfig.get?.().season
 if(record?.enabled&&!document.hidden){
  const at=[record.start,record.end].map(v=>v?Date.parse(v+':00+03:00'):NaN).filter(x=>x>Date.now()).sort((a,b)=>a-b)[0]
  if(at)seasonTimeout=setTimeout(refreshSeason,Math.min(86400000,at-Date.now()+300))
 }
}
refreshSeason()
document.addEventListener('visibilitychange',refreshSeason)
function soundtrack(force=false){
 if(!started||still)return
 const current=season?season.music:records[chapter].name
 const volume=(NC.sound()&&!soundLimits()&&get('music','on')==='on'&&!videoActive())?level('mix',48)/100*.42*(duck?.28:1):0
 const immediate=force||!NC.sound()||soundLimits()||get('music','on')!=='on'||level('mix',48)===0
 // Crossfade at most two tracks. Shut down interrupted chapters.
 const outgoing=records.filter(r=>r.clip&&r.name!==current&&r.fade>0).sort((a,b)=>b.fade-a.fade)
 for(const tail of outgoing.slice(1)){tail.fade=tail.goal=0;tail.clip.volume=0;tail.clip.pause()}
 records.forEach(r=>{
   r.goal=current===r.name?volume:0
   if(!r.clip&&r.goal){
    const clip=r.clip=new Audio('music/'+r.name+'.mp3')
    clip.preload='auto';clip.loop=true;clip.volume=0
    clip.addEventListener('loadedmetadata',()=>{if(r.goal)clip.currentTime=((performance.now()-baseTime)/1000)%20})
   }
   if(!r.clip)return
   if(r.goal>0&&r.clip.paused){
    if(r.clip.readyState>0)try{r.clip.currentTime=((performance.now()-baseTime)/1000)%20}catch{}
    r.clip.play().catch(()=>{})
   }
   if(immediate||(!r.goal&&!r.fade)){r.fade=r.goal;r.clip.volume=r.fade;if(!r.goal)r.clip.pause()}
 })
 if(immediate&&musicRAF){cancelAnimationFrame(musicRAF);musicRAF=0}
 if(!immediate&&!musicRAF&&records.some(r=>r.goal!==r.fade)){
  lastSample=performance.now()
  musicRAF=requestAnimationFrame(mix)
 }
}
function mix(t){
 let more=false,delta=clamp((t-lastSample)/950,0,.12)
 lastSample=t
 for(const r of records){
  if(!r.clip||r.fade===r.goal)continue
  const diff=r.goal-r.fade
  r.fade=Math.abs(diff)<.001?r.goal:r.fade+diff*Math.min(1,delta*(duck&&diff<0?10.4:4.4))
  r.clip.volume=r.fade
  // A requestAnimationFrame timestamp may precede the tap in the same frame.
  // At the start of a fade-in, a first zero-length frame must not cancel playback.
  if(!r.fade&&!r.goal)r.clip.pause()
  more=more||r.fade!==r.goal
 }
 musicRAF=more?requestAnimationFrame(mix):0
}
// The page never starts a melody by itself. It begins with the sound button and stops with it.
window.addEventListener('nc:sound',e=>{
 if(e.detail&&!started){started=true;baseTime=performance.now()}
 soundtrack(!e.detail)
})
fx.canPlay=()=>!videoActive()
window.addEventListener('nc:modal',e=>{duck=e.detail;soundtrack()})
function suspend(){
 fx.stop()
 if(musicRAF){cancelAnimationFrame(musicRAF);musicRAF=0}
 records.forEach(r=>{r.fade=r.goal=0;if(r.clip){r.clip.volume=0;r.clip.pause()}})
}
for(const evt of ['play','pause','ended'])document.addEventListener(evt,e=>{
 if(e.target.tagName!=='VIDEO')return
 if(videoActive())suspend()
 else soundtrack()
},true)
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else soundtrack()})
window.addEventListener('pageshow',()=>soundtrack())
window.addEventListener('pagehide',suspend)
new MutationObserver(()=>{if(soundLimits())suspend()}).observe(root,{attributes:true,attributeFilter:['data-lite','data-still']})
const prefs=$('.ne-sound')
prefs.innerHTML=I('sound')+'الصوت والحركة'
const setting=(name,lbl,on)=>'<label class="mix-row">'+lbl+' <input type="checkbox" role="switch" data-setting="'+name+'" '+(on?'checked':'')+'></label>'
const slider=(name,lbl,value)=>'<label class="mix-slider"><span>'+lbl+' <output dir="ltr">'+level(name,value)+'%</output></span><input type="range" min="0" max="100" value="'+level(name,value)+'" data-mix="'+name+'"></label>'
prefs.onclick=()=>{
 const d=modal({title:'الصوت والحركة',className:'v4-audio',body:'<div class="mix-note">'+L(54,'success')+'<div><h3>على إيقاعك</h3><p>الصفحة بتفتح صامتة. شغّلي الصوت وقت ما بدّك، واللحن بيتغيّر مع الجولة وبيهدأ وقت الشرح.</p></div></div>'+
  setting('fx','الصوت العام',NC.sound())+setting('music','موسيقى الخلفية',get('music','on')==='on')+slider('mix','مستوى الموسيقى','48')+slider('effects','أصوات النجاح والتنبيه','85')+setting('haptic','اهتزاز خفيف عند النجاح',get('haptic','on')==='on')+setting('calm','تقليل الحركة',get('calm','off')==='on')+'<p class="mix-disclaimer">الاهتزاز للأجهزة المدعومة. توفير البيانات بيوقف الموسيقى، وتقليل الحركة بالجهاز إله الأولوية.</p><p class="mix-status" role="status"></p>',
 footer:btn('nc-secondary','جرّبي النغمة','play','data-chime')+btn('nc-primary','تمّ','check','data-nc-close')})
 const refresh=()=>{
  all('[data-mix],[data-setting=music],[data-chime]',d).forEach(x=>x.disabled=!NC.sound())
  $('[data-mix=mix]',d).disabled=!NC.sound()||get('music','on')==='off'||soundLimits()
  $('.mix-status',d).textContent=get('music','?')==='?'?'الإعدادات لهالجلسة فقط.':'المستويات محفوظة على الجهاز.'
 }
 d.addEventListener('change',e=>{
  const name=e.target.dataset.setting
  if(!name)return
  if(name==='fx')$('.nv-sound').click()
  else set(name,e.target.checked?'on':'off')
  if(name==='calm')setPace()
  $('input[data-setting=fx]',d).checked=NC.sound()
  refresh();soundtrack()
 })
 d.addEventListener('input',e=>{
  const key=e.target.dataset.mix
  if(!key)return
  set(key,e.target.value);$('output',e.target.closest('label')).textContent=e.target.value+'%'
  if(key==='effects'&&+e.target.value===0)fx.stop()
  refresh();soundtrack()
 })
 $('[data-chime]',d).onclick=()=>fx(soundLimits()?'done':'bloom')
 set('music',get('music','on'))
 refresh()
}
// Reduce non-essential visual work if actual scroll frames stay slow. Never change page geometry mid-gesture.
let slow=false,weak=Number(navigator.deviceMemory||8)<=2||Number(navigator.hardwareConcurrency||8)<=2
function setPace(){
 root.dataset.pace=NC.config.motion==='reduced'||get('calm','off')==='on'?'calm':weak||slow?'light':'full'
 if(reduced())$('#skip-intro')?.click()
 schedule()
}
let delayed=0,observations=0,previous=0
function measure(t){
 const gap=t-previous;previous=t
 if(gap>180||gap<4||weak||slow||document.hidden||reduced())return
 observations++;if(gap>38)delayed++
 if(observations>=30){
  if(delayed>=17){slow=true;setPace()}
  observations=delayed=0
 }
}
new MutationObserver(()=>{schedule();soundtrack(true)}).observe(root,{attributes:true,attributeFilter:['data-lite']})
const tasks=[
 ['sale','watch','أوّل بيعة بـ 60 ثانية','خمس زبونات، خمس مواقف. جاوبيهن وشوفي تقييمك بالتسعير والإقناع.','بلّشي التحدّي'],
 ['team','team','يوم مع المشرفة','ساعدي مسوّقة، حدّدي هدف وتابعي كيف قراراتك بتأثّر على الفريق.','جرّبي الإشراف'],
 ['pair','pair','تحدّي سوا','ابدئي بعرض لزبونة وخلّي رفيقتك تكمّل معك. فيكن تجرّبوا ع نفس الجهاز.','ابدؤوا سوا']
]
hub.innerHTML='<div class="nc-wrap"><header class="jh-head"><div><span class="p-tag">'+I('spark')+'تحدّيات ناتشر كير</span><h2 id="jh-title">شو بتعملي <em>لو كنتِ محلّها؟</em></h2></div><p>جرّبي مواقف من يوم الشغل.<br>كلها تدريب، وما بينفتح أي طلب حقيقي.</p></header><div class="jh-list">'+tasks.map(([id,art,title,desc,label],i)=>'<button class="jh-card" data-chapter="'+id+'"><span class="jh-photo"><img loading="lazy" src="assets/task-'+art+'.webp" width="480" height="440" alt=""><span class="jh-cue">'+I(['clock','chart','message'][i])+'</span></span><span class="jh-text"><strong>'+title+'</strong><span>'+desc+'</span><b>'+label+' '+I('arrow')+'</b></span></button>').join('')+'</div></div>'
document.addEventListener('click',e=>{
 const task=e.target.closest('[data-chapter]')
 if(task)previewAction(()=>NC.challenge(task.dataset.chapter))
})
// Distinct phone stories. The surface is carried from the opening into this stage on scroll.
const stories=[
 ['catalog','المعرض','قصّة طلب واحد','جرّبي المتجر','shop','bag'],
 ['price','التسعير','حدّدي ربحك للقطعة','جرّبي التسعير','shop','chart'],
 ['spf','التصميم','من صورة لإعلان','صمّمي إعلان','createAd','image'],
 ['orders','التوصيل','من الباب للباب','راجعي الطلب','startOrder','truck'],
 ['wallet','الأرباح','شو بقي إلك؟','احسبي هدفك','dream','wallet'],
 ['team','الفريق','طلب بيكبّر الفريق','يوم مع المشرفة','team','team']
]
const handset=()=>'<div class="tour-case"><div class="tour-glass"><img class="tour-app" alt="" src="'+shot('browse')+'"><div class="tour-effects"></div></div></div>'
show.innerHTML='<div class="tour-stick"><div class="tour-land" aria-hidden="true"><div></div><div></div></div><div class="tour-grid nc-wrap">'+
 '<div class="tour-column"><div class="tour-brow"><bdi></bdi> جولة داخل التطبيقين</div><div class="tour-copy" aria-live="polite"></div><div class="tour-buttons">'+btn('tour-try','جرّبي','bag','')+btn('tour-how','فرجيني كيف','play','')+'</div></div>'+
 '<div class="tour-deck"><button class="tour-device" aria-label="تكبير شاشة التطبيق">'+handset()+'</button><div class="tour-float" aria-hidden="true"></div></div>'+
 '<div class="tour-trail" role="group" aria-label="مراحل الجولة">'+stories.map((s,i)=>'<button aria-label="'+s[1]+'" data-stop="'+i+'"><span>'+I(s[5])+'</span><b>'+s[1]+'</b></button>').join('')+'</div>'+
 '<div class="tour-skip"><button>تخطّي الجولة '+I('down')+'</button><small>أسعار للتجربة</small></div></div></div>'
const sticky=$('.tour-stick'),land=all('.tour-land>div',show),fading=all('.he-rear,.he-chip',hero),device=$('.tour-device'),marks=all('[data-stop]',show),hand=$('.he-main')
const bridge=document.createElement('div')
bridge.className='tour-transfer';bridge.setAttribute('aria-hidden','true');bridge.hidden=true;bridge.innerHTML=handset()
document.body.append(bridge)
const selectNav=()=>marks.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)))
const story=NCStory42({show,device,stories})
let active=-1,jump=null,slide=null
function select(i,animate=true){
 if(i===active)return
 active=i
 const [slug,tag,title,action,key,icon]=stories[i]
 const img=$('.tour-app',show)
 $('.tour-brow bdi').textContent='0'+(i+1)+' / 06'
 story.present(i,title,animate)
 const ok=key==='team'||enabled(key==='dream'?'tools':'order')
 const reprice=key==='dream'&&!story.profit()
 $('.tour-try').innerHTML=I(ok?icon:'phone')+(ok?(reprice?'عدّلي الربح':action):'افتحي الشاشة')
 $('.tour-try').onclick=()=>{
   if(!ok)return viewPage()
   if(key==='team')return NC.challenge('team')
   if(reprice)return navigate(1)
   if(key==='dream'&&NC.dream)return NC.dream(story.profit())
   previewAction(i<4&&NC.fromTour?story.open:NC[key])
 }
 $('.tour-how').onclick=()=>NC.showHow(slug)
 device.setAttribute('aria-label','تكبير '+tag)
 function viewPage(){
  const g=i===5?1:0
  NC.tour(g,NCTours.tours[g].findIndex(x=>x[0]===slug))
 }
 device.onclick=viewPage
 img.src=shot(slug);img.alt='شاشة '+tag
 selectNav();sticky.dataset.scene=i
 if(root.hasAttribute('data-manual'))land[1].style.opacity=i/5
}
// Finish one direct gesture, at the speed the finger left it. A fresh touch catches it, a native scroll always wins.
let halt=null,held=null,place=0,rate=0
function drop(){halt?.();halt=null;held=null;rate=0}
function carryTo(at){place=at;story.paint(at,false,held)}
function finishSlide(to,then,instant=false){
 halt?.();halt=null
 if(!held){held=story.lift();place=held.from}
 const quiet=reduced()
 if(instant||root.hasAttribute('data-still')||Math.abs(to-place)>1.2||!slide&&(quiet||root.dataset.pace==='light')){
   drop();story.paint(to,true);then?.()
   return
 }
 halt=NC.spring({at:place,speed:quiet?0:rate,to,response:quiet?.2:.36,near:.002,
  draw:(at,v)=>{rate=v;carryTo(at)},done(){drop();then?.()}})
}
function navigate(i,restore=false){
 if(!Number.isFinite(i))return
 i=clamp(Math.round(i),0,5)
 select(i,!restore)
 finishSlide(i,null,restore)
 const span=show.offsetHeight-sticky.offsetHeight
 if(span>5){
   const y=show.getBoundingClientRect().top+scrollY+span*((i+.5)/6)
   jump={y,last:performance.now()}
   window.scrollTo({top:y,behavior:restore||reduced()?'instant':'smooth'})
 }
}
NC.resumeTour=i=>navigate(i,true)
marks.forEach((b,i)=>b.onclick=()=>navigate(i))
$('.tour-trail').onkeydown=e=>{
 if(!['ArrowLeft','ArrowDown','ArrowRight','ArrowUp','Home','End'].includes(e.key))return
 e.preventDefault()
 const i=e.key==='Home'?0:e.key==='End'?5:clamp(active+(['ArrowLeft','ArrowDown'].includes(e.key)?1:-1),0,5)
 navigate(i);marks[i].focus({preventScroll:true})
}
for(const event of ['wheel','touchstart','pointerdown'])window.addEventListener(event,()=>{jump=null;if(halt&&event==='wheel'){drop();story.paint(active)}},{passive:true})
let suppressClick=false
device.addEventListener('click',e=>{
 if(suppressClick&&e.detail){e.preventDefault();e.stopImmediatePropagation();suppressClick=false}
},true)
device.onpointerdown=e=>{
 if(slide||!e.isPrimary||e.button!==0)return
 suppressClick=false
 // Still sliding from the last gesture: this touch catches it where it is.
 const caught=!!halt
 halt?.();halt=null;rate=0
 if(!caught)held=null
 slide={x:e.clientX,y:e.clientY,id:e.pointerId,axis:caught?'x':'',caught,start:active,width:$('.tour-glass',device).offsetWidth,trail:[]}
 if(caught){slide.from=place;suppressClick=true}
 try{device.setPointerCapture(e.pointerId)}catch{}
}
// Past the first and the last scene, and past one scene a gesture, the screen follows less and less.
const band=over=>over*.16/(.16+over)
function move(e){
 if(slide?.id!==e.pointerId)return
 const dx=e.clientX-slide.x,dy=e.clientY-slide.y
 if(!slide.axis&&Math.hypot(dx,dy)>6){
   slide.axis=Math.abs(dx)>Math.abs(dy)*1.2?'x':'y'
   suppressClick=true
   if(slide.axis==='x'){held=story.lift();slide.from=held.from;slide.x=e.clientX}
 }
 if(slide.axis!=='x')return
 slide.trail.push([e.timeStamp,e.clientX])
 while(slide.trail.length>1&&e.timeStamp-slide.trail[0][0]>100)slide.trail.shift()
 const at=slide.from+(e.clientX-slide.x)/slide.width,low=Math.max(0,slide.start-1),high=Math.min(5,slide.start+1)
 carryTo(at<low?low-band(low-at):at>high?high+band(at-high):at)
}
device.onpointermove=move
function letGo(e,cancelled){
 if(slide?.id!==e.pointerId)return
 const s=slide
 if(s.axis==='x'){
   const first=s.trail[0],last=s.trail.at(-1)
   // Speed at release in scenes a second. A finger that paused has none.
   rate=!cancelled&&last&&e.timeStamp-last[0]<70?Math.max(-11,Math.min(11,(last[1]-first[1])/Math.max(8,last[0]-first[0])*1000/s.width)):0
   // Where that speed would carry the screen decides, so a short flick is enough and a turn back cancels.
   const gone=place-s.start,ends=gone+rate*.499
   const side=last&&!cancelled&&Math.abs(ends)>.4&&Math.sign(ends)===Math.sign(gone)?Math.sign(ends):0
   const next=clamp(s.start+side,0,5)
   if(next!==s.start||s.caught)navigate(next)
   else finishSlide(held.from,schedule)
 }else schedule()
 slide=null
}
device.onpointerup=e=>{move(e);letGo(e,false)}
device.onpointercancel=device.onlostpointercapture=e=>letGo(e,true)
$('.tour-skip button').onclick=()=>go('journeys')
select(0,false);story.paint(0,true)
// Use geometry from the two actual elements. The browser retains native scroll, including overscroll and reverse.
const dock=$('#anchor-cta'),cta=$('#home-cta'),end=$('.nc-end'),menu=$('#nv-links')
let frame=0,resting=0,dockAllowed=false
dock.hidden=false;showDock(false)
function showDock(on){dock.classList.toggle('is-away',!on);dock.inert=!on}
// Anything to read or press in the button's place, up to a small margin around it.
function dockCovers(){
 const box=dock.getBoundingClientRect(),gap=6,range=document.createRange(),parts=new Set()
 const meets=r=>r.width>0&&r.right>box.left-gap&&r.left<box.right+gap&&r.bottom>box.top-gap&&r.top<box.bottom+gap
 for(let i=0;i<=6;i++)for(let j=0;j<=3;j++)for(const el of document.elementsFromPoint(box.left+box.width*i/6,box.top+box.height*j/3)){
  if(dock.contains(el)||el.closest('.cr-fab'))continue
  if(el.closest('button,a,summary,input,label,textarea,select,[role="button"]'))return true
  const part=el.closest('#page>*,.nc-end')
  if(part)parts.add(part)
 }
 for(const part of parts){
  const words=document.createTreeWalker(part,NodeFilter.SHOW_TEXT)
  while(words.nextNode()){
   const node=words.currentNode
   if(!node.data.trim())continue
   range.selectNodeContents(node)
   if([...range.getClientRects()].some(meets)&&(node.parentElement.checkVisibility?.({checkOpacity:true,checkVisibilityCSS:true})??true))return true
  }
 }
 return false
}
// The button makes up its mind only when the page is still: it steps aside for text and returns at the next clear stop.
function settleDock(){
 clearTimeout(resting)
 resting=setTimeout(()=>showDock(dockAllowed&&!dockCovers()),140)
}
function schedule(){if(!frame)frame=requestAnimationFrame(update)}
function update(t){
 frame=0
 measure(t)
 const h=innerHeight,top=show.getBoundingClientRect().top,span=show.offsetHeight-sticky.offsetHeight
 const p=clamp(-top/Math.max(1,span)),inView=top<h&&top+span+sticky.offsetHeight>0
 const calm=reduced(),narrow=innerWidth<=740
 const start=Math.min(h*(narrow?.95:.83),hero.offsetHeight*.90)
 const carry=!calm&&top<start&&top>1&&span>5&&root.dataset.pace!=='light'
 const chapterNow=top>h*.42?0:$('#growth').getBoundingClientRect().top<h*.54&&!$('#growth').hidden||$('#voices').getBoundingClientRect().top<h*.54&&!$('#voices').hidden||end.getBoundingClientRect().top<h*.8?2:1
 if(chapter!==chapterNow){chapter=chapterNow;soundtrack()}
 if(jump&&(Math.abs(scrollY-jump.y)<2||t-jump.last>1450))jump=null
 if(inView&&span>5&&!jump&&!halt&&slide?.axis!=='x'){
  const i=clamp(Math.floor(p*6),0,5)
  select(i,top<h*.25&&top+span>-h*.12&&!calm)
  story.paint(clamp(p*6-.5,0,5))
 }
 if(inView){
  const sweep=root.dataset.pace==='light'?'':'translate3d('+(8*p-4).toFixed(3)+'%,0,0)'
  for(const layer of land)layer.style.transform=sweep
  land[1].style.opacity=span>5?p:active/5
 }
 if(carry){
  if(hero.classList.contains('he-opening'))$('#skip-intro').click()
  const a=hand.getBoundingClientRect(),b=device.getBoundingClientRect(),r=smooth(1-top/start),interp=(x,y)=>x+(y-x)*r
  const x=interp(a.left+a.width/2,b.left+b.width/2),ideal=interp(a.top+a.height/2,b.top+b.height/2-top)
  const y=Math.max(ideal,Math.min(a.top+scrollY,b.top-top,85)+interp(hand.offsetHeight,device.offsetHeight)*.5)
  bridge.style.width=device.offsetWidth+'px'
  bridge.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) rotate('+interp(-6,0)+'deg) scale('+interp(hand.offsetWidth/device.offsetWidth,1)+')'
  $('.tour-alt',bridge).style.opacity=smooth((r-.68)/.32)
  for(const el of fading)el.style.opacity=1-smooth(r*1.42)
 }
 if(bridge.hidden===carry){
  bridge.hidden=!carry;root.toggleAttribute('data-carry',carry)
  if(!carry)for(const el of fading)el.style.opacity=''
 }
 const focus=document.activeElement
 const kb=focus.matches('input,textarea,select,[contenteditable]')||focus.closest('dialog')
 dockAllowed=cta.getBoundingClientRect().bottom<72&&end.getBoundingClientRect().top>h-96&&!menu.classList.contains('open')&&!kb&&!$('dialog[open]')&&!$('.nc-reload')&&!still
 if(narrow){
  const area=$('#bloom').getBoundingClientRect()
  const coversDial=area.top<h-16&&area.bottom>h-68
  root.toggleAttribute('data-dial-clear',coversDial)
  if(coversDial)dockAllowed=false
 }else root.removeAttribute('data-dial-clear')
 if(!dockAllowed)showDock(false)
 settleDock()
}
const alt=$('.tour-app',bridge).cloneNode();alt.src=shot('catalog');alt.classList.add('tour-alt')
$('.tour-glass',bridge).append(alt)
$('.tour-app',bridge).src=$('img',hand).src
all('.jh-card,.jh-head').forEach(n=>n.setAttribute('data-reveal',''))
const adjustStages=()=>root.toggleAttribute('data-manual',reduced()||innerHeight<595||(innerWidth<1025&&innerWidth>740&&innerHeight<685))
const onResize=()=>{adjustStages();schedule()}
for(const type of ['scroll','focusin','focusout','click','load','pageshow','nc:modal'])window.addEventListener(type,schedule,{passive:true})
for(const type of ['resize','orientationchange'])window.addEventListener(type,onResize,{passive:true})
matchMedia('(prefers-reduced-motion:reduce)').addEventListener?.('change',onResize)
new MutationObserver(schedule).observe(menu,{attributes:true,attributeFilter:['class']})
new MutationObserver(onResize).observe(root,{attributes:true,attributeFilter:['data-lite','data-pace']})
new ResizeObserver(schedule).observe(hero)
setPace();onResize()
NC.ready.then(()=>{
 $('.tour-app',bridge).src=shot(NCTours.tours[0][0][0]);alt.src=shot('catalog')
 $('.tour-app',show).src=shot(stories[active][0]);schedule()
})
})()
