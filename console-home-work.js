// What the captains wait for, on the home page: their rows of «يحتاج تدخلك» and the small reads that count them. The sections
// they lead to (console-captain-ops.js, console-captain-requests.js, console-peer-transfers.js) come when they are opened
// (console-parts.js) and take these same readers, so a late count never replaces a newer one, whoever asked.
import {money as M,counted,ago} from './console-model.js';
import {attentionRow} from './console-views.js';
import {arabicError,missingFunction} from './console-errors.js';
import {waitingDecisions,waitingRequests} from './console-pass.js';
import {followed,roundsOfDay,sentToday,workDay} from './console-evening.js';

// ---- Follow-ups, decisions and rounds ----
// Rows only, inside the page's one action list, the most urgent first.
export function opsHomeItems(summary){
 if(!summary)return [];
 return [
  summary.overdue>0&&{tone:'red',icon:'calendar-blank',title:counted(summary.overdue,'طلب','مؤجل')+' بدأت فترة توصيله',text:'لم يُسلَّم بعد ولم يُعَد تأجيله.',meta:'المسؤول: التشغيل'+(summary.overdueSince?' · الأقدم '+ago(summary.overdueSince):''),label:'عرض المتأخرة',action:'ops-open',value:'followups:overdue'},
  summary.decisions>0&&{tone:'amber',icon:'note-pencil',title:counted(summary.decisions,'طلب','',{of:'قرار'})+' من الكباتن بانتظار الرد',text:'يحتاج الكابتن رأي الإدارة لإكمال طلب قيد التوصيل.',meta:'المسؤول: التشغيل',label:'فتح طلبات القرار',action:'ops-open',value:'decisions:open'},
  summary.rounds>0&&{tone:'blue',icon:'check-circle',title:counted(summary.rounds,'جولة','مقفل')+' بانتظار المراجعة',text:'المراجعة تسجيل فقط؛ النقد والطرود لهما مساراتهما.',meta:'المسؤول: التشغيل',label:'مراجعة الجولات',action:'ops-open',value:'rounds:submitted'}
 ].filter(Boolean);
}
export function opsHomePanel(summary){return opsHomeItems(summary).map(attentionRow).join('');}
// Whether the server sends a customer with a follow-up, and so takes what a call to her ended with.
export const callable=f=>f?.customer_phone!==undefined;
/** ctx: {state, backend, session(), homeChanged()} */
export function captainSummary(ctx){
 const {state,backend}=ctx;let summaryRead=0;
 const learn=result=>{if(result?.rows?.length)state.captainOps.results=callable(result.rows[0]);};
 // The counts alone. Who sent a round today and still waits for his review comes with them (console-evening.js).
 async function readSummary(){
  const key=workDay(),[d,r,f]=await Promise.allSettled([backend.decisions('open',0),backend.rounds(null,'submitted',0),backend.followups('overdue',0)]);
  const count=(x,pick)=>x.status==='fulfilled'&&x.value&&!Array.isArray(x.value)?Number(pick(x.value))||0:0;
  // A failed read is reported once at the top of the home page (error), never shown as zero; a server without the
  // feature is not a failure.
  // How long the oldest overdue postponement has waited: exact only when every overdue row is on the first page.
  if(f.status==='fulfilled')learn(f.value);
  // How many ask for a decision and since when, for the pass over what waits (console-pass.js).
  const asked=d.status==='fulfilled'&&d.value&&!Array.isArray(d.value)?await waitingDecisions(d.value,offset=>backend.decisions('open',offset)).catch(()=>null):null;
  // Who sent a round today is on the newest page, which is the last one when what waits comes oldest first.
  const page=r.status==='fulfilled'&&Array.isArray(r.value?.rows)?r.value:null,newest=page?.oldest_first&&Number(page.open)>page.rows.length?await backend.rounds(null,'submitted',Number(page.open)-page.rows.length).catch(()=>null):page;
  const rows=f.status==='fulfilled'&&Array.isArray(f.value?.rows)?f.value.rows:[],starts=rows.map(x=>Date.parse(x.deliver_from)).filter(Number.isFinite);
  const overdueSince=starts.length&&starts.length>=count(f,v=>v.counts?.overdue)?new Date(Math.min(...starts)).toISOString():null;
  return {decisions:count(d,v=>v.counts?.open),decisionsSince:asked?.oldest||null,decisionsFailed:d.status==='rejected'&&!missingFunction(d.reason),rounds:count(r,v=>v.open),overdue:count(f,v=>v.counts?.overdue),overdueSince,today:{key,sent:sentToday(newest?.rows||[]).map(x=>x.captain_id)},error:[d,r,f].some(x=>x.status==='rejected'&&!missingFunction(x.reason))};
 }
 async function loadSummary(){
  if(!state.user)return;
  const read=++summaryRead,began=performance.now(),session=ctx.session(),summary=await readSummary();
  if(read!==summaryRead||session!==ctx.session())return;
  putSummary(summary,began);
  const slot=document.querySelector('[data-captain-ops-slot]');
  if(slot&&state.route==='home'&&!slot.contains(document.activeElement))slot.innerHTML=opsHomePanel(state.captainOps.summary);
  ctx.homeChanged?.();
 }
 // The same counts for the live home page, which draws them where they stand (console-home-live.js).
 async function quietSummary(){
  const read=summaryRead,began=performance.now(),summary=await readSummary();
  if(summary.error)throw Error('تعذّر تحميل متابعة الكباتن.');
  return ()=>{if(read===summaryRead)putSummary(summary,began);};
 }
 // What «ما بقي قبل نهاية اليوم» read later than these counts were asked for stands over them.
 let told=null;
 function putSummary(summary,began){
  if(told?.at>began)Object.assign(summary,told.counts);
  state.captainOps.summary=summary;
 }
 function known(counts,day){
  told={at:performance.now(),counts};
  if(state.captainOps.summary)Object.assign(state.captainOps.summary,counts);
  if(day)state.captainOps.day=day;
 }
 // The line of the evening on the home page, in the evening alone and apart from the counts. The balances are of this moment. The
 // rounds of the day are a heavy answer (a full page is about 300 KB): once in five minutes at most, or as she asks for it (again).
 const DAY_MS=5*6e4;
 async function quietEvening({cash=true,again=false}={}){
  if(!followed()||state.scoped)return null;
  const key=workDay(),data=state.data,old=state.captainOps.day,fresh=!again&&old?.key===key&&Date.now()-old.at<DAY_MS;
  const [balances,day]=await Promise.allSettled([cash?backend.captainBalances():null,fresh?null:roundsOfDay(offset=>backend.rounds(null,'all',offset))]);
  return ()=>{
   const ops=state.captainOps;
   if(day.value)ops.day={key,sent:[...new Set(sentToday(day.value.rows).map(r=>r.captain_id))],at:Date.now()};
   if(!cash||state.data!==data)return;
   if(balances.status==='rejected')ops.cashFailed=data;else{ops.cashFailed=null;data.balances=balances.value;}
  };
 }
 // As the home page is entered, or read again by her: the balances come with the page's own reads.
 async function loadEvening(again=false){
  const session=ctx.session(),put=await quietEvening({cash:false,again});
  if(!put||session!==ctx.session())return;
  put();ctx.homeChanged?.({still:true});
 }
 return {learn,loadSummary,quietSummary,known,quietEvening,loadEvening,reset(){told=null;}};
}

// ---- Payments and expenses the captains declared ----
export function requestsHomeItem(summary){
 if(!summary?.count)return null;
 return {tone:'amber',icon:'wallet',title:counted(summary.count,'طلب')+' من الكباتن بانتظار التأكيد',text:'دفعات ومصاريف بقيمة '+M(summary.total)+'. لا يُستلم من الكابتن دفعة جديدة قبل البت فيها.',meta:'المسؤول: التحصيل',label:'تأكيد الدفعات',action:'creq-home',value:''};
}

export function requestsHomePanel(summary){const item=requestsHomeItem(summary);return item?attentionRow(item):'';}
export function requestsSummary(ctx){
 const {state,backend}=ctx,st=()=>state.captainRequests;let summaryRead=0,latestSummary=0;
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
 // The same answer, read by «ما بقي قبل نهاية اليوم».
 const known=r=>applySummary(r,++summaryRead,ctx.session());
 return {next:()=>++summaryRead,apply:applySummary,known,loadSummary,quietSummary};
}

// ---- Transfers between captains ----
// A count-only optional home read; a failed or unavailable server never becomes a false zero.
// The captain transfers' part of «يحتاج تدخلك» on the home page: counts only, as rows of the page's one action list.
// Loading shows nothing new and a failed read is named once at the top of the page; neither reads as zero.
export function peerHomeItems(summary){
 const counts=summary?.status==='error'?null:summary?.counts;
 if(!counts)return [];
 return [
  counts.disputed>0&&{tone:'red',icon:'warning-circle',title:counted(counts.disputed,'عملية')+' بحاجة للمطابقة',text:'اختلاف موثّق بين الطرفين يحتاج المتابعة.',meta:'المسؤول: التشغيل',label:'مراجعة الخلافات',action:'peer-home-open',value:'disputed'},
  counts.overdue>0&&{tone:'amber',icon:'calendar-blank',title:counted(counts.overdue,'عملية','متأخر'),text:'تجاوزت مهلة المتابعة المحددة في القواعد.',meta:'المسؤول: التشغيل',label:'عرض المتأخرة',action:'peer-home-open',value:'overdue'},
  counts.pending>0&&{tone:'blue',icon:'clock-counter-clockwise',title:counted(counts.pending,'عملية')+' بانتظار الاستلام',text:'الحجز قائم حتى الاستلام أو حسم العملية.',meta:'المسؤول: التشغيل',label:'عرض المعلّقة',action:'peer-home-open',value:'pending'}
 ].filter(Boolean);
}
export function peerHomePanel(summary){
 if(summary?.status==='loading'&&!summary.counts)return '<p class="attention-pending" role="status">جارٍ التحقق من عمليات الكباتن المعلّقة…</p>';
 return peerHomeItems(summary).map(attentionRow).join('');
}
const UNAVAILABLE='العمليات بين الكباتن غير مفعّلة على الخادم بعد.';
export function peerSummary(ctx){
 const {state,backend}=ctx;let summaryRead=0,summaryInFlight=false;
 // A server without the peer migrations answers PGRST202 (or 42883). That is "not installed", not a failure: hide the
 // two routes and the home panel instead of showing raw PostgREST text.
 async function call(name,args){
  // Keep the raw error code for older installations, but share the home read budget.
  const r=await backend.request(name,args);
  if(r.error){if(missingFunction(r.error)){state.peerTransfers.available=false;ctx.routesChanged();throw Error(UNAVAILABLE);}throw Error(arabicError(r.error,'تعذّر تنفيذ العملية. يلزم تحديث القسم ثم إعادة المحاولة.'));}
  state.peerTransfers.available=true;return r.data;
 }
 function paintSummary(){
  const slot=document.querySelector('[data-peer-alerts-slot]');if(!slot||state.route!=='home')return;
  const active=document.activeElement,hadFocus=slot.contains(active),action=hadFocus?active?.dataset?.action:null,value=hadFocus?active?.dataset?.value:null;
  slot.innerHTML=peerHomePanel(state.peerTransfers.summary);
  if(hadFocus)((action?slot.querySelector(`[data-action="${CSS.escape(action)}"][data-value="${CSS.escape(value||'')}"]`):null)||slot.querySelector('button')||document.getElementById('main'))?.focus({preventScroll:true});
  ctx.homeChanged?.();
 }
 async function readSummary(){
  const stats=await call('peer_transfer_attention');if(!stats||!['pending','disputed','overdue'].every(k=>Number.isSafeInteger(stats[k])&&stats[k]>=0))throw Error('summary_unavailable');
  return {pending:stats.pending,disputed:stats.disputed,overdue:stats.overdue};
 }
 // For the live home page, which draws the counts where they stand (console-home-live.js).
 async function quietSummary(){
  if(state.peerTransfers.available===false)return null;
  const read=summaryRead,counts=await readSummary();
  return ()=>{if(read===summaryRead)Object.assign(state.peerTransfers.summary,{counts,status:'ready'});};
 }
 async function loadSummary(){
  if(!state.user||state.route!=='home'||summaryInFlight||state.peerTransfers.available===false)return;
  const read=++summaryRead,session=ctx.session(),summary=state.peerTransfers.summary;summaryInFlight=true;summary.status='loading';paintSummary();
  try{
   const counts=await readSummary();
   if(read!==summaryRead||session!==ctx.session())return;
   summary.counts=counts;summary.status='ready';
  }catch{if(read===summaryRead&&session===ctx.session()){summary.counts=null;summary.status=state.peerTransfers.available===false?'idle':'error';}}
  finally{if(read===summaryRead&&session===ctx.session()){summaryInFlight=false;paintSummary();}}
 }
 return {call,loadSummary,quietSummary,reset(){summaryRead++;summaryInFlight=false;}};
}
