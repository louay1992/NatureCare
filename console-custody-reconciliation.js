import {arabicError} from './console-errors.js';
import {custodyFollowupsController} from './console-custody-followups.js';
import {escapeHTML as E,counted,waiting} from './console-model.js';
import {button,empty,icon,noRows,clearButton,readError} from './console-views.js';
import {onPhone,phoneTools,phoneSheet,phoneSearch,phoneFilters,clearFilters,phoneStrip,phoneCard,phoneCards,foldNote} from './console-phone-lists.js';
import {AUDIT_STATES,AUDIT_FAMILIES,AUDIT_REASONS,AUDIT_KINDS,auditFact,auditDate,auditMoney,auditNumber,auditReference,downloadCustodyExcel,custodyPrintHTML} from './console-custody-export.js';
import {resultOf,resultMark} from './console-results.js';

const money=v=>`<bdi class="nc-amount ca-money">${E(auditMoney(v))}</bdi>`;
const LABELS={completed:'مكتمل',failed:'فشل التشغيل',queued:'بانتظار التنفيذ',...AUDIT_STATES};
function status(state){return `<span class="ca-state ca-state-${E(state)}">${icon(state==='matched'?'check-circle':state==='queued'?'clock-counter-clockwise':'warning-circle')}${E(LABELS[state]||'غير متاح')}</span>`;}
const option=(v,label,selected)=>`<option value="${E(v)}"${v===selected?' selected':''}>${E(label)}</option>`;
const record=r=>`<bdi dir="ltr">${E(auditNumber(r.report_no))}</bdi>`;
const fresh=()=>({loaded:false,schedule:null,archive:null,archiveOffset:0,archiveBusy:false,archiveError:'',from:'',to:'',
 selected:null,report:null,reportBusy:false,reportError:'',search:'',state:'',offset:0,detail:null,detailBusy:false,detailError:'',issueOffset:0,
 evidence:null,evidenceBusy:false,evidenceError:'',evidenceOffset:0,requestBusy:false,requestError:'',requestId:null,exportBusy:false,exportError:'',exportProgress:''});
function scheduleView(s){
 if(!s)return '<p class="ca-schedule" role="status">جارٍ التحقق من الجدولة…</p>';
 const bad=!s.configured||s.delayed||s.daily?.late||s.daily?.status==='failed';
 // Nothing asks for attention: a phone keeps it to one line that unfolds.
 if(onPhone()&&!bad)return `<details class="page-about ca-schedule-line"><summary><span>يوميًا الساعة 04:00 بتوقيت دمشق · الموعد القادم ${E(auditDate(s.next_at))}</span>${icon('caret-down')}</summary>${s.daily?`<p>تقرير ${E(auditDate(s.daily.scheduled_for))}: ${s.daily.status==='completed'?'اكتمل وحُفظ':'بانتظار التنفيذ'}</p>`:''}${s.last_tick_at?`<p>آخر نبض ${E(auditDate(s.last_tick_at))}</p>`:'<p>بانتظار أول نبض</p>'}</details>`;
 return `<div class="ca-schedule${bad?' ca-schedule-warning':''}">${icon('clock-counter-clockwise')}<div>
 <strong>يوميًا الساعة 04:00 بتوقيت دمشق</strong><span>${!s.configured?'الجدولة غير متاحة. يلزم مراجعة إعداد مهمة الخادم.':s.delayed?'المهمة مفعّلة، ولم يصل نبض حديث. يلزم مراجعة التشغيل.':s.last_tick_at?'المهمة مفعّلة':'المهمة مفعّلة، بانتظار أول نبض'} · الموعد القادم ${E(auditDate(s.next_at))}</span>
 ${s.daily?`<small role="${s.daily.late||s.daily.status==='failed'?'alert':'status'}">تقرير ${E(auditDate(s.daily.scheduled_for))}: ${s.daily.status==='completed'?'اكتمل وحُفظ':s.daily.status==='failed'?(s.daily.attempt<3?'فشلت المحاولة '+E(s.daily.attempt)+'؛ ستُعاد تلقائيًا':'فشلت المحاولات الثلاث؛ يلزم فحص التشغيل'):s.daily.late?'تأخر إنجاز التقرير؛ يلزم مراجعة تشغيل الخادم':s.daily.status==='queued'?'بانتظار التنفيذ':'بانتظار بدء التنفيذ'}</small>`:'<small>أول تقرير دوري في الموعد القادم.</small>'}
 ${s.last_tick_at?`<small>آخر نبض ${E(auditDate(s.last_tick_at))}</small>`:''}</div></div>`;
}
function historyView(m,failed){
 return `<aside class="panel ca-history" id="custody-audit-history" tabindex="-1" aria-labelledby="custody-audit-history-title"><div class="panel-head"><h2 id="custody-audit-history-title">التقارير المحفوظة</h2></div>
 <form class="ca-history-filter" data-ca-form="archive"><label>من تاريخ<input type="date" name="from" value="${E(m.from)}"></label><label>إلى تاريخ<input type="date" name="to" value="${E(m.to)}"></label>${button('عرض الفترة','ca-history-filter','','secondary')}</form>
 <div aria-busy="${m.archiveBusy}">${m.archiveBusy&&!m.archive?waiting('جارٍ تحميل الأرشيف',{row:64,head:0,card:64,rows:5}):''}
 ${failed?'<p class="padded">لم تُقرأ التقارير المحفوظة.</p>':m.archiveError?`<p class="padded" role="alert">${E(m.archiveError)} ${button('إعادة المحاولة','ca-refresh','','text')}</p>`:''}
 ${m.archive?.rows?.length?`<ol class="ca-run-list">${m.archive.rows.map(r=>`<li><button type="button" data-action="ca-run" data-value="${E(r.id)}" aria-pressed="${m.selected===r.id}">
  <span>${record(r)} ${status(r.status==='completed'?(r.summary?.difference?'difference':r.summary?.review?'review':'completed'):r.status)}</span>
  <time datetime="${E(r.requested_at)}">${E(auditDate(r.as_of||r.requested_at))}</time><small>${r.trigger==='scheduled'?'دوري · المحاولة '+E(r.attempt):'طلب يدوي'}${r.summary?' · '+counted(r.summary.captains,'كابتن'):''}</small>
 </button></li>`).join('')}</ol>`:!m.archiveBusy&&!m.archiveError?'<p class="padded">لا تقارير محفوظة في هذه الفترة.</p>':''}</div>
 ${m.archiveOffset||m.archive?.has_more?`<nav class="ca-pager" aria-label="صفحات الأرشيف">${button('الأحدث','ca-history-prev','','secondary')}${button('الأقدم','ca-history-next','','secondary')}</nav>`:''}</aside>`;
}
function figuresView(m){
 const r=m.report?.run;if(!r)return '';
 if(r.status==='queued')return `<div class="ca-message" role="status">${icon('clock-counter-clockwise')}<h2>التقرير في طابور التنفيذ</h2><p>تحفظ مهمة الخادم اللقطة عند بدء المطابقة. ستظهر النتيجة هنا تلقائيًا.</p></div>`;
 if(r.status==='failed')return `<div class="ca-message ca-failed" role="alert">${icon('warning-circle')}<h2>لم تكتمل المطابقة</h2><p>لم تُحفظ أرقام جزئية كتقرير مطابق. يلزم مراجعة تشغيل الخادم ثم طلب تقرير جديد.</p><small>رمز المتابعة <bdi dir="ltr">${E(r.error_code)}</bdi> · ${E(auditDate(r.completed_at))}</small></div>`;
 const head=onPhone()?phoneFigures(m,r):`<div class="ca-report-top"><div><h2>${record(r)}</h2><p>لقطة حتى <time datetime="${E(r.as_of)}">${E(auditDate(r.as_of))}</time> بتوقيت دمشق</p></div>
 <dl class="ca-summary"><div><dt>كباتن مطابقون</dt><dd>${E(r.summary.matched)}</dd></div><div><dt>لديهم فروق</dt><dd>${E(r.summary.difference)}</dd></div><div><dt>بحاجة مراجعة</dt><dd>${E(r.summary.review)}</dd></div></dl></div>
 <p class="ca-definition">${DEFINITION}</p>
 <form class="ca-filters" data-ca-form="accounts"><label>البحث عن كابتن<input type="search" name="search" maxlength="120" value="${E(m.search)}" placeholder="اسم الكابتن"></label>
 <label>حالة الحساب<select name="state">${option('','كل الحالات',m.state)}${Object.entries(AUDIT_STATES).map(([v,l])=>option(v,l,m.state)).join('')}</select></label>${button('تطبيق','ca-filter','','secondary')}</form>
 ${m.report.rows.length?`<div${resultOf(m.report.total,'حساب')} class="table-scroll ca-table-scroll" role="region" aria-label="نتائج مطابقة العهدة" tabindex="0"><table class="ca-table"><caption class="sr-only">نتيجة مستقلة لكل كابتن وعملة</caption><thead><tr>${['م','الكابتن / العملة','الحالة','من المصدر','دفتر العهدة','الرصيد المعروض','فرق الدفتر','فرق العرض','الفروق'].map(l=>`<th scope="col">${l}</th>`).join('')}</tr></thead>
 <tbody>${m.report.rows.map((c,i)=>`<tr data-ca-result="${E(c.state)}"><td>${m.offset+i+1}</td><th scope="row"><button class="ca-person" type="button" data-action="ca-person" data-index="${i}">${E(c.name)}<small>${E(c.currency)}${c.active?'':' · غير فعّال'}</small></button></th><td>${status(c.state)}</td>${[c.source_total,c.ledger_total,c.operational_total,c.ledger_gap,c.operational_gap].map(v=>`<td class="ca-amount">${money(v)}</td>`).join('')}<td>${E(c.issue_count)}</td></tr>`).join('')}</tbody></table></div>`:noRows({level:2,filtered:!!(m.search||m.state),clear:clearButton('ca-clear'),title:'لا حسابات في هذا التقرير',text:'يضم التقرير حساب كل كابتن له حركة عهدة.',icon:'wallet'})}`;
 return `${head}
 ${m.offset||m.report.has_more?`<nav class="ca-pager" aria-label="صفحات حسابات المطابقة">${button('السابق','ca-prev','','secondary')}<span>${m.offset+1}–${m.offset+m.report.rows.length} من ${m.report.total}</span>${button('التالي','ca-next','','secondary')}</nav>`:''}
 ${onPhone()?foldNote(DEFINITION):''}<p class="ca-provenance">${counted(r.summary.accounts,'حساب')} / عملة · إصدار المطابقة ${E(r.version)} · ${r.trigger==='scheduled'?'موعد التشغيل '+E(auditDate(r.scheduled_for)):'طلب يدوي'} · اللقطة محفوظة ولا تعدّل المال.</p>`;
}
// On a phone: the snapshot in one line, its counts in a strip, and one card for each account that opens its sources.
const DEFINITION='فرق الدفتر = دفتر العهدة − المستحق من العمليات الأصلية. الموجب زيادة مسجّلة، والسالب نقص مسجّل. العملات مستقلة؛ القيم غير القابلة للمقارنة تحتاج مراجعة.';
function phoneFigures(m,r){
 const states=`<label>حالة الحساب<select name="state">${option('','كل الحالات',m.state)}${Object.entries(AUDIT_STATES).map(([v,l])=>option(v,l,m.state)).join('')}</select></label>`;
 return `<div class="ca-report-top"><div><h2>${record(r)}</h2><p>لقطة حتى <time datetime="${E(r.as_of)}">${E(auditDate(r.as_of))}</time> بتوقيت دمشق</p></div></div>
 ${phoneStrip([['كباتن مطابقون',String(r.summary.matched)],['لديهم فروق',String(r.summary.difference)],['بحاجة مراجعة',String(r.summary.review)]])}
 ${phoneTools(`<form class="ca-search" data-ca-form="accounts">${phoneSearch('name="search" maxlength="120"',m.search,'البحث عن كابتن','اسم الكابتن')}</form>`,
  phoneFilters('custody-filters',states,{form:'data-ca-form="accounts"',active:m.state?1:0,clear:clearFilters('ca-clear'),count:counted(m.report.total,'حساب')}))}
 ${resultMark(m.report.rows.length&&m.report.total,'حساب')}${m.report.rows.length?phoneCards(m.report.rows.map((c,i)=>phoneCard({cls:'ca-person',open:`data-action="ca-person" data-index="${i}" data-ca-result="${E(c.state)}"`,title:c.name,tag:status(c.state),
   lines:[{html:`من المصدر ${money(c.source_total)} · الدفتر ${money(c.ledger_total)}`},{html:`المعروض ${money(c.operational_total)} ${E(c.currency)}${c.operational_gap==null||Number(c.operational_gap)?` · فرق العرض ${money(c.operational_gap)}`:''}`}],
   amount:c.ledger_gap==null||Number(c.ledger_gap)?money(c.ledger_gap):'',side:[c.ledger_gap==null||Number(c.ledger_gap)?'فرق الدفتر':'',c.active?'':'غير فعّال',Number(c.issue_count)?(Number(c.issue_count)===1?'فرق واحد':'عدد الفروق '+E(c.issue_count)):''].filter(Boolean).join(' · ')})),'نتائج مطابقة العهدة')
  :noRows({level:2,filtered:!!(m.search||m.state),clear:clearButton('ca-clear'),title:'لا حسابات في هذا التقرير',text:'يضم التقرير حساب كل كابتن له حركة عهدة.',icon:'wallet'})}`;
}
function detailView(m,canStatement){
 const d=m.detail;if(!d&&!m.detailBusy&&!m.detailError)return '';
 if(m.detailBusy&&!d)return '<section class="panel ca-detail" role="status"><p class="padded">جارٍ تحميل مصادر الفرق…</p></section>';
 return `<section class="panel ca-detail" aria-busy="${m.detailBusy}"><div class="panel-head"><div><h2>${E(d?.person.name||'تفاصيل المطابقة')}</h2><p>${E(d?.person.currency||'')} · الأدلة من اللقطة نفسها</p></div>${button('إغلاق التفاصيل','ca-detail-close','','text','x')}</div>
 ${m.detailError?`<p class="padded" role="alert">${E(m.detailError)}</p>`:''}
 ${d?`<div class="ca-detail-body"><div class="ca-detail-actions">${status(d.person.state)}${canStatement?button('كشف الحركات الحالي','ca-statement','','secondary','list'):''}<small>الكشف الحالي قد يتغيّر بعد وقت هذه اللقطة.</small></div>
 ${d.person.sources.length?`<div class="table-scroll"><table class="ca-source-table"><caption>تكوين المستحق حسب المصدر</caption><thead><tr><th scope="col">المصدر</th><th scope="col">المستحق</th><th scope="col">في الدفتر</th><th scope="col">المراجع</th></tr></thead><tbody>${d.person.sources.map(s=>`<tr><th scope="row">${E(AUDIT_FAMILIES[s.family]||s.family)}</th><td>${money(s.expected)}</td><td>${money(s.actual)}</td><td>${E(s.sources)}</td></tr>`).join('')}</tbody></table></div>`:''}
 <div class="ca-comparison"><h3>مقارنة هذا الحساب</h3><dl>${[['المستحق من العمليات',d.person.source_total],['دفتر العهدة',d.person.ledger_total],['الرصيد المعروض',d.person.operational_total],['فرق الدفتر',d.person.ledger_gap],['فرق العرض',d.person.operational_gap]].map(([label,value])=>`<div><dt>${label}</dt><dd>${money(value)}</dd></div>`).join('')}</dl><p>فرق العرض = الرصيد المعروض − دفتر العهدة؛ الموجب أعلى في العرض والسالب أقل. ${d.person.operational_total==null?'الرصيد التشغيلي غير قابل للمقارنة؛ يجب مراجعة العملة أو توفر الحساب.':''}</p></div>
 ${d.person.operational_total==null||Number(d.person.operational_gap)!==0?button('متابعة فرق العرض','ca-view-case','','secondary'):''}
 <h3>الفروق المصدرية وأسباب المراجعة · ${E(d.person.issue_count)}</h3>${d.rows.length?`<ol class="ca-issues" start="${m.issueOffset+1}">${d.rows.map((i,n)=>`<li><div class="ca-issue-head"><div><strong>${E(auditReference(i))}</strong><p>${E(AUDIT_REASONS[i.reason]||i.reason)}</p><small>${E(AUDIT_FAMILIES[i.family]||i.family)}</small></div><button class="button secondary" data-action="ca-case" data-index="${n}" type="button">متابعة الفرق</button>${i.entry_count?`<button class="button secondary" data-action="ca-evidence" data-index="${n}" type="button">عرض ${counted(i.entry_count,'قيد','',{after:true})}${icon('list')}</button>`:'<span class="ca-no-posting">لا قيود مقابلة</span>'}</div>
 <dl class="ca-issue-values"><div><dt>المستحق</dt><dd>${money(i.expected)}</dd></div><div><dt>المثبت</dt><dd>${money(i.actual)}</dd></div><div><dt>الفرق</dt><dd>${money(i.gap)}</dd></div></dl>
 <details><summary>مراجع المصدر المحفوظة</summary><dl class="ca-facts"><div><dt>المرجع الكامل</dt><dd><bdi dir="ltr">${E(i.ref)}</bdi></dd></div>${Object.entries(i.facts||{}).map(([k,v])=>`<div><dt>${E(({order_no:'رقم الطلب',reward_no:'رقم الجائزة',reward:'الجائزة',transfer_no:'رقم التحويل',deposit_no:'رقم الإيداع',status:'الحالة المحفوظة',scope:'نطاق الطلب',kind:'نوع الدفعة',note:'الملاحظة',withdrawal_id:'مرجع القبض',reversed:'عُكس الإيداع',current_currency:'عملة النظام الحالية'})[k]||k)}</dt><dd>${E(auditFact(k,v))}</dd></div>`).join('')}</dl></details></li>`).join('')}</ol>`:'<p>لا فروق مصدرية في هذا الحساب. تبقى حالة المقارنة مع الرصيد المعروض مبيّنة أعلاه.</p>'}
 ${m.issueOffset||d.has_more?`<nav class="ca-pager" aria-label="صفحات الفروق">${button('السابق','ca-issues-prev','','secondary')}${button('التالي','ca-issues-next','','secondary')}</nav>`:''}
 ${evidenceView(m)}</div>`:''}</section>`;
}
function evidenceView(m){
 if(m.evidenceBusy&&!m.evidence)return '<p role="status">جارٍ تحميل القيود المحفوظة…</p>';
 if(m.evidenceError)return `<p role="alert">${E(m.evidenceError)}</p>`;
 const e=m.evidence;if(!e)return '';
 return `<section class="ca-evidence" tabindex="-1"><div class="ca-evidence-heading"><h3>القيود الدليلية · ${E(auditReference(e.issue))}</h3>${button('إغلاق القيود','ca-evidence-close','','text')}</div>
 <ol start="${m.evidenceOffset+1}">${e.postings.map(p=>`<li><span><bdi dir="ltr">#${E(p.seq)}</bdi> · ${E(auditDate(p.at))}</span><strong>${money(p.amount)} ${E(p.currency)}</strong><small>${E(AUDIT_KINDS[p.kind]||p.kind)}${p.note?' · '+E(p.note):''}${p.source==='backfill'?' · قيد مُعاد بناؤه':''}</small></li>`).join('')}</ol>
 ${m.evidenceOffset||e.has_more?`<nav class="ca-pager" aria-label="صفحات القيود الدليلية">${button('السابق','ca-evidence-prev','','secondary')}${button('التالي','ca-evidence-next','','secondary')}</nav>`:''}</section>`;
}
export function custodyReconciliationController({backend,canWrite=()=>false,canReadStatements=()=>false,openStatement=()=>{}}){
 let m=fresh(),host=null,epoch=0,archiveRead=0,reportRead=0,detailRead=0,evidenceRead=0,exportRead=0,timer=null,needsRefresh=true;const frames=new Set();
 const followups=custodyFollowupsController({backend,canWrite,openReport:id=>select(id)});
 const active=()=>host?.isConnected;
 function paint(){
  if(!active())return;
  const focused=host.contains(document.activeElement)?document.activeElement:null;
  const focusAction=focused?.dataset.action,focusIndex=focused?.dataset.index,focusValue=focused?.dataset.value;
  const field=focused?.name&&focused.closest('[data-ca-form]')?{form:focused.closest('[data-ca-form]').dataset.caForm,name:focused.name,value:focused.value,start:focused.selectionStart,end:focused.selectionEnd}:null;
  const complete=m.report?.run.status==='completed';
  // Without the archive nothing is known, not even that there is no report: the page says so once, where the report would be.
  const failed=!!m.archiveError&&!m.archive&&!m.selected;
  const exportBar=`<div class="ca-export-bar"><span>نتائج اللقطة المحفوظة</span><div>${button('Excel','ca-excel','','secondary','download-simple')}${button('طباعة / PDF','ca-print','','secondary','file-text')}</div></div>`;
  host.innerHTML=`<div class="ca-workspace"><header class="ca-heading"><div><h1>مطابقة العهدة</h1>${onPhone()?'':'<p>مصادر المستحق، دفتر العهدة، والرصيد المعروض — في لقطة قابلة للتتبع.</p>'}</div><div class="ca-actions">
   ${onPhone()?'':button('تحديث','ca-refresh','','secondary','arrows-clockwise')+button('التقارير','ca-history-focus','','text','list')}${button('متابعة الفروق','ca-cases','','secondary','list')}
   ${canWrite()?`<button class="button primary" type="button" data-action="ca-new"${m.requestBusy||!m.schedule?.configured?' disabled':''}>${icon('plus')}${m.requestBusy?'جارٍ طلب التقرير…':m.requestId?'متابعة طلب التقرير':'طلب تقرير الآن'}</button>`:''}${onPhone()?phoneSheet('custody-tools','أدوات المطابقة',`${icon('dots-three')}<span class="sr-only">أدوات المطابقة</span>`,`<div class="pl-menu">${button('التقارير المحفوظة','ca-history-focus','','secondary','list')}${button('تحديث','ca-refresh','','secondary','arrows-clockwise')}</div>`):''}</div></header>
  ${scheduleView(m.schedule)}${m.requestError?`<p class="ca-error" role="alert">${E(m.requestError)}</p>`:''}
  <div class="ca-layout"><div class="ca-report-column"><section class="panel ca-report" aria-busy="${m.reportBusy}">
   ${onPhone()?'':exportBar}
   ${m.exportBusy?`<p class="ca-export-status" role="status">${E(m.exportProgress||'جارٍ تحضير الملف…')} ${button('إيقاف التصدير','ca-export-cancel','','text')}</p>`:''}
   ${m.exportError?`<p class="ca-error" role="alert">${E(m.exportError)}</p>`:''}
   ${m.reportBusy?waiting('جارٍ تحميل نتيجة المطابقة'):m.reportError?`<p class="padded" role="alert">${E(m.reportError)} ${button('إعادة المحاولة','ca-report-retry','','text')}</p>`:m.report?figuresView(m):failed?readError(m.archiveError,'ca-refresh'):!m.loaded?waiting('جارٍ تحميل أحدث تقرير'):empty('لا تقرير بعد','يظهر أحدث تقرير محفوظ هنا. ويمكن طلب لقطة جديدة عند تفعيل مهمة الخادم.','','','wallet',2)}
   ${onPhone()?exportBar:''}</section>${detailView(m,canReadStatements())}<div data-ca-followup-slot></div></div>${historyView(m,failed)}</div></div>`;
  followups.mount(host.querySelector('[data-ca-followup-slot]'));
  for(const a of['ca-excel','ca-print'])host.querySelector(`[data-action="${a}"]`).disabled=!complete||m.reportBusy||m.exportBusy;
  const disable=(a,test)=>{const b=host.querySelector(`[data-action="${a}"]`);if(b)b.disabled=!!test;};
  disable('ca-prev',m.offset===0);disable('ca-next',!m.report?.has_more);disable('ca-history-prev',m.archiveOffset===0);disable('ca-history-next',!m.archive?.has_more);
  disable('ca-issues-prev',m.issueOffset===0);disable('ca-issues-next',!m.detail?.has_more);disable('ca-evidence-prev',m.evidenceOffset===0);disable('ca-evidence-next',!m.evidence?.has_more);
  if(field){const el=host.querySelector(`[data-ca-form="${field.form}"] [name="${field.name}"]`);if(el){el.value=field.value;el.focus({preventScroll:true});if(el.type==='search'&&field.start!=null)el.setSelectionRange(field.start,field.end);}}
  else if(focusAction){[...host.querySelectorAll('[data-action]')].find(el=>el.dataset.action===focusAction&&el.dataset.index===focusIndex&&el.dataset.value===focusValue)?.focus({preventScroll:true});}
 }
 function stop(){clearTimeout(timer);timer=null;}
 function poll(){stop();if(!active()||document.visibilityState==='hidden')return;const waiting=m.report?.run.status==='queued'||m.archive?.rows.some(r=>r.status==='queued');
  timer=setTimeout(()=>{if(active()){if(followups.isEditing())poll();else void refresh(true);}},waiting&&m.schedule?.configured&&!m.schedule.delayed?4000:60000);
 }
 function visibility(){if(document.visibilityState==='visible'&&active())void refresh(true);else stop();}
 async function loadArchive(quiet=false){
  const session=epoch,read=++archiveRead;m.archiveBusy=!quiet;m.archiveError='';if(!quiet)paint();
  const results=await Promise.allSettled([backend.rpc('admin_custody_audit_status'),backend.rpc('admin_custody_audit_runs',{p_from:m.from||null,p_to:m.to||null,p_offset:m.archiveOffset})]);
  if(session!==epoch||read!==archiveRead)return;
  m.loaded=true;m.archiveBusy=false;
  if(results[0].status==='fulfilled')m.schedule=results[0].value;else{m.schedule=null;m.archiveError=results[0].reason.message||'تعذّر التحقق من الجدولة.';}
  if(results[1].status==='fulfilled'&&Array.isArray(results[1].value?.rows))m.archive=results[1].value;
  else m.archiveError=results[1].reason?.message||'تعذّر تحميل الأرشيف.';
  if(!m.selected&&m.archive?.rows[0]){m.selected=m.archive.rows[0].id;void loadReport();}
  paint();poll();
 }
 async function loadReport(quiet=false){
  if(!m.selected)return;const id=m.selected,session=epoch,read=++reportRead;
  if(!quiet){m.reportBusy=true;m.reportError='';paint();}
  try{const r=await backend.rpc('admin_custody_audit_report',{p_report:id,p_search:m.search||null,p_state:m.state||null,p_offset:m.offset});
   if(session!==epoch||read!==reportRead||m.selected!==id)return;
   if(r?.run?.id!==id||!Array.isArray(r.rows))throw Error('تعذّر تأكيد هوية التقرير.');m.report=r;m.reportError='';
  }catch(e){if(session===epoch&&read===reportRead)m.reportError=arabicError(e,'تعذّر تحميل التقرير.');}
  finally{if(session===epoch&&read===reportRead){m.reportBusy=false;paint();poll();}}
 }
 async function refresh(quiet=false){needsRefresh=false;await Promise.all([loadArchive(quiet),m.selected?loadReport(quiet):Promise.resolve()]);}
 function clearDetails(){++detailRead;++evidenceRead;m.detail=null;m.detailBusy=false;m.detailError='';m.evidence=null;m.evidenceBusy=false;m.evidenceError='';m.issueOffset=0;m.evidenceOffset=0;}
 function select(id){++exportRead;m.exportBusy=false;m.exportError='';m.selected=id;m.offset=0;m.report=null;clearDetails();void loadReport();paint();}
 async function details(person,offset=0){
  const id=m.selected,session=epoch,read=++detailRead;m.detail=null;m.detailBusy=true;m.detailError='';m.issueOffset=offset;++evidenceRead;m.evidence=null;m.evidenceBusy=false;m.evidenceError='';paint();
  try{const r=await backend.rpc('admin_custody_audit_issues',{p_report:id,p_captain:person.captain_id,p_currency:person.currency,p_offset:offset});
   if(session!==epoch||read!==detailRead||id!==m.selected)return;
   if(r?.person?.captain_id!==person.captain_id||r.person.currency!==person.currency||!Array.isArray(r.rows))throw Error('تعذّر تأكيد حساب المطابقة.');m.detail=r;
  }catch(e){if(session===epoch&&read===detailRead)m.detailError=arabicError(e,'تعذّر تحميل الفروق.');}
  finally{if(session===epoch&&read===detailRead){m.detailBusy=false;paint();host?.querySelector('.ca-detail')?.scrollIntoView({block:'nearest'});}}
 }
 async function evidence(item,offset=0){
  const id=m.selected,person=m.detail?.person;if(!person)return;const session=epoch,read=++evidenceRead;m.evidence=null;m.evidenceBusy=true;m.evidenceError='';m.evidenceOffset=offset;paint();
  try{const r=await backend.rpc('admin_custody_audit_evidence',{p_report:id,p_captain:person.captain_id,p_currency:person.currency,p_key:item.key,p_offset:offset});
   if(session!==epoch||read!==evidenceRead||id!==m.selected)return;
   if(r?.issue?.key!==item.key||!Array.isArray(r.postings))throw Error('تعذّر تأكيد الدليل.');m.evidence=r;
  }catch(e){if(session===epoch&&read===evidenceRead)m.evidenceError=arabicError(e,'تعذّر تحميل القيود.');}
  finally{if(session===epoch&&read===evidenceRead){m.evidenceBusy=false;paint();host?.querySelector('.ca-evidence')?.focus({preventScroll:true});}}
 }
 async function create(){
  if(!canWrite()||m.requestBusy)return;const session=epoch;m.requestBusy=true;m.requestError='';m.requestId||=crypto.randomUUID();const request=m.requestId;paint();
  try{const run=await backend.rpc('admin_custody_audit_request',{p_request:request});if(session!==epoch)return;
   if(run?.id!==request)throw Error('تعذّر تأكيد طلب التقرير. يمكن إعادة المحاولة بالطلب نفسه.');m.requestId=null;m.archiveOffset=0;m.from='';m.to='';select(run.id);await loadArchive(true);
  }catch(e){if(session===epoch)m.requestError=arabicError(e,'تعذّر تأكيد الطلب. يمكن إعادة المحاولة دون تكراره.');}
  finally{if(session===epoch){m.requestBusy=false;paint();poll();}}
 }
 async function exportData(format){
  if(m.exportBusy||m.report?.run.status!=='completed')return;
  const id=m.selected,session=epoch,read=++exportRead,search=m.search,state=m.state;
  const current=()=>session===epoch&&read===exportRead&&id===m.selected&&search===m.search&&state===m.state;
  m.exportBusy=true;m.exportError='';m.exportProgress='جارٍ جمع كل صفحات التقرير…';paint();
  try{
   const rows=[],issues=[],postings=[];let run=null;
   const packed=new Map();let compact=!!backend.custodyExportPage;
   for(let offset=0;;offset+=30){
    const args={p_report:id,p_search:search||null,p_state:state||null,p_offset:offset};
    const bundle=compact?await backend.custodyExportPage({...args,p_evidence:format==='excel'}):null;
    if(!current())return;
    if(!bundle)compact=false;
    const r=bundle??await backend.rpc('admin_custody_audit_report',args);if(!current())return;
    if(r?.run?.id!==id||r.run.status!=='completed'||!Array.isArray(r.rows)||(r.has_more&&r.rows.length!==30))throw Error('لم تكتمل بيانات التقرير.');
    run=r.run;
    for(const entry of r.rows){
     const {issues:details,...row}=entry;
     if(bundle){
      if(!Array.isArray(details)||details.length!==Number(row.issue_count))throw Error('لم تُجمع كل فروق الحساب.');
      packed.set(row,details);
     }
     rows.push(row);
    }
    if(!r.has_more){if(rows.length!==r.total)throw Error('تغير عدد الصفوف أثناء التصدير.');break;}
   }
   for(const c of rows){if(!c.issue_count)continue;
    if(packed.has(c)){
     for(const item of packed.get(c)){
      const {postings:evidence,...issue}=item;
      issues.push({...issue,name:c.name,currency:c.currency,captain_id:c.captain_id});
      if(format==='excel'&&issue.entry_count){
       if(!Array.isArray(evidence)||evidence.length!==Number(issue.entry_count))throw Error('لم تُجمع كل القيود الدليلية.');
       for(const entry of evidence)postings.push({...entry,name:c.name,reference:auditReference(issue)});
      }
     }
     continue;
    }
    m.exportProgress='جارٍ جمع فروق '+c.name+'…';paint();let collected=0;
    for(let offset=0;;offset+=30){const d=await backend.rpc('admin_custody_audit_issues',{p_report:id,p_captain:c.captain_id,p_currency:c.currency,p_offset:offset});if(!current())return;
     if(!Array.isArray(d?.rows)||d.person?.captain_id!==c.captain_id||d.person.currency!==c.currency)throw Error('تعذّر تأكيد صفحات الفروق.');
     for(const i of d.rows){issues.push({...i,name:c.name,currency:c.currency,captain_id:c.captain_id});collected++;
      if(format==='excel'&&i.entry_count){let count=0;for(let start=0;;start+=40){const e=await backend.rpc('admin_custody_audit_evidence',{p_report:id,p_captain:c.captain_id,p_currency:c.currency,p_key:i.key,p_offset:start});if(!current())return;
       if(e?.issue?.key!==i.key||!Array.isArray(e.postings))throw Error('تعذّر تأكيد أدلة القيود.');
       postings.push(...e.postings.map(p=>({...p,name:c.name,reference:auditReference(i)})));count+=e.postings.length;if(!e.has_more)break;}
       if(count!==i.entry_count)throw Error('لم تُجمع كل القيود الدليلية.');
      }
     }
     if(!d.has_more)break;
    }
    if(collected!==c.issue_count)throw Error('لم تُجمع كل فروق الحساب.');
   }
   const scope=(search?'اسم الكابتن: '+search:'كل الكباتن')+' · '+(AUDIT_STATES[state]||'كل الحالات');
   const data={run,rows,issues,postings,scope};if(!current())return;
   if(format==='excel'){m.exportProgress='جارٍ إنشاء ملف Excel…';paint();const blob=await downloadCustodyExcel(data);if(!current())return;
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=auditNumber(run.report_no)+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   }else{
    const frame=document.createElement('iframe');frame.className='ca-print-frame';frame.title='طباعة تقرير مطابقة العهدة';frame.setAttribute('aria-hidden','true');document.body.append(frame);frames.add(frame);
    frame.contentDocument.open();frame.contentDocument.write(custodyPrintHTML(data));frame.contentDocument.close();
    await Promise.race([frame.contentDocument.fonts?.ready||Promise.resolve(),new Promise(resolve=>setTimeout(resolve,1500))]);
    if(current()){frame.contentWindow.addEventListener('afterprint',()=>{frame.remove();frames.delete(frame);},{once:true});frame.contentWindow.print();}else{frame.remove();frames.delete(frame);}setTimeout(()=>{frame.remove();frames.delete(frame);},60000);
   }
  }catch(e){if(current())m.exportError=arabicError(e,'تعذّر تصدير التقرير. يمكن إعادة المحاولة.');}
  finally{if(current()){m.exportBusy=false;m.exportProgress='';paint();}}
 }
 // Other rows are asked for: a file of the earlier ones is no longer wanted.
 function filterReport(search,state){m.search=search;m.state=state;m.offset=0;++exportRead;m.exportBusy=false;m.exportProgress='';clearDetails();void loadReport();}
 function submit(event){const form=event.target.closest('[data-ca-form]');if(!form)return;event.preventDefault();const v=Object.fromEntries(new FormData(form));
  if(form.dataset.caForm==='archive'){if(v.from&&v.to&&v.from>v.to){m.archiveError='تاريخ النهاية يجب أن يلي البداية.';paint();return;}m.from=v.from;m.to=v.to;m.archiveOffset=0;void loadArchive();}
  else{const box=name=>host.querySelector(`[data-ca-form="accounts"] [name="${name}"]`)?.value;filterReport((box('search')||'').trim(),box('state')||'');}
 }
 function click(event){const c=event.target.closest('[data-action]');if(!c||!host?.contains(c)||c.disabled)return;const a=c.dataset.action;
  if(c.closest('.pl-menu'))c.closest('details').open=false;
  if(a==='ca-cases')followups.showList();else if(a==='ca-case'){const i=m.detail?.rows[Number(c.dataset.index)];if(i)followups.open({report:m.selected,captain:m.detail.person.captain_id,currency:m.detail.person.currency,key:i.key});}
  else if(a==='ca-view-case'&&m.detail)followups.open({report:m.selected,captain:m.detail.person.captain_id,currency:m.detail.person.currency,key:'@operational'});
  else if(a==='ca-new')void create();else if(a==='ca-refresh')void refresh();else if(a==='ca-report-retry')void loadReport();
  else if(a==='ca-run')select(c.dataset.value);else if(a==='ca-person'){const p=m.report?.rows[Number(c.dataset.index)];if(p)void details(p);}
  else if(a==='ca-detail-close'){clearDetails();paint();}
  else if(a==='ca-statement'&&canReadStatements()&&m.detail)openStatement(m.detail.person);
  else if(a==='ca-prev'||a==='ca-next'){m.offset+=a==='ca-prev'?-30:30;clearDetails();void loadReport();}
  else if(a==='ca-history-prev'||a==='ca-history-next'){m.archiveOffset+=a==='ca-history-prev'?-20:20;void loadArchive();}
  else if(a==='ca-issues-prev'||a==='ca-issues-next'){if(m.detail)void details(m.detail.person,m.issueOffset+(a==='ca-issues-prev'?-30:30));}
  else if(a==='ca-evidence'){const i=m.detail?.rows[Number(c.dataset.index)];if(i){m.evidence=null;void evidence(i);}}
  else if(a==='ca-evidence-prev'||a==='ca-evidence-next'){if(m.evidence)void evidence(m.evidence.issue,m.evidenceOffset+(a==='ca-evidence-prev'?-40:40));}
  else if(a==='ca-evidence-close'){++evidenceRead;m.evidence=null;m.evidenceBusy=false;m.evidenceError='';paint();}
  else if(a==='ca-excel'||a==='ca-print')void exportData(a==='ca-excel'?'excel':'print');
  else if(a==='ca-clear')filterReport('','');
  else if(a==='ca-export-cancel'){for(const f of frames)f.remove();frames.clear();++exportRead;m.exportBusy=false;m.exportProgress='';paint();}
  else if(a==='ca-history-focus'){host.querySelector('.ca-history')?.focus();host.querySelector('.ca-history')?.scrollIntoView({block:'nearest'});}
  else if(a==='ca-filter'||a==='ca-history-filter')c.closest('form')?.requestSubmit();
 }
 function detach(){if(host){host.removeEventListener('click',click);host.removeEventListener('submit',submit);}document.removeEventListener('visibilitychange',visibility);stop();}
 // The filters of its list, for the keeper of every list's filters (console-filters.js).
 const listFilters={name:()=>'accounts',get:()=>({search:m.search,state:m.state}),put:next=>Object.assign(m,next),show:()=>filterReport(m.search,m.state)};
 // Its page, for the update of the console (console-version.js).
 const spot={at:()=>m.offset?{offset:m.offset}:null,go({offset}){if(m.reportBusy||!m.report)return false;m.offset=offset;void loadReport();return true;}};
 return {listFilters,spot,mount(slot){if(host!==slot){detach();host=slot;host.addEventListener('click',click);host.addEventListener('submit',submit);document.addEventListener('visibilitychange',visibility);}paint();if(needsRefresh||!m.loaded)void refresh();else poll();},refresh,
  draft:followups.dirty,
  leave(){followups.leave();detach();for(const f of frames)f.remove();frames.clear();++epoch;++archiveRead;++reportRead;++detailRead;++evidenceRead;++exportRead;m.archiveBusy=false;m.reportBusy=false;m.detailBusy=false;m.evidenceBusy=false;m.exportBusy=false;m.requestBusy=false;needsRefresh=true;},
  reset(){followups.reset();detach();for(const f of frames)f.remove();frames.clear();++epoch;++archiveRead;++reportRead;++detailRead;++evidenceRead;++exportRead;m=fresh();host=null;needsRefresh=true;}
 };
}
