// The three suggestions are company settings, never instructions to update a team.
// A legacy settings record can have only the limits. Use the same defaults as the server.
import {arabicError} from './console-errors.js';
import {working} from './console-feedback.js';
import {escapeHTML as E, number as N, money as M, counted} from './console-model.js';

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
 if(low==null)return `حتى ${M(high)} · تُوقف النسب التي تعطي سعرًا دون سعر الإدارة`;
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
  <p>يلزم إدخال نسبة الربح لكل شريحة من سعر الإدارة. تختار المشرفة اقتراحًا ويمكنها تخصيص النسب قبل التطبيق.</p>
  <div id="sp-status" role="status"></div>
  <button type="button" class="button secondary" data-sp-fit hidden>ضبط النسب المتجاوزة عند أقرب حد</button>
  ${matrix(supervisorPresets(settings),true)}
  <div class="sp-preview"><label class="field"><span>يمكن تجربة سعر إدارة للقطعة (ل.س)</span><input data-sp-base inputmode="decimal" dir="ltr" value="1750"></label>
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
  warn===null?'يلزم إدخال نسبة التنبيه من 0 إلى 100 بمنزلتين عشريتين على الأكثر.':
  invalid.length?'يلزم إدخال نسبة من 0 إلى 1,000 بمنزلتين عشريتين على الأكثر.':
  outOfRange.length?`عدد النسب خارج الحدود ${outOfRange.length}. يلزم تعديلها أو ضبطها ضمن المجال من ${N(min)}% إلى ${N(max)}%، ثم مراجعتها قبل الحفظ.`:'';
 return {message,invalid:[...invalid,...outOfRange],canFit:outOfRange.length>0,values:{min,max,supervisor_price_presets:presets,...(warn==null?{}:{customer_rise_warn:warn})}};
}

function example(base,rates){
 if(!(base>0))return 'يلزم إدخال سعر إدارة موجب بمنزلتين عشريتين على الأكثر.';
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
 status.textContent=state.message||(fit?'ضُبطت النسب في هذا النموذج. يلزم مراجعتها قبل الحفظ.':'');
 status.classList.toggle('sp-error',!!state.message);
 form.querySelector('[data-sp-fit]').hidden=!state.canFit;
 const base=decimal(form.querySelector('[data-sp-base]').value,9999999999.99);
 const band=base>0?Math.min(5,Math.ceil(base/1000)-1):-1;
 form.querySelectorAll('[data-sp-band]').forEach((tr,i)=>tr.classList.toggle('sp-current',i===band));
 form.querySelector('[data-sp-example]').innerHTML=state.message?'تظهر المعاينة بعد تصحيح النسب.':example(base,state.values.supervisor_price_presets);
 if(submit&&state.invalid.length)form.elements[state.invalid[0]].focus();
 return state.message?null:state.values;
}

// Progressive cap for a single unit. Integer cents × basis points, truncate once like Postgres.
export function marketerCeiling(price,rate,rule){
 if(price==null||rate==null||![price,rate].every(n=>Number.isFinite(+n)&&+n>=0))return null;
 const cents=BigInt(Math.round(Number(price)*100));
 const fixed=cents*BigInt(Math.round(Number(rate)*100));
 if(!rule?.enabled)return Number(fixed/10000n)/100;
 let prev=0n,sum=0n;
 for(const band of rule.bands){
  const end=band.until==null?cents:BigInt(Math.round(Number(band.until)*100));
  const stop=end<cents?end:cents;
  sum+=(stop-prev)*BigInt(Math.round(Number(band.rate)*100));
  if(stop===cents)return Number((sum<fixed?sum:fixed)/10000n)/100;
  prev=stop;
 }
 return null;
}
export function tierNumber(raw){
 const s=String(raw).trim().replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace('٫','.');
 return /^\d{1,10}(?:\.\d{1,2})?$/.test(s)?Number(s):NaN;
}
export function tierProblem(bands){
 if(!Array.isArray(bands)||!bands.length||bands.length>12)return ['mode','يلزم الاختيار من شريحة واحدة إلى 12 شريحة.'];
 let prev=0;
 for(const [i,b] of bands.entries()){
  if(i<bands.length-1){
   if(!(b.until>prev&&b.until<=9999999999.99))return ['end'+i,'يجب أن تتجاوز نهاية الشريحة '+N(i+1)+' الحد السابق. يلزم إدخال قيمة بمنزلتين عشريتين كحد أقصى.'];
   prev=b.until;
  }else if(b.until!==null)return ['end'+i,'آخر شريحة مفتوحة.'];
  if(!(b.rate>=0&&b.rate<=1000&&Number.isFinite(b.rate)))return ['pct'+i,'يلزم إدخال نسبة الشريحة '+N(i+1)+' بين 0 و1000 بمنزلتين عشريتين كحد أقصى.'];
 }
 return null;
}
const tierField=(key,label,value,lock=false)=>`<label class="field rank-field"><span>${E(label)}</span><input name="${key}" dir="ltr" type="text" inputmode="decimal" maxlength="13" autocomplete="off" aria-describedby="tier-error" value="${E(value)}" ${lock?'readonly':''}></label>`;
function tierRows(bands,write){
 return bands.map((b,i)=>`<div class="rank-fields">
  ${i+1===bands.length?'<div class="field"><span>الشريحة الأخيرة</span><strong>كل ما تبقّى من السعر</strong></div>':tierField('end'+i,'نهاية الشريحة '+N(i+1)+' بالليرة',b.until,!write)}
  ${tierField('pct'+i,'نسبة الشريحة '+N(i+1)+' %',b.rate,!write)}
 </div>`).join('');
}
export function tiersSheet(cfg,write,products=[]){
 const selected=new Set(cfg.product_ids);
 const choices=products.map(p=>`<label class="tier-choice"><input type="checkbox" name="sku" value="${E(p.id)}" ${selected.has(p.id)?'checked':''} ${write?'':'disabled'}><span>${E(p.name)}<small>${E(p.category||'')} · ${M(p.price)}</small></span></label>`).join('');
 return `<header class="sheet-head"><div><span class="eyebrow">المنتجات والأصناف</span><h2 id="sheet-title">سقف ربح المسوّقة</h2><p>سعر الفريق بعد إضافة المشرفة، بالليرة السورية الجديدة للقطعة.</p></div><button type="button" class="button secondary" data-action="close">إغلاق</button></header>
 <form id="tiers-form" class="rankings-form" novalidate aria-busy="false"><div class="sheet-body">
 <fieldset class="rank-group"><legend>قاعدة التسعير</legend>
 <label class="field"><span>طريقة الحساب</span><select name="mode" ${write?'':'disabled'}><option value="fixed" ${!cfg.enabled?'selected':''}>النسبة المحددة لكل منتج</option><option value="tiers" ${cfg.enabled?'selected':''}>شرائح تراكمية</option></select></label>
 <p class="rank-group-note">تطبّق كل نسبة على الجزء الواقع ضمن شريحتها فقط. يبقى سقف المنتج حدًّا أعلى حتى لو أعطت الشرائح مبلغًا أكبر.</p>
 <div data-tier-rows>${tierRows(cfg.bands,write)}</div>
 ${write?'<div class="rank-fields"><button class="button secondary" type="button" data-tier-add>إضافة شريحة</button><button type="button" class="button secondary" data-tier-remove>إزالة آخر حدّ</button></div>':''}
 </fieldset>
 <fieldset class="rank-group"><legend>المنتجات المشمولة</legend>
 <p class="rank-group-note">تسري الشرائح عند تفعيلها على المنتجات المحددة فقط. تبقى بقية المنتجات وأي منتج جديد على النسبة الخاصة به.</p>
 <label class="field"><span>البحث بالاسم أو التصنيف</span><input type="search" name="searchTest" autocomplete="off"></label>
 <div data-tier-count aria-live="polite"></div>
 <div class="tier-choices">${choices}</div>
 </fieldset>
 <fieldset class="rank-group popular"><legend>معاينة لمنتج مشمول</legend>
 <div class="rank-fields">${tierField('priceTest','سعر الفريق',900)}${tierField('capTest','سقف المنتج %',50)}</div>
 <output class="rank-preview" aria-live="polite"></output>
 <small>قيم التجربة لا تُحفظ. يسري التعديل على التسعير القادم، ولا يغيّر أسعار الطلبات السابقة. تحتفظ العودة إلى النسبة الثابتة بالشرائح لوقت لاحق.</small>
 </fieldset>
 <p id="tier-error" class="field-error" role="alert" tabindex="-1"></p>
 </div><footer class="sheet-footer"><button type="button" class="button secondary" data-action="close">رجوع</button>${write?'<button type="submit" class="button primary">حفظ القاعدة</button>':'<span>للاطلاع فقط</span>'}</footer></form>`;
}
export function bindTiers(form,cfg,write,onChange,save){
 const $=s=>form.querySelector(s),field=n=>form.elements.namedItem(n),v=n=>tierNumber(field(n).value);
 const rows=$('[data-tier-rows]'),error=$('#tier-error'),output=$('output');
 const choices=[...form.querySelectorAll('.tier-choice')];
 const selected=()=>choices.map(node=>node.querySelector('input')).filter(x=>x.checked).map(x=>x.value);
 function scope(){
  const q=field('searchTest').value.trim().toLowerCase();
  let visible=0;
  for(const node of choices){node.hidden=!node.textContent.toLowerCase().includes(q);if(!node.hidden)visible++;}
  $('[data-tier-count]').textContent='المحدد '+N(selected().length)+' من '+N(choices.length)+' · نتائج البحث '+N(visible);
 }
 scope();
 const read=()=>Array.from(rows.children,(_,i)=>({until:i===rows.childElementCount-1?null:v('end'+i),rate:v('pct'+i)}));
 function message(issue,focus){
  for(const node of form.querySelectorAll('[aria-invalid]'))node.removeAttribute('aria-invalid');
  error.textContent=issue?.[1]||'';
  if(issue){const input=field(issue[0]);input?.setAttribute('aria-invalid','true');if(focus)(input||error).focus();}
 }
 function preview(){
  const bands=read(),price=v('priceTest'),rate=v('capTest'),enabled=field('mode').value==='tiers';
  const issue=tierProblem(bands)||(!(price>0&&price<=9999999999.99)?['priceTest','يلزم إدخال سعر فريق موجب.']:!(rate>=0&&rate<=1000)?['capTest','يلزم مراجعة سقف المنتج.']:null);
  message(issue,false);
  if(write){$('[data-tier-add]').disabled=bands.length>=12;$('[data-tier-remove]').disabled=bands.length<=1;}
  if(issue){output.textContent='يلزم مراجعة القيم لعرض المعاينة.';return;}
  const limit=marketerCeiling(price,rate,{enabled,bands}),was=marketerCeiling(price,rate,cfg);
  output.innerHTML=`<b>إضافة حتى ${M(limit)} · سعر الزبون حتى ${M(price+limit)}</b><small>بالإعداد المحفوظ ${M(was)} كحدّ أقصى للإضافة. ${enabled?'الشرائح مفعّلة في المعاينة.':'تُطبّق نسبة المنتج فقط.'}</small>`;
 }
 form.oninput=e=>{if(['sku','searchTest'].includes(e.target.name))scope();if(write&&!e.target.name.endsWith('Test'))onChange();preview();};
 field('mode').onchange=()=>{if(write)onChange();preview();};
 if(write){
  function resize(add){
   const bands=read(),last=bands.length-1;
   if(add){
    const issue=tierProblem(bands);if(issue){message(issue,true);return;}
    if(last>=11)return;
    const prev=bands[last-1]?.until||0;
    bands[last].until=Math.min(9999999999.99,prev+500);
    bands.push({until:null,rate:bands[last].rate});
   }else{
    if(!last)return;
    bands.pop();bands.at(-1).until=null;
   }
   rows.innerHTML=tierRows(bands,true);onChange();preview();field(add?'end'+last:'pct'+(last-1)).focus();
  }
  $('[data-tier-add]').onclick=()=>resize(true);$('[data-tier-remove]').onclick=()=>resize(false);
 }
 form.onsubmit=async e=>{
  e.preventDefault();e.stopPropagation();
  if(!write||form.getAttribute('aria-busy')==='true')return;
  const bands=read(),issue=tierProblem(bands);message(issue,true);if(issue)return;
  const product_ids=selected(),enabled=field('mode').value==='tiers';
  if(enabled&&!product_ids.length){message(['searchTest','يلزم اختيار منتج واحد على الأقل لتفعيل الشرائح.'],true);return;}
  const submit=$('[type=submit]');form.setAttribute('aria-busy','true');submit.disabled=true;submit.textContent='جارٍ الحفظ…';$('.sheet-body').inert=true;
  try{await save({enabled,revision:cfg.revision,bands,product_ids});}
  catch(e){if(form.isConnected)message(['',arabicError(e,'تعذّر الحفظ، بقيت تعديلاتك هنا.')],true);}
  finally{form.setAttribute('aria-busy','false');submit.disabled=false;submit.textContent='حفظ القاعدة';$('.sheet-body').inert=false;if(error.textContent)error.focus();}
 };
 preview();
}

// Customer-price advice is separate from the cumulative ceiling on this page.
export function guidanceProblem(bands){
 let previous=0;
 for(const [i,[end,soft,hard]] of bands.entries()){
  if(i<bands.length-1&&(!(end>previous)||end>9999999999.99))return ['until'+i,'يلزم ترتيب حدود سعر القطعة تصاعديًا.'];
  if(!(soft>=0&&soft<1000))return ['soft'+i,'يلزم إدخال نسبة التنبيه بين صفر وأقل من 1000.'];
  if(!(hard>soft&&hard<=1000))return ['hard'+i,'يجب أن تتجاوز نسبة التحذير نسبة التنبيه ولا تزيد على 1000%.'];
  previous=end;
 }
 return null;
}
export function guidanceSheet(rule,write){
 const input=(name,label,value)=>`<label class="field"><span>${E(label)}</span><input dir="ltr" inputmode="decimal" autocomplete="off" name="${name}" value="${E(value)}" maxlength="13" aria-describedby="guidance-error"></label>`;
 const bands=rule.bands.map(([end,soft,hard],i)=>`<div class="rank-fields">
  ${end===null?'<strong>فوق الحد السابق</strong>':input('until'+i,'حتى (ل.س) · '+N(i+1),end)}
  ${input('soft'+i,'تنبيه % · '+N(i+1),soft)}${input('hard'+i,'تحذير % · '+N(i+1),hard)}</div>`).join('');
 return `<header class="sheet-head"><div><span class="eyebrow">المنتجات والأصناف</span><h2 id="sheet-title">تنبيهات تسعير الزبائن</h2>
 <p>للمسوّقة ولبيع المشرفة الشخصي. النسبة من سعر القطعة قبل ربح البائعة.</p></div><button type="button" class="button secondary" data-action="close">إغلاق</button></header>
 <form id="guidance-form" class="rankings-form" novalidate><div class="sheet-body">
 <fieldset class="rank-group" ${write?'':'disabled'}><legend>متى يظهر التنبيه؟</legend>
 <label class="tier-choice"><input type="checkbox" name="enabled" ${rule.enabled?'checked':''}>تفعيل التنبيهات الفردية والجماعية</label>
 <p class="rank-group-note">تُطبّق شريحة واحدة حسب سعر القطعة. عند تجاوز التنبيه يظهر اقتراح. عند تجاوز التحذير تُطلب مراجعة السعر، ويمكن الاحتفاظ به ضمن السقف.</p>
 ${bands}</fieldset>
 <fieldset class="rank-group popular"><legend>التجربة قبل الحفظ</legend><div class="rank-fields">${input('baseTest','سعر القطعة',6000)}${input('rateTest','إضافة %',30)}</div>
 <output class="rank-preview" aria-live="polite"></output><small>مثال للتنبيه قبل احتساب أي سقف أو استثناء.</small></fieldset>
 <fieldset class="rank-group"><legend>استثناءات التنبيه وفتح الربح</legend>
 <p>إيقاف التنبيه لا يغيّر السقف. فتح الربح يلغي تطبيق النسبة الثابتة والشرائح لهذا المنتج فقط. يلزم إلغاء تحديده للعودة إلى السقف السابق.</p>
 <label class="field"><span>نوع التعديل</span><select name="scope"><option value="skip">إيقاف التنبيه لمنتجات</option><option value="categories">إيقاف التنبيه لتصنيفات</option><option value="open">فتح الربح لمنتجات دون سقف نسبي</option></select></label>
 <label class="field"><span>البحث بالاسم أو الرمز</span><input name="searchTest" type="search"></label>
 <label class="tier-choice"><input type="checkbox" name="chosen">عرض المحدّد فقط</label>
 <p data-tally aria-live="polite"></p><div class="tier-choices" data-choices></div>
 <div class="rank-fields"><button type="button" class="button secondary" data-prev>السابق</button><button type="button" class="button secondary" data-next>التالي</button></div>
 <p data-summary></p><label data-confirm hidden><input type="checkbox" name="confirmOpen">أؤكّد فتح الربح للمنتجات المضافة دون سقف نسبي، بما يشمل 200% وأكثر.</label>
 </fieldset><p id="guidance-error" role="alert" tabindex="-1" class="field-error"></p></div>
 <footer class="sheet-footer"><button type="button" class="button secondary" data-action="close">رجوع</button>
 ${write?'<button type="submit" class="button primary">حفظ إعدادات التسعير</button>':'للاطلاع فقط'}</footer></form>`;
}
export function bindGuidance(form,rule,write,products,categories,changed,save){
 const $=s=>form.querySelector(s),field=name=>form.elements.namedItem(name),num=name=>tierNumber(field(name).value);
 const chosen=Object.fromEntries(['skip','open','categories'].map(k=>[k,new Set(rule[k])]));
 const initial=new Set(rule.open),error=$('#guidance-error'),size=24;
 const read=()=>rule.bands.map((b,i)=>[b[0]===null?null:num('until'+i),num('soft'+i),num('hard'+i)]);
 let page=0,busy=false;
 const scope=()=>field('scope').value;
 function tally(){
  $('[data-summary]').textContent=`الربح مفتوح لـ ${N(chosen.open.size)} · مستثنى من التنبيه ${counted(chosen.skip.size, 'منتج')} و${counted(chosen.categories.size, 'تصنيف')}`;
  $('[data-confirm]').hidden=![...chosen.open].some(id=>!initial.has(id));
 }
 function render(){
  const key=scope(),set=chosen[key],q=field('searchTest').value.trim().toLowerCase();
  const rows=(key==='categories'?categories:products).filter(p=>(!field('chosen').checked||set.has(p.id))&&[p.name,p.category,p.barcode,p.id].join(' ').toLowerCase().includes(q));
  page=Math.min(page,Math.max(0,Math.ceil(rows.length/size)-1));
  $('[data-tally]').textContent=`النتائج ${N(rows.length)} · المحدّد ${N(set.size)} · صفحة ${N(page+1)}`;
  $('[data-choices]').innerHTML=rows.slice(page*size,(page+1)*size).map(p=>`<label class="tier-choice"><input type="checkbox" data-sku="${E(p.id)}" ${set.has(p.id)?'checked':''} ${write?'':'disabled'}><span>${E(p.name)}<small>${E(p.barcode||p.category||'')}</small></span></label>`).join('')||'لا توجد نتائج';
  $('[data-prev]').disabled=!page;$('[data-next]').disabled=(page+1)*size>=rows.length;tally();
 }
 function preview(){
  const bands=read(),price=num('baseTest'),pct=num('rateTest'),out=$('output');
  if(guidanceProblem(bands)||!(price>0&&pct>=0)){out.textContent='يلزم مراجعة القيم أولًا.';return;}
  const [,lo,hi]=bands.find(([end])=>end===null||price<=end);
  const note=!field('enabled').checked?'التنبيهات متوقفة':pct>hi?'تحذير ومراجعة':pct>lo?'تنبيه لطيف':'ضمن النطاق';
  out.textContent=`${note} · ربح القطعة ${M(price*pct/100)} · سعر الزبون ${M(price*(1+pct/100))}`;
 }
 $('[data-prev]').onclick=()=>{page--;render();};$('[data-next]').onclick=()=>{page++;render();};
 form.oninput=({target:x})=>{
  if(['scope','searchTest','chosen'].includes(x.name)){page=0;render();return;}
  if(x.dataset.sku){
   const set=chosen[scope()];if(x.checked)set.add(x.dataset.sku);else set.delete(x.dataset.sku);
   if(scope()==='open')field('confirmOpen').checked=false;
   if(field('chosen').checked)render();else {tally();$('[data-tally]').textContent='المحدّد '+N(set.size)+' · صفحة '+N(page+1);}
  }
  if(write&&!x.name.endsWith('Test'))changed();
  error.textContent='';preview();
 };
 form.onsubmit=async e=>{
  e.preventDefault();if(!write||busy)return;
  const bands=read(),issue=guidanceProblem(bands);
  if(issue){error.textContent=issue[1];field(issue[0]).focus();return;}
  if(!$('[data-confirm]').hidden&&!field('confirmOpen').checked){error.textContent='يلزم تأكيد فتح الربح أو إلغاء اختيار المنتجات المضافة.';field('confirmOpen').focus();return;}
  busy=true;const free=working($('[type="submit"]'));
  const payload={revision:rule.revision,bands,enabled:field('enabled').checked,confirm_open:field('confirmOpen').checked,
   open:[...chosen.open],skip:[...chosen.skip],categories:[...chosen.categories]};
  $('.sheet-body').inert=true;
  try{await save(payload);}catch(e){error.textContent=arabicError(e,'تعذّر الحفظ');}
  finally{busy=false;free();$('.sheet-body').inert=false;if(error.textContent)error.focus();}
 };
 render();preview();
}
