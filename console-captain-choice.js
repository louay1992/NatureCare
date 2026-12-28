// «إسناد لكابتن…»: who can take these orders, before one is chosen: how much each captain has open, how much of it is late,
// whose area it is, and whether his warehouse holds the products (admin_order_captains, 20261231035400_order_captains.sql).
// One window for one order, for several and for a cancelled order that comes back. chooseCaptain() opens it; the rest are the
// words it writes. The server gives the captains in their order: those of the area first, then those who can deliver.
import {escapeHTML as E,number as N,counted,ORDER_STATES} from './console-model.js';
import {icon,badge,readError} from './console-views.js';
import {matches} from './console-search.js';
import {arabicError} from './console-errors.js';
import {showFieldErrors} from './console-feedback.js';
import {stepWindow} from './console-step-window.js';

/**
 * Whether the server asks why this order goes to him: it leaves another captain, or a marketer's or a personal order goes to
 * somebody who is not the captain of its area. order: {captain, source}, as orderItem gives them; area: that captain.
 */
export const needsReason=(order,captain,area)=>order.captain!==captain&&(!!order.captain||['marketer_app','personal_wallet'].includes(order.source)&&captain!==area);

/** «كريم الورد × 2، زيت × 1»: the first two of a long list, and how many more. HTML. */
export function shortWords(missing){
 const shown=missing.length>3?missing.slice(0,2):missing,rest=missing.length-shown.length;
 return shown.map(m=>`<bdi>${E(m.product)}</bdi> × ${N(m.short)}`).join('، ')+(rest?`، و${counted(rest,'منتج','آخر',{after:true})}`:'');
}
const GOODS={enough:['check-circle','البضاعة كاملة'],short:['warning-circle'],unknown:['info','كفاية البضاعة غير معروفة']};
const goods=c=>{const [sign,said]=GOODS[c.stock]||GOODS.unknown;return `<span class="cap-goods" data-stock="${E(c.stock)}">${icon(sign)}<span>${said||'ينقصه '+shortWords(c.missing)}</span></span>`;};
/** Whose area it is: of the order, of all the orders, or of some of them. '' when it is none. */
const areaWords=(c,orders)=>!c.area_orders?'':c.area_orders>=orders?'كابتن المنطقة':'كابتن منطقة '+counted(c.area_orders,'طلب','',{after:true});
/** One captain, as a choice. orders: how many are being given. */
export function captainOption(c,orders,chosen=false){
 const area=areaWords(c,orders);
 return `<label class="cap-option" data-captain="${E(c.id)}"><input type="radio" name="captain" value="${E(c.id)}"${chosen?' checked':''}><span class="cap-who"><b>${E(c.name)}</b>${area?badge(area,'green'):''}<small>${E(c.warehouse||'')}${c.with_him&&orders>1?` · معه منها ${counted(c.with_him,'طلب')}`:''}</small></span><span class="cap-load"><span>${counted(c.open,'طلب','مفتوح')}</span>${c.late?`<span class="cap-late">${counted(c.late,'طلب','متأخر')}</span>`:''}</span>${goods(c)}</label>`;
}
/** Who can be chosen: not the one who has all of these orders already. */
export const choices=answer=>(answer?.captains||[]).filter(c=>!(answer.orders&&c.with_him>=answer.orders));

/** What the move does to orders that already left, or that have a state of their delivery: '' when none did. HTML. */
export function movedNote(orders){
 const left=orders.filter(o=>['in_delivery','no_answer','closed','other'].includes(o.status));if(!left.length)return '';
 const text=orders.length===1?`يعود الطلب من «${ORDER_STATES[left[0].status]?.[0]||'—'}» إلى «مسند»، ويُحرَّر أي مخزون محجوز له ليحجزه الكابتن الجديد عند بدء التوصيل.`
  :'ما بدأ توصيله من هذه الطلبات يعود إلى «مسند»، ويُحرَّر أي مخزون محجوز له ليحجزه الكابتن الجديد عند بدء التوصيل.';
 return `<p class="step-note">${icon('warning-circle')}<span>${text}</span></p>`;
}

/** What was delivered, cancelled or returned takes no captain and no appointment any more. */
export const finished=o=>['delivered','cancelled','returned','rejected'].includes(o.status);
/** Says so of the ones that were ticked. what: «ولا تأجيل», «ولا إسناد»; '' when there is none. HTML. */
export function finishedNote(orders,what){
 const over=orders.filter(finished);if(!over.length)return '';
 const text=orders.length===1?`حالة الطلب «${ORDER_STATES[over[0].status]?.[0]||'—'}»، ${what} بعدها.`:`انتهى التوصيل في ${counted(over.length,'طلب','',{after:true})} (تسليم أو إلغاء أو مرتجع)، ${what} بعده.`;
 return `<p class="step-note">${icon('warning-circle')}<span>${text}</span></p>`;
}

// ---- why ----
const BUSY=['الكابتن الحالي مشغول','كابتن المنطقة مشغول'],GOODS_AWAY=['البضاعة غير كاملة عند الكابتن الحالي','البضاعة غير كاملة عند كابتن المنطقة'];
/** What is usually the reason; the words follow whether the orders have a captain. */
export const readyReasons=orders=>{const n=orders.every(o=>o.captain)?0:1;return [BUSY[n],GOODS_AWAY[n],'أقرب إلى عنوان الزبون','طلب الزبون كابتنًا آخر'];};

const wait='<div class="cap-wait" aria-hidden="true"><i></i><i></i><i></i></div><p class="sr-only" role="status">جارٍ قراءة الكباتن…</p>';
/**
 * Asks who takes these orders ({id, title, who, captain, source, area}) → {captain, name, reason} or null.
 * read(ids): the answer of admin_order_captains for the orders that can still go to somebody. areaCaptain(area): the captain of an area. run(values): done before it closes,
 * for a step that has no «تراجع»; its failure is told in the window. always: a reason is asked for whoever is chosen.
 */
export function chooseCaptain(all,{title,label,to=name=>label+' إلى '+name,read,areaCaptain,current='',always=false,run,busy,still=false}){
 // A cancelled order comes back through its own function (always); of the others only those still open are given.
 const orders=always?all:all.filter(o=>!finished(o)),one=all.length===1?all[0]:null;let answer=null,q='';
 const sub=[one?.who,current&&'الكابتن الحالي: '+current].filter(Boolean).join(' · ');
 return stepWindow({name:'nc-captains',title,sub,label,busy,run,still,
  body:`${always?'':finishedNote(all,'ولا إسناد')}${movedNote(orders)}<div class="cap-list" aria-busy="true">${wait}</div><fieldset class="cap-why" hidden><legend>سبب الإسناد</legend><div class="creq-reasons call-ready" role="group" aria-label="أسباب جاهزة">${readyReasons(orders).map(t=>`<button type="button" class="chip" data-why="${E(t)}" aria-pressed="false">${E(t)}</button>`).join('')}</div><label class="field"><span class="sr-only">سبب الإسناد</span><textarea name="reason" rows="1" maxlength="300" placeholder="أو كتابة سبب آخر"></textarea></label></fieldset>`,
  ready(form,{lead,can}){
   const list=form.querySelector('.cap-list'),why=form.querySelector('.cap-why'),field=form.elements.reason;
   const chosen=()=>{const id=form.querySelector('[name=captain]:checked')?.value;return id&&answer?.captains.find(c=>c.id===id);};
   // The answer knows whose area it is also where the account does not read the areas.
   const asks=c=>always||orders.some(o=>needsReason(o,c.id,c.area_orders>=(answer.orders||orders.length)?c.id:areaCaptain(o.area)));
   const follow=()=>{
    const c=chosen();lead(c?to(c.name):label);
    // Where every choice needs a reason its place is there from the start.
    why.hidden=c?!asks(c):!choices(answer).length||!choices(answer).every(asks);
    for(const chip of why.querySelectorAll('.chip'))chip.setAttribute('aria-pressed',String(chip.dataset.why===field.value.trim()));
   };
   const filter=()=>{
    let shown=0;for(const el of list.querySelectorAll('.cap-option')){const c=answer.captains.find(x=>x.id===el.dataset.captain);el.hidden=!matches(q,c.name,c.phone,c.warehouse);if(!el.hidden)shown++;}
    list.querySelector('.cap-none').hidden=shown>0;
   };
   const draw=()=>{
    const free=choices(answer),wanted=(answer.products||[]).map(p=>({product:p.product,short:p.qty}));
    // Goods that nobody lacks are no reason to offer.
    why.querySelectorAll('[data-why]')[1].hidden=!answer.captains.some(c=>c.stock==='short'&&(c.with_him||c.area_orders));
    can(free.length>0);
    list.innerHTML=!free.length?'<p class="cap-empty">لا كابتن آخر فعال ومرتبط بمستودع. يُربط الكابتن بمستودع من «المستودعات والمخزون».</p>'
     :`${wanted.length?`<p class="cap-wanted">المطلوب: ${shortWords(wanted)}</p>`:''}${free.length>4?`<label class="cap-search field">${icon('magnifying-glass')}<input type="search" name="find" autocomplete="off" aria-label="بحث باسم الكابتن" placeholder="بحث باسم الكابتن"></label>`:''}<div class="cap-options" role="radiogroup" aria-label="الكابتن">${free.map(c=>captainOption(c,answer.orders||orders.length)).join('')}<p class="cap-none" hidden>لا كابتن بهذا الاسم.</p></div>`;
    follow();
   };
   const load=async()=>{
    can(false);if(!orders.length){list.innerHTML='';list.removeAttribute('aria-busy');return;}
    list.setAttribute('aria-busy','true');list.innerHTML=wait;
    try{const got=await read(orders.map(o=>o.id));if(!form.isConnected)return;answer=got&&Array.isArray(got.captains)?got:{captains:[]};draw();
     // Typing a name is the shortest way with a keyboard; on a phone it would cover the list.
     if(matchMedia('(hover:hover) and (pointer:fine)').matches&&(!document.activeElement||!form.contains(document.activeElement)||document.activeElement.matches('h2')))(list.querySelector('[name=find]')||list.querySelector('[name=captain]'))?.focus({preventScroll:true});}
    catch(e){if(form.isConnected)list.innerHTML=readError(arabicError(e,'تعذّرت قراءة الكباتن. يمكن إعادة المحاولة.'),'captains-again');}
    finally{list.removeAttribute('aria-busy');}
   };
   form.addEventListener('input',e=>{if(e.target.name==='find'){q=e.target.value;filter();}else follow();});
   form.addEventListener('change',follow);
   form.addEventListener('click',e=>{
    if(e.target.closest('[data-action="captains-again"]'))return void load();
    const chip=e.target.closest('[data-why]');if(!chip)return;
    // A ready reason takes the place of another one, and follows what was written.
    const own=field.value.trim(),ready=[...why.querySelectorAll('[data-why]')].map(b=>b.dataset.why);
    field.value=!own||ready.includes(own)?chip.dataset.why:own.includes(chip.dataset.why)?own:own+'، '+chip.dataset.why;
    field.dispatchEvent(new Event('input',{bubbles:true}));
   });
   form.addEventListener('keydown',e=>{
    if(e.target.name!=='find'||!['Enter','ArrowDown'].includes(e.key))return;
    const first=[...list.querySelectorAll('.cap-option:not([hidden]) input')][0];e.preventDefault();if(!first)return;
    first.checked=true;first.focus();follow();
   });
   void load();
  },
  check(form){
   const id=form.querySelector('[name=captain]:checked')?.value,c=id&&answer?.captains.find(x=>x.id===id),reason=form.elements.reason;
   if(!answer||!choices(answer).length)return {wait:true};
   if(!c)return {said:'يلزم اختيار كابتن أولًا.',at:form.querySelector('[name=captain]')};
   if(form.querySelector('.cap-why').hidden)return {values:{captain:c.id,name:c.name,reason:null}};
   if(reason.value.trim().length<3){showFieldErrors(form,[[reason,reason.value.trim()?'السبب من 3 أحرف على الأقل.':'يلزم سبب: يمكن اختيار سبب جاهز أو كتابته.']]);return {};}
   return {values:{captain:c.id,name:c.name,reason:reason.value.trim()}};
  }});
}
