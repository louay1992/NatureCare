// Captain operations for the administration: follow-ups (postponed orders and call times), decision requests, and the
// statements of the rounds that the captains closed. The server owns every rule; these screens read its lists and
// record the administration's answers. A statement asks for none.
import {recordBar} from './console-record-bar.js';
import {escapeHTML as E,number as N,money as M,date,shortDate,hourWord,hours,dayKey,change,counted,waiting} from './console-model.js';
import {icon,button,badge,empty,noRows,clearButton,listHead} from './console-views.js';
import {tasksLeft,queueMark} from './console-presentation.js';
import {onPhone,phoneTools,phoneFilters,clearFilters,phoneCard,phoneCards,foldNote} from './console-phone-lists.js';
import {arabicError,missingFunction,unknownOutcome} from './console-errors.js';
import {working,withBusy,showFieldErrors,tellForm} from './console-feedback.js';
import {FOLLOWUP_REASONS,postponedNote} from './console-postponed.js';
import {contact,person} from './console-contact.js';
import {tick,tickAll,tickCell,tickLine,tickMode} from './console-list-work.js';
import {followupItem} from './console-list-steps.js';
import {resultForm,resultArgs,typedIn,typeInto,openNew,choose,follow as followForm,callNote,refusal,resultSaid} from './console-followup-result.js';
import {OPS_ROUTES,OPS_PAGE,blankCaptainOps} from './console-state.js';
import {callable,captainSummary} from './console-home-work.js';
import {ACTORS} from './console-order-page.js';
import {resultOf} from './console-results.js';
import {DECISION_REASONS,decisionReply,waited} from './console-decision-reply.js';
export {DECISION_REASONS};

const FOLLOWUP_TABS=[['postponed','المؤجلة'],['due','المستحقة'],['overdue','المتأخرة'],['repeated','متكررة التأجيل'],['calls','مواعيد الاتصال']];
const DECISION_TABS=[['open','مفتوحة'],['answered','تم الرد'],['closed','مغلقة']];
const VERSION_TABS=[['all','كل الكباتن'],['behind','يحتاج تحديثًا'],['silent','لم يُبلّغ بعد']];
const CHANNELS={production:'الإصدار الرسمي',preview:'معاينة',acceptance:'قبول'};
const OUTCOMES={agreed:'اتفق مع الزبون',no_answer:'لم يرد',call_again:'اتصال لاحق',cancel_requested:'الزبون يطلب الإلغاء'};
const EVENTS={created:'أُنشئت المتابعة',changed:'تغيّر الموعد',cancelled:'أُلغيت المتابعة',snoozed:'تأجيل التذكير',resumed:'استُؤنف التوصيل',outcome:'نتيجة اتصال',transferred:'انتقلت إلى كابتن آخر',undone:'تراجعت الإدارة عن التأجيل'};
const DECISION_STATES={open:['بانتظار الرد','amber'],answered:['تم الرد','blue'],closed:['مغلق','gray']};
// How a delivered order was paid, as his own app says it.
const PAID_BY={cash:'نقدًا',sham:'بشام كاش',admin:'دُفع للإدارة',wallet:'من الرصيد',shipping:'عبر شركة الشحن'};
const ORDER_STATUS={new:'جديد',assigned:'مسند',in_delivery:'قيد التوصيل',delivered:'تم التسليم',cancelled:'ملغى',no_answer:'لم يرد',closed:'مغلق',other:'ملاحظة أخرى',returned:'مرتجع',rejected:'مرفوض'};

// Damascus time, like the rest of the console.
const valid=v=>v&&Number.isFinite(Date.parse(v));
// What was agreed with the customer is written as she says it, like the appointment at the top of the record: «28 كانون الأول، من 2 إلى 5».
const called=v=>valid(v)?`${shortDate(v)}، ${hourWord(v,{alone:true}).replace(' ','\u00a0')}`:'—';
const appointment=(from,to)=>!valid(to)?called(from):dayKey(from)===dayKey(to)?`${shortDate(from)}، ${hours(from,to)}`:`${called(from)} – ${called(to)}`;
const fact=(label,value)=>`<div><dt>${E(label)}</dt><dd>${value==null||value===''?'—':value}</dd></div>`;
// Counts that are on their way are «…»; those that could not be read, or that the server does not give, are not there.
const unread=slice=>slice.result||slice.error?null:undefined;
const tabs=(label,list,current,counts,action)=>`<div class="segmented ops-tabs" role="tablist" aria-label="${E(label)}">${list.map(([k,l])=>{
 const n=counts&&counts[k]!=null?N(Number(counts[k])):counts===undefined?'…':null;
 return `<button type="button" role="tab" aria-selected="${k===current}" class="button secondary ${k===current?'selected':''}" data-action="${action}" data-value="${k}"><span>${E(l)}</span>${n==null?'':`<b class="ops-count">${n}</b>`}</button>`;
}).join('')}</div>`;
// What the list says of itself: the server's count of its tab, or its rows when one page holds them all.
const said=(st,rows,total,noun)=>st.loading||!rows.length?'':resultOf(total??(!st.offset&&rows.length<OPS_PAGE?rows.length:null),noun);
// more: what the server says of a page after this one; a list that does not say has one after a full page.
const pager=(slice,action)=>{
 const rows=slice.result?.rows?.length||0,more=slice.result?.more??rows>=OPS_PAGE;
 if(!slice.offset&&!more)return '';
 return `<div class="inventory-pager"><span>${N(slice.offset+1)}–${N(slice.offset+rows)}</span><div>
  <button class="button secondary" type="button" data-action="${action}" data-value="prev"${slice.offset<=0?' disabled':''}>السابق</button>
  <button class="button secondary" type="button" data-action="${action}" data-value="next"${more?'':' disabled'}>التالي</button></div></div>`;
};
// The head of these lists: on a phone the bar of the page says the title and holds «تحديث», so the tabs keep the row.
const opsHead=(title,caption,tabRow,more='',extra='')=>onPhone()?`<h2 class="sr-only">${E(title)}</h2>${phoneTools(tabRow,more)}`
 :`${listHead(title,caption,button('تحديث','ops-refresh','','secondary','arrows-clockwise'))}
  <div class="toolbar">${tabRow}${extra}</div>`;
const status=(slice,what,sizes)=>slice.error?`<div class="inventory-status" role="alert"><p>${E(slice.error)}</p>${button('إعادة المحاولة','ops-refresh')}</div>`
 :slice.loading&&!slice.result?waiting('جارٍ تحميل '+E(what),sizes):'';
const ops=s=>s.captainOps||blankCaptainOps();

// ---- Follow-ups ----
function followupPlace(f,many){
 const area=f.area?`<b>${E(f.area)}</b>`:'';
 const province=f.province&&(many||!f.area)?`<small>${E(f.province)}</small>`:'';
 return area+province||'—';
}
function confirmedBadge(f){
 if(f.kind!=='postpone')return '—';
 return f.confirmed?badge('مؤكد','green'):badge('مقترح','amber');
}
// The function that gives the customer's number is the one that came with the results of a call (20261231033000).
const customerPhone=f=>contact(f.customer_phone,'الزبون '+(f.customer||''),{tab:false});
function followupFlags(f){
 const flags=[];
 if(f.escalated)flags.push(badge('مُصعّد للإدارة','red'));
 if(f.kind==='postpone'&&f.delivery_due)flags.push(badge('تجاوز بداية الفترة','amber'));
 else if(f.due)flags.push(badge('مستحق الآن','blue'));
 return flags.join(' ')||'—';
}
// What the last call ended with, beside the state of the appointment: that column stays in view when the record is open.
const unanswered=f=>callable(f)&&f.outcome==='no_answer'?badge('لم يرد'):'';
// Phones: one card per follow-up; the whole card opens its record full screen.
const compact=()=>typeof matchMedia==='function'&&matchMedia('(max-width:760px)').matches;
function followupCards(rows,picks){
 return phoneCards(rows.map(f=>tickLine(picks,f.id,followupItem(f).title,phoneCard({action:'ops-followup',value:f.id,attrs:`data-ops-followup="${E(f.id)}"`,label:'متابعة الطلب #'+f.order_no+' · '+(f.customer||''),
  title:f.customer||'—',tag:f.kind==='postpone'?confirmedBadge(f):badge('تذكير اتصال','blue'),foot:!!f.customer_phone,
  lines:[f.customer_phone&&{html:customerPhone(f)},{html:`<bdi dir="ltr">#${E(f.order_no)}</bdi> · ${E([f.area,f.province].filter(Boolean).join('، ')||'—')} · ${E(f.captain||'بلا كابتن')}`},
   (f.kind==='postpone'?appointment(f.deliver_from,f.deliver_to):called(f.due_at))+(f.kind==='postpone'&&f.postpone_count>1?' · '+counted(f.postpone_count,'مرة','',{of:'تأجيل'}):'')],
  flags:followupFlags(f)==='—'&&!unanswered(f)?'':`<span class="record-card-flags">${followupFlags(f)==='—'?'':followupFlags(f)}${unanswered(f)}</span>`}))),'المتابعات',picks);
}
export function followupsPage(s){
 const st=ops(s).followups,res=st.result,rows=res?.rows||[],picks=s.picks?.('followups')||null;
 tasksLeft('followups',res?.counts?.postponed);
 const many=new Set(rows.map(f=>f.province).filter(Boolean)).size>1;
 const table=rows.length?`${compact()?followupCards(rows,picks):`<div class="table-scroll"><table class="ops-table"><thead><tr><th${tickCell(picks)}>${tickAll(picks)}الطلب</th><th>الزبون</th><th>الكابتن</th><th>المنطقة</th><th>السبب</th><th>فترة التوصيل</th><th>موعد الاتصال</th><th>مرات التأجيل</th><th>تنبيه</th></tr></thead>
  <tbody>${rows.map(f=>`<tr data-ops-followup="${E(f.id)}"${picks?.has(f.id)?' data-picked':''}>
   <td${tickCell(picks)}>${tick(picks,f.id,followupItem(f).title)}<button type="button" class="button text" data-action="ops-followup" data-value="${E(f.id)}" aria-label="سجل متابعة الطلب #${E(f.order_no)}"><span dir="ltr">#${E(f.order_no)}</span></button><small>${f.kind==='call'?'تذكير اتصال':'تأجيل توصيل'}</small></td>
   <td><b>${E(f.customer||'—')}</b>${f.customer_phone?`<small>${customerPhone(f)}</small>`:''}</td><td>${E(f.captain||'—')}</td><td>${followupPlace(f,many)}</td>
   <td>${E(FOLLOWUP_REASONS[f.reason]||(f.kind==='call'?'اتصال لاحق':'—'))}</td>
   <td>${f.kind==='postpone'?`<span class="ops-when">${appointment(f.deliver_from,f.deliver_to).split(/(?<= –) /).map(x=>`<span>${E(x)}</span>`).join(' ')}</span><div class="ops-confirm">${confirmedBadge(f)} ${unanswered(f)}</div>`:unanswered(f)||'—'}</td>
   <td>${E(called(f.due_at))}</td>
   <td>${f.kind==='postpone'?`<b>${N(f.postpone_count||0)}</b>`:'—'}</td><td>${followupFlags(f)}</td></tr>`).join('')}</tbody></table></div>`}${pager(st,'ops-page')}`
  :res&&!st.loading&&!st.error?empty('لا متابعات هنا','تظهر هنا الطلبات المؤجلة ومواعيد الاتصال التي سجّلها الكباتن.','','',st.filter==='postponed'?queueMark('followups','calendar-blank'):'calendar-blank'):'';
 return `<section class="panel ops-panel" aria-busy="${!!st.loading}"${said(st,rows,res?.counts?.[st.filter],'متابعة')}>${opsHead('متابعات الكباتن المفتوحة','الوقت بتوقيت دمشق. «مقترح» موعد لم يؤكده الزبون بعد.',tabs('أقسام المتابعة',FOLLOWUP_TABS,st.filter,res?.counts||unread(st),'ops-tab'),(res?rows.length:!st.error)&&compact()?tickMode(picks):'')}
  ${status(st,'المتابعات',{row:46,card:92})}${table}</section>`;
}
function eventText(v){
 const d=v.data||{},parts=[];
 if(d.deliver_from)parts.push('التوصيل '+appointment(d.deliver_from,d.deliver_to));
 if(d.remind_at)parts.push('التذكير '+called(d.remind_at));
 if(d.due_at)parts.push('الموعد '+called(d.due_at));
 if(d.minutes)parts.push(counted(d.minutes,'دقيقة'));
 if('confirmed' in d&&d.deliver_from)parts.push(d.confirmed?'مؤكد':'مقترح');
 if(d.reason&&FOLLOWUP_REASONS[d.reason])parts.push(FOLLOWUP_REASONS[d.reason]);
 if(d.outcome)parts.push(OUTCOMES[d.outcome]||d.outcome);
 if(d.next_due)parts.push('الاتصال التالي '+called(d.next_due));
 if(d.note)parts.push(d.note);
 return parts.join(' · ');
}
/** form: that of what the call ended with (console-followup-result.js), for an account that may record it. */
export function followupSheet(f,form=''){
 const events=Array.isArray(f.events)?f.events:[],calls=callable(f);
 return `<header class="sheet-head" role="presentation"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">متابعة الطلب <bdi dir="ltr">#${E(f.order_no)}</bdi></h2><p>${E(f.customer||'')} · ${E(f.captain||'')}</p></div>${button('إغلاق','close','','icon-button','x')}</header>
 <div class="sheet-body">
  ${calls?`${f.escalated?`<div class="button-row">${badge('مُصعّد للإدارة','red')}</div>`:''}${f.kind==='postpone'?postponedNote(f):callNote(f)}
  ${f.customer_phone?`<p class="call-number">${person('الزبون',f.customer||'الزبون',f.customer_phone)}</p>`:''}${form}`
  :`<div class="button-row">${badge(f.kind==='call'?'تذكير اتصال':'تأجيل توصيل','blue')}${f.kind==='postpone'?confirmedBadge(f):''}${f.escalated?badge('مُصعّد للإدارة','red'):''}</div>`}
  <dl class="transfer-facts">
   ${fact('الكابتن',E(f.captain))}${fact('المنطقة',E([f.area,f.province].filter(Boolean).join(' · ')))}
   ${fact('حالة الطلب',E(ORDER_STATUS[f.order_status]||f.order_status))}${calls?'':fact('السبب',E(FOLLOWUP_REASONS[f.reason]||''))}
   ${f.kind==='postpone'&&!calls?fact('فترة التوصيل',E(appointment(f.deliver_from,f.deliver_to)))+fact('مرات التأجيل',N(f.postpone_count||0)):''}
   ${f.kind==='call'&&calls?'':fact(f.kind==='call'?'موعد الاتصال':'تذكير الكابتن',E(called(f.due_at)))}
   ${f.first_due_at&&f.kind==='postpone'?fact('أول موعد اتُّفق عليه',E(called(f.first_due_at))):''}
   ${f.outcome?fact('آخر نتيجة',E(OUTCOMES[f.outcome]||f.outcome)):''}
  </dl>
  ${f.note?`<p class="note-pill captain wide-note">${icon('truck')}<span><b>ملاحظة الكابتن الداخلية:</b> ${E(f.note)}</span></p>`:''}
  ${f.shared_note?`<p class="note-pill admin wide-note">${icon('note-pencil')}<span><b>ملاحظة تراها المسوّقة:</b> ${E(f.shared_note)}</span></p>`:''}
  <section class="detail-block ops-events"><h3>سجل المتابعة</h3>${events.length?`<ol class="ops-timeline">${events.map(v=>`<li><b>${E(EVENTS[v.kind]||v.kind)}</b><span>${E(ACTORS[v.actor_kind]||'')} · ${E(date(v.at))}</span>${eventText(v)?`<small>${E(eventText(v))}</small>`:''}</li>`).join('')}</ol>`:'<p class="muted">لا أحداث مسجّلة بعد.</p>'}</section>
 </div><footer class="sheet-footer" role="presentation">${button('عرض الطلب','order',f.order_id,form?'secondary':'primary','package')}${button('إغلاق','close','','secondary')}</footer>`;
}

// ---- Decision requests ----
export function decisionsPage(s){
 const st=ops(s).decisions,res=st.result,rows=res?.rows||[];
 tasksLeft('decisions',res?.counts?.open);
 // A server that also changes the order lists the oldest first, and what is said of an open request is how long it waits.
 const now=ops(s).resolve===true,reply=d=>d.status==='closed'?'التفاصيل':d.status==='answered'?'رد جديد':now?'الرد':'الرد على الطلب';
 const mark=d=>now&&d.status==='open'?[waited(d),'amber']:DECISION_STATES[d.status]||['—','gray'],asked=d=>now&&d.status==='open'?'':date(d.created_at);
 const list=rows.length&&onPhone()?phoneCards(rows.map(d=>phoneCard({action:'ops-decision',value:d.id,attrs:`data-ops-decision="${E(d.id)}"`,title:`طلب #${d.order_no} · ${DECISION_REASONS[d.reason]||d.reason}`,
   tag:badge(...mark(d)),lines:[['الكابتن '+(d.captain||'—'),d.customer?'الزبون '+d.customer:''].filter(Boolean).join(' · '),d.note&&{short:d.note},d.answer&&{short:'رد الإدارة: '+d.answer}],
   side:E(asked(d)),flags:`<span class="pl-card-go">${reply(d)}</span>`})),'طلبات القرار')+pager(st,'ops-page')
  :rows.length?`<div class="list">${rows.map(d=>{const [label,tone]=mark(d);return `<article class="list-row ops-decision${now?' is-oldest':''}" data-ops-decision="${E(d.id)}">
  <span class="round-icon ${tone}">${icon('note-pencil')}</span>
  <div class="grow"><h3>طلب <bdi dir="ltr">#${E(d.order_no)}</bdi> · ${E(DECISION_REASONS[d.reason]||d.reason)} ${badge(label,tone)}</h3>
   <p>${E(['الكابتن '+(d.captain||'—'),d.customer?'الزبون '+d.customer:'',asked(d)].filter(Boolean).join(' · '))}</p>
   ${d.note?`<p class="ops-note">${E(d.note)}</p>`:''}
   ${d.answer?`<p class="ops-answer"><b>رد الإدارة:</b> ${E(d.answer)}${d.answered_by?' · '+E(d.answered_by):''}${d.answered_at?' · '+E(date(d.answered_at)):''}</p>`:''}</div>
  ${button(reply(d),'ops-decision',d.id,d.status==='open'&&!now?'primary':'secondary','arrow-left')}</article>`;}).join('')}</div>${pager(st,'ops-page')}`
  :res&&!st.loading&&!st.error?empty('لا طلبات قرار هنا','يرسل الكابتن طلب قرار عندما يحتاج رأي الإدارة في طلب قيد التوصيل.','','',st.status==='open'?queueMark('decisions','note-pencil'):'note-pencil'):'';
 return `<section class="panel ops-panel" aria-busy="${!!st.loading}"${said(st,rows,res?.counts?.[st.status],'طلب')}>${opsHead('طلبات القرار من الكباتن',now?'الأقدم أولًا.':'يصل الرد إلى الكابتن إشعارًا. «إرسال وإغلاق» ينهي الطلب.',tabs('حالة طلبات القرار',DECISION_TABS,st.status,res?{open:0,answered:0,closed:0,...res.counts}:unread(st),'ops-tab'))}
  ${status(st,'الطلبات',{row:116,head:0,card:118})}${list}</section>`;
}
// A record that ended before what was typed for it was sent. kept: that text, to be copied from its place.
const endedNote=(ended,said)=>ended?`<p class="info-note ops-ended" role="alert" tabindex="-1">${icon('info')}<span>${E(said)}</span></p>`:'';
const keptText=(ended,title)=>ended?.kept?`<section class="detail-block ops-kept"><label class="field wide"><span>${E(title)}</span><textarea rows="3" readonly>${E(ended.kept)}</textarea></label>${button('نسخ','ops-copy','','secondary','copy')}</section>`:'';
// told: what came of her own answer, for a window that stays open after it (the pass, console-pass-page.js).
export function decisionSheet(d,{ended=null,told=''}={}){
 const [label,tone]=DECISION_STATES[d.status]||['—','gray'],open=d.status!=='closed'&&!ended&&!told;
 // What ended it stands at the top, and what was typed under it.
 const answer=d.answer?`<section class="detail-block"><h3>${ended||told?'الرد الذي وصل إلى الكابتن':'الرد السابق'}</h3><p class="ops-note">${E(d.answer)}</p><small>${E([d.answered_by,date(d.answered_at)].filter(Boolean).join(' · '))}</small></section>`:'';
 const body=`<div class="sheet-body">${ended?(ended.kept===undefined?'':endedNote(ended,'رُدّ على هذا الطلب قبل إرسال ردك، فلم يُرسل.'))+answer+keptText(ended,'ردك الذي لم يُرسل'):told?`<div class="creq-done" role="status"><span class="creq-done-mark">${icon('check-circle')}</span><div><b>${E(told)}</b></div></div>`:''}${badge(label,tone)}
  <dl class="transfer-facts">${fact('الطلب','<bdi dir="ltr">#'+E(d.order_no)+'</bdi>')}${fact('الكابتن',E(d.captain))}${fact('الزبون',E(d.customer))}
   ${fact('مبلغ الطلب',d.total==null?'—':E(M(d.total)))}${fact('حالة الطلب',E(ORDER_STATUS[d.order_status]||d.order_status))}
   ${fact('السبب',E(DECISION_REASONS[d.reason]||d.reason))}${fact('وقت الطلب',E(date(d.created_at)))}</dl>
  <section class="detail-block"><h3>ما يحتاجه الكابتن</h3><p class="ops-note">${E(d.note||'—')}</p></section>
  ${ended?'':answer}
  ${open?`<label class="field wide"><span>${d.answer?'رد جديد يحل محل السابق':'رد الإدارة'}</span><textarea name="answer" rows="4" maxlength="1000" aria-describedby="ops-form-error"></textarea></label>
   <p class="info-note">${icon('shield-check')} يصل الرد إلى الكابتن إشعارًا ويظهر في الطلب لديه. «إرسال وإغلاق» يغلق الطلب فلا ينتظر ردًا آخر.</p>`:''}
  <div id="ops-form-error" class="form-error" role="alert"></div></div>`;
 const head=`<header class="sheet-head" role="presentation"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">طلب قرار · الطلب <bdi dir="ltr">#${E(d.order_no)}</bdi></h2><p>${E(DECISION_REASONS[d.reason]||'')} · ${E(d.captain||'')}</p></div>${button('إغلاق','close','','icon-button','x')}</header>`;
 if(!open)return head+body+`<footer class="sheet-footer" role="presentation">${button('عرض الطلب','order',d.order_id,'primary','package')}${button('إغلاق','close','','secondary')}</footer>`;
 return head+`<form id="ops-decision-form" data-id="${E(d.id)}" novalidate>${body}<footer class="sheet-footer" role="presentation">${button('عرض الطلب','order',d.order_id,'text','package')}
  <button type="submit" class="button secondary" value="send">${icon('check')}<span>إرسال الرد</span></button>
  <button type="submit" class="button primary" value="close">${icon('check-circle')}<span>إرسال وإغلاق</span></button></footer></form>`;
}

// ---- The captains' statements ----
// A captain closes his round by himself, once he has counted his cash (owner's decision, 29 December 2026). Its statement stands
// here to be looked at: nothing in it waits for the administration. One of before 20261231105000_captain_closes_his_round.sql has
// neither his wages nor how each order was paid.
const closedAt=r=>date(r.created_at||r.period_to);
// What he did not deliver, for the lines of the list: a part that has nothing is not named.
const roundRest=({postponed=[],returns=[]})=>[postponed.length&&counted(postponed.length,'طلب','مؤجل'),returns.length&&counted(returns.length,'طرد')+' للإرجاع'].filter(Boolean).join(' · ');
export function roundsPage(s){
 const st=ops(s).rounds,res=st.result,rows=res?.rows||[],captains=s.data?.captains||[];
 const captain=`<label class="filter-control"><span class="sr-only">الكابتن</span><select data-ops-field="captain" aria-label="الكابتن"><option value="">كل الكباتن</option>${captains.map(c=>`<option value="${E(c.id)}"${c.id===st.captain?' selected':''}>${E(c.name)}</option>`).join('')}</select>${icon('caret-down')}</label>`;
 const parts=r=>{const sn=r.snapshot||{},money=v=>E(M(v??0,sn.currency||'ل.س')),id=E(r.id);
  return {id,sn,rest:roundRest(sn),done:(sn.delivered||[]).length,wages:sn.wages?money(sn.wages.total):'',closing:money(sn.money?.closing),name:`كشف الجولة #${r.round_no} للكابتن ${r.captain||'—'}`};};
 const list=rows.length&&onPhone()?phoneCards(rows.map(r=>{const x=parts(r);return phoneCard({action:'ops-round',value:r.id,attrs:`data-ops-round="${x.id}"`,label:x.name,title:r.captain||'—',
   tag:`<span class="round-no">الجولة <bdi dir="ltr">#${E(r.round_no)}</bdi></span>`,lines:['أُغلقت '+closedAt(r),{html:E(counted(x.done,'طلب','مسلّم'))+(x.wages?' · أجوره '+x.wages:'')}],amount:x.closing,side:'العهدة عند الإغلاق'});}),'كشوف الجولات')+pager(st,'ops-page')
  :rows.length?`<div class="table-scroll"><table class="rounds-table"><thead><tr><th>الجولة</th><th>الكابتن</th><th>أُغلقت</th><th>الطلبات المسلّمة</th><th>أجوره</th><th>العهدة عند الإغلاق</th></tr></thead>
  <tbody>${rows.map(r=>{const x=parts(r);return `<tr data-ops-round="${x.id}">
   <td><button type="button" class="button text" data-action="ops-round" data-value="${x.id}" aria-label="${E(x.name)}"><span dir="ltr">#${E(r.round_no)}</span></button></td>
   <td><b>${E(r.captain||'—')}</b></td><td>${E(closedAt(r)).replace(/ (?!\d\d:\d\d$)/g,'&nbsp;')}</td><td>${E(counted(x.done,'طلب'))}${x.rest?`<small>${E(x.rest)}</small>`:''}</td><td>${x.wages||'—'}</td><td><b class="amount">${x.closing}</b></td></tr>`;}).join('')}</tbody></table></div>${pager(st,'ops-page')}`
  :res&&!st.loading&&!st.error?noRows({filtered:!!st.captain,clear:clearButton('ops-clear'),title:'لا كشوف بعد',text:'عندما يغلق كابتن جولته من تطبيقه يظهر كشفها هنا.',icon:'file-text'}):'';
 return `<section class="panel ops-panel" aria-busy="${!!st.loading}"${said(st,rows,null,'كشف')}>${opsHead('كشوف الجولات','','',onPhone()?phoneFilters('round-filters',captain,{active:st.captain?1:0,clear:clearFilters('ops-clear')}):'',captain)}
  ${status(st,'الكشوف',{row:58,card:124})}${list}</section>`;
}
/** The movement of his custody during the round, in the words of his own app (roundMoneyRows, apps/captain/src/domain/operations34.ts):
    signed, so that the lines add up to the closing. The beginning always stands and a line without a movement does not; what a
    later server adds is told as «حركات أخرى», never left out of the sum. */
export function roundMoney(m={}){
 const cents=v=>Math.round((Number(v)||0)*100),deposits=cents(m.invest_deposits);
 const lines=[['رصيد بداية الجولة',m.opening],['تحصيل الطلبات',m.collections],[deposits<0?'تصحيح إيداعات المحفظة':'إيداعات المحفظة المستلمة',m.invest_deposits],['استلم من كباتن',m.peer_in],['فروق التبديل',m.exchange_cash],
  ['خدمات الاتصالات',m.telecom],['طلبات قبض دفعها',m.pickups,-1],['تسديدات ومصاريف معتمدة',m.payments,-1],['سلّم لكباتن',m.peer_out,-1],['أجور طلبات مدفوعة من الرصيد',m.wallet_fees,-1],['أجور توصيل الجوائز',m.reward_delivery_fees,-1],
  ['أجور التبديل',m.exchange_fees,-1],['حافز التوصيل الشهري',m.incentives,-1],['تسويات ومرتجعات',m.adjustments]].map(([label,v,sign=1])=>[label,cents(v)*sign]);
 const rest=cents(m.closing)-lines.reduce((sum,[,v])=>sum+v,0);
 return [...lines,['حركات أخرى',rest]].filter(([,v],i)=>!i||v).map(([label,v])=>[label,v/100]);
}
// What his wages are made of, line by line where it was not the orders alone.
const WAGES=[['orders','توصيل الطلبات'],['pickups','طلبات القبض'],['gifts','توصيل الجوائز'],['exchanges','التبديل'],['incentives','حافز التوصيل الشهري']];
// Six orders stand open in the statement; a longer list opens when it is asked for.
const ROUND_OPEN=6;
/** can: this account may receive his payment. said: what was just received. stale: the balance could not be read again after it. */
export function roundSheet(r,{can=false,said='',stale=false}={}){
 const sn=r.snapshot||{},cur=sn.currency||'ل.س',money=v=>E(M(v??0,cur)),moved=v=>E(change(v??0,cur)),paid=Number(r.paid_since)||0;
 const wages=sn.wages?WAGES.filter(([k])=>Number(sn.wages[k])):[],order=o=>`<b><bdi dir="ltr">#${E(o.order_no)}</bdi> · ${E(o.customer||'')}</b>`;
 const list=(title,rows,line)=>rows?.length?`<details class="detail-block round-list"${rows.length>ROUND_OPEN?'':' open'}><summary><h3>${E(title)} <small>${N(rows.length)}</small></h3>${icon('caret-down')}</summary>${rows.map(line).join('')}</details>`:'';
 const lists=list('الطلبات المسلّمة',sn.delivered,o=>`<div class="line-item"><div>${order(o)}<small>${E([date(o.at),PAID_BY[o.method],Number(o.fee)>0&&'أجرته '+M(o.fee,cur)].filter(Boolean).join(' · '))}</small></div><strong>${Number(o.amount)<0?moved(o.amount):money(o.amount)}</strong></div>`)
  +list('الطلبات المؤجلة',sn.postponed,o=>`<div class="line-item"><div>${order(o)}<small>${E(appointment(o.deliver_from,o.deliver_to))}</small></div>${o.confirmed?badge('مؤكد','green'):badge('مقترح','amber')}</div>`)
  +list('طرود يعيدها',sn.returns,o=>`<div class="line-item"><div>${order(o)}<small>${E(ORDER_STATUS[o.status]||o.status)} · ${E(date(o.at))}</small></div><b>${counted(o.pieces||0,'قطعة')}</b></div>`);
 // The money first: what is with him now, and what was just received of it.
 return `<header class="sheet-head" role="presentation"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">كشف الجولة <bdi dir="ltr">#${E(r.round_no)}</bdi> · ${E(r.captain||'')}</h2><p>أُغلقت ${E(closedAt(r))}</p></div>${button('إغلاق','close','','icon-button','x')}</header>
 <div class="sheet-body"><section class="detail-block round-money">${said?`<p class="round-said" role="status" tabindex="-1">${icon('check-circle')}<span>${E(said)}</span></p>`:''}
  ${stale?`<p>تعذّر تحديث رصيد الكابتن.</p>${button('إعادة المحاولة','ops-round-read',r.id,'secondary','clock-counter-clockwise')}`:`<div class="round-owes"><span>عهدة الكابتن الآن</span><strong>${money(r.custody_now)}</strong></div>`}</section>
  <dl class="transfer-facts round-facts">${fact('بدأت',E(date(r.period_from)))}${fact('الطلبات المسلّمة',E(counted((sn.delivered||[]).length,'طلب')))}${sn.wages?fact('أجور توصيله',money(sn.wages.total)):''}${!stale&&paid?fact('دفعات استُلمت بعد الإغلاق',money(paid)):''}</dl>
  <section class="detail-block ops-money"><h3>حركة العهدة خلال الجولة</h3>${roundMoney(sn.money).map(([label,v],i)=>`<div class="line-item"><span>${E(label)}</span><b>${i?moved(v):money(v)}</b></div>`).join('')}
   <div class="line-item total"><b>العهدة عند الإغلاق</b><strong>${money(sn.money?.closing)}</strong></div></section>
  ${wages.some(([k])=>k!=='orders')?`<section class="detail-block"><h3>أجور توصيله</h3>${wages.map(([k,label])=>`<div class="line-item"><span>${label}</span><b>${money(sn.wages[k])}</b></div>`).join('')}</section>`:''}
  ${lists||'<p class="muted round-none">لا طلبات في هذه الجولة.</p>'}
  <p class="info-note">${icon('info')}<span>أغلق الكابتن جولته بنفسه. الكشف للاطلاع، ولا يحتاج أي إجراء.</span></p></div>
 ${recordBar({next:can&&!stale&&Number(r.custody_now)>0?button('استلام الدفعة','ops-round-pay',r.id,'secondary','wallet'):''}).footer}`;
}
// Which captain app build each captain's devices run (captain_report_app, from 3.7.0). A device is behind when its
// official build is older than the published release; captains with no report have not opened 3.7.0 or later yet.
const officialLatest=(st)=>Number(st.latest?.versionCode)||0;
export function versionState(captain,latest){
 const official=(captain.devices||[]).filter(d=>d.channel==='production');
 if(!captain.devices?.length)return 'silent';
 if(latest&&official.length&&official.every(d=>Number(d.version_code)<latest))return 'behind';
 return 'current';
}
export function versionsPage(s){
 const st=ops(s).versions,rows=st.result?.rows||[],latest=officialLatest(st);
 const counts=rows.length?{all:rows.length,behind:rows.filter(c=>versionState(c,latest)==='behind').length,silent:rows.filter(c=>versionState(c,latest)==='silent').length}:unread(st);
 const shown=st.filter==='all'?rows:rows.filter(c=>versionState(c,latest)===st.filter);
 const device=d=>{const old=d.channel==='production'&&latest&&Number(d.version_code)<latest;
  return `<li class="ops-device"><b><bdi dir="ltr">${E(d.app_version)}</bdi></b> ${badge(CHANNELS[d.channel]||d.channel,d.channel==='production'?(old?'amber':'green'):'blue')}
   <span>${E([d.model,d.platform==='android'&&d.os_version?'Android '+d.os_version:d.os_version].filter(Boolean).join(' · ')||'جهاز')}</span>
   <span class="muted">آخر فتح ${E(date(d.last_seen_at))}</span></li>`;};
 // One line for each device: its version, its channel, what it is and when it was last seen.
 const deviceLine=d=>({html:`<b><bdi dir="ltr">${E(d.app_version)}</bdi></b> · ${d.channel==='production'?'':E(CHANNELS[d.channel]||d.channel)+' · '}<bdi>${E(d.model||'جهاز')}</bdi>${d.os_version?` · <bdi>${E((d.platform==='android'?'Android ':'')+d.os_version)}</bdi>`:''} · آخر فتح ${E(date(d.last_seen_at))}`});
 const list=shown.length&&onPhone()?phoneCards(shown.map(c=>{const state=versionState(c,latest);return phoneCard({attrs:`data-version-captain="${E(c.captain_id)}"`,title:c.name,
   tag:state==='behind'?badge('يحتاج تحديثًا','amber'):state==='silent'?badge('لم يُبلّغ بعد','gray'):badge('محدّث','green'),lines:c.devices.length?c.devices.map(deviceLine):['لم يفتح الكابتن إصدارًا يُبلّغ عن نفسه بعد (3.7.0 أو أحدث).'],
   flags:c.active?'':badge('موقوف','gray')});}),'إصدارات الكباتن')
  :shown.length?`<div class="list">${shown.map(c=>{const state=versionState(c,latest);
  const [label,tone]=state==='behind'?['يحتاج تحديثًا','amber']:state==='silent'?['لم يُبلّغ بعد','gray']:['محدّث','green'];
  return `<article class="list-row ops-version" data-version-captain="${E(c.captain_id)}">
   <span class="round-icon ${tone}">${icon(state==='current'?'check-circle':state==='behind'?'download-simple':'circle')}</span>
   <div class="grow"><h3>${E(c.name)} ${badge(label,tone)}${c.active?'':' '+badge('موقوف','gray')}</h3>
    ${c.devices.length?`<ul class="ops-devices">${c.devices.map(device).join('')}</ul>`:'<p>لم يفتح الكابتن إصدارًا يُبلّغ عن نفسه بعد (3.7.0 أو أحدث).</p>'}</div></article>`;}).join('')}</div>`
  :st.result&&!st.loading&&!st.error?empty(st.filter==='all'?'لا كباتن بعد':'لا كباتن هنا','يظهر كل كابتن مع أجهزته وإصدار التطبيق على كل جهاز.','','','download-simple'):'';
 const head=latest?`آخر إصدار منشور: ${st.latest.versionName}. يُعدّ الجهاز متأخرًا إذا كان إصداره الرسمي أقدم منه.`:'يُبلّغ التطبيق عن إصداره عند فتحه وعند العودة إليه.';
 return `<section class="panel ops-panel" aria-busy="${!!st.loading}">${opsHead('إصدارات تطبيق الكابتن',head,tabs('أقسام الإصدارات',VERSION_TABS,st.filter,counts,'ops-tab'))}${onPhone()&&latest?foldNote(head):''}
  ${status(st,'الإصدارات',{row:84,head:0,card:69})}${list}</section>`;
}

// ---- Controller: reads, actions and forms. The console passes what it owns (state, sheet, session checks). ----
// The published captain release, from the same feed the app updates from; none when the feed cannot be read.
async function latestCaptainRelease(){
 try{
  const res=await fetch('/downloads/latest.json',{cache:'no-store'});
  const r=res.ok?(await res.json())?.apps?.captain:null;
  return r&&Number.isSafeInteger(r.versionCode)&&typeof r.versionName==='string'?{versionCode:r.versionCode,versionName:r.versionName}:null;
 }catch{return null;}
}
export function captainOps(ctx){
 const {learn,loadSummary}=ctx.summary??captainSummary(ctx);
 const {state,backend,sheet}=ctx,reads={followups:0,decisions:0,rounds:0,versions:0};
 const slice=route=>state.captainOps[route];
 const paint=route=>{
  if(state.route!==route)return;
  const active=document.activeElement,key=active?.closest?.('#page')&&active.dataset?.action?[active.dataset.action,active.dataset.value]:null;
  ctx.render();
  if(key)document.querySelector(`#page [data-action="${key[0]}"][data-value="${CSS.escape(key[1]||'')}"]`)?.focus({preventScroll:true});
 };
 async function load(route){
  if(!OPS_ROUTES.includes(route)||!state.user)return;
  const st=slice(route),read=++reads[route],session=ctx.session();
  st.loading=true;st.error='';ctx.reading?.(route);paint(route);
  try{
   if(route==='versions'){
    const [rows,feed]=await Promise.all([backend.appVersions(),latestCaptainRelease()]);
    if(!Array.isArray(rows))throw Error('تعذّر قراءة الإصدارات. يلزم تحديث الصفحة بعد قليل.');
    if(read===reads[route]&&session===ctx.session()){st.result={rows};st.latest=feed;}
    return;
   }
   const result=route==='followups'?await backend.followups(st.filter,st.offset)
    :route==='decisions'?await decisionPage(st):await backend.rounds(st.captain||null,'all',st.offset);
   if(!result||Array.isArray(result)||!Array.isArray(result.rows))throw Error('تعذّر قراءة القائمة. يلزم تحديث الصفحة بعد قليل.');
   // Its last rows were answered meanwhile: the page before it.
   if(route==='decisions'&&st.offset&&!result.rows.length&&read===reads[route]&&session===ctx.session()){st.offset-=OPS_PAGE;return load(route);}
   if(read===reads[route]&&session===ctx.session()){st.result=result;if(route==='followups')learn(result);}
  }catch(e){if(read===reads[route]&&session===ctx.session())st.error=arabicError(e,'تعذّر التحميل.');}
  finally{if(read===reads[route]&&session===ctx.session()){st.loading=false;paint(route);}}
 }
 /** A page of the requests, for the list and for its live reading: the oldest first, each page after the last row of the one before
     it (`after`, by page). A server without that order answers as it did, the newest first. */
 async function decisionPage(st){
  const ops=state.captainOps;
  if(ops.resolve!==false){
   try{const page=await backend.decisionList(st.status,st.offset?st.after[st.offset/OPS_PAGE-1]??null:null,OPS_PAGE);if(typeof page?.more==='boolean'){ops.resolve=true;return page;}}
   catch(e){if(!missingFunction(e))throw e;}
   ops.resolve=false;
  }
  return backend.decisions(st.status,st.offset);
 }
 const row=(route,id)=>slice(route).result?.rows?.find(x=>x.id===id);
 function setFilter(route,value){
  const st=slice(route);
  if(route==='followups'||route==='versions')st.filter=value;else st.status=value;
  st.offset=0;st.result=null;void load(route);
 }
 // The open record follows its row: read with the list while the section is live (console-live-view.js).
 function follow(kind,route,data,draw,painted){
  ctx.live?.().record(kind,data.id,{section:route,listed:true,data,html:draw(data),
   read:async()=>{const now=ctx.live().row(route,data.id);return now?{data:now,html:draw(now),painted:painted&&(()=>painted(now))}:{gone:true};}});
 }
 function openFollowup(id){
  const f=row('followups',id);if(!f)return;
  attempt=null;(ctx.openRecord||ctx.openSheet)(callSheet(f),{kind:'followup',id:f.id});followCall(f);
 }

 // «ما بقي قبل نهاية اليوم» holds both lists itself, and they open there as records: beside it on a desk. Another one takes the
 // place of the one that is open.
 const show=(html,record,next=false)=>ctx.beside?.()?(next?ctx.replaceRecord:ctx.openRecord)(html,record):ctx.openSheet(html,record);
 // deciding: the request that is open in the reply of a server without admin_decision_resolve, as she sees it.
 let deciding=null;
 function oldDecision(d,options){deciding=d;show(decisionSheet(d,options),{kind:'decision',id:d.id});if(!options&&state.route==='decisions'&&row('decisions',d.id))follow('decision','decisions',d,decisionSheet,now=>{deciding=now;});}
 // The question and its reply, whatever opens it: the list, the evening, the pass, an address or the assistant.
 const reply=decisionReply({ctx,old:oldDecision,written(d,changed){
  if(state.route==='decisions')void load('decisions');else ctx.again?.();
  void loadSummary();if(changed)void ctx.readOrder(d.order_id,{saved:true,open:false});
 }});
 const showDecision=(d,options)=>options?.told?oldDecision(d,options):reply.show(d,options);
 function openDecision(id){const d=row('decisions',id);if(d)showDecision(d);else if(state.captainOps.resolve)return reply.byId(id);}
 // As the server has it now: where it stood, then where it may have gone. null: nowhere.
 async function readDecision(d){
  if(state.captainOps.resolve!==false){
   try{const now=await reply.read(d.id);if(now||state.captainOps.resolve)return now;}catch(e){if(!missingFunction(e))throw e;state.captainOps.resolve=false;}
  }
  for(const status of new Set([d.status,'answered','closed','open']))for(let offset=0;;offset+=OPS_PAGE){
   const rows=(await backend.decisions(status,offset))?.rows||[],now=rows.find(x=>x.id===d.id);
   // Its lists have what its detail does not know: a server without the reply that changes the order.
   if(now){state.captainOps.resolve=false;return now;}if(rows.length<OPS_PAGE)break;
  }
  return null;
 }
 // ---- A captain's statement, and his payment inside it ----
 // at: the round whose statement is open.
 let at=null;
 function openRound(id){const r=row('rounds',id);if(r)showRound(r);}
 function showRound(r,{said='',stale=false}={}){
  at=r;ctx.openRecord(roundSheet(r,{can:!!ctx.canReceive?.(),said,stale}),{kind:'round',id:r.id});
  if(said)sheet.querySelector('.round-said')?.focus({preventScroll:true});
 }
 async function readRound(r){
  for(let offset=0;;offset+=OPS_PAGE){
   const rows=(await backend.rounds(r.captain_id,'all',offset))?.rows||[],now=rows.find(x=>x.id===r.id);
   if(now||rows.length<OPS_PAGE)return now||null;
  }
 }
 // The statement after a payment (its amount) or a new read: his balance as the server has it now.
 async function roundAgain(r,paid=null){
  const session=ctx.session(),said=paid===null?'':`سُجّل استلام ${M(paid,r.snapshot?.currency||'ل.س')} من الكابتن ${r.captain||''}.`;
  let now=null;
  try{now=await readRound(r);}catch{/* said in the statement, with the way to try again */}
  if(session!==ctx.session())return;
  if(sheet.open&&at?.id===r.id)showRound(now||r,{said,stale:!now});else if(said)ctx.notify(said);
  void load('rounds');
 }

 // A follow-up by its id, from a link or after a reload. The server lists them by filter only, and these two hold every open one:
 // the list turns to the page it stands on.
 // A request for a decision and a captain's statement are found the same way.
 const LISTS={
  followups:{key:'filter',values:['postponed','calls'],read:(filter,offset)=>backend.followups(filter,offset),open:openFollowup},
  decisions:{key:'status',values:['open','answered','closed'],read:(status,offset)=>backend.decisions(status,offset),open:openDecision},
  rounds:{key:'captain',values:[''],read:(captain,offset)=>backend.rounds(null,'all',offset),open:openRound},
 };
 /** A decision of the evening page, which has read it itself. stale: it ended meanwhile, so what the server has now is opened. */
 async function openRow(r,{stale=false}={}){
  const session=ctx.session(),drawn=ctx.drawing();let now=r;
  if(stale){
   now=await readDecision({...r,status:'answered'});
   // What was opened, or left, meanwhile is what she wants to see.
   if(session!==ctx.session()||!ctx.beside()||drawn!==ctx.drawing())return;
   if(!now){ctx.notify('لم يعد هذا السجل في القائمة. يلزم تحديث الصفحة.',{kind:'info'});return;}
  }
  showDecision(now);
 }
 async function openById(id,route='followups'){
  if(route==='decisions'&&state.captainOps.resolve!==false){
   try{const now=await reply.read(id);if(state.captainOps.resolve){if(now)showDecision(now);return !!now;}}catch(e){if(!missingFunction(e))throw e;state.captainOps.resolve=false;}
  }
  const st=slice(route),{key,values,read,open}=LISTS[route],session=ctx.session();
  if(!row(route,id))search:for(const value of values)for(let offset=0;;offset+=OPS_PAGE){
   const result=await read(value,offset),rows=result?.rows||[];if(session!==ctx.session())return true;
   if(rows.some(x=>x.id===id)){++reads[route];Object.assign(st,{[key]:value,offset,result,loading:false,error:''});if(route==='followups')learn(result);paint(route);break search;}
   if(rows.length<OPS_PAGE)break;
  }
  if(!row(route,id))return false;
  open(id);return true;
 }

 // ---- What a call to the customer ended with: from the record of a follow-up, or beside the appointment on the order's page ----
 // attempt: a press whose answer was lost. The same press is the same request, so the server writes it once.
 // shown: the follow-up the open record was drawn from, which its list may no longer hold.
 // called: the one behind the form of the order's page, and that form, which this file puts there itself.
 let attempt=null,shown=null,called=null,asked=-1;
 // Nothing of a session is left for the next account: neither who was called nor what was typed about them.
 function reset(){reply.reset();attempt=shown=called=at=deciding=null;asked=-1;}
 const canCall=()=>!!ctx.canEdit?.('followups')&&state.captainOps.results!==false;
 const answerable=f=>callable(f)&&(f.status||'open')==='open'&&canCall();
 const callSheet=f=>followupSheet(f,answerable(f)?resultForm(f):'');
 const onOrder=form=>form.dataset.callPlace==='order';
 const followupOf=form=>{const id=form.dataset.callResult,kept=onOrder(form)?called?.f:row('followups',id)||shown;return kept?.id===id?kept:null;};
 const formIn=()=>sheet.querySelector('[data-call-result]');
 // Whether this very form's place is still what is open: another record may have been opened while its answer was on the way.
 const stands=(form,id=form.dataset.callResult)=>{const now=sheet.open&&formIn();return !!now&&now.dataset.callResult===id&&onOrder(now)===onOrder(form);};
 // The record brought to a newer version by itself: a press whose answer was lost is behind it, so the next one is a new
 // request, and what was said of the lost one goes.
 function moved(f){
  shown=f;
  if(attempt?.id!==f.id||!(Number(f.version)>attempt.version))return;
  attempt=null;const form=formIn();if(form?.dataset.callResult===f.id)form.querySelector('.form-error').textContent='';
 }
 const followCall=f=>{shown=f;follow('followup','followups',f,callSheet,moved);};
 // The form again with other choices, or with the follow-up as it is now: what was typed goes on in it.
 function redrawForm(form,f,options){
  const next=document.createElement('template');next.innerHTML=resultForm(f,{place:form.dataset.callPlace,...options});
  const node=next.content.firstElementChild,typed=ctx.leaveGuard.dirty(form);
  form.replaceWith(node);typeInto(node,typedIn(form),f);if(typed)ctx.leaveGuard.typed(node);
  return node;
 }
 // The record with the follow-up as it is now, where it stands: its header, and the place being read, stay.
 function redrawRecord(f){
  const next=document.createElement('template');next.innerHTML=callSheet(f);
  sheet.querySelector(':scope>.sheet-body').replaceWith(next.content.querySelector('.sheet-body'));
  sheet.querySelector(':scope>.sheet-footer').replaceWith(next.content.querySelector('.sheet-footer'));
 }
 /** After every drawing of a postponed order: the results of a call to its customer, for who may record them. */
 function orderResult(o){
  const note=sheet.querySelector('.order-answer>.postponed-note'),old=formIn(),p=o?.postponed;
  if(!note||!p||!canCall()||!state.captainOps.results){
   old?.remove();
   // Only a list of follow-ups tells whether the server has it: asked once in a session, by who may record a result.
   if(note&&p&&canCall()&&asked!==ctx.session()){asked=ctx.session();backend.followups('postponed',0).then(r=>{learn(r);if(asked===ctx.session()&&note.isConnected)orderResult(o);}).catch(()=>{asked=-1;});}
   return;
  }
  const f={...p,kind:'postpone',due_at:p.remind_at,order_id:o.id,order_no:o.order_no},html=resultForm(f,{place:'order'}),kept=called?.id===f.id&&called.order===o.id?called:null;
  if(!kept||Number(f.version)>attempt?.version)attempt=null;
  // The page of the order was drawn again around it: the same form goes back, or the new one takes what was typed.
  let node=kept?.node;
  if(!node||kept.html!==html||!node.isConnected&&!ctx.leaveGuard.dirty(node)){
   const next=document.createElement('template');next.innerHTML=html;node=next.content.firstElementChild;
   if(kept?.node&&ctx.leaveGuard.dirty(kept.node)){typeInto(node,typedIn(kept.node),f);ctx.leaveGuard.typed(node);}
  }
  called={id:f.id,order:o.id,f,html,node};
  if(old!==node)old?.remove();
  // Under the first card: who is called and what is ordered stay on the first screen, and the result follows the call.
  const card=sheet.querySelector('.order-sheet>.order-first');
  if(card.nextElementSibling!==node)card.after(node);
 }
 // The next row of the list, for the next call. A row that left the list stays where it is until the list is refreshed.
 const opener=node=>node.matches('[data-action="ops-followup"]')?node:node.querySelector('[data-action="ops-followup"]');
 function nextOpener(id){
  const rows=[...document.querySelectorAll('#page [data-ops-followup]')],at=rows.findIndex(x=>x.dataset.opsFollowup===id);
  return at<0?null:opener(rows.slice(at+1).find(x=>!x.classList.contains('live-gone'))||rows[at]);
 }
 async function goOn(was,now){
  const beside=sheet.classList.contains('docked'),next=nextOpener(was.id)||(beside?sheet.querySelector('#sheet-title'):null);
  shown=now;
  if(beside){
   if(now.id===was.id){redrawRecord(now);ctx.live?.().record('followup',was.id,null);}
   else ctx.replaceRecord(callSheet(now),{kind:'followup',id:now.id});
  }else{ctx.returnTo(next);await ctx.closeSheet();}
  next?.focus({preventScroll:true});next?.scrollIntoView({block:'nearest',behavior:'instant'});
  await ctx.live?.().changed('followups',was.id,now.id===was.id&&now.status==='open'?now:null);
  // Followed on while it is still a row of this list; one that left it, by this very result, brings no notice over it.
  const here=row('followups',now.id);
  if(beside&&here&&ctx.live().row('followups',now.id)&&formIn()?.dataset.callResult===now.id)followCall(here);
 }
 // The follow-up as the server has it now: on the page of the list that is open, then wherever it moved to.
 async function readAgain(id){
  const st=slice('followups');
  for(const [filter,offset] of [[st.filter,st.offset],['postponed',0],['calls',0]]){
   const found=(await backend.followups(filter,offset))?.rows?.find(x=>x.id===id);if(found)return found;
  }
  return null;
 }
 // Said beside the buttons. The one that was pressed may be gone, or locked for good: the keyboard goes on from the first
 // result, or from what was said (never from the note, which would open a phone's keyboard).
 function tell(form,message){
  const box=form.querySelector('.form-error');tellForm(box,message);
  if(form.contains(document.activeElement))return;
  const next=form.querySelector('.call-answers button:not(:disabled)');if(!next)box.tabIndex=-1;
  (next||box).focus({preventScroll:true});
 }
 function closeForm(form,f,message){
  // The record says it itself: the list brings no notice of the same thing over it.
  if(!onOrder(form))ctx.live?.().record('followup',f.id,null);
  tell(redrawForm(form,f,{closed:true}),message);
 }
 async function refused(form,f,kind,e,session){
  const why=refusal(e),stay=()=>session===ctx.session()&&stands(form);
  if(missingFunction(e)){
   state.captainOps.results=false;ctx.leaveGuard.saved(form);
   if(onOrder(form))form.remove();else redrawRecord(f);
   return;
  }
  if(why==='over'){const next=redrawForm(form,f,{over:true});openNew(next,true,f);return tell(next,'انتهت فترة التوصيل: يلزم موعد جديد.');}
  if(why==='begun')return tell(redrawForm(form,f,{begun:true}),'بدأت فترة التوصيل: تُسجَّل النتيجة دون موعد اتصال، أو بموعد جديد.');
  if(why==='closed'){
   closeForm(form,f,String(e.message).split('؛')[0]+'. لا يمكن تسجيل نتيجة عليها الآن.');
   if(state.route==='followups')void ctx.live?.().changed('followups',f.id,null);
   return;
  }
  if(why!=='changed')return tell(form,unknownOutcome(e)?'لم يصل جواب الخادم. الضغط على النتيجة نفسها من جديد لا يسجّلها مرتين.':arabicError(e,'تعذّر تسجيل النتيجة. يمكن إعادة المحاولة.',{write:true}));
  // Someone else was first: the follow-up as it is now, and what was typed goes on over it.
  const typed=ctx.leaveGuard.dirty(form),message=`تغيّرت المتابعة على جهاز آخر. هذه آخر نسخة${typed?'، وما كُتب باقٍ':''}: يلزم اختيار النتيجة من جديد.`;
  if(onOrder(form)){await ctx.readOrder(f.order_id);if(stay())tell(formIn(),message);return;}
  let now;
  try{now=await readAgain(f.id);}catch(error){if(stay())tell(form,'تغيّرت المتابعة على جهاز آخر. '+arabicError(error,'تعذّرت قراءة آخر نسخة. يمكن إعادة المحاولة.'));return;}
  if(!stay())return;
  if(!now){closeForm(form,f,'أُغلقت هذه المتابعة. لا يمكن تسجيل نتيجة عليها الآن.');void ctx.live?.().changed('followups',f.id,null);return;}
  const values=typedIn(form);redrawRecord(now);
  const next=formIn();if(next){typeInto(next,values,now);if(typed)ctx.leaveGuard.typed(next);tell(next,message);}
  followCall(now);void ctx.live?.().changed('followups',now.id,now);
 }
 async function result(button,kind){
  const form=button.closest('[data-call-result]'),f=form&&followupOf(form);
  if(!canCall()||ctx.held())return;
  if(!f)return tell(form,'لم تعد هذه المتابعة في القائمة. يلزم فتحها من جديد.');
  const values=typedIn(form),{args,wrong}=resultArgs(kind,values,f),box=form.querySelector('.form-error'),session=ctx.session();
  // The time of the next call stands behind the new appointment while that is open.
  if(wrong&&kind!=='rescheduled')openNew(form,false,f);
  box.textContent='';showFieldErrors(form,Object.entries(wrong||{}).map(([name,message])=>[form.elements[name],message]));
  if(wrong)return;
  const sign=JSON.stringify([f.id,kind,values]),version=Number(form.dataset.version);
  if(attempt?.sign!==sign)attempt={sign,id:f.id,version,args,request:crypto.randomUUID()};
  const sent=attempt;
  const free=working(button,'جارٍ الحفظ…'),controls=[...form.querySelectorAll('button,textarea,input,select')].filter(c=>!c.disabled);
  const unlock=()=>{controls.forEach(c=>c.disabled=false);form.removeAttribute('aria-busy');free();};
  ctx.setBusy(true);form.setAttribute('aria-busy','true');controls.forEach(c=>c.disabled=true);
  let now,failed;
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session())return;
   now=await backend.followupResult({id:f.id,version:sent.version},kind,sent.request,sent.args);
  }catch(e){failed=e;}
  finally{ctx.setBusy(false);unlock();}
  if(session!==ctx.session())return;
  if(attempt===sent&&(!failed||!unknownOutcome(failed)))attempt=null;
  if(failed){
   if(stands(form))await refused(form,f,kind,failed,session);
   // The record it belongs to is no longer open: said with its number, for the open one is another customer's.
   else ctx.notify(`نتيجة الطلب #${f.order_no}: `+(unknownOutcome(failed)?'لم يصل جواب الخادم. يلزم فتحه للتأكد من تسجيلها.':arabicError(failed,'تعذّر تسجيلها. يمكن إعادة المحاولة.',{write:true})),{kind:'error'});
   return;
  }
  ctx.leaveGuard.saved(form);ctx.notify(resultSaid(kind,f,now));
  if(onOrder(form)){
   const here=stands(form);if(here)called=null;
   await ctx.readOrder(f.order_id,{saved:true,open:here});
   if(here&&session===ctx.session()&&stands(form,now.id))standOnNote();
   if(state.route==='followups')await ctx.live?.().changed('followups',f.id,now.status==='open'?now:null);
  }
  else if(stands(form))await goOn(f,now);
  else if(state.route==='followups')await ctx.live?.().changed('followups',f.id,now.id===f.id&&now.status==='open'?now:null);
  void loadSummary();
 }
 function standOnNote(){const note=sheet.querySelector('.order-answer>.postponed-note');if(note){note.tabIndex=-1;note.focus({preventScroll:true});note.scrollIntoView({block:'nearest',behavior:'instant'});}}
 async function click(a,v,b){
  const route=state.route;
  if(await reply.click(a,v,b))return;
  if(a==='ops-appointment'){choose(b.closest('form'),v);return;}
  if(a==='ops-result'){
   const form=b.closest('form');
   if(v!=='rescheduled')return result(b,v);
   const open=form.querySelector('.call-new').hidden,f=followupOf(form);if(!f)return result(b,v);
   openNew(form,open,f);
   if(open)form.querySelector('.call-new').scrollIntoView({block:'nearest',behavior:'instant'});
   return;
  }
  if(a==='ops-open'){const [target,filter]=v.split(':');const st=slice(target);if(target==='followups')st.filter=filter;else st.status=filter;st.offset=0;st.result=null;ctx.navigate(target);return;}
  if(a==='ops-refresh'){void load(route);return;}
  if(a==='ops-tab'&&route==='versions'){slice(route).filter=v;paint(route);return;}
  if(a==='ops-tab'){setFilter(route,v);return;}
  if(a==='ops-clear'){const st=slice('rounds');st.captain='';st.offset=0;st.result=null;void load('rounds');return;}
  if(a==='ops-page'){const st=slice(route);if(route==='decisions'&&v==='next')st.after[st.offset/OPS_PAGE]=st.result.rows.at(-1).id;st.offset=Math.max(0,st.offset+(v==='next'?OPS_PAGE:-OPS_PAGE));void load(route);return;}
  if(a==='ops-followup'){openFollowup(v);return;}
  if(a==='ops-decision')return openDecision(v);
  if(a==='ops-round'){openRound(v);return;}
  if(a==='ops-round-read'){if(at)await withBusy(b,()=>roundAgain(at),'جارٍ التحميل…');return;}
  if(a==='ops-round-pay'&&at){await ctx.receive(at,b);return;}
  if(a==='ops-copy'){
   const text=sheet.querySelector('.ops-kept textarea');
   try{await navigator.clipboard.writeText(text.value);ctx.notify('نُسخ النص.');}catch{text.focus();text.select();ctx.notify('النص محدد، ويلزم نسخه يدويًا.',{kind:'info'});}
  }
 }
 async function save(form,run,done,control=form.querySelector('[type=submit]'),after=null){
  if(ctx.isBusy())return;
  const error=form.querySelector('#ops-form-error'),controls=[...form.querySelectorAll('textarea,button[type=submit]')].filter(c=>!c.disabled);
  const session=ctx.session();
  const free=working(control,'جارٍ الإرسال…');
  ctx.setBusy(true);error.textContent='';form.setAttribute('aria-busy','true');controls.forEach(c=>c.disabled=true);
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session())return;
   await run();
   if(session!==ctx.session())return;
   ctx.setBusy(false);ctx.setDirty(false);if(!after||after()===false){await ctx.closeSheet();ctx.notify(done);}
   void load(state.route);void loadSummary();
  }catch(e){
   if(session===ctx.session()&&form.isConnected){error.textContent=arabicError(e,'تعذّر الحفظ. يمكن إعادة المحاولة.');controls.forEach(c=>c.disabled=false);form.removeAttribute('aria-busy');if(form.id==='ops-decision-form')ctx.pass?.failed('decision',form.dataset.id,e);}
  }finally{ctx.setBusy(false);free();}
 }
 // It ended before she sent hers: said first, and the page behind it is read again.
 function standOnEnded(){sheet.querySelector('.ops-ended')?.focus({preventScroll:true});ctx.again?.();}
 async function submit(form,submitter){
  if(form.id==='decision-reply'||form.id==='decision-again')return reply.submit(form);
  if(form.id==='ops-decision-form'){
   const answer=form.elements.answer.value.trim(),close=submitter?.value==='close';
   if(!answer){form.querySelector('#ops-form-error').textContent='يلزم كتابة الرد أولًا.';form.elements.answer.focus();return true;}
   // What a colleague ended meanwhile is shown, and nothing is sent; the server refuses an answer over one it does not name.
   const d=deciding?.id===form.dataset.id?deciding:row('decisions',form.dataset.id);let ended=null;
   await save(form,async()=>{
    const now=d&&await readDecision(d);
    if(now&&['status','answer','answered_at'].some(k=>(now[k]??null)!==(d[k]??null))){ended=now;return;}
    await backend.answerDecision(form.dataset.id,answer,close,d?.answered_at);
   },close?'أُرسل الرد وأُغلق الطلب.':'أُرسل الرد إلى الكابتن.',submitter||undefined,()=>{
    if(ended){showDecision(ended,{ended:{kept:answer}});standOnEnded();ctx.pass?.settled('decision',ended);return;}
    if(!ctx.pass?.holds('decision',form.dataset.id))return false;
    showDecision({...d,status:close?'closed':'answered',answer,answered_by:'',answered_at:new Date().toISOString()},{told:close?'أُرسل الرد وأُغلق الطلب':'أُرسل الرد إلى الكابتن'});
    ctx.pass.decided('decision',form.dataset.id,'answer');
   });
   return true;
  }
  return false;
 }
 document.addEventListener('input',e=>{if(e.target.closest?.('#ops-decision-form'))ctx.setDirty(true);});
 for(const type of ['input','change'])document.addEventListener(type,e=>{const form=e.target.closest?.('[data-call-result]');if(form)followForm(form);});
 // Enter in the date or in an hour saves the new appointment, once it is open.
 document.addEventListener('submit',e=>{if(!e.target.matches?.('[data-call-result]'))return;e.preventDefault();if(typedIn(e.target).open)void result(e.target.querySelector('[type=submit]'),'rescheduled');});
 document.addEventListener('change',e=>{const field=e.target.closest?.('[data-ops-field="captain"]');if(!field||state.route!=='rounds')return;const st=slice('rounds');st.captain=field.value;st.offset=0;st.result=null;void load('rounds');});
 // A click anywhere on a row opens its record (the number stays the keyboard entry point).
 document.addEventListener('click',e=>{const tr=e.target.closest?.('tr:is([data-ops-followup],[data-ops-round])');if(!tr||e.target.closest('button,a,input,select,label'))return;if(getSelection()?.toString())return;const {opsFollowup,opsRound}=tr.dataset;opsRound?openRound(opsRound):openFollowup(opsFollowup);});
 return {readDecision,showDecision,decisionPage,load,roundAgain,click,submit,orderResult,reset,openById,openRow};
}
