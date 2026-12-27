// Loaded only when the catalogue editor opens «خطط ساعدني».
import {escapeHTML as esc, money} from './console-model.js';
import {tierNumber} from './console-supervisor-pricing.js';
import {working} from './console-feedback.js';

const kinds={percent:'شرائح مئوية',amount:'شرائح بمبلغ ثابت'};
const valid=n=>Number.isFinite(n)&&n>=0&&n<=999999999.99&&Math.round(n*100)/100===n;
export function pricingProblem(doc,{kind,slot,name,limits,values}){
 if(!Object.hasOwn(kinds,kind)||![0,1,2].includes(slot))return 'يلزم تحديد خطة.';
 if(!name.trim()||name.trim().length>32)return 'يلزم إدخال اسم الخطة حتى 32 حرفًا.';
 if(doc[kind].some((p,i)=>i!==slot&&p.name.toLowerCase()===name.trim().toLowerCase()))return 'يلزم اختيار اسم مختلف عن الخطتين الأخريين.';
 if(!limits.length||limits.length>23||values.length!==limits.length+1)return 'يلزم الاختيار من شريحتين إلى 24 شريحة.';
 if(limits.some((n,i)=>!valid(n)||n<=(limits[i-1]??0)))return 'يلزم إدخال حدود موجبة ومتزايدة. يشمل كل نطاق حدّه الأعلى.';
 if(!values.every(valid))return 'يلزم إدخال صفر أو ربح موجب حتى تسع خانات ومنزلتين عشريتين.';
 if(new Set(values).size===1)return 'يجب أن يختلف الربح بين شريحتين على الأقل.';
 return '';
}
export function pricingExample(plan,price){
 const rate=plan.values[plan.limits.filter(edge=>price>edge).length];
 if(plan.kind==='amount'||rate===0)return rate;
 const base=BigInt(Math.round(price*100)),bp=BigInt(Math.round(rate*100));
 return Math.max(0,Number(((base*(10000n+bp)+500000n)/1000000n)*100n-base)/100);
}

export function pricingSheet(){
 return `<header class="sheet-head gp-head"><div><span class="eyebrow">المنتجات والأصناف</span>
  <h2 id="sheet-title">خطط «ساعدني»</h2><p>لزبائن المسوّقة والمشرفة. لا تتغيّر أسعار الفريق أو الأرباح المحفوظة.</p></div>
  <button type="button" class="button secondary" data-action="close">إغلاق</button></header>
  <form id="gallery-plans" class="rankings-form" novalidate>
    <div class="sheet-body"><div class="gp-tabs" data-kinds role="group" aria-label="طريقة التسعير"></div>
    <div class="gp-tabs" data-slots role="group" aria-label="الخطة"></div>
    <div data-fields></div><div class="gp-example"><label class="field">يمكن تجربة سعر الشركة للقطعة (ل.س)
    <input name="sample" dir="ltr" inputmode="decimal" autocomplete="off" value="1500"></label>
    <output aria-live="polite"></output><small>مثال قبل تطبيق سقف كل منتج.</small></div></div>
    <footer class="sheet-footer"><div role="alert" data-problem class="field-error"></div><div data-actions></div></footer>
  </form>`;
}

export function bindPlans(form,doc,write,mark,save){
 const q=s=>form.querySelector(s),input=s=>form.elements.namedItem(s);
 let kind='percent',slot=1,busy=false,edited=false;
 const chip=(field,id,active,label)=>`<button type="button" data-${field}="${id}" aria-pressed="${active}" ${edited||busy?'disabled':''}>${esc(label)}</button>`;
 const amount=(key,label,v)=>`<input aria-label="${label}" name="${key}" inputmode="decimal" dir="ltr" maxlength="12" autocomplete="off" value="${esc(String(v))}">`;
 function tabs(){
  q('[data-kinds]').innerHTML=Object.keys(kinds).map(k=>chip('kind',k,k===kind,kinds[k])).join('');
  q('[data-slots]').innerHTML=doc[kind].map((p,i)=>chip('slot',i,i===slot,p.name)).join('');
 }
 function fields(p){
  const n=p.values.length;
  q('[data-fields]').innerHTML=`<fieldset class="rank-group" ${write?'':'disabled'}><legend>الخطة ${slot+1} من 3</legend>
   <label class="field">اسم الخطة في التطبيق<input name="title" maxlength="32" value="${esc(p.name)}" autocomplete="off"></label>
   <p>سعر الشركة بالليرة السورية. تشمل الشريحة حدّها الأعلى وتبدأ التالية فوقه مباشرة.</p>
   <div class="gp-line"><b>يبدأ من</b><b>حتى</b><b>${kind==='percent'?'الربح %':'الربح ل.س'}</b></div>
   ${p.values.map((v,i)=>`<div class="gp-line" data-band>
    <span data-start></span>${i===n-1?'<span>بلا حد أعلى</span>':amount('end'+i,'الحد الأعلى للشريحة '+(i+1),p.limits[i])}
    ${amount('gain'+i,'ربح الشريحة '+(i+1),v)}
    <button type="button" class="button secondary" data-remove="${i}" aria-label="إزالة الشريحة ${i+1}" ${n<=2?'disabled':''}>−</button></div>`).join('')}
   <button type="button" class="button secondary" data-add ${n>=24?'disabled':''}>إضافة شريحة</button></fieldset>`;
  q('[data-actions]').innerHTML=write?'<button type="button" class="button secondary" data-revert>تراجع</button><button class="button primary" type="submit">حفظ الخطة</button>':'للاطلاع فقط';
  refresh();
 }
 function read(){
  const rows=Array.from(form.querySelectorAll('[data-band]'));
  return {kind,slot,name:input('title').value.trim(),revision:doc.revision,
   limits:rows.slice(1).map((_,i)=>input('end'+i).value),values:rows.map((_,i)=>input('gain'+i).value)};
 }
 function refresh(){
  const raw=read(),p={...raw,limits:raw.limits.map(tierNumber),values:raw.values.map(tierNumber)};
  const prior=doc[kind][slot];
  const modified=raw.name!==prior.name||raw.limits.join('|')!==prior.limits.join('|')||raw.values.join('|')!==prior.values.join('|');
  if(modified!==edited){edited=modified;mark(edited);tabs();}
  form.querySelectorAll('[data-start]').forEach((el,i)=>{el.textContent=i?'فوق '+raw.limits[i-1]:'أول سعر';});
  const error=pricingProblem(doc,p),base=tierNumber(input('sample').value),out=q('output');
  if(error)out.textContent='يلزم تصحيح الشرائح لرؤية النتيجة.';
  else if(!valid(base)||!base)out.textContent='يلزم إدخال سعر قطعة صالح.';
  else{
   const gain=pricingExample(p,base);
   out.textContent='ربح القطعة '+money(gain)+' · سعر الزبون '+money(Math.round((gain+base)*100)/100);
  }
  q('[data-problem]').classList.toggle('gp-note',!error);
  q('[data-problem]').textContent=error||(edited?'يلزم حفظ التعديل أو التراجع عنه للانتقال لخطة أخرى.':'');
  if(write){
   q('[type="submit"]').disabled=!!error||!edited||busy;
   q('[data-revert]').disabled=!edited||busy;
  }
  return error?null:p;
 }
 form.addEventListener('input',refresh);
 form.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||busy||b.disabled)return;
  const d=b.dataset;
  if(!edited&&(d.kind||d.slot!=null)){
   kind=d.kind||kind;slot=d.slot==null?1:Number(d.slot);tabs();fields(doc[kind][slot]);
   q(d.kind?'[data-kind][aria-pressed=true]':'[data-slot][aria-pressed=true]').focus({preventScroll:true});return;
  }
  if(!write)return;
  if('revert' in d){fields(doc[kind][slot]);return;}
  const p=read(),size=p.values.length;
  if('add' in d&&size<24){
   const last=tierNumber(p.limits.at(-1));
   p.limits.push(Number.isFinite(last)?String(Math.round((last+1000)*100)/100):'');
   p.values.push(p.values.at(-1));fields(p);input('end'+(size-1)).focus();
  }else if('remove' in d&&size>2){
   const i=Number(d.remove);p.values.splice(i,1);p.limits.splice(Math.min(i,size-2),1);
   fields(p);input('gain'+Math.min(i,size-2)).focus();
  }
 });
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!write||!edited||busy)return;
  const p=refresh();if(!p)return;
  busy=true;refresh();const free=working(q('[type="submit"]'));q('fieldset').disabled=true;
  try{await save(p);}
  catch{
   free();
   busy=false;q('fieldset').disabled=false;refresh();
   q('[data-problem]').classList.remove('gp-note');
   q('[data-problem]').textContent='تعذّر حفظ الخطة. يلزم التحقق من الاتصال وإعادة فتح الخطط للتحقّق من آخر تعديل.';
  }
 });
 tabs();fields(doc[kind][slot]);
}
