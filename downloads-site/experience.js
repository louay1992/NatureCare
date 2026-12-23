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
let unlocked=false,chapter=0,baseTime=0,musicRAF=0,duck=false,lastSample=0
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
 if(!unlocked||still)return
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
// Keep the visual VU meter and the first explicit sound tap consistent with autoplay rules.
const headerSound=$('.nv-sound')
let pendingSound=false
function syncSoundLabel(){
 const playing=unlocked&&NC.sound()&&!pendingSound
 headerSound.setAttribute('aria-pressed',String(playing))
 headerSound.title=playing?'كتم الصوت':'تشغيل الصوت'
 headerSound.setAttribute('aria-label',headerSound.title)
}
syncSoundLabel()
headerSound.addEventListener('click',e=>{
 if(!pendingSound||!e.isTrusted)return
 pendingSound=false
 if(!NC.sound())return
 e.stopImmediatePropagation()
 syncSoundLabel();soundtrack(true);fx('ok')
 NC.toast('الصوت شغّال')
},true)
window.addEventListener('nc:sound',syncSoundLabel)
function unlock(e){
 if(unlocked||!e.isTrusted||e.type==='keydown'&&!['Enter',' ','ArrowDown','PageDown'].includes(e.key))return
 unlocked=true;baseTime=performance.now()
 pendingSound=!!e.target.closest?.('.nv-sound')
 if(!pendingSound){syncSoundLabel();soundtrack()}

}
for(const e of ['keydown','pointerup','click'])window.addEventListener(e,unlock,true)
// Drop stale cues instead of playing a backlog after a slow frame.
fx.canPlay=()=>unlocked&&!pendingSound&&!videoActive()
const openingCues=[[90,'dew'],[430,'rustle'],[980,'unfurl'],[1670,'glide']]
let cueTimers=[]
function stopOpening(){
 for(const job of cueTimers)clearTimeout(job)
 cueTimers=[];fx.stop('opening')
}
function startOpening(){
 stopOpening()
 if(soundLimits()||reduced()||!NC.sound())return
 const start=performance.now()
 cueTimers=openingCues.map(([delay,name])=>setTimeout(()=>{
   if(soundLimits()||reduced()||duck||!unlocked||!NC.sound())return
   if(performance.now()-start-delay>165)return
   fx(name,'opening')
 },delay))
}
document.addEventListener('nc:opening',startOpening)
document.addEventListener('nc:opening-end',stopOpening)
window.addEventListener('nc:sound',()=>{if(!NC.sound())stopOpening();soundtrack(true)})
window.addEventListener('nc:modal',e=>{duck=e.detail;if(duck)stopOpening();soundtrack()})
function suspend(){
 stopOpening();fx.stop()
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
new MutationObserver(()=>{
 if(reduced())stopOpening()
 if(soundLimits())suspend()
}).observe(root,{attributes:true,attributeFilter:['data-lite','data-pace','data-still']})
matchMedia('(prefers-reduced-motion:reduce)').addEventListener?.('change',()=>{if(reduced())stopOpening()})
const prefs=$('.ne-sound')
prefs.innerHTML=I('sound')+'الصوت والحركة'
const setting=(name,lbl,defaultValue)=>'<label class="mix-row">'+lbl+' <input type="checkbox" role="switch" data-setting="'+name+'" '+(get(name,defaultValue)==='on'?'checked':'')+'></label>'
const slider=(name,lbl,value)=>'<label class="mix-slider"><span>'+lbl+' <output dir="ltr">'+level(name,value)+'%</output></span><input type="range" min="0" max="100" value="'+level(name,value)+'" data-mix="'+name+'"></label>'
prefs.onclick=()=>{
 const d=modal({title:'الصوت والحركة',className:'v4-audio',body:'<div class="mix-note">'+L(54,'success')+'<div><h3>على إيقاعك</h3><p>اللحن بيتغيّر مع الجولة وبيهدأ وقت الشرح.</p></div></div>'+
  setting('fx','الصوت العام','on')+setting('music','موسيقى الخلفية','on')+slider('mix','مستوى الموسيقى','48')+slider('effects','مؤثرات التفاعل','85')+setting('haptic','اهتزاز خفيف عند النجاح','on')+setting('calm','تقليل الحركة','off')+'<p class="mix-disclaimer">الاهتزاز للأجهزة المدعومة. توفير البيانات بيوقف الموسيقى وأصوات المشاهد، وتقليل الحركة بالجهاز إله الأولوية.</p><p class="mix-status" role="status"></p>',
 footer:btn('nc-secondary','جرّبي النغمة','play','data-chime')+btn('nc-primary','تمّ','check','data-nc-close')})
 const refresh=()=>{
  all('[data-mix],[data-setting=music],[data-chime]',d).forEach(x=>x.disabled=!NC.sound())
  $('[data-mix=mix]',d).disabled=!NC.sound()||get('music','on')==='off'||soundLimits()
  $('.mix-status',d).textContent=NC.get('fx','?')==='?'?'الإعدادات لهالجلسة فقط.':'حُفظت تفضيلاتك على الجهاز.'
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
 if(get('fx','?')==='?')set('fx',NC.sound()?'on':'off')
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
const sticky=$('.tour-stick'),device=$('.tour-device'),marks=all('[data-stop]',show),hand=$('.he-main')
const bridge=document.createElement('div')
bridge.className='tour-transfer';bridge.setAttribute('aria-hidden','true');bridge.hidden=true;bridge.innerHTML=handset()
document.body.append(bridge)
const selectNav=()=>marks.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)))
const story=NCStory42({show,device,stories,unlocked:()=>unlocked})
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
 if(root.hasAttribute('data-manual'))sticky.style.setProperty('--sun',(i/5).toString())
}
// Finish one direct gesture. A fresh pointer or a native scroll always wins.
let settleFrame=0
function finishSlide(from,to,instant=false){
 cancelAnimationFrame(settleFrame);settleFrame=0
 if(instant||reduced()||root.hasAttribute('data-still')||root.dataset.lite==='true'||root.dataset.pace==='light'||Math.abs(to-from)>1||from===to){
   story.paint(to,true)
   return
 }
 const start=performance.now()
 const sample=t=>{
   const part=clamp((t-start)/210)
   story.paint(from+(to-from)*part)
   settleFrame=part<1?requestAnimationFrame(sample):0
 }
 sample(start)
}
function navigate(i,restore=false){
 const origin=slide?.preview??active
 if(!Number.isFinite(i))return
 i=clamp(Math.round(i),0,5)
 select(i,!restore)
 finishSlide(origin,i,restore)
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
for(const event of ['wheel','touchstart','pointerdown'])window.addEventListener(event,()=>{jump=null;if(settleFrame){cancelAnimationFrame(settleFrame);settleFrame=0;story.paint(active)}},{passive:true})
let suppressClick=false
device.addEventListener('click',e=>{
 if(suppressClick&&e.detail){e.preventDefault();e.stopImmediatePropagation();suppressClick=false}
},true)
device.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0){slide=null;schedule();return}
 suppressClick=false
 slide={x:e.clientX,y:e.clientY,id:e.pointerId,axis:'',start:active,width:device.offsetWidth}
 if(device.hasPointerCapture?.(e.pointerId)===false){
   try{device.setPointerCapture(e.pointerId)}catch{}
 }
}
function move(e){
 if(!slide||slide.id!==e.pointerId)return
 const dx=e.clientX-slide.x,dy=e.clientY-slide.y
 if(!slide.axis&&Math.hypot(dx,dy)>9){
   slide.axis=Math.abs(dx)>Math.abs(dy)*1.42?'x':'y'
   suppressClick=true
 }
 if(slide.axis==='x'){
   const shift=Math.sign(dx)*clamp(Math.abs(dx)/slide.width+.2,0,.5)
   slide.preview=clamp(slide.start+shift,0,5)
   story.paint(slide.preview)
 }
}
device.onpointermove=move
device.onpointercancel=device.onlostpointercapture=e=>{
 if(slide?.id!==e.pointerId)return
 story.paint(active);slide=null;schedule()
}
device.onpointerup=e=>{
 if(slide?.id!==e.pointerId)return
 move(e)
 const dx=e.clientX-slide.x,dy=e.clientY-slide.y
 const commit=slide.axis==='x'&&Math.abs(dx)>34&&Math.abs(dx)>Math.abs(dy)*1.25
 const next=clamp(slide.start+Math.sign(dx),0,5)
 if(commit&&next!==active)navigate(next)
 else{finishSlide(slide.preview??active,active);schedule()}
 slide=null
}
$('.tour-skip button').onclick=()=>go('journeys')
select(0,false);story.paint(0,true)
// Use geometry from the two actual elements. The browser retains native scroll, including overscroll and reverse.
const dock=$('#anchor-cta'),cta=$('#home-cta'),end=$('.nc-end'),menu=$('#nv-links')
let frame=0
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
 if(inView&&span>5&&!jump&&!settleFrame&&slide?.axis!=='x'){
  const i=clamp(Math.floor(p*6),0,5)
  select(i,top<h*.25&&top+span>-h*.12&&!calm)
  story.paint(clamp(p*6-.5,0,5))
 }
 if(inView){sticky.style.setProperty('--sun',String(span>5?p:active/5));sticky.style.setProperty('--sweep',(8*p-4)+'%')}
 if(carry){
  if(hero.classList.contains('he-opening'))$('#skip-intro').click()
  const a=hand.getBoundingClientRect(),b=device.getBoundingClientRect(),r=smooth(1-top/start),interp=(x,y)=>x+(y-x)*r
  const x=interp(a.left+a.width/2,b.left+b.width/2),ideal=interp(a.top+a.height/2,b.top+b.height/2-top)
  const y=Math.max(ideal,Math.min(a.top+scrollY,b.top-top,85)+interp(hand.offsetHeight,device.offsetHeight)*.5)
  bridge.style.width=device.offsetWidth+'px'
  bridge.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) rotate('+interp(-6,0)+'deg) scale('+interp(hand.offsetWidth/device.offsetWidth,1)+')'
  $('.tour-alt',bridge).style.opacity=smooth((r-.68)/.32)
  hero.style.setProperty('--recede',String(1-smooth(r*1.42)))
 }
 if(bridge.hidden===carry){bridge.hidden=!carry;root.toggleAttribute('data-carry',carry)}
 const focus=document.activeElement
 const kb=focus.matches('input,textarea,select,[contenteditable]')||focus.closest('dialog')
 let showDock=cta.getBoundingClientRect().bottom<72&&end.getBoundingClientRect().top>h-96&&!menu.classList.contains('open')&&!kb&&!$('dialog[open]')&&!$('.nc-reload')&&!still
 if(narrow){
  const area=$('#bloom').getBoundingClientRect()
  const coversDial=area.top<h-16&&area.bottom>h-68
  root.toggleAttribute('data-dial-clear',coversDial)
  if(coversDial)showDock=false
 }else root.removeAttribute('data-dial-clear')
 if(showDock){
   const right=innerWidth-Math.max(14,innerWidth*.032),top=h-(narrow?62:78)
   const left=right-Math.min(innerWidth*.56,narrow?155:210)
   const beneath=document.elementsFromPoint.bind(document)
   for(const x of [left+16,(left+right)/2,right-16]){
    if([top+5,top+38].some(y=>beneath(x,y).some(n=>n!==dock&&!dock.contains(n)&&n.closest('h2,h3,summary,button,a,input,label,textarea,select,[role="button"]')))){showDock=false;break}
   }
 }
 if(showDock===dock.hidden)dock.hidden=!showDock
}
const alt=$('.tour-app',bridge).cloneNode();alt.src=shot('catalog');alt.classList.add('tour-alt')
$('.tour-glass',bridge).append(alt)
$('.tour-app',bridge).src=$('img',hand).src
all('.jh-card,.jh-head').forEach(n=>n.setAttribute('data-reveal',''))
const adjustStages=()=>root.toggleAttribute('data-manual',reduced()||innerHeight<595||(innerWidth<1025&&innerWidth>740&&innerHeight<685))
const onResize=()=>{adjustStages();schedule()}
for(const type of ['scroll','focusin','focusout','load','pageshow','nc:modal'])window.addEventListener(type,schedule,{passive:true})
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
