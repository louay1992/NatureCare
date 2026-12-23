/* NatureCare 4.2 — local reading position and contextual help. No personal or form data. */
;(()=>{
'use strict'
const root=document.documentElement
const $=(s,n=document)=>n.querySelector(s)
const nav=$('#nc-nav'),links=$('#nv-links'),home=$('#home'),brand=$('.brand',nav)
const entry=$('.he-eyebrow',home)
if(!entry||!links||!brand)return
const still=()=>root.hasAttribute('data-still')
const limit=(n,a,b)=>Math.max(a,Math.min(b,n))
const titles={showroom:'الجولة',journeys:'التحدّيات',order:'أوّل طلب',bloom:'المزايا',apps:'التطبيقات',tools:'الأرباح',growth:'مسارك',voices:'حكايتنا'}
const tourLabels=['المعرض','التسعير','التصميم','التوصيل','الأرباح','الفريق']
const petalLabels=['المعرض','التسعير','التصاميم','التوصيل','المحفظة','المكافآت','المساعد','الفريق']
const STORE='nc42.read'
const section=id=>Object.hasOwn(titles,id)?document.getElementById(id):null
const open=s=>s&&!s.hidden&&s.offsetHeight>0
const areas=[...document.querySelectorAll('#page>section')].filter(s=>!s.hidden)
const sticky=$('#showroom .tour-stick')
const session=()=>{
 try{
  const v=JSON.parse(sessionStorage.getItem(STORE))
  if(v&&open(section(v.id))&&Number.isFinite(v.ratio)&&v.ratio>=0&&v.ratio<=1&&Number.isInteger(v.index)&&v.index>=0&&v.index<=(v.id==='showroom'?5:7)&&Number.isFinite(v.width)&&Number.isFinite(v.height)&&Number.isFinite(v.offset))return v
 }catch{}
 return null
}
let last=session(),hiddenAt=0,pending=0,task=0,previous=-1,compact=false,locked=false,installAt=''
const word=[...brand.childNodes].find(n=>n.nodeType===3&&n.textContent.trim().length>0)
const title=document.createElement('span')
title.className='b42-word'
if(word){word.replaceWith(title);title.append(word)}
else brand.append(title)
const meter=document.createElement('span')
meter.className='b42-meter';meter.dir='rtl'
meter.setAttribute('role','progressbar');meter.setAttribute('aria-label','تقدّم التصفّح')
meter.setAttribute('aria-valuemin','0');meter.setAttribute('aria-valuemax','100')
meter.innerHTML='<i></i>'.repeat(10)
title.append(meter)
nav.classList.add('b42-ready')
const leaves=[...meter.children]
const hint=document.createElement('button')
hint.type='button';hint.className='b42-continue';hint.hidden=true
hint.innerHTML=NC.icon('refresh')+'كمّلي من هون <b></b>'+NC.icon('left')
entry.insertAdjacentElement('afterend',hint)
const renderBookmark=()=>{
 const active=last&&open(section(last.id))&&!still()
 hint.hidden=!active
 entry.classList.toggle('b42-saved',!!active)
 if(active){
  const name=(last.id==='showroom'?tourLabels[last.index]:last.id==='bloom'?petalLabels[last.index]:null)||titles[last.id]
  $('b',hint).textContent=name
  hint.dataset.section=last.id
 }
}
renderBookmark()
function measure(){
 const height=innerHeight
 const gate=Math.min(.5*height,Math.max(110,height*.42))
 for(const s of areas){
  const b=s.getBoundingClientRect()
  if(b.top<=gate&&b.bottom>gate)return {s,b}
 }
 return {}
}
function stage(id){
 const value=id==='showroom'?sticky?.dataset.scene:id==='bloom'?$('.bl-mark')?.dataset.choice:0
 return limit(Number(value)||0,0,id==='showroom'?5:7)
}
function save(opening=false){
 if(locked||still()||(opening!==true&&document.querySelector('dialog[open]')))return
 const {s,b}=measure()
 if(!s||!section(s.id))return
 const offset=-b.top,isTour=s.id==='showroom'
 const span=isTour?b.height-(sticky?.offsetHeight||innerHeight):b.height
 const index=stage(s.id)
 if(isTour&&span>0&&(offset<0||offset>span))return
 const ratio=isTour&&span<=0?(index+.5)/6:limit(offset/Math.max(1,span),0,1)
 const record={id:s.id,index,ratio,width:innerWidth,height:innerHeight,offset:Math.round(offset)}
 if(last&&last.id===record.id&&last.offset===record.offset&&last.index===index&&last.width===innerWidth&&last.height===innerHeight)return
 last=record
 try{sessionStorage.setItem(STORE,JSON.stringify(record))}catch{}
 renderBookmark()
}
function queueSave(){
 clearTimeout(task);task=setTimeout(save,460)
}
function update(){
 pending=0
 const max=Math.max(1,root.scrollHeight-innerHeight),y=limit(scrollY,0,max)
 const pct=Math.round(y/max*100)
 const insideMenu=links.classList.contains('open')
 if(y<=46||insideMenu||still()){compact=false;hiddenAt=y}
 else if(y-hiddenAt>=22){compact=true;hiddenAt=y}
 else if(y-hiddenAt<=-15){compact=false;hiddenAt=y}
 else hiddenAt=compact?Math.max(y,hiddenAt):Math.min(y,hiddenAt)
 nav.classList.toggle('b42-down',compact)
 if(pct!==previous){
  previous=pct
  meter.setAttribute('aria-valuenow',pct)
  const n=pct/10
  leaves.forEach((el,i)=>{
   el.classList.toggle('b42-done',i+1<=n)
   el.classList.toggle('b42-now',i<=n&&n<i+1)
  })
 }
}
function queue(){
 if(!pending)pending=requestAnimationFrame(update)
 queueSave()
}
function resume(){
 if(!last)return
 const s=section(last.id)
 if(!open(s)){last=null;renderBookmark();return}
 const b=s.getBoundingClientRect(),isTour=last.id==='showroom'
 const manual=root.hasAttribute('data-manual')
 const span=isTour?b.height-(sticky?.offsetHeight||innerHeight):b.height
 const same=last.width===innerWidth&&last.height===innerHeight
 let offset=same?last.offset:last.offset<0?Math.max(-innerHeight*.38,last.offset):last.ratio*span
 if(isTour){
  if(manual||span<=0){
   NC.resumeTour?.(last.index)
   offset=-Math.min(84,innerHeight*.15)
  }else{
   const mark=limit(last.index,0,5)
   if(Math.min(5,Math.floor(offset/span*6))!==mark)offset=span*(mark+.5)/6
  }
 }
 const y=limit(scrollY+b.top+limit(offset,-innerHeight*.42,Math.max(0,span-1)),0,root.scrollHeight-innerHeight)
 clearTimeout(task)
 if(!s.hasAttribute('tabindex'))s.tabIndex=-1
 s.focus({preventScroll:true})
 // Direct return skips intermediate sections, including their sounds and animations.
 window.scrollTo({top:y,behavior:'instant'})
 queue()
}
hint.addEventListener('click',resume)
window.addEventListener('scroll',queue,{passive:true})
window.addEventListener('resize',queue,{passive:true})
window.addEventListener('pagehide',save)
window.addEventListener('nc:modal',e=>{
 // Opening the first sheet counts as a deliberate pause, even during a fast scroll.
 if(e.detail&&!locked)save(true)
 locked=!!e.detail
 if(locked)clearTimeout(task)
 else requestAnimationFrame(queue)
})
window.addEventListener('nc:petal',()=>{installAt='';queueSave()},true)
document.addEventListener('click',e=>{
 if(still())return
 if(e.target.closest('a[href="#home"],.ne-intro'))save()
 if(e.target.closest('.bl-mark,[data-petal],[data-stop]'))queueSave()
},true)
document.addEventListener('visibilitychange',()=>{if(document.hidden)save();else queue()})
new MutationObserver(queue).observe(links,{attributes:true,attributeFilter:['class']})
new MutationObserver(()=>{renderBookmark();queue()}).observe(root,{attributes:true,attributeFilter:['data-still']})
// The card only appears on demand, inside the assistant. Only fixed guide routes are used.
const help={
 catalog:['how-catalog','bag','كيف بلاقي المنتج؟','شوفي البحث والتصنيفات والإضافة السريعة.'],
 price:['how-price','chart','كيف بحسب ربحي؟','شوفي سعر الشركة وربحك وسعر الزبونة قبل الحفظ.'],
 ads:['how-ads','image','كيف بجهّز إعلان؟','شوفي خطوات تحضير الإعلان من التطبيق.'],
 design:['launch-ad','image','كيف بصمّم إعلان؟','جرّبي التصميم على منتج نموذجي واحفظي الصورة.'],
 orders:['how-orders','truck','وين وصل الطلب؟','راجعي حالة الطلب قبل أي محاولة تانية.'],
 wallet:['how-wallet','wallet','وين بلاقي أرباحي؟','تعرّفي على الرصيد المتاح والمبالغ المحجوزة.'],
 team:['how-team','team','كيف بتابع فريقي؟','شوفي المتابعة من شاشة المشرفة.'],
 plus:['how-plus','gift','كيف بتابع مكافآتي؟','شوفي نقاطك والجوائز من داخل التطبيق.'],
 target:['how-targets','target','كيف بحطّ هدف؟','شوفي خطوات تحديد هدفك ومتابعة تقدّمك.'],
 order:['how-basket','cart','كيف براجع السلّة؟','تأكّدي من المنتجات والكميات قبل تأكيد الطلب.'],
 help:['library','help','وين بلاقي شرح للخطوات؟','استكشفي دليل الشاشات خطوة بخطوة.'],
 install:['guide','phone','كيف بثبّت تطبيقي؟','افتحي دليل التثبيت المناسب لجهازك.']
}
const forTour=['catalog','price','ads','orders','wallet','team']
const forPetal=['catalog','price','ads','orders','wallet','plus','help','team']
const locationKey=id=>id+'-'+stage(id)
document.addEventListener('click',e=>{
 if(e.target.closest('[data-access],[data-care="access"],[data-care="guide"]'))installAt=locationKey(measure().s?.id)
 else if(!e.target.closest('dialog,.cr-fab,[data-care]'))installAt=''
},true)
NC.browseHint=()=>{
 const {s}=measure()
 const current=s?.id
 if(!current||current==='home'||locationKey(current)===installAt)return help.install
 const id=current==='help'&&last&&open(section(last.id))?last.id:current
 const idx=id===current?stage(id):last?.index
 if(id==='showroom'||id==='bloom'){
  const key=(id==='showroom'?forTour:forPetal)[idx]
  if(key==='ads'&&typeof NC.createAd==='function'&&open($('#order')))return help.design
  return help[key]||help.help
 }
 if(id==='tools'){
  const wheel=$('#ng-wheel')
  if(wheel&&wheel.getBoundingClientRect().top<innerHeight*.55)return help.plus
  return help.target
 }
 return help[{order:'order',growth:'target',apps:'install',journeys:'order',voices:'team',help:'install'}[id]]||help.install
}
update()
})()
