import {arabicError} from './console-errors.js';
import {escapeHTML as E,money,date} from './console-model.js';
import {button,icon} from './console-views.js';

// One return receipt, with an exact retry packet kept for this administrator's browser session.
const DAMAGED='تعذّر قراءة محاولة مرتجع محفوظة لهذا الطلب في المتصفح. الكميات المعروضة بعد التجاهل تُقرأ من الخادم وتشمل كل مرتجع سُجّل سابقًا؛ يلزم مراجعتها قبل الإرسال.';
export function personalReturnDialog({backend,order,actor,active=()=>true}){
 const d=document.getElementById('confirm'),key=`naturecare-personal-return:${actor}:${order.id}`;
 return new Promise(resolve=>{
  let ctx,step='select',quantities={},reason='',restock=true,pending,error='',sending=false,ended=false,damaged=false;
  // An unreadable browser store or a corrupt saved attempt must not block returns: the administrator may ignore it.
  // The quantities shown next are read from the server and include every receipt already recorded.
  try{const raw=sessionStorage.getItem(key);if(raw){const x=JSON.parse(raw);if(!x||x.p_order!==order.id||typeof x.p_request!=='string'||!Array.isArray(x.p_items))throw Error('invalid receipt');pending=x;}}
  catch{damaged=true;}
  // What was chosen and typed for this order stays in this tab until it is sent: closing the window or the page keeps it.
  const typed=key+':typed',keep=()=>{try{if(pending||step==='success'||!selection().length&&!reason.trim())sessionStorage.removeItem(typed);else sessionStorage.setItem(typed,JSON.stringify({quantities,reason,restock}));}catch{/* kept in this window */}};
  try{const x=JSON.parse(sessionStorage.getItem(typed));if(x){quantities={...x.quantities};reason=String(x.reason||'');restock=x.restock!==false;}}catch{/* starts empty */}
  const items=()=>ctx?.items||[],selection=()=>items().filter(i=>Number(quantities[i.item_id])>0).map(i=>({item_id:i.item_id,qty:Number(quantities[i.item_id])}));
  const amount=()=>selection().reduce((n,x)=>n+Math.round(Number(items().find(i=>i.item_id===x.item_id).unit_price)*100)*x.qty,0)/100;
  // Without browser storage the exact retry packet still lives for this dialog.
  const persist=packet=>{try{sessionStorage.setItem(key,JSON.stringify(packet));}catch{/* kept in memory */}pending=packet;};
  const forget=()=>{try{sessionStorage.removeItem(key);}catch{/* nothing stored */}pending=undefined;};
  const finish=value=>{
   if(ended)return;ended=true;d.close();d.classList.remove('personal-return-dialog');
   d.removeEventListener('click',click);d.removeEventListener('input',input);d.removeEventListener('change',input);d.removeEventListener('cancel',cancel);
   d.removeEventListener('close',externalClose);
   resolve(value);
  };
  const controls=()=>`<div class="button-row return-controls">${button('إغلاق','return-close','','secondary')}${button(pending?'التحقق من المحاولة السابقة':step==='review'?'تأكيد المرتجع وإعادة المبلغ':'مراجعة المرتجع','return-next','','primary')}</div>`;
  const paint=()=>{
   if(!active()||ended)return finish(null);
   if(ctx)keep();
   const headline=step==='success'?'سُجّل المرتجع':step==='review'?'راجِع أثر المرتجع':'المنتجات المرتجعة';
   d.innerHTML=`<div class="confirm-body return-body"><header class="return-heading"><span class="round-icon ${step==='success'?'green':'amber'}">${icon(step==='success'?'check-circle':'package')}</span><div><small>طلب شخصي #${E(order.order_no)}</small><h2 id="confirm-title">${headline}</h2></div></header>
    ${!ctx?`<p role="status">جارٍ قراءة المنتجات والكميات المتبقية…</p>${error?`<div class="form-error" role="alert">${E(error)}</div>${button('إعادة المحاولة','return-load','','secondary')}`:''}${button('إغلاق','return-close','','secondary')}`:
    step==='success'?`<section class="return-success" role="status"><span>أُعيد إلى الرصيد</span><strong class="amount">${money(ctx.receipt.amount)}</strong><p>عُكست حصص القطع المرتجعة فقط. أجرة الكابتن باقية.</p><small>إيصال <bdi>${E(ctx.receipt.id)}</bdi></small></section>${button('العودة إلى الطلب','return-done','','primary')}`:
    damaged?`<div class="form-error" role="alert">${E(DAMAGED)}</div><div class="button-row return-controls">${button('إغلاق','return-close','','secondary')}${button('تجاهل المحاولة المحفوظة','return-discard','','primary')}</div>`:
    pending?`<div class="info-note">${icon('wallet')} توجد محاولة إرسال محفوظة لهذا الطلب. يلزم التحقق من نتيجتها قبل إنشاء مرتجع آخر؛ سيُستخدم معرّف الإرسال نفسه.</div><p>الكميات: ${pending.p_items.map(x=>`${E(items().find(i=>i.item_id===x.item_id)?.name||'منتج')} × ${E(x.qty)}`).join('، ')}</p><p>${E(pending.p_note)}</p><div id="return-error" class="form-error" role="alert">${E(error)}</div>${controls()}`:
    !ctx.eligible?`<p>لا توجد كميات متاحة للمرتجع في طلب مسلّم.</p>${button('إغلاق','return-close','','secondary')}`:
    step==='select'?`<p class="muted">يلزم تحديد الكمية المرتجعة من كل منتج. تظهر الكميات المعادة سابقًا لمنع تكرارها.</p><div class="return-list">${items().map((i,n)=>`<article class="return-line"><div><b>${E(i.name)}</b><small>المطلوب ${E(i.qty)} · المرتجع سابقًا ${E(i.returned_qty)} · المتبقي ${E(i.remaining_qty)}</small><span>${money(i.unit_price)} للقطعة</span></div><label for="return-qty-${n}"><span>كمية الإرجاع</span><input id="return-qty-${n}" data-return-item="${E(i.item_id)}" aria-label="كمية إرجاع ${E(i.name)}" type="number" min="0" max="${E(i.remaining_qty)}" step="1" inputmode="numeric" value="${E(quantities[i.item_id]||0)}" ${i.remaining_qty===0?'disabled':''}></label></article>`).join('')}</div>
     ${button('إرجاع كل المتبقي','return-all','','text')}<label class="prompt-field"><span>سبب المرتجع (مطلوب)</span><textarea id="return-reason" minlength="3" maxlength="500" rows="2">${E(reason)}</textarea></label><label class="prompt-check"><input id="return-restock" type="checkbox" ${restock?'checked':''}><span>إعادة القطع المرتجعة إلى جرد مستودع البيع الأصلي</span></label>
     <div class="return-total" aria-live="polite"><span>سيُعاد إلى الرصيد</span><strong id="return-amount" class="amount">${money(amount())}</strong></div><p class="muted">أجرة التوصيل المنفّذ ${money(ctx.returns.fee_retained)} باقية للكابتن.</p><div id="return-error" class="form-error" role="alert">${E(error)}</div>${controls()}`:
     `<div class="return-list">${selection().map(x=>{const i=items().find(i=>i.item_id===x.item_id);return `<div class="return-review-line"><span>${E(i.name)} × ${E(x.qty)}</span><b class="amount">${money(Number(i.unit_price)*x.qty)}</b></div>`;}).join('')}</div><div class="return-total"><span>إجمالي الاسترداد إلى الرصيد</span><strong class="amount">${money(amount())}</strong></div><p>${restock?'تعود هذه الكميات إلى مستودع البيع الأصلي.':'يسجّل المرتجع دون زيادة جرد المخزون.'}</p><p>تُعكس حصص هذه القطع فقط، حتى إن أصبح رصيد أحد المستفيدين سالبًا. تبقى أجرة التوصيل ${money(ctx.returns.fee_retained)} للكابتن.</p><p class="note-pill admin">${E(reason)}</p><div id="return-error" class="form-error" role="alert">${E(error)}</div>${button('تعديل الاختيار','return-back','','text')}${controls()}`}
    </div>`;
   syncButtons();
  };
  const syncButtons=()=>{for(const b of d.querySelectorAll('button'))b.disabled=sending;for(const el of d.querySelectorAll('input,textarea'))el.disabled=sending||el.dataset.returnItem&&Number(el.max)===0;const b=d.querySelector('[data-action="return-next"]');if(b){b.disabled=sending||!pending&&step==='select'&&!selection().length;b.setAttribute('aria-busy',String(sending));if(sending)b.querySelector('span').textContent='جارٍ تسجيل المرتجع…';}};
  const input=()=>{
   if(sending||pending)return;
   for(const el of d.querySelectorAll('[data-return-item]'))quantities[el.dataset.returnItem]=el.value;
   reason=d.querySelector('#return-reason')?.value??reason;restock=d.querySelector('#return-restock')?.checked??restock;keep();
   const total=d.querySelector('#return-amount');if(total)total.textContent=money(amount());syncButtons();
  };
  const load=async()=>{try{ctx=await backend.personalReturnContext(order.id);if(!ctx||!Array.isArray(ctx.items))throw Error('تعذّر قراءة تفاصيل المرتجع.');error='';}catch(e){error=e.message;}paint();if(ctx&&!pending)d.querySelector('input:not([disabled])')?.focus();};
  const send=async()=>{
   if(sending||!active())return;
   try{
    if(!pending)persist({p_request:crypto.randomUUID(),p_order:order.id,p_revision:ctx.revision,p_items:selection(),p_note:reason.trim(),p_restock:restock});
    sending=true;error='';paint();
    const receipt=await backend.personalReturnSubmit(pending);
    if(!receipt?.id)throw Error('لم يصل إيصال مؤكد؛ يلزم التحقق من المحاولة نفسها.');
    forget();ctx={...ctx,receipt};step='success';
   }catch(e){
    error=arabicError(e,'تعذّر التحقق من النتيجة. يمكن إعادة المحاولة نفسها.');
    if(e.definite){forget();step='select';try{ctx=await backend.personalReturnContext(order.id);}catch{/* Keep the refusal visible; next send still checks revision. */}}
   }finally{sending=false;paint();}
  };
  const click=e=>{
   const act=e.target.closest('[data-action]')?.dataset.action;if(!act||sending)return;
   if(act==='return-close')return finish(null);
   if(act==='return-done')return finish(ctx.receipt);
   if(act==='return-load')return void load();
   if(act==='return-discard'){forget();damaged=false;error='';paint();d.querySelector('input:not([disabled])')?.focus();return;}
   if(act==='return-all'){for(const i of items())quantities[i.item_id]=i.remaining_qty;error='';return paint();}
   if(act==='return-back'){step='select';return paint();}
   if(act!=='return-next')return;
   if(pending||step==='review')return void send();
   input();error='';
   if(!selection().length)error='يلزم اختيار كمية مرتجعة واحدة على الأقل.';
   else if(items().some(i=>{const q=Number(quantities[i.item_id]||0);return !Number.isInteger(q)||q<0||q>i.remaining_qty;}))error='راجِع الكميات؛ يجب أن تكون صحيحة ولا تتجاوز المتبقي.';
   else if(reason.trim().length<3)error='يلزم كتابة سبب المرتجع من 3 أحرف على الأقل.';
   if(error){d.querySelector('#return-error').textContent=error;return;}
   step='review';paint();d.querySelector('[data-action="return-next"]')?.focus();
  };
  const externalClose=()=>finish(null);
  const cancel=e=>{e.preventDefault();if(!sending)finish(null);};
  d.classList.add('personal-return-dialog');d.addEventListener('click',click);d.addEventListener('input',input);d.addEventListener('change',input);d.addEventListener('cancel',cancel);d.addEventListener('close',externalClose);
  paint();d.showModal();void load();
 });
}

export function personalReturnHistory(data){
 if(!data)return '';
 return `<section class="detail-block return-history"><h3>مرتجعات الطلب الشخصي</h3><div class="return-total"><span>أُعيد إلى الرصيد</span><b class="amount">${money(data.refunded)}</b></div><div class="line-item"><span>صافي المنتجات الباقية</span><b>${money(data.net_products)}</b></div><p class="muted">أجرة التوصيل المنفّذ ${money(data.fee_retained)} باقية للكابتن. الفاتورة الأصلية محفوظة.</p>${(data.history||[]).map(r=>`<article class="return-history-receipt"><div><b class="amount">${money(r.amount)}</b><small>${date(r.at)}</small></div><p>${r.items.map(i=>`${E(i.name)} × ${E(i.qty)}`).join('، ')}</p><p>${E(r.note)}</p><small>${r.restock?'أُعيدت الكميات إلى جرد المستودع الأصلي':'دون إعادة إلى الجرد'} · إيصال <bdi>${E(r.id)}</bdi></small></article>`).join('')}</section>`;
}
