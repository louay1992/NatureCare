// «عتبات الزبون» in the console's offers tab (server 20261217130000; docs/customer-app-plan.ar.md, ق5 and ق17): NatureCare's
// cart thresholds for the customer app alone. The list, the editor and the parsing live here; console-app.js wires the
// calls and the sheet. The server checks every field again (THRESHOLD) and is the only judge of what applies.
//
// The rules the editor states, as the owner set them: the threshold is measured on what the customer pays for the products
// that carry no offer (NatureCare's or her seller's), without the delivery; it combines with no other offer; the company's
// own threshold (حد السلة) never reaches the customer app.
import {escapeHTML as E,number as N,money as M,date} from './console-model.js';
import {icon,button} from './console-views.js';
import {sheetHead} from './console-forms.js';

export const blankThresholds=()=>({list:null,loading:false,error:'',saved:null});

export const THRESHOLD_RULE='تُحسب العتبة على ما يدفعه الزبون لمنتجات لا يحمل أيٌّ منها عرضًا من NatureCare أو من بائعته، دون أجرة التوصيل. ولا تجتمع مع أي عرض آخر، وحدّ السلة الخاص بطلبات الفريق لا يصل إلى تطبيق الزبون.';

/** What the threshold gives, in the words the customer reads. */
export function benefitText(t){
 const parts=[];
 if(t.discount_type==='percent')parts.push(`خصم ${N(t.discount_value)}%`);
 else if(t.discount_type==='amount')parts.push(`خصم ${M(t.discount_value)}`);
 if(t.free_delivery)parts.push('توصيل مجاني');
 return parts.join(' و')||'—';
}
export function thresholdState(t,now=Date.now()){
 if(!t.active)return ['موقوفة','closed'];
 if(t.ends_at&&Date.parse(t.ends_at)<=now)return ['انتهت','cancelled'];
 if(t.starts_at&&Date.parse(t.starts_at)>now)return ['مجدولة','assigned'];
 return ['فعّالة','delivered'];
}

// The row just saved or changed lights once (console.css .cth-row[data-saved]): `saved` is {id,at} on performance.now(),
// so a repaint within its 1.2s continues the ring (--since) and a later one draws the row plain, as the offers list does.
const savedMark=(s,id,clock)=>{const ago=s&&s.id===id?clock-s.at:Infinity;return ago<1200?` data-saved style="--since:-${Math.round(ago)}ms"`:'';};
function row(t,write,now,saved){
 const [label,tone]=thresholdState(t,now);
 const actions=write?`<div class="cth-actions">${button('تعديل','cth-open',t.id,'text','pencil-simple')}${t.active?button('إيقاف','cth-pause',t.id,'text','pause'):button('استئناف','cth-resume',t.id,'text','arrows-clockwise')}${button('حذف','cth-delete',t.id,'text','x')}</div>`:'';
 return `<li class="cth-row" data-threshold="${E(t.id)}"${saved}>
  <span class="cth-min" aria-hidden="true">${icon('basket')}</span>
  <div class="cth-text"><b>${E(t.title)}</b><span>من <bdi>${M(t.min_total)}</bdi> · ${E(benefitText(t))}</span>
   <small>${t.ends_at?`حتى ${E(date(t.ends_at))}`:'بلا تاريخ انتهاء'}</small></div>
  <span class="status-pill s-${tone}">${E(label)}</span>${actions}</li>`;
}

/** The tab's body, tools and action, in the shape offersWorkspace returns. */
export function thresholdsWorkspace(st,write,now=Date.now(),swap=''){
 const readNote=write?'':`<p class="info-note padded-note">${icon('eye')} للاطلاع فقط: إنشاء العتبات وتعديلها لحسابات التعديل.</p>`;
 const rule=`<p class="info-note cth-rule">${icon('info')} ${E(THRESHOLD_RULE)}</p>`;
 const action=write?button('عتبة جديدة','cth-new','','primary','plus'):'';
 let body;
 const clock=performance.now();
 if(!st.list&&st.error)body=`<div class="offer-problem" role="alert"><span class="round-icon amber">${icon('warning-circle')}</span><div><b>تعذّر تحميل العتبات</b><p>${E(st.error)}</p></div>${button('إعادة المحاولة','cth-reload','','secondary','arrows-clockwise')}</div>`;
 else if(!st.list)body=`<div class="offer-skeleton" role="status" aria-busy="true"><span class="sr-only">جارٍ تحميل العتبات…</span>${'<div><i></i><i></i><i></i></div>'.repeat(2)}</div>`;
 else if(!st.list.length)body=`<div class="offer-empty"><span class="offer-empty-art" aria-hidden="true">${icon('basket')}<b>%</b></span><h3>لا عتبات للزبائن بعد</h3><p>عتبة الزبون تعطي من يطلب بنفسه من تطبيق الزبون خصمًا أو توصيلًا مجانيًا حين تبلغ سلته حدًا تختاره. ويرى الزبون في سلته كم بقي له.</p>${write?button('إنشاء أول عتبة','cth-new','','primary','plus'):''}</div>`;
 else body=`<ul class="cth-list" aria-label="عتبات الزبون">${st.list.map(t=>row(t,write,now,savedMark(st.saved,t.id,clock))).join('')}</ul>`;
 return {body:readNote+rule+`<div class="offer-view" id="offer-view-panel" data-view="customer"${swap}>${body}</div>`,action};
}

const field=(name,label,value,attrs='')=>`<label class="field"><span>${E(label)}</span><input name="${name}" value="${E(value??'')}" ${attrs}></label>`;
const dayValue=v=>v?String(v).slice(0,10):'';

/** The editor, in the sheet. */
export function thresholdForm(t,canSave){
 const x=t||{title:'',min_total:'',discount_type:'percent',discount_value:'',free_delivery:false,ends_at:null,active:true};
 const kind=x.discount_type||'none';
 const seg=`<div class="offer-seg" role="radiogroup" aria-label="الخصم">${[['percent','نسبة','percent'],['amount','مبلغ','tag'],['none','بلا خصم','x']].map(([v,l,i])=>
  `<label class="offer-seg-opt"><input type="radio" name="discount_type" value="${v}" ${kind===v?'checked':''}>${icon(i)}<span>${l}</span></label>`).join('')}</div>`;
 return `${sheetHead(t?'تعديل عتبة الزبون':'عتبة زبون جديدة','لتطبيق الزبون وحده')}
 <form id="cth-form" class="editor-form cth-form" data-id="${E(t?.id||'')}" novalidate>
  <fieldset class="cth-fields"${canSave?'':' disabled'}>
   <p class="info-note">${icon('info')} ${E(THRESHOLD_RULE)}</p>
   ${field('title','اسم العتبة كما يراه الزبون',x.title,'maxlength="60" required autocomplete="off"')}
   ${field('min_total','الحد الأدنى للسلة (ل.س)',x.min_total,'inputmode="decimal" dir="ltr" required')}
   <div class="field"><span>الخصم</span>${seg}</div>
   ${field('discount_value','قيمة الخصم (نسبة من 1 إلى 90، أو مبلغ أقل من الحد)',x.discount_value,`inputmode="decimal" dir="ltr"${kind==='none'?' disabled':''}`)}
   <label class="check-row"><input type="checkbox" name="free_delivery" ${x.free_delivery?'checked':''}><span>توصيل مجاني أيضًا (لا يشمل مناطق الشحن)</span></label>
   ${field('ends_at','آخر يوم (اختياري)',dayValue(x.ends_at),'type="date"')}
   <label class="check-row"><input type="checkbox" name="active" ${x.active!==false?'checked':''}><span>فعّالة الآن</span></label>
   <p class="form-problem" role="alert" hidden></p>
  </fieldset>
  ${canSave?`<div class="sheet-actions"><button type="submit" class="button primary">${icon('check')}<span>حفظ العتبة</span></button></div>`:''}
 </form>`;
}

/** What the form sends to admin_save_customer_threshold. */
export function thresholdValues(form){
 const v=name=>form.querySelector(`[name=${name}]`);
 const kind=form.querySelector('[name=discount_type]:checked')?.value||'none';
 const num=s=>{const t=String(s??'').trim().replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,،]/g,'');return t===''?null:Number(t);};
 const end=v('ends_at').value;
 return {title:v('title').value.trim(),min_total:num(v('min_total').value),discount_type:kind==='none'?null:kind,
  discount_value:kind==='none'?null:num(v('discount_value').value),free_delivery:v('free_delivery').checked,
  // The last day ends at the end of that day in Damascus (UTC+3).
  ends_at:end?new Date(`${end}T23:59:59+03:00`).toISOString():null,active:v('active').checked};
}

/** The first problem the form can see on its own, with the field to focus. */
export function thresholdProblem(v){
 if(v.title.length<2)return {field:'title',message:'يلزم كتابة اسم للعتبة من حرفين على الأقل.'};
 if(!(v.min_total>0))return {field:'min_total',message:'يلزم كتابة حد أدنى أكبر من صفر.'};
 if(!v.discount_type&&!v.free_delivery)return {field:'discount_value',message:'يلزم اختيار خصم أو توصيل مجاني: العتبة بلا فائدة لا تُحفظ.'};
 if(v.discount_type==='percent'&&!(v.discount_value>=1&&v.discount_value<=90))return {field:'discount_value',message:'النسبة من 1 إلى 90.'};
 if(v.discount_type==='amount'&&!(v.discount_value>0&&v.discount_value<v.min_total))return {field:'discount_value',message:'المبلغ أكبر من صفر وأقل من الحد الأدنى.'};
 if(v.ends_at&&Date.parse(v.ends_at)<=Date.now())return {field:'ends_at',message:'آخر يوم في المستقبل.'};
 return null;
}
export function showThresholdProblem(form,fieldName,message){
 const p=form.querySelector('.form-problem');
 for(const el of form.querySelectorAll('[aria-invalid]'))el.removeAttribute('aria-invalid');
 if(!message){p.hidden=true;p.textContent='';return;}
 p.hidden=false;p.textContent=message.replace(/^THRESHOLD:\s*/,'');
 const el=fieldName&&form.querySelector(`[name=${fieldName}]`);
 if(el){el.setAttribute('aria-invalid','true');el.focus();}
}
/** The value field follows the discount choice. */
export function thresholdSync(form){
 const kind=form.querySelector('[name=discount_type]:checked')?.value||'none',value=form.querySelector('[name=discount_value]');
 value.disabled=kind==='none';if(kind==='none')value.value='';
}
export const thresholdCount=n=>`${N(n)} ${n===1?'عتبة':n===2?'عتبتان':n<=10?'عتبات':'عتبة'}`;
