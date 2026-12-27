import {escapeHTML as E} from './console-model.js';
import {button,icon} from './console-views.js';
import {auditDate,auditNumber,auditMoney,auditReference,AUDIT_FAMILIES} from './console-custody-export.js';
import {arabicError,arabicFailure} from './console-errors.js';

const STATES={open:'مفتوح',in_progress:'قيد المتابعة',reviewed:'تمت المراجعة',needs_review:'دليل جديد يحتاج المراجعة'};
const ACTIONS={save:'حفظ التكليف',start:'بدء المتابعة',note:'إضافة ملاحظة',review:'إقرار بالمراجعة',reopen:'إعادة فتح المتابعة'};
const D=new Intl.DateTimeFormat('ar-SY-u-nu-latn',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'});
const day=v=>v?D.format(new Date(v+'T12:00Z')):'—';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Damascus',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const key=c=>[c.report,c.captain,c.currency,c.key].join('|');
const initial=()=>({mode:null,ctx:null,data:null,list:null,offset:0,historyOffset:0,filters:{search:'',status:'',mine:false,overdue:false},draft:null,dirty:false,
 loading:false,listLoading:false,peopleLoading:false,people:[],peopleSearch:'',peopleError:'',error:'',listError:'',busy:false,pending:null,message:''});
const badge=c=>`<span class="cf-state cf-state-${E(c.effective_status||c.status)}">${E(STATES[c.effective_status||c.status]||'غير متاح')}${c.overdue?' · متأخر':''}</span>`;
const option=(v,l,current)=>`<option value="${E(v)}"${v===current?' selected':''}>${l}</option>`;
const money=v=>`<bdi dir="ltr">${E(auditMoney(v))}</bdi>`;

export function custodyFollowupsController({backend,canWrite=()=>false,openReport=()=>{}}){
 let m=initial(),host=null,epoch=0,read=0,listRead=0,peopleRead=0,needsRefresh=false;const drafts=new Map();
 const active=()=>host?.isConnected;
 async function rpc(name,args){
  if(!backend.client)return backend.rpc(name,args);
  const r=await backend.client.rpc(name,args);if(r.error)throw arabicFailure(r.error,'تعذّر تنفيذ العملية. يمكن إعادة المحاولة.');return r.data;
 }
 const pending=()=>m.busy||!!m.pending;
 function listView(){
  return `<form class="cf-filters" data-cf-form="list"><label>اسم الكابتن<input type="search" name="search" maxlength="120" value="${E(m.filters.search)}"></label>
   <label>حالة المتابعة<select name="status">${option('','كل الحالات',m.filters.status)}${Object.entries(STATES).map(([v,l])=>option(v,l,m.filters.status)).join('')}</select></label>
   <label class="cf-check"><input type="checkbox" name="mine"${m.filters.mine?' checked':''}>المسندة إليّ</label><label class="cf-check"><input type="checkbox" name="overdue"${m.filters.overdue?' checked':''}>المتأخرة فقط</label>${button('تطبيق','cf-filter','','secondary')}</form>
   ${m.listError?`<p class="cf-error" role="alert">${E(m.listError)}</p>`:''}${m.listLoading?'<p role="status">جارٍ تحميل المتابعات…</p>':''}
   ${m.list?`<p class="cf-caption">${E(m.list.total)} متابعة ضمن الفلاتر · آخر قراءة ${E(auditDate(m.list.as_of))}</p>${m.list.rows.length?`<div class="table-scroll cf-table-scroll" tabindex="0" role="region" aria-label="جدول متابعة الفروق"><table><thead><tr>${['م','الكابتن / المرجع','الحالة','المسؤول','المهلة — دمشق','دليل المراجعة','الإجراء'].map(l=>`<th scope="col">${l}</th>`).join('')}</tr></thead><tbody>${m.list.rows.map((c,i)=>`<tr><td>${m.offset+i+1}</td><th scope="row">${E(c.captain_name)}<small>${E(c.currency)} · ${E(auditReference(c.issue||{ref:c.issue_key}))}</small></th><td>${badge(c)}${c.not_in_observation?'<small>لم يظهر الفرق في أحدث لقطة؛ لم تُغلق المتابعة تلقائيًا.</small>':''}</td><td>${E(c.assigned_name)}${!c.assignee_available?'<small>المسؤول لم يعد مخوّلًا</small>':''}</td><td>${E(day(c.due_date))}${c.overdue?'<small class="cf-overdue">تجاوز الموعد</small>':''}</td><td><bdi dir="ltr">${E(auditNumber(c.report_no))}</bdi><small>${E(auditDate(c.basis_at))}</small></td><td><button class="button secondary" data-action="cf-case" data-index="${i}" type="button">فتح المتابعة</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="cf-empty">لا متابعات ضمن هذه الفلاتر. افتح فرقًا من تفاصيل التقرير لتعيين المسؤول والموعد.</p>'}
    ${m.offset||m.list.has_more?`<nav class="cf-pager" aria-label="صفحات المتابعات">${button('السابق','cf-prev','','secondary')}${button('التالي','cf-next','','secondary')}</nav>`:''}`:''}`;
 }
 function editorView(){
  if(!m.data)return m.loading?'<p role="status">جارٍ تحميل المتابعة…</p>':'';
  const {observation:o,case:c,latest_observation:latest}=m.data,d=m.draft||{assignee:c?.assigned_to||null,assigneeName:c?.assigned_name||'',due:c?.due_date||'',note:''},locked=pending(),reviewed=c?.status==='reviewed',says=(label,action)=>m.busy&&m.acting===action?'جارٍ الحفظ…':label;
  const changed=c&&(!c.basis_matches||(latest&&latest.basis&&JSON.stringify(latest.basis)!==JSON.stringify(c.basis)));
  return `<div class="cf-case"><div class="cf-case-heading"><div><h3>${E(o.name)} · ${E(auditReference(o.issue))}</h3><p>${E(o.currency)} · ${E(AUDIT_FAMILIES[o.issue.family]||'مقارنة الرصيد المعروض')} · <bdi dir="ltr">${E(auditNumber(o.report_no))}</bdi></p></div>${c?badge(changed?{...c,effective_status:'needs_review'}:c):'<span class="cf-state">لم يُعيّن مسؤول بعد</span>'}</div>
   <dl class="cf-values"><div><dt>${o.issue.family==='operational'?'دفتر العهدة':'المستحق'}</dt><dd>${money(o.issue.expected)}</dd></div><div><dt>${o.issue.family==='operational'?'الرصيد المعروض':'المثبت'}</dt><dd>${money(o.issue.actual)}</dd></div><div><dt>الفرق في اللقطة</dt><dd>${money(o.issue.gap)}</dd></div></dl>
   ${changed?'<p class="cf-warning" role="status">تغيّر الدليل المالي. الإقرار السابق يخص لقطته فقط؛ أعد الفتح من الدليل الأحدث قبل مراجعته.</p>':''}
   ${latest&&latest.report_id!==o.report_id?`<p class="cf-caption">ظهر المرجع في تقرير أحدث: <bdi dir="ltr">${E(auditNumber(latest.report_no))}</bdi> <button class="button text" type="button" data-action="cf-latest">فتح الدليل الأحدث</button></p>`:!latest?'<p class="cf-caption">الفرق غير ظاهر في أحدث لقطة محفوظة. لا يُعدّ ذلك إغلاقًا تلقائيًا لسجل المتابعة.</p>':''}
   ${c?`<dl class="cf-meta"><div><dt>المسؤول المسجل</dt><dd>${E(c.assigned_name)}${!c.assignee_available?' · لم يعد مخوّلًا':''}</dd></div><div><dt>آخر موعد للمعالجة</dt><dd>${E(day(c.due_date))} · نهاية اليوم بتوقيت دمشق</dd></div><div><dt>آخر تحديث</dt><dd>${E(auditDate(c.updated_at))} · النسخة ${E(c.revision)}</dd></div>${reviewed?`<div><dt>إقرار المراجعة</dt><dd>${E(c.reviewed_name)} · ${E(auditDate(c.reviewed_at))} · للّقطة <bdi dir="ltr">${E(auditNumber(c.report_no))}</bdi></dd></div>`:''}</dl>`:''}
   ${canWrite()?`<form class="cf-editor" data-cf-form="editor"><fieldset${locked||reviewed?' disabled':''}><legend>التكليف والمهلة</legend><div class="cf-editor-grid"><div><label>ابحث عن مسؤول مخوّل<input type="search" name="people" value="${E(m.peopleSearch)}" maxlength="120" autocomplete="off"></label>${button('بحث عن مسؤول','cf-people','','secondary')}
    ${m.peopleLoading?'<p role="status">جارٍ البحث…</p>':''}${m.peopleError?`<p role="alert">${E(m.peopleError)}</p>`:''}<div class="cf-people">${m.people.map((p,i)=>`<button class="button secondary" type="button" data-action="cf-person" data-index="${i}" aria-pressed="${p.id===d.assignee}">${E(p.name)}</button>`).join('')}</div><p class="cf-caption">المختار: <strong>${E(d.assigneeName||'لم يُختر مسؤول')}</strong></p></div>
    <label>آخر يوم للمعالجة<input type="date" name="due" value="${E(d.due)}"${!c?` min="${today()}"`:''} required><small>ينتهي الموعد بنهاية اليوم بتوقيت دمشق.</small></label></div>${button(says(c?'حفظ التكليف والموعد':'تعيين المسؤول والموعد','save'),'cf-save','','primary')}</fieldset>
    <label>ملاحظة أو سبب المراجعة<textarea name="note" maxlength="2000" rows="3"${locked?' disabled':''}>${E(d.note)}</textarea><small>الملاحظة إلزامية للإقرار وإعادة الفتح، وتُحفظ في السجل.</small></label>
    ${c?`<div class="cf-actions">${!reviewed?button(says('بدء المتابعة','start'),'cf-start','','secondary')+button(says('تسجيل إقرار بالمراجعة','review'),'cf-review','','primary'):''}${button(says('حفظ ملاحظة','note'),'cf-note','','secondary')}${button(says('إعادة فتح مع السبب','reopen'),'cf-reopen','','secondary')}</div>`:''}
   </form>`:'<p class="cf-caption">قراءة فقط. تعيين المسؤول وتحديث المتابعة يحتاجان صلاحية التعديل.</p>'}
   ${m.pending&&!m.busy?`<div class="cf-warning" role="status">لم نتأكد من نتيجة الإرسال. إعادة المحاولة تستخدم الطلب نفسه لمنع تكرار الملاحظة. ${button('إعادة محاولة العملية نفسها','cf-retry','','secondary')}</div>`:''}
   ${m.busy?'<p role="status">جارٍ حفظ العملية…</p>':''}
   <div class="cf-history"><h3>سجل الإجراءات · ${E(m.data.events.length)} في الصفحة</h3>${m.data.events.length?`<ol start="${m.historyOffset+1}">${m.data.events.map(e=>`<li><div><strong>${E(ACTIONS[e.action])}</strong><span>${E(e.actor_name)} · ${E(auditDate(e.at))}</span></div>${e.note?`<p>${E(e.note)}</p>`:''}${changes(e)}<small>العملية <bdi dir="ltr">#${E(e.seq)}</bdi></small></li>`).join('')}</ol>`:'<p>لا إجراءات محفوظة بعد.</p>'}
   ${m.historyOffset||m.data.has_more?`<nav class="cf-pager" aria-label="صفحات سجل المتابعة">${button('الأحدث','cf-history-prev','','secondary')}${button('الأقدم','cf-history-next','','secondary')}</nav>`:''}</div></div>`;
 }
 function changes(e){const a=e.after_state,b=e.before_state;return ['assigned_name','due_date','status'].flatMap(k=>!b||a[k]!==b[k]?[`<p class="cf-change">${({assigned_name:'المسؤول',due_date:'الموعد',status:'الحالة'})[k]}: ${b?E(k==='status'?STATES[b[k]]:k==='due_date'?day(b[k]):b[k])+' ← ':''}${E(k==='status'?STATES[a[k]]:k==='due_date'?day(a[k]):a[k])}</p>`]:[]).join('');}
 function paint(){if(!active())return;const focused=host.contains(document.activeElement)?document.activeElement:null;
  const focus=focused?.name?{name:focused.name,start:focused.selectionStart,end:focused.selectionEnd}:null;
  host.innerHTML=m.mode?`<section class="panel cf-panel" tabindex="-1"><div class="panel-head"><div><h2>متابعة الفروق</h2><p>سجل تشغيلي حالي مستقل عن لقطة التقرير. إقرار المراجعة لا يسوّي العهدة ولا يغيّر المطابقة.</p></div><div class="cf-actions">${m.mode==='case'?button('قائمة المتابعات','cf-list','','text'):''}${button('تحديث المتابعة','cf-refresh','','secondary')}${button('إغلاق المتابعة','cf-close','','text','x')}</div></div>
   <div class="cf-body">${m.error?`<p class="cf-error" role="alert">${E(m.error)}</p>`:''}${m.message?`<p class="cf-success" role="status">${E(m.message)}</p>`:''}${m.loading&&m.data?'<p role="status">جارٍ تحديث السجل…</p>':''}${m.mode==='list'?listView():editorView()}</div></section>`:'';
  const disable=(a,test)=>{const b=host.querySelector(`[data-action="${a}"]`);if(b)b.disabled=!!test;};
  for(const a of['cf-start','cf-note','cf-review','cf-reopen'])disable(a,pending()||m.loading||!canWrite()||(a==='cf-review'&&m.data?.case&&(!m.data.case.basis_matches||(m.data.latest_observation&&JSON.stringify(m.data.latest_observation.basis)!==JSON.stringify(m.data.case.basis)))));
  disable('cf-prev',m.offset===0);disable('cf-next',!m.list?.has_more);disable('cf-history-prev',m.historyOffset===0);disable('cf-history-next',!m.data?.has_more);disable('cf-save',pending()||m.loading||!canWrite());
  if(focus){const el=host.querySelector(`[name="${focus.name}"]`);if(el){el.focus({preventScroll:true});if(['search','textarea'].includes(el.type)&&focus.start!=null)el.setSelectionRange(focus.start,focus.end);}}
 }
 function keepDraft(){if(m.ctx&&m.draft)drafts.set(key(m.ctx),{...m.draft,dirty:m.dirty});}
 async function loadCase({preserve=true}={}){if(!m.ctx)return;const ctx={...m.ctx},session=epoch,token=++read;m.loading=true;m.error='';paint();
  try{const data=await rpc('admin_custody_followup',{p_report:ctx.report,p_captain:ctx.captain,p_currency:ctx.currency,p_key:ctx.key,p_offset:m.historyOffset});
   if(session!==epoch||token!==read||key(ctx)!==key(m.ctx))return;
   if(data?.observation?.report_id!==ctx.report||data.observation.captain_id!==ctx.captain||data.observation.currency!==ctx.currency||data.observation.issue.key!==ctx.key||!Array.isArray(data.events))throw Error('تعذر تأكيد هوية سجل المتابعة.');
   m.data=data;
   if(m.pending&&data.events.some(e=>e.request_id===m.pending.id)){m.pending=null;m.message='تأكد حفظ العملية السابقة دون تكرارها.';m.dirty=false;m.draft=null;preserve=false;}
   if(!preserve||!m.draft){const stored=preserve&&drafts.get(key(ctx));m.draft=stored?{...stored}:{assignee:data.case?.assigned_to||null,assigneeName:data.case?.assigned_name||'',due:data.case?.due_date||'',note:''};m.dirty=!!stored?.dirty;}
  }catch(e){if(session===epoch&&token===read)m.error=arabicError(e,'تعذر تحميل المتابعة.');}
  finally{if(session===epoch&&token===read){m.loading=false;paint();}}
 }
 async function loadList(){const session=epoch,token=++listRead;m.listLoading=true;m.listError='';paint();
  try{const data=await rpc('admin_custody_followup_list',{p_search:m.filters.search||null,p_status:m.filters.status||null,p_mine:m.filters.mine,p_overdue:m.filters.overdue,p_offset:m.offset});if(session!==epoch||token!==listRead)return;if(!Array.isArray(data?.rows))throw Error('تعذر قراءة المتابعات.');m.list=data;}
  catch(e){if(session===epoch&&token===listRead)m.listError=arabicError(e,'تعذر تحميل القائمة.');}finally{if(session===epoch&&token===listRead){m.listLoading=false;paint();}}
 }
 function showList(){if(m.pending||m.busy){m.error='تحقق من العملية الحالية قبل الانتقال إلى متابعة أخرى.';paint();return;}keepDraft();m.mode='list';m.error='';m.message='';paint();void loadList();focusPanel();}
 function open(ctx){if(m.pending||m.busy){m.error='تحقق من العملية الحالية قبل الانتقال إلى متابعة أخرى.';paint();return;}keepDraft();++read;++peopleRead;m.ctx=ctx;m.mode='case';m.data=null;m.draft=null;m.dirty=false;m.historyOffset=0;m.error='';m.message='';m.people=[];m.peopleSearch='';paint();void loadCase();focusPanel();}
 function focusPanel(){host?.querySelector('.cf-panel')?.scrollIntoView({block:'start'});host?.querySelector('.cf-panel')?.focus({preventScroll:true});}
 async function searchPeople(){if(!canWrite()||pending())return;const session=epoch,token=++peopleRead,search=m.peopleSearch.trim();m.people=[];m.peopleError='';if(!search){paint();return;}m.peopleLoading=true;paint();
  try{const data=await rpc('admin_custody_followup_assignees',{p_search:search});if(session!==epoch||token!==peopleRead||search!==m.peopleSearch.trim())return;if(!Array.isArray(data?.rows))throw Error('تعذر البحث عن المسؤولين.');m.people=data.rows;if(!data.rows.length)m.peopleError='لا مسؤول مخوّل يطابق البحث.';}
  catch(e){if(session===epoch&&token===peopleRead)m.peopleError=arabicError(e);}finally{if(session===epoch&&token===peopleRead){m.peopleLoading=false;paint();}}
 }
 async function mutate(action,retry=false){if(!canWrite()||m.busy||!m.data||(!retry&&m.pending))return;const session=epoch,ctx={...m.ctx};m.acting=retry?'retry':action;
  if(!retry){const d=m.draft;if(action==='save'&&(!d.assignee||!d.due)){m.error='اختر المسؤول وموعد المعالجة.';paint();return;}if(['note','review','reopen'].includes(action)&&d.note.trim().length<3){m.error='اكتب ملاحظة أو سببًا واضحًا من ثلاثة أحرف على الأقل.';paint();return;}
   const id=crypto.randomUUID();m.pending={id,args:{p_request:id,p_report:ctx.report,p_captain:ctx.captain,p_currency:ctx.currency,p_key:ctx.key,p_action:action,p_revision:m.data.case?.revision||0,p_assignee:action==='save'?d.assignee:null,p_due:action==='save'?d.due:null,p_note:d.note.trim()}};
  }
  m.busy=true;m.error='';m.message='';paint();const request=m.pending;
  try{const result=await rpc('admin_custody_followup_save',request.args);if(session!==epoch||key(ctx)!==key(m.ctx))return;
   if(result?.request_id!==request.id||!result.case?.id)throw Error('تعذر تأكيد نتيجة الحفظ. أعد العملية بالمعرّف نفسه.');m.pending=null;m.dirty=false;drafts.delete(key(ctx));m.draft=null;m.message='حُفظ الإجراء في سجل المتابعة.';m.historyOffset=0;await loadCase({preserve:false});
  }catch(e){if(session===epoch){m.error=arabicError(e,'تعذر تأكيد الحفظ.');if(e.code&&/^(PT\d{3}|[0-9A-Z]{5})$/.test(e.code)){m.pending=null;if(e.code==='PT409')m.error+=' ستبقى المسودة؛ حدّث السجل وراجع النسخة الأحدث قبل إرسالها.';}}}
  finally{if(session===epoch){m.busy=false;paint();}}
 }
 function input(event){const el=event.target;if(m.mode==='case'&&m.draft){if(el.name==='people'){m.peopleSearch=el.value;++peopleRead;m.people=[];m.peopleLoading=false;paint();}else if(['due','note'].includes(el.name)){m.draft[el.name]=el.value;m.dirty=true;keepDraft();}}}
 function submit(event){if(!event.target.matches('[data-cf-form]'))return;event.preventDefault();event.stopPropagation();if(event.target.dataset.cfForm==='list'){const v=Object.fromEntries(new FormData(event.target));m.filters={search:v.search.trim(),status:v.status,mine:!!v.mine,overdue:!!v.overdue};m.offset=0;void loadList();}else if(document.activeElement?.name==='people')void searchPeople();else void mutate('save');}
 function click(event){const b=event.target.closest('[data-action^="cf-"]');if(!b||b.disabled)return;event.stopPropagation();const a=b.dataset.action;
  if(a==='cf-close'){if(pending()){m.error='تحقق من نتيجة الإرسال قبل إغلاق المتابعة.';paint();return;}keepDraft();m.mode=null;paint();}else if(a==='cf-list')showList();else if(a==='cf-refresh'){if(m.mode==='list')void loadList();else void loadCase();}
  else if(a==='cf-filter')b.closest('form').requestSubmit();else if(a==='cf-prev'||a==='cf-next'){m.offset+=a==='cf-prev'?-20:20;void loadList();}
  else if(a==='cf-case'){const c=m.list?.rows[Number(b.dataset.index)];if(c)open({report:c.evidence_changed?m.list.latest_report_id:c.basis_report_id,captain:c.captain_id,currency:c.currency,key:c.issue_key});}
  else if(a==='cf-latest'){const o=m.data?.latest_observation;if(o)open({report:o.report_id,captain:o.captain_id,currency:o.currency,key:o.issue.key});}
  else if(a==='cf-people')void searchPeople();else if(a==='cf-person'){const p=m.people[Number(b.dataset.index)];if(p&&m.draft){m.draft.assignee=p.id;m.draft.assigneeName=p.name;m.dirty=true;keepDraft();paint();}}
  else if(a==='cf-history-prev'||a==='cf-history-next'){m.historyOffset+=a==='cf-history-prev'?-20:20;void loadCase();}
  else if(a==='cf-retry')void mutate(m.pending?.args.p_action,true);else if(['cf-save','cf-start','cf-note','cf-review','cf-reopen'].includes(a))void mutate(a.slice(3));
 }
 function detach(){if(host){host.removeEventListener('click',click);host.removeEventListener('submit',submit);host.removeEventListener('input',input);}}
 return{mount(slot){if(host!==slot){detach();host=slot;host.addEventListener('click',click);host.addEventListener('submit',submit);host.addEventListener('input',input);}paint();if(needsRefresh&&m.mode){needsRefresh=false;if(m.mode==='list')void loadList();else void loadCase();}},open,showList,
  // Notes that were typed and not sent, of every case opened in this visit.
  dirty:()=>m.dirty||[...drafts.values()].some(d=>d.dirty),
  isEditing:()=>m.dirty||pending()||!!(host&&host.contains(document.activeElement)),
  leave(){keepDraft();detach();++epoch;++read;++listRead;++peopleRead;m.loading=false;m.listLoading=false;m.peopleLoading=false;m.busy=false;needsRefresh=true;},
  reset(){detach();++epoch;++read;++listRead;++peopleRead;m=initial();drafts.clear();host=null;needsRefresh=false;}
 };
}
