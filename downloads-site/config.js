// NatureCare · Public downloads · the web application verifies the current account.
(function () {
'use strict'
const bridge=window.NCPage
const statsKey='nc42.downloads.activity'
const sections=['order','bloom','apps','tools','growth','voices','help']
const events=['visit','access','login','order_started','order_done','ad','flower','feature','calc','spin','growth','assist','report','film','install_help','story']
const sources=['direct','search','instagram','facebook','whatsapp','telegram','tiktok','qr','referral','campaign','other']
const faults=['role','download','update','otp','ios','installed','password','pending','warning','inapp','incompatible','teams','duplicate','notifications','missing','sound','unknown']
const roles=['marketer','supervisor']
const zones=['home','journeys','showroom',...sections,'footer']
const verified=['verified_login','download_requested','download_confirmed','first_login']
events.push('sale_start','sale_done','day_start','day_done','pair_start','pair_done','shop','dream','plan','how','helped','ticket','install','app_open','recheck','fault','cinema','story_step','section_view','section_dwell','abandon',...verified)
const defaults={
 distribution:Object.fromEntries(roles.map(k=>[k,{paused:false,reason:'',notes:''}])),
 season:{enabled:false,name:'',background:'orchard',music:'off',start:'',end:''},
 sections,hidden:[],welcome:'تطبيقات ناتشر كير',headline:'من أوّل طلب لفريق كامل',cta:'افتحي تطبيقك',
 theme:'light',density:'normal',lite:false,stories:[],founder:{title:'كلمة المؤسّس',text:'',id:''},screens:{},features:[],
 promo:{enabled:false,title:'',text:'',action:'order',start:'',end:''},
 ab:{enabled:false,headline:'من أوّل فرصة لفريق كامل',cta:'الوصول لتطبيقي',key:'',share:50},drafts:[],
 faq:[
 ["حسابي عم يفتح تطبيق غير دوري","تأكّدي إنك داخلة برقم حساب الشغل. إذا تبدّل دورك، سجّلي خروج وادخلي من جديد. إذا ظلّ الدور غلط، اطلبي من إدارة الفريق مراجعة ربط الحساب قبل أي تنزيل.","صلاحية دور مسوقة مشرفة خطأ تطبيق غلط ترقية"],
 ["التنزيل توقّف أو الملف ما بيفتح","افتحي التنزيلات بالمتصفّح وتحققي من اكتمال الملف. إذا توقّف، ثبّتي الاتصال وراجعي المساحة المتاحة قبل المحاولة من نفس الحساب. تجنّبي فتح نسختين من الملف.","التحميل علق نت انترنت مساحة ذاكرة بطيء تنزيل ناقص apk"],
 ["كيف بحدّث النسخة الموجودة؟","افتحي رابط حسابك من نفس جهاز أندرويد وقارني رقم الإصدار. بعد التحميل افتحي الملف واضغطي تحديث. إذا ظهر تعارض، احتفظي بالتطبيق الحالي وابعتي نص الخطأ للدعم.","تحديث اصدار قديم نسخة تعارض تثبيت"],
 ["ما وصلني رمز التحقّق","راجعي الرقم ورمز البلد والتغطية. انتظري انتهاء العدّاد قبل طلب رمز جديد، واستخدمي آخر رمز وصلك. ما تشاركي الرمز مع أي شخص.","رمز كود otp sms رسالة نسيان تسجيل الدخول ماعم يوصل"],
 ["عندي آيفون أو كمبيوتر","افتحي نسخة الويب من Safari أو المتصفّح على الكمبيوتر. للتحميل على أندرويد امسحي رمز الدخول بكاميرا موبايلك وسجّلي بحسابك عليه.","آيفون ايفون ايباد اي فون لابتوب جهاز ios سفاري متصفح ويب ويندوز qr كمبيوتر"],
 ["كيف بفتح التطبيق إذا كان مثبّت؟","من قائمة التطبيقات على الموبايل افتحي أيقونة المسوّقة أو المشرفة المطابقة لحسابك. إذا ما اشتغل، جرّبي الويب مؤقتًا.","مثبت موجود تنزيل فتح التطبيق"],
 ["ما بعرف كلمة المرور","استخدمي خيار استعادة كلمة المرور إذا ظهر في شاشة الدخول. إذا فقدتي الوصول للرقم، راجعي الإدارة من قناة التواصل المعتمدة لتحديثه من دون إنشاء حساب مكرّر.","نسيت باسورد سر كلمة مرور غيرت رقمي هاتف موبايل ماعم اقدر فوت"],
 ["حسابي بانتظار الموافقة","راجعي حالة طلبك مع مشرفة الفريق أو الإدارة. ما في داعي تعيدي التسجيل. بعد الموافقة حدّثي الحالة أو سجّلي الدخول من جديد.","معلق موقوف طلب تسجيل قبول موافقة حساب جديد رمز دعوة"],
 ["ظهر تحذير وقت التثبيت","توقّفي إذا ما تأكدتِ من مصدر الملف، وما تعطّلي حماية الجهاز. افتحي الويب مؤقتًا وابعتي نص التحذير لإدارة فريقك من دون أي رموز دخول.","محظور مصدر غير معروف حماية امان صلاحيات حظر تثبيت"],
 ["الزر ما بيفتح من واتساب أو فيسبوك","من قائمة المتصفّح الداخلي اختاري فتح في المتصفّح أو انسخي رابط الدخول إلى Chrome أو Safari. سجّلي الدخول من هناك.","واتس واتساب فيس انستا متصفح داخلي رابط صفحة بيضاء"],
 ["الجهاز بيقول إن التطبيق غير متوافق","استخدمي الويب مؤقتًا. احتفظي باسم إصدار أندرويد ونص رسالة الخطأ للدعم. ما تحذفي النسخة الحالية قبل ما تتأكدي من حفظ أي مسودّات.","اندرويد قديم متوافق يدعم غير مدعوم ملف تثبيت"],
 ["عندي أكتر من فريق","افتحي «فريقي» بحساب المشرفة، ثم بدّلي الفريق من داخله. إذا أحد الفرق ناقص، اطلبي مراجعة ربطه بحسابك.","فرق ادارة تبديل مشرفة مسوقات فريق ناقص"],
 ["الطلب انقطع وقت الإرسال","راجعي «طلباتي» وابحثي عن الطلب قبل ما تعيدي الإرسال. إذا ما اتّضحت النتيجة، راجعي الفريق بوقت المحاولة من دون نشر بيانات الزبونة.","ضعيف شبكة النت اتصال زبون طلب تكرار مكرر بطيء ارسال"],
 ["ما عم توصلني الإشعارات","راجعي إذن الإشعارات للتطبيق من إعدادات الجهاز، وافتحي مركز الإشعارات داخله للتأكد من آخر التحديثات.","تنبيهات اشعارات صوت صامت تنبيه"],
 ["ما ظهر عندي قسم من اللي شفته بالجولة","بعض المزايا بتعتمد على الدور وتفعيل الإدارة. تأكدي من إصدارك والفريق الحالي، واذكري اسم القسم للمشرفة إذا ما ظهر.","ميزة مفقود ناقص بلس اهداف تحديات اعلانات مكافات ارباح سعر تسعير"],
 ["ما في صوت أو الحركة بطيئة","اضغطي زر الصوت أعلى الصفحة وتحققي من مستوى صوت الوسائط. إذا الاتصال ضعيف، تنقّلي بين الصور يدويًا. تقليل الحركة بالجهاز بيخفّف المؤثرات.","صوت كتم فيلم فيديو صور حركة تقطيع انيميشن تعليق"],
 ["المشكلة بعدها موجودة","اضغطي «فحص جهازي» وانسخي ملخّص الفحص لإدارة فريقك مع نص المشكلة. راجعي الملخّص قبل إرساله، وما تضيفي كلمة مرور أو رمز تحقّق أو بيانات زبونة.","خدمة دعم مساعدة تواصل مشكلة ثانية اخرى"]
]
}
const copy=o=>JSON.parse(JSON.stringify(o))
function check(b,t='بيانات غير متوافقة مع صفحة التطبيقات.'){if(!b)throw Error(t)}
function choice(value,values){check(values.includes(value));return value}
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Damascus',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function localMinute(d=Date.now()){return fmt.format(d).replace(' ','T')}
function phase(p,now=localMinute()){
 return !p.enabled?'draft':p.start&&p.start>now?'scheduled':p.end&&p.end<=now?'over':'open'
}
const published=copy(defaults)
const data=bridge.content
// Accept only the editable fields. FAQ and account destinations belong to the app.
for(const key of ['welcome','headline','cta','theme','density','lite','motion','flower','intro','sound','closing','tail']){
 if(typeof data[key]===(['lite','intro','sound'].includes(key)?'boolean':'string'))published[key]=data[key]
}
if(Array.isArray(data.sections)&&data.sections.length===sections.length&&sections.every(k=>data.sections.includes(k)))published.sections=data.sections
if(Array.isArray(data.hidden))published.hidden=data.hidden.filter(k=>sections.includes(k))
if(Array.isArray(data.features))published.features=data.features.filter(v=>typeof v==='string').slice(0,8)
for(const key of ['promo','season','founder']){
 for(const field of Object.keys(defaults[key])){
   const val=data[key]?.[field]
   if(typeof val===typeof defaults[key][field])published[key][field]=val
 }
}
if(!sections.includes(published.promo.action))published.promo.enabled=false
if(!['orchard','neroli','dusk'].includes(published.season.background))published.season.enabled=false
if(!['off','garden','score','twilight'].includes(published.season.music))published.season.music='off'
for(const role of roles){
 const record=data.distribution?.[role]
 if(record)published.distribution[role]={paused:record.paused===true,reason:String(record.reason||''),notes:String(record.notes||'')}
}
for(const [name,id] of Object.entries(data.screens||{})){
 if(/^[a-z0-9]{2,15}$/.test(name)&&bridge.asset(id)&&!id.endsWith('.mp4'))published.screens[name]=id
}
const video=id=>!!bridge.asset(id)&&id.endsWith('.mp4')
if(!video(published.founder.id))published.founder.id=''
if(Array.isArray(data.stories))published.stories=data.stories.filter(s=>s?.consent===true&&video(s.id)).slice(0,6)
function get(){return copy(published)}
function slot(b){
 if(!b.enabled)return ''
 const name='nc4.AB.'+b.key
 try{
  const v=sessionStorage.getItem(name)
  if(v==='A'||v==='B')return v
  const result=Math.random()*100<b.share?'B':'A'
  sessionStorage.setItem(name,result)
  return result
 }catch{return 'A'}
}
function effective(){
 const s=get()
 if(phase(s.promo)!=='open')s.promo=null
 if(phase(s.season)!=='open')s.season=null
 s.variant=slot(s.ab)
 if(s.variant==='B'){s.headline=s.ab.headline;s.cta=s.ab.cta}
 return s
}
const funnel=['visit','access','login',...verified],reportSchema='naturecare.activity.v4'
const dimensions=new Set([...events,...sources.map(k=>'source.'+k),...faults.map(k=>'fault.'+k),...zones.flatMap(k=>['view.','dwell.','abandon.'].map(p=>p+k)),...roles.flatMap(r=>verified.map(k=>r+'.'+k))])
function report(data){
 const result={}
 for(const [date,row] of Object.entries(data)){
  if(!/^20\d\d-\d\d-\d\d$/.test(date)||!row||typeof row!=='object')continue
  const dest=result[date]={}
  for(const [key,v] of Object.entries(row)){
   const ab=/^nc[0-9a-f]{32}\.[AB]\.([a-z_]+)$/.exec(key)
   if((dimensions.has(key)||ab&&funnel.includes(ab[1]))&&Number.isSafeInteger(v)&&v>=0)dest[key]=v
  }
 }
 return result
}
function metrics(){
 try{return report(JSON.parse(localStorage.getItem(statsKey)||'{}'))}catch{return {}}
}
function classify(raw){
 const k=String(raw||'').toLowerCase().trim()
 if(sources.includes(k))return k
 if(['fb','meta','fb.me'].includes(k))return 'facebook'
 if(k==='ig')return 'instagram'
 if(k==='wa')return 'whatsapp'
 if(['bing','google','yahoo','duckduckgo'].includes(k))return 'search'
 if(k==='tg')return 'telegram'
 return k?'other':'direct'
}
function source(){
 try{
  const p=new URLSearchParams(location.search),label=p.get('utm_source')||p.get('source')||p.get('src')
  if(label)return classify(label)
  if(p.has('utm_campaign'))return 'campaign'
  if(!document.referrer)return 'direct'
  const h=new URL(document.referrer)
  if(h.origin===location.origin)return 'direct'
  const item=h.hostname.toLowerCase().split('.').filter(x=>!['web','com','m','www'].includes(x)).find(x=>classify(x)!=='other')
  return item?classify(item):'referral'
 }catch{return 'direct'}
}
// Only these dimensions cross the analytics boundary. Never forward raw URLs or visitor data.
function fields(event,meta={}){
 const out={}
 check(events.includes(event),'حدث غير معروف.')
 if(event==='visit')out.source=classify(meta.source)
 if(event==='fault')out.fault=choice(meta.fault||'unknown',faults)
 if(['section_view','section_dwell','abandon'].includes(event))out.section=choice(meta.section,zones)
 if(event==='section_dwell'){
  check(Number.isFinite(meta.ms)&&meta.ms>=0)
  out.ms=Math.min(1800000,Math.round(meta.ms))
 }
 return out
}
function accumulate(event,meta={},variant,experiment){
 const attrs=fields(event,meta),out={[event]:1}
 if(attrs.source)out['source.'+attrs.source]=1
 if(attrs.fault)out['fault.'+attrs.fault]=1
 if(event==='section_view')out['view.'+attrs.section]=1
 if(event==='section_dwell')out['dwell.'+attrs.section]=attrs.ms
 if(event==='abandon')out['abandon.'+attrs.section]=1
 if(verified.includes(event))out[choice(meta.role,roles)+'.'+event]=1
 if(['A','B'].includes(variant)&&funnel.includes(event)&&experiment)out[experiment+'.'+variant+'.'+event]=1
 return out
}
let converted=false,observing=false
function track(event,details={}){
 if(bridge.preview)return false
 bridge.count(event)
 if(!events.includes(event)||verified.includes(event))return false
 try{
  if(event==='login')converted=true
  const meta=fields(event,event==='visit'?{source:details?.source||source()}:details||{})
  const s=window.NC?.config||effective()
  const data=metrics(),day=localMinute().slice(0,10),d=data[day]??={}
  for(const [k,v] of Object.entries(accumulate(event,meta,s.variant,s.ab.key)))d[k]=(d[k]||0)+v
  const kept=Object.fromEntries(Object.entries(data).sort(([a],[b])=>b.localeCompare(a)).slice(0,31))
  localStorage.setItem(statsKey,JSON.stringify(kept))
  return true
 }catch{return false}
}
function observe(){
 if(observing||!document.getElementById('page')||document.documentElement.hasAttribute('data-still'))return
 observing=true
 let active='',start=0,frame=0,last='',hidden=false
 function flush(){
  if(!active||!start)return
  const ms=Math.round(performance.now()-start)
  if(ms>0)track('section_dwell',{section:active,ms})
  start=0
 }
 function read(){
  frame=0
  if(document.hidden||hidden)return
  const middle=innerHeight*.52
  let closest='home',score=Infinity
  for(const k of zones){
   const el=k==='footer'?document.querySelector('.nc-end'):document.getElementById(k)
   if(!el||el.hidden)continue
   const r=el.getBoundingClientRect()
   if(!r.height||r.bottom<0||r.top>=innerHeight)continue
   const distance=Math.max(0,r.top-middle,middle-r.bottom)
   if(distance<score){score=distance;closest=k}
  }
  if(active!==closest){flush();active=closest}
  if(!start)start=performance.now()
  if(last!==active){track('section_view',{section:active});last=active}
 }
 function queue(){if(!frame)frame=requestAnimationFrame(read)}
 window.addEventListener('scroll',queue,{passive:true})
 window.addEventListener('resize',queue)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else queue()})
 window.addEventListener('pagehide',()=>{
  if(hidden)return
  hidden=true;flush()
  if(!converted&&last)track('abandon',{section:last})
 })
 window.addEventListener('pageshow',()=>{hidden=false;queue()})
 read()
}
// Send only per-view visit and access events. Detailed interactions stay local.
window.NCConfig=Object.freeze({get,effective,asset:async id=>bridge.asset(id),track,observe})
})()
