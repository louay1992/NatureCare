import { latinDigits } from './console-catalogue.js';
import { escapeHTML as E,money,span,counted } from './console-model.js';
export const PRIZE_TYPES={points:'نقاط النادي',cash:'رصيد مالي',delivery_min:'توصيل مجاني مشروط',gift_min:'منتج هدية مع مشتريات',product_delivery:'منتج وتوصيل مجانيان',invoice_percent:'خصم نسبة من الفاتورة',product_amount:'خصم مبلغ لمنتج',product_credit:'قيمة لمنتج من الرصيد'};
export function prizeFields(spec={},options={},prefix='reward_',store=false){
 const kind=spec.kind??(store?'delivery_min':'points'),t=spec.terms??{};
 const input=(name,label,value,type='number')=>`<label class="field"><span>${E(label)}</span><input name="${prefix+name}" type="${type}" value="${E(value??'')}" ${type==='number'?'min="0" step="0.01" inputmode="decimal" dir="ltr"':''}></label>`;
 const choices=(name,label,values,value)=>`<label class="field"><span>${E(label)}</span><select name="${prefix+name}">${values.map(([id,title])=>`<option value="${E(id)}"${id===value?' selected':''}>${E(title)}</option>`).join('')}</select></label>`;
 const section=(k,html)=>`<div class="form-grid wide" data-prize-kinds="${k}"${k.split(' ').includes(kind)?'':' hidden'}>${html}</div>`;
 return `<div class="form-grid wide" data-prize-editor="${prefix}">${choices('kind',store?'نوع القسيمة':'نوع الجائزة',Object.entries(PRIZE_TYPES).filter(([k])=>!store||!['points','cash'].includes(k)),kind)}
 ${section('cash invoice_percent product_amount product_credit',input('value',kind==='invoice_percent'?'نسبة الخصم (%)':'قيمة الجائزة أو الخصم (ل.س)',spec.value))}
 ${section('delivery_min gift_min product_delivery invoice_percent product_amount product_credit',input('valid_days','صلاحية القسيمة بعد إصدارها (يوم)',t.valid_days??30)+choices('channel','أين تستخدم القسيمة؟',[['both','طلب زبون أو من الرصيد'],['customer','طلب زبون'],['personal','من الرصيد فقط']],t.channels?.length===1?t.channels[0]:'both'))}
 ${section('gift_min product_delivery',choices('product_id','منتج الجائزة', [['','اختيار المنتج'],...(options.products??[])],t.product_id)+input('units','عدد قطع المنتج',t.units??1))}
 ${section('delivery_min gift_min',input('min_products','أدنى قيمة منتجات مدفوعة (ل.س)',t.min_products))}
 ${section('invoice_percent',input('max_invoice','أقصى قيمة فاتورة مؤهلة (ل.س)',t.max_invoice))}
 ${section('product_amount',input('min_unit','أدنى سعر لوحدة المنتج (ل.س)',t.min_unit))}
 ${section('delivery_min product_delivery',`<fieldset class="wide"><legend>محافظات التوصيل المشمولة</legend>${(options.provinces??[]).map(([id,title])=>`<label class="check-field"><input type="checkbox" name="${prefix}provinces" value="${E(id)}"${t.provinces?.includes(id)?' checked':''}><span>${E(title)}</span></label>`).join('')}</fieldset>`)}
 <p class="monthly-field-note wide">القسيمة استخدام واحد وفق شروطها؛ لا تُصرف قيمتها المتبقية نقدًا. المنتج يُجهّز ويُسلّم عبر مسار الجوائز.</p></div>`;
}
export function readPrize(form,prefix='reward_'){
 const d=new FormData(form),get=k=>String(d.get(prefix+k)??'');const kind=get('kind')||'points';const number=k=>Number(latinDigits(get(k)).replaceAll(',',''));
 const terms={valid_days:number('valid_days'),channels:['product_credit','product_delivery'].includes(kind)?['personal']:get('channel')==='both'?['customer','personal']:[get('channel')]};
 if(['gift_min','product_delivery'].includes(kind))Object.assign(terms,{product_id:get('product_id'),units:number('units')});
 if(['delivery_min','product_delivery'].includes(kind))terms.provinces=d.getAll(prefix+'provinces');
 for(const k of ['min_products','max_invoice','min_unit'])if(get(k))terms[k]=number(k);
 return {kind,value:['delivery_min','gift_min','product_delivery'].includes(kind)?1:number('value'),terms:['points','cash'].includes(kind)?{}:terms};
}
export function changePrize(target){
 const root=target.closest('[data-prize-editor]');if(!root||target.name!==root.dataset.prizeEditor+'kind')return;
 root.querySelectorAll('[data-prize-kinds]').forEach(x=>{x.hidden=!x.dataset.prizeKinds.split(' ').includes(target.value);});
 const value=root.querySelector(`[name="${root.dataset.prizeEditor}value"]`);if(value)value.parentElement.firstChild.textContent=target.value==='invoice_percent'?'نسبة الخصم (%)':'قيمة الجائزة أو الخصم (ل.س)';
 const channel=root.querySelector(`[name="${root.dataset.prizeEditor}channel"]`);if(channel){channel.disabled=['product_delivery','product_credit'].includes(target.value);if(channel.disabled)channel.value='personal';}
 const form=target.closest('form');if(root.dataset.prizeEditor==='reward_')for(const name of ['reward_points','reward_days']){const el=form.elements[name];if(el){el.closest('label').hidden=target.value!=='points';el.required=target.value==='points';}}
}
export function prizeProblem(p,prefix='reward_'){
 if(!(p.kind in PRIZE_TYPES))return [prefix+'kind','يلزم اختيار نوع الجائزة.'];
 if(p.kind==='points')return null;
 if(!Number.isFinite(p.value)||p.value<=0||p.value>9999999999.99||Math.abs(p.value*100-Math.round(p.value*100))>0.0001)return [prefix+'value','يلزم إدخال قيمة موجبة صحيحة بمنزلتين عشريتين كحد أقصى.'];
 if(p.kind==='cash')return null;
 const t=p.terms;
 if(!Number.isInteger(t.valid_days)||t.valid_days<1||t.valid_days>365)return [prefix+'valid_days','صلاحية القسيمة عدد أيام صحيح من 1 إلى 365.'];
 if(['gift_min','product_delivery'].includes(p.kind)&&(!t.product_id||!Number.isInteger(t.units)||t.units<1||t.units>100))return [prefix+'product_id','يلزم اختيار منتج الجائزة وكمية صحيحة من 1 إلى 100.'];
 if(['delivery_min','product_delivery'].includes(p.kind)&&!t.provinces?.length)return [prefix+'kind','يلزم تحديد محافظة واحدة على الأقل لتغطية التوصيل.'];
 const field={delivery_min:'min_products',gift_min:'min_products',invoice_percent:'max_invoice',product_amount:'min_unit'}[p.kind];
 if(field&&(!Number.isFinite(t[field])||t[field]<=0||t[field]>9999999999.99))return [prefix+field,'يلزم تحديد قيمة المنتجات المؤهلة بوضوح.'];
 if(p.kind==='invoice_percent'&&p.value>100)return [prefix+'value','نسبة الخصم لا تتجاوز 100 بالمئة.'];
 return null;
}
export function prizeDescription(row,options={}){
 const k=row.reward_kind??'points',t=row.reward_terms??{},v=Number(row.reward_value),count=Number(t.units??1);
 if(k==='points')return `نقاط النادي بصلاحية ${span(row.reward_days,'يوم')} من الاستلام.`;
 if(k==='cash')return `${money(v)} إلى المحفظة، مرة واحدة لكل مشاركة مكتملة.`;
 const product=(options.products??[]).find(([id])=>id===t.product_id)?.[1]??'المنتج المحدد';
 const area=(t.provinces??[]).map(id=>(options.provinces??[]).find(([key])=>key===id)?.[1]??'محافظة محددة').join('، ');
 const rule=k==='delivery_min'?`توصيل مجاني في ${area} لمنتجات مدفوعة بقيمة ${money(t.min_products)} على الأقل.`:k==='gift_min'?`هدية: ${counted(count,'قطعة')} من ${product} مع مشتريات بقيمة ${money(t.min_products)} على الأقل.`:k==='product_delivery'?`${counted(count,'قطعة')} من ${product} مع توصيل مجاني في ${area}، دون مشتريات إضافية أو تحصيل من المستلمة.`:k==='invoice_percent'?`خصم ${v}% من فاتورة منتجات لا تتجاوز ${money(t.max_invoice)}.`:k==='product_amount'?`خصم ${money(v)} لوحدة منتج سعرها ${money(t.min_unit)} أو أكثر.`:`تغطية حتى ${money(v)} لوحدة منتج في طلب من الرصيد؛ لا يصرف الباقي نقدًا.`;
 return `${rule} الصلاحية ${span(t.valid_days,'يوم')} من الإصدار. ${t.channels?.length===2?'طلب زبون أو من الرصيد':t.channels?.[0]==='customer'?'طلب زبون':'من الرصيد فقط'}. استخدام واحد، ولا تجمع مع عروض المنتجات.`;
}
