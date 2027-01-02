// «ما بقي قبل نهاية اليوم»: one page of what still waits before the working day ends at 04:00 in Damascus: payments without a
// confirmation and decisions without a reply, beside the cash that is with the captains now. A captain closes his round by himself,
// so no round waits here (owner's decision, 29 December 2026): his line says when he closed it. It closes no account and moves no
// money: each line opens its own record, and the forms are the ones the sections have.
// Loaded when the page is first opened; the line on the home page and the rules of the day are in console-evening.js.
import {escapeHTML as E,number as N,money as M,ago,counted} from './console-model.js';
import {clock,shortDate,span} from './console-format.js';
import {icon,button,readError} from './console-views.js';
import {callLink} from './console-contact.js';
import {arabicError} from './console-errors.js';
import {patchHTML} from './console-live-view.js';
import {DECISION_REASONS} from './console-captain-ops.js';
import {KINDS,METHODS} from './console-captain-requests.js';
import {OPS_PAGE,REQUEST_PAGE} from './console-state.js';
import {workDay,holding,roundsOfDay,eveningFrame} from './console-evening.js';

// Eight lines of a group stand on the page, the rest behind «عرض الكل». WAITS: the groups that wait for the administration.
const SHOWN=8,WAITS=['payments','decisions'],GROUPS=[...WAITS,'cash'];
const cash=b=>Number(b?.balance)||0;
// A server that sorts what waits says «oldest_first», and its first page is the answer. Without that word it comes newest first, so
// the longest waits are on the last page. One that arrives between two reads moves the pages: the last one is asked for again until
// the count stands.
async function oldest(read,total){
 for(let offset=0,tries=0;;){
  const page=await read(offset);if(!Array.isArray(page?.rows))throw Error('تعذّر التحميل. يمكن إعادة المحاولة.');
  const all=Number(total(page))||0;if(page.oldest_first)return {all,rows:page.rows};
  const last=Math.max(0,all-OPS_PAGE);
  if(last===offset||++tries>4)return {all,rows:[...page.rows].reverse()};
  offset=last;
 }
}
const READS={
 accounts:b=>b.captainBalances(),
 rounds:b=>roundsOfDay(offset=>b.rounds(null,'all',offset)),
 async payments(b){
  const x=await b.rpc('admin_captain_payment_requests',{p_filter:{status:'pending'},p_limit:REQUEST_PAGE,p_offset:0});
  if(!Array.isArray(x?.rows))throw Error('تعذّر التحميل. يمكن إعادة المحاولة.');
  return {all:Number(x.counts?.pending)||0,rows:x.rows,by:x.pending_by_captain||{},answer:x};},
 decisions:b=>oldest(offset=>b.decisions('open',offset),x=>x.counts?.open),
};
// How a payment ended, by the server's own word for it.
const PAID={approved:['اعتُمدت','check'],rejected:['رُفضت','x'],cancelled:['ألغاها الكابتن','x']},UNKNOWN=['لم تعد تنتظر',''];
// The page reads itself again every minute. The rounds are the heavy answer, and say only when each captain closed his last one: they
// are read again when one is closed, or after five minutes.
const MINUTE=6e4,ROUNDS_MS=5*6e4,LIGHT=['accounts','payments','decisions'];
// What each group is made of: a read that failed is said in its group alone.
const NEEDS={payments:['payments'],decisions:['decisions'],cash:['accounts']};

export function createEvening(ctx){
 const {state,backend}=ctx;
 // answers: {name: {value}|{error}}, each read by itself. lists: the lines of the page, which keep their places until it is left.
 let answers={},lists={},at=null,day='',tidy=false,turn=0,running=null,later,drawn='',just=new Set(),open=new Set(),leftAt=0;
 // minute: the next reading of itself. again: one was asked for while another was on its way, {rounds}. readAt, roundsAt: when they
 // were asked for.
 let minute,again=null,readAt=0,roundsAt=0;
 const value=name=>answers[name]?.value??null;
 const failed=k=>NEEDS[k].some(name=>answers[name]?.error);

 /* ---------- what the answers say ---------- */
 const owes=id=>cash(value('accounts')?.find(b=>b.captain_id===id));
 const waitingFor=id=>Number(value('payments')?.by[id]?.count)||0;
 function build(){
  const accounts=value('accounts'),payments=value('payments'),decisions=value('decisions');
  const now={
   payments:payments&&payments.rows.map(p=>({id:p.id,name:p.captain,row:p})),
   decisions:decisions&&decisions.rows.map(d=>({id:d.id,name:d.captain,row:d})),
   cash:accounts&&holding(accounts).map(b=>({id:b.captain_id,name:b.name}))};
  for(const k of GROUPS)if(now[k])lists[k]=keep(k,lists[k],now[k]);
 }
 // A line that no longer waits keeps its place and says what happened to it; one that came meanwhile stands last.
 function keep(k,before,now){
  if(!before)return now;
  const by=new Map(now.map(x=>[x.id,x])),kept=before.map(x=>{const y=by.get(x.id);by.delete(x.id);if(!y&&!x.done)just.add(k+x.id);return y||{...x,done:true};});
  return [...kept,...by.values()];
 }
 const live=k=>(lists[k]||[]).filter(x=>!x.done).length;
 // The server's own count.
 const count=k=>value(k)?.all??0;

 /* ---------- reading ---------- */
 // The rounds that are known already are left out while they are of today and five minutes old at most.
 const due=rounds=>!rounds&&value('rounds')&&day===workDay(Date.now())&&Date.now()-roundsAt<ROUNDS_MS?LIGHT:Object.keys(READS);
 // clean: the lines that ended go, and the rest stand by their wait again. names: only what failed. quiet: nobody asked, so nothing
 // on the page says that it reads, and what did not answer once stays as it was. rounds: one was closed meanwhile.
 async function read({names=Object.keys(READS),clean=false,quiet=false,rounds=false}={}){
  if(quiet){
   if(running){again={rounds:rounds||!!again?.rounds};return;}
   names=due(rounds);
  }
  if(running)names=[...new Set([...names,...running])];
  tidy||=clean;
  clearTimeout(later);clearTimeout(minute);const mine=++turn,session=ctx.session(),here=()=>mine===turn&&session===ctx.session()&&ctx.here();
  running=names;readAt=Date.now();if(names.includes('rounds'))roundsAt=readAt;if(!quiet)paint();
  const all=await Promise.allSettled(names.map(name=>Promise.resolve().then(()=>READS[name](backend)))),said=names.map((name,i)=>[name,all[i]]);if(!here())return;
  const answered=name=>said.find(([n])=>n===name)?.[1].value;
  if(answered('payments')&&!tidy){await endings(answered('payments'));if(!here())return;}
  running=null;let missed=false;
  for(const [name,{status,value:now,reason}] of said){
   if(status==='fulfilled'){answers[name]={value:now};continue;}
   missed=true;const was=answers[name];
   answers[name]=quiet&&was?.value&&!was.missed?{...was,missed:true}:{error:reason};
  }
  if(tidy||day!==workDay(Date.now()))lists={};
  tidy=false;
  day=workDay(Date.now());
  // The hour on the page is of a reading that brought everything.
  if(quiet?!missed:said.some(([,x])=>x.status==='fulfilled'))at=Date.now();
  build();paint();just=new Set();ctx.painted();tell(said);
  minute=setTimeout(soonest,MINUTE);
  if(again){const {rounds}=again;again=null;void read({quiet:true,rounds});}
 }
 // Whoever returns to a hidden tab is told then.
 const soonest=()=>{if(!document.hidden&&ctx.here())void read({quiet:true});};
 // A payment that is no longer in the list says how it ended; one that is only past the first page of it still waits.
 async function endings(payments){
  const here=new Set(payments.rows.map(p=>p.id)),gone=(lists.payments||[]).filter(x=>!here.has(x.id)&&!PAID[x.row.status]);
  const tracked=gone.slice(0,20);
  if(!tracked.length)return;
  let states;
  try{states=await backend.rpc('admin_captain_request_statuses',{p_ids:tracked.map(x=>x.id)});}
  catch(error){
   if(error?.code!=='PGRST202')return;
   states={};
   for(const x of tracked){
    try{states[x.id]=(await backend.rpc('admin_captain_payment_request',{p_id:x.id}))?.status;}
    catch{/* Still unknown. Never infer approval from absence. */}
   }
  }
  for(const x of tracked){
   const status=states?.[x.id];
   if(status==='pending')payments.rows.push(x.row);
   else if(PAID[status])x.row={...x.row,status};
  }
 }
 // The home page says the same as this one, from the moment she returns to it.
 function tell(said){
  const now=Object.fromEntries(said.filter(([,x])=>x.status==='fulfilled').map(([name,x])=>[name,x.value]));
  ctx.known({counts:now.decisions?{decisions:now.decisions.all}:{},payments:now.payments?.answer,balances:now.accounts});
 }

 /* ---------- drawing ---------- */
 const when=v=>{const days=Math.round((Date.parse(workDay(Date.now()))-Date.parse(workDay(v)))/864e5);return days<=0?'اليوم':days===1?'أمس':days<=30?'منذ '+span(days,'يوم'):'في '+shortDate(v);};
 // His last round, once they are known.
 function lastSaid(id){
  const {rows,whole}=value('rounds')||{},r=rows?.find(r=>r.captain_id===id),day=r&&when(r.created_at);
  return !r?whole?'لم يغلق جولة بعد':rows?.length?'آخر جولة قبل '+shortDate(rows.at(-1).created_at):'':day==='اليوم'?'أغلق جولته اليوم '+clock(r.created_at):'آخر جولة '+day;
 }
 // What waits for its confirmation may be an expense: then it is called what it is.
 function pending(id){
  const n=waitingFor(id);if(!n)return '';
  const his=value('payments').rows.filter(p=>p.captain_id===id),pays=his.length===n&&his.every(p=>p.kind!=='expense');
  return `له ${counted(n,pays?'دفعة':'طلب','',{bare:true})} قيد التأكيد`;
 }
 const said=(...parts)=>parts.filter(Boolean).join(' · ');
 const mark=(k,x,words,sign='check')=>`<span class="evening-ok${sign==='check'?'':' plain'}${just.has(k+x.id)?' evening-now':''}">${sign?icon(sign):''}<span>${E(words)}</span></span>`;
 // sum: what stays beside the word of how it ended.
 function line(k,x,{action,key,text,amount=null,sum=null,done=[],call='',more=''}){
  const money=x.done?sum:amount,end=(money===null?'':`<strong class="amount">${E(M(money))}</strong>`)+(x.done?mark(k,x,...done):'');
  return `<li class="evening-row${x.done?' done':''}" data-evening-row="${E(x.id)}" ${key}="${E(x.id)}"><button type="button" class="evening-open" data-action="${action}" data-value="${E(x.id)}">
   <span class="evening-copy"><b>${E(x.name)}</b><small>${E(text)}</small></span>${end&&`<span class="evening-end">${end}</span>`}</button>${call}${more}</li>`;
 }
 // The payment form refuses while another payment of his waits, so that one is named instead. When they could not be read, nothing
 // is offered.
 const receive=x=>value('payments')&&!waitingFor(x.id)
  ?`<button type="button" class="evening-side evening-receive" data-action="evening-receive" data-value="${E(x.id)}" aria-label="${E('استلام الدفعة من '+x.name)}">${icon('wallet')}<span>استلام الدفعة</span></button>`:'';
 const LINES={
  payments:x=>line('payments',x,{action:'creq-open',key:'data-creq-row',amount:x.row.amount,sum:x.row.amount,done:PAID[x.row.status]||UNKNOWN,text:said(x.row.kind==='expense'?KINDS.expense:METHODS[x.row.method],ago(x.row.created_at))}),
  decisions:x=>line('decisions',x,{action:'evening-record',key:'data-ops-decision',done:['تم الرد'],text:said('الطلب \u2068#'+x.row.order_no+'\u2069',DECISION_REASONS[x.row.reason]||DECISION_REASONS.other,ago(x.row.created_at))}),
  cash(x){
   const phone=state.data.captains.find(c=>c.id===x.id)?.phone||'',call=callLink(phone,'الكابتن '+x.name,'evening-side',word=>`<span>${word}</span>`);
   return line('cash',x,{action:'finance-captain',key:'data-finance-row',amount:owes(x.id),text:said(lastSaid(x.id),pending(x.id)),done:['لا نقد معه الآن'],call:x.done?'':call,more:x.done?'':receive(x)});
  }};
 const TITLES={payments:'دفعات تنتظر التأكيد',decisions:'قرارات بلا رد',cash:'نقد مع الكباتن'};
 const ENDED={payments:'لا دفعة تنتظر التأكيد',decisions:'لا قرار بلا رد',cash:'لا كابتن معه نقد'};
 const note=k=>k!=='cash'?'':answers.rounds?.error?'تعذّرت قراءة جولاتهم.':'المبلغ الأكبر أولًا، ومعه وقت إغلاق الجولة';
 // The whole list of a section is there. The cash of the captains is a list of this page.
 const ALL={decisions:['ops-open','decisions:open'],payments:['creq-home','']};
 function rows(k){
  const all=lists[k],total=Math.max(all.length,count(k)),part=open.has(k)?all:all.slice(0,SHOWN),[action,to]=ALL[k]||['evening-all',k];
  return `<ul>${part.map(LINES[k]).join('')}</ul>${total>part.length&&!open.has(k)?button('عرض الكل · '+N(total),action,to,'text evening-all',ALL[k]?'arrow-left':'caret-down'):''}`;
 }
 function group(k){
  const under=note(k),head=(end='')=>`<div class="panel-head"><div><h2>${TITLES[k]}</h2>${under?`<p>${under}</p>`:''}</div>${end}</div>`;
  if(failed(k))return `<section class="panel evening-group" data-evening="${k}">${head()}${readError(fault(k),'evening-retry',k)}</section>`;
  if(!lists[k]?.length)return `<p class="panel evening-ended" data-evening="${k}">${icon('check-circle')}<span>${ENDED[k]}</span></p>`;
  const n=count(k);
  return `<section class="panel evening-group" data-evening="${k}">${head(!WAITS.includes(k)?(answers.rounds?.error?button('إعادة المحاولة','evening-retry',k,'text','arrows-clockwise'):''):n?`<span class="badge amber">${N(n)}</span>`:'<span class="badge green">تم</span>')}${rows(k)}</section>`;
 }
 const fault=k=>{const e=NEEDS[k].map(name=>answers[name]?.error).find(Boolean);return arabicError(e,'')||'تعذّر تحميل هذه المجموعة.';};
 // What the captains owe stands on the page in every state: a list with nothing in it never reads as if the money had come.
 function held(){
  const accounts=value('accounts');
  if(!accounts)return `<div class="evening-held" role="status"><span class="evening-held-copy">${icon('wallet')}<b>مع الكباتن الآن</b><small>تعذّر تحميل المبلغ</small></span></div>`;
  const with_=holding(accounts),total=with_.reduce((n,b)=>n+cash(b),0);
  return `<button type="button" class="evening-held" data-action="evening-held" data-value="${with_.length?'due':''}"><span class="evening-held-copy">${icon('wallet')}<b>${with_.length?'مع الكباتن الآن':'لا نقد مع الكباتن الآن'}</b><small>${with_.length?E(counted(with_.length,'كابتن'))+' · لم يُستلم':'حسب حساباتهم'}</small></span><span class="evening-held-end">${with_.length?`<strong class="amount">${E(M(total))}</strong>`:''}${icon('caret-left')}</span></button>`;
 }
 // Nothing waits: what was checked, by name. Cash that is still with the captains is said beside it, and is nothing that waits.
 function clear(){
  const ticks=[...WAITS,...value('accounts')&&!holding(value('accounts')).length?['cash']:[]].map(k=>ENDED[k]);
  return `<section class="panel evening-clear" role="status"><span class="evening-clear-mark">${icon('check-circle')}</span><h2>لا شيء ينتظر في هذه القائمة</h2><ul>${ticks.map(x=>`<li>${icon('check')}<span>${E(x)}</span></li>`).join('')}</ul></section>`;
 }
 const NOTES=`<p class="evening-note">${icon('info')}<span>هذه القائمة لا تُقفل حسابًا، ولا تسجّل نقدًا إلا من «استلام الدفعة» بعد تأكيده. المبالغ هي المستحق على الكباتن حسب حساباتهم، وليست عدًّا للنقد. <button type="button" class="evening-link" data-action="route" data-value="custody-reconciliation">مطابقة العهدة</button> تجري وحدها عند 04:00. يغلق كل كابتن جولته بنفسه من تطبيقه.</span></p>`;
 function page(){
  if(!at&&!GROUPS.some(failed))return eveningFrame();
  const ended=!WAITS.some(k=>failed(k)||count(k)||live(k)),fresh=!WAITS.some(k=>lists[k]?.length);
  // Lines that ended while the page was open keep their places, and the word that all is done comes after them.
  const body=ended&&fresh?clear()+(failed('cash')||lists.cash?.length?group('cash'):''):`<div class="evening-groups"><div>${WAITS.map(group).join('')}</div><div>${group('cash')}</div></div>${ended?clear():''}`;
  return eveningFrame(held()+body+NOTES,at);
 }
 function paint(){
  const slot=document.querySelector('[data-evening-slot]');if(!slot||!ctx.here())return;
  const html=page(),a=document.activeElement,stood=slot.contains(a)&&[a.closest('[data-evening]')?.dataset.evening,a.closest('[data-evening-row]')?.dataset.eveningRow];
  // What she points at, stands on or reads in the middle of the screen stays there while a list above it grows.
  const held=slot.querySelector('.evening-row:hover')||stood&&a.closest('.evening-row')||document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('.evening-row,.evening-group,.evening-ended'),top=held&&slot.contains(held)?held.getBoundingClientRect().top:null;
  if(!slot.firstChild||slot.dataset.drawn!=='page'||!patchHTML(slot,drawn,html))slot.innerHTML=html;
  if(top!==null&&held.isConnected){const moved=held.getBoundingClientRect().top-top;if(Math.abs(moved)>=1)scrollBy({top:moved,behavior:'instant'});}
  slot.dataset.drawn='page';drawn=html;
  // The keyboard and a reader know that an answer is on its way.
  slot.querySelector('[data-action="evening-refresh"]')?.setAttribute('aria-busy',String(!!running));
  ctx.marked();
  // The button she stood on went with the answer.
  if(stood&&!a.isConnected&&(!document.activeElement||document.activeElement===document.body))stand(...stood);
 }
 /** The keyboard on a line: the button named, or the line itself; without the line, the head of its group, then the page's. */
 function stand(k,id,action){
  const slot=document.querySelector('.evening-page');if(!slot)return;
  const group=k&&slot.querySelector(`[data-evening="${k}"]`),line=id&&(group||slot).querySelector(`[data-evening-row="${CSS.escape(id)}"]`);
  const at=line?action&&line.querySelector(`[data-action="${action}"]`)||line.querySelector('.evening-open'):group?.querySelector('h2')||group||slot.querySelector('h1');
  if(!at.matches('button'))at.tabIndex=-1;
  at.focus({preventScroll:true});
 }

 return {
  read,
  // A write, its form that closes and the list behind it each ask: they are one reading. None of them closes a round.
  soon(){clearTimeout(later);later=setTimeout(()=>{if(ctx.here())void read({names:due()});},60);},
  // The next reading leaves out the lines that ended.
  clean(){tidy=true;},
  mount:paint,
  // Whoever comes back finds the page as it was, and what ended meanwhile says so. After a while it is another page.
  enter(){if(Date.now()-leftAt>10*6e4||day!==workDay(Date.now())){answers={};lists={};at=null;open=new Set();}paint();return read();},
  // What others may have changed, without a sign that it reads. rounds: a captain closed his.
  again:(rounds=false)=>read({quiet:true,rounds}),
  readAt:()=>readAt,
  roundsAt:()=>roundsAt,
  stand,
  leave(){clearTimeout(later);clearTimeout(minute);again=null;++turn;running=null;leftAt=Date.now();for(const k in lists)lists[k]=lists[k].filter(x=>!x.done);just=new Set();},
  reset(){clearTimeout(later);clearTimeout(minute);again=null;readAt=roundsAt=0;++turn;running=null;answers={};lists={};at=null;day='';tidy=false;drawn='';just=new Set();open=new Set();leftAt=0;},
  decision:id=>lists.decisions?.find(x=>x.id===id),
  retry(k){return read({names:[...NEEDS[k],...k==='cash'?['rounds']:[]].filter(name=>answers[name]?.error)});},
  // The first of the rest is next for the keyboard.
  all(k){open.add(k);paint();document.querySelectorAll(`[data-evening="${k}"] .evening-open`)[SHOWN]?.focus({preventScroll:true});},
 };
}
