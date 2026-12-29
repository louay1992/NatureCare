// «مرور سريع على ما ينتظر»: what the home page needs of it. Its one line at the head of «يحتاج تدخلك» says how many decisions wait
// for this account and since when, and «ابدأ» opens the oldest of them. The way through them (console-pass-page.js, console-pass.css)
// is loaded when it is first started.
import {escapeHTML as E,counted,ago} from './console-model.js';
import {button,pickupWaits} from './console-views.js';

/** What the pass holds, each by the right that decides it. A membership is activated by a full administrator alone. */
export const PASS_KINDS={
 decision:{of:'طلبات القرار',may:a=>a.canEdit('decisions')},
 creq:{of:'دفعات الكباتن ومصاريفهم',may:a=>a.canEdit('captain-requests')||a.canEdit('finance')},
 price:{of:'طلبات تعديل السعر',may:a=>a.canEdit('orders')},
 pickup:{of:'طلبات القبض',may:a=>a.canEdit('pickups')},
 order:{of:'الطلبات بلا كابتن',may:a=>a.canEdit('orders')},
 membership:{of:'طلبات الانضمام',may:a=>a.full()},
};
/** The kinds this account decides. account: {canEdit(route), full()}; null for one that has no such work at all. */
export const passKinds=account=>account?Object.keys(PASS_KINDS).filter(kind=>PASS_KINDS[kind].may(account)):[];
/** A payment that is matched with a Sham Cash transfer is never confirmed by hand: it is no decision of anybody. */
export const byHand=request=>request.status==='pending'&&!request.tsa_managed;
const first=stamps=>{const known=stamps.map(x=>Date.parse(x)).filter(Number.isFinite);return known.length?new Date(Math.min(...known)).toISOString():null;};
/** {n, oldest} of these rows. */
export const waitingOf=(rows,stamp)=>({n:rows.length,oldest:first(rows.map(x=>x[stamp]))});

// How many of each kind wait and since when, from what the home page has read already: nothing is read for the line. `from`: what the
// number was taken from; null: not known yet; {failed}: its reading failed. open: the open orders (homeOrders).
const pending=rows=>(rows||[]).filter(x=>x.status==='pending');
const listed=(s,id)=>Array.isArray(s.attention?.items)?s.attention.items.find(x=>x.id===id)||{count:0}:null;
const HOME={
 decision(s){const x=s.captainOps?.summary;return !x?null:x.decisionsFailed?{failed:true}:{n:x.decisions,oldest:x.decisionsSince,from:x};},
 creq(s){const x=s.captainRequests?.byHand;return x?{...x,from:x}:s.captainRequests?.summaryFailed?{failed:true}:null;},
 price(s){const x=listed(s,'pricing'),own=waitingOf(pending(s.data.priceRequests),'created_at');return {n:x?Number(x.count):own.n,oldest:x?.oldest||own.oldest,from:s.attention||s.data.priceRequests};},
 pickup(s){
  const all=pending((s.data.earnings?.withdrawals||[]).map(w=>({status:'pending',...w}))),here=waitingOf(all.filter(pickupWaits),'requested_at'),x=listed(s,'withdrawals');
  // The list of the server counts those that are with their captain too.
  return {n:x?Math.max(0,Number(x.count)-(all.length-here.n)):here.n,oldest:here.oldest||x?.oldest,from:s.attention||s.data.earnings};
 },
 order(s,open){const x=listed(s,'waiting'),own=waitingOf(s.data.orders.filter(o=>o.status==='new'&&!o.captain_id),'created_at');return {n:Number(open?.facets.waiting??x?.count??own.n),oldest:x?.oldest||own.oldest,from:open||s.attention};},
 membership(s){const x=listed(s,'memberships'),own=waitingOf(pending(s.data.memberships),'requested_at');return {n:x?Number(x.count):own.n,oldest:x?.oldest||own.oldest,from:s.attention||s.data.memberships};},
};
/**
 * What waits for this account: {n, oldest, unknown: names that could not be counted, ready}. s.pass: {account(), waits, kept, open}: waits
 * are the numbers of a limited account (passReader), kept what the pass itself saw last, which stands until the page reads that
 * kind again.
 */
export function passWaits(s,open=null){
 const kinds=passKinds(s.pass?.account?.()),sum={kinds,n:0,oldest:null,unknown:[],ready:s.loaded};
 for(const kind of kinds){
  let x=s.scoped?s.pass.waits?.[kind]:s.loaded?HOME[kind](s,open):null;const kept=s.pass.kept?.[kind];
  if(kept&&(!x||x.failed||x.from===kept.from))x=kept;
  if(!x){sum.ready=false;continue;}
  if(x.failed){sum.unknown.push(PASS_KINDS[kind].of);continue;}
  if(!(x.n>0))continue;
  sum.n+=x.n;if(x.oldest&&(!sum.oldest||Date.parse(x.oldest)<Date.parse(sum.oldest)))sum.oldest=x.oldest;
 }
 return sum;
}
/** What the number of one kind stands on now: the pass says its own until this changes. */
export const passSource=(s,kind,open=null)=>s.scoped?s.pass.waits?.[kind]?.from:s.loaded?HOME[kind](s,open)?.from:undefined;

/** The number of one kind as the home page has it, to tell that it moved; undefined while it is not known. */
export function passMark(s,kind,open=null){const x=s.scoped?s.pass.waits?.[kind]:s.loaded?HOME[kind](s,open):null;return !x||x.failed?undefined:{n:x.n,said:x.n+'@'+(x.oldest||'')};}

/** «بقي 5، منها 1 لاحقًا». */
export const leftWords=(left,later)=>`بقي ${left}${later?`، منها ${later} لاحقًا`:''}`;
const its=n=>n===1?'':n===2?'أقدمهما ':'أقدمها ';
/** The line. An account that decides none of this has none. */
export function passLine(s,open=null){
 const kinds=passKinds(s.pass?.account?.());if(!kinds.length)return '';
 const on=s.pass.open;let title,said='',start='';
 if(on){title=on.left?counted(on.left,'قرار')+' بانتظارك':'لا قرارات تنتظر الآن';said='المرور مفتوح'+(on.beside?' بجانب الصفحة':'')+(on.left?' · '+leftWords(on.left,on.later):'');}
 else{
  const x=passWaits(s,open);
  if(!x.ready&&!x.n&&!x.unknown.length){title='قرارات بانتظارك';said=s.error?'تعذّر عدّها. يمكن إعادة المحاولة من تحديث الصفحة.':'جارٍ التحميل…';}
  else{
   title=x.n?counted(x.n,'قرار')+' بانتظارك':x.unknown.length?'القرارات المنتظرة':'لا قرارات تنتظر الآن';
   said=[x.n&&x.oldest?its(x.n)+ago(x.oldest):'',x.unknown.length?'تعذّر عدّ '+x.unknown.join(' و'):''].filter(Boolean).join(' · ');
   if(x.n||x.unknown.length)start=button('ابدأ','pass-start','','primary','arrow-left');
  }
 }
 return `<div class="pass-line" data-pass-line role="group" aria-label="مرور سريع على ما ينتظر" tabindex="-1"${start?' data-waits':''}><div><b>${E(title)}</b>${said?`<small>${E(said)}</small>`:''}</div>${start}</div>`;
}
/** Brought up to date where it stands; the button that is being pressed is not built again. */
export function paintPassLine(s,open=null){
 const line=document.querySelector('[data-pass-line]');if(!line)return;
 const now=document.createElement('template');now.innerHTML=passLine(s,open);const next=now.content.firstElementChild;
 if(!next){line.remove();return;}
 line.toggleAttribute('data-waits',next.hasAttribute('data-waits'));
 const words=line.firstElementChild,was=line.querySelector('.button'),will=next.querySelector('.button');
 if(!words.isEqualNode(next.firstElementChild))words.replaceWith(next.firstElementChild);
 if(was&&!will){const held=was===document.activeElement;was.remove();if(held)line.focus({preventScroll:true});}else if(!was&&will)line.append(will);
}

/* ---------- a limited account ---------- */
// Its home page has none of the numbers above, so it reads its own when it opens and after a pass: one page of each kind at most.
const READ={
 async decision(backend){const page=await backend.decisions('open',0);return waitingDecisions(page,offset=>backend.decisions('open',offset));},
 async creq(backend){const page=await backend.rpc('admin_captain_payment_requests',{p_filter:{status:'pending'},p_limit:50,p_offset:0});return page.can_decide===false?{n:0}:waitingRequests(page);},
 // One small answer has both: the orders without a captain, and how many have a request to change their price.
 async order(backend){const page=await backend.orders({statuses:['waiting'],sort:'oldest'},0,1);return {n:Number(page.total)||0,oldest:page.rows?.[0]?.created_at||null,pricing:Number(page.facets?.pricing)||0};},
 async pickup(backend){const book=await backend.pickups({status:'pending'});return waitingOf(pending(book.requests).filter(pickupWaits),'requested_at');},
};
/** The open requests of the captains: how many, and since when. The server lists the newest first, fifty at a time, so with more
    than a page the oldest is on the last one, which is one more small answer. */
export async function waitingDecisions(page,read){
 const n=Number(page?.counts?.open)||0;let rows=page?.rows||[];
 if(n>rows.length&&rows.length)rows=(await read(Math.floor((n-1)/rows.length)*rows.length))?.rows||[];
 return {n,oldest:first(rows.map(x=>x.created_at))};
}
/** The payments and the expenses that wait for a hand, of the first of them (the oldest): the rest are counted as they are. */
export function waitingRequests(page){
 const rows=page?.rows||[],mine=rows.filter(byHand);
 return {n:Math.max(mine.length,(Number(page?.counts?.pending)||0)-(rows.length-mine.length)),oldest:first(mine.map(x=>x.created_at))};
}
export function passReader({state,backend,session,changed}){
 let turn=0;
 return async function read(){
  const kinds=passKinds(state.pass.account()),mine=++turn,opened=session();if(!state.scoped||!kinds.length)return;
  const ask=[...new Set(kinds.map(kind=>kind==='price'?'order':kind))],got=await Promise.allSettled(ask.map(kind=>READ[kind](backend)));
  if(mine!==turn||opened!==session())return;
  const waits={};
  got.forEach((x,i)=>{waits[ask[i]]=x.status==='fulfilled'?{...x.value,from:x.value}:{failed:true};});
  if(kinds.includes('price')){const x=waits.order;waits.price=x.failed?x:{n:x.pricing,oldest:null,from:x};}
  state.pass.waits=waits;changed();
 };
}
