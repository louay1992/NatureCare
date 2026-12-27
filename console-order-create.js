// Administrator order creation by delivery area: on behalf of an approved marketer, or directly.
// Prices, fees, margins and the assigned captain are decided by the server. This module only collects
// the draft, validates the obvious mistakes early and shows the server's quote before anything is created.
import {escapeHTML as E,money as M,number as N,areaReady} from './console-model.js';
import {icon,button} from './console-views.js';
import {sheetHead} from './console-forms.js';
import {normalizeSyrianMobileInput,validateSyrianMobile} from './syrian-mobile.js';

// The number's rule is shared with the marketers' apps, whose words address a woman; the console words it for whoever works in it.
// The mark keeps the plus on the left of its number inside an Arabic sentence.
const TEN='المطلوب 10 أرقام تبدأ بـ 09، أو 9 أرقام بعد \u200e+963.';
const PHONE_PROBLEMS={required:'رقم الموبايل مطلوب.',characters:'رقم الموبايل يحتوي أحرفاً أو رموزاً غير مسموحة؛ المطلوب أرقام فقط.',direction:'ترتيب الرقم غير صحيح؛ مكان علامة + في البداية.',
  too_short:'رقم الموبايل ناقص؛ '+TEN,too_long:'رقم الموبايل يحتوي أرقاماً زائدة؛ '+TEN};
export const phoneProblem=({error,normalized})=>PHONE_PROBLEMS[error]||(/^(09|\+9639)/.test(normalized)?'بادئة الموبايل غير معتمدة حالياً؛ المعتمد 090 و093 و094 و095 و096 و098 و099.':'المطلوب رقم موبايل سوري يبدأ بـ 09 أو \u200e+9639.');
export const newLine=()=>({product:'',qty:'1',profit:'0'});
export const newOrderDraft=(request=globalThis.crypto?.randomUUID?.()||'')=>({
  mode:'direct',member:'',province:'',area:'',name:'',phone:'',address:'',note:'',
  lines:[newLine()],gift:'',quote:null,quoted:'',request,error:''
});

// Reads the visible form into a draft without losing structural state (quote, request id).
export function readOrderDraft(form,draft){
  const value=name=>form.elements[name]?.value??'';
  const next={...draft,mode:form.querySelector('[name="mode"]:checked')?.value||draft.mode};
  for(const key of ['member','province','area','name','phone','address','note'])next[key]=value(key);
  next.lines=[...form.querySelectorAll('.order-line')].map(row=>({
    product:row.querySelector('[name="product"]').value,
    qty:row.querySelector('[name="qty"]').value,
    profit:row.querySelector('[name="profit"]')?.value??'0'
  }));
  if(!next.lines.length)next.lines=[newLine()];
  return next;
}

// ---- A new order kept on this device until it is created ----
// One draft, and only for the account that wrote it, because it holds a customer's name, phone and address. It goes when
// the order is created or left on purpose, at sign-out, when another account signs in, and by itself after half a day.
const DRAFT_KEY='naturecare-new-order',DRAFT_LIFE=12*60*60*1000;
const KEPT=['mode','member','province','area','name','phone','address','note','gift','lines','request'];
const written=d=>['member','province','name','phone','address','note'].some(k=>String(d[k]??'').trim())||d.lines.length>1||Boolean(d.lines[0]?.product);
export function orderDrafts({store=()=>localStorage,now=Date.now}={}){
  const forget=()=>{try{store().removeItem(DRAFT_KEY);}catch{/* nothing is kept here */}};
  // What is on the device, or null: a damaged draft or one past its age is erased on the way.
  const read=()=>{
    try{
      const raw=store().getItem(DRAFT_KEY);if(!raw)return null;
      const x=JSON.parse(raw),age=now()-Number(x?.at);
      if(x?.user&&age>=0&&age<DRAFT_LIFE&&Array.isArray(x.draft?.lines)&&x.draft.lines.length)return x;
    }catch{/* erased below */}
    forget();return null;
  };
  return {
    keep(user,draft){
      if(!user)return;
      if(!written(draft))return forget();
      try{store().setItem(DRAFT_KEY,JSON.stringify({user,at:now(),draft:{...Object.fromEntries(KEPT.map(k=>[k,draft[k]])),sent:draft.sent===true}}));}catch{/* kept in memory only */}
    },
    /** What this account left, ready for the form. Its price is asked again; one that was sent without a reply keeps its request id, so the server never makes it twice. */
    of(user){
      const x=read();if(!x)return null;
      if(x.user!==user){forget();return null;}
      const fresh=newOrderDraft();
      return {...fresh,...x.draft,request:x.draft.sent?x.draft.request:fresh.request,kept:x.at};
    },
    sweep(){read();},
    forget
  };
}

// The exact request the server will receive, or what the administrator must fix: {error, field, line} of the first problem,
// and in `problems` every one of them, in the order of the form.
export function draftPayload(draft,d){
  const text=value=>String(value??'').trim(),problems=[],bad=(field,error,line)=>{problems.push({field,error,line});};
  const customer={name:text(draft.name),phone:text(draft.phone),address:text(draft.address),note:text(draft.note)};
  if(draft.mode==='member'&&!draft.member)bad('member','اختر المسوّقة المعتمدة.');
  if(!draft.province)bad('province','اختر المحافظة.');
  else if(!draft.area)bad('area','اختر المنطقة.');
  if(!customer.name||customer.name.length>120)bad('name','اكتب اسم الزبون (حتى 120 حرفًا).');
  const parsedPhone=validateSyrianMobile(customer.phone);
  if(!parsedPhone.valid)bad('phone',customer.phone?phoneProblem(parsedPhone):'اكتب رقم موبايل الزبون.');
  customer.phone=parsedPhone.local;
  if(customer.address.length<3||customer.address.length>1000)bad('address','اكتب عنوان الزبون.');
  const seen=new Set(),items=[];
  for(const [index,line] of draft.lines.entries()){
    if(!line.product)bad('product','اختر المنتج.',index);
    else if(seen.has(line.product))bad('product','المنتج مكرر؛ اجمع كمياته في بند واحد.',index);
    seen.add(line.product);
    const qty=Number(line.qty);
    const item={product_id:line.product,qty};
    const product=d?.products?.find(p=>p.id===line.product);
    if(!Number.isInteger(qty)||qty<1||qty>10000)bad('qty','الكمية عدد صحيح بين 1 و10000.',index);
    else if(product&&product.max_order_qty&&qty>Number(product.max_order_qty)&&draft.mode==='member')bad('qty','الحد الأعلى لهذا المنتج '+N(product.max_order_qty)+'.',index);
    if(draft.mode==='member'){
      const profit=Number(line.profit);
      if(line.profit===''||!Number.isFinite(profit)||profit<0)bad('profit','اكتب ربح المسوّقة (صفر أو أكثر).',index);
      item.profit=Math.round(profit*100)/100;
    }
    items.push(item);
  }
  if(problems.length)return {...problems[0],problems};
  // The basket gift picked from the quote's suggestion travels as one item after the lines (every channel does).
  if(draft.gift)items.push({basket_gift:draft.gift});
  return {mode:draft.mode,member:draft.mode==='member'?draft.member:null,province:draft.province,area:draft.area,customer,items};
}

const options=(rows,selected,hint)=>`<option value="">${E(hint)}</option>`+rows.map(r=>`<option value="${E(r.id)}" ${r.id===selected?'selected':''}>${E(r.label)}</option>`).join('');
const productRows=(d,mode)=>d.products.filter(p=>p.active&&(mode!=='member'||(p.app_published&&p.marketer_profit_cap!=null)))
  .map(p=>({id:p.id,label:p.name+' · '+M(p.price)}));

function lineRow(line,index,d,mode){
  return `<div class="order-line" data-index="${index}"><label class="field"><span>المنتج</span><select name="product">${options(productRows(d,mode),line.product,'اختر المنتج')}</select></label>`
    +`<label class="field"><span>الكمية</span><input name="qty" type="number" min="1" max="10000" step="1" inputmode="numeric" value="${E(line.qty)}"></label>`
    +(mode==='member'?`<label class="field"><span>ربح المسوّقة</span><input name="profit" type="number" min="0" step="0.01" inputmode="decimal" value="${E(line.profit)}"></label>`:'')
    +button('حذف','order-line-remove',String(index),'text','x')+`</div>`;
}

// The basket gift (owner, 7 December 2026): how far the basket is from a tier, then «قيمة السلة مؤهلة…» with the gifts of
// every tier it reaches. None is added until one is picked; it joins at 0 and never changes the total.
const GIFT_COUNTS=['هدية واحدة','هديتين','هدايا','هدية','هدية'];
function basketView(b){
  if(!b||typeof b!=='object')return '';
  const gifts=Array.isArray(b.gifts)?b.gifts:[];
  // The gift is for orders without offers (owner, 8 December 2026; 20261208130000): the quote names the offers that keep it away.
  const blocked=Array.isArray(b.blocked)?b.blocked.filter(o=>o&&o.title):[];
  const dropped=b.dropped?`<p class="info-note warn">${icon('warning-circle')} ${blocked.length?'أُزيلت هدية السلة: لا تُجمع مع العروض التي في هذا الطلب.':'لم تعد الهدية المختارة ضمن هدايا هذه السلة، فأُزيلت. اختر هدية أخرى.'}</p>`:'';
  if(blocked.length){
    const names=blocked.map(o=>`«${E(o.title)}»`),list=names.length===1?names[0]:`${names.slice(0,-1).join('، ')} و${names[names.length-1]}`;
    return `<p class="quote-basket-next quote-basket-blocked">${icon('gift')}<span><b>لا هدية سلة مع العروض</b> هدية السلة لا تُجمع مع أي عرض آخر، وفي هذا الطلب ${names.length===1?'عرض':'عروض'} ${list}.</span></p>${dropped}`;
  }
  if(!gifts.length)return b.next&&!b.reached?`<p class="quote-basket-next">${icon('gift')}<span>بقي ${M(b.next.missing)} للحصول على هدية مجانية مميزة</span></p>${dropped}`:dropped;
  const tiers=new Set(gifts.map(g=>g.tier_id)).size;
  const pick=g=>{const on=g.product_id===b.chosen;return `<button type="button" class="quote-gift${on?' on':''}" data-action="order-gift" data-value="${E(g.product_id)}" aria-pressed="${on}">${icon(on?'check-circle':'gift')}<span><b>${E(g.name)}</b><small>${Number(g.get_qty)>1?N(g.get_qty)+' قطع · ':''}${tiers>1?'من هدايا '+M(g.min_total)+' · ':''}بقيمة ${M(0)}</small></span></button>`;};
  const n=gifts.length,count=n===1?GIFT_COUNTS[0]:n===2?GIFT_COUNTS[1]:n<=10?N(n)+' '+GIFT_COUNTS[2]:N(n)+' '+GIFT_COUNTS[3];
  return `<section class="quote-basket" aria-label="هدية السلة"><h4>${icon('gift')}<span>قيمة السلة مؤهلة للحصول على هدية مجانية مميزة</span></h4>
    <p class="field-help">${b.chosen?'هدية واحدة للطلب، بقيمة 0 ولا تغيّر سعره.':`اختر هدية من ${count}، بقيمة 0 ولا تغيّر سعر الطلب. لا تُضاف إلا إن اخترتها.`}</p>
    <div class="quote-gifts" role="group" aria-label="الهدايا المؤهلة">${gifts.map(pick).join('')}</div>
    ${b.chosen?button('إزالة الهدية','order-gift','','text','x'):''}${dropped}</section>`;
}
// The basket tier's order discount and free delivery (stage C2, 20261207150000): the quote's own amounts, the total
// already net; the company bears both. Then what still reaches the next tier, at the console prices.
const tierBenefit=(kind,value,free)=>[kind==='percent'&&Number(value)>0?`خصم ${N(value)}%`:kind==='amount'&&Number(value)>0?`خصم ${M(value)}`:'',free?'توصيل مجاني':''].filter(Boolean).join(' + ');
function orderOfferView(q){
  if(!q.offer||typeof q.offer!=='object')return '';
  const d=Number(q.discount)||0,dd=Number(q.delivery_discount)||0;
  return (d>0?`<div class="line-item quote-offer"><span>عرض الإدارة · ${E(q.offer.title||q.offer.label||'عرض السلة')}</span><b>-${M(d)}</b></div>`:'')
    +(dd>0?`<div class="line-item quote-offer"><span>توصيل مجاني (عرض الإدارة)</span><b>-${M(dd)}</b></div>`:'');
}
function orderNextView(n){
  if(!n||typeof n!=='object'||!(Number(n.missing)>0))return '';
  const what=tierBenefit(n.discount_type,n.discount_value,n.free_delivery);
  return what?`<p class="info-note quote-offer-next">${icon('tag')} بقي ${M(n.missing)} بأسعار اللوحة للحصول على ${what}.</p>`:'';
}
const quoteLine=i=>{const free=i.offer?.role==='free',role=i.offer?.role;
  // The half-price pieces and a bundle's lines (20261208120000) carry their own tag beside the quantity.
  const tag=free?`<b class="quote-free-tag">${icon('gift')}هدية</b> `:role==='half'?`<b class="quote-free-tag deal">${icon('tag')}نصف السعر</b> `:role==='combo'?`<b class="quote-free-tag deal">${icon('package')}باقة «${E(i.offer.title)}»</b> `:'';
  return `<div class="line-item${free?' quote-free':''}"><div><b>${E(i.name)}</b><small>${tag}${N(i.qty)} × ${M(i.unit_price)}</small></div><strong>${M(Number(i.qty)*Number(i.unit_price))}</strong></div>`;};
export function quoteView(quote,d,areaId){
  if(!quote)return '';
  const area=d.areas.find(a=>a.id===areaId);
  const shipping=(quote.fulfillment ?? area?.fulfillment_mode)==='shipping';
  const ready='captain_id' in quote ? Boolean(quote.captain_id) : Boolean(area && areaReady(area,d));
  const captain=quote.captain_name ? ' إلى '+E(quote.captain_name) : shipping ? ' إلى الكابتن المسؤول عن الشحن' : ' إلى كابتن المنطقة';
  return `<div class="quote-box"><h3>ملخص الطلب من الخادم</h3>${quote.items.map(quoteLine).join('')}`
    +`${shipping && quote.shipping_company ? `<div class="line-item"><span>شركة الشحن</span><b>${E(quote.shipping_company)}</b></div>` : ''}
      ${shipping && quote.payment_method === 'shamcash_prepaid' ? '<div class="line-item"><span>طريقة الدفع</span><b>شام كاش مسبقاً</b></div>' : ''}
      <div class="line-item"><span>${shipping ? 'أجرة الشحن' : 'أجرة التوصيل'}</span><b>${M(quote.delivery_fee)}</b></div>
      ${shipping ? `<div class="line-item"><span>رسوم التحصيل</span><b>${quote.collection_fee==null ? 'بحاجة إلى شرائح' : M(quote.collection_fee)}</b></div>` : ''}
      ${orderOfferView(quote)}
      <div class="line-item total"><b>المبلغ الإجمالي</b><strong>${M(quote.total)}</strong></div>${orderNextView(quote.offer_next)}${basketView(quote.basket)}`
    +`<p class="info-note">${icon(ready?'check-circle':'warning-circle')} ${ready?'يُسند الطلب فور إنشائه'+captain+'.':'سيبقى الطلب بلا كابتن حتى ربط كابتن فعّال ومستودع للمنطقة.'}</p></div>`;
}

const keptAt=new Intl.DateTimeFormat('ar-SY-u-nu-latn',{timeZone:'Asia/Damascus',weekday:'long',hour:'numeric',minute:'2-digit'});
const keptNote=draft=>!draft.kept?'':`<div class="info-note order-kept" role="status">${icon('clock-counter-clockwise')}<div><b>أُعيدت مسودة لم يُحفظ طلبها</b><span>كُتبت على هذا الجهاز يوم ${E(keptAt.format(draft.kept))}.${draft.sent?' لم يصل رد الخادم عند إنشائها، فقد يكون الطلب موجوداً في القائمة.':''}</span>${button('بدء طلب فارغ','order-fresh','','secondary small','plus')}</div></div>`;
export function orderCreateSheet(d,draft){
  const members=d.memberships.filter(m=>m.status==='approved').map(m=>({id:m.id,label:m.name+(m.team_id?' · '+(d.teams.find(t=>t.id===m.team_id)?.name||''):'')}));
  const provinces=d.provinces.filter(p=>p.active).map(p=>({id:p.id,label:p.name}));
  const areas=d.areas.filter(a=>a.active&&a.province_id===draft.province).map(a=>({id:a.id,label:a.name+' · '+(a.fulfillment_mode==='shipping'?'شحن':'توصيل')+' · '+M(Number(a.delivery_fee)+(a.fulfillment_mode==='shipping'?Number(a.officer_fee||0):0))}));
  const memberMode=draft.mode==='member';
  const mode=(value,label,disabled)=>`<label class="check-field"><input type="radio" name="mode" value="${value}" ${draft.mode===value?'checked':''} ${disabled?'disabled':''}><span>${E(label)}</span></label>`;
  return sheetHead('طلب جديد','يحدد الخادم الإسناد ويحسب الأسعار والأجور حسب المنطقة. راجع الملخص قبل الإنشاء.')
    +`<form id="order-create" novalidate><div class="sheet-body">${keptNote(draft)}<section class="detail-block"><h3>نوع الطلب</h3><div class="button-row wrap">${mode('direct','طلب مباشر بسعر الإدارة')}${mode('member','باسم مسوّقة معتمدة',!members.length)}</div>`
    +(memberMode?`<label class="field"><span>المسوّقة</span><select name="member">${options(members,draft.member,'اختر المسوّقة')}</select></label><p class="info-note">${icon('shield-check')} يُسعَّر الطلب بهامش فريقها وربحها المدخل لكل بند، ويُحتسب باسمها.</p>`
      :`<p class="info-note">${icon('shield-check')} بسعر الإدارة فقط، بلا هامش مشرفة ولا ربح مسوّقة.${members.length?'':' لا توجد مسوّقة معتمدة بعد.'}</p>`)
    +`</section><section class="detail-block"><h3>الزبون والمنطقة</h3><div class="form-grid"><label class="field"><span>المحافظة</span><select name="province">${options(provinces,draft.province,'اختر المحافظة')}</select></label>`
    +`<label class="field"><span>المنطقة</span><select name="area" ${draft.province?'':'disabled'}>${options(areas,draft.area,draft.province?'اختر المنطقة':'اختر المحافظة أولاً')}</select></label>`
    +`<label class="field"><span>اسم الزبون</span><input name="name" maxlength="120" autocomplete="off" value="${E(draft.name)}"></label>`
    +`<label class="field"><span>رقم موبايل الزبون</span><input name="phone" type="tel" dir="ltr" style="text-align:left;unicode-bidi:isolate" inputmode="tel" autocomplete="tel" aria-describedby="order-phone-error" value="${E(draft.phone)}"><small id="order-phone-error" class="form-error" aria-live="polite"></small></label>`
    +`<label class="field wide"><span>العنوان</span><textarea name="address" rows="2" maxlength="1000">${E(draft.address)}</textarea></label>`
    +`<label class="field wide"><span>ملاحظة (اختيارية)</span><textarea name="note" rows="2" maxlength="500">${E(draft.note)}</textarea></label></div></section>`
    +`<section class="detail-block"><h3>المنتجات</h3><div id="order-lines">${draft.lines.map((l,i)=>lineRow(l,i,d,draft.mode)).join('')}</div>${button('إضافة منتج','order-line-add','','secondary','plus')}</section>`
    +`<section class="detail-block"><div id="order-quote">${quoteView(draft.quote,d,draft.area)}</div>${button('احتساب الملخص','order-quote','','secondary','check')}</section>`
    +`<div id="order-form-error" class="form-error" role="alert">${E(draft.error)}</div></div>`
    +`<footer class="sheet-footer">${button('رجوع','close','','secondary')}<button type="submit" class="button primary" ${draft.quote?'':'disabled'}>${icon('check')}<span>إنشاء الطلب</span></button></footer></form>`;
}

/** Normalize only formatting, mapping selection through the removed characters.
 * Never regroup/expand/reverse a value while the administrator edits its middle. */
export function syncOrderPhone(form,{force=false}={}){
  const input=form?.elements?.phone,box=form?.querySelector('#order-phone-error');
  if(!input||!box)return true;
  const original=input.value,start=input.selectionStart,end=input.selectionEnd;
  const cleaned=normalizeSyrianMobileInput(original);
  if(cleaned!==original){
    input.value=cleaned;
    if(start!=null&&end!=null)input.setSelectionRange(normalizeSyrianMobileInput(original.slice(0,start)).length,normalizeSyrianMobileInput(original.slice(0,end)).length);
  }
  const result=validateSyrianMobile(cleaned),message=(force||cleaned)&&!result.valid?phoneProblem(result):'';
  input.setAttribute('aria-invalid',message?'true':'false');
  box.textContent=message;
  return result.valid;
}
