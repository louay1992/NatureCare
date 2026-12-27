import {escapeHTML as E} from './console-model.js';
import {working} from './console-feedback.js';

const labels={web:'الويب الموحّد',marketer:'المسوّقة',supervisor:'المشرفة'};
const roles={marketer:'المسوّقات',supervisor:'المشرفات',manager:'مديرات المبيعات',deputy:'النائبات'};
const number=n=>Number(n).toLocaleString('ar-SY');
const stamp=t=>t?new Date(t).toLocaleString('ar-SY',{timeZone:'Asia/Damascus',dateStyle:'short',timeStyle:'short'}):'لم يتغيّر بعد';
const local=t=>t?new Date(Date.parse(t)+10800000).toISOString().slice(0,16):'';
const when=value=>value?new Date(value+':00+03:00').toISOString():null;
const button=(key,title,kind='secondary',id='')=>`<button type="button" class="button ${kind}" data-action="transition" data-op="${key}" data-ref="${E(id)}">${title}</button>`;
const ratio=r=>r.total?Math.floor(1000*r.entered/r.total)/10:0;
export function milestone(r){return [99,95,90].find(p=>r.total>0&&r.entered*100>=r.total*p)||0;}
const allowed=s=>s.isOwner===true&&!s.scoped;
const alertLine=r=>milestone(r)?`<p class="login-move-alert" role="status">بلغ الانتقال ${number(milestone(r))}٪ على الأقل. راجع الفرق المتبقية قبل إيقاف الدخول الذكي.</p>`:'';

export function transitionLink(s){
 if(!allowed(s))return '';
 const r=s.transition?.report;
 return `<section class="panel login-move-link"><div><h2>تسجيل الدخول وفترة الانتقال</h2>
  <p>${r?status(r):'اختر شاشة الدخول وراجع تقدّم الحسابات المنقولة.'}</p>${r?alertLine(r):''}</div>
  ${button('open','متابعة انتقال المستخدمين','primary')}</section>`;
}
function status(r){
 return (r.active.length?'الدخول الذكي على '+r.active.map(k=>labels[k]).join('، '):
  Date.parse(r.settings.starts_at)>Date.parse(r.at)?'الشاشة العادية الآن · تشغيل مجدول':'الشاشة العادية للجميع')+
  (Date.parse(r.settings.preview_until)>Date.parse(r.at)?' · تجربة جهاز واحد سارية':'');
}
function progress(name,row){
 return `<div class="login-move-item"><div><strong>${E(name)}</strong><span>${number(ratio(row))}٪</span></div>
 <progress aria-label="${E(name)}" value="${row.entered}" max="${row.total||1}"></progress>
 <span>دخلت ${number(row.entered)} من ${number(row.total)} · المتبقي ${number(row.total-row.entered)}</span></div>`;
}
export function teamRows(report,query='',page=0){
 const q=query.trim().replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
 const teams=report.teams.filter(t=>(t.team_no+' '+t.name).includes(q));
 const size=10;
 return (teams.slice(page*size,(page+1)*size).map(t=>progress(t.team_no+' · '+t.name,t)).join('')||'<p>لا توجد نتائج.</p>')+
  `<div class="login-move-row">${page>0?button('prev','السابق'):''}
  <span>${number(teams.length)} فريقاً</span>${(page+1)*size<teams.length?button('next','التالي'):''}</div>`;
}
function settings(r){
 const s=r.settings;
 const scheduled=Date.parse(s.starts_at)>Date.parse(r.at);
 const preview=Date.parse(s.preview_until)>Date.parse(r.at);
 const links=[['ordinary','العادية'],['smart','الذكية']].map(([key,title])=>
  `<a class="button secondary" href="https://web.nature-care.net/?loginPreview=${key}" target="_blank" rel="noopener noreferrer">معاينة ${title}</a>`).join('');
 return `<section class="panel login-move-card"><h2>الدخول الذكي لفترة الانتقال</h2>
  <strong>${status(r)}</strong>
  <p>آخر تغيير · ${stamp(s.changed_at)}</p><div class="login-move-row">${links}</div>
  <p>تفتح المعاينة على الويب دون إرسال رمز. استخدم نافذة خاصة إذا كنت مسجّلاً.</p>
  <fieldset><legend>المنصات</legend><div class="login-move-row">
  ${Object.entries(labels).map(([k,label])=>`<label class="login-move-check"><input type="checkbox" name="channel" value="${k}" ${!s.channels.length||s.channels.includes(k)?'checked':''}>${label}</label>`).join('')}
  ${button('all','تحديد الكل','text')}</div></fieldset>
  <div class="login-move-dates"><label class="field">البداية · فارغة للتشغيل فوراً<input type="datetime-local" dir="ltr" name="start" value="${scheduled?local(s.starts_at):''}"></label>
  <label class="field">النهاية · فارغة للإيقاف اليدوي<input type="datetime-local" dir="ltr" name="end" value="${Date.parse(s.ends_at)>Date.parse(r.at)?local(s.ends_at):''}"></label></div>
  <p>المواعيد بتوقيت دمشق. تعود المنصات غير المحددة إلى الشاشة العادية. تستمر الجلسات والتحققات الجارية.</p>
  <div class="login-move-row">${button('configure',scheduled||r.active.length?'تحديث التشغيل':'تفعيل أو جدولة','primary')}
  ${s.channels.length||preview?button('stop','إيقاف الكل وإلغاء الجدولة'):''}</div>
  <details><summary>تجربة على جهاز المالك فقط</summary>
   <p>اضغط مطوّلاً على NatureCare في الدخول العادي. انسخ المعرّف هنا ثم اختر «تجربة الدخول الذكي عبر راسل» على الجهاز. يبقى التحقق الحقيقي مطلوباً. لا يتغيّر العرض العام.</p>
   ${preview?`<p>تنتهي التجربة في ${stamp(s.preview_until)}</p>${button('end_preview','إنهاء التجربة')}`:
   `<label class="field">معرّف الجهاز<input name="preview-tag" maxlength="32" dir="ltr" autocomplete="off"></label>${button('preview','اعتماد الجهاز ١٥ دقيقة')}`}
  </details></section>`;
}
export function transitionPage(s){
 if(!allowed(s)||!s.transition?.open)return '';
 const {report:r,error,notice}=s.transition;
 const header=`<div class="login-move-row"><h2 tabindex="-1" id="login-move-title">متابعة انتقال المستخدمين</h2>${button('back','الإعدادات','text')}${button('refresh','تحديث')}</div>
  <p role="status" id="login-move-note">${E(error||notice||(!r?'جارٍ تحميل التقرير…':''))}</p>`;
 if(!r)return '<div class="login-move-page">'+header+'</div>';
 return `<div class="login-move-page">${header}
  <section class="panel login-move-card login-move-summary">
   <div class="login-move-row"><h2>أول دخول مؤكّد</h2><span>حتى ${stamp(r.at)} بتوقيت دمشق</span></div>
   <div class="login-move-stats">${[['اكتمل الانتقال',number(ratio(r))+'٪'],['المنقولة',number(r.total)],['دخلت',number(r.entered)],['لم تدخل بعد',number(r.total-r.entered)]].map(([name,value])=>`<div>${name}<strong>${value}</strong></div>`).join('')}</div>
   ${alertLine(r)}<p>تنبيه في الصفحة عند ٩٠٪ و٩٥٪ و٩٩٪. يظهر أعلى حدّ تحقق عند تحديث التقرير.</p>
   <div class="login-move-roles">${r.roles.map(v=>progress(roles[v.role]||v.role,v)).join('')}</div>
  </section>
  <div class="login-move-columns"><div>${settings(r)}
  <section class="panel login-move-card"><h2>طلبات مراجعة الحسابات</h2>
   <p>مفتوحة ${number(r.outstanding)} · عولجت ${number(r.closed)} · رموز انتهت دون تحقق خلال ٢٤ ساعة ${number(r.failures)}</p>
   ${r.requests.length?'<p>تحقّق من الهوية قبل المعالجة. لا يغيّر إغلاق الطلب حساباً أو رقم هاتف.</p>':'<p>لا توجد طلبات تنتظر المعالجة.</p>'}
   ${r.requests.map(v=>`<div class="login-move-row"><div><bdi dir="ltr">${E(v.phone)}</bdi><p>${stamp(v.created_at)}</p></div>${button('resolve','تمت المعالجة','secondary',v.id)}</div>`).join('')}
   ${r.outstanding>50?'<p>تظهر أقدم ٥٠ حالة، تليها بقية الطلبات بعد المعالجة.</p>':''}</section></div>
   <section class="panel login-move-card"><h2>التقدّم حسب الفريق</h2><p>يشمل عضوات الفريق المنقولات ومشرفته وإدارته. قد تظهر المديرة ضمن عدة فرق وتُحسب مرة واحدة في الإجمالي.</p>
   <label class="field">رقم الفريق أو اسمه<input id="login-move-search" type="search" autocomplete="off"></label>
   <div id="login-move-teams">${teamRows(r)}</div></section></div></div>`;
}

export function transitionController({state,backend,render,confirm,verifyAccess,verifyOwner}){
 let generation=0,page=0,busy=false;
 const visible=()=>state.user&&allowed(state)&&state.route==='settings';
 const note=text=>{const out=document.getElementById('login-move-note');if(out){out.textContent=text;out.scrollIntoView({block:'nearest'});}};
 function reset(){generation++;busy=false;state.transition=null;}
 async function load(open=false,notice=''){
  if(!visible())return;
  const serial=++generation;
  if(open){state.transition={open:true};render();document.getElementById('login-move-title')?.focus();}
  try{
   const report=await backend.rpc('owner_transition_report');
   if(serial!==generation||!visible())return;
   if(!report?.settings)throw Error();
   state.transition={open,report,notice};page=0;
  }catch{
   if(serial!==generation||!visible())return;
   state.transition={open,error:'تعذّر تحميل التقرير. تحقّق من الاتصال ثم حدّث الصفحة.'};
  }
  if(open)render();
  else{
   const box=document.querySelector('.login-move-link');
   if(box)box.outerHTML=transitionLink(state);
  }
 }
 function filter(offset=0){
  const area=document.getElementById('login-move-teams');
  if(!area||!state.transition?.report)return;
  page=offset?Math.max(0,page+offset):0;
  area.innerHTML=teamRows(state.transition.report,document.getElementById('login-move-search').value,page);
  if(offset)document.getElementById('login-move-search').scrollIntoView({block:'center'});
 }
 async function act(btn){
  if(!visible()||busy)return;
  const op=btn.dataset.op;
  if(op==='back'){reset();render();return load();}
  if(op==='open'||op==='refresh')return load(true);
  if(op==='prev'||op==='next')return filter(op==='prev'?-1:1);
  const r=state.transition?.report;
  const root=btn.closest('.login-move-page');
  if(!r||!root)return;
  const inputs=[...root.querySelectorAll('input[name=channel]')];
  if(op==='all'){inputs.forEach(input=>{input.checked=true;});return;}
  const value=name=>root.querySelector('input[name="'+name+'"]').value;
  const details={};
  let message='العودة للشاشة العادية وإلغاء الجدولة والتجربة على كل المنصات.';
  if(op==='configure'){
   details.channels=inputs.filter(i=>i.checked).map(i=>i.value);
   if(!details.channels.length)return note('اختر منصة واحدة على الأقل أو استخدم إيقاف الكل.');
   details.start=when(value('start'));details.end=when(value('end'));
   if(details.end&&Date.parse(details.end)<=Math.max(Date.now(),Date.parse(details.start)||0))return note('اختر نهاية بعد البداية والوقت الحالي.');
   message='تشغيل الدخول الذكي على '+details.channels.map(k=>labels[k]).join('، ')+
     (details.start?' من '+stamp(details.start):' فوراً')+(details.end?' حتى '+stamp(details.end):' إلى حين الإيقاف')+' بتوقيت دمشق. ينتهي اختبار الجهاز الخاص.';
  }else if(op==='preview'){
   details.tag=value('preview-tag').replace(/[\s-]/g,'').toLowerCase();
   if(!/^[a-f0-9]{20}$/.test(details.tag))return note('انسخ معرّف الجهاز المكوّن من ٢٠ خانة.');
   message='السماح لهذا الجهاز بتجربة الشاشة الذكية لمدة ١٥ دقيقة. لا يتغيّر التحقق.';
  }else if(op==='end_preview')message='إنهاء تجربة الجهاز الخاص فقط.';
  else if(op==='resolve'){details.id=btn.dataset.ref;message='تأكيد معالجة طلب المراجعة دون تعديل الحساب.';}
  else if(op!=='stop')return;
  const serial=generation;
  const current=()=>visible()&&generation===serial;
  busy=true;const free=working(btn);
  try{
   if(!await confirm('تأكيد التغيير',message,'تأكيد')||!current())return;
   if(!await verifyAccess()||!current()||!await verifyOwner(note)||!current())return;
   await backend.rpc('owner_transition_change',{p_revision:r.settings.revision,p_action:op,p_details:details});
   if(current()){busy=false;await load(true,'حُفظ التغيير.');}
  }catch{if(current())note('تعذّر تأكيد الحفظ. حدّث التقرير قبل إعادة المحاولة.');}
  finally{if(current())busy=false;free();}
 }
 return {reset,load,act,filter};
}
