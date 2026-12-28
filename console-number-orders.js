// The orders of a phone number (admin_customer_by_phone, 20261231034000), counted and worded once for the two places that say
// them: under the phone of an open order, where they are one line opened in place, and in a new order (console-order-create.js).
// They are found by the number alone: a customer with two numbers is two, and a shared number brings its owners together.
import {escapeHTML as E,money as M,number as N,counted,longDate} from './console-model.js';
import {icon,button} from './console-views.js';
import {statusPill} from './console-orders.js';
import {normalizeSyrianMobileInput,validateSyrianMobile} from './syrian-mobile.js';

/** How the server counts: an order is on its way until it is one of these. */
export const CLOSED=new Set(['delivered','returned','cancelled']);
/** The same as a filter of the orders' list; «followup» has the states that are neither (order_status_sql, 20261224010000). */
export const COMING=['new','assigned','in_delivery','followup'];
export const NUMBER_SAYS={asking:'جارٍ قراءة طلبات الرقم…',failed:'تعذّرت قراءة طلبات الرقم.',first:'أول طلب بهذا الرقم'};
const others=n=>counted(n,'طلب','آخر',{bare:true});
/** «6 طلبات أخرى بهذا الرقم». «Other», not «earlier»: the order on the screen may be an old one with newer orders after it. */
export const ordersOfNumber=n=>others(n)+' بهذا الرقم';
/** «طلب آخر لم يصل بعد»; alone: the line above already said how many. */
export const notArrived=(n,{alone=false}={})=>(alone?'':others(n)+' ')+(n===2?'لم يصلا':n%100>2&&n%100<11?'لم تصل':'لم يصل')+' بعد';
/** The number in the form the server searches by, or '' for what is not one: a masked number, or one of another country. */
export function searchable(value){
 const mobile=validateSyrianMobile(value,{allowLegacyFormat:true,allowLegacyPrefix:true}),typed=normalizeSyrianMobileInput(value);
 return mobile.valid?mobile.local:/^0\d{8,9}$/.test(typed)?typed:'';
}
/** The answer about a number, without `here`, the order on the screen: {total, coming, delivered, returned, cancelled, rows}, the
    ones on their way first. `here` leaves by the state the answer has for it, and by its own when it is older than the five that came. */
export function otherOrders(her,here=null){
 const rows=her?.orders||[],past=k=>Number(her?.past?.[k])||0,n={coming:Number(her?.open)||0,delivered:past('delivered'),returned:past('returned'),cancelled:past('cancelled')};
 if(here){const status=rows.find(o=>o.id===here.id)?.status??here.status,kind=CLOSED.has(status)?status:'coming';n[kind]=Math.max(0,n[kind]-1);}
 const left=rows.filter(o=>o.id!==here?.id);
 return {...n,total:n.coming+n.delivered+n.returned+n.cancelled,rows:[...left.filter(o=>!CLOSED.has(o.status)),...left.filter(o=>CLOSED.has(o.status))]};
}

const showThem=n=>n===1?'عرضه':n===2?'عرضهما':'عرضها كلها';
const quiet=(sign,body,says=true)=>`<div class="number-orders is-quiet"${says?' data-says':''}>${icon(sign)}${body}</div>`;
const all=phone=>button('كل طلبات الرقم','number-orders-all',phone,'secondary','list');
// The answer names no captain, so a new order is «جديد» here and never «بلا كابتن».
function orderRow(o,opening){
 const [first,...more]=o.products||[],wait=o.id===opening;
 return `<button type="button" class="number-order" data-action="number-order" data-value="${E(o.id)}"${wait?' aria-busy="true"':''}><span class="number-order-top"><bdi dir="ltr">#${E(o.order_no)}</bdi><small>${E(longDate(o.created_at))}</small>${statusPill({captain_id:true,...o})}</span>
  <span class="number-order-what">${wait?`<span class="number-order-wait">${icon('arrows-clockwise')}جارٍ فتح الطلب…</span>`:first?`<span class="number-order-goods"><span>${E(first.name)}</span><small>× ${N(first.qty)}${more.length?' و'+E(counted(more.length,'منتج','آخر',{bare:true})):''}</small></span>`:'<small>لا منتجات مسجلة</small>'}<b>${o.total==null?'':M(o.total)}</b></span></button>`;
}
// `order`: the rows as they stood while they were open, by id. An answer that comes then moves none of them.
function record(her,here,phone,{open,order,opening}){
 const n=otherOrders(her,here),at=o=>{const i=order.indexOf(o.id);return i<0?order.length:i;};
 if(order)n.rows.sort((a,b)=>at(a)-at(b));
 if(!n.total)return quiet('star-four',`<span>${NUMBER_SAYS.first}</span>`);
 const shown=n.rows.filter(o=>!CLOSED.has(o.status)).length,ended=[['delivered','سُلّم'],['returned','أُرجع'],['cancelled','أُلغي']].filter(([k])=>n[k]).map(([k,word])=>`<span>${word} ${N(n[k])}</span>`).join(' · ');
 const coming=alone=>`<span class="number-orders-coming">${icon('warning-circle')}${notArrived(n.coming,{alone})}</span>`;
 return `<div class="number-orders" data-says><button type="button" class="number-orders-line" data-action="number-orders-toggle" data-value="${E(here.id)}" aria-expanded="${open}" aria-controls="number-orders-body">${icon('clock-counter-clockwise')}<span><b>${ordersOfNumber(n.total)}</b><small>${n.coming?coming(n.coming===n.total):''}${ended?`<span>${ended}</span>`:''}</small></span>${icon('caret-down')}</button>
  <div class="number-orders-body" id="number-orders-body"${open?'':' hidden'}>${
   // Only her last five orders come with the answer: one on its way that is older has a way of its own.
   n.coming>shown?`<p class="number-orders-hidden">${coming(false)}${button(showThem(n.coming),'number-orders-coming',phone,'text')}</p>`:''}${n.rows.map(o=>orderRow(o,opening)).join('')}
   ${her.first_order_at?`<p class="number-orders-since">أول طلب بهذا الرقم في ${E(longDate(her.first_order_at))}</p>`:''}
   <div class="number-orders-foot">${all(phone)}${button('طلب جديد بالرقم','number-orders-new',phone,'secondary','plus')}</div></div></div>`;
}

/** Keeps the line of the order that is open in `sheet`, in the place its page leaves for it ([data-number-orders], console-orders.js).
    may(): the account may ask about a number. offered(): the server knows the question. ask(phone) → its answer. */
export function numberOrders(sheet,{may,offered,ask}){
 // What was answered, by number, while the window is open; the orders whose line is open; and the order that was asked for last.
 const heard=new Map(),opened=new Set(),drawn=new WeakMap();let asked='',opening='',timer=null;
 const place=()=>sheet.querySelector('[data-number-orders]');
 const here=at=>({id:at.dataset.numberOrders,status:at.dataset.status});
 function view(at,phone){
  if(!phone||!offered())return '';
  const entry=heard.get(phone),order=here(at);
  if(!may()||entry?.state==='refused')return quiet('list',button('كل طلبات الرقم','number-orders-all',phone,'text'),false);
  // By its state when it was asked about: the numbers are of that moment, until the next answer comes.
  if(entry?.answer)return entry.answer.known===true?record(entry.answer,entry.of?.id===order.id?entry.of:order,phone,{open:opened.has(order.id),order:entry.order?.of===order.id&&entry.order.rows,opening}):entry.answer.known===false?quiet('star-four',`<span>${NUMBER_SAYS.first}</span>`):'';
  // The note about a returning customer (.trusted-note) stands in for the line that has nothing to say, also while it is asked again.
  if(entry?.state==='failed')return quiet('warning-circle',`<span role="status">${NUMBER_SAYS.failed}</span>${button('إعادة المحاولة','number-orders-retry',phone,'text')}`,false);
  return `<div class="number-orders is-asking"${entry?.failed?'':' data-says'} aria-busy="true"><span class="sr-only">${NUMBER_SAYS.asking}</span>${icon('clock-counter-clockwise')}<span aria-hidden="true"><i></i><i></i></span></div>`;
 }
 function paint(){
  const at=place();if(!at)return;
  const html=view(at,searchable(at.dataset.phone));if(drawn.get(at)===html)return;
  const focused=document.activeElement,stood=at.contains(focused),key=focused?.dataset;
  at.innerHTML=html;drawn.set(at,html);if(!stood)return;
  // The keyboard stays where it was, or on the line that took the place of what was pressed.
  const same=[...at.querySelectorAll('[data-action]')].find(b=>b.dataset.action===key.action&&b.dataset.value===key.value),to=same||at.querySelector('.number-orders-line')||at.firstElementChild;
  if(to&&!to.matches('button'))to.tabIndex=-1;to?.focus({preventScroll:true});
 }
 async function read(phone,of){
  const entry=heard.get(phone)||{},turn=entry.turn=(entry.turn||0)+1,current=()=>heard.get(phone)===entry&&entry.turn===turn;
  heard.set(phone,entry);if(entry.state!=='known')entry.state='asking';paint();
  try{
   const answer=await ask(phone);if(!current())return;
   const at=place();
   entry.order=entry.answer&&at&&opened.has(here(at).id)?{of:here(at).id,rows:[...at.querySelectorAll('.number-order')].map(b=>b.dataset.value)}:null;
   Object.assign(entry,{state:'known',answer,of});
  }
  // What was read a moment ago stays when it could not be read again.
  catch(e){if(current()){entry.state=e?.code==='PT403'?'refused':entry.answer?'known':'failed';entry.failed=entry.state==='failed';}}
  paint();
 }
 const known=()=>{const at=place(),phone=at&&searchable(at.dataset.phone),entry=heard.get(phone);return entry?.answer?{at,phone,entry}:null;};
 function again(){
  clearTimeout(timer);timer=null;
  const at=place(),phone=at&&searchable(at.dataset.phone);if(phone&&may()&&offered()&&heard.get(phone)?.state!=='refused')void read(phone,here(at));
 }
 // A signal and the list that is read for it come together, and one question answers both.
 const soon=()=>{timer??=setTimeout(again,400);};
 return {
  /** After every drawing of the order: the line as it is known. It is asked for again once the order, its state or its number is
      another. passing: she may be on her way to the next order, so nothing is asked yet. */
  sync({passing=false}={}){
   const at=place();if(!at)return;
   const phone=searchable(at.dataset.phone),of=here(at),key=[of.id,of.status,phone].join(' ');
   paint();if(passing||!phone||!offered()||!may()||key===asked)return;
   asked=key;void read(phone,of);
  },
  /** «تحديث» and «إعادة المحاولة»: the number is asked about again. What was read stays until the answer comes. */
  again,
  /** An order changed, or something the server did not name (id null). */
  changed(id){const now=known();if(now&&id!==here(now.at).id&&(id==null||now.entry.answer.orders?.some(o=>o.id===id)))soon();},
  /** A list was read: it may know a newer state of these orders, or an order of the number that came after them. Each is a
      reason once, as the list may be the older of the two. */
  listed(rows){
   const now=known();if(!now||!rows)return;
   const {entry,phone}=now,news=rows.filter(o=>o.id!==here(now.at).id&&(entry.answer.orders?.some(x=>x.id===o.id&&x.status!==o.status)
    ||searchable(o.customer_phone)===phone&&new Date(o.created_at)>new Date(entry.answer.last_order_at))).map(o=>o.id+o.status).join();
   if(news&&news!==entry.news){entry.news=news;soon();}
  },
  /** The order whose row was pressed is being read ('' when it came): its row says so. */
  opening(id){opening=id;paint();},
  /** moves: pressed with a finger or a pointer, and motion is wanted. */
  toggle({moves=false}={}){
   const at=place();if(!at?.querySelector('.number-orders-line'))return;
   const {id}=here(at),open=!opened.has(id),entry=heard.get(searchable(at.dataset.phone));
   // Opened anew, the ones that have not arrived are first again.
   if(open&&entry?.order){entry.order=null;paint();}
   opened[open?'add':'delete'](id);
   const box=at.querySelector('.number-orders'),line=box.querySelector('.number-orders-line');
   box.classList.toggle('is-moving',moves);line.setAttribute('aria-expanded',String(open));box.querySelector('.number-orders-body').hidden=!open;
   drawn.set(at,view(at,searchable(at.dataset.phone)));
  },
  /** What is needed to open the same orders again as they were left, and the way back to it. */
  left:()=>({heard:[...heard],opened:[...opened]}),
  back(was){for(const [phone,entry] of was.heard)heard.set(phone,entry);for(const id of was.opened)opened.add(id);},
  /** The window closed, or the session ended: nothing of a customer waits here for the next order. */
  forget(){heard.clear();opened.clear();asked=opening='';clearTimeout(timer);timer=null;}
 };
}
