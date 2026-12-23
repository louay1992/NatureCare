/* NatureCare — local, opt-in demos and a scroll-driven illustrated career guide.
   No auth input. Up to three plans per calculator are retained on-device. */
(() => {
'use strict'
const {NC}=window
const tools=document.getElementById('tools'),growth=document.getElementById('growth')
const icon=NC.icon, q=(el,s)=>el.querySelector(s), qa=(el,s)=>Array.from(el.querySelectorAll(s))
const reduce=()=>NC.reduced()
const ease='cubic-bezier(.22,1,.36,1)'
const animate=(el,keyframes,duration=420,delay=0)=>{
 if(reduce())return NC.play(el,keyframes)
 return el?.animate?.(keyframes,{duration,easing:ease,delay})
}
const times=(length,fn)=>Array.from({length},(_,i)=>fn(i)).join('')
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const use=(id,x=0,y=0,r=0,s=1,h=s)=>'<use href="#ng-'+id+'" transform="translate('+x+' '+y+') rotate('+r+') scale('+s+' '+h+')"/>'
function grad(id,colors,d='x1="0" x2="1" y1="0" y2="1"',kind='linearGradient'){
 return '<'+kind+' id="ng-'+id+'" '+d+'>'+colors.split(' ').map((c,i,a)=>'<stop offset="'+(i/(a.length-1)).toFixed(3)+'" stop-color="#'+c+'"/>').join('')+'</'+kind+'>'
}
function burst(container,count,from,tone=0){
 if(reduce()||!container.animate)return
 times(count,i=>{
  const petal=document.createElement('i')
  petal.className='ng-petal'; petal.ariaHidden='true'
  petal.style.setProperty('--ng-tint',tone===1?'#d79e44':['#fbce70','#a0d8a3','#fff0cc','#ffab42'][i%4])
  petal.style.top=from+'%'; container.append(petal)
  const a=i*2.39996, x=Math.sin(a)*(60+Math.random()*85),y=-48-Math.random()*98
  const t=700+Math.random()*460
  const done=petal.animate([
   {opacity:0,transform:'translate(0px,0px) scale(.3)'},
   {opacity:1,offset:.38,transform:'translate('+x*.65+'px,'+y+'px) rotateZ('+i*34+'deg) rotateX(32deg)'},
   {opacity:0,transform:'translate('+x+'px,'+(56+Math.sin(a)*80)+'px) rotateZ('+(i*34+170)+'deg) rotateY(68deg)'}
  ],{duration:t,easing:'cubic-bezier(.21,.55,.47,.98)'})
  done.onfinish=done.oncancel=()=>petal.remove()
  return ''
 })
}

// Hand-drawn citrus tree. Separate growth rings support replay without remounting the SVG.
function orchard(){
 const colors=['092d1c 236746 528446','174831 4d8647 9fb757','144232 247852 69a05d','43602c 87a345 d6cf69','082d23 115739 497d40']
 const leaf=colors.map((c,i)=>grad('la'+i,c)+grad('lb'+i,c,'x1="0" x2=".55" y1=".65" y2="0"')+
  '<g id="ng-leaf'+i+'"><path d="M0 0Q-7 -27 16 -37Q29 -42 34 -52C35 -26 32 -2 0 0Z" fill="url(#ng-la'+i+')"/>'+
  '<path d="M0 0Q21 -12 34 -52Q29 -42 16 -37Q-7 -27 0 0" fill="url(#ng-lb'+i+')"/>'+
  '<path d="M-1 2Q19 -10 33 -50M12 -11L9 -24M15 -15L25 -18M22 -24L20 -34" fill="none" stroke="#dae098" stroke-opacity=".56" stroke-width=".85"/></g>').join('')
 const defs=leaf+grad('dawn','c8d6be f4e4b9 fef0d9','x1=".2" x2=".7" y1="0" y2=".84"')+
 grad('mount','9caa7a 647854 244f40')+grad('near','65783c 183f2d 082d23')+
 grad('table','fffcdd d3c5a1 b3a681')+grad('pot','928059 e8d6ac fff5cd d9ceae 958869 645f4d','x1="0" x2="1" y1="0" y2=".1"')+
 grad('potlip','a79566 fffce0 ffefc7 ccb78e 807553','x1="0" x2="1" y1="0" y2="0"')+
 grad('stalk','524325 b1813c 3b4a26 143c2b')+
 grad('citrus','ffe263 fab328 e87c11 b94d0b','cx=".32" cy=".27" r=".78"','radialGradient')+
 grad('petal','daa445 fff4c8 fffdf4','cx=".5" cy=".95" r=".72"','radialGradient')+
 '<g id="ng-flor">'+times(5,j=>'<path transform="rotate('+j*72+')" fill="url(#ng-petal)" stroke="#e4d9aa" stroke-width=".55" d="M0 0C-3 -1 -12 -15 -4 -18Q5 -20 7 -13Q7 -6 0 0Z"/>')+
 '<circle r="4" fill="#fba82f"/>'+times(7,j=>'<circle transform="rotate('+j*51+')" cx="0" cy="5" r="1.1" fill="#efd05e"/>')+
 '</g><g id="ng-orange"><path d="M-4 0C-41 0 -33 53 -1 54C33 54 37 1 6 0Q0 2 -4 0Z" fill="url(#ng-citrus)"/>'+
 '<path d="M-22 19Q-19 9 -10 7" fill="none" stroke="#fff0a2" stroke-opacity=".68" stroke-width="2.7" stroke-linecap="round"/>'+
 '<path d="M-5 1L-11 4L-2 4L0 8L4 3L10 4L4 0L1 -9L-2 -9Z" fill="#2b653b"/>'+
 times(14,i=>'<circle cx="'+(Math.sin(i*3.5)*19).toFixed(1)+'" cy="'+(26+Math.cos(i*4.3)*17).toFixed(1)+'" r=".8" fill="#922f07" opacity=".2"/>')+'</g>'+
 '<g id="ng-sprig"><path fill="none" stroke="#636833" stroke-width="2" d="M0 0Q-6 -36 20 -73"/>'+
 use('leaf4',0,-2,-92,.83,.61)+use('leaf2',0,-6,40,.77)+use('leaf0',3,-21,-63,.75)+use('leaf1',4,-31,25,.81,.59)+use('leaf2',10,-43,-38,.79,.77)+use('leaf3',15,-59,8,.64,.47)+'</g>'+
 '<g id="ng-cypress"><path d="M-5 0Q-16 -53 0 -93Q17 -48 5 0Z" fill="#21462b"/><path d="M-5 0Q-16 -53 0 -93Q-4 -48 -5 0Z" fill="#747e41"/></g>'
 const far='<rect x="0" y="0" width="560" height="540" fill="url(#ng-dawn)"/>'+
 '<circle cx="185" cy="140" r="81" fill="#fff6d2" opacity=".92"/><circle cx="185" cy="140" r="94" fill="none" stroke="#fff7e1" stroke-width="1.2" opacity=".75"/>'+
 '<path fill="#d4c197" d="M0 214Q54 191 158 235T388 215T560 167V494H0Z"/>'+
 '<path fill="#a9af84" d="M0 259C101 240 148 308 245 276S428 190 560 234V464H0Z"/>'+
 '<path fill="#f8e5c3" d="M0 296Q157 247 292 299T560 295V413H0Z"/>'+
 '<path fill="url(#ng-mount)" d="M0 253C173 238 231 387 426 368L560 345V452H0Z"/>'+
 '<g fill="none" stroke="#faf1ce" stroke-width="1.3" opacity=".4">'+times(10,i=>'<path d="M0 '+(272+i*13)+'Q'+(117-i*5)+' '+(268+i*14)+' 255 370"/>')+'</g>'+
 '<path fill="#758354" d="M560 253C442 248 342 302 266 356Q356 350 412 407L560 389Z"/>'+
 '<g fill="none" stroke="#faf1ce" stroke-width="1.4" opacity=".48">'+times(9,i=>'<path d="M560 '+(260+i*11)+'Q409 '+(255+i*14)+' 292 357"/>')+'</g>'+
 '<g opacity=".86">'+use('cypress',92,323,0,.78)+use('cypress',72,329,3,1.2)+use('cypress',459,336,-4,1.14)+use('cypress',486,338,-2,.82)+use('cypress',415,364,3,.67)+'</g>'+
 '<path fill="url(#ng-near)" d="M0 290Q83 310 135 364Q215 322 337 376Q474 309 560 292V524H0Z"/>'+
 '<path fill="#295037" d="M0 330Q198 427 387 387Q518 335 560 337V490H0Z"/>'+
 '<g opacity=".73">'+times(14,i=>use('sprig',i*43,427+(i%3)*21,-15+i%7*6,.48+i%3*.12))+'</g>'+
 '<path fill="none" stroke="#fff5d8" stroke-width="1.1" d="M21 451V198C21 -49 539 -49 539 198V451" opacity=".72"/>'
 const plinth='<path d="M-45 495C69 409 410 415 623 486V580H-45Z" fill="url(#ng-table)"/>'+
 '<path d="M-20 483Q220 553 600 483V550H-20Z" fill="#e6d8b9"/>'+
 '<path d="M-8 485Q242 551 575 489" fill="none" stroke="#fff1cc" stroke-width="4"/>'+
 '<ellipse cx="302" cy="462" rx="128" ry="18" fill="#513f22" opacity=".14"/><ellipse cx="292" cy="461" rx="83" ry="10" opacity=".37" fill="#534825"/>'+
 '<path d="M188 364C192 398 207 446 225 459Q280 478 335 459C352 444 369 398 372 364Z" fill="url(#ng-pot)"/>'+
 times(17,i=>'<path d="M'+(197+i*10)+' 380L'+(230+i*6)+' 456" stroke="#514730" stroke-width="1.7" stroke-opacity=".21" fill="none"/>')+
 '<path d="M187 363Q280 393 373 363L369 383Q284 413 191 383Z" fill="#4f3113" opacity=".23"/>'+
 '<path d="M181 356H379L375 374Q280 401 185 374Z" fill="url(#ng-potlip)"/>'+
 '<path d="M184 367Q278 394 376 367" fill="none" stroke="#99783f" stroke-width="2.4"/>'+
 '<ellipse cx="280" cy="357" rx="99" ry="17" fill="#fff0c5"/><ellipse cx="280" cy="357" rx="89" ry="12.5" fill="#715139"/><ellipse cx="280" cy="360" rx="84" ry="9" fill="#513520"/>'
 const sprout=use('leaf1',279,286,-85,1.78,1.37)+use('leaf2',280,284,36,1.43)+use('leaf3',282,267,-44,1,1.12)+
 '<path d="M275 359Q288 307 271 230Q289 285 284 359Z" fill="#507944"/>'+use('leaf0',282,313,-127,1,.66)
 const sapling='<path fill="url(#ng-stalk)" d="M267 362C287 313 269 274 273 214Q277 185 261 131C284 166 279 210 281 244Q293 334 295 362ZM282 273Q221 262 177 187Q230 252 282 259ZM279 238Q359 210 375 145Q379 205 279 248Z"/>'+
 '<path d="M274 360Q289 315 275 255L274 222" fill="none" stroke="#d49a4e" stroke-width="2"/>'+
 use('sprig',277,283,-66,1.05)+use('sprig',277,270,43,.84)+use('sprig',225,244,-76,.93)+use('sprig',203,220,-33,.92)+use('sprig',198,215,-95,.8)+
 use('sprig',276,234,27,1.06)+use('sprig',275,197,-37,1.02)+use('sprig',274,176,8,.9)+use('sprig',321,221,56,.95)+use('sprig',348,203,14,.95)+
 use('sprig',309,224,89,.92)+use('sprig',279,228,-83,1)+use('sprig',273,178,-87,.79)
 const mature='<path fill="url(#ng-stalk)" d="M277 317C265 226 138 353 99 224C142 318 236 217 281 298Q327 237 405 263Q433 255 455 208Q439 286 387 275Q301 263 277 317ZM270 205C249 148 155 217 118 150Q161 197 235 126L257 101Q245 143 204 166Q252 164 270 205ZM287 227Q297 168 317 82Q307 174 319 160Q354 110 427 132Q317 124 287 227Z"/>'+
 [[149,287,-111,1.02],[171,277,-70,1],[114,259,-40,.9],[162,231,-145,.81],[131,204,-57,.81],[174,183,-81,1],[174,180,-29,.91],[202,172,-13,1],[234,124,-19,.84],[271,143,-23,.85],[310,132,17,.78],[313,149,-44,.85],[331,138,42,.86],[366,133,4,.84],[379,141,71,.81],[417,203,22,.84],[426,251,29,.9],[398,250,77,.89],[396,278,120,.88],[344,260,41,.96],[330,273,90,.85],[238,256,-110,.91],[328,179,66,.77]].map(v=>use('sprig',...v)).join('')
 const fruit=[[130,185,-11,.81],[217,135,11,.91],[346,100,-18,.82],[394,192,10,.95],[288,188,-9,.98],[182,249,-4,.99],[365,248,-9,.8]].map(([x,y,r,s])=>
 '<g transform="translate('+x+' '+y+')"><g class="ng-fruit">'+use('orange',0,0,r,s)+use('leaf2',0,-2,76,.6,.38)+'</g></g>').join('')
 const bloom=[[135,145,1],[253,111,.78],[191,198,.97],[113,232,.75],[325,186,.75],[393,147,.95],[426,244,.88],[313,247,.76],[332,68,.75],[224,257,.85],[258,167,.69],[298,131,.67],[154,256,.72],[352,220,.68],[373,175,.83],[265,246,.7],[184,130,.68],[450,195,.63],[240,89,.63],[354,300,.86],[213,295,.55]].map(([x,y,s],i)=>
 '<g transform="translate('+x+' '+y+')"><g class="ng-flower" style="--ng-lag:'+(i%7)*42+'ms">'+use('flor',0,0,i*17,s)+'</g></g>').join('')
 return '<svg aria-hidden="true" class="ng-orchard" viewBox="0 0 560 540" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMax meet"><defs>'+defs+'</defs>'+far+plinth+
 '<g class="ng-sprout"><ellipse cx="282" cy="357" rx="23" ry="9" fill="#b49554"/>'+sprout+'</g>'+
 '<g class="ng-mature">'+mature+'</g><g class="ng-sapling">'+sapling+'</g><g class="ng-fruiting">'+fruit+bloom+'</g>'+
 '<g class="ng-bough">'+use('sprig',6,550,34,1.73)+use('sprig',-24,532,57,2.1)+use('sprig',564,535,-69,1.88)+use('sprig',582,501,-29,1.79)+use('flor',100,477,-19,1.36)+use('flor',42,433,16,.87)+use('flor',509,458,31,1.54)+
 '<g class="ng-extra"><ellipse cx="408" cy="465" rx="47" ry="7" fill="#5e4125" opacity=".38"/>'+use('orange',406,402,19,1.2)+use('leaf1',405,401,-114,.86,.54)+use('flor',371,465,-9,.9)+'</g></g></svg>'
}


function buildGrowth(){
 const stages=[
  ['أوّل طلب','بتختاري منتج وبتحدّدي ربحك. بتراجعي السعر والكمية مع زبونتك قبل إرسال أول طلب.','basket','إضافة سريعة','1'],
  ['مسوّقة نشطة','بتتابعي طلباتك من التسجيل للتسليم. بتراجعي أرباحك وبتحدّدي هدفك الجاي.','orders','طلباتي','2'],
  ['ترقية معتمدة','بعد اعتماد ترقيتك، بتلاقي «فريقي» بتطبيق المشرفة مع كل أدوات البيع اللي بتعرفيها.','team','فريقي','3'],
  ['مشرفة فريق','بتفتحي طلبات الدعم، بتساعدي كل مسوّقة حسب حاجتها وبتتابعي تقدّم فريقك.','assist','طلبات دعم الفريق','4']
 ]
 growth.innerHTML='<div class="nc-wrap ng-path"><div class="ng-top"><div class="ng-kicker">'+icon('leaf')+'مسارك مع ناتشر كير</div><h2 id="ng-path-title">من بذرة لفريق كامل</h2></div>'+
  '<div class="ng-canvas" data-stage="0">'+orchard()+'</div>'+
  '<div class="ng-details"><div class="ng-steps" aria-label="مراحل التطوّر" role="group">'+stages.map(([name,,,,number],i)=>
  '<button type="button" class="ng-node" data-stage="'+i+'" aria-label="المرحلة '+number+'، '+name+'" aria-pressed="'+!i+'"><span dir="ltr">0'+number+'</span><b>'+name+'</b></button>').join('')+'</div>'+
  '<div class="ng-stepdetail"><h3 class="ng-position"></h3><p class="ng-desc"></p><button type="button" class="ng-view">'+icon('phone')+'<span></span>'+icon('left')+'</button></div>'+
  '<p class="ng-note">'+icon('info')+'<span>الترقية بتعتمد على شروط الشركة وموافقة الإدارة.</span></p></div></div>'
 growth.setAttribute('aria-labelledby','ng-path-title')
 const art=q(growth,'.ng-canvas'),detail=q(growth,'.ng-stepdetail'),steps=qa(growth,'.ng-node')
 const show=q(growth,'.ng-view'),position=q(growth,'.ng-position'),desc=q(growth,'.ng-desc'),icons=q(growth,'.ng-steps')
 let current=-1,manual=false,visible=false,raf=0
 function stage(i,byHand=false){
  if(byHand)manual=true
  if(current===i||!stages[i])return
  const dir=current<=i?1:-1
  const start=current===-1
  current=i
  art.dataset.stage=String(i)
  position.textContent=stages[i][0];desc.textContent=stages[i][1]
  q(show,'span').textContent='شاهدي «'+stages[i][3]+'»'
  if(byHand){ NC.track('growth'); NC.fx(i===3?'goal':'swipe') }
  icons.style.setProperty('--ng-progress',(i/3*100)+'%')
  steps.forEach((b,j)=>{b.setAttribute('aria-pressed',String(j===i));b.classList.toggle('ng-visited',i>j)})
  if(!start){
   animate(detail,[{opacity:.3,transform:'translateX('+dir*-22+'px)'},{opacity:1,transform:'none'}],470)
   animate(q(steps[i],'span'),[{transform:'scale(.75)'},{transform:'scale(1.1)',offset:.66},{transform:'scale(1)'}],460)
  }
 }
 function enlarge(){
  manual=true
  const body='<div class="ng-stage-preview"><div class="ng-preview-title"><p class="ng-what"></p><button type="button" class="ng-zoom" aria-pressed="false">'+icon('expand')+' <span>تكبير</span></button></div><div class="ng-preview-shell"><img class="ng-slide" alt=""><div class="ng-photo-wait" role="status" hidden>'+NC.logo(44,'loading')+'<p>عم نجهّز اللقطة…</p></div><div class="ng-image-failed" hidden><p>ما قدرنا نفتح اللقطة.</p><button type="button" class="nc-secondary ng-retry">'+icon('refresh')+' حاولي مرّة تانية</button></div></div><p>لقطة من الواجهة ببيانات تجريبية</p></div>'
  const foot='<div class="ng-pagers"><button type="button" data-move="-1">'+icon('right')+' السابقة</button><bdi></bdi><button type="button" data-move="1">التالية '+icon('left')+'</button></div>'
  const dialog=NC.modal({title:stages[current][0],body,footer:foot,width:480,className:'ng-preview'})
  const shot=q(dialog,'.ng-slide'),error=q(dialog,'.ng-image-failed'),waiting=q(dialog,'.ng-photo-wait')
  const zoom=q(dialog,'.ng-zoom'),screen=q(dialog,'.ng-preview-shell')
  function toggleZoom(){
   const expanded=screen.classList.toggle('ng-zoomed')
   q(zoom,'span').textContent=expanded?'تصغير':'تكبير'
   zoom.setAttribute('aria-pressed',String(expanded))
   animate(shot,[{transform:'scale(.94)'},{transform:'scale(1)'}])
  }
  zoom.addEventListener('click',toggleZoom)
  shot.addEventListener('click',toggleZoom)
  const update=()=>{
   q(dialog,'.nc-body').scrollTop=0
   q(dialog,'.nc-title').textContent=stages[current][0]
   q(dialog,'.ng-what').textContent=stages[current][3]
   q(dialog,'.ng-pagers bdi').textContent=(current+1)+' / 4'
   error.hidden=true;shot.hidden=false;zoom.disabled=true
   waiting.hidden=false;screen.setAttribute('aria-busy','true')
   shot.onerror=()=>{
    shot.hidden=true;waiting.hidden=true;error.hidden=false;screen.setAttribute('aria-busy','false')
   }
   shot.onload=()=>{
    waiting.hidden=true;zoom.disabled=false;screen.setAttribute('aria-busy','false')
    animate(shot,[{opacity:.25,transform:'scale(.96)'},{opacity:1,transform:'none'}])
   }
   shot.alt=stages[current][3]+' ببيانات تجريبية'
   shot.src=NC.shot(stages[current][2])
  }
  q(dialog,'.ng-retry').addEventListener('click',update)
  update()
  qa(dialog,'[data-move]').forEach(b=>b.addEventListener('click',()=>{
   stage((current+Number(b.dataset.move)+4)%4,true);update()
  }))
 }
 // The branches lean on their own layer, and only when there is something new to show.
 let sway=0,rise=0
 function lean(x,y){
  if(x===sway&&y===rise)return
  sway=x;rise=y
  const bough=q(art,'.ng-bough')
  if(bough)bough.style.transform='translate('+x+'px,'+y+'px)'
 }
 function frame(){
  raf=0
  if(!visible||reduce())return
  const r=growth.getBoundingClientRect()
  const t=clamp((innerHeight-r.top)/(r.height+innerHeight),0,1)
  if(!manual)stage(t<.35?0:t<.48?1:t<.62?2:3)
  lean(sway,Math.round((t-.5)*16))
 }
 const refresh=()=>{if(visible&&!raf)raf=requestAnimationFrame(frame)}
 steps.forEach((b,i)=>{
  b.addEventListener('click',()=>stage(i,true))
  b.addEventListener('keydown',ev=>{
   const target=({ArrowLeft:(i+1)%4,ArrowRight:(i+3)%4,Home:0,End:3})[ev.key]
   if(target!==undefined){ev.preventDefault();steps[target].focus();stage(target,true)}
  })
 })
 show.addEventListener('click',()=>{NC.track('growth');NC.fx('pop');enlarge()})
 art.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||reduce())return
  const bounds=art.getBoundingClientRect()
  const shift=((e.clientX-bounds.left)/bounds.width-.5)*12
  lean(+shift.toFixed(1),rise)
 })
 art.addEventListener('pointerleave',()=>lean(0,rise))
 stage(0)
 if('IntersectionObserver' in window)new IntersectionObserver(entries=>{
  visible=entries[0].isIntersecting;refresh()
 },{rootMargin:'40px'}).observe(growth)
 window.addEventListener('scroll',refresh,{passive:true})
 window.addEventListener('resize',refresh,{passive:true})
}

const brass='8b4917 f8ce72 fff4c4 e9a238 f7d896 b3691b 714115'
const groups=new Intl.NumberFormat('en-US',{maximumFractionDigits:2})
const fmt=x=>groups.format(x)
const money=cents=>'<bdi dir="ltr">'+fmt(cents/100)+'</bdi> ل.س'
const defaults=[5,200000,25]
const fields=[
 ['عدد القطع باليوم','قطعة',0,100,1,1],
 ['متوسّط ربح القطعة','ل.س',0,1000000,1,100],
 ['أيّام العمل بالشهر','يوم',1,31,1,1]
]
const numeric=(text,index)=>{
 const l=text.trim().replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-1776)
  .replace(/٫/g,'.').replace(/[٬،]/g,',')
 if(!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(l))return null
 const clean=l.replaceAll(',','')
 if(index!==1&&clean.includes('.'))return null
 const [whole,frac='']=clean.split('.'),v=(+whole)*fields[index][5]+Number(frac.padEnd(2,'0'))
 return validValue(v,index)?v:null
}
const validValue=(v,i)=>Number.isSafeInteger(v)&&v>=fields[i][2]*fields[i][5]&&v<=fields[i][3]*fields[i][5]
const total=([count,profit,days])=>count*profit*days
const label=values=>fmt(values[0])+' قطعة باليوم × '+money(values[1])+' × '+fmt(values[2])+' يوم'
function coinArt(){
 return '<svg viewBox="0 0 144 126" aria-hidden="true"><defs>'+
 grad('coin',brass,'x1=".1" y1="0" x2=".93" y2=".22"')+grad('edge','9d5518 fbf6b2 f59c28 a5600e ffca57 c07120','x1="0" y1="0" x2="1" y2=".03"')+
 '<g id="ng-coin"><path d="M-36 0Q-17 -11 36 0V10C29 24 -32 24 -36 10Z" fill="url(#ng-edge)" stroke="#a7651a" stroke-width=".65"/>'+
 '<ellipse cx="0" cy="0" rx="36" ry="11" fill="url(#ng-coin)" stroke="#ffecb2"/>'+
 '<ellipse cx="0" cy="0" rx="30" ry="8" fill="none" stroke="#a3620a" stroke-width="1"/></g></defs>'+
 '<ellipse fill="#082812" opacity=".45" cx="76" cy="112" rx="65" ry="8"/>'+
 times(6,i=>use('coin',87+i%2*2,91-11*i,-1+i%3))+
 '<g class="ng-cash"><g transform="translate(47 82) rotate(-16)"><circle cx="0" cy="1" r="35" fill="url(#ng-edge)" stroke="#633613" stroke-width="2"/><circle cx="2" cy="-2" r="34" stroke="#fff2bb" fill="url(#ng-coin)"/><circle cx="2" cy="-2" r="29" stroke="#ae610d" fill="#fff1b7" stroke-width="1.8"/><image href="assets/logo.webp" x="-23" y="-27" width="50" height="50"/></g></g></svg>'
}
function wheelArt(){
 const wedges=[['نقاط','star'],['رصيد','wallet'],['هدية','gift'],['توصيل','truck'],['خصم','bag'],['نقاط','star'],['هدية','gift'],['خصم','bag']]
 return '<div class="ng-wheel-scene"><div class="ng-ring"><svg aria-hidden="true" class="ng-dial" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs>'+
 grad('rim','63321b e69f40 ffe096 fff8da db8d2a fde09a 945719 ffdb75 e6ac4b')+
 grad('bevel',brass)+grad('slate','388463 16624b 094234','x1="0" y1="0" x2="0" y2="1"')+
 grad('pearl','f4cb7a fff7d6 fff1ce','x1=".3" y1="0" x2=".7" y2="1"')+
 grad('glass','ffffff ffffff e0edcd','x1=".5" y1="0" x2=".6" y2="1"')+
 '</defs><circle cx="200" cy="200" r="193" fill="#5e3b1a"/><circle cx="200" cy="197" r="193" fill="url(#ng-rim)" stroke="#f8cb7a"/>'+
 '<circle cx="200" cy="197" r="187" fill="none" stroke="#a96f27" stroke-width="1.5"/>'+
 '<circle cx="200" cy="197" r="177" fill="#c88d3f" stroke="#fffae0" stroke-width="1.7"/>'+
 '<g class="ng-rotor">'+times(8,i=>{
  const [title,id]=wedges[i],tone=i%2===0?'#ffedb0':'#0d4931'
  return '<g transform="rotate('+(i*45)+' 200 197)"><path d="M200 197L133.1 35.3A175 175 0 0 1 266.9 35.3Z" fill="url(#ng-'+(i%2===0?'slate':'pearl')+')" stroke="#c69a4a" stroke-width=".95"/>'+
  '<g transform="translate(181.5 48)" color="'+tone+'">'+icon(id).replace('<svg ','<svg width="37" height="37" ').replace('class="nc-icon"','class="ng-prize-icon"')+'</g>'+
  '<text x="200" y="115" fill="'+tone+'" font-weight="700" font-size="20" text-anchor="middle">'+title+'</text>'+
  '<circle cx="200" cy="137" r="2.3" fill="'+tone+'"/></g>'
 })+times(24,i=>'<circle cx="200" cy="15" r="'+(i%3===0?3.1:1.65)+'" fill="#fff7ca" stroke="#a8742b" stroke-width=".65" transform="rotate('+(i*15+7.5)+' 200 197)"/>')+
 '</g><circle cx="200" cy="200" r="55.3" fill="#503211" stroke="#88560d" stroke-width="1.5"/>'+
 '<circle cx="200" cy="196" r="55" fill="url(#ng-bevel)" stroke="#fff2bf" stroke-width="1.5"/>'+
 '<circle cx="200" cy="196" r="46.4" fill="url(#ng-glass)" stroke="#a0681f" stroke-width="2"/>'+
 '<g class="ng-pointer"><path d="M183 12Q200 -6 217 12L204 46Q200 51 196 46Z" fill="#3b230d" opacity=".6"/><path d="M184 10Q200 -7 216 10L203 42Q200 47 197 42Z" fill="url(#ng-rim)" stroke="#fbf0c1" stroke-width="1.9"/>'+
 '<circle cx="200" cy="14" r="6.5" fill="#155331" stroke="#ffefb5" stroke-width="2"/></g></svg>'+
 '<button class="ng-seal" type="button" tabindex="-1" aria-label="دوران تجريبي لقرص الجوائز"><img width="80" height="80" loading="lazy" src="assets/logo.webp" alt=""></button></div></div>'
}

const toolTabs=[['dream','target','هدفي'],['ng-calc','wallet','ربحي'],['ng-wheel','gift','الجوائز']]
let openTool
const showTool=id=>{
 openTool(id)
 tools.scrollIntoView({block:'start',behavior:reduce()?'instant':'smooth'})
}

function buildTools(){
 tools.setAttribute('aria-label','حاسبة حلمك والأرباح وقرص الجوائز')
 tools.innerHTML='<div class="nc-wrap ng-switch"><div class="ng-tabs" role="tablist" aria-label="أدوات الأرباح"><i aria-hidden="true"></i>'+toolTabs.map(([id,name,title])=>
   '<button type="button" role="tab" id="ng-tab-'+id+'" aria-controls="'+id+'">'+icon(name)+'<span>'+title+'</span></button>').join('')+'</div></div>'+
  '<div class="nc-wrap ng-tools"><section class="ng-plan" id="ng-calc" role="tabpanel" aria-labelledby="ng-tab-ng-calc">'+
  '<h2>قدّيش ممكن تربحي؟</h2>'+
  '<div class="ng-summary"><div><p>ربح الشهر التقديري</p><div class="ng-number"><bdi dir="ltr" class="ng-total"></bdi><span>ل.س</span></div><p class="ng-day"></p><output aria-live="polite" class="ng-reader"></output></div><div class="ng-coins">'+coinArt()+'</div></div>'+
  '<div class="ng-inputs">'+fields.map(([name,unit,min,max,step,scale],i)=>
   '<div class="ng-field"><div class="ng-field-title"><label for="ng-value-'+i+'">'+name+'</label>'+
   '<div class="ng-val"><input id="ng-value-'+i+'" inputmode="'+(i===1?'decimal':'numeric')+'" dir="ltr" autocomplete="off" maxlength="16" aria-describedby="ng-limit-'+i+' ng-error-'+i+'"/><span>'+unit+'</span></div></div>'+
   '<input type="range" dir="rtl" min="'+min+'" max="'+max+'" step="'+step+'" class="ng-range" aria-label="'+name+'، شريط الضبط">'+
   '<span class="ng-reader" id="ng-limit-'+i+'">من '+min+' حتى '+fmt(max)+' '+unit+'</span>'+
   '<p role="alert" id="ng-error-'+i+'" class="ng-error" hidden></p></div>'
  ).join('')+'</div>'+
  '<div class="ng-edit-status" hidden><span></span><button type="button" class="ng-cancel">إلغاء التعديل</button></div>'+
  '<div class="ng-actions"><button type="button" class="ng-save nc-primary">'+icon('save')+' <span>احفظي الخطة</span></button>'+
  '<button class="ng-open nc-secondary" type="button">'+icon('chart')+' <span>قارني الخطط</span></button></div>'+
  '<details class="ng-fine"><summary>الأرقام تقريبية. كيف حسبناها؟ '+icon('down')+'</summary><p class="ng-equation"></p>'+
  '<p>منفترض إن كل القطع تسلّمت. المرتجعات والمصاريف وتغيّر الطلب ممكن يغيّروا الربح، وما في دخل مضمون.</p></details>'+
  '<button type="button" class="ngd-reverse">'+icon('target')+' جرّبي هالربح بحاسبة حلمك '+icon('arrow')+'</button>'+
  '</section><section class="ng-play" id="ng-wheel" role="tabpanel" aria-labelledby="ng-tab-ng-wheel">'+
  '<div class="ng-fan" aria-hidden="true"></div><div class="ng-plus"><bdi>NatureCare Plus</bdi></div><h2>جرّبي قرص الجوائز</h2>'+
  wheelArt()+'<div class="ng-win" role="status" aria-live="polite"><span>لفّي القرص بإصبعك، أو اضغطي الزر</span></div>'+
  '<button type="button" class="ng-draw">'+icon('refresh')+' <span>لفّي القرص</span></button>'+
  '<p class="ng-disclaimer">تجربة للتسلية، ما بتنضاف أي جائزة لحسابك.</p></section></div>'
 setupCalculator()
 setupWheel()
 buildDream()
 setupTabs()
}

// One tool at a time. Every shortcut into this section opens its own tab first.
function setupTabs(){
 const strip=q(tools,'.ng-tabs'),tabs=qa(strip,'[role="tab"]'),pair=q(tools,'.ng-tools')
 const panels=toolTabs.map(([id])=>document.getElementById(id))
 openTool=id=>{
  const at=panels.findIndex(panel=>panel.id===id),fresh=panels[at].hidden
  panels.forEach((panel,i)=>{
   panel.hidden=i!==at
   tabs[i].setAttribute('aria-selected',String(i===at))
   tabs[i].tabIndex=i===at?0:-1
  })
  pair.hidden=!pair.contains(panels[at])
  strip.style.setProperty('--ng-at',at)
  if(fresh)animate(panels[at],[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],240)
 }
 strip.addEventListener('click',e=>{
  const tab=e.target.closest('[role="tab"]')
  if(tab)openTool(tab.getAttribute('aria-controls'))
 })
 strip.addEventListener('keydown',e=>{
  const from=tabs.indexOf(e.target),to={ArrowLeft:from+1,ArrowRight:from-1,Home:0,End:tabs.length-1}[e.key]
  if(from<0||to===undefined)return
  e.preventDefault()
  const tab=tabs[(to+tabs.length)%tabs.length]
  openTool(tab.getAttribute('aria-controls'));tab.focus({preventScroll:true})
 })
 openTool('dream')
}

function setupWheel(){
 const panel=q(tools,'.ng-play'),dial=q(panel,'.ng-rotor'),needle=q(panel,'.ng-pointer')
 const button=q(panel,'.ng-draw'),seal=q(panel,'.ng-seal'),status=q(panel,'.ng-win')
 const labels=['50 نقطة','رصيد 500 ل.س','منتج هديّة','توصيل مجّاني','خصم 10٪','20 نقطة','هديّة عناية','خصم 5٪']
 const ring=q(panel,'.ng-ring'),WEDGE=360/labels.length
 // Degrees per millisecond. Below FLICK a release only settles; FADE is how the wheel loses speed.
 const FLICK=.13,FASTEST=2.4,FADE=2.6
 let angle=0,run=null,hold=null,ticked=0
 // Integrate a linear acceleration, short cruise and quadratic deceleration to the chosen wedge.
 function angularProgress(t){
  const accel=.16,coast=.37,brake=1-coast
  const distance=coast-accel/2+brake/3
  return (t<accel?t*t/(2*accel):t<coast?t-accel/2:coast-accel/2+brake/3*(1-((1-t)/brake)**3))/distance
 }
 const fade=k=>1-(1-k)**FADE
 const wedgeAt=a=>Math.floor((a+WEDGE/2)/WEDGE)
 function rotate(next){
  const crossed=wedgeAt(next)!==wedgeAt(angle),way=next>angle?-1:1,now=performance.now()
  angle=next
  dial.setAttribute('transform','rotate('+angle.toFixed(3)+' 200 197)')
  // The needle bends the way the wedges push it. At full speed it cannot follow every one.
  if(crossed&&!reduce()&&now-ticked>70){
   ticked=now
   animate(needle,[{transform:'rotate(0)'},{transform:'rotate('+way*10+'deg)'},{transform:'rotate(0)'}],105)
  }
 }
 const say=text=>{status.innerHTML='<span>'+text+'</span>'}
 function turning(on){
  panel.classList.toggle('ng-spinning',on)
  for(const el of [button,seal])on?el.setAttribute('aria-disabled','true'):el.removeAttribute('aria-disabled')
  if(!on)return
  q(button,'span').textContent='لحظة…'
  say('عم يدور القرص…')
  status.insertAdjacentHTML('beforeend','<button type="button" class="ng-skip">تخطّي الحركة</button>')
  q(status,'.ng-skip').addEventListener('click',()=>{
   if(run)run.skipped=true
   button.focus({preventScroll:true})
  },{once:true})
 }
 function unpick(){q(dial,'.ng-picked')?.classList.remove('ng-picked')}
 // prize: the trip ends with an example result. Without it the wheel only comes to rest.
 function start(turn,duration,ease,prize){
  if(run)cancelAnimationFrame(run.frame)
  unpick()
  const t0=performance.now()
  run={from:angle,turn,duration,ease,prize,t0,skipped:false}
  if(prize)turning(true)
  frame(t0)
 }
 function frame(t){
  const k=run.skipped||reduce()||document.hidden?1:clamp((t-run.t0)/run.duration,0,1)
  rotate(run.from+run.turn*run.ease(k))
  if(k<1){run.frame=requestAnimationFrame(frame);return}
  const {prize,skipped}=run
  run=null
  if(prize)land(skipped)
 }
 function land(skipped){
  const stop=((-Math.round(angle/WEDGE))%labels.length+labels.length)%labels.length
  rotate((360-stop*WEDGE)%360)
  dial.children[stop].classList.add('ng-picked')
  turning(false)
  q(button,'span').textContent='جرّبي مرّة تانية'
  status.innerHTML='<span>نتيجة تجريبية</span> <strong>'+labels[stop]+'</strong>'
  if(document.hidden)return
  NC.fx('done')
  if(skipped)return
  burst(q(panel,'.ng-wheel-scene'),18,55)
  animate(status,[{opacity:.1,transform:'translateY(12px)'},{opacity:1,transform:'none'}])
 }
 function spin(){
  if(hold||run?.prize)return
  const stop=Math.floor(Math.random()*labels.length)
  NC.track('spin')
  animate(seal,[{transform:'scale(1)'},{transform:'scale(.83)'},{transform:'scale(1)'}],450)
  start(4*360+((360-stop*WEDGE-angle)%360+360)%360,3920,angularProgress,true)
 }
 // The speed and direction of the finger decide the trip. Only its length bends, to end on a wedge.
 function fling(speed){
  const v=clamp(speed,-FASTEST,FASTEST),free=v*(900+1500*Math.abs(v))/FADE
  const turn=Math.round((angle+free)/WEDGE)*WEDGE-angle
  NC.track('spin')
  start(turn,FADE*turn/v,fade,true)
 }
 const settle=prize=>start(Math.round(angle/WEDGE)*WEDGE-angle,260,fade,prize)
 button.addEventListener('click',spin);seal.addEventListener('click',spin)
 // The wedge under the finger stays under it, and a turning wheel stops where it is caught.
 // Pan-y leaves vertical scrolling to the page: a drag that starts upwards never reaches the wheel.
 ring.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||hold||e.target.closest('.ng-seal'))return
  const box=q(ring,'.ng-dial').getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height*197/400
  hold={id:e.pointerId,x,y,hub:box.width*.16,to:Math.atan2(e.clientY-y,e.clientX-x),moved:0,trail:[[e.timeStamp,angle]],caught:run?.prize?run:null,at:performance.now()}
  if(run){cancelAnimationFrame(run.frame);run=null}
  ring.setPointerCapture(e.pointerId)
 })
 ring.addEventListener('pointermove',e=>{
  if(hold?.id!==e.pointerId)return
  const dx=e.clientX-hold.x,dy=e.clientY-hold.y,to=Math.atan2(dy,dx)
  // Next to the hub a hair of movement is a wide angle, so the hold loosens there.
  const step=Math.atan2(Math.sin(to-hold.to),Math.cos(to-hold.to))*180/Math.PI*Math.min(1,Math.hypot(dx,dy)/hold.hub)
  hold.to=to;hold.moved+=Math.abs(step)
  rotate(angle+step)
  hold.trail.push([e.timeStamp,angle])
 })
 function release(e){
  if(hold?.id!==e.pointerId)return
  const {caught,moved,trail,at}=hold
  hold=null
  // The touch turned out to be a page scroll: the wheel goes back to what it was doing.
  if(e.type!=='pointerup'&&moved<WEDGE/2){
   rotate(trail[0][1])
   if(!caught)return
   run=caught;run.t0+=performance.now()-at
   run.frame=requestAnimationFrame(frame)
   return
  }
  const first=trail.find(([t])=>e.timeStamp-t<90)
  const speed=first?(angle-first[1])/Math.max(8,e.timeStamp-first[0]):0
  if(e.type==='pointerup'&&moved>8&&Math.abs(speed)>=FLICK)return fling(speed)
  if(caught)return settle(true)
  if(moved<=1)return
  settle(false);say('لفّيه أسرع شوي ليدور، أو اضغطي الزر')
 }
 for(const type of ['pointerup','pointercancel','lostpointercapture'])ring.addEventListener(type,release)
 NC.spin=()=>{
  if(tools.hidden)return NC.toast('قرص الجوائز غير متاح حاليًا.','error')
  showTool('ng-wheel');spin()
 }
}
function setupCalculator(){
 const panel=q(tools,'.ng-plan'),summary=q(panel,'.ng-summary'),amount=q(summary,'.ng-total')
 const save=q(panel,'.ng-save'),open=q(panel,'.ng-open'),key='nc4.simple.plans'
 let editing=null,previous=null,tracked=false,hasLocal=true,saved=[],values=defaults.slice(),drawn=total(defaults),numberFrame=0,announce=0,coins=0
 const views=qa(panel,'.ng-field').map(el=>({el,input:q(el,'.ng-val input'),slider:q(el,'.ng-range'),err:q(el,'.ng-error')}))
 const valid=()=>values.every(validValue)
 function track(){
  if(!tracked){tracked=true;NC.track('calc')}
 }
 function load(){
  try{
   const plans=JSON.parse(localStorage.getItem(key)||'[]')
   saved=Array.isArray(plans)?plans.filter(a=>Array.isArray(a)&&a.length===3&&a.every(validValue)).slice(0,3):[]
  }catch{hasLocal=false}
 }
 function draw(){
  const n=valid()?total(values):0,from=drawn,t=performance.now()
  if(numberFrame)cancelAnimationFrame(numberFrame)
  const paint=val=>{drawn=val;amount.textContent=valid()?fmt(val/100):'—'}
  if(!valid()||!from||n===from||reduce())paint(n)
  else {
   const frame=x=>{
    const k=clamp((x-t)/260,0,1)
    paint(k===1?n:100*Math.round((from+(n-from)*(1-(1-k)**3))/100))
    if(k<1)numberFrame=requestAnimationFrame(frame)
   }
   numberFrame=requestAnimationFrame(frame)
   if(t-coins>330){
    coins=t
    animate(q(summary,'.ng-cash'),[{transform:'translateY(0)'},{transform:'translateY(-10px)',offset:.38},{transform:'translateY(0)'}],520)
   }
  }
  summary.classList.toggle('ng-big',n>=10000000*100)
  summary.classList.toggle('ng-huge',n>=1000000000*100 || (n>=10000000*100 && n%100!==0))
  q(summary,'.ng-day').innerHTML=valid()?'بمعدّل '+money(values[0]*values[1])+' باليوم':'راجعي الحقول المعلّمة'
  clearTimeout(announce)
  announce=setTimeout(()=>{q(summary,'output').textContent=valid()?'الربح الشهري التقديري '+fmt(n/100)+' ل.س':'راجعي القيم'},280)
  q(panel,'.ng-equation').innerHTML=valid()?label(values)+' = '+money(n):'صحّحي القيم لإعادة الحساب.'
  const editIndex=saved.indexOf(editing)
  if(editIndex===-1){editing=null;previous=null}
  q(panel,'.ng-edit-status').hidden=!editing
  q(panel,'.ng-edit-status span').textContent=editing?'تعديل الخطة '+(editIndex+1):''
  q(save,'span').textContent=editing?'حدّثي الخطة':'احفظي الخطة'
  save.disabled=!valid()
  q(panel,'.ngd-reverse').disabled=!valid()||!values[1]
  q(open,'span').textContent=saved.length?'خططي ('+saved.length+')':'قارني الخطط'
 }
 function present(index,normalize=false,sliding=false){
  const [name,unit,min,max,,scale]=fields[index]
  const {el,input,slider,err}=views[index]
  const val=values[index],ok=validValue(val,index)
  if(ok){
   const n=val/scale
   if(normalize)input.value=fmt(n)
   // Grow the profit slider after large manual entries. Keep the full amount in the editable field.
   if(index===1&&!sliding){
    const next=n>10000?Math.min(1000000,Math.ceil(n/10000)*10000):10000
    if(normalize||n>Number(slider.max))slider.max=String(next)
    slider.step=val%100===0?'1':'.01'
   }
   slider.value=String(n)
   slider.setAttribute('aria-valuetext',fmt(n)+' '+unit)
   slider.style.setProperty('--ng-fill',((n-min)/(Number(slider.max)-min)*100)+'%')
  }
  input.setAttribute('aria-invalid',String(!ok))
  el.classList.toggle('ng-invalid',!ok);err.hidden=ok
  err.textContent=ok?'':'اكتبي '+(index===1?'مبلغًا حتى منزلتين عشريتين':'عددًا صحيحًا')+' من '+min+' حتى '+fmt(max)+'.'
 }
 function apply(plan){
  values=plan.slice()
  views.forEach((v,i)=>present(i,true));draw()
  animate(summary,[{transform:'scale(.98)'},{transform:'scale(1)'}])
 }
 function persist(plans){
  saved=plans
  try{ localStorage.setItem(key,JSON.stringify(plans)); hasLocal=true }
  catch{ hasLocal=false }
  draw()
 }
 function record(after){
  NC.fx('ok')
  NC.toast(hasLocal?after:'تعذّر الحفظ على الجهاز. التغيير مؤقت لحدّ ما تسكّري الصفحة.',hasLocal?'success':'error')
  burst(summary,7,84,1)
 }
 function compare(replacing=false){
  track()
  const dialog=NC.modal({title:replacing?'مكان أي خطة بدك تحفظي؟':'مقارنة الخطط',className:'ng-compare',width:550,body:'',footer:'<button type="button" class="nc-secondary" data-nc-close>'+icon('right')+' رجوع للحاسبة</button>'})
  const body=q(dialog,'.nc-body')
  const maxLength=3
  let undo=null
  function render(){
   const here=valid()?total(values):0,highest=Math.max(here,...saved.map(total))
   body.innerHTML='<div class="ng-scenarios">'+
     '<p class="ng-storage">'+(hasLocal?'بتقدري تحفظي حتى 3 خطط بهالمتصفّح للمقارنة. الأرقام تقديرية.':'الحفظ على الجهاز غير متاح. الخطط مؤقّتة بهالجلسة.')+'</p>'+
     (valid()?'<div class="ng-row ng-here"><div><b>خطتك الحالية</b><strong>'+money(here)+'</strong></div><p>'+label(values)+'</p><div class="ng-graph"><i style="width:'+(here/(highest||1)*100)+'%"></i></div></div>':'')+
     (saved.length?saved.map((plan,i)=>{
      const sum=total(plan),delta=sum-here
      return '<div class="ng-row"><div><b>الخطة '+(i+1)+'</b><strong>'+money(sum)+'</strong></div><p>'+label(plan)+'</p>'+
       '<div class="ng-graph"><i style="width:'+(sum/(highest||1)*100)+'%"></i></div>'+
       (valid()?'<p>'+(delta===0?'نفس الربح التقديري':(delta>0?'أعلى من خطتك بـ ':'أقل من خطتك بـ ')+money(Math.abs(delta)))+'</p>':'')+
       '<div class="ng-row-actions">'+(replacing?'<button data-replace="'+i+'">'+icon('save')+' استبدال</button>':
       '<button data-use="'+i+'">'+icon('edit')+' عدّلي بالحاسبة</button><button data-delete="'+i+'" aria-label="حذف الخطة '+(i+1)+'">'+icon('trash')+' حذف</button>')+'</div></div>'
     }).join(''):'<div class="ng-none">'+icon('chart')+'<p>لسّه ما حفظتي خطط. احفظي أول خطة، غيّري الأرقام وشوفي الفرق هون.</p></div>')+
     (undo?'<button class="ng-undo" type="button">'+icon('refresh')+' تراجعي عن الحذف</button>':'')+
     (!editing&&saved.length<maxLength&&valid()&&!saved.some(row=>row.every((v,j)=>v===values[j]))?'<button type="button" class="nc-primary ng-add-plan">'+icon('save')+' احفظي الخطة الحالية</button>':'')+'</div>'
   qa(body,'.ng-graph i').forEach(el=>animate(el,[{transform:'scaleX(0)'},{transform:'scaleX(1)'}]))
  }
  body.addEventListener('click',e=>{
   const b=e.target.closest('button')
   if(!b)return
   const target=b.dataset
   if('use' in target){
    previous=valid()?values.slice():defaults.slice();editing=saved[Number(target.use)]
    dialog.close();apply(editing);panel.scrollIntoView({block:'center',behavior:reduce()?'instant':'smooth'});NC.fx('swipe')
   }else if('delete' in target){
    const i=Number(target.delete)
    undo=saved.slice();persist(saved.filter((_,n)=>n!==i));render();NC.fx('tap')
    q(body,'.ng-undo')?.focus()
   }else if(b.classList.contains('ng-undo')&&undo){
    persist(undo);undo=null;render();NC.fx('ok')
   }else if('replace' in target&&valid()){
    // The explicit replacement action is the confirmation. Nothing is submitted to the account.
    persist(saved.map((row,i)=>i===Number(target.replace)?values.slice():row));dialog.close()
    record('تحدّثت الخطة بهالمتصفّح.')
   }else if(b.classList.contains('ng-add-plan')&&!editing&&saved.length<maxLength&&valid()){
    persist([...saved,values.slice()]);undo=null;render();NC.fx('ok')
   }
  })
  render()
 }
 q(panel,'.ng-cancel').addEventListener('click',()=>{
  editing=null;apply(previous||defaults);NC.fx('swipe')
 })
 save.addEventListener('click',()=>{
  if(!valid())return
  track()
  const duplicate=saved.find(row=>row.every((v,i)=>v===values[i]))
  if(editing){
   if(duplicate&&duplicate!==editing){NC.toast('الأرقام نفسها محفوظة بخطة تانية. غيّريها أو ألغِي التعديل.','error');return}
   persist(saved.map(row=>row===editing?values.slice():row));record('تحدّثت الخطة بهالمتصفّح.')
   return
  }
  if(duplicate){compare();return}
  if(saved.length===3){compare(true);return}
  persist([...saved,values.slice()]);record('انحفظت الخطة بهالمتصفّح. غيّري الأرقام وقارنيها.')
  animate(q(save,'svg'),[{transform:'translateY(-5px)'},{transform:'translateY(2px)'},{transform:'none'}],410)
 })
 open.addEventListener('click',()=>compare())
 views.forEach(({input,slider},i)=>{
  input.addEventListener('focus',()=>{if(validValue(values[i],i))input.value=String(values[i]/fields[i][5]);input.select()})
  input.addEventListener('input',()=>{track();values[i]=numeric(input.value,i);present(i);draw()})
  input.addEventListener('blur',()=>present(i,true))
  input.addEventListener('keydown',e=>{if(e.key==='Enter')input.blur()})
  slider.addEventListener('input',()=>{
   track()
   const val=Number(slider.value)
   values[i]=Math.round(val*fields[i][5])
   present(i,true,true);draw()
  })
 })
 q(panel,'.ngd-reverse').onclick=()=>NC.dream(values[1]/100)
 load();apply(defaults)
 NC.calc=()=>{
  if(tools.hidden)return NC.toast('الحاسبة غير متاحة حاليًا.','error')
  track();showTool('ng-calc')
  animate(summary,[{transform:'translateY(8px)'},{transform:'translateY(0)'}],650)
 }
}

// Reverse planning. All amounts use hundredths of SYP and returns use basis points.
// The maximum monthly gross numerator is below 2.1e14, within Number's safe integers.
const dreamFields=[
 ['هدف الربح الصافي بالشهر','ل.س',1,100000000,100],
 ['ربح القطعة','ل.س',.01,1000000,100],
 ['قطع بكل طلب','قطعة',1,100,1],
 ['أيّام العمل','يوم',1,31,1],
 ['المرتجعات','٪',0,99.99,100],
 ['مصاريف الشهر','ل.س',0,100000000,100],
 ['سعر الشركة','ل.س',0,100000000,100],
 ['سعر الزبونة','ل.س',.01,100000000,100]
]
const example=[50000000,500000,2,25,1000,5000000]
function readDream(entry,i){
 const s=String(entry).trim().replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-1776).replace(/٫/g,'.').replace(/[٬،]/g,',')
 if(!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(s))return null
 const [a,b='']=s.replaceAll(',','').split('.'),scale=dreamFields[i][4]
 if(scale===1&&b)return null
 const value=Number(a)*scale+Number(b.padEnd(2,'0'))
 return validDreamValue(value,i)?value:null
}
function validDreamValue(value,i){
 const [,,min,max,scale]=dreamFields[i]
 return Number.isSafeInteger(value)&&value>=min*scale&&value<=max*scale
}
const goodDream=values=>Array.isArray(values)&&values.length===6&&values.every(validDreamValue)
function dreamEstimate(v){
 const [goal,margin,qty,days,rate,cost]=v
 const retained=margin*qty*(10000-rate)
 const orders=Math.ceil((goal+cost)*10000/retained)
 const gross=orders*qty*margin
 const daily=Array.from({length:days+1},(_,i)=>Math.ceil(orders*i/days))
 const net=n=>Math.round(n*retained/10000)-cost
 const weeks=[]
 for(let start=0;start<days;start+=7){
  const end=Math.min(start+7,days),count=daily[end]-daily[start]
  const schedule=daily.slice(start+1,end+1).map((n,j)=>n-daily[start+j])
  weeks.push({start,end,count,units:count*qty,net:net(daily[end]),schedule})
 }
 return {goal,margin,qty,days,rate,cost,orders,units:qty*orders,gross,returns:gross-net(orders)-cost,projected:net(orders),daily,weeks}
}
const dreamButton=(name,text,act,cls='')=>'<button type="button" class="ngd-btn '+cls+'" data-dream="'+act+'">'+icon(name)+'<span>'+text+'</span></button>'
const dreamHow=(slug,label='فرجيني كيف')=>'<button type="button" class="ngd-how" data-nghow="'+slug+'"><span>'+icon('play')+'</span>'+label+'</button>'
function dreamField(i){
 const [name,unit,min,max,scale]=dreamFields[i]
 return '<div class="ngd-field ngd-field-'+i+'"><label for="ngd-n'+i+'">'+name+'</label><div class="ngd-box">'+
  '<input type="text" dir="ltr" id="ngd-n'+i+'" autocomplete="off" inputmode="'+(scale===1?'numeric':'decimal')+'" maxlength="18" aria-describedby="ngd-h'+i+' ngd-e'+i+'">'+
  '<span>'+unit+'</span></div><span id="ngd-h'+i+'" class="ng-reader">'+unit+' من '+fmt(min)+' إلى '+fmt(max)+'</span><p class="ngd-err" role="alert" id="ngd-e'+i+'" hidden></p></div>'
}
function dreamIssue(input,i,valid){
 const [,,min,max,scale]=dreamFields[i],msg=input.closest('.ngd-field').querySelector('.ngd-err')
 msg.hidden=valid
 input.setAttribute('aria-invalid',String(!valid))
 msg.textContent=valid?'':(scale===1?'عدد صحيح':'رقم حتى منزلتين عشريّتين')+' من '+fmt(min)+' إلى '+fmt(max)+'.'
}
function buildDream(){
 const panel=document.createElement('section')
 panel.id='dream';panel.className='nc-wrap ngd';panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','ng-tab-dream')
 panel.innerHTML='<header class="ngd-head"><div><h2>حاسبة <em>حلمك</em></h2><p>حدّدي الربح اللي ببالك، وشوفي كم طلب بدّك كل يوم.</p></div>'+
  dreamHow('targets')+'</header><div class="ngd-grid"><div class="ngd-form">'+
  '<div class="ngd-goal">'+dreamField(0)+'<input class="ngd-range" dir="rtl" type="range" min="1" max="1000000" step="1" aria-label="تعديل هدف الربح الشهري"></div>'+
  '<div class="ngd-entry">'+[1,2,3,4,5].map(dreamField).join('')+dreamButton('chart','احسبي ربح القطعة','price','ngd-price')+'</div>'+
  '<div class="ngd-price-tip">'+icon('info')+'<span>راجعي مجال الربح المسموح لكل منتج بشاشة التسعير.</span></div>'+
  '<div class="ngd-adjust">'+dreamButton('refresh','رجّعي المثال','reset')+dreamButton('wallet','خططي الأسبوعية','plans')+'</div>'+
  '<div class="ngd-editing" hidden><span></span>'+dreamButton('close','إلغاء التعديل','cancel')+'</div></div>'+
  '<div class="ngd-forecast"><div class="ngd-score"><div class="ngd-poster">'+
  '<span class="ngd-crest" aria-hidden="true">'+NC.logo(107)+'</span>'+
  '<h3>لتوصلي لهدفك بهالشهر</h3><div class="ngd-number"><bdi dir="ltr">62</bdi><span>طلب</span></div>'+
  '<p class="ngd-total"></p><div class="ngd-art"></div></div>'+
  '<div class="ngd-output"><div class="ngd-frequency"></div><p class="ngd-rounding"></p>'+
  '<div class="ngd-mini">'+dreamButton('clock','أسبوع بأسبوع','week')+dreamButton('save','احفظي خطتي','save')+'</div></div></div>'+
  '<div class="ngd-invalid" hidden>'+icon('edit')+'<p>خلّينا نراجع الأرقام المعلّمة ونرجع نحسبها.</p>'+dreamButton('left','راجعي الأرقام','fix')+'</div></div></div>'+
  '<div class="ngd-live ng-reader" role="status" aria-live="polite"></div>'+
  '<div class="ngd-actions">'+dreamButton('image','نزّلي صورة الخطة','download','nc-secondary')+dreamButton('share','شاركي الخطة','share','nc-secondary')+dreamButton('phone',NC.esc(NC.config.cta),'access','nc-primary')+'</div>'+
  '<details class="ngd-try"'+(matchMedia('(min-width:841px)').matches?' open':'')+'><summary><h3>ولو غيّرنا رقم واحد؟</h3>'+icon('down')+'</summary><div class="ngd-options"></div>'+dreamButton('refresh','تراجعي عن التغيير','undo')+'</details>'+
  '<details class="ngd-explain"><summary>كيف حسبنا الطلبات؟ '+icon('down')+'</summary><div><p class="ngd-math"></p>'+
  '<p>منقسم الهدف والمصاريف سوا على ربح الطلب بعد خصم نسبة المرتجعات، ومنقرّب عدد الطلبات للأعلى. منوزّعها على أيّام عملك، وكل أسبوع هون حتى 7 أيام عمل.</p>'+
  '<p>منفترض ربح ثابت للقطعة، وما في ربح من المرتجع. ضيفي أي رسوم أو تكاليف ما حسبتيها ضمن المصاريف.</p>'+dreamHow('wallet','فرجيني الرصيد')+'</div></details>'+
  '<p class="ngd-caveat">'+icon('info')+'الأرقام للتخطيط فقط. النتيجة تقديرية، وما في ربح مضمون أو أي حركة بحسابك.</p>'
 q(tools,'.ng-switch').after(panel)
 const key='nc4.dream.plans', range=q(panel,'.ngd-range')
 const inputs=[0,1,2,3,4,5].map(i=>q(panel,'#ngd-n'+i))
 const act=(name)=>q(panel,'[data-dream="'+name+'"]')
 const views={amount:q(panel,'.ngd-number bdi'),score:q(panel,'.ngd-score'),total:q(panel,'.ngd-total'),freq:q(panel,'.ngd-frequency'),days:q(panel,'.ngd-rounding'),art:q(panel,'.ngd-art'),options:q(panel,'.ngd-options'),message:q(panel,'.ngd-live'),formula:q(panel,'.ngd-math')}
 let v=example.slice(),saved=[],local=true,editing=null,previous=null,undo=null,notified=false,spoken,revision=0
 const readPlans=()=>{
  try{
   const source=JSON.parse(localStorage.getItem(key)||'[]')
   saved=Array.isArray(source)?source.filter(goodDream).slice(0,3):[]
  }catch{local=false}
 }
 function writePlans(plans){
  saved=plans
  try{localStorage.setItem(key,JSON.stringify(plans));local=true}catch{local=false}
  updateSaved()
 }
 function updateSaved(){
  if(editing&&!saved.includes(editing)){editing=null;previous=null}
  q(act('plans'),'span').textContent=saved.length?'خططي ('+saved.length+')':'خططي الأسبوعية'
  q(act('save'),'span').textContent=editing?'حدّثي خطتي':'احفظي خطتي'
  q(panel,'.ngd-editing').hidden=!editing
  q(panel,'.ngd-editing span').textContent=editing?'عم تعدّلي الخطة '+(saved.indexOf(editing)+1):''
 }
 function track(){
  if(!notified){NC.track('dream',{section:'tools'});notified=true}
 }
 function enterGoal(){
  if(tools.hidden)return NC.toast('الحاسبة غير متاحة حاليًا.','error')
  track();showTool('dream')
  animate(q(panel,'.ngd-goal'),[{transform:'scale(.96)'},{transform:'scale(1)'}])
 }
 NC.dream=profit=>{
  if(tools.hidden)return NC.toast('الحاسبة غير متاحة حاليًا.','error')
  if(profit!=null){
   const value=readDream(profit,1)
   if(value===null)NC.toast('ربح القطعة لازم يكون موجب وضمن المجال. فيك تعدّليه يدويًا.','error')
   else {setValue(1,value);NC.fx('coin')}
  }
  enterGoal()
 }
 function field(i,normalize=false,dragging=false){
  const input=inputs[i],ok=validDreamValue(v[i],i)
  dreamIssue(input,i,ok)
  if(!ok)return
  const number=v[i]/dreamFields[i][4]
  if(normalize)input.value=fmt(number)
  if(i!==0){
   if(i===1||i===5)input.closest('.ngd-field').classList.toggle('ngd-wide-entry',fmt(number).length>8)
   return
  }
  if(!dragging){
   range.max=String(Math.max(1e6,Math.ceil(number/1e6)*1e6))
   range.step=Number.isInteger(number)?'1':'.01'
  }
  range.value=String(number)
  range.setAttribute('aria-valuetext',fmt(number)+' ليرة سورية')
  range.style.setProperty('--ng-fill',(number-1)/(Number(range.max)-1)*100+'%')
  input.classList.toggle('ngd-wide',number>9999999||fmt(number).length>10)
 }
 function load(values){
  v=values.slice();undo=null
  inputs.forEach((_,i)=>field(i,true))
  render();updateSaved()
 }
 function setValue(i,n){
  v[i]=n;field(i,true);undo=null;render()
 }
 function estimateOptions(){
  const choices=[
   [1,Math.round(v[1]*1.1),'زيدي ربح القطعة 10٪'],
   [2,v[2]+1,'قطعة زيادة بالطلب'],
   [4,Math.max(0,v[4]-500),v[4]<=500?'بلا مرتجعات':'خفّفي المرتجعات 5 نقاط'],
   [5,Math.round(v[5]*.8),'خفّفي المصاريف 20٪'],
   [3,Math.min(31,v[3]+3),'زيدي أيّام العمل'],
   [1,Math.round(v[1]*.9),'خفّفي ربح القطعة 10٪'],
   [2,Math.max(1,v[2]-1),'قطعة أقل بكل طلب'],
   [4,Math.min(9999,v[4]+500),'لو زادت المرتجعات']
  ]
  return choices.filter(([i,n])=>validDreamValue(n,i)&&n!==v[i]).slice(0,3)
 }
 function redrawChart(result,animated){
  const {weeks,orders,daily,days}=result
  const path=daily.map((amount,i)=>[474-i*424/days,133-amount*108/orders]).map(([x,y])=>x.toFixed(1)+' '+y.toFixed(1)).join(' L')
  // The line runs in reading order, from the right edge towards the flowering goal.
  views.art.innerHTML='<svg class="ngd-chart" viewBox="0 0 506 154" aria-hidden="true"><defs>'+
   '<linearGradient id="ngd-fog" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f5d587" stop-opacity=".4"/><stop offset="1" stop-color="#b4e78a" stop-opacity="0"/></linearGradient></defs>'+
   times(4,i=>'<path d="M26 '+(25+i*36)+'H477" stroke="#fbffef" stroke-opacity="'+(i?.15:.44)+'" stroke-dasharray="'+(i?'2 5':'5 5')+'"/>')+
   '<path d="M'+path+' V145 H474Z" fill="url(#ngd-fog)"/>'+
   '<path class="ngd-line" d="M'+path+'" stroke="#ffda82" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" fill="none" pathLength="1"/>'+
   weeks.slice(0,-1).map(({end})=>{
    const x=474-end*424/days,y=133-daily[end]*108/orders
    return '<g class="ngd-pin"><line x1="'+x+'" y1="'+y+'" x2="'+x+'" y2="137" stroke="#e7f3bc" stroke-opacity=".36" stroke-dasharray="3 5"/><circle cx="'+x+'" cy="'+y+'" r="6.4" fill="#144c34" stroke="#ffdf96" stroke-width="3"/></g>'
   }).join('')+'<circle cx="474" cy="133" r="4.6" fill="#fff6d7"/>'+
   '<g class="ngd-bloom"><circle cx="50" cy="25" r="22" stroke="#fed87f" stroke-width="2" fill="#fffff4"/><image x="33" y="8" width="34" height="34" href="assets/logo.webp"/></g></svg>'+
   '<div class="ngd-axis"><span>البداية</span><span>الطلبات المتراكمة</span><span>يوم '+days+'</span></div>'
  if(animated)chartMotion()
 }
 function chartMotion(){
  animate(q(views.art,'.ngd-line'),[{strokeDasharray:'1',strokeDashoffset:'1'},{strokeDasharray:'1',strokeDashoffset:'0'}],750)
  animate(q(views.art,'.ngd-bloom'),[{opacity:.05,transform:'rotate(-28deg) scale(.2)'},{opacity:1,transform:'none'}],500,250)
  qa(views.art,'.ngd-pin').forEach((pin,j)=>animate(pin,[{opacity:0},{opacity:1}],400,130+j*95))
 }
 function render(quiet=false){
  const valid=goodDream(v)
  revision++
  views.score.hidden=!valid
  q(panel,'.ngd-invalid').hidden=valid
  q(panel,'.ngd-try').hidden=!valid
  for(const name of ['download','share'])act(name).disabled=!valid
  clearTimeout(spoken)
  if(!valid){
   views.formula.textContent='صحّحي الأرقام المعلّمة لحتى نقدر نحسب طلباتك.'
   views.message.textContent='راجعي الأرقام المعلّمة.'
   return
  }
  const r=dreamEstimate(v),first=r.weeks[0],floor=Math.floor(r.orders/r.days),extra=r.orders%r.days
  panel.classList.toggle('ngd-heavy',r.orders>999999||r.units>9999999)
  const before=views.amount.textContent
  views.amount.textContent=fmt(r.orders)
  views.amount.parentElement.classList.toggle('ngd-long',r.orders>999999)
  if(!quiet&&before!==views.amount.textContent)animate(views.amount,[{opacity:.35,transform:'translateY(4px)'},{opacity:1,transform:'none'}],280)
  views.total.innerHTML='<bdi>'+fmt(r.units)+'</bdi> قطعة <span>·</span> صافي متوقّع <b>'+money(r.projected)+'</b>'
  const figure=(name,numQty,plural)=>'<div><p>'+name+'</p><strong>'+fmt(numQty)+'</strong> '+plural+'</div>'
  views.freq.innerHTML=figure('وسطيًا باليوم',r.orders/r.days,'طلب')+figure('قطع باليوم',r.units/r.days,'قطعة')+figure(first.end===7?'أوّل أسبوع':'هالأسبوع',first.count,'طلب')
  const daily=n=>n===1?'طلب واحد':n===2?'طلبين':fmt(n)+(n>2&&n<=10?' طلبات':' طلب')
  views.days.innerHTML=(floor===0?'بكفّي طلب واحد بكل يوم من '+extra+' أيّام.':extra?'خطّطي لـ '+daily(floor+1)+' باليوم لمدّة '+extra+' يوم، و'+daily(floor)+' بباقي الأيام.':'خطّطي لـ '+daily(floor)+' كل يوم عمل.')+
   '<br>أول أسبوع فيه '+fmt(first.units)+' قطعة.'+(floor>100?' راجعي قدرتك اليومية قبل اعتماد الخطة.':'')
  views.formula.innerHTML='ربح القطع قبل الخصم '+money(r.gross)+'، ناقص '+money(r.returns)+' للمرتجعات و'+money(r.cost)+' للمصاريف. الصافي المتوقع '+money(r.projected)+'.'
  views.options.innerHTML=estimateOptions().map(([i,n,title],j)=>{
   const alternate=v.slice();alternate[i]=n
   const result=dreamEstimate(alternate),difference=result.orders-r.orders
   const change=difference<0?'أقل بـ '+fmt(-difference)+' طلب':difference>0?'أكتر بـ '+fmt(difference)+' طلب':'نفس عدد الطلبات'
   return '<button type="button" class="'+(Math.max(result.orders,r.orders)>999999?'ngd-extended':'')+'" data-alt="'+j+'"><span>'+icon(i===1?'wallet':i===2?'bag':i===3?'clock':'chart')+' '+title+'</span>'+
    '<strong>'+fmt(result.orders)+' طلب بالشهر</strong><small>'+change+' '+icon('left')+'</small></button>'
  }).join('')
  act('undo').hidden=!undo
  redrawChart(r,!quiet)
  spoken=setTimeout(()=>{views.message.textContent='الخطة تحتاج '+fmt(r.orders)+' طلب و'+fmt(r.units)+' قطعة بالشهر، بصافي تقديري '+fmt(r.projected/100)+' ليرة سورية.'},240)
 }
 function priceGuide(){
  const value=validDreamValue(v[1],1)?v[1]:example[1]
  const dialog=NC.modal({title:'احسبي ربح القطعة',className:'ngd-dialog',width:510,
   body:'<p class="ngd-info">اكتبي سعر الشركة وسعر الزبونة من شاشة المنتج. أسعار المثال للتوضيح فقط.</p>'+
    '<div class="ngd-guide">'+dreamField(6)+dreamField(7)+'</div><div class="ngd-quote" role="status"></div>'+
    '<p class="ngd-info">تأكّدي من الحدّ الأدنى والأعلى المسموح فيه بالتطبيق قبل مشاركة السعر.</p>'+dreamHow('price','فرجيني كيف بسعّر'),
   footer:dreamButton('check','استخدمي الربح','apply','nc-primary')+'<button class="nc-secondary" data-nc-close>رجوع</button>'})
  const pair=qa(dialog,'.ngd-guide input'),area=q(dialog,'.ngd-quote'),apply=q(dialog,'[data-dream="apply"]')
  pair[0].value=fmt(52000);pair[1].value=fmt(52000+value/100)
  function check(){
   const [cost,sell]=pair.map((node,i)=>{
    const num=readDream(node.value,i+6);dreamIssue(node,i+6,num!=null);return num
   })
   const diff=sell-cost
   const valid=cost!=null&&sell!=null&&validDreamValue(diff,1)
   apply.disabled=!valid
   area.innerHTML=valid?'ربح القطعة <b>'+money(diff)+'</b>':cost==null||sell==null?'راجعي المبلغين.':diff<=0?'سعر الزبونة لازم يكون أعلى من سعر الشركة لتخطّطي لربح.':'أعلى ربح للقطعة بهالحاسبة مليون ليرة.'
   return valid?diff:null
  }
  pair.forEach((node,i)=>{
   node.addEventListener('focus',()=>{node.value=node.value.replaceAll(',','');node.select()})
   node.addEventListener('input',check)
   node.addEventListener('blur',()=>{const number=readDream(node.value,i+6);if(number!==null)node.value=fmt(number/100)})
   node.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(i===0)pair[1].focus();else apply.click()}})
  })
  apply.addEventListener('click',()=>{
   const next=check()
   if(next===null)return
   setValue(1,next);dialog.close();NC.fx('coin');NC.toast('طبّقنا ربح القطعة على خطتك.')
  })
  q(dialog,'[data-nghow]').onclick=()=>openHow('price')
  check()
 }
 function weekPlan(){
  const r=dreamEstimate(v)
  const body='<p class="ngd-info">كل سطر بيجمع حتى 7 أيّام عمل. افتحي الأسبوع لتشوفي عدد الطلبات بكل يوم.</p>'+
   '<div class="ngd-quote">صافي متوقّع بالشهر <b>'+money(r.projected)+'</b></div>'+
   '<div class="ngd-weeks '+(r.units>99999?'ngd-long-weeks':'')+'">'+r.weeks.map(({start,end,count,units,net,schedule},i)=>
    '<details '+(!i?'open':'')+'><summary><span>الأسبوع '+(i+1)+'<small>من يوم '+(start+1)+' ليوم '+end+'</small></span>'+
     '<b>'+fmt(count)+' طلب<small>'+fmt(units)+' قطعة</small></b>'+icon('down')+'</summary>'+
     '<div class="ngd-week-days">'+schedule.map((n,j)=>'<div><span>يوم '+(start+1+j)+'</span><strong>'+fmt(n)+'</strong><small>طلب</small></div>').join('')+'</div>'+
     '<p class="ngd-info">الصافي التراكمي بعد خصم مصاريف الشهر '+money(net)+'</p></details>').join('')+
   '</div><p class="ngd-info">هاي خطة تقديرية. راجعيها مع الطلبات اللي تسلّمت فعليًا.</p>'+dreamHow('newgoal','فرجيني كيف بحدّد تحدّي للفريق')
  const d=NC.modal({title:'خطتك أسبوع بأسبوع',className:'ngd-dialog',width:610,body,
   footer:dreamButton('image','نزّلي الصورة','download','nc-primary')+dreamButton('share','شاركي','share','nc-secondary')})
  qa(d,'details').forEach(el=>el.addEventListener('toggle',()=>{
   if(el.open)animate(q(el,'.ngd-week-days'),[{opacity:0,transform:'translateY(-5px)'},{opacity:1,transform:'none'}],300)
  }))
  q(d,'[data-nghow]').onclick=()=>openHow('newgoal')
  qa(d,'[data-dream]').forEach(b=>b.addEventListener('click',()=>exportPlan(b,b.dataset.dream==='share')))
 }
 function record(slot=null){
  if(!goodDream(v))return
  const duplicate=saved.find(row=>row.every((amount,i)=>v[i]===amount))
  if(duplicate&&duplicate!==slot){
   NC.toast('هاد المثال محفوظ أصلًا. فيك تشوفيه بخططك.');return
  }
  if(!slot&&saved.length>=3){comparePlans(true);return}
  writePlans(slot?saved.map(plan=>plan===slot?v.slice():plan):[...saved,v.slice()])
  NC.track('plan',{section:'tools'})
  NC.fx(local?'done':'error')
  NC.toast(!local?'تعذّر الحفظ الدائم. خطتك مؤقّتة لحد ما تسكّري الصفحة.':slot?'تحدّثت الخطة على هالجهاز.':'حفظنا الخطة على هالجهاز. بتلاقيها ضمن خططي.',local?'success':'error')
  if(local)burst(q(panel,'.ngd-poster'),12,74,1)
 }
 function comparePlans(replacing=false){
  const d=NC.modal({title:replacing?'مكان أيّ خطة نحفظها؟':'خططي الأسبوعية',className:'ngd-dialog',body:'',width:600,
   footer:'<button class="nc-secondary" data-nc-close>'+icon('right')+' رجوع للحاسبة</button>'})
  const body=q(d,'.nc-body')
  let deleted=null,hole=-1
  function draw(still=false){
   const ref=goodDream(v)?dreamEstimate(v):null
   const current=ref?'<div class="ngd-quote">الحالية · '+fmt(ref.orders)+' طلب <b>'+money(ref.projected)+'</b></div>':''
   body.innerHTML='<p class="ngd-info">'+(local?'حتى 3 خطط بهالمتصفّح. قارني الصافي المتوقع وعدد الطلبات قبل ما تقرّري.':'التخزين مو متاح. الخطط بتبقى مؤقّتة بهالصفحة.')+'</p>'+current+
    (saved.length?saved.map((plan,i)=>{
     const r=dreamEstimate(plan),delta=ref?r.projected-ref.projected:0
     const diff=delta===0?'نفس الصافي المتوقع':(delta<0?'أقل من الحالية بـ ':'أعلى من الحالية بـ ')+money(Math.abs(delta))
     return '<article class="ngd-row"><div><b>الخطة '+(i+1)+'</b><strong>'+money(r.projected)+'</strong></div>'+
      '<p>'+fmt(r.orders)+' طلب · '+fmt(r.units)+' قطعة · '+fmt(r.days)+' يوم عمل</p>'+
      (ref?'<small>'+diff+'</small>':'')+
      '<details><summary>تفاصيل الخطة '+icon('down')+'</summary><p>الهدف '+money(r.goal)+'، ربح القطعة '+money(r.margin)+'، '+r.qty+' قطعة بالطلب، المرتجعات '+fmt(r.rate/100)+'٪، المصاريف '+money(r.cost)+'.</p>'+
       '<p>'+r.weeks.map((w,j)=>'أسبوع '+(j+1)+' • '+fmt(w.count)+' طلب').join('، ')+'</p></details>'+
      '<div class="ngd-row-acts" data-slot="'+i+'">'+(replacing?dreamButton('save','استبدلي الخطة','replace','nc-primary'):
       dreamButton('eye','افتحي','load')+dreamButton('edit','عدّلي','edit')+dreamButton('trash','حذف','delete'))+'</div></article>'
    }).join(''):'<div class="ngd-empty">'+NC.logo(62,'success')+'<p>لسّه ما حفظتي خطط. ابدئي بهدفك الأول، وارجعي لهون لتقارنيه بخطة جديدة.</p></div>')+
    (deleted?dreamButton('refresh','تراجعي عن الحذف','recover','nc-secondary'):'')+
    (!saved.length&&ref?dreamButton('save','احفظي الحالية','new','nc-primary'):'')
   if(!still)qa(body,'.ngd-row').forEach((el,i)=>animate(el,[{opacity:.25,transform:'translateX(14px)'},{opacity:1,transform:'none'}],280,i*44))
  }
  body.addEventListener('click',event=>{
   const b=event.target.closest('[data-dream]');if(!b)return
   const op=b.dataset.dream,slot=Number(b.closest('[data-slot]')?.dataset.slot)
   if(op==='new'){d.close();record();return}
   if(op==='recover'&&deleted){
    NC.relist(()=>body,'.ngd-row',{added:hole},()=>{writePlans(deleted);deleted=null;draw(true);q(body,'[data-dream="load"]')?.focus()})
    NC.fx('ok');return
   }
   if(!saved[slot])return
   if(op==='delete'){
    NC.relist(()=>body,'.ngd-row',{gone:slot},()=>{
     deleted=saved.slice();hole=slot;writePlans(saved.filter((_,i)=>i!==slot));draw(true)
     q(body,'[data-dream="recover"]').focus()
    })
    NC.fx('tap');return
   }
   if(op==='load'||op==='edit'){
    const plan=saved[slot]
    if(op==='edit'){previous=goodDream(v)?v.slice():example.slice();editing=plan}else{editing=null;previous=null}
    d.close();load(plan);enterGoal();NC.fx('swipe')
    return
   }
   if(op==='replace'){d.close();record(saved[slot])}
  })
  draw()
 }
 function resetTo(values){
  editing=null;previous=null;load(values);NC.fx('swipe')
 }
 function openHow(id){
  if(typeof NC.showHow==='function')return NC.showHow(id)
  const tours=window.NCTours?.tours||[]
  for(const [role,group] of tours.entries()){
   const index=group.findIndex(([slug])=>slug===id)
   if(index!==-1&&NC.tour)return NC.tour(role,index)
  }
  NC.toast('الصورة غير متاحة حاليًا. جرّبي مرّة تانية.','error')
 }
 let pending=false
 async function exportPlan(button,share){
  if(pending||!goodDream(v))return
  const snapshot=v.slice(),version=revision,original=button.innerHTML
  pending=true;button.disabled=true;button.setAttribute('aria-busy','true')
  button.innerHTML=NC.logo(25,'loading')+' عم نجهّز الصورة'
  try{
   const blob=await planPng(dreamEstimate(snapshot))
   if(!button.isConnected||version!==revision){NC.toast('تغيّرت الخطة. نزّلي آخر نسخة من جديد.');return}
   const name='NatureCare-weekly-plan.png'
   let file=null
   if(share&&typeof File==='function'){
    file=new File([blob],name,{type:'image/png'})
    if(navigator.share&&navigator.canShare?.({files:[file]})){
     try{
      await navigator.share({files:[file],title:'خطّتي الأسبوعية · NatureCare'})
      NC.fx('send');return
     }catch(e){if(e.name==='AbortError')return}
    }
   }
   const a=document.createElement('a'),url=URL.createObjectURL(blob)
   a.href=url;a.download=name;a.hidden=true;document.body.append(a);a.click();a.remove()
   setTimeout(()=>URL.revokeObjectURL(url),60000)
   NC.fx('done')
   NC.toast(share?'المشاركة المباشرة مو متاحة. طلبنا تنزيل الصورة لتشاركيها بنفسك.':'صورة الخطة جاهزة. راجعي التنزيلات.')
  }catch{
   NC.fx('error');NC.toast('تعذّر تجهيز الصورة. جرّبي مرّة تانية.','error')
  }finally{button.innerHTML=original;button.disabled=!goodDream(v);button.removeAttribute('aria-busy');pending=false}
 }
 const callbacks={
  price:priceGuide,plans:()=>comparePlans(),save:()=>record(editing),week:weekPlan,
  download:b=>exportPlan(b,false),share:b=>exportPlan(b,true),access:()=>NC.access(),
  reset:()=>resetTo(example),cancel:()=>resetTo(previous||example),
  undo:()=>{if(undo){load(undo);NC.fx('swipe')}},
  fix:()=>inputs.find((input,i)=>!validDreamValue(v[i],i))?.focus()
 }
 tools.addEventListener('click',event=>{
  const b=event.target.closest('button')
  if(!b)return
  if(b.dataset.nghow)return openHow(b.dataset.nghow)
  if(!panel.contains(b))return
  track()
  if(b.dataset.dream)callbacks[b.dataset.dream]?.(b)
  if('alt' in b.dataset&&goodDream(v)){
   const index=Number(b.dataset.alt),choice=estimateOptions()[index]
   if(!choice)return
   const [i,n]=choice
   undo=v.slice();v[i]=n;field(i,true);render()
   const result=views.amount.closest('.ngd-score')
   if(result.getBoundingClientRect().bottom<innerHeight*.3)result.scrollIntoView({block:'center',behavior:reduce()?'instant':'smooth'})
   if(event.detail===0)act('undo').focus({preventScroll:true})
  }
 })
 inputs.forEach((input,i)=>{
  input.addEventListener('focus',()=>{if(validDreamValue(v[i],i))input.value=String(v[i]/dreamFields[i][4]);input.select()})
  input.addEventListener('input',()=>{track();undo=null;v[i]=readDream(input.value,i);field(i);render(true)})
  input.addEventListener('blur',()=>{field(i,true);if(goodDream(v))chartMotion()})
  input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();input.blur()}})
 })
 range.addEventListener('input',()=>{track();undo=null;v[0]=Math.round(Number(range.value)*100);field(0,true,true);render(true)})
 range.addEventListener('change',()=>{if(goodDream(v))chartMotion()})
 readPlans();load(example)
 if('IntersectionObserver' in window){
  const watch=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){chartMotion();watch.disconnect()}},{threshold:.22})
  watch.observe(views.art)
 }
}

// Local, printable weekly card. Source images never become remote canvas dependencies.
async function planPng(r){
 if(document.fonts?.ready)await document.fonts.ready
 const cv=document.createElement('canvas')
 cv.width=1200;cv.height=1020+165*r.weeks.length
 const c=cv.getContext('2d')
 if(!c)throw new Error('canvas')
 const forest='#0a402b',bright='#ffe3a0',text='#113b29',muted='#4a6656',ivory='#f5f4e9'
 function box(x,y,w,h,radius,color){
  c.fillStyle=color;c.beginPath()
  if(c.roundRect)c.roundRect(x,y,w,h,radius)
  else c.rect(x,y,w,h)
  c.fill()
 }
 function line(t,x,y,size,color,max=1020,alignment='right',weight=700,font='NC'){
  c.direction=font==='NC'?'rtl':'ltr';c.textAlign=alignment;c.textBaseline='middle';c.fillStyle=color
  c.font=weight+' '+size+'px '+font+', sans-serif'
  c.fillText(t,x,y,max)
 }
 const price=n=>'\u2066'+fmt(n/100)+'\u2069 ل.س'
 box(0,0,1200,cv.height,0,ivory)
 box(44,44,1112,380,52,forest)
 c.save();c.beginPath();c.rect(46,46,1108,375);c.clip()
 for(let i=0;i<15;i++){c.beginPath();c.ellipse(170,476,224+i*17,118+i*11,-.49,0,Math.PI*2);c.strokeStyle='#b8d6852b';c.lineWidth=2;c.stroke()}
 c.restore()
 line('NatureCare',92,114,44,bright,390,'left',700,'PF')
 line('خطّتي الأسبوعية',1092,116,47,'#fff')
 line('صافي الربح المستهدف بالشهر',1092,219,36,'#e2f0d5',620,'right',400)
 line(price(r.goal),1092,312,79,bright,765)
 const mark=Array.from(document.images).find(img=>img.getAttribute('src')==='assets/logo.webp'&&img.complete&&img.naturalWidth)
 if(mark){
  // file:// may give the SVG an opaque origin. Check on a disposable canvas before using it.
  try{
   const stamp=document.createElement('canvas');stamp.width=stamp.height=142
   const context=stamp.getContext('2d');context.drawImage(mark,0,0,142,142);context.getImageData(0,0,1,1)
   c.drawImage(stamp,101,203)
  }catch{}
 }
 for(const [i,[n,label]] of [[r.orders,'طلب بالشهر'],[r.units,'قطعة بالشهر'],[r.days,'يوم عمل']].entries()){
  const x=806-i*381
  box(x,450,350,150,32,'#fff')
  line(fmt(n),x+175,502,52,forest,301,'center')
  line(label,x+175,560,30,muted,316,'center',400)
 }
 line('توزيع الطلبات على أيّام العمل',1118,658,40,text)
 line('حتى 7 أيام بكل أسبوع',72,658,28,muted,334,'left',400)
 for(const [i,w] of r.weeks.entries()){
  const y=702+i*165
  box(44,y,1112,148,30,i%2?'#e3eddc':'#fff')
  line('الأسبوع '+(i+1),1114,y+44,33,text,250)
  line(fmt(w.count)+' طلب',1114,y+86,26,forest,262)
  line(fmt(w.units)+' قطعة',1114,y+119,24,muted,262,'right',400)
  w.schedule.forEach((n,j)=>{
   const x=765-j*109
   line('يوم '+(w.start+j+1),x,y+47,23,muted,103,'center',400)
   line(fmt(n),x,y+98,33,forest,102,'center')
  })
 }
 const y=702+r.weeks.length*165
 box(44,y+10,1112,112,28,'#d9e8cb')
 line('صافي متوقّع للشهر',1110,y+65,36,forest,420)
 line(price(r.projected),85,y+65,46,forest,585,'left')
 line('ربح القطعة '+price(r.margin)+'   ·   '+fmt(r.qty)+' قطعة بالطلب   ·   مرتجعات '+fmt(r.rate/100)+'٪',600,y+169,29,muted,1060,'center',400)
 line('مصاريف الشهر '+price(r.cost)+'   ·   تقدير للتخطيط، الربح الفعلي بيتغيّر.',600,y+225,29,muted,1060,'center',400)
 return new Promise((resolve,reject)=>cv.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG')),'image/png'))
}

if(tools)buildTools()
if(growth)buildGrowth()
})()
