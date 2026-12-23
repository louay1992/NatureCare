/* NatureCare training. All prices, feedback and decisions belong to fictional exercises. */
(() => {
'use strict'
const nc=window.NC
if(!nc)return
const I=nc.icon,E=nc.esc,L=nc.logo
const $=(q,r=dialog)=>r.querySelector(q)
const list=(q,r=dialog)=>[...r.querySelectorAll(q)]
const money=n=>'<bdi class="cx-money"><span dir="ltr">'+n.toLocaleString('en-US')+'</span> ل.س</bdi>'
const choice=(title,pts,feedback)=>({title,pts,feedback})
const products=[
  {name:'ماسك الأفوكادو من GEGEMOON',img:'avocado',cost:473,cap:236,start:57},
  {name:'واقي شمس Vichy · ٥٠ مل',img:'sun',cost:1103,cap:450,start:121},
  {name:'شامبو إكليل الجبل والنعنع',img:'rosemary',cost:945,cap:405,start:113}
]
// Each opening changes the buyer's next reaction. The final question changes again with the quote.
const scenes=[
  {name:'نور',short:'ميزانية محدودة',icon:'wallet',item:0,limit:565,fee:0,
   ask:'معي ٥٦٥ ليرة للماسك مع التوصيل. في شي بناسبني؟',
   brief:'السقف ٥٦٥ ليرة مع التوصيل العادي.',
   replies:[
    choice('بختارلك الماسك، ونشوف مع بعض السعر كامل.',35,'تمام، قوليلي قديش رح ادفع عند الباب.'),
    choice('في عنا ماسك، التوصيل منحسبه بعدين.',15,'خايفة يطلع فوق ميزانيتي، ضيفي التوصيل هلق.'),
    choice('خدي الشامبو، مع إنه أغلى.',0,'بدي ماسك بس، وميزانيتي محدودة.')],
   tips:['بلّشي من سقف نور واطرحي أجرة التوصيل أولًا.','اقترحي منتج أغلى قبل ما تسأليها.','اتركي أجرة التوصيل للآخر.'],
   lesson:'اسألي عن المبلغ المتاح مع التوصيل قبل ما تعرضي سعر القطعة.'},
  {name:'تالا',short:'منتج نفد',icon:'bag',item:1,limit:1280,fee:0,
   ask:'بدي واقي الشمس الملوّن اللي شفته. لسه موجود؟',
   brief:'الملوّن نفد بالمثال. في بديل من Vichy وسقف تالا ١٬٢٨٠ مع العادي.',
   replies:[
    choice('أكيد موجود، بجهّزلك ياه.',0,'متأكدة؟ مبين خلصان. إذا في غيره فرجيني التفاصيل.'),
    choice('نفد الملوّن. بتحبّي أفرجيكي بديل من Vichy؟',35,'إي، بفضّل التوصيل العادي. سقفي ١٬٢٨٠ مع الأجرة.'),
    choice('خلصان، رح أحجزلك بديل مكانه.',10,'خلّيني شوف تفاصيل البديل قبل ما تحجزي.')],
   tips:['احجزي البديل قبل التأكّد.','حدّدي موعد لوصول الملوّن من دون تأكيد.','وضّحي شو المتاح وخدي موافقتها على البديل.'],
   lesson:'وضّحي نفاد المنتج وخدي موافقة صريحة قبل تبديله.'},
  {name:'ريم',short:'بديل للروتين',icon:'leaf',item:2,limit:1110,fee:0,
   ask:'الشامبو اللي متعوّدة عليه غلي. في شي تاني بالنعنع؟',
   brief:'ريم بدها شامبو مع العادي ضمن ١٬١١٠ ليرة.',
   replies:[
    choice('البديل بيعطيك نفس النتيجة أكيد.',0,'ما بدي وعد، بس فرجيني الشامبو وسعره.'),
    choice('في شامبو بالنعنع. ببعث وصفه وسعره وتقارني؟',35,'تمام. خلّينا ضمن ١٬١١٠ مع التوصيل العادي.'),
    choice('شيّكي كل المنتجات وارجعيلي.',10,'ممكن تختاريلي شامبو واحد ضمن ميزانيتي؟')],
   tips:['ابعتي كتالوج كامل واتركيها تحتار.','اسألي عن حاجتها وقدّمي وصف البديل من دون وعود.','قولي إنه مطابق تمامًا لشامبو تاني.'],
   lesson:'اربطي البديل بحاجة الزبونة ووضّحي الفرق من دون ضمان النتيجة.'},
  {name:'ليان',short:'طلب مستعجل',icon:'truck',item:2,limit:1180,fee:1,
   ask:'بدي شامبو إكليل الجبل بسرعة قبل ما سافر. في إكسبريس؟',
   brief:'الإكسبريس متاح بالمثال. سقفها ١٬١٨٠ ليرة مع الأجرة.',
   replies:[
    choice('أكيد خلال عشر دقايق بيكون عندك.',0,'تأكدي من خيار الشحن أول شي، قديش بيكلّف؟'),
    choice('بنبعته عادي، أوفرلك.',10,'المهم يلحقني. شو سعر الإكسبريس؟'),
    choice('بتأكّد من الإكسبريس وبرجعلك بالكلفة قبل التثبيت.',35,'ممتاز، ما بدي أتجاوز ١٬١٨٠ ليرة مع الإكسبريس.')],
   tips:['ثبّتي طلبها بشحن عادي.','تأكّدي من التغطية والكلفة قبل الوعد بالتسليم.','وعديها بوقت أقصر من الوقت المتاح.'],
   lesson:'راجعي التغطية والوقت المتوقع والأجرة قبل ما تثبّتي الإكسبريس.'},
  {name:'سارة',short:'اعتراض على السعر',icon:'message',item:0,limit:550,fee:0,
   ask:'ليش سعر الماسك أغلى؟ شفته بسعر أقل بمحل تاني.',
   brief:'سارة حدّدت سقف ٥٥٠ ليرة مع العادي.',
   replies:[
    choice('خلّينا نقارن نفس الحجم ونفصل الأجرة عن سعره.',35,'نفس الحجم، بدي الإجمالي مع التوصيل لو سمحتي.'),
    choice('أي سعر بتلاقيه رح أعطيك أقل منه.',5,'ما بدي وعد، عطيني سعر واضح مع الأجرة.'),
    choice('يمكن نوعهم مختلف. بتحبّي تعرفي سعري؟',15,'بدي أتأكّد من الحجم والسعر مع التوصيل.')],
   tips:['انتقدي المحل التاني.','اقترحي حسم غير معتمد.','قارني الحجم والتكلفة النهائية من غير ضغط.'],
   lesson:'قارني نفس المنتج والحجم، وافصلي سعره عن أجرة التوصيل.'}
]
const coachGood=[0,2,1,1,2]
const day=[
  {time:'08:30',title:'مسوّقة بحاجة لدعم',icon:'message',signal:'رسالة جديدة',label:'المساندة',
   ask:'وصلتك رسالة خاصة. «عم يسألوني عن سعر القطعة مع التوصيل وما بعرف أحسبه». شو أول خطوة؟',
   opts:[choice('بعطيها رابط المعرض وبستنى.',8,'وصلت للمنتج وبقي سؤالها عن الأجرة.'),
     choice('براجع معها مثال على الخاص وبتأكد إنها جرّبته.',20,'صارت تعرف تفصل سعر القطعة عن أجرة التوصيل.'),
     choice('بعرض رسالتها بالاسم قدّام الفريق.',0,'نشر رسالتها بلا إذن أضعف الثقة. خلي الدعم على الخاص.')],
   lesson:'اسألي عن موضع الصعوبة، جرّبي معها خطوة وتابعي النتيجة.'},
  {time:'10:15',title:'عَ بُعد طلبين',icon:'target',signal:'٨ من ١٠ طلبات',label:'بلوغ الهدف',
   ask:'باقي يوم على هدف الفريق. في زبونتين طلبوا تذكير قبل نهاية الأسبوع. شو بتعملي؟',
   opts:[choice('بنسّق مع المسوّقات تذكير لطيف للّي طلبوه.',20,'الفريق صار عنده خطوتين واضحتين بموافقة الزبونتين.'),
     choice('بعتبر الطلبين مضمونين وبسجّلهن.',0,'التذكير ما بيحسب طلب مؤكد. راجعي حالة كل طلب.'),
     choice('بشارك نسبة التقدّم بس.',10,'عرفوا قديش ضلّ. بعد ناقصهم خطوة عملية.')],
   lesson:'اربطي الفارق عن الهدف بخطوات متابعة تحترم رغبة الزبونة.'},
  {time:'12:45',title:'غياب عن النشاط',icon:'heart',signal:'٧ أيام دون طلب',label:'المتابعة',
   ask:'مسوّقة كانت نشيطة وتوقّفت هالأسبوع. ما وصلك منها سبب. شو بتقترحي؟',
   opts:[choice('بنشر ترتيبها بآخر القائمة.',0,'المقارنة العلنية ممكن تحرجها وتمنعها من طلب مساعدة.'),
     choice('ببعت للكل تنبيه عام.',8,'التنبيه وصل، بس ما عرفنا إذا في عائق.'),
     choice('بطمن عليها عالخاص وبعرض وقت يناسبها للمساعدة.',20,'فتحتيلها مجال تشرح العائق وتختار موعد المتابعة.')],
   lesson:'ابدئي بسؤال خاص واحترمي رغبتها بالتواصل.'},
  {time:'15:00',title:'تحدّي الأسبوع',icon:'gift',signal:'٧ أيام',label:'وضوح التحدّي',
   ask:'بدك تطلقي تحدّي جديد لفريقك. أي إعلان بيساعد الكل يفهم كيف رح تنحسب النتيجة؟',
   opts:[choice('أعلى مبيعات بتربح. منحدّد التفاصيل بعدين.',6,'ما توضّح الموعد ولا كيف بتنحسب المرتجعات.'),
     choice('٣ طلبات مُسلّمة خلال أسبوع، مع توضيح الاستثناءات والمكافأة المعتمدة.',20,'الهدف والمدة وأهلية الطلبات واضحين للمشاركات.'),
     choice('خلّينا نغيّر القواعد بعد ما نشوف النتائج.',0,'تغيير القواعد بعد البداية بيفقد المسابقة مصداقيتها.')],
   lesson:'ثبّتي المدة ومعيار الاحتساب وشروط المكافأة قبل الإعلان.'},
  {time:'17:30',title:'مراجعة آخر النهار',icon:'wallet',signal:'مراجعة الكشف',label:'قراءة الرصيد',
   ask:'الكشف التدريبي فيه ١٢٠ ألف ليرة، منها ٢٠ ألف قيد المراجعة. قديش المتاح بالمثال؟',
   opts:[choice('١٠٠ ألف، وبراجع سبب تعليق الباقي.',20,'فصلتي المبلغ المعلّق عن المتاح وراجعتي مصدر الفرق.'),
     choice('١٢٠ ألف، كامل المبلغ ظاهر بالكشف.',0,'دخلت العشرين المعلّقة بالحساب. المتاح ١٠٠ ألف.'),
     choice('٢٠ ألف، بانتظار مراجعة الباقي.',5,'العشرين قيد المراجعة، والمتاح ١٠٠ ألف.')],
   lesson:'راجعي حالة كل حركة قبل الاعتماد على الإجمالي.'}
]
const $storage='nc4.challenge.'
const memory=new Map()
const read=k=>{try{return memory.has(k)?memory.get(k):sessionStorage.getItem($storage+k)}catch{return null}}
const write=(k,v)=>{memory.set(k,v);try{if(v===null)sessionStorage.removeItem($storage+k);else sessionStorage.setItem($storage+k,v)}catch{}}
const img=i=>'<img class="cx-product" alt="" width="70" height="70" src="order/'+products[i].img+'.webp">'
const portrait=k=>'<img class="cx-face" alt="" width="76" height="76" src="assets/'+(k==='team'?'supervisor':'marketer')+'.webp">'
const button=(op,label,icon='',cls='cx-link',args='')=>'<button type="button" class="'+cls+'" data-cx="'+op+'" '+args+'>'+(icon?I(icon):'')+'<span>'+label+'</span></button>'
const primary=(op,label,icon='arrow',disabled=false)=>button(op,label,icon,'nc-primary',disabled?'disabled':'')
const secondary=(op,label,icon='right')=>button(op,label,icon,'nc-secondary')
const hint=(text,ico='info')=>'<p class="cx-hint">'+I(ico)+'<span>'+text+'</span></p>'
const tag=(name,text)=>'<span class="cx-tag">'+I(name)+text+'</span>'
const question=(name,text)=>'<div class="cx-quote">'+I('message')+'<div><b>'+name+'</b><p>'+text+'</p></div></div>'
const intro=(type,title,body)=>'<div class="cx-intro">'+(type==='pair'?'<div class="cx-duo">'+portrait('team')+portrait('sale')+'</div>':portrait(type))+'<div><h3>'+title+'</h3><p>'+body+'</p></div></div>'
const circle=(s,max=100)=>'<div class="cx-orbit" style="--cx-score:'+s/max*100+'%"><strong>'+s+'</strong><small>من '+max+'</small></div>'
const compact=(label,value)=>'<div class="cx-row"><span>'+label+'</span><b>'+(/^\d+ \/ \d+$/.test(value)?'<bdi dir="ltr">'+value+'</bdi>':value)+'</b></div>'
const pairNav=()=>button('pair','التدريب الثنائي','team')
const retry=()=>button('saleRetry','أعيدي المحاولة','refresh')
const access=()=>primary('access',nc.esc(nc.config.cta),'phone')
const practice='كل الأرقام تدريبية. التجربة ما بتنشئ طلب ولا بتغيّر رصيدك.'
function opts(answers,selected){
  return '<div class="cx-options" role="group" aria-label="اختاري إجابة">'+answers.map((a,i)=>button('answer',a.title||a,'','cx-option','aria-pressed="'+(selected===i)+'" data-k="'+i+'"')).join('')+'</div>'
}
let dialog=null,view='',sale=null,team=null,invite=null,coach=null,timer=0,last=0,pausedAt='',localPair=false
const now=()=>performance.now()
const inClock=()=>['reply','price','closing'].includes(view)&&sale?.timed
const halt=()=>{clearInterval(timer);timer=0}
function close(){
  halt()
  if(dialog?.open)dialog.close()
}
function soundState(){
  const b=dialog?.querySelector('[data-cx="sound"]')
  if(!b)return
  const on=nc.sound()
  b.innerHTML=I(on?'sound':'mute')
  b.setAttribute('aria-label',on?'كتم الصوت':'تشغيل الصوت')
  b.setAttribute('aria-pressed',String(on))
}
window.addEventListener('nc:sound',soundState)
function show(name,title,body,footer='',back=false){
  halt()
  view=name
  if(!dialog?.open){
    const d=nc.modal({title,body:'',className:'cx-sheet',width:586,onClose:()=>{
      if(d!==dialog)return
      if(inClock())tick(false)
      if(inClock())rememberSale()
      halt();dialog=null
    }})
    dialog=d
    $('.nc-x',d).insertAdjacentHTML('beforebegin',button('sound','','','cx-sound'))
    soundState()
    d.addEventListener('click',action)
    d.addEventListener('input',event=>{
      if(event.target.matches('[data-cx-margin]'))setPrice(Number(event.target.value))
    })
    d.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&event.target.id==='cx-import'){event.preventDefault();useCode()}
    })
  }
  dialog.dataset.cxView=name
  const head=$('.nc-title'),middle=$('.nc-body'),foot=$('.nc-foot')
  head.textContent=title
  head.tabIndex=-1
  middle.innerHTML='<div class="cx-main">'+body+'</div>'
  foot.innerHTML=footer?'<div class="cx-actions">'+footer+'</div>':''
  middle.scrollTop=0;foot.scrollTop=0
  head.focus({preventScroll:true})
  nc.play($('.cx-main'),[{opacity:.24,transform:'translateX('+(back?18:-18)+'px)'},{opacity:1,transform:'none'}],325)
  nc.play($('.cx-actions'),[{opacity:.35,transform:'translateY(8px)'},{opacity:1,transform:'none'}],255)
  if(inClock()){
    last=now();tick()
    timer=setInterval(tick,150)
  }
}
function tick(render=true){
  if(!inClock())return halt()
  const t=now()
  sale.ms=Math.max(0,sale.ms-Math.max(0,t-last));last=t
  if(!render||!dialog?.open)return
  if(!sale.ms){pauseSale();return}
  const out=$('.cx-clock')
  const seconds=Math.ceil(sale.ms/1000)
  if(out&&out.dataset.sec!==String(seconds)){
    out.dataset.sec=String(seconds)
    out.setAttribute('aria-label','بقي '+seconds+' ثانية، أوقفي العدّ مؤقتًا')
    $('b',out).textContent=seconds+' ث'
    out.classList.toggle('cx-urgent',seconds<=10)
    out.style.setProperty('--cx-seconds',sale.ms/600+'%')
    if(seconds<=3)nc.fx('tick')
    rememberSale()
  }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&dialog?.open&&inClock())pauseSale()})
window.addEventListener('pagehide',()=>{if(dialog?.open&&inClock())pauseSale()})
// Remembers the step it showed last, so only a step forward fills.
let reached={}
const mark=(n,total,words)=>{
 const key=words+total,from=reached.key===key?reached.n:n
 reached={key,n}
 return '<div class="cx-progress"><span>'+words+' · '+n+' من '+total+'</span><div aria-hidden="true">'+Array.from({length:total},(_,i)=>'<i class="'+(n>i?'cx-fill'+(i>=from&&!nc.reduced()?' is-new':''):'')+'"></i>').join('')+'</div></div>'
}
const freshSale=(id=0,timed=true,pair=false)=>({id,timed,pair,ms:60000,reply:-1,closing:-1,fee:0,margin:products[scenes[id].item].start})
const scene=()=>scenes[sale.id]
const prod=s=>products[scenes[s.id].item]
const fee=s=>s.fee?100:50
const total=s=>prod(s).cost+s.margin+fee(s)
const integer=(value,start,end)=>Number.isInteger(value)&&value>=start&&value<=end
function validSale(s,filled=true){
  return !!s&&integer(s.id,0,4)&&integer(s.reply,filled?0:-1,2)&&integer(s.closing,filled?0:-1,2)&&integer(s.margin,0,prod(s).cap)&&integer(s.fee,0,1)
}
function rememberSale(){
  if(['reply','price','closing'].includes(view))write('sale',JSON.stringify({...sale,step:view}))
}
function storedSale(){
  try{
    const s=JSON.parse(read('sale'))
    if(validSale(s,false)&&['reply','price','closing'].includes(s.step)&&(s.step==='reply'||s.reply!==-1)&&typeof s.ms==='number'&&s.ms>=0&&s.ms<=60000&&typeof s.timed==='boolean'&&typeof s.pair==='boolean')return s
  }catch{}
  return null
}
function hSale(){
  return '<div class="cx-top">'+mark(['reply','price','closing'].indexOf(sale.step)+1,3,scene().short)+(sale.timed?button('pause','<b>٦٠ ث</b>','pause','cx-clock','aria-label="إيقاف العد التنازلي مؤقتًا"'):tag('clock','بلا وقت'))+'</div>'
}
function chooseSale(pair=false){
  const stored=storedSale()
  sale=freshSale(0,true,pair)
  const cards=scenes.map((s,i)=>button('scenario','<b>'+s.name+'</b> · '+s.short,s.icon,'cx-scene','data-k="'+i+'" aria-pressed="'+(i===0)+'"')).join('')
  show('choose',pair?'تدريب ثنائي · دور المسوّقة':'أول بيعة بـ ٦٠ ثانية',
    intro('sale','مين زبونتك اليوم؟','ردّي على الرسالة، سعّري العرض واختاري كيف تنهي المحادثة.')+
    (stored?button('saleResume','كمّلي مع '+scenes[stored.id].name+' من وين وقفتي','play','cx-resume'):'')+
    '<div class="cx-scenes">'+cards+'</div><div class="cx-switch" role="group" aria-label="مدة التدريب">'+
    button('timed','٦٠ ثانية','clock','cx-mode','aria-pressed="true"')+button('untimed','بلا توقيت','leaf','cx-mode','aria-pressed="false"')+'</div>'+
    hint(pair?'بعد عرضك عطِي الدور للمشرفة برابط أو على نفس الجهاز.':practice),
    secondary(pair?'pair':'close',pair?'رجوع':'إغلاق',pair?'right':'close')+primary('begin','بلّشي مع نور','play'))
}
function beginSale(){
  nc.track('sale_start')
  nc.fx('whoosh')
  playSale('reply')
}
function pauseSale(){
  if(!inClock())return
  tick(false)
  pausedAt=view;rememberSale()
  const timeout=!sale.ms
  show('paused',timeout?'خلصت الدقيقة':'استراحة قصيرة',
    '<div class="cx-center">'+L(70,timeout?'idle':'loading')+'<h3>'+(timeout?'خدي وقتك، إجاباتك محفوظة.':'باقي '+Math.ceil(sale.ms/1000)+' ثانية')+'</h3><p>التقييم حسب القرارات، والوقت للتحدّي بس.</p></div>'+
    (timeout?retry():button('free','كمّلي بلا توقيت','leaf')),
    secondary('choose','الحالات')+primary(timeout?'free':'resume',timeout?'كمّلي بلا توقيت':'تابعي التحدّي','play'))
}
function priceScore(s){
  return (total(s)<=scenes[s.id].limit?20:0)+(s.fee===scenes[s.id].fee?15:0)+(s.margin>0?5:0)
}
function reaction(s){
  const sc=scenes[s.id]
  if(s.fee!==sc.fee)return sc.fee?'بس أنا طلبت إكسبريس، فيك تراجعي طريقة الشحن؟':'ليش الشحن إكسبريس؟ العادي بكفّيني.'
  if(total(s)>sc.limit)return 'المبلغ فوق ميزانيتي. فيك تراجعي السعر قبل ما نكمّل؟'
  return 'مناسب إلي. قبل ما أكّد، فيك تبعتيلي التفاصيل النهائية؟'
}
function closings(s){
  const ready=s.fee===scenes[s.id].fee&&total(s)<=scenes[s.id].limit
  return ready?[
    choice('بثبّته فورًا قبل ما يخلص.',0,'انطري موافقة الزبونة بعد ما تشوف كل التفاصيل.'),
    choice('برسل اسم المنتج والسعر والأجرة وبستنى تأكيدك.',25,'الملخّص والموافقة الواضحة بيقلّلوا سوء الفهم.'),
    choice('ببعتلك صورة المنتج بس.',10,'ضيفي أجرة التوصيل والإجمالي مع الصورة.')]:[
    choice('معك حق. براجع العرض وبرجعلك قبل أي تثبيت.',25,'حافظتي على ثقتها. راجعي العرض قبل متابعة الطلب.'),
    choice('ما في مشكلة، رح ثبّته متل ما هو.',0,'توقّفي وقت يكون في اعتراض على السعر أو التوصيل.'),
    choice('خلص، منأجّل الطلب.',10,'تجنّبتي تثبيت غير مناسب. اقترحي تعديل واضح أولًا.')]
}
function evaluate(s){
  const sc=scenes[s.id],reply=sc.replies[s.reply],end=closings(s)[s.closing],pricing=priceScore(s)
  return {score:reply.pts+pricing+end.pts,reply,pricing,end,good:reply.pts>=15&&pricing>=35&&end.pts===25}
}
function pricing(s){
  const p=prod(s),sc=scenes[s.id]
  return '<div class="cx-price"><div class="cx-goods">'+img(sc.item)+'<div><b>'+p.name+'</b><span>سعر الشركة '+money(p.cost)+'</span></div></div>'+
    '<div class="cx-row"><label for="cx-margin">ربحك المقترح</label><strong data-cx-profit></strong></div>'+
    '<div class="cx-slider">'+button('more','','plus','cx-step','aria-label="زيادة الربح ليرة واحدة"')+
    '<input type="range" id="cx-margin" data-cx-margin min="0" max="'+p.cap+'" step="1" value="'+s.margin+'">'+button('less','','minus','cx-step','aria-label="تخفيض الربح ليرة واحدة"')+'</div>'+
    '<div class="cx-switch" role="group" aria-label="التوصيل">'+[0,1].map(i=>button('delivery',(i?'إكسبريس':'عادي')+' '+money(i?100:50),'','cx-mode','data-k="'+i+'"')).join('')+'</div>'+
    '<div class="cx-total"><span>الإجمالي على '+sc.name+'</span><strong data-cx-total></strong></div>'+
    '<p class="cx-note" role="status"></p></div>'
}
const workingPrice=()=>view==='coach'?coach:sale
function setPrice(value,initial=false){
  const s=workingPrice(),sc=scenes[s.id]
  const old=s.margin
  s.margin=Math.max(0,Math.min(prod(s).cap,Math.round(value)))
  const slider=$('[data-cx-margin]')
  slider.value=String(s.margin);slider.setAttribute('aria-valuetext',s.margin+' ليرة سورية')
  $('[data-cx="more"]').disabled=s.margin===prod(s).cap
  $('[data-cx="less"]').disabled=s.margin===0
  list('[data-cx="delivery"]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.k===s.fee)))
  $('[data-cx-total]').innerHTML=money(total(s))
  $('[data-cx-profit]').innerHTML=money(s.margin)
  const over=total(s)-sc.limit
  const messages=[
    over>0?'فوق الميزانية بـ '+money(over):'ضمن الميزانية',
    sc.fee!==s.fee?'راجعي نوع التوصيل':'',
    s.margin===0?'ما في ربح على القطعة':''
  ]
  $('.cx-note').innerHTML=messages.filter(Boolean).join(' · ')
  $('.cx-note').classList.toggle('cx-warn',priceScore(s)<40)
  if(!initial){
    if(view==='price'){sale.closing=-1;rememberSale()}
    if(old!==s.margin)nc.fx('tick')
    nc.play($('[data-cx-total]'),[{transform:'translateY(3px)'},{transform:'none'}],180)
  }
}
function offer(s){
  return '<div class="cx-offer">'+img(scenes[s.id].item)+'<div><b>'+prod(s).name+'</b><span>'+(s.fee?'إكسبريس':'عادي')+' · ربح '+money(s.margin)+'</span></div><strong>'+money(total(s))+'</strong></div>'
}
function playSale(step,back=false){
  sale.step=step
  const sc=scene()
  const opening=step==='reply',price=step==='price'
  let body=hSale(),foot
  if(opening){
    body+=question(sc.name,sc.ask)+hint(sc.brief,'leaf')+opts(sc.replies,sale.reply)
    foot=secondary('choose','الحالات')+primary('price','ردّي وسعّري','send',sale.reply<0)
  }else if(price){
    body+=question(sc.name,sc.replies[sale.reply].feedback)+hint(sc.brief,'wallet')+pricing(sale)
    foot=secondary('reply','غيّري الرد')+primary('closing','اعرضي السعر','send')
  }else{
    body+=offer(sale)+question(sc.name,reaction(sale))+opts(closings(sale),sale.closing)+
      (sale.pair?'':button('handoff','كمّلي التحدّي مع مشرفتك','team','cx-link',sale.closing<0?'disabled':''))
    foot=secondary('price','عدّلي السعر')+primary('settle',sale.pair?'دور المشرفة':'شوفي النتيجة','check',sale.closing<0)
  }
  show(step,opening?'شو رح تردّي؟':price?'سعّري عرضك':'كيف بتكمّلي؟',body,foot,back)
  if(price)setPrice(sale.margin,true)
  rememberSale()
}
function report(score,title,text){
  return '<div class="cx-banner">'+circle(score)+'<div>'+L(46,'success')+'<h3>'+title+'</h3><p>'+text+'</p></div></div>'
}
function best(key,score){
  const old=Number(read('best.'+key))
  const top=Math.max(score,integer(old,0,100)?old:0)
  write('best.'+key,String(top))
  return '<span class="cx-best">'+I('star')+' أعلى تقييم بهالجلسة '+top+' من ١٠٠</span>'
}
function settle(pair){
  if(!validSale(sale))return
  halt()
  write('sale',null);nc.track('sale_done')
  if(pair){createInvitation(sale);return}
  const {score,good}=evaluate(sale)
  nc.fx(good?'done':'ok')
  saleReport()
}
function saleReport(){
  const sc=scene(),{score,good,reply,pricing,end}=evaluate(sale)
  const target=sc.limit-prod(sale).cost-fee(sc)
  const priceTip='مع التوصيل '+(sc.fee?'الإكسبريس':'العادي')+'، ربح لحدّ '+money(target)+' بيخلّي العرض ضمن ميزانية '+sc.name+'.'
  const feedback=pricing<40?priceTip:reply.pts<35?sc.lesson:end.feedback
  show('saleReport','نتيجة التحدّي',
    report(score,good?'عرضك جاهز للتأكيد':'بدنا نراجع العرض',sc.name+' · '+sc.short)+
    offer(sale)+
    '<div class="cx-break">'+compact('فهم الطلب',reply.pts+' / 35')+compact('السعر والتوصيل',pricing+' / 40')+compact('طريقة الإنهاء',end.pts+' / 25')+'</div>'+
    hint(feedback,'leaf')+
    '<details class="cx-details"><summary>كيف انحسبت النتيجة؟</summary><p>'+sc.lesson+'</p><p>٢٠ للميزانية، ١٥ لطريقة التوصيل، و٥ لوجود هامش ربح. '+priceTip+'</p><p>'+end.feedback+'</p></details>'+
    best('sale.'+sale.id,score)+'<div class="cx-nav">'+button('invite','راجعيها مع مشرفتك','team')+button('choose','حالة تانية','message')+'</div>',
    secondary('saleRetry','إعادة','refresh')+access())
}
// A supervisor's score uses only confirmed choices. A revision replaces its original contribution.
function storedTeam(){
  try{
    const obj=JSON.parse(read('day'))
    if(obj&&Array.isArray(obj.answers)&&obj.answers.length===5&&obj.answers.every(n=>integer(n,-1,2))&&integer(obj.step,0,4)&&obj.answers.slice(0,obj.step).every(n=>n>=0)){
      const review=obj.review===true&&obj.answers.every(n=>n>=0)
      return {answers:obj.answers,step:obj.step,review}
    }
  }catch{}
  return null
}
const rememberTeam=()=>write('day',JSON.stringify(team))
function teamIntro(){
  const draft=storedTeam()
  show('dayIntro','يومك كمشرفة',
    intro('team','من أول رسالة لآخر كشف','خمس محطّات. مع كل قرار بتشوفي أثره على الفريق وبتقدري تغيّريه.')+
    (draft?button('dayResume','تابعي من «'+day[draft.step].title+'»','play','cx-resume'):'')+
    '<ol class="cx-schedule">'+day.map(t=>'<li><bdi dir="ltr">'+t.time+'</bdi>'+I(t.icon)+'<span>'+t.title+'</span></li>').join('')+'</ol>'+
    hint('يوم تدريبي بلا مؤقّت. تقييمك من ١٠٠، وكل قرار إله ٢٠ نقطة.'),
    secondary('close','إغلاق','close')+primary('dayStart',draft?'يوم جديد':'ابدئي يومك','sun'))
}
const dayPoints=(count=5)=>team.answers.slice(0,count).reduce((sum,a,i)=>sum+(day[i].opts[a]?.pts||0),0)
function playTeam(back=false){
  const i=team.step,t=day[i],selected=team.answers[i]
  rememberTeam()
  show('dayTask',t.title,
    '<div class="cx-top">'+mark(i+1,5,'قرار')+tag(i<3?'sun':'clock','<bdi dir="ltr">'+t.time+'</bdi>')+'</div>'+
    '<div class="cx-metric">'+I(t.icon)+'<div><b>'+t.signal+'</b><small>تقييمك قبل القرار '+dayPoints(i)+' من ١٠٠</small></div>'+
    (i===1?'<div class="cx-sprouts" role="img" aria-label="تحقّق ثمانية من عشرة">'+Array.from({length:10},(_,j)=>'<i class="'+(j<8?'cx-on':'')+'" style="--cx-i:'+j+'"></i>').join('')+'</div>':'')+'</div>'+
    '<p class="cx-question">'+t.ask+'</p>'+opts(t.opts,selected),
    secondary(i?'dayPrev':'dayIntro','رجوع')+primary('impact','شوفي الأثر','chart',selected<0),back)
}
function impact(){
  const i=team.step,t=day[i],a=t.opts[team.answers[i]]
  if(!a)return
  nc.fx(a.pts===20?'goal':'pop')
  show('impact','أثر قرارك',
    '<div class="cx-top">'+mark(i+1,5,'قرار')+tag(t.icon,t.label)+'</div>'+
    '<div class="cx-impact">'+circle(a.pts,20)+'<div><b>'+a.title+'</b><p>'+a.feedback+'</p></div></div>'+
    '<div class="cx-status">'+compact('تقييم الفريق لحدّ هلّق',dayPoints(i+1)+' / 100')+'<div class="cx-meter"><i style="width:'+dayPoints(i+1)+'%"></i></div></div>'+
    hint(t.lesson,'leaf')+(i<4?'<div class="cx-next">'+I(day[i+1].icon)+'المحطّة الجاية · '+day[i+1].title+'</div>':''),
    secondary('dayEdit','عدّلي','edit')+primary('dayNext',i===4||team.review?'حصيلة اليوم':'كمّلي يومك',i===4?'check':'arrow'))
}
function dayReport(){
  const score=dayPoints(),first=day.findIndex((t,i)=>t.opts[team.answers[i]].pts!==20)
  write('day',null);if(!team.review)nc.track('day_done');nc.fx('done')
  show('dayReport','حصيلة الفريق',
    report(score,score>=80?'يوم متوازن':'بكرا فرصة نطوّر','تقييم يوم الإشراف التجريبي')+
    '<div class="cx-results">'+day.map((t,i)=>button('dayReview','<span>'+t.label+'</span><bdi dir="ltr">'+t.opts[team.answers[i]].pts+' / 20</bdi>'+I('left'),t.icon,'cx-recap','data-k="'+i+'" aria-label="مراجعة '+t.label+'، '+t.opts[team.answers[i]].pts+' من ٢٠"')).join('')+'</div>'+
    hint(first<0?'راجعتي كل الحالات. فيك تعيدي اليوم وتجرّبي مسارات مختلفة.':day[first].lesson,'leaf')+
    best('team',score)+pairNav(),
    secondary('dayStart','يوم جديد','refresh')+access())
}
// A pair is a manual relay. No network, free text, account identifier or customer data in the fragment.
// NC4-<minute>-<round>-<scene,opening,delivery,closing,margin steps>-<I | D | R+advice,delivery,steps>
const fragment='#nc-pair='
const minute=()=>Math.floor(Date.now()/60000)
const digits=n=>String(n).padStart(3,'0')
const INVALID='الرمز غير مكتمل أو صيغته غير معروفة. انسخي الرمز كامل وجرّبي من جديد.'
const EXPIRED='انتهت مهلة الـ٢٤ ساعة. اطلبي دعوة جديدة أو جرّبي نفس الحالة من البداية.'
function encodeSale(s){
  return ''+s.id+s.reply+s.fee+s.closing+digits(s.margin)
}
function decode(raw){
  let code=String(raw||'').trim()
  if(code.length>1024)return {error:INVALID}
  if(/^https?:\/\//i.test(code)){
    try{
      const url=new URL(code)
      if(!url.hash.startsWith(fragment))return {error:INVALID}
      code=url.hash.slice(fragment.length)
    }catch{return {error:INVALID}}
  }
  if(code.startsWith(fragment))code=code.slice(fragment.length)
  code=code.toUpperCase()
  const match=/^NC4-([0-9A-Z]{5,7})-([0-9A-Z]{6})-([0-4][0-2][01][0-2][0-9]{3})-(I|D|R[0-2][01][0-9]{3})$/.exec(code)
  if(!match)return {error:INVALID}
  const [,stamp,,fields,lastPart]=match
  const stampN=parseInt(stamp,36)
  if(stampN>minute()+2)return {error:'وقت الدعوة لسا ما وصل. راجعي ساعة الجهاز أو اطلبي رمز جديد.'}
  const s={id:+fields[0],reply:+fields[1],fee:+fields[2],closing:+fields[3],margin:+fields.slice(4)}
  if(!validSale(s))return {error:INVALID}
  const result=lastPart[0]==='R'?{...s,advice:+lastPart[1],fee:+lastPart[2],margin:+lastPart.slice(3)}:null
  if(result&&!validSale(result))return {error:INVALID}
  const base=code.slice(0,code.lastIndexOf('-')+1)
  const packet={code,base,s,kind:lastPart[0],result,at:stampN}
  if(minute()-stampN>=1440)packet.error=EXPIRED
  return packet
}
function generate(s){
  const nonce=Math.floor(Math.random()*2176782336).toString(36).padStart(6,'0')
  return decode('NC4-'+minute().toString(36)+'-'+nonce+'-'+encodeSale(s)+'-I')
}
function urlFor(packet){
  if(!/^https?:$/.test(location.protocol))return ''
  return location.origin+location.pathname+fragment+packet.code
}
function exportTools(packet,reply=false){
  const url=urlFor(packet)
  return '<div class="cx-code"><label for="cx-pass">'+(reply?'رمز الردّ':'رمز الدعوة')+'</label>'+
    '<input id="cx-pass" readonly dir="ltr" value="'+E(packet.code)+'" spellcheck="false">'+
    '<div class="cx-nav">'+button('copy','نسخ الرمز','copy')+(url?button('copyUrl',reply?'نسخ رابط الردّ':'نسخ رابط الدعوة','link'):'')+'</div>'+
    '<div class="cx-copy-state" role="status"></div></div>'
}
async function copyCode(link){
  const d=dialog,field=$('#cx-pass',d),packet=decode(field.value)
  if(packet.error){issue(packet);return}
  const text=link?urlFor(packet):packet.code
  const note=$('.cx-copy-state',d)
  try{
    if(!navigator.clipboard?.writeText)throw Error()
    await navigator.clipboard.writeText(text)
    if(!d.open||!note.isConnected)return
    note.textContent=link?'نسخنا الرابط. شاركيه بنفسك.':'نسخنا الرمز. شاركيه بنفسك.'
    nc.fx('ok')
  }catch{
    if(!d.open||!note.isConnected)return
    let manual=$('.cx-manual',d)
    if(!manual){
      manual=document.createElement('input');manual.dir='ltr';manual.className='cx-manual';manual.readOnly=true
      manual.setAttribute('aria-label','نسخ يدوي');note.before(manual)
    }
    manual.value=text;manual.focus();manual.select()
    note.textContent='النسخ التلقائي مو متاح، اختاري «نسخ» للنص المحدّد.'
    nc.fx('pop')
  }
}
function pairHub(){
  const mine=decode(read('outgoing')),recent=decode(read('combined')),reply=decode(read('reply'))
  show('pairHub','تحدّي عَ شاشتين',
    intro('pair','بيعة واحدة، قرار مشترك','المسوّقة بتجهّز العرض. المشرفة بتراجع السعر وبتقترح خطوة، وبترجّع النتيجة للمسوّقة.')+
    '<div class="cx-relay"><span>'+I('message')+'عرض</span><i></i><span>'+I('team')+'مراجعة</span><i></i><span>'+I('star')+'نتيجة</span></div>'+
    (mine.kind==='I'?button('pending',mine.error?'جدّدي الدعوة المنتهية':'تابعي دعوتك إلى المشرفة','link','cx-resume'):'')+
    (!recent.error&&recent.kind==='R'?button('recent','آخر نتيجة مشتركة','star','cx-resume'):'')+
    (!reply.error&&reply.kind!=='I'?button('lastReply','ارجعي لرمز الردّ','send','cx-resume'):'')+
    hint('رابط أو رمز لمدة ٢٤ ساعة، أو على نفس الجهاز. الرمز بيحمل اختيارات التدريب فقط. النتيجة محلية وبترجع بنسخ الردّ يدويًا.','shield'),
    secondary('import','معي رمز','link')+primary('pairStart','ابدئي كمسوّقة','play'))
}
function createInvitation(s){
  if(!validSale(s))return
  invite=generate(s);localPair=false
  write('outgoing',invite.code)
  nc.track('pair_start');nc.fx('send')
  handoff()
}
function validInvitation(){
  const test=decode(invite?.code)
  if(!test.error)return true
  issue(test);return false
}
function handoff(){
  if(!validInvitation())return
  const sc=scenes[invite.s.id]
  show('handoff','هلّق دور المشرفة',
    intro('pair','تحدّي '+sc.name+' · '+sc.short,'شاركي الدعوة مع مشرفتك. لما توصلك النتيجة ارجعي لهون والصقي ردّها.')+
    offer(invite.s)+exportTools(invite)+
    hint(urlFor(invite)?'الدعوة صالحة ٢٤ ساعة. ما في إرسال تلقائي أو بيانات شخصية.':'بالنسخة المحلية شاركي الرمز فقط. صلاحيته ٢٤ ساعة.','shield')+
    '<div class="cx-nav">'+button('same','كمّلوا عَ نفس الجهاز','phone')+button('renew','رمز جديد','refresh')+'</div>',
    secondary('pair','رجوع')+primary('importResponse','وصلني الردّ','message'))
}
function join(){
  if(!validInvitation())return
  const s=invite.s,sc=scenes[s.id]
  show('join','دعوة للمشرفة',
    intro('pair','ساعدي المسوّقة بعرضها','راجعي مثال '+sc.name+'، اختاري نصيحة وعدّلي السعر إذا لزم.')+
    question(sc.name,sc.ask)+offer(s)+hint(localPair?'مرّري الجهاز للمشرفة. ما رح تنبعت أي بيانات.':'المثال تدريبي. رح تقدرِي ترجّعي النتيجة بالرمز من دون مشاركة أي بيانات شخصية.','shield'),
    secondary('decline','بعتذر','close')+primary('join','بشارك','team'))
}
function startCoach(){
  if(!validInvitation())return
  coach={...invite.s,advice:-1}
  doCoach()
}
function doCoach(back=false){
  const s=invite.s,sc=scenes[s.id]
  show('advise','شو بتنصحي المسوّقة؟',
    mark(1,2,'المشرفة')+question(sc.name,sc.ask)+
    '<div class="cx-review"><b>ردّ المسوّقة</b><p>'+sc.replies[s.reply].title+'</p></div>'+
    opts(sc.tips,coach.advice),secondary('joinView','رجوع')+primary('coach','راجعي الأرقام','wallet',coach.advice<0),back)
}
function coachPrice(){
  const sc=scenes[coach.id]
  show('coach','مراجعة العرض',
    mark(2,2,'المشرفة')+hint('عرض المسوّقة '+money(total(invite.s))+' · '+sc.brief,'message')+pricing(coach),
    secondary('advise','النصيحة')+primary('combined','شوفي النتيجة','check'))
  setPrice(coach.margin,true)
}
function decline(){
  if(!validInvitation())return
  const packet=decode(invite.base+'D')
  if(!localPair)write('reply',packet.code)
  show('declined','الاعتذار عن المشاركة',
    intro('pair','منتركها لوقت تاني',localPair?'فيكن ترجعوا للدعوة نفسها خلال ٢٤ ساعة.':'ما أرسلنا شي. إذا حبيتي تخبري المسوّقة، انسخي رمز الاعتذار وابعتيه إلها.')+
    (localPair?'':exportTools(packet,true)),
    secondary('joinView','تراجعي')+primary('close','إغلاق','check'))
}
function combined(packet,mode){
  const s=packet.s,c=packet.result,sc=scenes[s.id]
  const salePoints=evaluate(s).score,coachPoints=(c.advice===coachGood[s.id]?60:0)+priceScore(c)
  const score=Math.round((salePoints+coachPoints)/2)
  const sending=mode==='reply'
  if(mode!=='view'){
    const key='pairCount.'+packet.base
    if(!read(key)){nc.track('pair_done');write(key,'1')}
    nc.fx('done')
    write('combined',packet.code)
    if(sending)write('reply',packet.code)
    if(!sending&&decode(read('outgoing')).base===packet.base)write('outgoing',null)
  }
  show('combined','نتيجتكن سوا',
    report(score,sc.short,'متوسط تقييم المسوّقة والمشرفة')+
    '<div class="cx-break">'+compact('المسوّقة',salePoints+' / 100')+compact('مشرفة الفريق',coachPoints+' / 100')+
    compact('العرض الأصلي',money(total(s)))+compact('بعد المراجعة',money(total(c)))+'</div>'+
    hint(c.advice===coachGood[s.id]?sc.lesson:'نصيحة أقوى · '+sc.tips[coachGood[s.id]],'leaf')+
    '<details class="cx-details"><summary>راجعي القرارين</summary><p>'+sc.replies[s.reply].title+'</p><p>'+closings(s)[s.closing].title+'</p><p>نصيحة المشرفة · '+sc.tips[c.advice]+'</p><p>٦٠ نقطة للنصيحة و٤٠ للتسعير والتوصيل. التقييم محلي للتدريب فقط.</p></details>'+
    (sending?hint('انسخي الردّ وابعتيه للمسوّقة لتشوف نتيجتكن.','send')+exportTools(packet,true):'')+
    button('pair','تحدّي ثنائي جديد','refresh'),
    secondary('close','إغلاق','close')+access())
}
let expected=null,broken=null
function importView(response){
  expected=response?invite?.base:null
  show('import',response?'استلام الردّ':'افتحي التحدّي',
    intro('pair',response?'وصلك ردّ المشرفة؟':'معك دعوة أو ردّ؟','الصقي الرابط أو الرمز كامل متل ما وصلك.')+
    '<label class="cx-form" for="cx-import">الرابط أو الرمز<input id="cx-import" autocomplete="off" autocapitalize="off" spellcheck="false" dir="ltr" maxlength="1024" placeholder="NC4-…"></label>'+
    '<p class="cx-invalid" role="alert"></p>'+hint('منقرأ رمز التدريب على جهازك فقط. ما منفتح روابط خارجية.','shield'),
    secondary(response?'pending':'pair','رجوع')+primary('useCode','تحقّقي من الرمز','check'))
}
function useCode(){
  const field=$('#cx-import'),packet=decode(field.value)
  let problem=packet.error
  if(!problem&&expected&&(packet.kind==='I'||packet.base!==expected))problem='هالردّ ما بيطابق دعوتك. تأكّدي إنّه رمز الجواب لنفس التحدّي.'
  if(problem&&problem!==EXPIRED){
    $('.cx-invalid').textContent=problem
    field.setAttribute('aria-invalid','true');field.focus();field.select()
    nc.fx('error');return
  }
  resolvePacket(packet)
}
function resolvePacket(packet){
  if(packet.error){issue(packet);return}
  localPair=false
  invite=decode(packet.base+'I')
  if(packet.kind==='I'){join();return}
  if(packet.kind==='D'){
    show('declinedReply','ردّ المشرفة',
      intro('pair','المشرفة اعتذرت','فيك تجدّدي الدعوة أو تكمّلي التدريب مع مشرفة على جهازك.')+
      offer(packet.s)+button('same','على نفس الجهاز','phone'),
      secondary('pair','رجوع')+primary('renew','دعوة جديدة','refresh'))
    return
  }
  combined(packet,'received')
}
function issue(packet){
  broken=packet
  const expired=packet.error===EXPIRED
  show('invalid',expired?'انتهت الدعوة':'تعذّر فتح التحدّي',
    '<div class="cx-center">'+I('clock')+'<h3>'+(expired?'منجرّب من جديد؟':'راجعي رمز التحدّي')+'</h3><p>'+E(packet.error||INVALID)+'</p></div>'+
    (expired?button('tryAgain','جرّبي نفس الحالة من جديد','refresh'):'')+
    (expired&&decode(read('outgoing')).base===packet.base?button('reissue','جدّدي دعوتك','link'):''),
    secondary('pair','رجوع')+primary('import','أدخلي رمز جديد','link'))
}
function select(b){
  list('[data-cx="'+b.dataset.cx+'"]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)))
  nc.fx('tab')
}
function action(event){
  const b=event.target.closest('[data-cx]')
  if(!b||b.disabled||!dialog?.open||!dialog.contains(b))return
  const op=b.dataset.cx,k=Number(b.dataset.k)
  if(inClock()){
    tick()
    if(view==='paused')return
  }
  if(['coach','advise','join','handoff'].includes(view)&&!['pair','close','renew'].includes(op)&&!validInvitation())return
  switch(op){
    case 'sound':nc.toggleSound();soundState();break
    case 'close': close();break
    case 'access': close();nc.access();break
    case 'choose': chooseSale(sale.pair);break
    case 'scenario':
      select(b);sale.id=k
      $('[data-cx="begin"] span').textContent='بلّشي مع '+scene().name
      break
    case 'timed':
    case 'untimed':
      sale.timed=op==='timed'
      list('.cx-mode').forEach(el=>el.setAttribute('aria-pressed',String(el===b)))
      nc.fx('tab')
      break
    case 'begin':
      sale.margin=prod(sale).start
      beginSale();break
    case 'pause':pauseSale();break
    case 'resume':playSale(pausedAt);break
    case 'saleResume':
      sale=storedSale()||freshSale()
      if(sale.ms<=0)sale.timed=false
      playSale(sale.step||'reply');break
    case 'free':sale.timed=false;playSale(pausedAt);break
    case 'saleRetry':
      sale=freshSale(sale.id,sale.timed,sale.pair)
      beginSale();break
    case 'answer':
      if(view==='reply'){sale.reply=k;rememberSale()}
      if(view==='closing'){sale.closing=k;rememberSale()}
      if(view==='dayTask'){team.answers[team.step]=k;rememberTeam()}
      if(view==='advise')coach.advice=k
      select(b)
      $('.nc-foot .nc-primary').disabled=false
      if($('[data-cx="handoff"]'))$('[data-cx="handoff"]').disabled=false
      break
    case 'price':
    case 'reply':
    case 'closing':
      nc.fx(op==='reply'?'swipe':'send')
      playSale(op,op==='reply'||view==='closing')
      break
    case 'more':
    case 'less':setPrice(workingPrice().margin+(op==='more'?1:-1));break
    case 'delivery':workingPrice().fee=k;setPrice(workingPrice().margin);nc.fx('tab');break
    case 'handoff':
    case 'settle':settle(op==='handoff'||sale.pair);break
    case 'dayIntro':teamIntro();break
    case 'dayStart':
      nc.track('day_start');nc.fx('whoosh')
      team={step:0,answers:[-1,-1,-1,-1,-1]}
      playTeam();break
    case 'dayResume':team=storedTeam();if(team)playTeam();else teamIntro();break
    case 'dayPrev':team.step=Math.max(0,team.step-1);playTeam(true);break
    case 'dayEdit':playTeam(true);break
    case 'impact':impact();break
    case 'dayReview':
      team.step=k;team.review=true;playTeam(true);break
    case 'dayNext':
      if(team.step===4||team.review)dayReport()
      else{team.step++;playTeam()}break
    case 'pair':pairHub();break
    case 'pairStart':chooseSale(true);break
    case 'pending':invite=decode(read('outgoing'));if(invite.error)issue(invite);else handoff();break
    case 'recent':{
      const recent=decode(read('combined'))
      if(!recent.error&&recent.result)combined(recent,'view');else issue(recent)
      break
    }
    case 'lastReply':{
      const packet=decode(read('reply'))
      if(packet.error){issue(packet);break}
      invite=decode(packet.base+'I');localPair=false
      show('lastReply','رمز الردّ',exportTools(packet,true)+hint('انسخي الرمز ورجّعيه للمسوّقة.'),secondary('pair','رجوع')+primary('close','تم','check'))
      break
    }
    case 'invite':createInvitation(sale);break
    case 'renew':createInvitation(invite.s);break
    case 'reissue':createInvitation(broken.s);break
    case 'tryAgain':sale=freshSale(broken.s.id,true,true);beginSale();break
    case 'same':localPair=true;join();break
    case 'copy':
    case 'copyUrl':copyCode(op==='copyUrl');break
    case 'joinView':join();break
    case 'decline':decline();break
    case 'join':nc.fx('ok');startCoach();break
    case 'coach':coachPrice();break
    case 'advise':doCoach(true);break
    case 'combined':{
      const packet=decode(invite.base+'R'+coach.advice+coach.fee+digits(coach.margin))
      if(packet.error)issue(packet)
      else combined(packet,localPair?'local':'reply')
      break
    }
    case 'importResponse':
    case 'import':importView(op==='importResponse');break
    case 'useCode':useCode();break
  }
}
nc.challenge=function(mode){
  if(inClock())rememberSale()
  halt()
  if(mode==='team')teamIntro()
  else if(mode==='pair')pairHub()
  else chooseSale()
}
function fromLink(){
  if(!location.hash.startsWith(fragment)||document.documentElement.hasAttribute('data-still'))return
  if(inClock())rememberSale()
  const packet=decode(location.hash)
  resolvePacket(packet)
}
window.addEventListener('hashchange',fromLink)
fromLink()
})()
