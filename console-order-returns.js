import {arabicError} from './console-errors.js';
import {escapeHTML as E,money,date,number,counted} from './console-model.js';
import {button,icon} from './console-views.js';

// A partial return of a delivered sales or shipping order, in three steps: choose the pieces, review the exact effect the
// server computes (refund, captain or carrier due, every reversed share, points, stock), then the receipt. The exact
// packet of a sent receipt stays in this browser session, so a lost reply is checked with the same request id.
const ROLE={marketer:'المسوّقة',supervisor:'المشرفة',manager:'مديرة المبيعات',deputy:'النائبة'};
const STEPS=[['select','القطع'],['review','الأثر'],['success','الإيصال']];
const DAMAGED='تعذّرت قراءة محاولة مرتجع محفوظة لهذا الطلب. الكميات المعروضة تُقرأ من الخادم وتشمل كل إيصال سابق؛ يلزم مراجعتها قبل الإرسال.';
const REFUND_BY={captain:'يردّه الكابتن للزبون، ويُخصم من المستحق عليه',carrier:'يُخصم من مستحق شركة الشحن قبل تحويله',naturecare:'تردّه الشركة للزبون'};
// A shipping order's price sits on the shipping captain's balance (20261205150000): the company refunds the customer and
// pays him less while it has not paid him for the order; after that he refunds the customer himself.
const SHIP_REFUND_BY={captain:'قبض الكابتن ثمن الطلب من شركة الشحن، فيردّه للزبون ويُخصم من رصيد الشحن عليه',carrier:'تردّه شركة الشحن للزبون وتحوّل للكابتن أقل، ويُخصم من رصيد الشحن عليه',naturecare:'تردّه الشركة للزبون'};

/**
 * The words of half-written returns, here and in console-personal-returns.js, leave the tab with the session of whoever wrote
 * them (`actor` keeps his own). A packet that was sent stays: its request id is what a lost reply is checked with.
 */
export function forgetTypedReturns(actor=''){
 try{for(const key of Object.keys(sessionStorage)){const own=/^naturecare-(?:order|personal)-return:([^:]*):.*:typed$/.exec(key);if(own&&own[1]!==actor)sessionStorage.removeItem(key);}}
 catch{/* nothing is stored here */}
}

export function orderReturnDialog({backend,order,actor,active=()=>true}){
 const d=document.getElementById('confirm'),key=`naturecare-order-return:${actor}:${order.id}`;
 return new Promise(resolve=>{
  let ctx,step='select',quantities={},reason='',restock=true,preview,pending,receipt,error='',busy='',ended=false,damaged=false,direction=1;
  try{const raw=sessionStorage.getItem(key);if(raw){const x=JSON.parse(raw);if(!x||x.p_order!==order.id||typeof x.p_request!=='string'||!Array.isArray(x.p_items))throw Error('invalid');pending=x;}}
  catch{damaged=true;}
  // What was chosen and typed for this order stays in this tab until it is sent: closing the window or the page keeps it.
  const typed=key+':typed',keep=()=>{try{if(pending||step==='success'||!selection().length&&!reason.trim())sessionStorage.removeItem(typed);else sessionStorage.setItem(typed,JSON.stringify({quantities,reason,restock}));}catch{/* kept in this window */}};
  try{const x=JSON.parse(sessionStorage.getItem(typed));if(x){quantities={...x.quantities};reason=String(x.reason||'');restock=x.restock!==false;}}catch{/* starts empty */}
  const items=()=>ctx?.items||[];
  const selection=()=>items().filter(i=>Number(quantities[i.item_id])>0).map(i=>({item_id:i.item_id,qty:Number(quantities[i.item_id])}));
  const pieces=()=>selection().reduce((n,x)=>n+x.qty,0);
  const estimate=()=>selection().reduce((n,x)=>n+Math.round(Number(items().find(i=>i.item_id===x.item_id).unit_price)*100)*x.qty,0)/100;
  const persist=packet=>{try{sessionStorage.setItem(key,JSON.stringify(packet));}catch{/* kept in memory */}pending=packet;};
  const forget=()=>{try{sessionStorage.removeItem(key);}catch{/* nothing stored */}pending=undefined;};
  const shipping=()=>ctx?.kind==='shipping';
  const finish=value=>{
   if(ended)return;ended=true;d.close();d.classList.remove('order-return-dialog');delete d.dataset.step;
   for(const [t,f] of listeners)d.removeEventListener(t,f);
   resolve(value);
  };
  const progress=()=>`<ol class="or-steps" aria-label="خطوات المرتجع">${STEPS.map(([k,label],n)=>{const at=STEPS.findIndex(s=>s[0]===step);return `<li class="${n<at?'done':n===at?'current':''}"${n===at?' aria-current="step"':''}><span>${n<at?icon('check'):number(n+1)}</span>${E(label)}</li>`;}).join('')}</ol>`;
  const head=()=>`<header class="or-head"><span class="round-icon ${step==='success'?'green':'amber'}">${icon(step==='success'?'check-circle':'package')}</span><div class="or-title"><small>${shipping()?'طلب شحن':'طلب بيع'} <bdi dir="ltr">#${E(order.order_no)}</bdi></small><h2 id="confirm-title" tabindex="-1">${step==='success'?'سُجّل المرتجع':step==='review'?'مراجعة أثر المرتجع':'مرتجع جزئي'}</h2></div><button type="button" class="icon-button or-close" data-action="or-close" aria-label="إغلاق">${icon('x')}</button>${ctx?progress():''}</header>`;
  const lineCard=(i,n)=>{const q=Number(quantities[i.item_id]||0),max=Number(i.remaining_qty);return `<article class="or-line${q>0?' picked':''}${max===0?' spent':''}">
   <div class="or-line-text"><b>${E(i.name)}</b><small>طُلب ${number(i.qty)}${Number(i.returned_qty)?` · أُرجع سابقًا ${number(i.returned_qty)}`:''} · يمكن إرجاع ${number(max)}</small><span class="amount">${money(i.unit_price)} للقطعة</span></div>
   <div class="or-stepper" role="group" aria-label="كمية إرجاع ${E(i.name)}">
    <button type="button" class="icon-button" data-action="or-dec" data-value="${E(i.item_id)}" aria-label="إنقاص" ${q<=0?'disabled':''}><span aria-hidden="true">−</span></button>
    <input id="or-qty-${n}" data-or-item="${E(i.item_id)}" type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${q}" aria-label="كمية إرجاع ${E(i.name)}" ${max===0?'disabled':''}>
    <button type="button" class="icon-button" data-action="or-inc" data-value="${E(i.item_id)}" aria-label="زيادة" ${q>=max?'disabled':''}>${icon('plus')}</button>
   </div></article>`;};
  const selectStep=()=>`<p class="or-lead">يلزم تحديد القطع التي أعادها الزبون من كل منتج. تبقى الفاتورة الأصلية كما هي، ويُسجَّل إيصال مستقل.</p>
   <div class="or-lines">${items().map(lineCard).join('')}</div>
   <div class="or-row-actions">${button('إرجاع كل المتبقي','or-all','','text','arrows-clockwise')}${pieces()?button('مسح الاختيار','or-clear','','text','x'):''}</div>
   <label class="prompt-field or-field"><span>سبب المرتجع <small>(مطلوب، يظهر في سجل الطلب)</small></span><textarea id="or-reason" rows="2" minlength="3" maxlength="500" placeholder="مثال: الزبون أعاد عبوة مفتوحة">${E(reason)}</textarea></label>
   <label class="prompt-check or-check"><input id="or-restock" type="checkbox" ${restock?'checked':''}><span>إعادة القطع إلى جرد مستودع البيع الأصلي<small>يلزم إلغاء التحديد إن كانت القطع تالفة ولن تُباع.</small></span></label>
   ${ctx.history?.length?`<p class="or-note">${icon('clock-counter-clockwise')} مرتجعات سابقة لهذا الطلب: ${counted(ctx.history.length, 'إيصال')}، وكمياتها محسوبة أعلاه.</p>`:''}`;
  const fact=(i,title,value,detail='',tone='')=>`<div class="or-fact ${tone}"><span class="or-fact-icon">${icon(i)}</span><div><span>${E(title)}</span>${detail?`<small>${detail}</small>`:''}</div><b class="amount">${value}</b></div>`;
  const reviewStep=()=>{
   const p=preview;
   const shares=p.shares.length?p.shares.map(s=>`<li><span>${E(s.name||'—')}<small>${E(ROLE[s.role]||s.role)}</small></span><b class="amount">${money(-s.amount)}</b></li>`).join(''):'';
   return `<div class="or-main"><section class="or-refund" aria-label="المبلغ المردود"><span>قيمة القطع المرتجعة</span><strong class="amount">${money(p.refund)}</strong><small>${E((shipping()?SHIP_REFUND_BY:REFUND_BY)[p.customer_refund_by]||'')}</small></section>
    <div class="or-review-lines">${p.items.map(x=>`<div><span>${E(x.name)} <b>× ${number(x.qty)}</b></span><span class="amount">${money(Number(x.unit_price)*x.qty)}</span></div>`).join('')}</div>
    <p class="note-pill admin or-reason">${icon('note-pencil')}<span>${E(reason)}</span></p></div>
    <div class="or-side"><div class="or-facts">
     ${Number(p.owed_reduction)?fact('credit-card',shipping()?'رصيد الشحن على الكابتن':'المستحق على الكابتن',money(-p.owed_reduction),shipping()?'تُسجَّل حركة تصحيح في رصيد الشحن':'تُسجَّل حركة تصحيح في عهدته'):''}
     ${Number(p.cod_reduction)?fact('truck','ما تحوّله شركة الشحن للكابتن',money(-p.cod_reduction),'ينقص المنتظر في حسابه مع الشركة'):''}
     ${shipping()&&!Number(p.cod_reduction)?fact('truck','شركة الشحن','لا تغيير',p.customer_refund_by==='captain'?'حوّلت الشركة ثمن الطلب للكابتن سابقًا':'لا مبلغ تحوّله الشركة للكابتن عن هذا الطلب'):''}
     ${fact('warehouse','المخزون',restock?counted(pieces(),'قطعة'):'دون إعادة',restock?'تعود إلى '+E(p.warehouse||'مستودع البيع'):'لا يتغيّر الجرد')}
     ${Number(p.points)?fact('star-four','نقاط المسوّقة',number(-p.points),'تُخصم من نقاط هذا الطلب'):''}
     ${p.all_returned?fact('warning-circle','هذه آخر قطع الطلب','مرتجع كامل','يُغلق الطلب «مرتجع» وتسقط أجرة التوصيل '+money(p.delivery_fee_kept)+' من مستحقات الكابتن','warn'):fact('truck','أجرة التوصيل','باقية',money(p.delivery_fee_kept)+' للكابتن؛ الطلب يبقى مسلّمًا')}
    </div>
    <section class="or-shares"><h3>${icon('users-three')} الحصص المعكوسة</h3>${shares?`<ul>${shares}</ul><p class="or-muted">${p.shares_posted?'تُخصم الآن من كشف حساب كل واحدة، ولو صار رصيدها سالبًا.':'لم تُقيَّد الحصص بعد؛ تُحتسب عند قيدها على القطع الباقية فقط.'}</p>`:'<p class="or-muted">لا حصص فريق مبيعات على هذا الطلب.</p>'}</section></div>`;
  };
  const successStep=()=>`<section class="or-success" role="status"><span class="or-mark">${icon('check')}</span><strong class="amount">${money(receipt.refund)}</strong><p>${receipt.all_returned?'أُغلق الطلب مرتجعًا كاملًا.':'سُجّل المرتجع الجزئي، وبقي الطلب مسلّمًا.'}${Number(receipt.owed_reduction)?' خُفّض المستحق على الكابتن '+money(receipt.owed_reduction)+'.':''}${Number(receipt.cod_reduction)?' خُفّض مستحق شركة الشحن '+money(receipt.cod_reduction)+'.':''}</p><small>أُبلغت المسوّقة والكابتن · إيصال <bdi dir="ltr" title="${E(receipt.id)}">${E(String(receipt.id).slice(0,8))}</bdi></small></section>`;
  const pendingStep=()=>`<div class="info-note">${icon('info')} توجد محاولة إرسال محفوظة لهذا الطلب. يلزم التحقق من نتيجتها قبل إنشاء مرتجع آخر؛ سيُستخدم معرّف الإرسال نفسه فلا يُحتسب مرتين.</div><p>${pending.p_items.map(x=>`${E(items().find(i=>i.item_id===x.item_id)?.name||'منتج')} × ${number(x.qty)}`).join('، ')}</p><p class="note-pill admin or-reason">${E(pending.p_note)}</p>`;
  const foot=()=>{
   if(!ctx||step==='success')return `<footer class="or-foot">${step==='success'?button('العودة إلى الطلب','or-done','','primary'):button('إغلاق','or-close','','secondary')}</footer>`;
   if(damaged)return `<footer class="or-foot">${button('إغلاق','or-close','','secondary')}${button('تجاهل المحاولة المحفوظة','or-discard','','primary')}</footer>`;
   if(pending)return `<footer class="or-foot">${button('إغلاق','or-close','','secondary')}${button('التحقق من المحاولة السابقة','or-send','','primary','arrows-clockwise')}</footer>`;
   if(!ctx.eligible)return `<footer class="or-foot">${button('إغلاق','or-close','','secondary')}</footer>`;
   if(step==='review')return `<footer class="or-foot"><div class="or-sum"><span>${counted(pieces(), 'قطعة')}</span><strong class="amount">${money(preview.refund)}</strong></div>${button('تعديل','or-back','','secondary','arrow-right')}${button('تأكيد المرتجع','or-send','','primary','check')}</footer>`;
   return `<footer class="or-foot"><div class="or-sum" aria-live="polite"><span>${pieces()?counted(pieces(), 'قطعة'):'لم تُختر قطع'}</span><strong id="or-estimate" class="amount">${money(estimate())}</strong></div>${button('مراجعة الأثر','or-review','','primary','arrow-left')}</footer>`;
  };
  const content=()=>{
   if(!ctx)return `<p role="status" class="or-loading"><span class="or-spinner" aria-hidden="true"></span>جارٍ قراءة القطع والكميات المتبقية…</p>${error?`<div class="form-error" role="alert">${E(error)}</div>${button('إعادة المحاولة','or-load','','secondary','arrows-clockwise')}`:''}`;
   if(step==='success')return successStep();
   if(damaged)return `<div class="form-error" role="alert">${E(DAMAGED)}</div>`;
   if(pending)return pendingStep();
   if(!ctx.eligible)return `<div class="or-empty">${icon('info')}<p>${E(ctx.reason||'لا يقبل هذا الطلب مرتجعًا الآن.')}</p></div>`;
   return step==='review'?reviewStep():selectStep();
  };
  const paint=(focus)=>{
   if(!active()||ended)return finish(null);
   d.dataset.step=step;if(ctx)keep();
   d.innerHTML=`<div class="or-shell">${head()}<div class="or-body" data-direction="${direction>0?'forward':'back'}">${content()}<div id="or-error" class="form-error" role="alert">${E(error)}</div></div>${foot()}</div>`;
   sync();
   if(focus==='heading')d.querySelector('#confirm-title')?.focus();
   else if(focus)d.querySelector(focus)?.focus();
  };
  const sync=()=>{
   for(const b of d.querySelectorAll('button'))if(busy)b.disabled=true;
   for(const el of d.querySelectorAll('input,textarea'))if(busy)el.disabled=true;
   const next=d.querySelector('[data-action="or-review"]');if(next)next.disabled=!!busy||!pieces();
   const b=d.querySelector(busy==='send'?'[data-action="or-send"]':busy==='review'?'[data-action="or-review"]':null);
   if(b){b.setAttribute('aria-busy','true');b.querySelector('span').textContent=busy==='send'?'جارٍ التسجيل…':'جارٍ الحساب…';}
  };
  const clamp=(item,value)=>{const i=items().find(x=>x.item_id===item);if(!i)return 0;const q=Math.trunc(Number(value));return Number.isFinite(q)?Math.max(0,Math.min(Number(i.remaining_qty),q)):0;};
  const readForm=()=>{
   for(const el of d.querySelectorAll('[data-or-item]'))quantities[el.dataset.orItem]=clamp(el.dataset.orItem,el.value);
   reason=d.querySelector('#or-reason')?.value??reason;restock=d.querySelector('#or-restock')?.checked??restock;
  };
  const input=e=>{
   if(busy||pending||step!=='select')return;
   readForm();keep();
   if(e.target.dataset?.orItem){const card=e.target.closest('.or-line');card?.classList.toggle('picked',quantities[e.target.dataset.orItem]>0);
    const row=card?.querySelector('.or-stepper');if(row){row.querySelector('[data-action="or-dec"]').disabled=quantities[e.target.dataset.orItem]<=0;row.querySelector('[data-action="or-inc"]').disabled=quantities[e.target.dataset.orItem]>=Number(e.target.max);}}
   const sum=d.querySelector('.or-sum span'),total=d.querySelector('#or-estimate');
   if(sum)sum.textContent=pieces()?counted(pieces(), 'قطعة'):'لم تُختر قطع';if(total)total.textContent=money(estimate());
   sync();
  };
  const settle=e=>{if(e.target.dataset?.orItem){e.target.value=quantities[e.target.dataset.orItem]??0;}};
  const load=async()=>{try{const next=await backend.orderReturnContext(order.id);if(!next||!Array.isArray(next.items))throw Error('تعذّرت قراءة تفاصيل المرتجع.');ctx=next;error='';for(const [i,q] of Object.entries(quantities))quantities[i]=clamp(i,q);}catch(e){ctx=undefined;error=e.message;}paint(ctx&&!pending&&!damaged?'[data-or-item]:not([disabled])':null);};
  const review=async()=>{
   readForm();error='';
   if(!selection().length)error='يلزم اختيار قطعة واحدة على الأقل.';
   else if(reason.trim().length<3)error='يلزم كتابة سبب المرتجع من 3 أحرف على الأقل.';
   if(error){d.querySelector('#or-error').textContent=error;if(selection().length)d.querySelector('#or-reason')?.focus();return;}
   busy='review';sync();
   try{preview=await backend.orderReturnPreview(order.id,selection());direction=1;step='review';}
   catch(e){error=arabicError(e,'تعذّر حساب أثر المرتجع.');}
   finally{busy='';paint(step==='review'?'heading':null);}
  };
  const send=async()=>{
   if(busy||!active())return;
   try{
    if(!pending)persist({p_request:crypto.randomUUID(),p_order:order.id,p_revision:ctx.revision,p_items:selection(),p_note:reason.trim(),p_restock:restock});
    busy='send';error='';sync();
    const r=await backend.orderReturnSubmit(pending);
    if(!r?.id)throw Error('لم يصل إيصال مؤكد؛ يلزم التحقق من المحاولة نفسها.');
    forget();receipt=r;direction=1;step='success';
   }catch(e){
    error=arabicError(e,'تعذّر التحقق من النتيجة. يمكن إعادة المحاولة نفسها.');
    if(e.definite){forget();step='select';direction=-1;preview=undefined;try{const next=await backend.orderReturnContext(order.id);if(next&&Array.isArray(next.items))ctx=next;for(const i of items())quantities[i.item_id]=clamp(i.item_id,quantities[i.item_id]);}catch{/* the refusal stays visible */}}
   }finally{busy='';paint(step==='success'?'[data-action="or-done"]':null);}
  };
  const click=e=>{
   const el=e.target.closest('[data-action]'),act=el?.dataset.action;if(!act||busy)return;
   if(act==='or-close')return finish(null);
   if(act==='or-done')return finish(receipt);
   if(act==='or-load')return void load();
   if(act==='or-discard'){forget();damaged=false;error='';return paint('[data-or-item]:not([disabled])');}
   if(act==='or-inc'||act==='or-dec'){readForm();const v=el.dataset.value;quantities[v]=clamp(v,Number(quantities[v]||0)+(act==='or-inc'?1:-1));error='';const at=[...d.querySelectorAll(`[data-action="${act}"]`)].indexOf(el);paint();d.querySelectorAll(`[data-action="${act}"]`)[at]?.focus();if(document.activeElement?.disabled||!d.contains(document.activeElement))d.querySelector(`[data-or-item="${CSS.escape(v)}"]`)?.focus();return;}
   if(act==='or-all'){readForm();for(const i of items())quantities[i.item_id]=Number(i.remaining_qty);error='';return paint('#or-reason');}
   if(act==='or-clear'){readForm();quantities={};error='';return paint('[data-or-item]:not([disabled])');}
   if(act==='or-back'){step='select';direction=-1;error='';return paint('[data-or-item]:not([disabled])');}
   if(act==='or-review')return void review();
   if(act==='or-send')return void send();
  };
  // A focused field on a phone stays visible above the keyboard.
  const focusin=e=>{if(e.target.matches?.('textarea,input[type="number"]')&&matchMedia('(max-width: 640px)').matches)setTimeout(()=>e.target.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}),250);};
  const cancel=e=>{e.preventDefault();if(!busy)finish(null);};
  const externalClose=()=>finish(null);
  const listeners=[['click',click],['input',input],['change',input],['focusout',settle],['focusin',focusin],['cancel',cancel],['close',externalClose]];
  d.classList.add('order-return-dialog');for(const [t,f] of listeners)d.addEventListener(t,f);
  paint();d.showModal();void load();
 });
}

// The receipts of a sales or shipping order, newest first, in its sheet.
export function orderReturnHistory(data){
 if(!data||!data.history?.length)return '';
 return `<section class="detail-block return-history or-history"><h3>مرتجعات الطلب</h3><div class="return-total"><span>قيمة القطع المرتجعة</span><b class="amount">${money(data.refunded)}</b></div><div class="line-item"><span>صافي المنتجات الباقية</span><b>${money(data.net_products)}</b></div>${data.cod_amount!=null&&data.cod_state==='due_from_carrier'?`<div class="line-item"><span>المستحق الآن على شركة الشحن</span><b>${money(data.cod_amount)}</b></div>`:''}${data.owed_amount!=null&&Number(data.owed_amount)>0?`<div class="line-item"><span>المستحق الآن على الكابتن</span><b>${money(data.owed_amount)}</b></div>`:''}
  ${data.history.map(r=>`<article class="return-history-receipt"><div><b class="amount">${money(r.refund)}</b><small>${date(r.at)}${r.by?' · '+E(r.by):''}</small></div><p>${(r.items||[]).map(i=>`${E(i.name)} × ${number(i.qty)}`).join('، ')}</p>
   <p class="or-history-effects">${[Number(r.owed_reduction)?'المستحق على الكابتن −'+money(r.owed_reduction):'',Number(r.cod_reduction)?'تحويل شركة الشحن −'+money(r.cod_reduction):'',(r.shares||[]).length?'حصص معكوسة: '+r.shares.map(s=>`${s.name||ROLE[s.role]} ${money(-s.amount)}`).join('، '):'',Number(r.points)?'نقاط '+number(-r.points):''].filter(Boolean).map(E).join(' · ')}</p>
   <p>${E(r.note)}</p><small>${r.restock?'عادت إلى '+E(r.warehouse||'المستودع'):'دون إعادة إلى الجرد'}${r.all_returned?' · إغلاق الطلب مرتجعًا كاملًا':''} · إيصال <bdi dir="ltr" title="${E(r.id)}">${E(String(r.id).slice(0,8))}</bdi></small></article>`).join('')}</section>`;
}
