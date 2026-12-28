// «ما بقي قبل نهاية اليوم»: one page of what still waits before the working day ends at 04:00 in Damascus. Captains who hold cash
// and sent no round today, rounds without a review, payments without a confirmation and decisions without an answer. It closes no
// account and moves no money: each line opens its own record, and the forms are the ones the sections have.
// Loaded when the page is first opened; the line on the home page and the rules of the day are in console-evening.js.
import {escapeHTML as E,number as N,money as M,ago,counted} from './console-model.js';
import {shortDate} from './console-format.js';
import {icon,button,readError} from './console-views.js';
import {callLink} from './console-contact.js';
import {arabicError} from './console-errors.js';
import {patchHTML} from './console-live-view.js';
import {DECISION_REASONS} from './console-captain-ops.js';
import {KINDS,METHODS,REQUEST_PAGE} from './console-captain-requests.js';
import {FOLLOWED_FROM,ROUNDS_PAGE,followed,workDay,holding,missingRounds,roundsOfDay,sentToday,eveningFrame} from './console-evening.js';

// Eight lines of a group stand on the page, the rest behind «عرض الكل».
const SHOWN=8,GROUPS=['missing','review','payments','decisions'];
const cash=b=>Number(b?.balance)||0;
// The rounds and the decisions come newest first, so the longest waits are on the last page. One that arrives between two reads
// moves the pages: the last one is asked for again until the count stands.
async function oldest(read,total){
 for(let offset=0,tries=0;;){
  const page=await read(offset);if(!Array.isArray(page?.rows))throw Error('تعذّر التحميل. يمكن إعادة المحاولة.');
  const all=Number(total(page))||0,last=Math.max(0,all-ROUNDS_PAGE);
  if(last===offset||++tries>4)return {all,rows:[...page.rows].reverse()};
  offset=last;
 }
}
const READS={
 accounts:b=>b.captainBalances(),
 rounds:b=>roundsOfDay(offset=>b.rounds(null,'all',offset)),
 review:b=>oldest(offset=>b.rounds(null,'submitted',offset),x=>x.open),
 async payments(b){
  const x=await b.rpc('admin_captain_payment_requests',{p_filter:{status:'pending'},p_limit:REQUEST_PAGE,p_offset:0});
  if(!Array.isArray(x?.rows))throw Error('تعذّر التحميل. يمكن إعادة المحاولة.');
  return {all:Number(x.counts?.pending)||0,rows:x.rows,by:x.pending_by_captain||{}};},
 decisions:b=>oldest(offset=>b.decisions('open',offset),x=>x.counts?.open),
};
// What each group is made of: a read that failed is said in its group alone.
const NEEDS={missing:['accounts','rounds'],review:['review'],payments:['payments'],decisions:['decisions'],cash:['rounds']};

export function createEvening(ctx){
 const {state,backend}=ctx;
 // answers: {name: {value}|{error}}, each read by itself. lists: the lines of the page, which keep their places until it is left.
 let answers={},lists={},at=null,day='',early=false,tidy=false,turn=0,running=null,later,drawn='',just=new Set(),open=new Set(),leftAt=0;
 const value=name=>answers[name]?.value??null;
 const failed=k=>NEEDS[k].some(name=>answers[name]?.error);

 /* ---------- what the answers say ---------- */
 const lastRound=id=>value('rounds')?.rows.find(r=>r.captain_id===id);
 // What he owes by his account. Without the balances, what his last round says of it now.
 const owes=id=>value('accounts')?cash(value('accounts').find(b=>b.captain_id===id)):Number(lastRound(id)?.custody_now)||0;
 const waitingFor=id=>Number(value('payments')?.by[id]?.count)||0;
 function build(){
  const accounts=value('accounts'),rounds=value('rounds'),review=value('review'),payments=value('payments'),decisions=value('decisions'),today=rounds?sentToday(rounds.rows):[];
  const now={
   missing:accounts&&rounds?missingRounds(accounts,today.map(r=>r.captain_id)).map(b=>({id:b.captain_id,captain:b.captain_id,name:b.name})):null,
   review:review&&review.rows.map(r=>({id:r.id,captain:r.captain_id,name:r.captain,row:r})),
   payments:payments&&payments.rows.map(p=>({id:p.id,captain:p.captain_id,name:p.captain,row:p})),
   decisions:decisions&&decisions.rows.map(d=>({id:d.id,captain:d.captain_id,name:d.captain,row:d}))};
  for(const k of GROUPS)if(now[k])lists[k]=keep(k,lists[k],now[k]);
  // His round of today was reviewed and the cash is still with him: a review receives no money. A round reviewed on this page
  // says so in its own line.
  const seen=new Set(),said=new Set((lists.review||[]).map(x=>x.id)),still=today.filter(r=>!seen.has(r.captain_id)&&seen.add(r.captain_id)&&r.status==='acknowledged'&&!said.has(r.id)&&owes(r.captain_id)>0);
  if(rounds)lists.cash=keep('cash',lists.cash,still.sort((a,b)=>owes(b.captain_id)-owes(a.captain_id)).map(r=>({id:r.id,captain:r.captain_id,name:r.captain,row:r})));
 }
 // A line that no longer waits keeps its place and says what happened to it; one that came meanwhile stands last.
 function keep(k,before,now){
  if(!before)return now;
  const by=new Map(now.map(x=>[x.id,x])),kept=before.map(x=>{const y=by.get(x.id);by.delete(x.id);if(!y&&!x.done)just.add(k+x.id);return y||{...x,done:true};});
  return [...kept,...by.values()];
 }
 const live=k=>(lists[k]||[]).filter(x=>!x.done).length;
 // The server's own count. Before the evening the captains wait outside it.
 const count=k=>k==='missing'?followed()?live(k):0:value(k)?.all??0;

 /* ---------- reading ---------- */
 // clean: the lines that ended go, and the rest stand by their wait again. names: only what failed.
 async function read({names=Object.keys(READS),clean=false}={}){
  if(running)names=[...new Set([...names,...running])];
  tidy||=clean;
  clearTimeout(later);const mine=++turn,session=ctx.session();running=names;paint();
  const said=await Promise.allSettled(names.map(name=>Promise.resolve().then(()=>READS[name](backend))));
  if(mine!==turn||session!==ctx.session()||!ctx.here())return;
  running=null;
  names.forEach((name,i)=>{answers[name]=said[i].status==='fulfilled'?{value:said[i].value}:{error:said[i].reason};});
  if(tidy||day!==workDay(Date.now()))lists={};
  tidy=false;
  day=workDay(Date.now());
  if(said.some(x=>x.status==='fulfilled'))at=Date.now();
  build();paint();just=new Set();ctx.painted();
 }

 /* ---------- drawing ---------- */
 const when=v=>{const days=Math.round((Date.parse(workDay(Date.now()))-Date.parse(workDay(v)))/864e5);return days<=0?'اليوم':days===1?'أمس':ago(v);};
 function lastSaid(id){
  const r=lastRound(id),{rows,whole}=value('rounds')||{};
  return r?'آخر جولة '+when(r.created_at):whole?'لم يرسل جولة بعد':rows?.length?'آخر جولة قبل '+shortDate(rows.at(-1).created_at):'';
 }
 // What waits for its confirmation may be an expense: then it is called what it is.
 function pending(id){
  const n=waitingFor(id);if(!n)return '';
  const his=value('payments').rows.filter(p=>p.captain_id===id),pays=his.length===n&&his.every(p=>p.kind!=='expense');
  return `له ${counted(n,pays?'دفعة':'طلب','',{bare:true})} قيد التأكيد`;
 }
 const said=(...parts)=>parts.filter(Boolean).join(' · ');
 const mark=(k,x,words)=>`<span class="evening-ok${just.has(k+x.id)?' evening-now':''}">${icon('check')}<span>${E(words)}</span></span>`;
 function line(k,x,{action,key,text,amount=null,done='',call='',more=''}){
  return `<li class="evening-row${x.done?' done':''}" data-evening-row="${E(x.id)}" ${key}="${E(x.id)}"><button type="button" class="evening-open" data-action="${action}" data-value="${E(x.id)}"${action.startsWith('evening-')?` data-group="${k}"`:''}>
   <span class="evening-copy"><b>${E(x.name)}</b><small>${E(text)}</small></span>${x.done?mark(k,x,done):amount===null?'':`<strong class="amount">${E(M(amount))}</strong>`}</button>${call}${more}</li>`;
 }
 // The payment form refuses while another payment of his waits, so that one is named instead. When they could not be read, nothing
 // is offered. Of two rounds of one captain the last one has the button.
 const receive=x=>owes(x.captain)>0&&value('payments')&&!waitingFor(x.captain)&&(lastRound(x.captain)?.id??x.id)===x.id
  ?`<button type="button" class="evening-side evening-receive" data-action="evening-receive" data-value="${E(x.captain)}" aria-label="${E('استلام الدفعة من '+x.name)}">${icon('wallet')}<span>استلام الدفعة</span></button>`:'';
 const LINES={
  missing(x){
   const phone=state.data.captains.find(c=>c.id===x.captain)?.phone||'',call=x.done?'':callLink(phone,'الكابتن '+x.name,'evening-side',word=>`<span>${word}</span>`);
   const came=sentToday(value('rounds')?.rows||[]).some(r=>r.captain_id===x.captain);
   return line('missing',x,{action:'finance-captain',key:'data-finance-row',amount:owes(x.captain),call,done:came?'وصلت جولته':'لا نقد معه الآن',
    text:said(x.done&&came&&owes(x.captain)>0?'ما زال معه '+M(owes(x.captain)):lastSaid(x.captain),pending(x.captain))});
  },
  review(x){
   const still=owes(x.captain),known=value('accounts')||lastRound(x.captain);
   return line('review',x,{action:'evening-record',key:'data-ops-round',amount:x.row.snapshot?.money?.closing??0,done:'رُوجعت',more:x.done?receive(x):'',
    text:!x.done?'وصلت '+ago(x.row.created_at):!known?'':still>0?said('ما زال معه '+M(still),pending(x.captain)):'لا نقد معه الآن'});
  },
  payments:x=>line('payments',x,{action:'creq-open',key:'data-creq-row',amount:x.row.amount,done:'تم',text:said(x.row.kind==='expense'?KINDS.expense:METHODS[x.row.method],ago(x.row.created_at))}),
  decisions:x=>line('decisions',x,{action:'evening-record',key:'data-ops-decision',done:'تم الرد',text:said('الطلب \u2068#'+x.row.order_no+'\u2069',DECISION_REASONS[x.row.reason]||DECISION_REASONS.other,ago(x.row.created_at))}),
  cash(x){
   const still=owes(x.captain);
   return line('cash',x,{action:'evening-record',key:'data-ops-round',amount:still,done:still>0?'أرسل جولة جديدة':'لا نقد معه الآن',text:said('رُوجعت',pending(x.captain)),more:x.done?'':receive(x)});
  }};
 const TITLES={missing:'كباتن لم تصل جولتهم',review:'جولات تنتظر المراجعة',payments:'دفعات تنتظر التأكيد',decisions:'قرارات بلا رد',cash:'نقد لم يُستلم'};
 const ENDED={missing:'لا كابتن معه نقد بلا جولة اليوم',review:'لا جولة تنتظر المراجعة',payments:'لا دفعة تنتظر التأكيد',decisions:'لا قرار بلا رد'};
 const NOTE={missing:'معهم نقد ولم يرسلوا جولة اليوم',cash:'رُوجعت جولاتهم اليوم، والنقد ما زال معهم'};
 // The whole list of a section is there. The captains without a round and the cash that stayed are lists of this page alone.
 const ALL={review:['ops-open','rounds:submitted'],decisions:['ops-open','decisions:open'],payments:['creq-home','']};
 function rows(k){
  const all=lists[k],total=Math.max(all.length,k==='missing'||k==='cash'?0:count(k)),part=open.has(k)?all:all.slice(0,SHOWN),[action,to]=ALL[k]||['evening-all',k];
  return `<ul>${part.map(LINES[k]).join('')}</ul>${total>part.length&&!open.has(k)?button('عرض الكل · '+N(total),action,to,'text evening-all',ALL[k]?'arrow-left':'caret-down'):''}`;
 }
 function group(k){
  const head=(end='')=>`<div class="panel-head"><div><h2>${TITLES[k]}</h2>${NOTE[k]?`<p>${NOTE[k]}</p>`:''}</div>${end}</div>`;
  if(failed(k))return `<section class="panel evening-group" data-evening="${k}">${head()}${readError(fault(k),'evening-retry',k)}</section>`;
  const list=lists[k]||[];
  if(!list.length)return k==='cash'?'':`<p class="panel evening-ended" data-evening="${k}">${icon('check-circle')}<span>${ENDED[k]}</span></p>`;
  if(k==='missing'&&!followed()&&live(k))return `<details class="panel evening-early" data-evening="missing"${early?' open':''}><summary><span><b>جولات المساء لم تبدأ بعد</b><small>${E(counted(live(k),'كابتن'))} ${live(k)===1?'معه':live(k)===2?'معهما':'معهم'} نقد · تُتابع من ${FOLLOWED_FROM}</small></span>${icon('caret-down')}</summary>${rows(k)}</details>`;
  const n=count(k);
  return `<section class="panel evening-group" data-evening="${k}">${head(k==='cash'?'':n?`<span class="badge amber">${N(n)}</span>`:'<span class="badge green">تم</span>')}${rows(k)}</section>`;
 }
 const fault=k=>{const e=NEEDS[k].map(name=>answers[name]?.error).find(Boolean);return arabicError(e,'')||'تعذّر تحميل هذه المجموعة.';};
 // What the captains owe stands on the page in every state: a list with nothing in it never reads as if the money had come.
 function held(){
  const accounts=value('accounts');
  if(!accounts)return `<div class="evening-held" role="status"><span class="evening-held-copy">${icon('wallet')}<b>مع الكباتن الآن</b><small>تعذّر تحميل المبلغ</small></span></div>`;
  const with_=holding(accounts),total=with_.reduce((n,b)=>n+cash(b),0);
  return `<button type="button" class="evening-held" data-action="route" data-value="finance"><span class="evening-held-copy">${icon('wallet')}<b>${with_.length?'مع الكباتن الآن':'لا نقد مع الكباتن الآن'}</b><small>${with_.length?E(counted(with_.length,'كابتن'))+' · لم يُستلم':'حسب حساباتهم'}</small></span><span class="evening-held-end">${with_.length?`<strong class="amount">${E(M(total))}</strong>`:''}${icon('caret-left')}</span></button>`;
 }
 // Nothing waits: what was checked, by name.
 function clear(){
  const sent=sentToday(value('rounds').rows).length,anyone=holding(value('accounts')).length;
  const ticks=[sent?counted(sent,'جولة')+(sent===1?' وصلت اليوم ورُوجعت':sent===2?' وصلتا اليوم ورُوجعتا':' وصلت اليوم ورُوجعت'):'لا جولات اليوم',anyone?'كل من معه نقد أرسل جولته':'لا كابتن معه نقد',ENDED.payments,ENDED.decisions];
  return `<section class="panel evening-clear" role="status"><span class="evening-clear-mark">${icon('check-circle')}</span><h2>لا شيء ينتظر في هذه القائمة</h2><ul>${ticks.map(x=>`<li>${icon('check')}<span>${E(x)}</span></li>`).join('')}</ul></section>`;
 }
 const NOTES=`<p class="evening-note">${icon('info')}<span>قائمة متابعة فقط: لا تُقفل حسابًا ولا تنقل مالًا. المبالغ هي المستحق على الكباتن حسب حساباتهم، وليست عدًّا للنقد. <button type="button" class="evening-link" data-action="route" data-value="custody-reconciliation">مطابقة العهدة</button> تجري وحدها عند 04:00.</span></p>`;
 function page(){
  if(!at&&!GROUPS.some(k=>failed(k)))return eveningFrame();
  const ended=!GROUPS.some(k=>failed(k)||count(k)||live(k)),fresh=!GROUPS.some(k=>lists[k]?.length);
  const [first,second]=[['missing','review'],['payments','decisions']].map(all=>all.map(group).join(''));
  // Lines that ended while the page was open keep their places, and the word that all is done comes after them.
  const body=ended&&fresh?`<div class="evening-groups"><div>${clear()}</div><div>${group('cash')}</div></div>`:`<div class="evening-groups"><div>${first}</div><div>${second}${group('cash')}</div></div>${ended?clear():''}`;
  return eveningFrame(held()+body+NOTES,at);
 }
 function paint(){
  const slot=document.querySelector('[data-evening-slot]');if(!slot||!ctx.here())return;
  const html=page();
  if(!slot.firstChild||slot.dataset.drawn!=='page'||!patchHTML(slot,drawn,html))slot.innerHTML=html;
  slot.dataset.drawn='page';drawn=html;
  // The keyboard and a reader know that an answer is on its way.
  slot.querySelector('[data-action="evening-refresh"]')?.setAttribute('aria-busy',String(!!running));
  ctx.marked();
 }

 // A page drawn again keeps the group she opened.
 document.addEventListener('toggle',e=>{if(e.target.matches?.('.evening-early'))early=e.target.open;},true);
 return {
  read,
  // A write, its form that closes and the list behind it each ask: they are one reading.
  soon(){clearTimeout(later);later=setTimeout(()=>{if(ctx.here())void read();},60);},
  // The next reading leaves out the lines that ended.
  clean(){tidy=true;},
  mount:paint,
  // Whoever comes back finds the page as it was, and what ended meanwhile says so. After a while it is another page.
  enter(){if(Date.now()-leftAt>10*6e4||day!==workDay(Date.now())){answers={};lists={};at=null;open=new Set();}paint();return read();},
  leave(){clearTimeout(later);++turn;running=null;leftAt=Date.now();for(const k in lists)lists[k]=lists[k].filter(x=>!x.done);just=new Set();},
  reset(){clearTimeout(later);++turn;running=null;answers={};lists={};at=null;day='';early=tidy=false;drawn='';just=new Set();open=new Set();leftAt=0;},
  row:(k,id)=>lists[k]?.find(x=>x.id===id),
  waits:()=>value('review')?.all||0,
  retry(k){return read({names:NEEDS[k].filter(name=>answers[name]?.error)});},
  // The first of the rest is next for the keyboard.
  all(k){open.add(k);paint();document.querySelectorAll(`[data-evening="${k}"] .evening-open`)[SHOWN]?.focus({preventScroll:true});},
 };
}
