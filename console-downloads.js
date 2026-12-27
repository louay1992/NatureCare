// The editor is lazily imported by the full console. No draft or signed media URL is cached on disk.
import {escapeHTML as E, number as N} from './console-model.js';
import {mountDownloadMedia} from './console-downloads-media.js';
import {downloadReleases,downloadManage,downloadMediaURL,initDownloadClient} from './console-downloads-feed.js';

const site = 'https://downloads.nature-care.net';
const zones = {journeys:'التحدّيات',order:'أوّل طلب',bloom:'زهرة المزايا',apps:'شاشات التطبيقات',tools:'الأرباح والمكافآت',growth:'مسارك',voices:'حكايتنا',help:'المساعدة'};
const roles = {marketer:'المسوّقة',supervisor:'المشرفة'};
const tabs = [
 ['content','المحتوى','note-pencil'], ['media','الوسائط','image'], ['design','المظهر والحركة','swatches'],
 ['schedule','المناسبات','calendar-blank'], ['releases','الإصدارات','download-simple'],
 ['stats','الإحصاءات','chart-line-up'], ['history','سجل النشر','clock-counter-clockwise']
];
const clock = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Damascus',dateStyle:'short',timeStyle:'short',hourCycle:'h23'});
const local = (d=new Date()) => clock.format(d).replace(' ','T');
const stamp = t => t ? new Date(t).toLocaleString('ar-SY-u-nu-latn',{timeZone:'Asia/Damascus',dateStyle:'medium',timeStyle:'short'}) : 'النسخة الأصلية';
const defaults = {
 welcome:'تطبيقات ناتشر كير',headline:'من أوّل طلب لفريق كامل',cta:'افتحي تطبيقك',
 closing:'نحن نصنع فرصًا،',tail:'لا مجرد مبيعات',features:[],sections:Object.keys(zones),hidden:['journeys'],
 theme:'light',density:'normal',lite:false,motion:'full',flower:'3d',sound:true,intro:true,
 screens:{},founder:{title:'كلمة المؤسّس',text:'',id:''},stories:[],
 promo:{enabled:false,title:'',text:'',action:'order',start:'',end:''},
 season:{enabled:false,name:'',background:'orchard',music:'off',start:'',end:''},
 distribution:Object.fromEntries(Object.keys(roles).map(k=>[k,{paused:false,reason:'',notes:''}]))
};
function combine(base,patch){
 if(Array.isArray(base))return structuredClone(patch??base);
 if(!base||typeof base!=='object')return patch??base;
 return {...patch,...Object.fromEntries(Object.keys(base).map(k=>[k,combine(base[k],patch?.[k])]))};
}
// Seven-section snapshots predate the challenges eye. Preserve their order and
// visibility, and opt in to challenges only through the updated editor.
export function downloadContent(snapshot){
 const content=combine(defaults,snapshot);
 if(!content.sections.includes('journeys'))content.sections.unshift('journeys');
 if(!snapshot.sections?.includes('journeys')&&!content.hidden.includes('journeys'))content.hidden.push('journeys');
 return content;
}
// Compare structured values independently of the order in which jsonb returns keys.
function signature(value){
 return JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}
export function downloadProblem(d){
 const freeText=[
  ...['welcome','headline','cta','closing','tail'].map(k=>['content',k,d[k]]),
  ...d.features.map((t,i)=>['content','features.'+i,t]),
  ['schedule','promo.title',d.promo.title],['schedule','promo.text',d.promo.text],['schedule','season.name',d.season.name],
  ...[d.founder,...d.stories].flatMap(v=>[['media','',v.title],['media','',v.text]]),
  ...Object.entries(d.distribution).flatMap(([role,v])=>['reason','notes'].map(k=>['releases','distribution.'+role+'.'+k,v[k]]))
 ];
 const unsafe=freeText.find(([, ,v])=>/[<>]|\/\/|www\.|(?:javascript|data|mailto|tel):/i.test(v));
 if(unsafe)return [unsafe[0],unsafe[1],'اكتب نصًا عاديًا دون روابط أو وسوم برمجية.'];
 for(const key of ['welcome','headline','cta','closing','tail']){
  if(!d[key].trim())return ['content',key,'أكمل النص المميز قبل المتابعة.'];
 }
 const blank=d.features.findIndex(t=>!t.trim());
 if(blank>=0)return ['content','features.'+blank,'اكتب الميزة أو احذف السطر الفارغ.'];
 if(d.founder.id&&!d.founder.title.trim()||d.stories.some(s=>!s.title.trim()||!s.id||s.consent!==true))
  return ['media','','راجع عناوين المقاطع وموافقة أصحاب القصص.'];
 for(const name of ['promo','season']){
  const s=d[name],field=name==='promo'?'title':'name';
  if(s.enabled&&!s[field].trim())return ['schedule',name+'.'+field,'أدخل عنوانًا واضحًا للزائرات.'];
  if(s.start&&s.end&&s.end<=s.start)return ['schedule',name+'.end','اختر موعد انتهاء بعد البداية بتوقيت دمشق.'];
 }
 if(d.promo.enabled&&d.hidden.includes(d.promo.action))
  return ['schedule','promo.action','وجهة الإعلان مخفية. اختر قسمًا ظاهرًا أو أظهره من المحتوى.'];
 for(const [key,r] of Object.entries(d.distribution)){
  if(r.paused&&!r.reason.trim())return ['releases','distribution.'+key+'.reason','اكتب سبب الإيقاف ليظهر لصاحبة الحساب.'];
 }
 return null;
}
export function downloadStats(rows,days,today=local().slice(0,10)){
 const series=Array.from({length:days},(_,i)=>new Date(Date.parse(today)-(days-1-i)*86400000).toISOString().slice(0,10));
 const counts={visit:0,access:0,download:0},devices={android:0,ios:0,web:0},apps={marketer:0,supervisor:0};
 const byDay=Object.fromEntries(series.map(k=>[k,{visit:0,download:0}]));
 for(const row of rows){
  if(!Object.hasOwn(byDay,row.day)||!Object.hasOwn(counts,row.event))continue;
  const n=Number(row.count)||0;
  counts[row.event]+=n;
  if(row.event==='visit')devices[row.device]+=n;
  if(row.event==='download')apps[row.role]+=n;
  if(row.event!=='access')byDay[row.day][row.event]+=n;
 }
 return {counts,devices,apps,byDay};
}

// Open on the user gesture. Both the sender origin and the exact popup must match.
// A draft is sent only in memory. The only capabilities shared are short-lived, per-object media links.
export function startDownloadPreview(content,onFinish){
 const popup=window.open(site+'/?preview=1&from='+encodeURIComponent(location.origin),'_blank');
 if(!popup){onFinish('اسمح بفتح نافذة المعاينة لهذا الموقع ثم حاول مجددًا.');return;}
 const snapshot=structuredClone(content);
 const ids=[...new Set([...Object.values(snapshot.screens),snapshot.founder.id,...snapshot.stories.map(s=>s.id)].filter(Boolean))];
 let stopped=false,ready=false,assets;
 const timer=setTimeout(()=>finish('تعذّر الاتصال بالمعاينة. تحقّق من الشبكة وأعد فتحها من لوحة الإدارة.'),18000);
 function cleanup(){stopped=true;clearTimeout(timer);window.removeEventListener('message',receive);}
 function finish(msg){if(stopped)return;cleanup();onFinish(msg);}
 function send(){
  if(stopped||!ready||!assets)return;
  if(popup.closed)return finish('أُغلقت المعاينة. يمكنك فتحها مجددًا.');
  popup.postMessage({type:'nc-download-preview',content:snapshot,assets},site);
  finish('');
 }
 function receive(e){
  if(e.origin!==site||e.source!==popup||e.data?.type!=='nc-download-ready')return;
  ready=true;send();
 }
 window.addEventListener('message',receive);
 (async()=>{
  const pairs=[];
  for(let start=0;start<ids.length;start+=4){
   if(stopped)return;
   const batch=await Promise.all(ids.slice(start,start+4).map(async id=>{
    const url=await downloadMediaURL(id);
    if(!url)throw Error();
    return [id,url];
   }));
   pairs.push(...batch);
  }
  assets=Object.fromEntries(pairs);
  send();
 })().catch(()=>finish('تعذّر تجهيز روابط الوسائط المؤقتة. راجع اتصالك بالإنترنت وحاول مجددًا.'));
 return cleanup;
}

export function createDownloadStudio({client,send,icon,bloom,verifyAccess,confirm,notify,leaveGuard}){
 initDownloadClient(client,send);
 const root=document.createElement('section');
 root.id='nc-downloads';root.setAttribute('aria-label','إدارة صفحة تحميل التطبيقات');
 const $=s=>root.querySelector(s);
 let record,content,saved,live,tab='content',pending='',upload=false,closed=false,days=7,
     feed,feedRequest=0,unmountMedia,stopPreview,sorting,conflict=false;
 const dirty=()=>Boolean(content&&signature(content)!==saved);
 const read=path=>path.split('.').reduce((v,k)=>v[k],content);
 function set(path,value){
  const fields=path.split('.'),key=fields.pop();
  fields.reduce((v,k)=>v[k],content)[key]=value;
 }
 const button=(act,text,symbol,attrs='',cls='')=>`<button type="button" class="ndl-btn ${cls}" data-dl-act="${act}" ${attrs}>${symbol?icon(symbol):''}${E(text)}</button>`;
 const field=(path,label,max,kind='text',hint='')=>{
  const props=`name="${path}" data-dl-field ${max?'maxlength="'+max+'"':''} dir="${kind==='datetime-local'?'ltr':'auto'}"`;
  return `<label class="ndl-field"><span>${E(label)}</span>${kind==='textarea'
   ?`<textarea rows="3" ${props}>${E(read(path))}</textarea>`
   :`<input type="${kind}" ${props} value="${E(read(path))}">`}${hint?`<small>${E(hint)}</small>`:''}</label>`;
 };
 const select=(path,label,choices)=>`<label class="ndl-field"><span>${label}</span><select name="${path}" data-dl-field>${Object.entries(choices).map(([k,v])=>`<option value="${E(k)}" ${read(path)===k?'selected':''}>${E(v)}</option>`).join('')}</select></label>`;
 const toggle=(path,label,note='')=>`<label class="ndl-check"><input type="checkbox" role="switch" name="${path}" data-dl-field ${read(path)?'checked':''}><span>${E(label)}${note?`<small>${E(note)}</small>`:''}</span></label>`;
 const box=(title,hint,body,symbol)=>`<article class="ndl-box"><div class="ndl-title">${icon(symbol)}<div><h2>${E(title)}</h2>${hint?`<p>${E(hint)}</p>`:''}</div></div>${body}</article>`;
 const remove=(act,index,label)=>button(act,'','x',`data-index="${index}" aria-label="${E(label)}"`,'ndl-icon');
 function contentView(){
  return `<div class="ndl-columns"><div class="ndl-stack">${box('بداية الصفحة','حدّث الرسالة التي تقرؤها الزائرة أوّلًا.',
   field('welcome','العبارة الترحيبية',80)+field('headline','العنوان الرئيسي',100)+field('cta','نص زر الوصول',42,'text','يحدّد الحساب التطبيق المناسب بعد تسجيل الدخول.')+
   `<div class="ndl-pair">${field('closing','جملة الختام',90)}${field('tail','التتمّة المائلة',90)}</div>`,'pencil-simple')}
   ${box('مزايا بارزة','تظهر فوق القصص في قسم حكايتنا. أضف حتى ٨ مزايا.',
   content.features.map((_,i)=>`<div class="ndl-line">${field('features.'+i,'الميزة '+(i+1),100)}${remove('remove',i,'حذف الميزة '+(i+1))}</div>`).join('')+
   button('add','إضافة ميزة','plus',content.features.length>=8?'disabled':''),'star-four')}</div>
   <div class="ndl-stack">${box('ترتيب الأقسام','اسحب القسم أو حرّكه بالسهمين. يمكنك إخفاؤه بالضغط على العين.',
    `<ol class="ndl-list">${content.sections.map((id,i)=>{
     const hide=content.hidden.includes(id),label=zones[id];
     return `<li draggable="true" data-zone="${id}" class="${hide?'ndl-muted':''}">${icon('dots-six-vertical')}
      <span>${label}${hide?'<small>مخفي</small>':''}</span>
      ${['up','down'].map((dir,k)=>button(dir,'','caret-'+dir,`data-index="${i}" aria-label="تحريك ${label} ${k?'للأسفل':'للأعلى'}" ${(k?i===content.sections.length-1:!i)?'disabled':''}`,'ndl-icon')).join('')}
      ${button('visibility','','eye',`data-index="${i}" aria-label="${hide?'إظهار':'إخفاء'} ${label}" aria-pressed="${!hide}"`,'ndl-icon')}
     </li>`;
    }).join('')}</ol>`,'stack')}</div>
   </div>`;
 }
 function designView(){
  return `<div class="ndl-columns">${box('المظهر الافتراضي','تُحترم تفضيلات الزائرة المحفوظة عند العودة.',
   select('theme','ألوان الصفحة',{light:'فاتح',dark:'ليلي'})+select('density','كثافة البطاقات',{normal:'عادية',compact:'مدمجة'})+
   toggle('lite','توفير البيانات تلقائيًا','لتقليل الوسائط الثقيلة على الشبكات البطيئة.'),'swatches')}
   ${box('الزهرة والحركة','جرّب التغييرات في المعاينة الكاملة قبل النشر.',
   select('flower','شكل زهرة NatureCare',{'3d':'ثلاثية الأبعاد',static:'صورة ثابتة'})+
   select('motion','حركة التصفّح',{full:'حركة كاملة',reduced:'حركة مخفّفة'})+
   toggle('intro','عرض مقدّمة الزهرة')+toggle('sound','تفعيل أصوات الصفحة','يبدأ الصوت بعد تفاعل الزائرة وفق إعدادات جهازها.'),'leaf')}</div>`;
 }
 function status(s){
  if(!s.enabled)return 'متوقّف';
  if(s.end&&s.end<=local())return 'منتهٍ';
  return s.start&&s.start>local()?'مجدول':'نشط';
 }
 function scheduleView(){
  return `<div class="ndl-columns">${['promo','season'].map((name,i)=>box(i?'المناسبة الموسمية':'إعلان الصفحة',
   'المواعيد بتوقيت دمشق. اترك البداية فارغة للتفعيل عند النشر والنهاية فارغة للاستمرار.',
   `<div class="ndl-between">${toggle(name+'.enabled',i?'تفعيل المناسبة':'عرض الإعلان')}<span data-phase="${name}" class="ndl-pill">${status(content[name])}</span></div>`+
   (i?field('season.name','اسم المناسبة',60)+select('season.background','ألوان المناسبة',{orchard:'البستان',neroli:'زهر البرتقال',dusk:'الغسق'})+
      select('season.music','الموسيقى',{off:'دون موسيقى',garden:'الحديقة',score:'لحن NatureCare',twilight:'الشفق'})
     :field('promo.title','عنوان الإعلان',80)+field('promo.text','نص الإعلان',240,'textarea')+
      select('promo.action','القسم المقصود',Object.fromEntries(content.sections.map(id=>[id,zones[id]+(content.hidden.includes(id)?' · مخفي':'')]))))+
   `<div class="ndl-pair">${field(name+'.start','يبدأ في',0,'datetime-local')}${field(name+'.end','ينتهي في',0,'datetime-local')}</div>`,
   i?'sun':'calendar-blank')).join('')}</div>`;
 }


 function releaseInfo(){
  if(!feed)return `<p class="ndl-loading" role="status">${bloom()} جارٍ التحقّق من الإصدارين…</p>`;
  const line=feed.fresh?'تتجدّد الروابط تلقائيًا عند اعتماد كل إصدار موقّع.':'تعذّرت المزامنة. نعرض آخر نسخ تحقّقت منها اللوحة.';
  return `<div class="ndl-between"><span>${E(line)}</span>${button('sync','تحديث البيانات','arrows-clockwise')}</div>`;
 }
 function releaseBadge(role){
  const app=feed?.apps?.[role];
  return app?`<div class="ndl-between"><span class="ndl-pill">${icon('shield-check')} <bdi dir="ltr">v${E(app.version)}</bdi></span><bdi>${N(app.bytes/1e6)} م.ب</bdi></div>
   <details class="ndl-detail"><summary>بيانات التحقّق</summary>
   ${app.publishedAt?`<p>${E(stamp(app.publishedAt))}</p>`:''}
   ${[['اسم الحزمة',app.package],['رقم البناء',app.code],['بصمة الملف SHA-256',app.sha256],['بصمة شهادة التوقيع',app.certificate]]
     .filter(([,v])=>v).map(([name,v])=>`<small>${name}</small><code dir="ltr">${E(v)}</code>`).join('')}</details>`:'';
 }
 function releasesView(){
  return `<article class="ndl-box"><div class="ndl-between"><div><h2>رابط واحد للحسابين</h2>
   <p>بعد تسجيل الدخول يحدّد الحساب التطبيق المناسب. يظلّ الدخول من الويب متاحًا عند إيقاف التحميل.</p></div>
   <a class="ndl-btn" href="https://web.nature-care.net/?download=account" target="_blank" rel="noopener noreferrer">${icon('link-simple')} فتح رابط الحساب</a></div>
   <div data-feed>${releaseInfo()}</div></article>
   <div class="ndl-columns">${Object.entries(roles).map(([k,title])=>{
    const path='distribution.'+k+'.',paused=content.distribution[k].paused;
    return box('تطبيق '+title,'',
     `<div data-feed-role="${k}">${releaseBadge(k)}</div>`+
     toggle(path+'paused','إيقاف التحميل مؤقتًا')+
     `<div data-reason="${k}" ${paused?'':'hidden'}>${field(path+'reason','سبب الإيقاف',160)}</div>`+
     field(path+'notes','ملاحظات الإصدار',500,'textarea','تظهر لصاحبة التطبيق. تتطلب التغييرات حفظ المسودة ونشرها.'),
     'device-mobile');
   }).join('')}</div>`;
 }
 async function loadFeed(){
  const version=++feedRequest;
  feed=null;
  if($('[data-feed]'))$('[data-feed]').innerHTML=releaseInfo();
  try{feed=await downloadReleases();}
  catch{feed={fresh:false,apps:{}};}
  if(closed||version!==feedRequest||tab!=='releases'||!$('[data-feed]'))return;
  $('[data-feed]').innerHTML=releaseInfo();
  for(const k of Object.keys(roles))$('[data-feed-role="'+k+'"]').innerHTML=releaseBadge(k);
 }
 function statsView(){
  const {counts,devices,apps,byDay}=downloadStats(record.stats||[],days);
  const high=Math.max(1,...Object.values(byDay).flatMap(day=>Object.values(day)));
  const split=(data,labels)=>{
   const sum=Object.values(data).reduce((a,b)=>a+b,0);
   return Object.entries(data).map(([k,v])=>`<div class="ndl-ratio"><div class="ndl-between">
    <span>${labels[k]}</span><b>${N(v)} <small>${sum?Math.round(v/sum*100):0}٪</small></b></div>
    <progress aria-label="${labels[k]}" value="${v}" max="${sum||1}"></progress></div>`).join('');
  };
  return `<article class="ndl-box">
   <div class="ndl-between"><h2>حركة الزوّار</h2><div class="ndl-range" role="group" aria-label="فترة الإحصاءات">
   ${[[1,'اليوم'],[7,'٧ أيام'],[30,'٣٠ يومًا']].map(([n,label])=>button('range',label,'',`data-days="${n}" aria-pressed="${days===n}"`)).join('')}</div></div>
   <div class="ndl-numbers">${[['visit','زيارة','eye'],['access','فتح مسار الحساب','link-simple'],['download','بدء تحميل','download-simple']].map(([k,label,i])=>`<div>${icon(i)}<b>${N(counts[k])}</b><span>${label}</span></div>`).join('')}</div>
   ${counts.visit+counts.download+counts.access===0?'<p class="ndl-none">لم تُسجّل تفاعلات خلال هذه الفترة حتى الآن.</p>':
    `<div class="ndl-graph" aria-hidden="true" dir="ltr">${Object.entries(byDay).map(([day,row])=>`<div title="${day} · ${N(row.visit)} زيارة · ${N(row.download)} بدء تحميل"><i style="height:${row.visit/high*100}%"></i><i style="height:${row.download/high*100}%"></i></div>`).join('')}</div>
     <div class="ndl-axis" dir="ltr"><bdi>${Object.keys(byDay)[0].slice(5)}</bdi><span dir="rtl">الزيارات <i></i> بدء التحميل</span><bdi>${Object.keys(byDay).at(-1).slice(5)}</bdi></div>
     <details class="ndl-detail"><summary>الأرقام اليومية</summary>${Object.entries(byDay).reverse().map(([day,r])=>`<div class="ndl-between"><bdi>${day}</bdi><span>${N(r.visit)} زيارة · ${N(r.download)} بدء تحميل</span></div>`).join('')}</details>`}
   <p>إجماليات بتوقيت دمشق. يُحسب بدء التحميل عند تسليم الملف للمتصفّح، وقد لا يكتمل التنزيل أو التثبيت.</p>
   </article>
   <div class="ndl-columns">${box('الزيارات حسب الجهاز','',split(devices,{android:'أندرويد',ios:'آيفون وآيباد',web:'الويب والأجهزة الأخرى'}),'device-mobile')}
   ${box('بدء التحميل حسب التطبيق','',split(apps,roles),'download-simple')}</div>`;
 }
 function historyView(){
  return box('نسخ الصفحة','تُعيد الاستعادة محتوى النسخة إلى المسوّدة للمراجعة. تبقى روابط الإصدارات مرتبطة بآخر اعتماد.',
   (record.history||[]).map(row=>`<div class="ndl-version"><div><strong>${row.version===0?'الصفحة الأصلية':'النسخة '+N(row.version)}</strong>
    <small>${E(stamp(row.at))}</small></div>${button('restore','استعادة','clock-counter-clockwise',`data-version="${E(row.version)}"`)}</div>`).join('')||
    '<p class="ndl-none">بعد أول نشر ستظهر هنا النسخة الأصلية وكل نسخة تنشرها لاحقًا.</p>','clock-counter-clockwise');
 }
 function message(text,error=false,reload=false){
  const area=$('[data-dl-message]');
  if(!area||closed)return;
  area.hidden=!text;
  area.dataset.kind=error?'error':'success';
  area.innerHTML=text?`${icon(error?'warning-circle':'check-circle')}<span>${E(text)}</span>${reload?button('reload','جلب أحدث نسخة','arrows-clockwise'):''}`:'';
  if(text&&error)area.scrollIntoView({block:'nearest'});
 }
 function sync(){
  if(closed||!content||!$('[data-dl-state]'))return;
  const changed=dirty(),same=live===saved,locked=Boolean(pending)||upload;
  const state=$('[data-dl-state]');
  state.textContent=upload?'جارٍ رفع الملف…':pending||(conflict?'تحتاج إلى مزامنة':changed?'تعديلات غير محفوظة':same?'مطابقة للمنشور':'مسوّدة محفوظة');
  state.dataset.changed=String(changed||conflict);
  root.setAttribute('aria-busy',String(locked));
  root.querySelectorAll('[data-dl-tab],[data-dl-act]').forEach(b=>{
   const action=b.dataset.dlAct;
   if(b.dataset.dlTab||['save','publish','reload','preview'].includes(action)){
    b.disabled=locked||(action==='save'&&(!changed||conflict))||(action==='publish'&&(changed||same||conflict));
   }
  });
  $('[data-dl-panel]').inert=Boolean(pending);
  for(const k of ['welcome','headline','cta'])$('[data-hero="'+k+'"]').textContent=content[k];
  for(const node of root.querySelectorAll('[data-phase]'))node.textContent=status(content[node.dataset.phase]);
  for(const node of root.querySelectorAll('[data-reason]'))node.hidden=!content.distribution[node.dataset.reason].paused&&!node.contains(document.activeElement);
  const tip=$('[data-dl-tip]');
  tip.textContent=conflict?'اجلب أحدث نسخة قبل الحفظ.':changed?'احفظ التعديلات قبل نشرها.':same?'لا توجد مسوّدة بانتظار النشر.':'جاهزة للمعاينة والنشر.';
 }
 function changed(){
  if(!conflict&&$('[data-dl-message]')?.dataset.kind==='success')message('');
  sync();
 }
 function showTab(id,{focus=false,restore=''}={}){
  unmountMedia?.();unmountMedia=null;
  tab=id;
  for(const b of root.querySelectorAll('[data-dl-tab]'))b.setAttribute('aria-pressed',String(b.dataset.dlTab===id));
  const panel=$('[data-dl-panel]');
  panel.setAttribute('aria-label',tabs.find(t=>t[0]===id)[1]);
  if(id==='media'){
   panel.replaceChildren();
   unmountMedia=mountDownloadMedia({host:panel,content,changed,leaveGuard,busy:v=>{upload=v;sync();},notify:(msg,k)=>{if(!closed)message(msg,k==='error');}});
  }else{
   panel.innerHTML=({content:contentView,design:designView,schedule:scheduleView,releases:releasesView,stats:statsView,history:historyView})[id]();
   if(id==='releases'&&!feed)void loadFeed();
  }
  sync();
  if(focus&&document.documentElement.dataset.ncMotion!=='reduce'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
   panel.animate([{opacity:.55,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:190,easing:'ease-out'});
  if(restore)$(restore)?.focus({preventScroll:true});
 }
 function draw(){
  unmountMedia?.();unmountMedia=null;
  root.innerHTML=`<div class="ndl-head"><div><h1>إدارة صفحة تحميل التطبيقات</h1><a href="${site}/" target="_blank" rel="noopener noreferrer"><bdi dir="ltr">downloads.nature-care.net</bdi>${icon('arrow-up-right')}</a></div>
   ${button('reload','تحديث','arrows-clockwise','aria-label="تحديث الصفحة"')}</div>
   <div class="ndl-hero"><div><span data-hero="welcome"></span><strong data-hero="headline"></strong><span data-hero="cta"></span></div>
    <img width="168" height="168" src="${site}/assets/bloom-0.webp" referrerpolicy="no-referrer" alt="" aria-hidden="true">
   </div>
   <div class="ndl-meta"><span>آخر نشر · ${E(stamp(record.publishedAt))}</span><span class="ndl-pill" data-dl-state role="status"></span></div>
   <div role="group" aria-label="إعدادات الصفحة" class="ndl-tabs">${tabs.map(([id,title,i])=>`<button type="button" data-dl-tab="${id}">${icon(i)}<span>${title}</span></button>`).join('')}</div>
   <div data-dl-message role="status" hidden></div>
   <section data-dl-panel class="ndl-stack"></section>
   <div class="ndl-bar"><small data-dl-tip></small>
    ${button('preview','معاينة','eye')+button('save','حفظ المسودة','archive')+button('publish','نشر','arrow-up-right','','ndl-primary')}</div>`;
  const art=$('.ndl-hero img');
  art.addEventListener('error',()=>{art.outerHTML=bloom();},{once:true});
  showTab(tab);
 }
 function check(){
  const issue=downloadProblem(content);
  if(!issue)return true;
  const [area,name,msg]=issue;
  if(tab!==area)showTab(area);
  message(msg,true);
  if(name){
   const input=$('[name="'+name+'"]');
   if(input){const wrap=input.closest('[data-reason]');if(wrap)wrap.hidden=false;input.setAttribute('aria-invalid','true');input.focus();}
  }
  return false;
 }
 function accept(result){
  if(!Number.isSafeInteger(result?.revision)||!result.draft||!result.live)throw Error('response');
  record=result;
  content=downloadContent(record.draft);
  live=signature(downloadContent(record.live));saved=signature(content);conflict=false;
  draw();
 }
 function errorText(e){
  if(e?.status===409||e?.code==='PT409'){
   conflict=true;
   return 'حُفظت تعديلات أخرى بعد فتحك الصفحة. احتفظ بما كتبته قبل جلب أحدث نسخة.';
  }
  if(e?.status===401||e?.status===403)return 'تعذّر تأكيد صلاحية الإدارة الكاملة. سجّل الدخول بحساب مخوّل ثم حاول مجددًا.';
  if(e?.status===400||e?.code==='PT400')return 'تعذّر قبول المحتوى. راجع النصوص والمواعيد والوسائط، ثم حاول مجددًا.';
  return 'لم يصل تأكيد الخادم. تحقّق من الاتصال ثم أعد المحاولة أو اطلب آخر نسخة.';
 }
 async function reload(){
  if(closed||pending||upload)return;
  if(dirty()&&!await confirm('جلب أحدث مسوّدة؟','ستفقد التغييرات غير المحفوظة في هذه الجلسة.','جلب المسوّدة'))return;
  if(closed)return;
  pending='جارٍ التحديث…';
  if(!record)root.innerHTML=`<div class="ndl-loading ndl-box" role="status"><h1>إدارة صفحة تحميل التطبيقات</h1>${bloom()}<p>جارٍ تحميل محتوى الصفحة…</p><i></i><i></i></div>`;
  sync();
  try{
   const result=await downloadManage({p_action:'read'});
   if(!closed){feed=undefined;accept(result);}
  }catch(e){
   if(closed)return;
   if(!record)root.innerHTML=`<div class="ndl-box ndl-loading" role="alert"><h1>إدارة صفحة تحميل التطبيقات</h1>${icon('warning-circle')}<p>${E(errorText(e))}</p>${button('reload','إعادة المحاولة','arrows-clockwise')}</div>`;
   else message(errorText(e),true,true);
  }finally{pending='';sync();}
 }
 async function mutate(action,version){
  if(pending||closed||upload||conflict)return;
  if(action!=='restore'&&!check())return;
  if(action==='publish'){
   if(dirty()||saved===live)return;
   const paused=Object.keys(roles).filter(k=>content.distribution[k].paused).map(k=>roles[k]);
   if(!await confirm('نشر المسوّدة على الموقع؟','ستظهر هذه التعديلات عند فتح صفحة التحميل.'+(paused.length?' سيُوقَف التحميل لتطبيق '+paused.join(' و')+'.':''),'نشر الآن'))return;
  }
  if(action==='restore'&&!await confirm('استعادة هذه النسخة؟','ستحلّ محلّ مسوّدتك الحالية، بما فيها أي تعديل غير محفوظ. تبقى الصفحة المنشورة كما هي.','استعادة كمسوّدة'))return;
  if(closed||pending||upload)return;
  pending=({save:'جارٍ حفظ المسوّدة…',publish:'جارٍ النشر…',restore:'جارٍ الاستعادة…'})[action];
  sync();
  try{
   if(!await verifyAccess()||closed)return;
   const params={p_action:action,p_expected:record.revision};
   if(action==='save')params.p_content=structuredClone(content);
   if(action==='restore')params.p_version=version;
   const result=await downloadManage(params);
   if(closed)return;
   if(action==='restore')tab='content';
   accept(result);
   const success=({save:'حُفظت المسوّدة وتبقى الصفحة المنشورة كما هي.',publish:'نُشرت التعديلات على صفحة التحميل.',restore:'استُعيدت النسخة كمسوّدة. راجعها قبل النشر.'})[action];
   message(success);notify(success);
  }catch(e){if(!closed)message(errorText(e),true,conflict);}
  finally{pending='';sync();}
 }
 function preview(){
  if(!check())return;
  pending='جارٍ تجهيز المعاينة…';sync();
  const done=reason=>{if(!closed){pending='';sync();message(reason||'فُتحت المعاينة في نافذة جديدة.',!!reason);}};
  try{stopPreview=startDownloadPreview(content,done);}catch{done('تعذّر فتح المعاينة. تحقّق من إعدادات المتصفح.');}
 }
 function move(from,to){
  const list=content.sections;
  if(!Number.isInteger(from)||!Number.isInteger(to)||from===to||from<0||to<0||to>=list.length||from>=list.length)return;
  const [id]=list.splice(from,1);list.splice(to,0,id);
  showTab('content',{restore:`[data-zone="${id}"] [data-dl-act="${to>from?'down':'up'}"]:not(:disabled),[data-zone="${id}"] [data-dl-act="visibility"]`});
  changed();
 }
 root.addEventListener('dragstart',e=>{
  const row=e.target.closest('[data-zone]');
  if(!row||pending)return;
  sorting=row.dataset.zone;
  e.dataTransfer.setData('text/plain',sorting);
 });
 root.addEventListener('dragover',e=>{
  const row=e.target.closest('[data-zone]');
  if(sorting&&row){e.preventDefault();row.dataset.dragging='';}
 });
 root.addEventListener('dragleave',e=>{const row=e.target.closest('[data-zone]');if(row)delete row.dataset.dragging;});
 root.addEventListener('drop',e=>{
  const row=e.target.closest('[data-zone]');
  if(!row||!sorting||pending)return;
  e.preventDefault();move(content.sections.indexOf(sorting),content.sections.indexOf(row.dataset.zone));sorting=null;
 });
 root.addEventListener('dragend',()=>{sorting=null;root.querySelectorAll('[data-dragging]').forEach(n=>delete n.dataset.dragging);});
 root.addEventListener('input',e=>{
  const el=e.target;
  if(!el.matches('[data-dl-field]')||pending)return;
  if(el.hasAttribute('aria-invalid')&&!conflict)message('');
  el.removeAttribute('aria-invalid');
  set(el.name,el.type==='checkbox'?el.checked:el.value);changed();
 });
 root.addEventListener('click',e=>{
  const b=e.target.closest('[data-dl-tab],[data-dl-act]');
  if(!b||b.disabled||pending||upload||closed)return;
  if(b.dataset.dlTab){showTab(b.dataset.dlTab,{focus:true});return;}
  const index=Number(b.dataset.index);
  switch(b.dataset.dlAct){
   case 'reload':void reload();break;
   case 'preview':preview();break;
   case 'save':void mutate('save');break;
   case 'publish':void mutate('publish');break;
   case 'restore':void mutate('restore',Number(b.dataset.version));break;
   case 'sync':void loadFeed();break;
   case 'range':days=Number(b.dataset.days);showTab('stats',{restore:`[data-days="${days}"]`});break;
   case 'up':move(index,index-1);break;
   case 'down':move(index,index+1);break;
   case 'visibility':{
    const id=content.sections[index],hidden=content.hidden;
    content.hidden=hidden.includes(id)?hidden.filter(k=>k!==id):[...hidden,id];
    showTab('content',{restore:`[data-index="${index}"][data-dl-act="visibility"]`});changed();break;
   }
   case 'add':
    if(content.features.length<8){
     const i=content.features.push('')-1;
     showTab('content');$('[name="features.'+i+'"]').focus();changed();
    }
    break;
   case 'remove':content.features.splice(index,1);showTab('content',{restore:'[data-dl-act="add"]'});changed();break;
  }
 });
 return {
  root,reload,get dirty(){return Boolean(dirty()||upload||pending&&record);},
  destroy(){closed=true;unmountMedia?.();stopPreview?.();root.replaceChildren();}
 };
}
