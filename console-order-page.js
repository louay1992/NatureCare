// The order's own page answers a caller: where the order is and who has it, when it comes and how much she pays, in words at the
// top; the action that comes next in the bar under it; and on a phone the others in a sheet behind «إجراءات أخرى».
// orderSheet() (console-forms.js) draws the page; watchOrderPage() is called once by the page (console-app.js).
import {escapeHTML as E,money as M,amount,dayWord,hourWord} from './console-model.js';
import {icon} from './console-views.js';
import {appointmentMissed,postponedNote} from './console-postponed.js';
import {etaWords} from './console-supply.js';

// ---- The answer, in words ----
const valid=v=>v!=null&&v!==''&&Number.isFinite(Date.parse(v));
// «أمس الساعة 3», «في 20 كانون الأول الساعة 3».
const moment=(v,now)=>{const day=dayWord(v,now);return `${/^\d/.test(day)?'في ':''}${day} ${hourWord(v,{alone:true})}`;};
const planned=(v,now)=>`${Date.parse(v)<now?'فات الوقت الذي حدّده الكابتن':'الوقت الذي حدّده الكابتن'}: ${moment(v,now)}.`;
const CANCELLED={admin:'ألغته الإدارة',captain:'ألغاه الكابتن',marketer:'ألغته المسوّقة',system:'أُلغي تلقائيًا'};
const shipped=o=>o.fulfillment_type==='shipping'||o.payment?.fulfillment==='shipping';
// The lists carry the payment as one object; an order read from the open orders alone, field by field.
const paymentOf=o=>o.payment||(o.payment_method?{method:o.payment_method,status:o.payment_status,tsa_managed:o.tsa_managed,tsa_review:o.tsa_review}:null);
const prepaid=p=>!!p&&(p.tsa_managed||p.method==='shamcash_prepaid'),settled=p=>prepaid(p)&&p.status==='paid';
const waiting=o=>o.status==='new'&&!o.captain_id&&!o.captain;
const live=o=>['new','assigned','in_delivery','no_answer','closed','other'].includes(o.status);

/** Whether the customer still owes the amount: not once it is paid, delivered or cancelled. */
export const owed=o=>live(o)&&!settled(paymentOf(o));
function where(o,now,name,at){
 const captain=o.captain?'الكابتن '+name(o.captain):'الكابتن',end=o.delivered_at&&o.status==='delivered'?o.delivered_at:o.status_at,when=valid(end)?' '+at(end):'';
 if(waiting(o))return 'لم يُسند لكابتن بعد، فلا موعد للتوصيل.';
 switch(o.status){
  case 'new':case 'assigned':return shipped(o)?`لدى ${captain}، ولم يُسلَّم لشركة الشحن بعد.`:`أُسند لل${captain.slice(2)}، ولم يخرج للتوصيل بعد.`;
  // Postponed to a later day: it is with him, and did not go out.
  case 'in_delivery':return shipped(o)?`لدى شركة الشحن، ويتابعه ${captain}.`:valid(o.postponed?.deliver_from)&&!appointmentMissed(o.postponed,now)?`مع ${captain}.`:`خرج للتوصيل مع ${captain}.`;
  case 'no_answer':return `مع ${captain}، ولم يرد الزبون في آخر محاولة.`;
  case 'closed':return `مع ${captain}، وموبايل الزبون مغلق.`;
  case 'other':return `مع ${captain}، والسبب في سجل الطلب.`;
  case 'delivered':return shipped(o)?`استلمه الزبون من شركة الشحن${when}.`:o.captain?`سلّمه ${captain}${when}.`:`سُلّم الطلب${when}.`;
  case 'cancelled':return `${CANCELLED[o.cancelled_by]||'أُلغي الطلب'}${when}، ولن يُوصَّل.`;
  case 'returned':return `أُرجع الطلب${when}.`;
  case 'rejected':return `رُفض الطلب${when}، ولن يُوصَّل.`;
 }
 return '';
}
function pays(o,sum){
 const p=paymentOf(o);
 if(o.order_source==='personal_wallet')return live(o)||o.status==='delivered'?'لا يدفع المستلم شيئًا، فالثمن من الرصيد المالي.':'';
 if(o.total==null)return '';
 const total=sum(o.total);
 if(settled(p))return `دفع الزبون ${total} مسبقًا${live(o)?'، ولا يدفع شيئًا عند الاستلام':''}.`;
 if(o.status==='delivered')return `المبلغ عند التسليم ${total}${p?.method==='shamcash_cod'?' بشام كاش':p?.method==='cash'?' نقدًا':''}.`;
 if(!live(o))return '';
 if(p?.tsa_managed)return p.tsa_review?`حوالة الزبون قيد المراجعة: ${total}.`:`بانتظار حوالة الزبون إلى الإدارة: ${total}.`;
 if(p?.method==='shamcash_prepaid')return `يدفع الزبون ${total} مسبقًا بشام كاش، ولم يُؤكَّد الدفع بعد.`;
 if(!Number(o.total))return 'لا يدفع الزبون شيئًا عند الاستلام.';
 return `يدفع الزبون ${total}${shipped(o)?' لشركة الشحن':p?.method==='shamcash_cod'?' بشام كاش':p?.method==='cash'?' نقدًا':''} عند الاستلام.`;
}
/** {where, when, pays}: a sentence each, '' when there is nothing to say. `hold` is the order's wait for stock. The appointment of
    a postponed order has words of its own (console-postponed.js) and stands in place of `when`. */
export function orderAnswer(o,{now=Date.now(),hold=null,name=v=>v,sum=M,at=v=>moment(v,now),plan=v=>planned(v,now)}={}){
 const held=hold&&['new','assigned'].includes(o.status);
 return {where:where(o,now,name,at),pays:pays(o,sum),
  when:!live(o)||valid(o.postponed?.deliver_from)?'':held?`بانتظار توفر المخزون، ${valid(hold.eta)?etaWords(hold.eta):'ولم يُحدَّد موعده بعد'}.`:waiting(o)||shipped(o)?'':valid(o.captain_eta)?plan(o.captain_eta):'لم يُحدَّد وقت الوصول بعد.'};
}
/** The answer at the top of the page. Its times are made of what they say, so that they follow the day (freshenAnswer). */
export function answerBlock(o,hold=null){
 const now=Date.now(),a=orderAnswer(o,{now,hold,name:E,sum:amount,at:v=>`<span data-order-moment="${E(v)}">${E(moment(v,now))}</span>`,plan:v=>`<span data-order-plan="${E(v)}">${E(planned(v,now))}</span>`});
 const sign=waiting(o)?'warning-circle':{delivered:'check-circle',cancelled:'x',rejected:'x',returned:'arrow-left'}[o.status]||'truck',late=!o.postponed&&valid(o.captain_eta)&&Date.parse(o.captain_eta)<now;
 const line=(i,html,warn)=>html?`<p${warn?' data-warn':''}>${icon(i)}<span>${html}</span></p>`:'';
 return `<div class="order-answer" data-testid="order-answer">${line(sign,a.where,waiting(o))}${postponedNote(o.postponed)||line('calendar-blank',a.when,a.when&&(hold||late))}${line('wallet',a.pays)}</div>`;
}
/** «الغد» becomes «اليوم» at midnight and a planned time passes, on a page that nobody reloads. */
export function freshenAnswer(root=document,now=Date.now()){
 for(const [name,say] of [['orderMoment',moment],['orderPlan',planned]])for(const el of root.querySelectorAll(name==='orderPlan'?'[data-order-plan]':'[data-order-moment]')){
  const text=say(el.dataset[name],now);if(el.textContent===text)continue;
  el.textContent=text;if(name==='orderPlan')el.closest('p').toggleAttribute('data-warn',Date.parse(el.dataset.orderPlan)<now);
 }
}

// ---- «الأرباح والحصص»: folded, and open again for the person who opened it ----
let account=()=>null;
const FOLD='naturecare-console-order-shares:';
export const sharesOpen=()=>{try{return !!account()&&localStorage.getItem(FOLD+account())==='open';}catch{return false;}};
function rememberShares(open){if(account())try{localStorage.setItem(FOLD+account(),open?'open':'closed');}catch{/* private window: it opens folded next time */}}

// ---- «إجراءات أخرى» on a phone ----
// The page draws every action it offers, and a phone shows the next one alone (console-customer.css). The sheet names the rest and
// presses them where they stand, so each keeps its question, its lock and its permission. Every record's window has the same bar
// (console-record-bar.js): `host` is the window whose button was pressed.
let menu,watch,drawn,host;
const others=()=>[...host.querySelectorAll('.order-actions .button,.order-manage>[data-action="order-more"]~.button:not(.record-close)')].filter(b=>!b.matches('.console-permission-hidden,:disabled'));
// What a button does is all it carries: some windows have names of their own for it (data-ex, data-tc, data-transfer-operation).
const deed=b=>JSON.stringify(Object.entries(b.dataset));
function choices(){
 const all=others(),last=all.filter(b=>b.classList.contains('danger')),choice=b=>`<button type="button" class="contact-choice${b.classList.contains('danger')?' danger':''}" data-order-way="${E(deed(b))}">${b.innerHTML}</button>`;
 return [...all.filter(b=>!last.includes(b)),...last].map(choice).join('');
}
function open(from){
 host=from.closest('dialog');
 if(!menu){
  menu=document.createElement('dialog');menu.id='order-more';menu.className='contact-menu order-more';menu.setAttribute('aria-labelledby','order-more-title');
  // Its keys are its own: the page's stay out, as for a phone number (console-contact.js).
  menu.addEventListener('keydown',e=>e.stopPropagation());
  menu.addEventListener('click',e=>{
   const way=e.target.closest('[data-order-way]');
   if(e.target===menu||way||e.target.closest('[data-order-more-close]'))menu.close();
   if(way)others().find(b=>deed(b)===way.dataset.orderWay)?.click();
  });
  menu.addEventListener('close',()=>watch?.disconnect());
  addEventListener('popstate',()=>menu.close());matchMedia('(max-width:760px)').addEventListener('change',()=>menu.close());
 }
 const title=document.getElementById(host.getAttribute('aria-labelledby'))?.textContent||'';
 menu.innerHTML=`<header class="contact-head"><div><b id="order-more-title">إجراءات أخرى</b><span class="order-more-of">${E(title)}</span></div><button type="button" class="button icon-button" data-order-more-close aria-label="إغلاق">${icon('x')}</button></header><div class="contact-choices">${drawn=choices()}</div>`;
 document.body.append(menu);menu.showModal();
 // The order may change while the sheet is open: it then offers what the order offers now.
 watch??=new MutationObserver(()=>{
  const now=choices();
  if(!now||!host.querySelector('[data-action="order-more"]'))return menu.close();
  if(now!==drawn)menu.querySelector('.contact-choices').innerHTML=drawn=now;
 });
 watch.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['class','data-value']});
}
/** Once, by the page. `who` answers with the signed-in account's id. */
export function watchOrderPage(who){
 account=who;
 document.addEventListener('toggle',e=>{if(e.target.matches?.('.order-shares'))rememberShares(e.target.open);},true);
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-action="order-more"]');if(b)open(b);});
 setInterval(()=>freshenAnswer(),60000);
}
