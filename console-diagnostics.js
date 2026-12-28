import {arabicError,createLeaveGuard,tellForm,working} from './console-feedback.js';
import {ROUTES,counted,escapeHTML as E,date,number as N,weekDate} from './console-model.js';
import {slowest} from './console-speed.js';
import {icon,noRows} from './console-views.js';
const states={new:'جديد',reviewing:'قيد المراجعة',fixing:'قيد الإصلاح',resolved:'تم الإصلاح'};
const apps={marketer:'المسوّقة',captain:'الكابتن',console:'الإدارة',owner:'المالك',staff:'دخول الموظفات',diagnostics:'مركز الأخطاء',server:'الخادم'};
export const blankDiagnostics=()=>({
 filters:{days:'30'},offset:0,result:null,details:null,selected:null,
 loading:false,error:'',verificationRequired:false,verifying:false,sequence:0,
});
const select=(key,label,values,current)=>`<label>${label}<select data-diagnostic-filter="${key}"><option value="">الكل</option>${Object.entries(values).map(([v,t])=>`<option value="${E(v)}" ${current===v?'selected':''}>${E(t)}</option>`).join('')}</select></label>`;
const tone=i=>i.severity==='fatal'?'red':'amber';
function details(d,write){
 if(!d?.issue)return '<div class="diagnostic-placeholder"><span class="round-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M3 12h4l3-7 4 14 3-7h4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span><h2>تفاصيل المشكلة المختارة</h2><p>التتبّع التقني وسياق العملية والجهاز وسجل المعالجة في مكان واحد.</p></div>';
 const i=d.issue,e=d.events||[];
 return `<header class="diagnostic-detail-head"><div><small>${E(apps[i.app]||i.app)} · ${E(i.latest_version)}</small><h2>${E(i.error_type)}</h2><p>${E(i.error_code)} · ${E(i.operation)}</p></div><span class="badge ${tone(i)}">${i.severity==='fatal'?'انهيار حرج':'خطأ تقني'}</span></header>
 <div class="diagnostic-facts"><span>الوقائع <b>${N(i.occurrences)}</b></span><span>الأجهزة المحتفظ بها <b>${N(d.devices)}</b></span><span>الحسابات الموثّقة <b>${N(d.accounts)}</b></span></div>
 ${write?`<form data-diagnostic-status data-unsaved><label>حالة المعالجة<select name="state">${Object.entries(states).map(([k,v])=>`<option value="${k}" ${i.state===k?'selected':''}>${v}</option>`).join('')}</select></label><label>رقم بناء الإصلاح<input name="fixed_build" type="number" min="1" step="1" value="${E(i.fixed_build||'')}" inputmode="numeric"></label><p class="form-error" role="alert"></p><button class="button primary">حفظ الحالة</button></form>`:`<p class="badge">${E(states[i.state])}</p>`}
 <p class="muted">آخر وصول ${date(i.last_at)} · أقدم ظهور ${date(i.first_at)}</p>
 <h3>الوقائع والتتبّع</h3>${e.map((r,n)=>{const p=r.payload;return `<details class="diagnostic-event" ${n===0?'open':''}><summary>${date(r.occurred_at)} · ${E(p.version)} / ${N(p.build)} · ${E(p.platform)}</summary>
 <dl><dt>الشاشة / العملية</dt><dd>${E(p.route)} / ${E(p.operation)}</dd><dt>الجهاز / النظام</dt><dd>${E(p.device)} / ${E(p.os)}</dd><dt>التحقق</dt><dd>${r.actor?'حساب موثّق':'حدث دون حساب موثّق'}</dd><dt>المصدر</dt><dd class="diagnostic-code">${E(p.commit||'مرجع المصدر غير مرفق')}</dd><dt>معرّف الواقعة</dt><dd class="diagnostic-code">${E(r.id)}</dd><dt>وقت الاستلام</dt><dd>${date(r.received_at)}</dd></dl>
 <pre dir="ltr" tabindex="0" aria-label="التتبّع التقني">${E(p.stack||'التتبّع غير متوفر لهذه الواقعة')}</pre><p class="muted">تتبّع خام منقّى. لا يُنسب ملف أو سطر إلى المصدر دون خريطة مطابقة للحزمة.</p>
 <h4>الخطوات التقنية السابقة</h4><ol>${(p.breadcrumbs||[]).map(b=>`<li><bdi>${E(b.route)} · ${E(b.operation)}</bdi></li>`).join('')||'<li>لا خطوات مسجّلة</li>'}</ol></details>`;}).join('')}
 ${(i.occurrences>e.length)?'<p class="muted">تعرض أحدث 20 واقعة؛ عدّاد المشكلة يشمل جميع الوقائع المقبولة.</p>':''}
 <h3>سجل المعالجة</h3><div class="diagnostic-history">${(d.history||[]).map(h=>`<p>${date(h.at)} · ${E(states[h.old_state]||'—')} ← ${E(states[h.new_state]||'—')}${h.actor?'':' · إعادة فتح تلقائية'}${h.fixed_build?' · بناء '+N(h.fixed_build):''}</p>`).join('')||'<p class="muted">لم تُسجّل تغييرات بعد.</p>'}</div>`;
}
// What took long on the device that is open here, for one who is told that the console is slow (console-speed.js).
const speed=()=>{const list=slowest();return `<section class="panel diagnostic-speed" aria-labelledby="diagnostic-speed-title"><div class="diagnostic-list-head"><h2 id="diagnostic-speed-title">أبطأ الاستجابات على هذا الجهاز</h2><small>${N(list.length)}</small></div>
 ${list.length?`<ol>${list.map(r=>`<li><span><b>${E(ROUTES.find(([key])=>key===r.route)?.[1]||r.route||'—')}</b><small><bdi dir="ltr">${E(r.control||'—')}</bdi></small></span><span><b>${N(r.ms)} ملي ثانية</b><small>${E(counted(r.times,'مرة'))} · آخرها ${E(weekDate(r.day))}</small></span></li>`).join('')}</ol>`:'<p class="muted">لا استجابة تجاوزت 200 ملي ثانية في آخر 30 يومًا.</p>'}
 <p class="muted">القسم والزر والمدة فقط، محفوظة على هذا الجهاز ولا تُرسل. القياس من الضغطة إلى ظهور أول أثر لها.</p></section>`;};
export function diagnosticsPanel(m=blankDiagnostics()){
 const r=m.result,f=m.filters,s=r?.summary;
 const error=m.error?`<p class="form-error" role="alert">${E(m.error)}</p>`:'';
 const refresh=m.verificationRequired?'':`<button class="button secondary" data-diagnostic-action="refresh" ${m.loading?'disabled':''}>تحديث التقارير</button>`;
 const header=`<section id="diagnostics-center" aria-busy="${m.loading||m.verifying}"><div class="diagnostic-intro"><div><p class="eyebrow">متابعة استقرار التطبيقات</p><h1 tabindex="-1">أخطاء التطبيقات</h1><p>تقارير تلقائية تساعدك على معرفة موضع العطل ومتابعة إصلاحه.</p></div>${refresh}</div>`;
 if(m.verificationRequired)return `${header}
 <div class="panel diagnostic-message">
  <h2>يلزم تأكيد هويتك لعرض التقارير</h2>
  <p>إكمال التحقق بخطوتين باستخدام تطبيق المصادقة.</p>
  ${error}
  <button class="button primary" type="button" data-diagnostic-action="verify" ${m.verifying?'disabled':''}>${m.verifying?'جارٍ التحقق…':'التحقق وعرض التقارير'}</button>
 </div></section>`;
 if(!r)return `${header}${m.error
  ? `<div class="panel diagnostic-message"><h2>تعذّر تحميل التقارير</h2>${error}</div>${speed()}`
  : '<div class="diagnostic-skeleton" role="status">جارٍ تحميل التقارير…</div>'}</section>`;
 return `${header}
 <div class="diagnostic-metrics">${[['new','مشكلات جديدة'],['critical','حرجة مفتوحة'],['issues','مشكلات مطابقة'],['events','وقائع مسجّلة']].map(([key,title])=>`<article><span>${title}</span><strong>${s?N(s[key]):'—'}</strong></article>`).join('')}</div>
 <div class="panel diagnostic-filters"><label>بحث تقني<input data-diagnostic-search value="${E(f.search||'')}" placeholder="الخطأ أو الرمز أو الإصدار"></label>${select('app','التطبيق',apps,f.app)}${select('state','الحالة',states,f.state)}${select('severity','الخطورة',{fatal:'انهيار حرج',error:'خطأ تقني'},f.severity)}${select('environment','البيئة',{production:'التشغيل',preview:'معاينة',acceptance:'قبول'},f.environment)}${select('days','الفترة',{1:'آخر يوم',7:'آخر أسبوع',30:'آخر شهر',90:'آخر 90 يومًا'},f.days)}</div>
 ${error}
 <div class="diagnostic-layout"><section class="panel diagnostic-list" aria-label="المشكلات"><div class="diagnostic-list-head"><h2>المشكلات</h2><small>${N(r.total)}</small></div>
 ${r.rows.map(i=>`<button class="diagnostic-row ${m.selected===i.id?'active':''}" data-diagnostic-action="open" data-id="${E(i.id)}" aria-pressed="${m.selected===i.id}" ${m.loading?'disabled':''}><span class="badge ${tone(i)}">${i.severity==='fatal'?'حرج':'خطأ'}</span><span class="grow"><b><bdi>${E(i.error_type)}</bdi></b><small>${E(apps[i.app]||i.app)} · ${E(i.latest_version)} · ${E(states[i.state])}</small><small><bdi>${E(i.operation)}</bdi> · ${date(i.last_at)}</small></span><strong>${N(i.occurrences)}<small>واقعة</small></strong></button>`).join('')||(!m.loading?`<div class="diagnostic-empty">${noRows({filtered:Object.entries(f).some(([key,value])=>key!=='days'&&value),title:'لا مشكلات في هذه الفترة',text:'يصل هنا كل خطأ تقني تسجّله التطبيقات.',icon:'check-circle',
  clear:`<button type="button" class="button secondary" data-diagnostic-action="clear">${icon('x')}<span>مسح البحث والفلاتر</span></button>`})}</div>`:'')}
 ${r.total>30||m.offset>0?`<div class="diagnostic-pagination"><button class="button secondary" data-diagnostic-action="previous" ${m.offset===0||m.loading?'disabled':''}>السابق</button>${r.rows.length?`<span>${N(m.offset+1)}–${N(m.offset+r.rows.length)}</span>`:''}<button class="button secondary" data-diagnostic-action="next" ${m.offset+30>=r.total||m.loading?'disabled':''}>التالي</button></div>`:''}</section>
 <section class="panel diagnostic-detail" aria-label="تفاصيل المشكلة">${details(m.details,r.can_write)}</section></div><p class="muted">تُحفظ تفاصيل الوقائع 30 يومًا وملخصات المشكلات 90 يومًا. الأعداد لا تشمل ما تعذّر التقاطه أو رُفض بحدود الخدمة.</p>${speed()}</section>`;
}
export function diagnosticsController({model:m,rpc,render,active,isOwner,verifyOwner,leaveGuard=createLeaveGuard()}){
 let filterTimer,poll;
 const repaint=()=>{const focused=document.activeElement;const search=focused?.hasAttribute('data-diagnostic-search'),key=focused?.dataset?.diagnosticFilter,position=search?focused.selectionStart:null;render();const next=search?document.querySelector('[data-diagnostic-search]'):key?document.querySelector('[data-diagnostic-filter="'+key+'"]'):null;if(next){next.focus({preventScroll:true});if(search&&position!==null)next.setSelectionRange(position,position);}};
 function clearReports(){
  m.result=null;
  m.details=null;
  m.selected=null;
 }
 async function load(){
  if(!active()||m.verifying)return;
  const seq=++m.sequence;
  const current=()=>seq===m.sequence&&active();
  m.loading=true;
  m.verificationRequired=false;
  m.error='';
  repaint();
  try{
   const allowed=await rpc('diagnostics_permission');
   if(!current())return;
   if(allowed!==true){
    const owner=await isOwner();
    if(!current())return;
    clearReports();
    m.verificationRequired=owner===true;
    if(!m.verificationRequired)m.error='يلزم تفويض التشخيص التقني من المالك لعرض التقارير.';
    return;
   }
   const result=await rpc('diagnostics_directory',{p_filters:m.filters,p_offset:m.offset});
   if(!current())return;
   if(!Array.isArray(result?.rows))throw Error('تعذّرت قراءة قائمة التقارير. يمكن إعادة المحاولة.');
   m.result=result;
  }catch(error){
   if(!current())return;
   clearReports();
   m.error=arabicError(error,'تعذّر تحميل التقارير.');
  }finally{
   if(seq===m.sequence){
    m.loading=false;
    if(active())repaint();
   }
  }
 }
 async function verify(){
  if(!m.verificationRequired||m.verifying)return;
  const seq=m.sequence;
  m.verifying=true;
  m.error='';
  repaint();
  const verified=await verifyOwner(message=>{if(seq===m.sequence)m.error=message;});
  if(seq!==m.sequence)return;
  m.verifying=false;
  if(!active())return;
  if(verified)await load();
  else repaint();
  if(!active())return;
  const button=document.querySelector('[data-diagnostic-action="verify"]');
  (button??document.querySelector('#diagnostics-center h1'))?.focus({preventScroll:true});
 }
 async function open(id){
  if(!active()||!m.result||m.loading)return;
  const seq=++m.sequence;
  m.selected=id;
  m.error='';
  m.details=null;
  repaint();
  try{
   const result=await rpc('diagnostics_details',{p_issue:id});
   if(seq!==m.sequence||!active())return;
   m.details=result;
   repaint();
  }catch(error){
   if(seq!==m.sequence||!active())return;
   m.error=arabicError(error);
   repaint();
  }
 }
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-diagnostic-action]');
  if(!button||!active())return;
  const action=button.dataset.diagnosticAction;
  if(action==='verify'){void verify();return;}
  // The report is drawn again: a state that is being written in it is asked about first.
  void leaveGuard.ask(document.getElementById('diagnostics-center')).then(yes=>{
   if(!yes||!active())return;
   if(action==='open'){void open(button.dataset.id);return;}
   if(action==='clear'){m.filters={days:m.filters.days};m.offset=0;}
   if(action==='previous')m.offset=Math.max(0,m.offset-30);
   if(action==='next')m.offset+=30;
   void load();
  });
 });
 document.addEventListener('change',e=>{const key=e.target.dataset.diagnosticFilter;if(!key||!active())return;m.filters[key]=e.target.value;m.offset=0;void load();});
 document.addEventListener('input',e=>{if(!e.target.hasAttribute?.('data-diagnostic-search')||!active())return;m.filters.search=e.target.value;m.offset=0;clearTimeout(filterTimer);filterTimer=setTimeout(()=>void load(),300);});
 document.addEventListener('submit',async e=>{if(!e.target.hasAttribute?.('data-diagnostic-status')||!active())return;e.preventDefault();const free=working(e.target.querySelector('button')),data=new FormData(e.target);try{await rpc('diagnostics_update',{p_issue:m.selected,p_state:data.get('state'),p_fixed_build:data.get('fixed_build')?Number(data.get('fixed_build')):null});leaveGuard.saved(e.target);await open(m.selected);await load();}catch(error){const message=arabicError(error,'تعذّر حفظ الحالة. يمكن إعادة المحاولة.',{write:true}),said=e.target.isConnected&&e.target.querySelector('[role=alert]');free();if(said)tellForm(said,message);else{m.error=message;repaint();}}finally{free();}});
 return {load,start(){clearInterval(poll);poll=setInterval(()=>{if(active()&&!m.verificationRequired&&!document.hidden&&!document.querySelector('[data-diagnostic-status] :focus')&&!leaveGuard.dirty(document.getElementById('diagnostics-center')))void load();},60000);poll.unref?.();},reset(){clearInterval(poll);clearTimeout(filterTimer);Object.assign(m,blankDiagnostics(),{sequence:m.sequence+1});}};
}
