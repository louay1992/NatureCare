// The three suggestions are company settings, never instructions to update a team.
// A legacy settings record can have only the limits. Use the same defaults as the server.
import {escapeHTML as E, number as N, money as M} from './console-model.js';

const plans=[
 ['high','عالي',[14,12,11,10,9,8]],
 ['balanced','متوازن',[12,10,9,8,7,6]],
 ['smart','ذكي',[10,8,7,6.5,6,5]],
];
const bands=['حتى 1,000','فوق 1,000 حتى 2,000','فوق 2,000 حتى 3,000','فوق 3,000 حتى 4,000','فوق 4,000 حتى 5,000','فوق 5,000'];
const key=(plan,index)=>`band-${plan}-${index}`;
const clamp=(rate,min,max)=>Math.min(max,Math.max(min,rate));

// Cents and basis points keep exact .50 ties, including when a floating-point
// multiplication would fall just below them. Round the sale price once per piece.
export function wholeTeamPrice(base,rate){
 const cents=Math.round(Number(base)*100),bp=Math.round(Number(rate)*100);
 if(!Number.isSafeInteger(cents)||cents<=0||!Number.isSafeInteger(bp)||bp<0||bp>100000)return null;
 const gross=(BigInt(cents)*BigInt(10000+bp)+500000n)/1000000n;
 return gross*100n<BigInt(cents)||gross>9999999999n?null:Number(gross);
}
export function teamPriceSpan(base,min,max){
 const low=wholeTeamPrice(base,min),high=wholeTeamPrice(base,max);
 if(high==null&&Number(base)>9999999999/(1+Number(max)/100))return 'السعر يتجاوز الحد المسموح';
 if(high==null)return 'موقوف لأن السعر بعد التقريب أقل من سعر الإدارة';
 if(low==null)return `حتى ${M(high)} · تُوقف النسب التي تعطي سعراً دون سعر الإدارة`;
 return low===high?M(low):M(low)+' – '+M(high);
}
export function supervisorPresets(settings,{effective=false}={}){
 const min=Number(settings?.supervisor_min??0),max=Number(settings?.supervisor_max??1000);
 return Object.fromEntries(plans.map(([plan,,defaults])=>{
  const saved=settings?.supervisor_price_presets?.[plan];
  const rates=defaults.map((initial,i)=>{
   const stored=saved?.[i];
   return typeof stored==='number'&&Number.isFinite(stored)?(effective?clamp(stored,min,max):stored):clamp(initial,min,max);
  });
  return [plan,rates];
 }));
}

function matrix(rates,editable){
 const headers=plans.map(([,label])=>`<th scope="col">${label}</th>`).join('');
 return `<table class="sp-grid" aria-label="نسب ربح المشرفة بحسب سعر الإدارة">
  <thead><tr><th scope="col">سعر الإدارة (ل.س)</th>${headers}</tr></thead>
  <tbody>${bands.map((band,index)=>`<tr data-sp-band="${index}"><th scope="row">${band}</th>${plans.map(([plan,label])=>{
    const rate=rates[plan][index];
    return editable?`<td><input name="${key(plan,index)}" value="${E(rate)}" inputmode="decimal" dir="ltr" required aria-label="${label}، ${band} ل.س، نسبة الربح" aria-describedby="sp-status"></td>`
      :`<td><bdi dir="ltr">${N(rate)}%</bdi></td>`;
   }).join('')}</tr>`).join('')}</tbody></table>`;
}
export function supervisorPresetsSummary(settings){
 if(!settings)return '';
 return `<details class="sp-summary"><summary>اقتراحات «التحكم الذكي» للمشرفة</summary>
  ${matrix(supervisorPresets(settings,{effective:true}),false)}
 </details>`;
}
export function supervisorPresetsForm(settings){
 return `<section class="sp-editor wide" aria-labelledby="sp-title">
  <h3 id="sp-title">اقتراحات «التحكم الذكي»</h3>
  <p>أدخل نسبة الربح لكل شريحة من سعر الإدارة. تختار المشرفة اقتراحاً ويمكنها تخصيص النسب قبل التطبيق.</p>
  <div id="sp-status" role="status"></div>
  <button type="button" class="button secondary" data-sp-fit hidden>ضبط النسب المتجاوزة عند أقرب حد</button>
  ${matrix(supervisorPresets(settings),true)}
  <div class="sp-preview"><label class="field"><span>جرّب سعر إدارة للقطعة (ل.س)</span><input data-sp-base inputmode="decimal" dir="ltr" value="1750"></label>
   <div data-sp-example aria-live="polite"></div>
   <p>يُقرّب سعر المسوّقة إلى أقرب ليرة لكل قطعة. يُقرّب النصف إلى الأعلى.</p>
  </div>
 </section>`;
}

function decimal(raw,max){
 const text=String(raw??'').trim().replace(/[٠-٩]/g,d=>d.charCodeAt(0)-1632).replace(/[۰-۹]/g,d=>d.charCodeAt(0)-1776).replace(/[٫,]/g,'.');
 return /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(text)&&Number(text)<=max?Number(text):null;
}
export function readSupervisorLimits(fields,fit=false){
 const min=decimal(fields.min,1000),max=decimal(fields.max,1000);
 // The rise above which a supervisor's review warns her (her members' customers' price); sent only by a form that has it.
 const warn='rise_warn' in fields?decimal(fields.rise_warn,100):undefined;
 const invalid=[],outOfRange=[],presets={};
 if(min==null)invalid.push('min');
 if(max==null)invalid.push('max');
 if(warn===null)invalid.push('rise_warn');
 const reversed=min!=null&&max!=null&&min>max;
 if(reversed)invalid.push('min','max');
 const validBounds=!invalid.length;
 for(const [plan] of plans){
  presets[plan]=bands.map((_,i)=>{
   const name=key(plan,i),value=decimal(fields[name],1000);
   if(value==null)invalid.push(name);
   else if(validBounds&&(value<min||value>max)){
    if(fit)return clamp(value,min,max);
    outOfRange.push(name);
   }
   return value;
  });
 }
 const message=reversed?'الحد الأدنى يجب ألّا يتجاوز الحد الأعلى.':
  warn===null?'أدخل نسبة التنبيه من 0 إلى 100 بمنزلتين عشريتين على الأكثر.':
  invalid.length?'أدخل نسبة من 0 إلى 1,000 بمنزلتين عشريتين على الأكثر.':
  outOfRange.length?`عدد النسب خارج الحدود ${outOfRange.length}. عدّلها أو اضبطها ضمن المجال من ${N(min)}٪ إلى ${N(max)}٪ ثم راجعها قبل الحفظ.`:'';
 return {message,invalid:[...invalid,...outOfRange],canFit:outOfRange.length>0,values:{min,max,supervisor_price_presets:presets,...(warn==null?{}:{customer_rise_warn:warn})}};
}

function example(base,rates){
 if(!(base>0))return 'أدخل سعر إدارة موجباً بمنزلتين عشريتين على الأكثر.';
 const index=Math.min(5,Math.ceil(base/1000)-1);
 return `<div class="sp-outcomes">${plans.map(([plan,label])=>{
  const price=wholeTeamPrice(base,rates[plan][index]);
  return `<div><span>${label}</span>${price==null?`<b>السعر موقوف</b><small>${base>9999999999/(1+rates[plan][index]/100)?'يتجاوز الحد المسموح':'بعد التقريب يقلّ عن سعر الإدارة'}</small>`:`<b>${M(price)}</b><small>الربح ${M(price-base)}</small>`}</div>`;
 }).join('')}</div>`;
}
export function syncSupervisorLimits(form,{fit=false,submit=false}={}){
 const state=readSupervisorLimits(Object.fromEntries(new FormData(form)),fit);
 if(fit)for(const [plan] of plans)state.values.supervisor_price_presets[plan].forEach((value,i)=>{
  if(value!=null)form.elements[key(plan,i)].value=String(value);
 });
 for(const input of form.querySelectorAll('input[name]'))input.setAttribute('aria-invalid',String(state.invalid.includes(input.name)));
 const status=form.querySelector('#sp-status');
 status.textContent=state.message||(fit?'ضُبطت النسب في هذا النموذج. راجعها قبل الحفظ.':'');
 status.classList.toggle('sp-error',!!state.message);
 form.querySelector('[data-sp-fit]').hidden=!state.canFit;
 const base=decimal(form.querySelector('[data-sp-base]').value,9999999999.99);
 const band=base>0?Math.min(5,Math.ceil(base/1000)-1):-1;
 form.querySelectorAll('[data-sp-band]').forEach((tr,i)=>tr.classList.toggle('sp-current',i===band));
 form.querySelector('[data-sp-example]').innerHTML=state.message?'تظهر المعاينة بعد تصحيح النسب.':example(base,state.values.supervisor_price_presets);
 if(submit&&state.invalid.length)form.elements[state.invalid[0]].focus();
 return state.message?null:state.values;
}
