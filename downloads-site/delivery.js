/* One entry to the authenticated web client. The public page never assigns a role,
   chooses a file, or tries to estimate the state of Android's download manager. */
(()=>{
'use strict'
const NC=window.NC,{icon,logo}=NC
const account='https://web.nature-care.net/?download=account'
const web='https://web.nature-care.net/'
function device(){
 const ua=navigator.userAgent
 const ios=/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)
 const android=!ios&&/Android/i.test(ua)
 const inside=/FBAN|FBAV|FB_IAB|FBIOS|Orca-Android|MessengerLite|Instagram|WhatsApp|TikTok|Bytedance|; wv\)|Telegram|Snapchat|MessengerForiOS|Line\//i.test(ua)
 return {ios,android,inside,desktop:!ios&&!android&&!inside}
}
const text={
 android:['نزّلي تطبيقك','سجّلي الدخول برقم شغلك. رح يظهر لكِ التطبيق المرتبط بحسابك مع إصداره وحجم الملف.','الدخول لتنزيل التطبيق'],
 ios:['تطبيقك على الآيفون والآيباد','استخدمي نسخة الويب من Safari. فيك تضيفيها لشاشتك الرئيسية وتفتحيها بلمسة.','افتحي نسخة الويب'],
 desktop:['كمّلي من موبايلك','وجّهي كاميرا الموبايل للرمز وافتحي الرابط. على أندرويد بيظهر ملف تطبيقك بعد تسجيل الدخول.','الدخول من الكمبيوتر'],
 inside:['افتحي الرابط بالمتصفّح','انسخي رابط حسابك وافتحيه في المتصفّح الأساسي على موبايلك.','نسخ رابط الدخول'],
 offline:['الاتصال مقطوع','تأكّدي من الشبكة. لما يرجع الاتصال، فيك تكمّلي بنفس الحساب من هون.','إعادة التحقّق']
}
const topics={
 install:['كيف بثبّت التطبيق؟',[
 'سجّلي الدخول بحسابك في NatureCare.',
 'اضغطي «تنزيل» وراقبي الملف بقائمة التنزيلات في المتصفّح.',
 'بعد اكتماله، افتحيه واختاري «تثبيت» أو «تحديث». عند أي تحذير أمان توقّفي وراجعي الفريق.']],
 open:['التطبيق مثبّت عندي',[
 'افتحيه من أيقونته على جهازك. على أندرويد فيك كمان تسجّلي الدخول من هون وتختاري «فتح التطبيق المثبّت» إذا ظهر الخيار.',
 'إذا ما فتح، تابعي على الويب أو نزّلي آخر إصدار من حسابك.']],
 update:['كيف بحدّث نسختي؟',[
 'بعد الدخول، اختاري «قارني نسختك» واكتبي رقم الإصدار الموجود عندك.',
 'إذا توفّر تحديث، نزّلي الملف وافتحيه. احتفظي بالتطبيق الحالي وبياناته.']],
 ios:['كيف بضيفه للشاشة الرئيسية؟',[
 'افتحي نسخة الويب بمتصفّح Safari.',
 'من «مشاركة» اختاري «إضافة إلى الشاشة الرئيسية»، ثم «إضافة».']],
 help:['التنزيل توقّف أو ما بدأ',[
 'افتحي قائمة التنزيلات في المتصفّح. إذا الملف متوقّف، تأكّدي من المساحة والاتصال واختاري «استئناف» إذا كان متاح.',
 'إذا ما ظهر الملف، افتحي رابط الحساب بمتصفّح الجهاز واطلبي التنزيل من جديد.']]
}
const link=(url,label,ic,cls)=>'<a class="'+cls+'" href="'+url+'" referrerpolicy="no-referrer" rel="noreferrer" data-dl-nav>'+icon(ic)+'<span>'+label+'</span></a>'
const copyButton=cls=>'<button type="button" class="'+cls+'" data-dl="copy">'+icon('copy')+'<span>نسخ رابط الدخول</span></button>'
function instructions(key){
 const [title,lines]=topics[key]
 return '<details data-topic="'+key+'"><summary>'+title+icon('down')+'</summary><ol>'+lines.map(line=>'<li>'+line+'</li>').join('')+'</ol></details>'
}
NC.install=function(mode){
 const env=device(),target=env.inside?'inside':env.ios?'ios':env.android?'android':'desktop'
 const host=NC.modal({title:NC.config.cta,width:472,className:'dl-center',onClose(){
    removeEventListener('offline',network);removeEventListener('online',network)
    removeEventListener('pageshow',network)
 }})
 const body=host.querySelector('.nc-body'),foot=host.querySelector('.nc-foot')
 const title=host.querySelector('.nc-title')
 title.insertAdjacentHTML('afterbegin',logo(42,'success'))
 host.setAttribute('aria-describedby','dl-intro')
 let previous='',reading=mode==='android'?'install':mode
 const copyURL=env.ios?web:account
 const storageKey='nc4.install.guide'
 try { sessionStorage.removeItem(storageKey) } catch {}
 function network(){
   if(!host.open)return
   const view=navigator.onLine===false?'offline':target
   if(view===previous)return
   const wasInBody=body.contains(document.activeElement)||foot.contains(document.activeElement)
   previous=view
   host.dataset.platform=view
   const [heading,details,cta]=text[view]
   const offline=view==='offline', mobile=view==='android', internal=view==='inside'
   const dest=env.ios?'Safari':'Chrome'
   const lead=internal?'انسخي الرابط والصقيه في '+dest+' على موبايلك. '+(env.ios?'هيك بتقدري تضيفي الموقع لشاشتك الرئيسية.':'هيك فيك تنزّلي الملف من حسابك.'):details
   const places=internal?[]:env.ios?['ios']:env.desktop?['install']:['install','open','update','help']
   if(env.ios&&reading)reading='ios'
   if(env.android&&reading==='ios')reading='install'
   if(!offline&&reading&&Object.hasOwn(topics,reading)&&!places.includes(reading)&&!internal)places.unshift(reading)
   const status='<div class="dl-status" aria-live="polite" role="status"></div>'
   const code=view==='desktop'?'<div class="dl-code"><img src="assets/qr-account.svg" alt="رمز الدخول من الموبايل" width="160" height="160"><div><b>رابط حسابك</b><bdi dir="ltr">web.nature-care.net</bdi>'+copyButton('dl-copy')+'</div></div>':''
   const slow=navigator.connection?.saveData||/^(2g|slow-2g)$/.test(navigator.connection?.effectiveType||'')
   body.innerHTML='<div class="dl-summary"><div><h3 tabindex="-1">'+heading+'</h3><p id="dl-intro">'+lead+'</p></div></div>'+
     code+(mobile?'<p class="dl-size" hidden>'+icon('download')+'<span></span></p>':'')+
     (mobile&&slow?'<p class="dl-slow">الاتصال بطيء أو توفير البيانات مفعّل. فيك تكمّلي على الويب.</p>':'')+
     (internal||env.desktop?'<input class="dl-url" readonly dir="ltr" hidden aria-label="رابط الدخول للنسخ">':'')+status+
     (offline?'':'<div class="dl-topics">'+places.map(instructions).join('')+'</div>')+
     '<div class="dl-tools">'+
      (mobile||internal?link(web,'نسخة الويب','globe','dl-web'):'')+
      '<button type="button" data-dl="support">'+icon('message')+'مساعدة</button></div>'
   foot.innerHTML=offline?'<button class="nc-primary" data-dl="retry">'+icon('refresh')+cta+'</button>':
     internal?copyButton('nc-primary'):link(mobile?account:web,cta,mobile?'download':'globe','nc-primary')
   if(mobile){
     const label=body.querySelector('.dl-size')
     NCPage.releases.then(feed=>{
       if(!feed?.fresh||!label.isConnected)return
       const mb=Math.ceil(Math.max(feed.apps.marketer.bytes,feed.apps.supervisor.bytes)/1000000)
       label.querySelector('span').textContent='أندرويد · حجم التنزيل حتى '+mb+' م.ب'
       label.hidden=false
     }).catch(()=>{})
   }
   if(internal||env.desktop)body.querySelector('.dl-url').value=copyURL
   if(offline)body.querySelector('.dl-web')?.remove()
   const first=Array.from(body.querySelectorAll('details')).find(d=>d.dataset.topic===reading)
   if(first){first.open=true;reading=''}
   if(wasInBody)body.querySelector('h3').focus({preventScroll:true})
   body.scrollTop=0
   if(first)requestAnimationFrame(()=>{
     if(first.isConnected&&first.getBoundingClientRect().bottom>body.getBoundingClientRect().bottom)
       first.scrollIntoView({block:'start'})
   })
 }
 host.addEventListener('click',async e=>{
   const nav=e.target.closest('a[data-dl-nav]')
   if(nav){
     if(navigator.onLine===false){e.preventDefault();network();return}
     NC.track('login');NC.fx('send');return
   }
   const summary=e.target.closest('summary')
   if(summary){
     NC.fx('tab')
     if(!summary.parentNode.open){
       body.querySelectorAll('details[open]').forEach(item=>NC.fold(item,false))
       NC.track('install_help')
       // The block has its full height only once it has finished opening.
       setTimeout(()=>{if(summary.isConnected)summary.parentNode.scrollIntoView({block:'nearest',behavior:NC.reduced()?'instant':'smooth'})},NC.reduced()?0:260)
     }
     return
   }
   const b=e.target.closest('[data-dl]');if(!b)return
   const status=body.querySelector('.dl-status')
   if(b.dataset.dl==='retry'){
     NC.track('recheck');network()
     if(previous==='offline'){status.textContent='الجهاز لسه بلا اتصال. رح نفعّل زر المتابعة بس ترجع الشبكة.';NC.fx('error')}
   }
   if(b.dataset.dl==='support'){
     NC.fx('tap');NC.assist(env.ios?'إضافة للشاشة الرئيسية':env.inside?'المتصفح الداخلي':'التنزيل توقّف')
   }
   if(b.dataset.dl==='copy'){
     try{
       await navigator.clipboard.writeText(copyURL)
       if(!b.isConnected)return
       body.querySelector('.dl-url').hidden=true
       b.innerHTML=icon('check')+'<span>تم نسخ الرابط</span>'
       status.textContent='الصقي الرابط في '+(env.desktop?'متصفّح الموبايل':env.ios?'Safari':'Chrome')+' لتكمّلي.'
       NC.fx('ok')
     }catch{
       if(!b.isConnected)return
       b.innerHTML=icon('copy')+'<span>نسخ رابط الدخول</span>'
       const field=body.querySelector('.dl-url')
       field.hidden=false;field.focus();field.select()
       status.textContent=env.desktop?'حدّدي الرابط وانسخيه من لوحة المفاتيح.':'اضغطي مطوّلًا على الرابط وحدّدي «نسخ».'
       field.scrollIntoView({block:'nearest'});NC.fx('error')
     }
   }
 })
 addEventListener('offline',network);addEventListener('online',network);addEventListener('pageshow',network)
 network()
 NC.fx('unfurl');NC.track('install')
 return host
}
})()
