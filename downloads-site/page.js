(()=>{
'use strict'

const {esc:E,icon:I,logo:L,modal,config:c,fx,play,track,go,shot,reduced,set,get,toast}=NC
const {tours,targets}=window.NCTours
const $=(q,r=document)=>r.querySelector(q),all=(q,r=document)=>[...r.querySelectorAll(q)]
const root=document.documentElement,bar=$('#nc-nav'),phone=$('.he-stage'),main=$('#page'),copy=$('.he-copy'),home=$('#home')
const names=['المسوّقة','مشرفة الفريق']
const first=g=>tours[g][0][0]
const label=id=>({order:'أوّل طلب',bloom:'المزايا',apps:'التطبيقات',tools:'الأرباح والمكافآت',growth:'مسارك',voices:'حكايتنا',help:'المساعدة'})[id]
const allowed=id=>c.sections.includes(id)&&!c.hidden.includes(id)
const nav=$('#nv-links'),menu=$('.nv-menu'),sound=$('.nv-sound'),night=$('.nv-theme')
let lastScroll=window.scrollY,insideFrame=false

function switchMenu(open){
 menu.setAttribute('aria-expanded',String(open))
 menu.innerHTML=I(open?'close':'menu')
 nav.classList.toggle('open',open)
 if(open)all('a:not([hidden])',nav).forEach((el,i)=>play(el,[{opacity:0,translate:'0 -14px'},{opacity:1,translate:'0 0'}],285)?.effect.updateTiming({delay:28*i,fill:'backwards'}))
}
function syncHeader(){
 const dark=root.dataset.theme==='dark',lite=root.dataset.lite==='true'
 sound.setAttribute('aria-pressed',NC.sound());sound.title=NC.sound()?'كتم الصوت':'تشغيل الصوت';sound.setAttribute('aria-label',sound.title)
 night.innerHTML=I(dark?'sun':'moon')
 night.title=dark?'المظهر الفاتح':'المظهر الليلي';night.setAttribute('aria-label',night.title)
 $('.ne-lite').setAttribute('aria-pressed',String(lite));$('.ne-lite').innerHTML=I('bolt')+(lite?'توفير البيانات مفعّل':'توفير البيانات')
 $('meta[name="theme-color"]').content=dark?'#071e16':'#f8f8f1'
}
syncHeader();switchMenu(false)
menu.onclick=e=>{
 const opening=!nav.classList.contains('open')
 switchMenu(opening)
 if(opening&&!e.detail)$('a:not([hidden])',nav)?.focus({preventScroll:true})
}
sound.onclick=()=>{NC.toggleSound();toast(NC.sound()?'الصوت شغّال':'انكتم الصوت')}
// Sound can also be switched from the opening, a challenge or the settings; the look can follow the device.
window.addEventListener('nc:sound',syncHeader)
new MutationObserver(syncHeader).observe(root,{attributes:true,attributeFilter:['data-theme']})
// The new look spreads from the button that asked for it. From the keyboard it stays a plain crossfade.
let dusk=0
night.onclick=e=>{
 const update=()=>{root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';set('theme',root.dataset.theme)}
 if(!document.startViewTransition||reduced()){update();return}
 const turn=++dusk
 root.toggleAttribute('data-dusk',!!e.detail)
 const change=document.startViewTransition(update)
 change.finished.finally(()=>{if(turn===dusk)root.removeAttribute('data-dusk')})
 if(!e.detail)return
 const b=night.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2
 const at=r=>'circle('+r+'px at '+x+'px '+y+'px)',far=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y))
 change.ready.then(()=>root.animate({clipPath:[at(0),at(far)]},{duration:420,easing:'cubic-bezier(.77,0,.175,1)',pseudoElement:'::view-transition-new(root)'})).catch(()=>{})
}
$('.ne-lite').onclick=()=>{
 if(c.lite||navigator.connection?.saveData){toast('توفير البيانات مفعّل من إعدادات الصفحة أو الجهاز.');return}
 const flag=root.dataset.lite!=='true'
 root.dataset.lite=String(flag);set('lite',flag)
 syncHeader()
 if(flag)all('video').forEach(v=>v.pause())
 toast(flag?'خفّفنا الحركة. حمّلي الوسائط اللي بدّك تشوفيها عند الطلب.':'رجعت الحركة الكاملة')
}
$('.nv-watch').onclick=()=>track('film')
$('.nv-play').innerHTML=I('play')
$('.he-scroll').innerHTML=I('down')
$('.he-scroll').onclick=()=>{go('showroom')}
$('.he-try').innerHTML=I('clock')+'تحدّي أول بيعة'
$('.he-try').hidden=false
$('.he-eyebrow').innerHTML='<span></span>'+E(c.welcome)
const h=c.headline.trim(),words=h.split(/\s+/),split=words.length===5?3:Math.max(1,Math.min(words.length-1,Math.ceil(words.length*.54)))
$('#hl').innerHTML=E(words.slice(0,split).join(' '))+(words.length>1?' <br><em>'+E(words.slice(split).join(' '))+'</em>':'')
if(h.length>26)home.classList.add('he-long')
if(h.length>44)home.classList.add('he-xlong')
all('[data-access]').forEach(el=>{el.setAttribute('aria-haspopup','dialog');el.innerHTML='<i class="dl-glyph">'+I('phone')+'</i><span>'+E(c.cta)+'</span>'})
$('.nc-skip').textContent='انتقلي إلى «'+c.cta+'»'
const closing=c.closing||'نحن نصنع فرصًا،',tail=c.tail||'لا مجرد مبيعات'
$('.ne-text h2').innerHTML=E(closing)+' <em style="display:block;color:#f5d390">'+E(tail)+'</em>'
$('#tiles').innerHTML=L(32).repeat(4)
$('.ne-web').insertAdjacentHTML('afterbegin',I('globe'))
$('.ne-intro').insertAdjacentHTML('afterbegin',I('refresh'))

for(const id of c.sections){
 const sec=document.getElementById(id)
 if(!sec)continue
 main.append(sec)
 sec.hidden=!allowed(id)
 const link=$('a[href="#'+id+'"]',nav)
 if(link){link.hidden=sec.hidden;nav.append(link)}
}
function promotion(){
 const current=NCConfig.effective(),aside=$('.nc-promotion'),p=current.promo
 aside.hidden=!p
 if(!p||!allowed(p.action))return aside.hidden=true
 aside.innerHTML='<div class="nc-wrap">'+I('spark')+'<div><strong>'+E(p.title)+'</strong> '+E(p.text)+'</div><a href="#'+p.action+'">'+label(p.action)+' '+I('arrow')+'</a></div>'
}
promotion()
document.addEventListener('visibilitychange',()=>{if(!document.hidden)promotion()})
if(c.promo||NCConfig.get().promo?.enabled)setInterval(()=>{if(!document.hidden)promotion()},30000)
// Sizes are read when they change, and each moving layer is written directly: scrolling asks for no layout.
const meter=$('.nv-progress'),back=$('.hero-bg'),wide=matchMedia('(min-width:741px)')
let pageHeight=0,homeHeight=0
function sizes(){pageHeight=root.scrollHeight;homeHeight=home.clientHeight}
function scrolled(){
 insideFrame=false;const y=scrollY
 if(!bar.classList.contains('b42-ready'))meter.style.transform='scaleX('+Math.min(1,Math.max(0,y/(pageHeight-innerHeight)))+')'
 bar.classList.toggle('stuck',y>46)
 if(!wide.matches)back.style.transform=''
 else if(!reduced()&&y<homeHeight+100)back.style.transform='translateY('+Math.round(y*.07)+'px)'
 lastScroll=y
}
sizes();scrolled()
new ResizeObserver(()=>{sizes();scrolled()}).observe(main)
window.addEventListener('scroll',()=>{if(!insideFrame){insideFrame=true;requestAnimationFrame(scrolled)}},{passive:true})
// Each block waits just below the screen and enters when it arrives itself. What arrives together follows in turn.
const waiting=new Map()
const arrival=new IntersectionObserver(rows=>{
 let turn=0
 for(const {target,isIntersecting,boundingClientRect:box} of rows){
  if(!isIntersecting)continue
  const a=waiting.get(target)
  arrival.unobserve(target);waiting.delete(target)
  if(!a)continue
  if(reduced()||box.top<0){a.cancel();continue}
  a.effect.updateTiming({delay:45*turn++});a.play()
 }
},{rootMargin:'0px 0px -7% 0px'})
const nearing=new IntersectionObserver(rows=>rows.forEach(({target,isIntersecting})=>{
 if(!isIntersecting)return
 nearing.unobserve(target)
 if(reduced())return
 for(const n of all('[data-reveal]',target)){
  if(waiting.has(n)||n.getBoundingClientRect().top<innerHeight)continue
  const a=play(n,[{opacity:.24,translate:'0 24px'},{opacity:1,translate:'0 0'}],480)
  if(!a)continue
  a.effect.updateTiming({fill:'backwards'});a.pause();a.currentTime=0
  waiting.set(n,a);arrival.observe(n)
 }
}),{rootMargin:'0px 0px 70% 0px'})
const visible=new IntersectionObserver(rows=>rows.forEach(({target:t,isIntersecting:on})=>{
 t.classList.toggle('nc-on',on)
}),{rootMargin:'0px 0px -4% 0px'})
all('#page>section, .nc-end').forEach(n=>{visible.observe(n);nearing.observe(n)})
const currentNav=new IntersectionObserver(rows=>rows.forEach(({target:t,isIntersecting:on})=>{
 if(on)all('a',nav).forEach(link=>{if(link.hash==='#'+t.id)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current')})
}),{rootMargin:'-22% 0px -60% 0px'})
all('#page>section').forEach(n=>currentNav.observe(n))
function device(g,cls,id,src=first(g)){
 return '<button class="he-phone '+cls+'" data-g="'+g+'" data-layer="'+id+'" aria-label="افتحي جولة '+names[g]+'"><span class="he-shell"><img src="'+shot(src)+'" fetchpriority="high" draggable="false" alt="شاشة '+names[g]+'"></span></button>'
}
function chip(id,icon,name){return '<div class="he-chip he-'+id+'" data-layer="'+id+'"><span>'+I(icon)+'</span><b>'+name+'</b></div>'}
phone.innerHTML='<div class="he-fan">'+device(1,'he-rear','superphone')+device(0,'he-main','phone')+chip('ship','check','تمّ التسليم')+chip('members','team','فريقي')+'</div>'
home.addEventListener('pointermove',e=>{
 if(reduced()||e.pointerType!=='mouse'&&e.pointerType!=='touch')return
 const r=home.getBoundingClientRect()
 phone.style.setProperty('--ty',((e.clientX-r.x)/r.width-.5)*11+'deg')
 phone.style.setProperty('--tx',((e.clientY-r.y)/r.height-.5)*-8+'deg')
})
home.addEventListener('pointercancel',()=>{phone.style.setProperty('--ty','0deg');phone.style.setProperty('--tx','0deg')});home.addEventListener('pointerleave',()=>{phone.style.setProperty('--ty','0deg');phone.style.setProperty('--tx','0deg')})
const cards=[
 ['عرضي المنتج، سعّريه وتابعي الطلب حتى يوصل.','المعرض والتسعير','الطلبات والأرباح','المكافآت'],
 ['تابعي نشاط مسوّقاتك وساعديهن يوصلوا لهدفهن.','إدارة الفريق','الدعم والأرباح','التحدّيات']]
function heading(eyebrow,title,sub=''){
 return '<div class="p-head" data-reveal><span class="p-tag">'+L(24)+' '+eyebrow+'</span><h2>'+title+'</h2>'+(sub?'<p>'+sub+'</p>':'')+'</div>'
}
$('#apps').innerHTML='<div class="nc-wrap">'+heading('تطبيقات ناتشر كير','شوفي الشغل <em>من جوّا</em>','تصفّحي الشاشات براحتك. دورك المسجّل هو اللي بيحدّد تطبيقك.')+'<div class="p-cards">'+names.map((name,g)=>{
 const src=g?'supervisor':'marketer'
 return '<article class="p-card" data-reveal><div class="p-pic" data-layer="photo'+g+'"><img src="assets/portrait-'+(2-g)+'.webp" alt="" loading="lazy"></div><div class="p-cardbody" data-layer="role'+g+'"><div class="p-role"><img alt="" src="assets/'+src+'.webp" loading="lazy" width="54" height="54"><h3>'+name+'</h3></div><p>'+cards[g][0]+'</p><ul>'+cards[g].slice(1).map(t=>'<li>'+I('check')+t+'</li>').join('')+'</ul><button class="nc-secondary" data-g="'+g+'" aria-label="افتحي شاشات '+name+'">جولة في '+tours[g].length+' شاش'+(g?'ات':'ة')+I('arrow')+'</button></div></article>'
}).join('')+'</div><div class="p-note">'+I('info')+'<span>لقطات من واجهات التطبيقات ببيانات تجريبية. المزايا حسب صلاحيات الحساب.</span></div></div>'
const marked=new Set()
try{JSON.parse(sessionStorage.getItem('nc4.seen')||'[]').forEach(i=>{if(Number.isInteger(i)&&i>=0&&i<8)marked.add(i)})}catch{}
const petals=[
 ['المعرض','bag','صورة بتفتح باب الطلب','تصفّحي المنتجات والتصنيفات وشوفي مجال الربح المتاح لكل قطعة.','تصفّحي المعرض',0,1],
 ['التسعير','chart','حساب الربح قدّامك','جرّبي ربح ثابت أو نسبة، وراجعي سعر الزبونة قبل الحفظ.','جرّبي التسعير',0,2],
 ['التصاميم','image','من صورة لإعلان','حضّري تصميم لمنتج تجريبي واحفظيه بالمقاس المناسب للنشر.','صمّمي إعلانك',0,4,'ad'],
 ['التوصيل','truck','وين صار الطلب؟','تابعي رحلة طلب تجريبي من السلة حتى وصوله لباب الزبونة.','جرّبي رحلة الطلب',0,6,'order'],
 ['المحفظة','wallet','كل حركة بحسابها','راجعي الأرباح المرتبطة بالطلبات، وفرّقي بين الرصيد المتاح والمبالغ المحجوزة.','افتحي شاشة الرصيد',0,7],
 ['المكافآت','gift','تقدّمك إله مكافأة','تعرّفي على حديقة المكافآت وجرّبي قرص الجوائز لمرّة أو أكتر بلا أي خصم.','دوّري القرص',0,8,'spin'],
 ['المساعد','spark','مساعدة بخطوات واضحة','احكي عن المشكلة بلهجتك وشوفي شو فيك تجرّبي. المساعد التجريبي بيشتغل محليًا.','اسألي المساعد',0,11,'support'],
 ['الفريق','team','تحدّي بيجمع الفريق','راقبي أداء الفريق وادعمي المسوّقات من مكان واحد.','جولة الإشراف',1,0]
]
const bloom=$('#bloom')
bloom.innerHTML='<div class="nc-wrap bl-wrap"><div class="bl-center" data-reveal><button type="button" class="bl-expand p-tag" aria-haspopup="dialog">'+I('expand')+'الزهرة عن قرب</button><h2>كل ورقة<br><em>إلها حكاية</em></h2><p class="bl-line" role="status">المسي ورقة أو اسحبي بشكل دائري.</p><div class="bl-progress" role="status"></div></div><div class="bl-stage"><div class="bl-orbit" aria-label="مزايا الزهرة الثمانية" role="group">'+petals.map(([tag,icon],i)=>{
 const ang=(-3+i*2)*Math.PI/8,dx=Math.cos(ang),dy=Math.sin(ang)
 return '<button class="bl-leaf" aria-pressed="false" data-petal="'+i+'" style="--lx:'+dx.toFixed(5)+';--ly:'+dy.toFixed(5)+';--pi:'+i+'" aria-label="'+tag+'"><span class="bl-glyph">'+I(icon)+'</span><small>'+tag+'</small></button>'
}).join('')+'<div class="bl-mark" aria-hidden="true"></div></div></div><div class="bl-about" data-layer="petal-card" data-reveal></div></div>'
const blcard=$('.bl-about'), blprogress=$('.bl-progress')
const blpeek=document.createElement('div')
blpeek.className='bl-peek';blpeek.hidden=true;blpeek.dir='rtl'
blpeek.setAttribute('aria-hidden','true')
document.body.append(blpeek)
const shots42=[['catalog',39],['price',18],null,['orders',30],['wallet',6],['plus',43],null,['team',17]]
function showPetalPreview(i){
 if(i<0){delete bloom.dataset.preview;blpeek.hidden=true;blpeek.replaceChildren();return}
 if(blpeek.hidden){
  const card=blcard.getBoundingClientRect(),stage=$('.bl-stage').getBoundingClientRect()
  const width=Math.min(innerWidth-24,Math.max(224,card.width))
  const beside=card.right<=stage.left||card.left>=stage.right
  let left=Math.min(innerWidth-width-12,Math.max(12,card.x+(card.width-width)/2))
  let height=beside?Math.min(card.height,innerHeight-104):Math.min(card.height,innerHeight-card.top-20)
  let top=card.top
  if(!beside&&height<156&&stage.top-68>height){
   height=Math.min(255,Math.max(144,stage.top-72))
   top=stage.top-height-4
  }
  height=Math.max(140,Math.min(innerHeight-16,height))
  top=Math.max(8,Math.min(innerHeight-height-8,top))
  Object.assign(blpeek.style,{top:top+'px',left:left+'px',height:height+'px',width:width+'px'})
  bloom.dataset.preview=beside||top>stage.top?'card':'heading'
  blpeek.classList.toggle('compact',height<200)
 }
 const [tag,icon]=petals[i],screen=shots42[i]
 const media=screen?'<img style="object-position:50% '+screen[1]+'%" alt="" src="'+E(shot(screen[0]))+'">':
  i===2?'<div class="bl-ad42"><img loading="lazy" src="order/avocado.webp" alt=""><span>لمسة خضرا لبشرتك</span></div>':
  '<div class="bl-bot42">'+L(36)+'<span>أهلاً فيكِ! كيف فيني ساعدك؟</span></div>'
 blpeek.innerHTML='<div class="bl-peek-head">'+I(icon)+'<b>'+tag+'</b><small>أفلتي للاختيار</small></div><div class="bl-screen42">'+media+'</div>'
 blpeek.hidden=false
}
const sculpture=NCFlower($('.bl-mark'),selectPetal,showPetalPreview)
let activePetal=0
try{
 const saved=Number(sessionStorage.getItem('nc42.active-petal'))
 if(marked.has(saved))activePetal=saved
}catch{}
// All eight are open: a golden leaf leaves each mark for the heart of the flower, which answers with one beat.
// The news takes the line above the flower, clear of the card and its button.
const bloomed='تفتّحت كل أوراق زهرتك!'
function gather(first){
 const line=$('.bl-line',bloom),stage=$('.bl-stage',bloom),heart=$('.bl-mark')
 line.textContent=bloomed;line.classList.add('is-done')
 play(line,[{opacity:0},{opacity:1}],280)
 if(reduced()||!stage.contains(heart))return
 const s=stage.getBoundingClientRect(),h=heart.getBoundingClientRect()
 all('.bl-glyph',stage).forEach((glyph,i)=>{
  const g=glyph.getBoundingClientRect(),seed=document.createElement('i')
  const x=g.right-s.x-14.5,y=g.y-s.y-4
  seed.className='bl-seed';seed.style.left=x+'px';seed.style.top=y+'px'
  stage.append(seed)
  const to='translate('+(h.x+h.width/2-s.x-x-11)+'px,'+(h.y+h.height/2-s.y-y-8)+'px)'
  // Drawn at twice the mark's size: it leaves as the mark, swells on the way and closes into the heart.
  seed.animate([{scale:.5},{scale:1.15,offset:.55},{scale:.35}],{duration:420,delay:(i-first+8)%8*45,easing:'linear',fill:'both'})
  seed.animate([{transform:'rotate(-14deg)',opacity:1},{opacity:1,offset:.9},{transform:to+' rotate(160deg)',opacity:0}],
   {duration:420,delay:(i-first+8)%8*45,easing:'cubic-bezier(.77,0,.175,1)',fill:'backwards'}).finished.catch(()=>{}).then(()=>seed.remove())
 })
 heart.animate([{scale:1},{scale:1.06},{scale:1}],{duration:500,delay:620,easing:'cubic-bezier(.77,0,.175,1)'})
}
function selectPetal(index,initial=false){
 const [tag,icon,title,desc,action,g,num,key]=petals[index]
 const completed=!initial&&!marked.has(index)&&marked.size===7
 activePetal=index
 if(!initial){
  if(!marked.has(index)){
   marked.add(index)
   try{sessionStorage.setItem('nc4.seen',JSON.stringify([...marked]))}catch{}
   if(marked.size===8){fx('bloom');if($('dialog[open]'))toast(bloomed)}
   else fx('petal')
  }else fx('tab')
  try{sessionStorage.setItem('nc42.active-petal',String(index))}catch{}
  track('flower')
 }
 all('.bl-leaf',bloom).forEach((b,i)=>{b.setAttribute('aria-pressed',String(index===i));b.classList.toggle('seen',marked.has(i))})
 sculpture.choose(index,initial,completed,marked)
 if(completed)gather(index)
 if(!initial)window.dispatchEvent(new CustomEvent('nc:petal',{detail:{index,tag}}))
 blprogress.innerHTML='<span>'+Array.from({length:8},(_,i)=>'<i class="'+(marked.has(i)?'complete':'')+'"></i>').join('')+'</span><bdi>'+marked.size+' / 8</bdi> أوراق'
 blcard.innerHTML='<div class="bl-card-top"><span>'+I(icon)+'</span><bdi>0'+(index+1)+' / 08</bdi></div><h3 aria-live="polite">'+title+'</h3><p>'+desc+'</p><button class="nc-primary" data-bl-action>'+action+I('arrow')+'</button>'
 if(tours[g]?.[num]&&key!=='support'){
  blcard.insertAdjacentHTML('beforeend','<button class="bl-how">'+I('play')+' فرجيني كيف</button>')
  $('.bl-how',blcard).onclick=()=>NC.showHow(tours[g][num][0])
 }
 if(!initial)play(blcard,[{opacity:.25,translate:'-12px 6px'},{opacity:1,translate:'0 0'}],380)
}
selectPetal(activePetal,true)
bloom.addEventListener('click',e=>{
 const leaf=e.target.closest('.bl-leaf')
 if(leaf)selectPetal(+leaf.dataset.petal)
 if(e.target.closest('[data-bl-action]')){
  const [,,,,,g,num,key]=petals[activePetal]
  if(key==='ad'&&allowed('order'))return NC.createAd()
  if(key==='order'&&allowed('order'))return NC.startOrder()
  if(key==='spin'&&allowed('tools'))return NC.spin()
  if(key==='support')return NC.assist()
  tour(g,num)
 }
})
bloom.addEventListener('keydown',e=>{
 if(!e.target.closest('.bl-leaf')||!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return
 e.preventDefault();const i=(+e.target.closest('.bl-leaf').dataset.petal+(['ArrowLeft','ArrowDown'].includes(e.key)?1:-1)+8)%8
 selectPetal(i);$('.bl-leaf[data-petal="'+i+'"]').focus({preventScroll:true})
})
// The phone itself goes into the window it opens, and back to its place when the window closes on the same picture.
// A copy makes the trip above both layers, so neither the page nor the window has to let it out of its edges.
function passage(phone,device){
 const shell=$('.he-shell',phone),rear=phone.classList.contains('he-rear')
 let frame=null,cover=null,box=null
 function make(){
  box=device.getBoundingClientRect()
  frame=document.createElement('div')
  frame.className='pv-flight'+(rear?' is-rear':'');frame.popover='manual';frame.inert=true
  frame.style.cssText='left:'+box.x+'px;top:'+box.y+'px;width:'+box.width+'px;height:'+box.height+'px'
  const inside=device.cloneNode(true)
  inside.removeAttribute('style');all('.pv-spots',inside).forEach(n=>n.remove())
  cover=shell.cloneNode(true)
  frame.append(inside,cover);document.body.append(frame);frame.showPopover()
  device.style.opacity=phone.style.opacity='0'
 }
 function place(){
  const a=phone.getBoundingClientRect()
  return 'translate('+(a.x+a.width/2-box.x-box.width/2)+'px,'+(a.y+a.height/2-box.y-box.height/2)+'px) rotate('+(rear?11:-6)+'deg) scale('+phone.offsetWidth/box.width+','+phone.offsetHeight/box.height+')'
 }
 function land(){
  if(!frame)return
  frame.remove();frame=null;device.style.opacity=''
 }
 return {
  land,
  go(){
   make()
   cover.animate([{opacity:1},{opacity:0,offset:.7},{opacity:0}],{duration:420,fill:'forwards'})
   frame.animate([{transform:place()},{transform:'none'}],{duration:420,easing:'cubic-bezier(.32,.72,0,1)'}).finished.then(land,()=>{})
  },
  back(){
   const from=frame?getComputedStyle(frame).transform:'none',seen=cover&&frame?getComputedStyle(cover).opacity:0
   if(!frame)make()
   for(const a of frame.getAnimations({subtree:true}))a.cancel()
   cover.animate([{opacity:seen},{opacity:1,offset:.6},{opacity:1}],{duration:280,fill:'forwards'})
   const trip=frame
   // The phone waits under the copy, which then dissolves: the badge and the phone in front come back without a jump.
   trip.animate([{transform:from},{transform:place()}],{duration:280,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'}).finished.catch(()=>{}).then(()=>{
    phone.style.opacity=''
    trip.animate([{opacity:1},{opacity:0}],{duration:120,easing:'ease-out',fill:'forwards'}).finished.catch(()=>{}).then(()=>trip.remove())
   })
  }
 }
}
function tour(g,index=0,phone=null){
 const group=tours[g], n=group.length
 let current=index, timer=null,remaining=0,trip=null,homed=false
 if(phone&&(reduced()||!('popover' in phone)||phone.closest('.he-opening')))phone=null
 const small=matchMedia('(max-width:750px), (max-height:630px)')
 const d=modal({title:'جولة '+names[g],width:890,className:'p-viewer',body:
  '<div class="pv-holder"><div class="pv-device"><div class="pv-canvas">'+'<div class="pv-face" hidden><img alt="" draggable="false"><div class="pv-spots"></div></div>'.repeat(3)+'</div></div><div class="pv-copy"><div class="pv-count"><bdi></bdi> لقطة فعلية ببيانات تجريبية</div><div class="pv-blurb" aria-live="polite"></div><div class="pv-controls"><button class="nc-x pv-prev" aria-label="الشاشة السابقة">'+I('right')+'</button><button class="nc-x pv-next" aria-label="الشاشة التالية">'+I('left')+'</button><button class="nc-secondary pv-auto" aria-pressed="false">'+I('play')+' شغّلي العرض</button></div><div class="pv-extras"><button class="pv-help">'+I('eye')+'فرجيني كيف</button><button class="pv-access" data-access>'+I('phone')+E(c.cta)+'</button></div><div class="pv-options">'+group.map(([,label],i)=>'<button data-page="'+i+'">'+E(label)+'</button>').join('')+'</div><div class="pv-hint"></div></div></div>',still:!!phone,leave,onClose:()=>{
  halt?.();clearInterval(timer);small.removeEventListener('change',pin)
  if(!phone||homed)return
  trip.land();phone.style.opacity='';play(phone,[{opacity:0},{opacity:1}],200,'ease-out')
 }})
 const canvas=$('.pv-canvas',d),auto=$('.pv-auto',d)
 // Three faces share the frame: slot 0 is the open screen, 1 the next (from the left), -1 the one before.
 // `x` is how far the open screen stands from its place. The finger, the buttons and the slideshow all move it.
 const faces=all('.pv-face',d).map(el=>({el,img:$('img',el),slot:null,page:-1,bad:false}))
 const wrap=j=>(j+n)%n
 let x=0,speed=0,span=1,halt=null,drag=null
 const zoom=document.createElement('button')
 zoom.className='nc-x pv-zoom';zoom.type='button'
 $('.nc-head [data-nc-close]',d).before(zoom)
 function expand(on,quiet=false){
   stop();rest();trip?.land()
   zoom.setAttribute('aria-pressed',String(on))
   zoom.title=on?'تصغير الصورة':'تكبير الصورة';zoom.setAttribute('aria-label',zoom.title)
   zoom.innerHTML=I(on?'minus':'expand')
   d.classList.toggle('pv-expanded',on);pin()
   $('.nc-body',d).scrollTop=0
   if(!quiet)play($('.pv-device',d),[{opacity:.8,scale:.94},{opacity:1,scale:1}],265)
 }
 zoom.onclick=()=>expand(!d.classList.contains('pv-expanded'))
 function pin(){
   const controls=$('.pv-controls',d)
   if(small.matches||d.classList.contains('pv-expanded'))$('.nc-foot',d).append(controls)
   else $('.pv-extras',d).before(controls)
 }
 expand(false,!!phone);small.addEventListener('change',pin)
 function stop(){
  clearInterval(timer);timer=null
  auto.setAttribute('aria-pressed','false');auto.innerHTML=I('play')+' شغّلي العرض'
 }
function fill(face,page){
  const [id,title]=group[page]
  face.page=page;face.bad=false
  face.img.alt=title;face.img.src=shot(id)
  const next=(targets[id]||[]).map(([x,y,dest])=>[x,y,group.findIndex(([slug])=>slug===dest)]).filter(([, ,i])=>i>=0)
  $('.pv-spots',face.el).innerHTML=next.map(([x,y,i])=>'<button type="button" aria-label="عرض '+E(group[i][1])+'" data-page="'+i+'" style="left:'+x+'%;top:'+y+'%"></button>').join('')
  face.spots=next.length
 }
 function at(slot){return faces.find(f=>f.slot===slot)}
 function seat(slot,page){
  let face=at(slot)
  if(!face){
   face=faces.find(f=>f.slot===null)||faces.filter(f=>f.slot).sort((a,b)=>Math.abs(x-b.slot*span)-Math.abs(x-a.slot*span))[0]
   face.slot=slot
  }
  if(face.page!==page||face.bad)fill(face,page)
  return face
 }
 function draw(next){
  x=next
  for(const s of new Set([Math.floor(x/span),Math.ceil(x/span)]))if(!at(s))seat(s,wrap(current+s))
  for(const f of faces){
   const off=f.slot===null?span:x-f.slot*span
   f.el.hidden=Math.abs(off)>=span
   f.el.inert=f.slot!==0
   f.el.style.transform=off?'translate3d('+off.toFixed(2)+'px,0,0)':''
  }
 }
 function rest(){
  halt?.();halt=null;speed=0
  for(const f of faces)if(f.slot)f.slot=null
  if(at(0))draw(0)
 }
 function settle(){
  halt?.()
  const quiet=reduced()
  halt=NC.spring({at:x,speed:quiet?0:speed,response:quiet?.2:.36,near:.5,draw:(p,v)=>{speed=v;draw(p)},done(){rest();ahead()}})
 }
 // The neighbours load before the finger asks for them, unless she is saving data.
 function ahead(){if(root.dataset.lite!=='true'&&d.open)for(const j of [1,-1])new Image().src=shot(group[wrap(current+j)][0])}
 // The face on that side becomes the open one. Nothing moves on screen: every place shifts by one.
 function commit(slot,source){
  const face=at(slot)||seat(slot,wrap(current+slot))
  current=face.page;x-=slot*span
  for(const f of faces)if(f.slot!==null){f.slot-=slot;if(Math.abs(f.slot)>2)f.slot=null}
  describe(source)
 }
 function describe(source){
  const [id,title,desc]=group[current],face=at(0)
  $('.pv-help',d).onclick=()=>NC.showHow(id)
  $('.pv-count bdi',d).textContent=(current+1)+' / '+n
  $('.pv-blurb',d).innerHTML='<h3>'+E(title)+'</h3><p>'+E(desc)+'</p>'
  hint(face)
  all('.pv-options button',d).forEach((b,i)=>b.setAttribute('aria-pressed',String(current===i)))
  const chosen=$('.pv-options [aria-pressed=true]',d),strip=$('.pv-options',d)
  if(strip.scrollWidth>strip.clientWidth)strip.scrollLeft+=(chosen.getBoundingClientRect().left-strip.getBoundingClientRect().left)-(strip.clientWidth-chosen.offsetWidth)/2
  play($('.pv-blurb',d),[{opacity:.3,translate:'0 7px'},{opacity:1,translate:'0 0'}],300)
  if(source==='touch')fx('swipe')
  if(source!=='auto')track('feature')
 }
 function hint(face){
  if(face.bad){stop();$('.pv-hint',d).innerHTML='<button data-page="'+current+'">تعذّر فتح الصورة، أعيدي المحاولة</button>'}
  else $('.pv-hint',d).textContent=face.spots?'المسي النقاط الذهبية أو اسحبي الشاشة لتتنقّلي.':'اسحبي الشاشة أو استخدمي الأسهم لتتنقّلي.'
 }
 function show(j,source='touch',cut=false){
  if(source!=='auto')stop()
  if(d.classList.contains('pv-expanded'))$('.nc-body',d).scrollTop=0
  const slot=j>current?1:-1,page=wrap(j)
  span=canvas.clientWidth+10
  if(source==='start'||page===current||cut||reduced()){
   rest()
   if(source!=='start'&&page===current&&!at(0).bad)return
   current=page;seat(0,page);draw(0);describe(source)
   if(source!=='start'&&!cut)play(at(0).el,[{opacity:.25},{opacity:1}],150)
   ahead();return
  }
  if(Math.abs(x-slot*span)>span*1.6)rest()
  const face=at(slot)
  if(face&&face.page!==page)face.slot=null
  seat(slot,page);commit(slot,source);draw(x);settle()
 }
 d.addEventListener('click',e=>{
  const b=e.target.closest('[data-page]')
  if(b){const spot=b.closest('.pv-spots');show(+b.dataset.page);if(spot)$('.pv-next',d).focus({preventScroll:true})}
 })
 $('.pv-prev',d).onclick=()=>show(current-1)
 $('.pv-next',d).onclick=()=>show(current+1)
 d.addEventListener('focusin',e=>{if(e.target!==auto&&timer)stop()})
 $('.nc-body',d).addEventListener('pointerenter',e=>{if(timer&&e.pointerType==='mouse')stop()})
 auto.onclick=()=>{
  if(timer)return stop()
  auto.setAttribute('aria-pressed','true');auto.innerHTML=I('pause')+' إيقاف العرض';remaining=n
  function advance(){if(!d.open||document.hidden||--remaining<=0)return stop();show(current+1,'auto')}
  timer=setInterval(advance,3850);advance()
 }
// While the finger is down the screen is the finger, 1:1. A screen still sliding is caught where it is.
 canvas.addEventListener('pointerdown',e=>{
  if(drag||!e.isPrimary||e.button!==0)return
  const caught=!!halt
  halt?.();halt=null;speed=0
  span=canvas.clientWidth+10
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,from:x,on:false,trail:[]}
  if(caught)grab(e)
 })
 function grab(e){
  stop()
  drag.on=true;drag.x=e.clientX
  try{canvas.setPointerCapture(e.pointerId)}catch{}
 }
 canvas.addEventListener('pointermove',e=>{
  if(e.pointerId!==drag?.id)return
  if(!drag.on){
   const dx=Math.abs(e.clientX-drag.x),dy=Math.abs(e.clientY-drag.y)
   if(dx<6&&dy<6)return
   if(dx<dy*1.2){drag=null;return}
   grab(e)
  }
  drag.trail.push([e.timeStamp,e.clientX])
  while(drag.trail.length>1&&e.timeStamp-drag.trail[0][0]>100)drag.trail.shift()
  draw(drag.from+e.clientX-drag.x)
  // Carried past a whole screen: that one is open now, and the finger goes on to the next.
  if(Math.abs(x)>=span){const side=Math.sign(x);commit(side,'drag');drag.from-=side*span;draw(x)}
 })
 function drop(e,cancelled){
  if(e.pointerId!==drag?.id)return
  const s=drag;drag=null
  if(!s.on)return
  const first=s.trail[0],last=s.trail.at(-1)
  // Speed at release, not the average of the drag. A finger that paused has none.
  speed=!cancelled&&last&&e.timeStamp-last[0]<70?Math.max(-2600,Math.min(2600,(last[1]-first[1])/Math.max(8,last[0]-first[0])*1000)):0
  // Where that speed would carry the screen decides, so a short flick is enough and a turn back cancels.
  const ends=x+speed*.499,side=Math.sign(ends)
  if(last&&!cancelled&&Math.abs(ends)>span*.4&&side===Math.sign(x)){commit(side,'touch');draw(x)}
  settle()
 }
 canvas.addEventListener('pointerup',e=>drop(e,false))
 canvas.addEventListener('pointercancel',e=>drop(e,true))
 // A touch belongs to the picture until the frame takes it over: that hand-over is not a loss.
 canvas.addEventListener('lostpointercapture',e=>{if(e.target===canvas)drop(e,true)})
 d.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();show(current+(e.key==='ArrowLeft'?1:-1),'touch',e.repeat)}})
 for(const f of faces){
  f.img.onerror=()=>{f.bad=true;if(f.slot===0)hint(f)}
  f.img.onload=()=>{if(f.bad){f.bad=false;if(f.slot===0)hint(f)}}
 }
 show(index,'start')
 if(!phone)return
 trip=passage(phone,$('.pv-device',d));trip.go()
 play(d,[{opacity:0},{opacity:1}],200,'ease-out')
 for(const part of [$('.nc-head',d),$('.pv-copy',d),$('.nc-foot',d)])part.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:240,delay:120,easing:'cubic-bezier(.22,1,.36,1)',fill:'backwards'})
 d.addEventListener('pointerdown',trip.land,true)
 addEventListener('resize',trip.land,{once:true})
 // Back to its place, only while the window still shows the picture the phone carries.
 function leave(){
  if(!phone||reduced()||current!==index||x||d.classList.contains('pv-expanded'))return
  const a=phone.getBoundingClientRect(),b=$('.pv-device',d).getBoundingClientRect(),c=$('.nc-body',d).getBoundingClientRect()
  if(!a.width||a.top+a.height/2<0||a.top+a.height/2>innerHeight||b.top<c.top-40)return
  homed=true;trip.back()
  const fade=play(d,[{opacity:1},{opacity:0}],200,'ease-out')
  fade.effect.updateTiming({fill:'forwards'})
  return fade.finished.catch(()=>{})
 }
}
NC.tour=tour
const voices=$('#voices')
function voiceView(){
 const hasReal=c.stories.length>0||c.founder.id,featureList=c.features.length?'<div class="pv-updates">'+c.features.map(t=>'<span>'+I('spark')+E(t)+'</span>').join('')+'</div>':''
 const roles=['كيف بسعّر منتج لزبونتي؟','كيف بساعد مسوّقة بفريقي؟']
 voices.innerHTML=featureList+'<div class="v-cases nc-wrap" data-reveal><div class="v-lead"><h2>'+(c.stories.length?'قصص من فريقنا':'من يوميات الفريق')+'</h2>'+(c.founder.id?'<button class="v-film" data-voice="-1">'+I('play')+E(c.founder.title)+'</button>':'<a class="v-film" href="film/index.html">'+I('play')+' شوفي الجولة بالصوت</a>')+'</div><div class="v-stories">'+(c.stories.length?c.stories.map((v,i)=>'<button data-voice="'+i+'">'+I('play')+'<span>'+E(v.title)+'</span></button>').join(''):roles.map((title,i)=>'<button data-scene="'+i+'"><img alt="" loading="lazy" width="68" height="68" src="assets/portrait-'+(2-i)+'.webp"><span><small>تدريب · '+names[i]+'</small>'+title+'</span>'+I('arrow')+'</button>').join(''))+'</div></div>'
 $('.v-film',voices)?.addEventListener('click',()=>track('film'))
}
voiceView()
function watch(i){
 const v=i<0?c.founder:c.stories[i]
 const d=modal({title:v.title,body:'<div class="pv-video">'+L(62,'loading')+'</div><p>'+E(v.text)+'</p>',width:680,onClose:()=>$('video',d)?.pause()})
 track('story')
 const view=$('.pv-video',d)
 async function load(){
   const retry=()=>{view.innerHTML='<button class="nc-secondary">تعذّر تحميل الفيديو، أعيدي المحاولة</button>';$('button',view).onclick=load}
   try{
    view.innerHTML=L(62,'loading')
    const url=await NCConfig.asset(v.id)
    if(!d.open)return
    if(!url)return retry()
    const el=document.createElement('video');el.controls=true;el.playsInline=true;el.onerror=retry;el.src=url
    view.replaceChildren(el);el.play().catch(()=>{})
   }catch{retry()}
 }
 load()
}
function scene(i){
 track('story')
 const storyline=i?[[0,'راجعي نتائج الفريق وحدّدي مين بحاجة متابعة.'],[5,'افتحي طلب الدعم واقرئي رسالة المسوّقة.'],[4,'بتقدري تتابعي المكافآت اللي وصلتها.']]:[[0,'دوري على المنتج بمعرضك.'],[2,'حدّدي ربحك ضمن الحد المتاح.'],[3,'قارني السعرَين قبل اعتماد التعديل.']]
 let step=0
 const d=modal({title:i?'مساندة مسوّقة':'تسعير منتج',className:'v-scene',width:676,body:'<div class="vs-main"><img alt=""><div><small></small><h3></h3><p></p></div></div>',footer:'<button class="nc-secondary"></button><button class="nc-primary"></button>'})
 const p=$('.nc-secondary',d),n=$('.nc-primary',d)
 function refresh(){
  const [j,text]=storyline[step],[slug,name]=tours[i][j]
  $('small',d).textContent='تدريب • الخطوة '+(step+1)+' من 3'
  const img=$('img',d);img.src=shot(slug);img.alt=name
  $('h3',d).textContent=name
  $('p',d).textContent=text
  p.textContent=step?'السابق':'إغلاق';n.innerHTML=(step===2?'استكشفي باقي الشاشات':'التالي')+I('arrow')
  play($('.vs-main',d),[{opacity:.2,translate:'-18px 0'},{opacity:1,translate:'0 0'}])
 }
 p.onclick=()=>{if(!step)return d.close();step--;refresh()}
 n.onclick=()=>{if(step===2)return tour(i,storyline[step][0]);step++;refresh();fx('swipe')}
 refresh()
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button,a')
 if(!e.composedPath().includes(menu)&&nav.classList.contains('open'))switchMenu(false)
 if(!b)return
 if(b.hasAttribute('data-access'))NC.access()
 if(b.hasAttribute('data-first'))NC.startOrder()
 if(b.dataset.g!==undefined)tour(+b.dataset.g,0,b.matches('.he-phone')?b:null)
 if(b.dataset.voice!==undefined)watch(+b.dataset.voice)
 if(b.dataset.scene!==undefined)scene(+b.dataset.scene)
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&nav.classList.contains('open')){switchMenu(false);menu.focus()}
})
NCConfig.observe()
if(!root.hasAttribute('data-still'))track('visit')
window.ncReady=NC.ready.then(()=>document.fonts.ready)
})()
