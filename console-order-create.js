// Administrator order creation by delivery area: on behalf of an approved marketer, or directly.
// Prices, fees, margins and the assigned captain are decided by the server. This module only collects
// the draft, validates the obvious mistakes early and shows the server's quote before anything is created.
import {escapeHTML as E,money as M,number as N,areaReady} from './console-model.js';
import {icon,button} from './console-views.js';
import {sheetHead} from './console-forms.js';

export const newLine=()=>({product:'',qty:'1',profit:'0'});
export const newOrderDraft=(request=globalThis.crypto?.randomUUID?.()||'')=>({
  mode:'direct',member:'',province:'',area:'',name:'',phone:'',address:'',note:'',
  lines:[newLine()],quote:null,quoted:'',request,error:''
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

// The exact request the server will receive, or the first problem the administrator must fix.
export function draftPayload(draft,d){
  const text=value=>String(value??'').trim();
  const customer={name:text(draft.name),phone:text(draft.phone),address:text(draft.address),note:text(draft.note)};
  if(draft.mode==='member'&&!draft.member)return {error:'اختر المسوّقة المعتمدة.'};
  if(!draft.province)return {error:'اختر المحافظة.'};
  if(!draft.area)return {error:'اختر المنطقة.'};
  if(!customer.name||customer.name.length>120)return {error:'اكتب اسم الزبون (حتى 120 حرفًا).'};
  if(customer.phone.length<7||customer.phone.length>24)return {error:'اكتب رقم هاتف صالحًا.'};
  if(customer.address.length<3||customer.address.length>1000)return {error:'اكتب عنوان الزبون.'};
  const seen=new Set(),items=[];
  for(const [index,line] of draft.lines.entries()){
    const label='البند '+(index+1)+': ';
    if(!line.product)return {error:label+'اختر المنتج.'};
    if(seen.has(line.product))return {error:label+'المنتج مكرر؛ اجمع كمياته في بند واحد.'};
    seen.add(line.product);
    const qty=Number(line.qty);
    if(!Number.isInteger(qty)||qty<1||qty>10000)return {error:label+'الكمية عدد صحيح بين 1 و10000.'};
    const item={product_id:line.product,qty};
    const product=d?.products?.find(p=>p.id===line.product);
    if(product&&product.max_order_qty&&qty>Number(product.max_order_qty)&&draft.mode==='member')return {error:label+'الحد الأعلى لهذا المنتج '+N(product.max_order_qty)+'.'};
    if(draft.mode==='member'){
      const profit=Number(line.profit);
      if(line.profit===''||!Number.isFinite(profit)||profit<0)return {error:label+'اكتب ربح المسوّقة (صفر أو أكثر).'};
      item.profit=Math.round(profit*100)/100;
    }
    items.push(item);
  }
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

export function quoteView(quote,d,areaId){
  if(!quote)return '';
  const area=d.areas.find(a=>a.id===areaId);
  const shipping=(quote.fulfillment ?? area?.fulfillment_mode)==='shipping';
  const ready='captain_id' in quote ? Boolean(quote.captain_id) : Boolean(area && areaReady(area,d));
  const captain=quote.captain_name ? ' إلى '+E(quote.captain_name) : shipping ? ' إلى الكابتن المسؤول عن الشحن' : ' إلى كابتن المنطقة';
  return `<div class="quote-box"><h3>ملخص الطلب من الخادم</h3>${quote.items.map(i=>`<div class="line-item"><div><b>${E(i.name)}</b><small>${N(i.qty)} × ${M(i.unit_price)}</small></div><strong>${M(Number(i.qty)*Number(i.unit_price))}</strong></div>`).join('')}`
    +`${shipping && quote.shipping_company ? `<div class="line-item"><span>شركة الشحن</span><b>${E(quote.shipping_company)}</b></div>` : ''}
      ${shipping && quote.payment_method === 'shamcash_prepaid' ? '<div class="line-item"><span>طريقة الدفع</span><b>شام كاش مسبقاً</b></div>' : ''}
      <div class="line-item"><span>${shipping ? 'أجرة الشحن' : 'أجرة التوصيل'}</span><b>${M(quote.delivery_fee)}</b></div>
      ${shipping ? `<div class="line-item"><span>رسوم التحصيل</span><b>${quote.collection_fee==null ? 'بحاجة إلى شرائح' : M(quote.collection_fee)}</b></div>` : ''}
      <div class="line-item total"><b>المبلغ الإجمالي</b><strong>${M(quote.total)}</strong></div>`
    +`<p class="info-note">${icon(ready?'check-circle':'warning-circle')} ${ready?'يُسند الطلب فور إنشائه'+captain+'.':'سيبقى الطلب بانتظار الإسناد حتى ربط كابتن فعّال ومستودع للمنطقة.'}</p></div>`;
}

export function orderCreateSheet(d,draft){
  const members=d.memberships.filter(m=>m.status==='approved').map(m=>({id:m.id,label:m.name+(m.team_id?' · '+(d.teams.find(t=>t.id===m.team_id)?.name||''):'')}));
  const provinces=d.provinces.filter(p=>p.active).map(p=>({id:p.id,label:p.name}));
  const areas=d.areas.filter(a=>a.active&&a.province_id===draft.province).map(a=>({id:a.id,label:a.name+' · '+(a.fulfillment_mode==='shipping'?'شحن':'توصيل')+' · '+M(Number(a.delivery_fee)+(a.fulfillment_mode==='shipping'?Number(a.officer_fee||0):0))}));
  const memberMode=draft.mode==='member';
  const mode=(value,label,disabled)=>`<label class="check-field"><input type="radio" name="mode" value="${value}" ${draft.mode===value?'checked':''} ${disabled?'disabled':''}><span>${E(label)}</span></label>`;
  return sheetHead('طلب جديد','يحدد الخادم الإسناد ويحسب الأسعار والأجور حسب المنطقة. راجع الملخص قبل الإنشاء.')
    +`<form id="order-create" novalidate><div class="sheet-body"><section class="detail-block"><h3>نوع الطلب</h3><div class="button-row wrap">${mode('direct','طلب مباشر بسعر الإدارة')}${mode('member','باسم مسوّقة معتمدة',!members.length)}</div>`
    +(memberMode?`<label class="field"><span>المسوّقة</span><select name="member">${options(members,draft.member,'اختر المسوّقة')}</select></label><p class="info-note">${icon('shield-check')} يُسعَّر الطلب بهامش فريقها وربحها المدخل لكل بند، ويُحتسب باسمها.</p>`
      :`<p class="info-note">${icon('shield-check')} بسعر الإدارة فقط، بلا هامش مشرفة ولا ربح مسوّقة.${members.length?'':' لا توجد مسوّقة معتمدة بعد.'}</p>`)
    +`</section><section class="detail-block"><h3>الزبون والمنطقة</h3><div class="form-grid"><label class="field"><span>المحافظة</span><select name="province">${options(provinces,draft.province,'اختر المحافظة')}</select></label>`
    +`<label class="field"><span>المنطقة</span><select name="area" ${draft.province?'':'disabled'}>${options(areas,draft.area,draft.province?'اختر المنطقة':'اختر المحافظة أولاً')}</select></label>`
    +`<label class="field"><span>اسم الزبون</span><input name="name" maxlength="120" autocomplete="off" value="${E(draft.name)}"></label>`
    +`<label class="field"><span>الهاتف</span><input name="phone" dir="ltr" inputmode="tel" maxlength="24" autocomplete="off" value="${E(draft.phone)}"></label>`
    +`<label class="field wide"><span>العنوان</span><textarea name="address" rows="2" maxlength="1000">${E(draft.address)}</textarea></label>`
    +`<label class="field wide"><span>ملاحظة (اختيارية)</span><textarea name="note" rows="2" maxlength="500">${E(draft.note)}</textarea></label></div></section>`
    +`<section class="detail-block"><h3>المنتجات</h3><div id="order-lines">${draft.lines.map((l,i)=>lineRow(l,i,d,draft.mode)).join('')}</div>${button('إضافة منتج','order-line-add','','secondary','plus')}</section>`
    +`<section class="detail-block"><div id="order-quote">${quoteView(draft.quote,d,draft.area)}</div>${button('احتساب الملخص','order-quote','','secondary','check')}</section>`
    +`<div id="order-form-error" class="form-error" role="alert">${E(draft.error)}</div></div>`
    +`<footer class="sheet-footer">${button('إلغاء','close','','secondary')}<button type="submit" class="button primary" ${draft.quote?'':'disabled'}>${icon('check')}<span>إنشاء الطلب</span></button></footer></form>`;
}
