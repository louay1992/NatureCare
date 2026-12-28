// «تأكيد الدفعات والمصاريف» (owner, 6 December 2026): what the delivery captains declared from their app, a transfer
// to the company (cash, postal transfer, Sham Cash) or a work expense, waiting for the administration. Approving books
// one receipt against the captain's balance; rejecting sends the reason back to him. The server owns every rule
// (supabase/migrations/20261206150000_captain_payment_requests.sql); these screens read its lists and record decisions.
// Phones: status tabs, a filter sheet, cards, the record full screen with the decision under the thumb. Desktop: visible
// filters, a table, and the record beside it (console-shell.js SPLIT_ROUTES). Receiving a payment from a captain with
// requests still pending opens them first (gate), because the server refuses the receipt until they are decided.
import {recordBar} from './console-record-bar.js';
import {escapeHTML as E,number as N,money as M,date,ago,counted} from './console-model.js';
import {icon,button,badge,listHead,attentionRow,noRows,clearButton} from './console-views.js';
import {onPhone,phoneTools,phoneFilters,clearFilters,phoneSearch,phoneCard,phoneCards} from './console-phone-lists.js';
import {arabicError,missingFunction} from './console-errors.js';
import {working} from './console-feedback.js';
import {waitingRequests} from './console-pass.js';

export const REQUESTS_ROUTE='captain-requests';
export const REQUEST_PAGE=50;
export const blankCaptainRequests=()=>({status:'pending',kind:'',method:'',captain:'',q:'',offset:0,result:null,loading:false,error:'',
 pendingBy:null,summary:null,byHand:null,summaryFailed:false,gate:null,confirming:null,rejecting:null,decided:null});

export const REQUEST_STATES={pending:['قيد التأكيد','amber'],approved:['معتمد','green'],rejected:['مرفوض','red'],cancelled:['ألغاه الكابتن','gray']};
const TABS=[['pending','قيد التأكيد'],['approved','المعتمدة'],['rejected','المرفوضة'],['cancelled','الملغاة'],['all','الكل']];
export const KINDS={transfer:'تحويل للشركة',expense:'مصاريف عمل'};
export const METHODS={cash:'نقدي',postal:'حوالة بريدية',shamcash:'شام كاش'};
const KIND_ICON={transfer:'credit-card',expense:'file-text'};
const SCOPES={delivery:'رصيد التوصيل',shipping:'رصيد الشحن'};
const how=r=>r.kind==='expense'?KINDS.expense:KINDS.transfer+' · '+(METHODS[r.method]||'');
const stateBadge=r=>{const [l,t]=REQUEST_STATES[r.status]||['—','gray'];return badge(l,t);};
const compact=()=>typeof matchMedia==='function'&&matchMedia('(max-width:760px)').matches;
const fact=(label,value,wide=false)=>`<div${wide?' class="wide"':''}><dt>${E(label)}</dt><dd>${value==null||value===''?'—':value}</dd></div>`;
const select=(field,label,options,value)=>`<label class="creq-filter"><span>${E(label)}</span><select data-creq-field="${field}"><option value="">الكل</option>${options.map(([k,l])=>`<option value="${E(k)}"${k===value?' selected':''}>${E(l)}</option>`).join('')}</select></label>`;

// ---- The page ----
function tabs(st,counts){
 return `<div class="segmented ops-tabs creq-tabs" role="tablist" aria-label="حالة الطلبات">${TABS.map(([k,l])=>{const n=counts?.[k];
  return `<button type="button" role="tab" aria-selected="${k===st.status}" class="button secondary ${k===st.status?'selected':''}" data-action="creq-tab" data-value="${k}"><span>${E(l)}</span>${n==null?'':`<b class="ops-count">${N(n)}</b>`}</button>`;}).join('')}</div>`;
}
function filters(st,captains){
 const active=[st.kind,st.method,st.captain].filter(Boolean).length;
 const fields=select('kind','النوع',Object.entries(KINDS),st.kind)+select('method','طريقة الدفع',Object.entries(METHODS),st.method)
  +select('captain','الكابتن',(captains||[]).map(c=>[c.id,c.name]),st.captain);
 // Desktop shows the fields in the toolbar; phones open the same fields in the sheet of every list.
 if(onPhone())return phoneFilters('creq-filters',fields,{active,clear:clearFilters('creq-clear')});
 return `<div class="creq-filters-inline">${fields}</div>`;
}
function cards(rows){
 return phoneCards(rows.map(r=>phoneCard({cls:'creq-card',action:'creq-open',value:r.id,attrs:`data-creq-row="${E(r.id)}"`,label:'طلب #'+r.request_no+' · '+r.captain+' · '+how(r)+' · '+M(r.amount),
  title:r.captain||'—',tag:stateBadge(r),lines:[{html:`<bdi dir="ltr">#${E(r.request_no)}</bdi> · ${E(how(r))}${r.proof?' · مرفق':''}`},r.note&&{short:r.note},r.status==='rejected'&&r.reason&&{short:'سبب الرفض: '+r.reason}],
  amount:E(M(r.amount)),side:E(r.status==='pending'?ago(r.created_at):date(r.decided_at||r.created_at))})),'طلبات الدفعات والمصاريف');
}
function table(rows){
 return `<div class="table-scroll"><table class="ops-table creq-table"><thead><tr><th>الطلب</th><th>الكابتن</th><th>النوع</th><th>المبلغ</th><th>الملاحظة</th><th>الوقت</th><th>الحالة</th></tr></thead>
 <tbody>${rows.map(r=>`<tr data-creq-row="${E(r.id)}">
  <td><button type="button" class="button text" data-action="creq-open" data-value="${E(r.id)}" aria-label="طلب #${E(r.request_no)} من ${E(r.captain||'')}"><span dir="ltr">#${E(r.request_no)}</span></button></td>
  <td><b>${E(r.captain||'—')}</b><small class="creq-kind-line">${E(r.kind==='expense'?KINDS.expense:METHODS[r.method]||'')}</small></td>
  <td><span class="creq-type"><span class="creq-kind ${E(r.kind)}">${icon(KIND_ICON[r.kind])}</span><span>${E(r.kind==='expense'?KINDS.expense:METHODS[r.method]||'')}${r.proof?`<small>${icon('image')} مرفق</small>`:''}</span></span></td>
  <td><strong class="amount">${E(M(r.amount))}</strong>${r.scope==='shipping'?`<small>${E(SCOPES.shipping)}</small>`:''}</td>
  <td class="creq-note-cell">${E(r.note||'—')}${r.status==='rejected'&&r.reason?`<small class="creq-reason-line">السبب: ${E(r.reason)}</small>`:''}</td>
  <td>${E(r.status==='pending'?ago(r.created_at):date(r.decided_at||r.created_at))}</td><td>${stateBadge(r)}</td></tr>`).join('')}</tbody></table></div>`;
}
const pager=st=>{const rows=st.result?.rows?.length||0;if(!st.offset&&rows<REQUEST_PAGE)return '';
 return `<div class="inventory-pager"><span>${N(st.offset+1)}–${N(st.offset+rows)}</span><div>
  <button class="button secondary" type="button" data-action="creq-page" data-value="prev"${st.offset<=0?' disabled':''}>السابق</button>
  <button class="button secondary" type="button" data-action="creq-page" data-value="next"${rows<REQUEST_PAGE?' disabled':''}>التالي</button></div></div>`;};
export function captainRequestsPage(s){
 const st=s.captainRequests||blankCaptainRequests(),res=st.result,rows=res?.rows||[];
 const pending=res?.counts?.pending??null,total=res?Number(res.pending_total)||0:null;
 // While new requests wait behind the live button, the sums are of the list as it stands on the server (console-live.js).
 const byKind=k=>(res?.fresh?.rows||rows).filter(r=>r.status==='pending'&&r.kind===k).reduce((a,r)=>a+Number(r.amount),0);
 const hero=`<section class="creq-hero">
  <article class="creq-stat main${pending?' waiting':''}"><span>${icon('wallet')}قيد التأكيد</span><strong>${pending==null?'—':N(pending)}</strong><small>${total==null?'جارٍ التحميل…':pending?'بقيمة '+E(M(total)):'لا شيء ينتظر قرارك'}</small></article>
  <article class="creq-stat"><span>${icon('credit-card')}تحويلات للشركة</span><strong class="amount">${st.status==='pending'&&res?E(M(byKind('transfer'))):'—'}</strong><small>نقدي وحوالة بريدية وشام كاش</small></article>
  <article class="creq-stat"><span>${icon('file-text')}مصاريف عمل</span><strong class="amount">${st.status==='pending'&&res?E(M(byKind('expense'))):'—'}</strong><small>تُخصم من رصيد الكابتن عند الاعتماد</small></article></section>`;
 const status=st.error?`<div class="inventory-status" role="alert"><p>${E(st.error)}</p>${button('إعادة المحاولة','creq-refresh')}</div>`
  :st.loading&&!res?`<div class="creq-wait" role="status" aria-live="polite"><span class="creq-wait-mark">${icon('leaf')}</span><span>جارٍ تحميل الطلبات…</span></div>`:'';
 const filtered=st.kind||st.method||st.captain||st.q;
 const list=rows.length?(compact()?cards(rows):table(rows))+pager(st)
  :res&&!st.error?noRows({filtered:!!filtered,clear:clearButton('creq-clear'),title:st.status==='pending'?'لا شيء ينتظر التأكيد':'لا طلبات في هذه الحالة بعد',
   text:'يسجّل الكابتن من تطبيقه ما دفعه للشركة أو ما صرفه للعمل، فيصل هنا للاعتماد أو الرفض.',icon:'check-circle'}):'';
 return `${hero}<section class="panel ops-panel creq-panel" aria-busy="${!!st.loading}">${onPhone()?`<h2 class="sr-only">طلبات الكباتن</h2>${phoneTools(tabs(st,res?.counts))}${phoneTools(phoneSearch('data-creq-search',st.q,'البحث باسم الكابتن أو رقم الطلب أو الملاحظة'),filters(st,res?.captains),button('تحديث','creq-refresh','','icon-button','arrows-clockwise'))}`
  :`${listHead('طلبات الكباتن','الأقدم أولًا. الاعتماد يخصم المبلغ من رصيد الكابتن، والرفض يصله مع السبب.',button('تحديث','creq-refresh','','secondary','arrows-clockwise'))}
  <div class="toolbar creq-toolbar">${tabs(st,res?.counts)}<div class="creq-tools"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-creq-search aria-label="البحث باسم الكابتن أو رقم الطلب أو الملاحظة" placeholder="الكابتن، رقم الطلب، الملاحظة…" value="${E(st.q)}"></label>${filters(st,res?.captains)}</div></div>`}
  ${status}${list}</section>`;
}

// ---- The record ----
function proofBlock(r){
 if(!r.proof)return '';
 return `<section class="detail-block creq-proof"><h3>${r.method==='shamcash'?'إشعار التحويل':r.method==='postal'?'إيصال الحوالة':'الصورة المرفقة'}</h3>
  <a class="creq-proof-frame" data-creq-proof="${E(r.proof.path)}" data-bucket="${E(r.proof.bucket)}" target="_blank" rel="noopener" aria-label="فتح الصورة بالحجم الكامل" aria-busy="true"><span class="creq-proof-wait"></span></a>
  <small class="muted">رابط خاص يعمل دقائق قليلة. الضغط على الصورة يفتحها كاملة.</small></section>`;
}
function others(list,title){
 if(!list?.length)return '';
 return `<section class="detail-block"><h3>${E(title)} <small>(${N(list.length)})</small></h3>${list.map(o=>`<button type="button" class="creq-other" data-action="creq-open" data-value="${E(o.id)}">
  <span class="creq-kind ${E(o.kind)}">${icon(KIND_ICON[o.kind])}</span><span class="grow"><b>#${E(o.request_no)} · ${E(how(o))}</b><small>${E(o.note||date(o.created_at))}</small></span><b class="amount">${E(M(o.amount))}</b>${o.status!=='pending'?stateBadge(o):''}</button>`).join('')}</section>`;
}
export function requestSheet(r,st={}){
 const pending=r.status==='pending',can=!!r.can_decide&&pending&&!r.tsa_managed,bal=Number(r.captain_balance)||0,after=bal-Number(r.amount);
 const confirming=st.confirming===r.id,rejecting=st.rejecting===r.id,decided=st.decided===r.id;
 const gate=st.gate&&st.gate.captain===r.captain_id;
 const head=`<header class="sheet-head"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title" tabindex="-1">طلب <bdi dir="ltr">#${E(r.request_no)}</bdi> · ${E(r.kind==='expense'?KINDS.expense:METHODS[r.method]||'')}</h2><p>${E(r.captain||'')} · ${E(date(r.created_at))}</p></div>${button('إغلاق','close','','icon-button','x')}</header>`;
 const done=decided?`<div class="creq-done ${r.status}" role="status"><span class="creq-done-mark">${icon(r.status==='approved'?'check-circle':'x')}</span><div><b>${r.status==='approved'?'اعتُمد الطلب وخُصم من الرصيد':'رُفض الطلب'}</b><small>${r.status==='approved'?'وصل الكابتنَ إشعار بالاعتماد ورصيده الجديد.':'وصل الكابتنَ إشعار بالسبب.'}</small></div></div>`:'';
 const amount=`<div class="creq-amount-card ${E(r.kind)}"><span class="creq-kind ${E(r.kind)}">${icon(KIND_ICON[r.kind])}</span><div><small>${E(how(r))}</small><strong class="amount">${E(M(r.amount))}</strong></div>${stateBadge(r)}</div>`;
 const balance=pending&&r.tsa_managed?'<p class="info-note">تتم متابعة هذه الدفعة من حوالات شام كاش. فلا تُسجَّل يدويًا.</p>':pending?`<section class="creq-balance" aria-label="أثر الاعتماد على رصيد الكابتن"><div><small>المطلوب من الكابتن الآن</small><b class="amount">${E(M(bal))}</b></div><span class="creq-arrow" aria-hidden="true">${icon('arrow-left')}</span><div class="${after<0?'over':''}"><small>بعد الاعتماد</small><b class="amount">${E(M(after))}</b></div></section>
  ${after<0?`<p class="form-error creq-over" role="alert">${icon('warning-circle')} المبلغ أكبر من رصيد الكابتن الحالي؛ سيرفض الخادم الاعتماد. يلزم رفض الطلب مع السبب أو تحديث الكشف.</p>`:''}`:'';
 const facts=`<dl class="transfer-facts">${fact('الكابتن',E(r.captain))}${fact('النوع',E(KINDS[r.kind]))}${r.kind==='transfer'?fact('طريقة الدفع',E(METHODS[r.method])):''}
  ${r.scope==='shipping'?fact('يُخصم من',E(SCOPES.shipping)):''}${fact('وقت التسجيل',E(date(r.created_at)))}${r.balance_at_submit!=null?fact('رصيده عند التسجيل',E(M(r.balance_at_submit))):''}
  ${r.decided_at&&!pending?fact(r.status==='cancelled'?'وقت الإلغاء':'وقت القرار',E(date(r.decided_at))):''}${r.decided_by_name?fact('صاحب القرار',E(r.decided_by_name)):''}</dl>
  ${r.note?`<p class="note-pill captain wide-note">${icon('truck')}<span><b>${r.kind==='expense'?'تفاصيل المصروف':'ملاحظة الكابتن'}:</b> ${E(r.note)}</span></p>`:''}
  ${r.reason?`<p class="note-pill admin wide-note">${icon('note-pencil')}<span><b>${r.status==='rejected'?'سبب الرفض':'ملاحظة الإدارة'}:</b> ${E(r.reason)}</span></p>`:''}`;
 const reject=rejecting?`<form id="creq-reject-form" class="creq-reject" data-id="${E(r.id)}" novalidate><label class="field wide"><span>سبب الرفض (يصل للكابتن)</span><textarea name="reason" rows="3" minlength="3" maxlength="500" required aria-describedby="creq-error"></textarea></label>
  <div class="creq-reasons" role="group" aria-label="أسباب شائعة">${['الإيصال غير واضح','المبلغ لا يطابق الإيصال','لم يصل المبلغ','المصروف غير معتمد'].map(t=>`<button type="button" class="chip" data-action="creq-reason" data-value="${E(t)}">${E(t)}</button>`).join('')}</div></form>`:'';
 const body=`<div class="sheet-body creq-sheet">${done}${amount}${balance}${facts}${proofBlock(r)}${others(r.others,'طلبات أخرى له قيد التأكيد')}${others(r.recent,'آخر قراراته')}${reject}<div id="creq-error" class="form-error" role="alert"></div></div>`;
 const back=gate?button(st.gate.remaining?'رجوع إلى طلباته المعلقة':'متابعة استلام الدفعة',st.gate.remaining?'creq-gate':'edit',st.gate.remaining?r.captain_id:'payment:'+r.captain_id,st.gate.remaining||!decided?'secondary':'primary',st.gate.remaining?'arrow-right':'credit-card'):'';
 let foot;
 if(!can){const next=decided&&st.next?button('الطلب التالي','creq-open',st.next,'primary','arrow-left'):'';
  return head+body+recordBar({next:next||back,others:next?[back]:[]}).footer;}
 if(rejecting)foot=`${button('رجوع','creq-cancel-step',r.id,'secondary')}<button type="submit" form="creq-reject-form" class="button danger">${icon('x')}<span>إرسال الرفض</span></button>`;
 else if(confirming)foot=`${button('رجوع','creq-cancel-step',r.id,'secondary')}<button type="button" class="button primary creq-confirm" data-action="creq-approve" data-value="${E(r.id)}">${icon('check')}<span>تأكيد خصم ${E(M(r.amount))}</span></button>`;
 else foot=`${back}${button('رفض','creq-reject',r.id,'secondary','x')}${button('اعتماد','creq-confirm',r.id,'primary','check')}`;
 return head+body+`<footer class="sheet-footer creq-footer${confirming?' confirming':''}">${foot}</footer>`;
}

// ---- Before receiving a payment: his requests still pending ----
export function gateSheet(name,rows,canDecide){
 const sum=rows.reduce((a,r)=>a+Number(r.amount),0);
 return `<header class="sheet-head"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title" tabindex="-1">قبل استلام دفعة من ${E(name)}</h2><p>${counted(rows.length,'طلب')} قيد التأكيد بقيمة ${E(M(sum))}</p></div>${button('إغلاق','close','','icon-button','x')}</header>
 <div class="sheet-body creq-gate"><div class="creq-gate-note">${icon('warning-circle')}<p>سجّل الكابتن دفعات أو مصاريف لم تُؤكَّد بعد. ${canDecide?'يلزم اعتمادها أو رفضها أولًا حتى لا يُحسب المبلغ نفسه مرتين، ثم متابعة استلام الدفعة.':'يعتمدها من يملك صلاحية «تأكيد الدفعات والمصاريف»، ثم تُستلم الدفعة.'}</p></div>
 <div class="creq-gate-list">${rows.map(r=>`<button type="button" class="creq-other" data-action="creq-open" data-value="${E(r.id)}"><span class="creq-kind ${E(r.kind)}">${icon(KIND_ICON[r.kind])}</span><span class="grow"><b>#${E(r.request_no)} · ${E(how(r))}</b><small>${E(r.note||'')}${r.proof?' · صورة مرفقة':''} · ${E(ago(r.created_at))}</small></span><b class="amount">${E(M(r.amount))}</b>${icon('caret-left')}</button>`).join('')}</div></div>
 <footer class="sheet-footer">${button('إغلاق','close','','secondary')}${rows[0]?button('مراجعة الأول','creq-open',rows[0].id,'primary','arrow-left'):''}</footer>`;
}

// ---- Home: a row in «يحتاج تدخلك» ----
export function requestsHomeItem(summary){
 if(!summary?.count)return null;
 return {tone:'amber',icon:'wallet',title:counted(summary.count,'طلب')+' من الكباتن بانتظار التأكيد',text:'دفعات ومصاريف بقيمة '+M(summary.total)+'. لا يُستلم من الكابتن دفعة جديدة قبل البت فيها.',meta:'المسؤول: التحصيل',label:'تأكيد الدفعات',action:'creq-home',value:''};
}

export function requestsHomePanel(summary){const item=requestsHomeItem(summary);return item?attentionRow(item):'';}

// ---- Controller ----
export function captainRequestsController(ctx){
 const {state,backend}=ctx;let read=0,summaryRead=0,latestSummary=0,searchTimer=null,proofRead=0;
 const st=()=>state.captainRequests;
 function applySummary(result,request,session,whole=true){
  if(request<latestSummary||session!==ctx.session())return false;
  latestSummary=request;
  st().pendingBy=result?.pending_by_captain||{};
  // A page of the section itself may be narrowed, or a later one: it says nothing of the oldest, nor of the matched transfers.
  const count=Number(result?.counts?.pending)||0,was=st().byHand,matched=was?(st().summary?.count||0)-was.n:0;
  st().byHand=whole?waitingRequests(result):{n:Math.max(0,count-matched),oldest:was?.oldest||null};
  st().summary={count,total:Number(result?.pending_total)||0};st().summaryFailed=false;
  return true;
 }
 const first=()=>{const s=st();return s.status==='pending'&&!s.offset&&!s.kind&&!s.method&&!s.captain&&!s.q;};
 const filter=()=>{const s=st(),f={status:s.status};for(const k of ['kind','method','captain','q'])if(s[k])f[k]=s[k];return f;};
 const paint=()=>{if(state.route!==REQUESTS_ROUTE)return;const active=document.activeElement,key=active?.closest?.('#page')&&active.dataset?.action?[active.dataset.action,active.dataset.value]:null,typing=active?.matches?.('[data-creq-search]')?active.selectionStart:null;
  ctx.render();
  if(typing!=null){const input=document.querySelector('[data-creq-search]');if(input){input.focus({preventScroll:true});input.setSelectionRange(typing,typing);}}
  else if(key)document.querySelector(`#page [data-action="${key[0]}"][data-value="${CSS.escape(key[1]||'')}"]`)?.focus({preventScroll:true});};
 async function load(){
  if(!state.user)return;
  const s=st(),mine=++read,summary=++summaryRead,session=ctx.session();s.loading=true;s.error='';paint();
  try{
   const r=await backend.rpc('admin_captain_payment_requests',{p_filter:filter(),p_limit:REQUEST_PAGE,p_offset:s.offset});
   if(!r||!Array.isArray(r.rows))throw Error('تعذّر قراءة الطلبات. يلزم تحديث الصفحة بعد قليل.');
   if(mine===read&&session===ctx.session()){s.result=r;applySummary(r,summary,session,first());}
  }catch(e){if(mine===read&&session===ctx.session())s.error=missingFunction(e)?'هذا القسم يحتاج تحديث الخادم.':arabicError(e,'تعذّر التحميل.');}
  finally{if(mine===read&&session===ctx.session()){s.loading=false;paint();ctx.homeChanged?.();}}
 }
 // The same page again for the live section, without touching what is on screen.
 async function quiet(){
  const summary=++summaryRead,session=ctx.session(),r=await backend.rpc('admin_captain_payment_requests',{p_filter:filter(),p_limit:REQUEST_PAGE,p_offset:st().offset});
  if(!Array.isArray(r?.rows))throw Error('تعذّر قراءة الطلبات.');
  applySummary(r,summary,session,first());
  return r;
 }
 // Pending counts per captain (finance rows, the home row), read without touching the page's own list. Its rows, the oldest first,
 // say which of them wait for a hand and since when (console-pass.js); the count of the server has the matched transfers too.
 const HOME_ROWS=50;
 const pending=()=>backend.rpc('admin_captain_payment_requests',{p_filter:{status:'pending'},p_limit:HOME_ROWS,p_offset:0});
 // For the live home page, which draws them where they stand (console-home-live.js).
 async function quietSummary(){
  const request=++summaryRead,session=ctx.session(),r=await pending();
  if(!Array.isArray(r?.rows))throw Error('تعذّر قراءة الطلبات.');
  return ()=>applySummary(r,request,session);
 }
 // The same answer, read by «ما بقي قبل نهاية اليوم».
 const known=r=>applySummary(r,++summaryRead,ctx.session());
 async function loadSummary(){
  if(!state.user)return;
  const request=++summaryRead,session=ctx.session();
  // Nothing to show, and nothing that waits for the pass over what waits either.
  const none=()=>{if(session===ctx.session()&&!st().byHand){st().byHand={n:0,oldest:null};ctx.homeChanged?.();}};
  try{const r=await pending();
   if(!Array.isArray(r?.rows))return none();
   if(!applySummary(r,request,session))return;
   if(state.route==='finance')ctx.render();
   const slot=document.querySelector('[data-captain-requests-slot]');if(slot&&state.route==='home'&&!slot.contains(document.activeElement))slot.innerHTML=requestsHomePanel(st().summary);
   ctx.homeChanged?.();
  }catch(e){/* no access or an older server: nothing pending to show */
   if(missingFunction(e)||e.code==='PT403')none();else if(session===ctx.session()&&!st().summary){st().summaryFailed=true;ctx.homeChanged?.();}}
 }
 async function proof(){
  const frame=document.querySelector('#sheet [data-creq-proof]');if(!frame||frame.querySelector('img'))return;
  const mine=++proofRead;
  try{
   const r=await backend.client.storage.from(frame.dataset.bucket).createSignedUrl(frame.dataset.creqProof,300);
   const url=r.data?.signedUrl?new URL(r.data.signedUrl):null,home=new URL(window.DELIVERY_CONFIG.supabaseUrl);
   if(!url||url.origin!==home.origin)throw Error('رابط غير متوقع');
   if(mine!==proofRead||!frame.isConnected)return;
   const img=new Image();img.alt='صورة الإيصال المرفقة';img.decoding='async';
   img.onload=()=>{frame.removeAttribute('aria-busy');frame.classList.add('ready');};
   img.onerror=()=>{frame.removeAttribute('aria-busy');frame.innerHTML='<span class="creq-proof-fail">تعذّر عرض الصورة. يمكن إعادة فتح الطلب.</span>';};
   img.src=url.href;frame.href=url.href;frame.querySelector('.creq-proof-wait')?.after(img);
  }catch{if(frame.isConnected){frame.removeAttribute('aria-busy');frame.innerHTML='<span class="creq-proof-fail">تعذّر تحميل الصورة. يمكن إعادة فتح الطلب.</span>';}}
 }
 let current=null;
 function show(r){
  current=r;const s=st();
  const html=requestSheet(r,s);
  (ctx.openRecord||ctx.openSheet)(html,{kind:'creq',id:r.id});
  ctx.live?.().record('creq',r.id,r._partial?null:{section:REQUESTS_ROUTE,data:r,html,
   read:async()=>{const now=await backend.rpc('admin_captain_payment_request',{p_id:r.id});return {data:now,html:requestSheet(now,st()),said:now.status===r.status?'':'الحالة الآن: '+(REQUEST_STATES[now.status]?.[0]||'—'),painted(){current=now;void proof();}};}});
  void proof();
 }
 async function open(id){
  const session=ctx.session(),s=st();s.confirming=null;s.rejecting=null;if(s.decided!==id)s.decided=null;
  const row=s.result?.rows?.find(x=>x.id===id);
  if(row&&(!current||current.id!==id))show({...row,others:null,recent:null,captain_balance:null,can_decide:false,_partial:true});
  const route=state.route,drawn=ctx.drawing?.();
  try{
   const r=await backend.rpc('admin_captain_payment_request',{p_id:id});
   // What was opened, or left, meanwhile is what she wants to see.
   if(session!==ctx.session()||route!==state.route||drawn!==ctx.drawing?.())return;
   if(s.gate&&s.gate.captain===r.captain_id)s.gate.remaining=(r.others||[]).length+(r.status==='pending'?1:0);
   show(r);
  }catch(e){if(session===ctx.session()&&drawn===ctx.drawing?.()){const el=document.querySelector('#creq-error');if(el)el.textContent=arabicError(e,'تعذّر قراءة الطلب.');else ctx.notify(arabicError(e,'تعذّرت قراءة الطلب. يمكن إعادة المحاولة.'),{kind:'error'});}}
 }
 async function decide(id,approve,reason,control){
  if(ctx.isBusy())return;
  const session=ctx.session(),s=st(),error=document.querySelector('#creq-error'),buttons=[...document.querySelectorAll('#sheet .sheet-footer button')];
  const free=working(control,approve?'جارٍ الاعتماد…':'جارٍ الرفض…');
  ctx.setBusy(true);buttons.forEach(b=>b.disabled=true);document.querySelector('#sheet .sheet-footer')?.setAttribute('aria-busy','true');if(error)error.textContent='';
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session())return;
   await backend.rpc('admin_decide_captain_payment_request',{p_id:id,p_approve:approve,p_reason:reason||null});
   if(session!==ctx.session())return;
   s.confirming=null;s.rejecting=null;s.decided=id;ctx.setDirty(false);
   const nextRow=(s.result?.rows||[]).find(x=>x.status==='pending'&&x.id!==id);s.next=s.status==='pending'?nextRow?.id||null:null;
   ctx.setBusy(false);
   await open(id);
   // In a pass its result stands in the window, and «التالي» with it.
   if(ctx.pass?.holds('creq',id))ctx.pass.decided('creq',id,approve?'approve':'reject');
   else ctx.notify(approve?'اعتُمد الطلب وخُصم من رصيد الكابتن.':'رُفض الطلب وأُرسل السبب للكابتن.');
   void load();void ctx.afterDecision?.();
  }catch(e){
   if(session===ctx.session()){const el=document.querySelector('#creq-error');if(el){el.textContent=arabicError(e,'تعذّر الحفظ. يمكن إعادة المحاولة.');el.focus?.();}buttons.forEach(b=>{if(b.isConnected)b.disabled=false;});document.querySelector('#sheet .sheet-footer')?.removeAttribute('aria-busy');ctx.pass?.failed('creq',id,e);}
  }finally{ctx.setBusy(false);free();}
 }
 const repaint=()=>{if(current&&document.querySelector('#sheet .creq-sheet')){show(current);}};
 // Receiving a payment: returns true when the captain still has pending requests (the gate sheet is then open).
 async function gate(captainId,name){
  const drawn=ctx.drawing?.();
  try{
   const r=await backend.rpc('admin_captain_payment_requests',{p_filter:{status:'pending',captain:captainId},p_limit:REQUEST_PAGE,p_offset:0});
   const rows=r?.rows||[];
   // Another sheet was opened while this was asked: it stays, and no form comes over it.
   if(drawn!==ctx.drawing?.()&&document.querySelector('#sheet').open)return true;
   if(!rows.length){if(st().gate?.captain===captainId)st().gate=null;return false;}
   st().gate={captain:captainId,name,remaining:rows.length};current=null;
   ctx.openSheet(gateSheet(name,rows,!!r.can_decide));
   return true;
  }catch(e){if(missingFunction(e))return false;throw e;}
 }
 async function click(a,v){
  const s=st();
  if(a==='creq-refresh'){void load();return;}
  if(a==='creq-tab'){s.status=v;s.offset=0;s.result=null;void load();return;}
  if(a==='creq-page'){s.offset=Math.max(0,s.offset+(v==='next'?REQUEST_PAGE:-REQUEST_PAGE));void load();return;}
  if(a==='creq-clear'){s.kind=s.method=s.captain=s.q='';s.offset=0;void load();return;}
  if(a==='creq-open')return open(v);
  if(a==='creq-confirm'){s.confirming=v;s.rejecting=null;repaint();document.querySelector('#sheet .creq-confirm')?.focus();return;}
  if(a==='creq-reject'){s.rejecting=v;s.confirming=null;repaint();document.querySelector('#creq-reject-form textarea')?.focus();return;}
  if(a==='creq-cancel-step'){s.confirming=null;s.rejecting=null;ctx.setDirty(false);repaint();return;}
  if(a==='creq-approve'){void decide(v,true,null,document.querySelector('#sheet [data-action="creq-approve"]'));return;}
  if(a==='creq-reason'){const t=document.querySelector('#creq-reject-form textarea');if(t){t.value=v;t.focus();ctx.setDirty(true);}return;}
  if(a==='creq-gate'){const g=s.gate;if(g&&!await gate(g.captain,g.name))ctx.edit?.('payment:'+g.captain);}
 }
 async function submit(form){
  if(form.id!=='creq-reject-form')return false;
  const reason=form.elements.reason.value.trim();
  if(reason.length<3){const el=document.querySelector('#creq-error');if(el)el.textContent='يلزم كتابة سبب الرفض ليصل للكابتن.';form.elements.reason.focus();return true;}
  await decide(form.dataset.id,false,reason,document.querySelector('#sheet [form="creq-reject-form"]'));return true;
 }
 document.addEventListener('change',e=>{const f=e.target.closest?.('[data-creq-field]');if(!f||state.route!==REQUESTS_ROUTE)return;const s=st();s[f.dataset.creqField]=f.value;s.offset=0;void load();});
 document.addEventListener('input',e=>{
  if(e.target.closest?.('#creq-reject-form'))ctx.setDirty(true);
  const q=e.target.closest?.('[data-creq-search]');if(!q||state.route!==REQUESTS_ROUTE)return;
  clearTimeout(searchTimer);searchTimer=setTimeout(()=>{const s=st();if(s.q===q.value.trim())return;s.q=q.value.trim();s.offset=0;void load();},300);
 });
 // A click anywhere on a desktop row opens its record (the request number stays the keyboard entry point).
 document.addEventListener('click',e=>{const tr=e.target.closest?.('tr[data-creq-row]');if(!tr||e.target.closest('button,a,input,select'))return;if(getSelection()?.toString())return;void open(tr.dataset.creqRow);});
 return {load,quiet,loadSummary,quietSummary,known,click,submit,gate,
  // A request that a link or a notice has read already.
  openRead(r){const s=st();s.confirming=null;s.rejecting=null;s.decided=null;show(r);},reset:()=>{clearTimeout(searchTimer);current=null;}};
}
