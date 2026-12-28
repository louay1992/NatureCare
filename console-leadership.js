// «طلبات المشرفات والتعيينات» (supabase/migrations/20261214022000_console_leadership.sql on top of 20261214020100): the
// administration's side of the supervisor app (owner's brief section 4; docs/supervisor-app-plan.ar.md 4.1, 4.2, 4.4).
//  - «طلبات المشرفات»: who registered with a leadership code, the leadership pinned at registration against the current
//    one, and the decision. A changed leadership is never approved silently: reject with a reason, or relink explicitly
//    to an active assignment with a confirmation the server records in the application's history.
//  - «تصعيدات المشرفات» (decision 25): a supervisor's note on an item that is not her decision; the reply reaches her on
//    the same item. Nobody's decision changes.
//  - «التعيينات والأكواد»: each leadership line with its eight-character code, created, edited and stopped here.
// The server decides everything; this page offers only what the server accepts and shows its messages as they are.
// «فرق قيد المراجعة» (additional teams) lives on the teams page: teamRequestsController below.
// Phone: a list, details full screen with a short slide, the primary action at the bottom within thumb reach, and back
// returns to the same item. Desktop: list and details side by side, arrow keys move between items.
import {arabicError} from './console-errors.js';
import {createLeaveGuard} from './console-feedback.js';
import {escapeHTML as E,number as N,date,ago,counted} from './console-model.js';
import {icon,badge,empty} from './console-views.js';
import {phoneCard} from './console-phone-lists.js';
import {contactLine} from './console-contact.js';

export const LEADERSHIP_ROUTE='leadership';
export const LEADERSHIP_TABS=[['applications','طلبات المشرفات'],['escalations','تصعيدات المشرفات'],['assignments','التعيينات والأكواد']];
const APP_STATES={pending:['بانتظار القرار','amber'],approved:['مقبول','green'],rejected:['مرفوض','red']};
const APP_FILTERS=[['pending','بانتظار القرار'],['approved','المقبولة'],['rejected','المرفوضة'],['all','الكل']];
const ESC_FILTERS=[['open','بانتظار الرد'],['closed','تم الرد'],['all','الكل']];
export const ESCALATION_KINDS={pricing:'تعديل سعر معلّق',late_order:'طلب متأخر'};
const ESCALATION_OWNERS={pricing:'صاحبة القرار: المسوّقة (أو الإدارة نيابة عنها)',late_order:'صاحبة القرار: الكابتن والإدارة'};
const HISTORY={submitted:'سُجّل الطلب',relinked:'رُبط صراحة بتعيين آخر',approved:'وافقت الإدارة',rejected:'رفضت الإدارة'};
const list=v=>Array.isArray(v)?v:[];
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.motion==='reduced';
const phone=()=>matchMedia('(max-width: 760px)').matches;
const hoursSince=v=>v?(Date.now()-Date.parse(v))/36e5:0;
const field=(label,value)=>`<div class="ld-fact"><dt>${E(label)}</dt><dd>${value||'<span class="muted">—</span>'}</dd></div>`;
const code=v=>`<bdi class="ld-code" dir="ltr">${E(v)}</bdi>`;
// A line's parties as the server compares them: manager, deputy and the code holder (the code alone is not a change).
export const partiesOf=x=>x?{manager_auth_id:x.manager_auth_id||null,deputy_auth_id:x.deputy_auth_id||null,holder:x.holder||'manager'}:null;
export const sameParties=(p,q)=>Boolean(p&&q)&&['manager_auth_id','deputy_auth_id','holder'].every(k=>(p[k]||null)===(q[k]||null));
// The dual role follows the line the application would be created on: the replacement when one is chosen.
// What the console says once a decision is answered (review NC355-80): the decision the server saved, which a retry
// after a lost reply returns whatever the draft holds now. When it differs from the draft sent, it says the edit was not
// saved.
const fold=t=>String(t??'').replace(/\s+/g,' ').trim();
export function decisionOutcome(name,approve,data,saved){
 const sent=data||{},r=saved||{};
 if(r.status==='approved'){
  const line=r.line?` على خط ${r.line.manager_name||''}${r.line.deputy_name?' ونائبتها '+r.line.deputy_name:''} · ${r.line.code||''}`:'';
  const same=approve&&fold(r.team_name)===fold(sent.team_name)&&fold(r.team_code)===fold(sent.team_code)
   &&(!sent.relink_assignment_id||r.assignment_id===sent.relink_assignment_id)&&(sent.margin==null||Number(r.margin)===Number(sent.margin));
  return same?{tone:'success',message:`قُبلت ${name} وأُنشئ فريق «${r.team_name}».`}
   :{tone:'info',message:`سبق حفظ قرار هذا الطلب قبل تعديلك، ولم يُحفظ التعديل: قُبلت ${name} وأُنشئ فريق «${r.team_name}» بكود ${r.team_code}${line}.`};
 }
 if(r.status==='rejected'){
  return !approve&&fold(r.reason)===fold(sent.reason)?{tone:'success',message:`رُفض طلب ${name}، ووصلها السبب.`}
   :{tone:'info',message:`سبق حفظ قرار هذا الطلب قبل تعديلك، ولم يُحفظ التعديل: رُفض طلب ${name} بسبب «${r.reason||''}».`};
 }
 return {tone:'success',message:approve?`قُبلت ${name} وأُنشئ فريق «${fold(sent.team_name)}».`:`رُفض طلب ${name}، ووصلها السبب.`};
}
export const dualFor=(a,line)=>line?Boolean(a?.user_id)&&[line.manager_auth_id,line.deputy_auth_id].includes(a.user_id):Boolean(a?.dual_role);

// Every server call of the page, in one place.
export function leadershipApi(backend){
 const rpc=(name,args)=>backend.rpc(name,args);
 return {
  summary:()=>rpc('admin_leadership_summary'),
  applications:status=>rpc('admin_supervisor_applications',{p_status:status==='all'?null:status}),
  decide:(id,key,approve,data)=>rpc('admin_supervisor_application_decide',{p_id:id,p_key:key,p_approve:approve,p_data:data}),
  escalations:status=>rpc('admin_supervisor_escalations',{p_status:status}),
  reply:(id,note)=>rpc('admin_supervisor_escalation_close',{p_id:id,p_note:note}),
  assignments:()=>rpc('admin_leader_assignments'),
  saveAssignment:(id,data)=>rpc('admin_leader_assignment_save',{p_id:id,p_data:data}),
  stopAssignment:id=>rpc('admin_leader_assignment_stop',{p_id:id}),
  checkCode:(kind,value,ref)=>rpc('admin_leadership_code_check',{p_kind:kind,p_code:value,p_ref:ref||null}),
  teamRequests:status=>rpc('admin_team_requests',{p_status:status==='all'?null:status}),
  decideTeam:(id,key,approve,note)=>rpc('admin_team_request_decide',{p_id:id,p_key:key,p_approve:approve,p_note:note||null}),
 };
}

// The leadership as pinned at registration against the current assignment: the rows that differ are marked.
export function compareParties(pinned,current){
 const p=pinned||{},c=current||{};
 const rows=[
  ['مديرة المبيعات',p.manager_name,c.manager_name,p.manager_auth_id!==c.manager_auth_id],
  ['نائبة مديرة المبيعات',p.deputy_name,c.deputy_name,(p.deputy_auth_id||null)!==(c.deputy_auth_id||null)],
  ['صاحبة الكود',p.holder_name&&`${p.holder_name} · ${p.holder_label||''}`,c.holder_name&&`${c.holder_name} · ${c.holder_label||''}`,p.holder!==c.holder||p.holder_auth_id!==c.holder_auth_id],
  ['كود التعيين',p.code,c.code,false],
  ['حالة التعيين',p.active===false?'موقوف':'فعّال',c.active===false?'موقوف':'فعّال',c.active===false],
 ];
 return rows.map(([label,before,now,changed])=>({label,before:before||'',now:now||'',changed:Boolean(changed)}));
}

function tabsView(st,summary){
 const counts={applications:summary?.applications,escalations:summary?.escalations,assignments:summary?.assignments};
 return `<div class="ld-tabs" role="tablist" aria-label="أقسام طلبات المشرفات والتعيينات">${LEADERSHIP_TABS.map(([id,label])=>{
  const n=Number(counts[id])||0,alert=(id==='applications'&&Number(summary?.applications_changed))||(id==='escalations'&&n);
  return `<button type="button" role="tab" id="ld-tab-${id}" aria-controls="ld-panel" aria-selected="${st.tab===id}" tabindex="${st.tab===id?0:-1}" data-ld="tab" data-id="${id}">
   <span>${E(label)}</span>${n?`<span class="ld-count${alert?' is-alert':''}">${N(n)}</span>`:''}</button>`;}).join('')}</div>`;
}
function chips(name,options,value){
 return `<div class="ld-chips" role="group" aria-label="فلاتر">${options.map(([v,l])=>`<button type="button" class="ld-chip" data-ld="${name}" data-id="${v}" aria-pressed="${v===value}">${E(l)}</button>`).join('')}</div>`;
}
function state(view,emptyTitle,emptyText,emptyIcon){
 if(view.error&&!view.rows)return `<div class="ld-state" role="alert">${icon('warning-circle')}<p>${E(view.error)}</p><button type="button" class="button secondary" data-ld="reload">${icon('arrows-clockwise')}<span>إعادة المحاولة</span></button></div>`;
 if(!view.rows)return `<ol class="ld-list ld-skeleton" aria-busy="true" aria-label="جارٍ التحميل">${'<li><span></span><span></span></li>'.repeat(4)}</ol>`;
 if(!view.rows.length)return empty(emptyTitle,emptyText,'','',emptyIcon);
 return '';
}

// On a phone an item is the compact card of every list; its details open full screen from the whole of it.
const itemCard=(id,open,card)=>`<li>${phoneCard({cls:'ld-item ld-card'+(open?' is-open':''),open:`data-ld="open" data-id="${E(id)}" aria-current="${open?'true':'false'}"`,...card})}</li>`;

// ---------- Applications ----------
function applicationItem(a,open){
 const [label,tone]=APP_STATES[a.status]||[a.status,'gray'];
 const flags=[a.status==='pending'&&a.assignment_changed?badge('تغيّر التعيين','red'):'',a.status==='pending'&&a.dual_role?badge('دور مزدوج','amber'):''].join('');
 if(phone())return itemCard(a.id,open,{title:a.name,tag:flags||badge(label,tone),
  lines:[{html:`<bdi dir="ltr">${E(a.phone||'')}</bdi> · ${E(a.status==='pending'?(flags?'بانتظار القرار ':'')+ago(a.created_at):date(a.decided_at||a.created_at))}`},{html:`${code(a.team_code)} · فريق «${E(a.team_name)}»`,short:true},
   {short:[a.pinned?.holder_label,a.pinned?.holder_name].filter(Boolean).join(' ')+(a.pinned?.holder_name===a.pinned?.manager_name?'':' · خط '+(a.pinned?.manager_name||''))}]});
 return `<li><button type="button" class="ld-item${open?' is-open':''}" data-ld="open" data-id="${E(a.id)}" aria-current="${open?'true':'false'}">
  <span class="ld-item-main"><b>${E(a.name)}</b><small dir="ltr">${E(a.phone||'')}</small></span>
  <span class="ld-item-col"><span>فريق «${E(a.team_name)}»</span><small>${code(a.team_code)}</small></span>
  <span class="ld-item-col"><span>${E(a.pinned?.holder_label||'')} ${E(a.pinned?.holder_name||'')}</span><small>خط ${E(a.pinned?.manager_name||'')}</small></span>
  <span class="ld-item-col"><span>${E(date(a.created_at))}</span><small>${a.status==='pending'?E(ago(a.created_at)):a.decided_at?'القرار '+E(date(a.decided_at)):''}</small></span>
  <span class="ld-item-end">${badge(label,tone)}${flags}</span></button></li>`;
}
function compareView(a){
 const rows=compareParties(a.pinned,a.current);
 return `<section class="ld-compare" aria-labelledby="ld-compare-title"><h3 id="ld-compare-title">قيادة الخط</h3>
  ${a.assignment_changed&&a.status==='pending'?`<p class="ld-alert tone-red" role="note">${icon('warning-circle')}<span>تغيّر تعيين القيادة منذ التسجيل. لا تُقبل الموافقة الصامتة: يلزم رفض الطلب بسبب، أو ربطه صراحة بتعيين فعّال.</span></p>`:''}
  <table class="ld-compare-table"><thead><tr><th scope="col"><span class="sr-only">البند</span></th><th scope="col">ما ثُبّت عند التسجيل</th><th scope="col">الحالي</th></tr></thead>
  <tbody>${rows.map(r=>`<tr class="${r.changed?'is-changed':''}"><th scope="row">${E(r.label)}</th><td>${r.label==='كود التعيين'?code(r.before):E(r.before||'—')}</td><td>${r.changed?`<span class="ld-diff">${icon('warning-circle')}<span class="sr-only">تغيّر: </span>`:''}${r.label==='كود التعيين'?code(r.now):E(r.now||'—')}${r.changed?'</span>':''}</td></tr>`).join('')}</tbody></table>
  <p class="ld-hint">تغيير الكود وحده لا يمس الطلب. ما يُقارن: المديرة والنائبة وصاحبة الكود وفعالية التعيين.</p></section>`;
}
function historyView(a){
 const h=list(a.history);if(!h.length)return '';
 return `<section class="ld-history" aria-label="سجل الطلب"><h3>سجل الطلب</h3><ol>${h.map(x=>`<li><span class="ld-dot" aria-hidden="true"></span><div><b>${E(HISTORY[x.event]||x.event)}</b><small>${E(date(x.at))}${x.reason?' · السبب: '+E(x.reason):''}${x.event==='relinked'&&x.to?' · إلى خط '+E(x.to.manager_name||'')+' ('+E(x.to.code||'')+')':''}</small></div></li>`).join('')}</ol></section>`;
}
function decisionForm(a,st,canWrite){
 if(a.status!=='pending')return a.status==='rejected'?`<p class="ld-alert tone-red">${icon('x')}<span>رُفض الطلب. السبب: ${E(a.reason||'')}</span></p>`
  :`<p class="ld-alert tone-green">${icon('check-circle')}<span>قُبل الطلب وأُنشئ فريق «${E(a.team_name)}» بكود ${code(a.team_code)}.</span></p>`;
 if(!canWrite)return `<p class="ld-alert tone-blue">${icon('info')}<span>القرار لحساب يملك صلاحية تعديل هذا القسم.</span></p>`;
 const f=st.draft,approve=f.decision!=='reject',assignments=list(st.asg.data?.assignments).filter(x=>x.active&&x.assignment_id!==a.current?.assignment_id);
 const target=f.relink?list(st.asg.data?.assignments).find(x=>x.assignment_id===f.relink):null,dual=dualFor(a,a.assignment_changed?target:null);
 // The replacement's parties fade in once when it is chosen; a repaint for another field never replays it.
 const reveal=Boolean(target)&&st.relinkShown!==target.assignment_id;st.relinkShown=target?.assignment_id||null;
 const busy=st.saving?' disabled aria-busy="true"':'';
 return `<form class="ld-form" data-ld-form="decide" novalidate>
  <fieldset class="ld-segment"><legend>القرار</legend>
   <label><input type="radio" name="decision" value="approve" ${approve?'checked':''}><span>${icon('check')}قبول وإنشاء الفريق</span></label>
   <label><input type="radio" name="decision" value="reject" ${approve?'':'checked'}><span>${icon('x')}رفض بسبب</span></label></fieldset>
  <div class="ld-fields" ${approve?'':'hidden'} data-ld-part="approve">
   <label class="ld-field"><span>اسم الفريق</span><input name="team_name" maxlength="120" autocomplete="off" value="${E(f.team_name)}"></label>
   <label class="ld-field"><span>كود الانضمام (6 أرقام)</span><input name="team_code" inputmode="numeric" maxlength="6" dir="ltr" autocomplete="off" value="${E(f.team_code)}" aria-describedby="ld-team-code-msg"><small id="ld-team-code-msg" class="ld-code-msg" data-ld-code-msg="team_code" aria-live="polite"></small></label>
   <label class="ld-field"><span>هامش المشرفة الافتراضي %</span><input name="margin" type="number" inputmode="decimal" step="0.5" ${st.summary?.margin_min!=null?`min="${E(st.summary.margin_min)}" max="${E(st.summary.margin_max)}" placeholder="${E(st.summary.margin_min)}–${E(st.summary.margin_max)}"`:''} dir="ltr" value="${E(f.margin)}"><small>فارغ = الحد الأدنى المعتمد.</small></label>
   ${a.assignment_changed?`<div class="ld-relink"><label class="ld-field"><span>ربط صريح بتعيين فعّال</span><select name="relink">${[['','اختيار التعيين'],...assignments.map(x=>[x.assignment_id,`${x.holder_label} ${x.holder_name} · خط ${x.manager_name} · ${x.code}`])].map(([v,l])=>`<option value="${E(v)}" ${v===f.relink?'selected':''}>${E(l)}</option>`).join('')}</select></label>
    ${st.relinkChanged?`<p class="ld-alert tone-amber" role="note">${icon('warning-circle')}<span>${st.relinkChanged==='stopped'?'أُوقف التعيين المختار منذ اختيارك. يلزم اختيار تعيين فعّال ثم تأكيد الربط.':'تغيّرت أطراف هذا التعيين منذ تأكيدك. يلزم مراجعتها أدناه ثم تأكيد الربط من جديد.'}</span></p>`:''}
    ${target?`<dl class="ld-facts ld-relink-parties${reveal?' is-new':''}" aria-label="أطراف التعيين المختار">${field('مديرة المبيعات',E(target.manager_name))}${field('النائبة',E(target.deputy_name||''))}${field('صاحبة الكود',`${E(target.holder_name)} · ${E(target.holder_label)}`)}${field('كود التعيين',code(target.code))}</dl>`:''}
    <label class="ld-check"><input type="checkbox" name="confirm_relink" ${f.confirm_relink?'checked':''} ${target?'':'disabled'}><span>أؤكد ربط الطلب بهذا التعيين بأطرافه المعروضة. يُسجَّل الربط في سجل الطلب، وتُنشأ قيادة الفريق منه.</span></label></div>`:''}
   ${dual?`<label class="ld-check"><input type="checkbox" name="allow_dual_role" ${f.allow_dual_role?'checked':''}><span>صاحبة الطلب نفسها في قيادة ${a.assignment_changed?'التعيين المختار':'هذا الخط'}. أعتمد تعيينًا إداريًا صريحًا تأخذ فيه الحصتين.</span></label>`:''}
  </div>
  <div class="ld-fields" ${approve?'hidden':''} data-ld-part="reject">
   <label class="ld-field"><span>سبب الرفض</span><textarea name="reason" rows="3" maxlength="300" placeholder="يصل السبب إلى صاحبة الطلب وصاحبة الكود.">${E(f.reason)}</textarea><small class="ld-counter" data-ld-counter="reason">${N((f.reason||'').length)} / 300</small></label>
  </div>
  <p class="ld-error" role="alert" data-ld-error>${E(st.formError)}</p>
  <div class="ld-actions"><button type="submit" class="button ${approve?'primary':'danger'}"${busy}>${icon(approve?'check-circle':'x')}<span>${st.saving?'جارٍ الحفظ…':approve?'قبول الطلب وإنشاء الفريق':'رفض الطلب'}</span></button></div>
 </form>`;
}
function applicationDetail(a,st,canWrite){
 const [label,tone]=APP_STATES[a.status]||[a.status,'gray'];
 return `<header class="ld-detail-head"><button type="button" class="button text ld-back" data-ld="close" aria-label="رجوع إلى القائمة">${icon('arrow-right')}<span>القائمة</span></button>
  <div><h2 id="ld-detail-title">${E(a.name)}</h2><p>${badge(label,tone)} ${a.dual_role?badge('دور مزدوج','amber'):''}</p></div></header>
 <dl class="ld-facts">${field('الموبايل',contactLine(a.phone,a.name))}${field('المحافظة',E(a.province||''))}${field('تاريخ التسجيل',E(date(a.created_at)))}${field('الفريق المقترح',`«${E(a.team_name)}» ${code(a.team_code)}`)}</dl>
 ${compareView(a)}${decisionForm(a,st,canWrite)}${historyView(a)}`;
}

// ---------- Escalations ----------
function escalationItem(x,open){
 const closed=Boolean(x.closed_at);
 if(phone())return itemCard(x.id,open,{title:(ESCALATION_KINDS[x.kind]||x.kind)+' #'+(x.order_no??''),tag:closed?badge('تم الرد','green'):badge('بانتظار الرد','red'),
  lines:[{short:x.supervisor+' · فريق «'+x.team+'»'},{short:x.note}],side:E(closed?'الرد '+date(x.closed_at):date(x.created_at)+' · '+ago(Date.now()-(Number(x.age_hours)||0)*36e5)),flags:!closed&&!x.still_waiting?badge('لم يعد البند ينتظر','gray'):''});
 return `<li><button type="button" class="ld-item${open?' is-open':''}" data-ld="open" data-id="${E(x.id)}" aria-current="${open?'true':'false'}">
  <span class="ld-item-main"><b>${E(ESCALATION_KINDS[x.kind]||x.kind)} <bdi dir="ltr">#${E(x.order_no??'')}</bdi></b><small>${E(x.supervisor)} · فريق «${E(x.team)}»</small></span>
  <span class="ld-item-col ld-note"><span>${E(x.note)}</span></span>
  <span class="ld-item-col"><span>${E(date(x.created_at))}</span><small>${closed?'الرد '+E(date(x.closed_at)):E(ago(Date.now()-(Number(x.age_hours)||0)*36e5))}</small></span>
  <span class="ld-item-end">${closed?badge('تم الرد','green'):badge('بانتظار الرد','red')}${!closed&&!x.still_waiting?badge('لم يعد البند ينتظر','gray'):''}</span></button></li>`;
}
function escalationDetail(x,st,canWrite,canOpenOrder){
 const closed=Boolean(x.closed_at),busy=st.saving?' disabled aria-busy="true"':'';
 return `<header class="ld-detail-head"><button type="button" class="button text ld-back" data-ld="close" aria-label="رجوع إلى القائمة">${icon('arrow-right')}<span>القائمة</span></button>
  <div><h2 id="ld-detail-title">${E(ESCALATION_KINDS[x.kind]||x.kind)} <bdi dir="ltr">#${E(x.order_no??'')}</bdi></h2><p>${closed?badge('تم الرد','green'):badge('بانتظار الرد','red')}</p></div></header>
 <blockquote class="ld-quote"><p>${E(x.note)}</p><footer>${E(x.supervisor)} ${contactLine(x.supervisor_phone,'المشرفة '+x.supervisor)} · ${E(date(x.created_at))}</footer></blockquote>
 <dl class="ld-facts">${field('الفريق',`«${E(x.team)}» ${code(x.team_code||'')}`)}${field('المسوّقة',E(x.marketer||''))}${field('حالة الطلب',E(x.order_status||''))}${field('البند الآن',x.still_waiting?'ما زال ينتظر':'لم يعد ينتظر')}</dl>
 <p class="ld-alert tone-blue">${icon('info')}<span>${E(ESCALATION_OWNERS[x.kind]||'')}. التصعيد ملاحظة لا تنقل القرار؛ يُتخذ الإجراء من الطلب نفسه، ويصل ردّك إلى المشرفة على البند.</span></p>
 ${canOpenOrder&&x.order_id?`<p><button type="button" class="button secondary" data-action="order" data-value="${E(x.order_id)}">${icon('package')}<span>فتح الطلب <bdi dir="ltr">#${E(x.order_no??'')}</bdi></span></button></p>`:''}
 ${closed?`<section class="ld-reply"><h3>ردّ الإدارة</h3><p>${E(x.close_note)}</p><small>${E(date(x.closed_at))}</small></section>`
  :canWrite?`<form class="ld-form" data-ld-form="reply" novalidate><label class="ld-field"><span>ردّ الإدارة على المشرفة</span><textarea name="note" rows="3" maxlength="300" placeholder="ما الذي فعلته الإدارة، أو متى يُحسم البند.">${E(st.draft.note)}</textarea><small class="ld-counter" data-ld-counter="note">${N((st.draft.note||'').length)} / 300</small></label>
   <p class="ld-error" role="alert" data-ld-error>${E(st.formError)}</p><div class="ld-actions"><button type="submit" class="button primary"${busy}>${icon('check-circle')}<span>${st.saving?'جارٍ الإرسال…':'إرسال الرد وإغلاق التصعيد'}</span></button></div></form>`
  :`<p class="ld-alert tone-blue">${icon('info')}<span>الرد لحساب يملك صلاحية تعديل هذا القسم.</span></p>`}`;
}

// ---------- Assignments ----------
function assignmentItem(x,open){
 if(phone())return itemCard(x.assignment_id,open,{title:x.holder_label+' '+x.holder_name,tag:x.active?badge('فعّال','green'):badge('موقوف','gray'),
  lines:[{html:`${code(x.code)}${x.label?` · ${E(x.label)}`:''}`,short:x.label},{short:(x.holder_name===x.manager_name?'':'خط '+x.manager_name+' · ')+(x.deputy_name?'النائبة '+x.deputy_name+' · ':'')+counted(x.teams||0,'فريق')+(Number(x.pending)?' · '+counted(x.pending,'طلب')+' بانتظار القرار':'')}]});
 return `<li><button type="button" class="ld-item${open?' is-open':''}" data-ld="open" data-id="${E(x.assignment_id)}" aria-current="${open?'true':'false'}">
  <span class="ld-item-main"><b>${code(x.code)}</b><small>${E(x.label||'')}</small></span>
  <span class="ld-item-col"><span>${E(x.holder_label)} ${E(x.holder_name)}</span><small>خط ${E(x.manager_name)}${x.deputy_name?' · النائبة '+E(x.deputy_name):''}</small></span>
  <span class="ld-item-col"><span>${counted(x.teams||0,'فريق')}</span><small>${Number(x.pending)?counted(x.pending,'طلب')+' بانتظار القرار':'لا طلبات معلّقة'}</small></span>
  <span class="ld-item-end">${x.active?badge('فعّال','green'):badge('موقوف','gray')}</span></button></li>`;
}
// Decision 18: an account takes its role per assignment, so either position offers every eligible account (grouped by
// the account's own role), never the one already chosen for the other position. A value the list does not hold (an
// account no longer eligible) stays shown as it is, so the selection on screen is always the one saved.
function leaderOptions(leaders,value,{other,none,name}={}){
 const opt=(v,l)=>`<option value="${E(v)}" ${v===(value||'')?'selected':''}>${E(l)}</option>`;
 const pool=leaders.filter(l=>l.id!==other),known=!value||pool.some(l=>l.id===value);
 const group=(role,label)=>{const g=pool.filter(l=>l.role===role);return g.length?`<optgroup label="${E(label)}">${g.map(l=>opt(l.id,l.name)).join('')}</optgroup>`:'';};
 return opt('',none||'اختيار الحساب')+(known?'':opt(value,`${name||'حساب'} (غير متاح الآن)`))
  +group('manager','حسابات مديرات المبيعات')+group('deputy','حسابات نائبات المديرات');
}
function assignmentForm(x,st,canWrite){
 const f=st.draft,leaders=list(st.asg.data?.leaders),fresh=!x,busy=st.saving?' disabled aria-busy="true"':'';
 if(x&&!x.active)return `<p class="ld-alert tone-blue">${icon('info')}<span>التعيين موقوف منذ ${E(date(x.stopped_at))}: لا يقبل تسجيلات جديدة، وتبقى الفرق التي يقودها بقيادتها حتى تعديلها فريقًا فريقًا.</span></p>`;
 if(!canWrite)return '';
 return `<form class="ld-form" data-ld-form="assignment" novalidate>
  <label class="ld-field"><span>مديرة المبيعات</span><select name="manager_auth_id" required>${leaderOptions(leaders,f.manager_auth_id,{other:f.deputy_auth_id,name:f.manager_auth_id===x?.manager_auth_id?x?.manager_name:''})}</select></label>
  <label class="ld-field"><span>نائبة مديرة المبيعات</span><select name="deputy_auth_id">${leaderOptions(leaders,f.deputy_auth_id,{other:f.manager_auth_id,none:'بلا نائبة',name:f.deputy_auth_id===x?.deputy_auth_id?x?.deputy_name:''})}</select></label>
  <fieldset class="ld-segment"><legend>صاحبة الكود</legend>
   <label><input type="radio" name="holder" value="manager" ${f.holder!=='deputy'?'checked':''}><span>مديرة المبيعات</span></label>
   <label><input type="radio" name="holder" value="deputy" ${f.holder==='deputy'?'checked':''} ${f.deputy_auth_id?'':'disabled'}><span>نائبة مديرة المبيعات</span></label></fieldset>
  <p class="ld-hint">${f.holder==='deputy'?'كود النائبة: تتبادل المديرة والنائبة حصتيهما على الفرق المسجّلة به.':'كود المديرة: حصتا المديرة والنائبة كالمعتاد.'}</p>
  <label class="ld-field"><span>كود التعيين (8 خانات تبدأ بحرف لاتيني)</span><input name="code" maxlength="8" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${fresh?'فارغ = يُقترح كود متاح':''}" value="${E(f.code)}" aria-describedby="ld-asg-code-msg"><small id="ld-asg-code-msg" class="ld-code-msg" data-ld-code-msg="code" aria-live="polite"></small></label>
  ${fresh?'':'<p class="ld-hint">تغيير الكود يحفظ القديم في السجل، ولا يمس الطلبات المسجّلة به.</p>'}
  <label class="ld-field"><span>وصف داخلي (اختياري)</span><input name="label" maxlength="120" autocomplete="off" value="${E(f.label)}"></label>
  <p class="ld-error" role="alert" data-ld-error>${E(st.formError)}</p>
  <div class="ld-actions"><button type="submit" class="button primary"${busy}>${icon('check-circle')}<span>${st.saving?'جارٍ الحفظ…':fresh?'إنشاء التعيين':'حفظ التعديل'}</span></button>
   ${fresh?'':st.confirmStop?`<span class="ld-confirm" role="group" aria-label="تأكيد الإيقاف"><span>يوقف التسجيل الجديد بالكود فقط.</span><button type="button" class="button danger" data-ld="stop-yes"${busy}>تأكيد الإيقاف</button><button type="button" class="button text" data-ld="stop-no">رجوع</button></span>`
    :`<button type="button" class="button danger" data-ld="stop">${icon('pause')}<span>إيقاف التعيين</span></button>`}</div>
 </form>`;
}
function assignmentDetail(x,st,canWrite){
 if(!x)return `<header class="ld-detail-head"><button type="button" class="button text ld-back" data-ld="close" aria-label="رجوع إلى القائمة">${icon('arrow-right')}<span>القائمة</span></button><div><h2 id="ld-detail-title">تعيين قيادة جديد</h2><p>خط مديرة، ونائبة إن وُجدت، وصاحبة الكود.</p></div></header>${assignmentForm(null,st,canWrite)}`;
 return `<header class="ld-detail-head"><button type="button" class="button text ld-back" data-ld="close" aria-label="رجوع إلى القائمة">${icon('arrow-right')}<span>القائمة</span></button>
  <div><h2 id="ld-detail-title">${code(x.code)} <button type="button" class="button text ld-copy" data-ld="copy" data-id="${E(x.code)}" aria-label="نسخ الكود ${E(x.code)}">${icon('copy')}<span>نسخ</span></button></h2><p>${x.active?badge('فعّال','green'):badge('موقوف','gray')} ${E(x.label||'')}</p></div></header>
 <dl class="ld-facts">${field('صاحبة الكود',`${E(x.holder_name)} · ${E(x.holder_label)}`)}${field('مديرة المبيعات',E(x.manager_name))}${field('النائبة',E(x.deputy_name||''))}${field('الفرق بقيادته',N(x.teams||0))}${field('طلبات بانتظار القرار',N(x.pending||0))}${field('أُنشئ',E(date(x.created_at)))}</dl>
 ${assignmentForm(x,st,canWrite)}`;
}

const blank=()=>({rows:null,busy:false,error:''});
// pushEntry/popEntry: on the phone the full-screen details take one history entry, so the system back gesture closes
// them and returns to the same item; the app calls popped() when that entry is left.
export function leadershipController({backend,notify=()=>{},leaveGuard=createLeaveGuard(),canWrite=()=>false,canOpenOrder=()=>false,pushEntry=()=>{},popEntry=()=>{},kept=()=>({})}){
 const api=leadershipApi(backend);
 const st={tab:'applications',summary:null,apps:{...blank(),status:'pending',...kept('applications')},esc:{...blank(),status:'open',...kept('escalations')},asg:{data:null,busy:false,error:''},
  open:null,creating:false,draft:{},formError:'',saving:false,confirmStop:false,key:null,entering:false,relinkChanged:false,relinkShown:null};
 let host=null,epoch=0,checkTimer=0,checkRead=0,returnFocus=null,entry=false,lastFocus=null;
 const enter=()=>{if(phone()&&!entry){entry=true;pushEntry();}};
 const leaveEntry=()=>{if(entry){entry=false;popEntry();}};
 const active=()=>host?.isConnected;
 const view=()=>st.tab==='applications'?st.apps:st.esc;
 const rows=()=>st.tab==='assignments'?list(st.asg.data?.assignments):list(view().rows);
 const idOf=x=>st.tab==='assignments'?x.assignment_id:x.id;
 const current=()=>st.open?rows().find(x=>idOf(x)===st.open):null;
 // The draft of the open details: what differs from how it was opened is unsaved, whatever draws the page again.
 let untouched='{}';
 const fresh=x=>{const d=draftFor(x);untouched=JSON.stringify(d);return d;};
 const unguard=leaveGuard.add('leadership',{scope:'leadership',dirty:()=>Boolean((st.open||st.creating)&&!st.saving&&JSON.stringify(st.draft)!==untouched),discard(){st.draft=JSON.parse(untouched);}});
 const leaving=go=>void leaveGuard.ask('leadership').then(yes=>{if(yes)go();});

 function draftFor(x){
  if(st.tab==='applications')return {decision:x.assignment_changed?'reject':'approve',team_name:x.team_name||'',team_code:x.team_code||'',margin:'',reason:'',relink:'',confirm_relink:false,relink_parties:null,allow_dual_role:false};
  if(st.tab==='escalations')return {note:''};
  return x?{manager_auth_id:x.manager_auth_id||'',deputy_auth_id:x.deputy_auth_id||'',holder:x.holder||'manager',code:x.code||'',label:x.label||''}
   :{manager_auth_id:'',deputy_auth_id:'',holder:'manager',code:'',label:''};
 }
 function listView(){
  const canW=canWrite();
  if(st.tab==='assignments'){
   const s=st.asg;
   const head=`<div class="ld-list-head"><p>${E('لكل تعيين كوده، وتسجّل به المشرفة الجديدة. صاحبة الكود ترى الطلبات المسجّلة بكودها فقط.')}</p>${canW?`<button type="button" class="button primary" data-ld="new">${icon('plus')}<span>تعيين جديد</span></button>`:''}</div>`;
   const body=state({rows:s.data?s.data.assignments:null,error:s.error},'لا تعيينات بعد','تعيين مديرة مبيعات يعطيها كودًا تسجّل به المشرفات.','user-plus');
   return head+(body||`<ol class="ld-list" aria-label="التعيينات">${list(s.data.assignments).map(x=>assignmentItem(x,st.open===x.assignment_id)).join('')}</ol>`);
  }
  const apps=st.tab==='applications',v=view();
  const head=`<div class="ld-list-head">${chips(apps?'app-filter':'esc-filter',apps?APP_FILTERS:ESC_FILTERS,v.status)}${v.busy&&v.rows?'<span class="ld-busy" role="status">جارٍ التحديث…</span>':''}</div>`;
  const body=apps?state(v,v.status==='pending'?'لا طلبات بانتظار القرار':'لا طلبات هنا','تصل هنا طلبات من تسجّل بكود مديرة المبيعات أو نائبتها.','user-plus')
   :state(v,v.status==='open'?'لا تصعيدات بانتظار الرد':'لا تصعيدات هنا','تصل هنا ملاحظات المشرفات على بنود ليست قرارهن.','check-circle');
  return head+(body||`<ol class="ld-list" aria-label="${apps?'طلبات المشرفات':'تصعيدات المشرفات'}">${v.rows.map(x=>apps?applicationItem(x,st.open===x.id):escalationItem(x,st.open===x.id)).join('')}</ol>`);
 }
 function detailView(){
  const x=current();
  if(st.tab==='assignments'&&st.creating)return assignmentDetail(null,st,canWrite());
  if(!x)return `<div class="ld-detail-empty">${icon(st.tab==='escalations'?'chat-circle':'user-plus')}<p>${st.tab==='applications'?'اختيار طلب من القائمة يعرض ما ثُبّت عند التسجيل مقابل الحالي، والقرار.':st.tab==='escalations'?'اختيار تصعيد من القائمة يعرض ملاحظة المشرفة والرد عليها.':'يمكن اختيار تعيين لعرضه أو تعديله، أو إنشاء تعيين جديد.'}</p></div>`;
  if(st.tab==='applications')return applicationDetail(x,st,canWrite());
  if(st.tab==='escalations')return escalationDetail(x,st,canWrite(),canOpenOrder());
  return assignmentDetail(x,st,canWrite());
 }
 // A relink confirmed on a line's parties holds only while the line still has them: a reload that brings a change clears
 // the confirmations, and a line stopped since clears the choice itself, each with a notice (review NC355-73).
 function reconcile(){
  const f=st.draft;if(st.tab!=='applications'||!f?.relink||!st.asg.data)return;
  const line=list(st.asg.data.assignments).find(x=>x.assignment_id===f.relink);
  // A line stopped since is no longer offered, so it is no longer selected either: nothing sends it (review NC355-73).
  if(!line?.active){Object.assign(f,{relink:'',confirm_relink:false,relink_parties:null,allow_dual_role:false});st.relinkChanged='stopped';return;}
  if(f.confirm_relink&&!sameParties(f.relink_parties,partiesOf(line))){Object.assign(f,{confirm_relink:false,relink_parties:null,allow_dual_role:false});st.relinkChanged='parties';}
 }
 function paint(){
  if(!active())return;
  reconcile();
  const focused=host.contains(document.activeElement)?document.activeElement:null;
  const focusKey=focused?.dataset.ld?[focused.dataset.ld,focused.dataset.id]:null,focusName=focused?.name;
  const opened=Boolean(current()||(st.tab==='assignments'&&st.creating));
  // The details slide in once, when they open; a repaint (a check, an error) never replays it.
  const entering=opened&&st.entering;st.entering=false;
  host.innerHTML=`<div class="ld${opened?' has-detail':''}">${tabsView(st,st.summary)}
   <div class="ld-split" id="ld-panel" role="tabpanel" aria-labelledby="ld-tab-${st.tab}">
    <div class="ld-list-pane">${listView()}</div>
    <section class="ld-detail${opened?' is-open':''}${entering?' is-entering':''}" aria-labelledby="ld-detail-title" tabindex="-1">${detailView()}</section>
   </div></div>`;
  // The row of tabs slides on a phone: the open one stays in sight.
  const strip=host.querySelector('.ld-tabs'),on=strip.querySelector('[aria-selected=true]');
  if(strip.scrollWidth>strip.clientWidth)strip.scrollLeft+=on.getBoundingClientRect().left-strip.getBoundingClientRect().left-(strip.clientWidth-on.offsetWidth)/2;
  if(focusKey){const el=[...host.querySelectorAll('[data-ld]')].find(b=>b.dataset.ld===focusKey[0]&&(b.dataset.id||'')===(focusKey[1]||''));el?.focus({preventScroll:true});}
  else if(focusName){host.querySelector(`[name="${focusName}"]`)?.focus({preventScroll:true});}
 }

 async function loadSummary(){try{st.summary=await api.summary();}catch{st.summary=st.summary||null;}}
 async function loadTab(tab=st.tab){
  const mine=++epoch;
  if(tab==='assignments'){
   st.asg.busy=true;paint();
   try{const data=await api.assignments();if(mine!==epoch&&tab!==st.tab)return;st.asg.data=data;st.asg.error='';}
   catch(e){st.asg.error=arabicError(e,'تعذّر تحميل التعيينات.');}
   finally{st.asg.busy=false;}
  }else{
   const v=tab==='applications'?st.apps:st.esc,status=v.status;
   v.busy=true;paint();
   try{const data=list(await (tab==='applications'?api.applications(status):api.escalations(status)));if(v.status!==status)return;v.rows=data;v.error='';}
   catch(e){v.error=arabicError(e,'تعذّر تحميل القائمة.');}
   finally{v.busy=false;}
   // The relink choice needs the active assignments, read again with the list so a line stopped since is dropped.
   if(tab==='applications'&&v.rows?.some(a=>a.status==='pending'&&a.assignment_changed))try{st.asg.data=await api.assignments();}catch{}
  }
  paint();
 }
 async function reload(){await Promise.all([loadSummary(),loadTab()]);paint();}
 function setTab(tab){
  if(!LEADERSHIP_TABS.some(([id])=>id===tab)||tab===st.tab)return;
  st.tab=tab;st.open=null;st.creating=false;st.formError='';st.confirmStop=false;leaveEntry();
  paint();host?.querySelector(`#ld-tab-${tab}`)?.focus({preventScroll:true});
  const v=tab==='assignments'?st.asg.data:view().rows;if(!v)void loadTab(tab);else paint();
 }
 function open(id,trigger){
  const x=rows().find(r=>idOf(r)===id);if(!x)return;
  returnFocus=id;st.open=id;st.creating=false;st.draft=fresh(x);st.formError='';st.confirmStop=false;st.relinkChanged=false;st.key=crypto.randomUUID();
  enter();st.entering=true;paint();
  const pane=host.querySelector('.ld-detail');
  if(phone()){pane?.focus({preventScroll:true});}
  else{pane?.scrollTo?.(0,0);if(trigger==='key')host.querySelector(`[data-ld="open"][data-id="${CSS.escape(id)}"]`)?.focus({preventScroll:true});}
  if(st.tab==='applications'&&x.status==='pending')scheduleCheck('team',st.draft.team_code,x.id);
 }
 function close(fromHistory=false){
  if(!fromHistory)leaveEntry();
  const back=returnFocus;st.open=null;st.creating=false;st.formError='';st.confirmStop=false;
  const pane=host?.querySelector('.ld-detail.is-open');
  const done=()=>{paint();if(back)host?.querySelector(`[data-ld="open"][data-id="${CSS.escape(back)}"]`)?.focus({preventScroll:true});};
  if(pane&&phone()&&!reduced()){pane.classList.replace('is-entering','is-leaving')||pane.classList.add('is-leaving');setTimeout(done,180);}else done();
 }
 function newAssignment(){st.open=null;st.creating=true;st.draft=fresh(null);st.formError='';st.key=crypto.randomUUID();enter();st.entering=true;paint();host.querySelector('.ld-detail [name=manager_auth_id]')?.focus({preventScroll:true});}

 // A code is checked as it is typed, after a short pause; a free code is offered when it cannot be used.
 function scheduleCheck(kind,value,ref){
  clearTimeout(checkTimer);const target=kind==='team'?'team_code':'code';
  const box=()=>host?.querySelector(`[data-ld-code-msg="${target}"]`);
  if(!value){if(box())box().innerHTML='';return;}
  checkTimer=setTimeout(async()=>{
   const mine=++checkRead;
   try{const r=await api.checkCode(kind,value,ref);if(mine!==checkRead||!box())return;
    box().className='ld-code-msg '+(r.ok?'is-ok':'is-bad');
    box().innerHTML=r.ok?`${icon('check')}<span>الكود متاح</span>`:`${icon('warning-circle')}<span>${E(r.problem)}</span>${r.suggestion?` <button type="button" class="button text" data-ld="suggest" data-id="${E(r.suggestion)}" data-field="${target}">استخدام ${E(r.suggestion)}</button>`:''}`;}
   catch{if(mine===checkRead&&box())box().textContent='';}
  },350);
 }
 const assignmentFor=id=>list(st.asg.data?.assignments).find(a=>a.assignment_id===id);
 async function submit(form){
  if(st.saving||!canWrite())return;
  const kind=form.dataset.ldForm,x=current();
  st.formError='';
  try{
   if(kind==='decide'){
    reconcile();
    const f=st.draft,approve=f.decision!=='reject';
    // The dual role and the parties confirmed follow the line the team would be created on.
    const line=x.assignment_changed&&f.relink?assignmentFor(f.relink):null,dual=dualFor(x,x.assignment_changed?line:null);
    if(!approve&&(f.reason||'').trim().length<3)throw Error('يلزم كتابة سبب الرفض (3 أحرف على الأقل).');
    if(approve&&x.assignment_changed&&!f.relink)throw Error('تغيّر التعيين: يلزم اختيار تعيين فعّال للربط الصريح، أو رفض الطلب بسبب.');
    if(approve&&x.assignment_changed&&(!f.confirm_relink||!f.relink_parties))throw Error('يلزم تأكيد الربط الصريح بالتعيين الجديد.');
    if(approve&&dual&&!f.allow_dual_role)throw Error('صاحبة الطلب في قيادة هذا الخط: يلزم تأكيد التعيين الإداري الصريح بالحصتين.');
    const data=approve?{team_name:f.team_name.trim(),team_code:f.team_code.trim(),...(String(f.margin).trim()?{margin:Number(f.margin)}:{}),
     ...(x.assignment_changed?{relink_assignment_id:f.relink,confirm_relink:true,relink_parties:f.relink_parties}:{}),...(dual?{allow_dual_role:true}:{})}:{reason:f.reason.trim()};
    st.saving=true;paint();
    let r;
    try{r=await api.decide(x.id,st.key,approve,data);}
    catch(e){
     // The line changed or stopped since it was confirmed: read it again, show it, and ask for the confirmation again
     // (a stopped line is cleared by reconcile). The application is still pending; the same key can be sent again.
     if(/التعيين البديل/.test(e.message||'')){
      try{st.asg.data=await api.assignments();}catch{}
      Object.assign(st.draft,{confirm_relink:false,relink_parties:null,allow_dual_role:false});
     }
     throw e;
    }
    const outcome=decisionOutcome(x.name,approve,data,r);
    st.saving=false;st.open=null;leaveEntry();await reload();notify(outcome.message,{kind:outcome.tone,stay:outcome.tone==='info'?9000:undefined});
   }else if(kind==='reply'){
    const note=(st.draft.note||'').trim();if(note.length<3)throw Error('يلزم كتابة ردّ الإدارة (3 أحرف على الأقل).');
    st.saving=true;paint();await api.reply(x.id,note);st.saving=false;st.open=null;leaveEntry();await reload();notify('وصل ردّك إلى المشرفة على البند نفسه.');
   }else if(kind==='assignment'){
    const f=st.draft;if(!f.manager_auth_id)throw Error('يلزم اختيار مديرة المبيعات.');
    if(f.holder==='deputy'&&!f.deputy_auth_id)throw Error('كود النائبة يحتاج نائبة مديرة المبيعات.');
    const id=st.creating?st.key:x.assignment_id;
    st.saving=true;paint();
    const saved=await api.saveAssignment(id,{manager_auth_id:f.manager_auth_id,deputy_auth_id:f.deputy_auth_id||null,holder:f.holder,code:f.code.trim(),label:f.label.trim()});
    st.saving=false;st.creating=false;await reload();st.open=saved?.assignment_id||id;st.draft=fresh(assignmentFor(st.open)||null);paint();
    notify(x?'حُفظ التعيين.':`أُنشئ التعيين بكود ${saved?.code||''}.`);
   }
  }catch(e){st.saving=false;st.formError=arabicError(e,'تعذّر الحفظ.');paint();host?.querySelector('[data-ld-error]')?.focus?.();}
 }
 async function stop(){
  const x=current();if(!x||st.saving)return;
  st.saving=true;paint();
  try{await api.stopAssignment(x.assignment_id);st.saving=false;st.confirmStop=false;await reload();st.open=x.assignment_id;paint();notify('أُوقف التعيين: لا تسجيلات جديدة بكوده.');}
  catch(e){st.saving=false;st.formError=arabicError(e,'تعذّر الإيقاف.');paint();}
 }
 function click(e){
  const c=e.target.closest('[data-ld]');if(!c||!host?.contains(c)||c.disabled)return;
  const a=c.dataset.ld,id=c.dataset.id;
  if(a==='tab')leaving(()=>setTab(id));
  else if(a==='app-filter'||a==='esc-filter')leaving(()=>{const v=a==='app-filter'?st.apps:st.esc;if(v.status!==id){v.status=id;reread();}});
  else if(a==='open')leaving(()=>open(id,e.detail===0?'key':'pointer'));
  else if(a==='close')leaving(close);
  else if(a==='reload')void reload();
  else if(a==='new')leaving(newAssignment);
  else if(a==='copy'){navigator.clipboard?.writeText(id).then(()=>notify(`نُسخ الكود ${id}.`),()=>notify('يلزم نسخ الكود يدويًا.',{kind:'info'}));}
  else if(a==='suggest'){const input=host.querySelector(`.ld-detail [name="${c.dataset.field}"]`);if(input){input.value=id;st.draft[c.dataset.field]=id;input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();}}
  else if(a==='stop'){st.confirmStop=true;paint();host.querySelector('[data-ld="stop-yes"]')?.focus();}
  else if(a==='stop-no'){st.confirmStop=false;paint();host.querySelector('[data-ld="stop"]')?.focus();}
  else if(a==='stop-yes')void stop();
 }
 function input(e){
  const t=e.target,form=t.closest('[data-ld-form]');if(!form||!host.contains(form))return;
  const name=t.name;if(!name)return;
  if(t.type==='radio'){if(t.checked)st.draft[name]=t.value;}
  else if(t.type==='checkbox')st.draft[name]=t.checked;
  else st.draft[name]=t.value;
  if(name==='decision'){st.formError='';paint();host.querySelector(`[name=decision][value="${t.value}"]`)?.focus();return;}
  // Another replacement line: its parties are shown, and both confirmations are asked for again.
  if(name==='relink'){Object.assign(st.draft,{confirm_relink:false,relink_parties:null,allow_dual_role:false});st.relinkChanged=false;st.formError='';paint();host.querySelector('[name=relink]')?.focus();return;}
  // The confirmation is given on the parties shown at that moment; they travel with the decision.
  if(name==='confirm_relink'){st.draft.relink_parties=t.checked?partiesOf(assignmentFor(st.draft.relink)):null;if(t.checked&&st.relinkChanged){st.relinkChanged=false;paint();host.querySelector('[name=confirm_relink]')?.focus();}return;}
  if(name==='manager_auth_id'){paint();host.querySelector('[name=manager_auth_id]')?.focus();return;}
  if(name==='deputy_auth_id'&&!t.value&&st.draft.holder==='deputy'){st.draft.holder='manager';paint();host.querySelector('[name=deputy_auth_id]')?.focus();return;}
  if(name==='deputy_auth_id'||name==='holder'){paint();host.querySelector(`[name=${name}]${name==='holder'?`[value="${t.value}"]`:''}`)?.focus();return;}
  const counter=form.querySelector(`[data-ld-counter="${name}"]`);if(counter)counter.textContent=`${N(t.value.length)} / 300`;
  if(name==='team_code')scheduleCheck('team',t.value,current()?.id);
  if(name==='code'){const up=t.value.toUpperCase();if(up!==t.value){const p=t.selectionStart;t.value=up;t.setSelectionRange(p,p);st.draft.code=up;}scheduleCheck('assignment',up,st.creating?null:current()?.assignment_id);}
 }
 function submitEvent(e){const form=e.target.closest?.('[data-ld-form]');if(!form||!host.contains(form))return;e.preventDefault();void submit(form);}
 function keydown(e){
  if(e.key==='Escape'&&(st.open||st.creating)&&!e.target.closest('[data-ld-form]')){e.preventDefault();leaving(close);return;}
  const tab=e.target.closest('[role=tab]');
  if(tab&&(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='Home'||e.key==='End')){
   e.preventDefault();const ids=LEADERSHIP_TABS.map(([id])=>id),i=ids.indexOf(st.tab);
   // RTL: the arrow to the left moves to the next tab.
   const next=e.key==='Home'?0:e.key==='End'?ids.length-1:(i+(e.key==='ArrowLeft'?1:-1)+ids.length)%ids.length;leaving(()=>setTab(ids[next]));return;
  }
  const item=e.target.closest('[data-ld="open"]');
  if(item&&(e.key==='ArrowDown'||e.key==='ArrowUp')){
   e.preventDefault();const items=[...host.querySelectorAll('[data-ld="open"]')],i=items.indexOf(item);
   items[Math.max(0,Math.min(items.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus();
  }
 }
 // The console redraws the whole page when other data arrives: the field or button that had focus gets it back.
 function focusin(e){const t=e.target;lastFocus={ld:t.dataset?.ld,id:t.dataset?.id||'',name:t.name,value:t.type==='radio'?t.value:null};}
 function restoreFocus(){
  const f=lastFocus;if(!f||!host)return;
  const el=f.ld?[...host.querySelectorAll('[data-ld]')].find(b=>b.dataset.ld===f.ld&&(b.dataset.id||'')===f.id)
   :f.name?host.querySelector(`[name="${f.name}"]${f.value!=null?`[value="${CSS.escape(f.value)}"]`:''}`):null;
  el?.focus({preventScroll:true});
 }
 function reread(){view().rows=null;st.open=null;void loadTab();}
 // The filters of its list, for the keeper of every list's filters (console-filters.js).
 const listFilters={name:()=>st.tab,get:()=>({status:view().status}),put:next=>Object.assign(view(),next),show:reread,ask:()=>leaveGuard.ask('leadership')};
 const events={click,input,change:input,submit:submitEvent,keydown,focusin};
 function detach(){if(host)for(const [k,f] of Object.entries(events))host.removeEventListener(k,f);}
 return {
  listFilters,
  mount(slot,tab){
   const lost=host!==slot&&(!document.activeElement||document.activeElement===document.body);
   if(host!==slot){detach();host=slot;for(const [k,f] of Object.entries(events))host.addEventListener(k,f);}
   if(tab&&LEADERSHIP_TABS.some(([id])=>id===tab)&&tab!==st.tab){st.tab=tab;st.open=null;st.creating=false;leaveEntry();}
   paint();if(lost)restoreFocus();
   if(!st.summary||!(st.tab==='assignments'?st.asg.data:view().rows))void reload();
  },
  reload,
  // The phone's back gesture left the details' history entry.
  // Back on the phone: on a «no» the details take their history entry again. Without one (a desktop) no step was theirs.
  popped(){if(!entry)return;entry=false;if(st.open||st.creating)void leaveGuard.ask('leadership').then(yes=>{if(yes)close(true);else enter();});},
  get open(){return Boolean(st.open||st.creating);},
  // The details of one record by its id, from a notice: in the list of its tab, and in the whole tab when its state has changed.
  async openById(id,tab){
   if(tab&&tab!==st.tab&&LEADERSHIP_TABS.some(([key])=>key===tab))setTab(tab);
   const v=view();
   for(const status of [v.status,'all']){
    if(v.status!==status){v.status=status;v.rows=null;}
    if(!v.rows?.some(r=>idOf(r)===id))await loadTab();
    if(!host?.isConnected||v!==view())return false;
    if(v.rows?.some(r=>idOf(r)===id)){open(id);return true;}
   }
   notify('الطلب لم يعد في هذه القائمة.',{kind:'info',key:'link'});return false;
  },
  get state(){return st;},
  destroy(){unguard();detach();host=null;clearTimeout(checkTimer);},
 };
}

// «فرق قيد المراجعة» on the teams page: additional teams a supervisor asked for, decided with a note (decision 12).
// The leadership is copied from her primary team and checked again by the server at the decision.
export function teamRequestsController({backend,notify=()=>{},leaveGuard=createLeaveGuard(),canWrite=()=>false,onDecided=()=>{}}){
 const api=leadershipApi(backend);
 const st={rows:null,error:'',open:null,decision:'approve',note:'',formError:'',saving:false,key:null};
 const unguard=leaveGuard.add('team-requests',{scope:'team-requests',dirty:()=>Boolean(st.open&&!st.saving&&st.note.trim()),discard(){st.note='';}});
 const pageSize=25;
 let host=null,lastFocus=null,offset=0;
 function itemView(q){
  const open=st.open===q.id,p=q.pinned||{},busy=st.saving?' disabled aria-busy="true"':'';
  return `<li class="tr-item${open?' is-open':''}"><div class="tr-row"><div class="tr-main"><b>«${E(q.name)}»</b> ${code(q.join_code)}<small>${E(q.supervisor)} · فريقها الأساسي «${E(q.base_team||'')}» · لديها ${counted(q.teams||0,'فريق')}</small></div>
   <div class="tr-col"><span>الهامش ${E(q.margin)}%</span><small>خط ${E(p.manager_name||'—')}${p.swapped?' · تبادل الحصتين':''}</small></div>
   <div class="tr-col"><span>${E(date(q.created_at))}</span><small>${E(ago(q.created_at))}</small></div>
   ${canWrite()?`<button type="button" class="button secondary" data-tr="open" data-id="${E(q.id)}" aria-expanded="${open}">${open?'إغلاق':'القرار'}</button>`:badge('بانتظار الإدارة','amber')}</div>
   ${open?`<form class="ld-form tr-form" data-tr-form novalidate><fieldset class="ld-segment"><legend>القرار</legend>
    <label><input type="radio" name="decision" value="approve" ${st.decision==='approve'?'checked':''}><span>${icon('check')}قبول</span></label>
    <label><input type="radio" name="decision" value="reject" ${st.decision==='reject'?'checked':''}><span>${icon('x')}رفض</span></label></fieldset>
    <label class="ld-field"><span>${st.decision==='reject'?'ملاحظة الرفض (إلزامية)':'ملاحظة للمشرفة (اختيارية)'}</span><textarea name="note" rows="2" maxlength="300">${E(st.note)}</textarea></label>
    <p class="ld-error" role="alert">${E(st.formError)}</p>
    <div class="ld-actions"><button type="submit" class="button ${st.decision==='reject'?'danger':'primary'}"${busy}>${st.saving?'جارٍ الحفظ…':st.decision==='reject'?'رفض الطلب':'قبول وإنشاء الفريق'}</button></div></form>`:''}</li>`;
 }
 function paint(){
  if(!host?.isConnected)return;
  const rows=st.rows;
  offset=Math.min(offset,Math.max(0,Math.floor(((rows?.length||0)-1)/pageSize))*pageSize);
  const pager=rows?.length>pageSize?`<div class="table-caption pager"><span role="status">${N(offset+1)}–${N(Math.min(rows.length,offset+pageSize))} من ${N(rows.length)}</span>
   <div class="button-row">${offset?'<button type="button" class="button secondary" data-tr="prev">السابق</button>':''}
   ${offset+pageSize<rows.length?'<button type="button" class="button secondary" data-tr="next">التالي</button>':''}</div></div>`:'';
  host.innerHTML=`<section class="panel tr-panel" id="team-requests" aria-labelledby="tr-title"><div class="panel-head"><div><h2 id="tr-title">فرق قيد المراجعة${rows?.length?` <span class="ld-count">${N(rows.length)}</span>`:''}</h2><p>فرق إضافية طلبتها مشرفات بقيادة فريقهن الأساسي. لا يُستعمل كود الفريق قبل القبول.</p></div></div>
   ${st.error&&!rows?`<p class="form-error" role="alert">${E(st.error)} <button type="button" class="button text" data-tr="reload">إعادة المحاولة</button></p>`
    :!rows?'<p class="padded" role="status">جارٍ تحميل الطلبات…</p>'
    :!rows.length?'<p class="padded muted">لا فرق إضافية بانتظار القرار.</p>'
    :`<ol class="tr-list" start="${offset+1}">${rows.slice(offset,offset+pageSize).map(itemView).join('')}</ol>${pager}`}</section>`;
 }
 async function load(){try{st.rows=list(await api.teamRequests('pending'));st.error='';}catch(e){st.error=arabicError(e,'تعذّر تحميل الطلبات.');}paint();}
 async function submit(){
  const q=st.rows?.find(r=>r.id===st.open);if(!q||st.saving||!canWrite())return;
  const approve=st.decision!=='reject',note=st.note.trim();
  if(!approve&&note.length<1){st.formError='يلزم كتابة ملاحظة الرفض.';paint();return;}
  st.saving=true;st.formError='';paint();
  try{await api.decideTeam(q.id,st.key,approve,note);st.saving=false;st.open=null;st.note='';await load();
   notify(approve?`قُبل فريق «${q.name}» وكوده ${q.join_code} يعمل الآن.`:`رُفض طلب فريق «${q.name}» ووصلت الملاحظة.`);
   onDecided();}
  catch(e){st.saving=false;st.formError=arabicError(e,'تعذّر الحفظ.');paint();}
 }
 function click(e){const c=e.target.closest('[data-tr]');if(!c||!host?.contains(c))return;
  if(c.dataset.tr==='reload')void load();
  if(['prev','next'].includes(c.dataset.tr)&&!st.saving){
   offset=Math.max(0,offset+(c.dataset.tr==='next'?pageSize:-pageSize));paint();
   const title=host.querySelector('#tr-title');title?.setAttribute('tabindex','-1');title?.focus();
  }
  if(c.dataset.tr==='open')void leaveGuard.ask('team-requests').then(yes=>{if(!yes)return;const id=c.dataset.id;st.open=st.open===id?null:id;st.decision='approve';st.note='';st.formError='';st.key=crypto.randomUUID();paint();
   if(st.open)host.querySelector('.tr-form [name=decision]')?.focus();else host.querySelector(`[data-tr="open"][data-id="${CSS.escape(id)}"]`)?.focus();});}
 function input(e){const t=e.target;if(!t.closest('[data-tr-form]'))return;if(t.name==='decision'&&t.checked){st.decision=t.value;st.formError='';paint();host.querySelector(`[name=decision][value="${t.value}"]`)?.focus();}if(t.name==='note')st.note=t.value;}
 function submitEvent(e){if(!e.target.closest?.('[data-tr-form]'))return;e.preventDefault();void submit();}
 function focusin(e){const t=e.target;lastFocus={tr:t.dataset?.tr,id:t.dataset?.id||'',name:t.name,value:t.type==='radio'?t.value:null};}
 const events={click,change:input,input,submit:submitEvent,focusin};
 return {
  mount(slot,{focus=false}={}){
   const lost=host!==slot&&(!document.activeElement||document.activeElement===document.body);
   if(host!==slot){if(host)for(const [k,f] of Object.entries(events))host.removeEventListener(k,f);host=slot;for(const [k,f] of Object.entries(events))host.addEventListener(k,f);}
   paint();
   // The teams page redraws when its list arrives: the field or button that had focus gets it back.
   if(lost&&lastFocus){const f=lastFocus;(f.tr?host.querySelector(`[data-tr="${f.tr}"]${f.id?`[data-id="${CSS.escape(f.id)}"]`:''}`):f.name?host.querySelector(`.tr-form [name="${f.name}"]${f.value!=null?`[value="${CSS.escape(f.value)}"]`:''}`):null)?.focus({preventScroll:true});}if(!st.rows)void load().then(()=>{if(focus)host?.querySelector('#team-requests')?.scrollIntoView({block:'start',behavior:reduced()?'auto':'smooth'});});
   else if(focus)host.querySelector('#team-requests')?.scrollIntoView({block:'start',behavior:reduced()?'auto':'smooth'});
  },
  reload:load,
  // One request by its id, from a notice: its page of the list, with its decision open.
  async openById(id){
   if(!st.rows?.some(q=>q.id===id))await load();
   const at=st.rows?.findIndex(q=>q.id===id)??-1;
   if(at<0){if(st.rows)notify('بُتّ في هذا الطلب أو لم يعد موجودًا.',{kind:'info',key:'link'});return false;}
   offset=Math.floor(at/pageSize)*pageSize;
   if(canWrite()&&st.open!==id)Object.assign(st,{open:id,decision:'approve',note:'',formError:'',key:crypto.randomUUID()});
   paint();const row=host?.querySelector(`[data-tr="open"][data-id="${CSS.escape(id)}"]`)||host?.querySelectorAll('.tr-item')[at-offset];
   row?.closest('.tr-item')?.scrollIntoView({block:'center',behavior:'instant'});row?.focus?.({preventScroll:true});return true;
  },
  destroy(){unguard();if(host)for(const [k,f] of Object.entries(events))host.removeEventListener(k,f);host=null;},
 };
}
