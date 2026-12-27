// «إعدادات حوافز التوصيل» (owner, 13 December 2026): everything that sets up delivery incentives, apart from following
// them. One shared plan of four tiers (the delivered ratio each needs, what it pays per delivered order and the one-time
// bonus for reaching it; below the first tier the captain is «غير مصنف»), the delivery time, a captain's own plan when
// he needs one, and switching incentives on for one or many captains. Switching on starts a cycle of one month from
// that moment with the plan of that moment; when it ends it waits for review and payout in «حوافز التوصيل», and the
// captain is switched on again from here. The server owns every rule
// (supabase/migrations/20261213150000_incentive_cycles.sql); this page reads it and records decisions.
// Phones: the plan as a ladder of cards, captains as cards with a selection bar under the thumb, a captain's plan full
// screen. Desktop: the plan as a table, captains as a table, and the same selection bar.
import {escapeHTML as E,number as N,money as M,date,percent,longDate,counted,span} from './console-model.js';
import {icon,button,badge,panelHead,noRows,clearButton} from './console-views.js';
import {phoneTools,phoneSearch,phoneCard,phoneCards} from './console-phone-lists.js';
import {arabicError,missingFunction} from './console-errors.js';
import {working} from './console-feedback.js';

export const INCENTIVE_SETTINGS_ROUTE='incentive-settings';
export const blankIncentiveSettings=()=>({plan:null,loading:false,error:'',editing:false,draft:null,filter:'',q:'',selected:[],step:null,result:null,notice:''});

export const TIER_KEYS=[['bronze','البرونزية'],['silver','الفضية'],['gold','الذهبية'],['platinum','البلاتينية']];
const UNCLASSIFIED='غير مصنف';
const SAMPLE=100;
export const dayText=longDate;
const pct=v=>v==null||!Number.isFinite(Number(v))?'—':percent(v);
const compact=()=>typeof matchMedia==='function'&&matchMedia('(max-width:760px)').matches;
const parse=v=>{const s=String(v??'').replace(/[,\s]/g,'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));return s===''?NaN:Number(s);};
const CYCLE_STATES={open:['دورة جارية','blue'],ready:['انتهت · بانتظار الكشف','amber'],review:['انتهت · قيد المراجعة','amber'],approved:['انتهت · معتمدة','green'],paid:['انتهت · مدفوعة','green']};
const FILTERS=[['','الكل'],['ready','جاهزون للتفعيل'],['running','دورة جارية'],['custom','بخطة خاصة']];
const SKIP={running:'دورته الحالية لم تنتهِ بعد',inactive:'حساب الكابتن موقوف',no_amounts:'جدول الباقات بلا مبالغ',missing:'الكابتن غير موجود'};

/** The tiers as the form holds them: [{key,name,min (percent),per_order,bonus}], numbers from the server or the text of a
 * draft being typed. */
const formTiers=tiers=>TIER_KEYS.map(([key,name],i)=>{const t=(tiers||[]).find(x=>x.key===key)||{};
 return {key,name,min:t.min_percent??t.min??[80,85,90,95][i],per_order:t.per_order??0,bonus:t.bonus??0};});
const num=v=>{const n=parse(v);return Number.isFinite(n)?n:0;};

/** The same checks as the server (incentive_plan_check), so a mistake is explained before saving. */
export function checkTiers(tiers){
 let prev={min:0,per_order:0,bonus:0};
 for(const t of tiers){
  if(!Number.isFinite(t.min)||t.min<1||t.min>100||Math.round(t.min*10)!==t.min*10)return {key:t.key,field:'min',message:'نسبة الباقة تكون بين 1% و100%، بمنزلة عشرية واحدة على الأكثر'};
  if(t.min<=prev.min)return {key:t.key,field:'min',message:'نسبة كل باقة أعلى من التي قبلها'};
  for(const f of ['per_order','bonus'])if(!Number.isFinite(t[f])||t[f]<0||Math.round(t[f]*100)!==Math.round(t[f]*100*1e6)/1e6)return {key:t.key,field:f,message:'المبالغ أرقام موجبة بمنزلتين عشريتين على الأكثر'};
  if(t.per_order<prev.per_order)return {key:t.key,field:'per_order',message:'الباقة الأعلى لا تدفع أقل من التي قبلها'};
  if(t.bonus<prev.bonus)return {key:t.key,field:'bonus',message:'الباقة الأعلى لا تدفع أقل من التي قبلها'};
  prev=t;
 }
 if(!tiers.some(t=>t.per_order>0||t.bonus>0))return {key:tiers[0].key,field:'per_order',message:'يلزم كتابة مبلغ لباقة واحدة على الأقل؛ جدول بلا مبالغ لا يُفعَّل'};
 return null;
}
/** What a captain who delivered SAMPLE orders inside a tier receives: the amount per order for each of them, then the bonus once. */
export const sampleAmount=t=>Math.round((num(t.per_order)*SAMPLE+num(t.bonus))*100)/100;

// ---- The plan, read only ----
function ladder(tiers,cur){
 const t=formTiers(tiers);
 return `<ol class="incs-ladder" aria-label="الباقات من الأدنى إلى الأعلى">
  <li class="incs-step none"><span class="inc-medal none" aria-hidden="true">—</span><div><b>${UNCLASSIFIED}</b><small>أقل من ${E(pct(t[0].min))}</small></div><span class="incs-pay"><b>بلا حافز</b></span></li>
  ${t.map(x=>`<li class="incs-step ${x.key}"><span class="inc-medal ${x.key}" aria-hidden="true">${E(x.name.slice(2,3))}</span><div><b>الباقة ${E(x.name)}</b><small>من ${E(pct(x.min))} تسليم</small></div>
   <span class="incs-pay"><b class="amount">${E(M(x.per_order,cur))}</b><small>لكل طلب مسلَّم</small>${num(x.bonus)>0?`<span class="incs-bonus">${icon('star-four')}+ ${E(M(x.bonus,cur))} مرة واحدة</span>`:''}</span></li>`).join('')}</ol>`;
}
// The ratio bar starts at 50% (lower when the first tier asks for less), so the tiers, which sit close together near the
// top, keep a readable width.
function scale(tiers){
 const t=formTiers(tiers).map(x=>({...x,min:Math.max(0,Math.min(100,num(x.min)))}));
 const lo=Math.max(0,Math.min(50,Math.floor((t[0].min-10)/10)*10)),at=v=>Math.max(0,Math.min(100,(v-lo)/(100-lo)*100));
 return `<div class="incs-scale" data-incs-scale aria-hidden="true"><span class="incs-scale-none" style="inline-size:${at(t[0].min)}%"></span>${t.map((x,i)=>`<span class="incs-scale-band ${x.key}" style="inline-size:${Math.max(0,at(i<3?t[i+1].min:100)-at(x.min))}%"></span>`).join('')}</div>
  <div class="incs-scale-marks" aria-hidden="true"><span>${E(pct(lo))}</span>${t.map(x=>`<span style="inset-inline-start:${at(x.min)}%">${E(pct(x.min))}</span>`).join('')}<span>100%</span></div>`;
}

// ---- The tier editor (shared by the plan and a captain's own plan) ----
function tierRow(t,cur){
 const input=(field,label,value,hint,extra='')=>`<label class="field incs-cell"><span>${E(label)}</span><input name="${t.key}-${field}" data-incs-tier="${t.key}" data-incs-field="${field}" inputmode="decimal" value="${E(value)}" aria-describedby="incs-error"${extra}>${hint?`<small>${E(hint)}</small>`:''}</label>`;
 return `<fieldset class="incs-tier-edit ${t.key}" data-incs-row="${t.key}"><legend><span class="inc-medal ${t.key}" aria-hidden="true">${E(t.name.slice(2,3))}</span>الباقة ${E(t.name)}</legend>
  <div class="incs-cells">${input('min','نسبة التسليم المطلوبة %',t.min,'')}${input('per_order','حافز كل طلب مسلَّم',t.per_order||'','')}${input('bonus','حافز إضافي عند بلوغها',t.bonus||'','يُدفع مرة واحدة في الدورة')}</div>
  <p class="incs-sample" data-incs-sample="${t.key}">${sampleText(t,cur)}</p></fieldset>`;
}
const sampleText=(t,cur)=>`مثال: ${counted(SAMPLE,'طلب','مسلَّم')} في هذه الباقة = <b class="amount">${E(M(sampleAmount(t),cur))}</b>`;
function editor(id,tiers,sla,note,cur,extra=''){
 const t=formTiers(tiers);
 return `<form id="${id}" class="inc-form incs-editor" novalidate>${extra}
  <div class="incs-unclassified"><span class="inc-medal none" aria-hidden="true">—</span><div><b>${UNCLASSIFIED}</b><small data-incs-below>كل نسبة أقل من ${E(pct(t[0].min))}: لا حافز في الدورة.</small></div></div>
  ${t.map(x=>tierRow(x,cur)).join('')}
  <div class="incs-preview" aria-live="polite">${scale(t)}</div>
  <div class="form-grid"><label class="field"><span>مهلة التوصيل (ساعات)</span><input name="sla" type="number" inputmode="numeric" min="1" max="720" step="1" value="${E(sla??'')}" placeholder="${id==='incs-captain-form'?'كالخطة العامة':''}" aria-describedby="incs-sla-hint"><small id="incs-sla-hint" class="muted">الطلب الذي يتجاوزها دون تسليم يُحسب متأخرًا ويخفض النسبة.</small></label>
  <label class="field wide"><span>ملاحظة (اختيارية)</span><input name="note" maxlength="300" value="${E(note||'')}"></label></div>
  <p class="muted inc-hint">${icon('info')} التعديل يسري على الدورات التي تبدأ بعده؛ الدورة الجارية تبقى على خطتها حتى نهايتها.</p>
  <div id="incs-error" class="form-error" role="alert" tabindex="-1"></div></form>`;
}
/** Reads an editor's four tiers; numbers typed with Arabic digits or thousands separators are accepted. */
export function readTiers(form){
 return TIER_KEYS.map(([key,name])=>({key,name,min:parse(form.elements[key+'-min']?.value),per_order:parse(form.elements[key+'-per_order']?.value||0),bonus:parse(form.elements[key+'-bonus']?.value||0)}));
}

// ---- The page ----
const planLine=plan=>{const t=formTiers(plan.tiers);return `من ${pct(t[0].min)} تسليم · ${N(num(t[0].per_order))} إلى ${M(t[3].per_order,plan.currency)} للطلب`;};
function planPanel(st,plan){
 const cur=plan.currency,can=!!plan.can_edit;
 if(st.editing)return `<section class="panel incs-plan editing" aria-labelledby="incs-plan-title"><div class="panel-head"><div><h2 id="incs-plan-title">تعديل الخطة العامة</h2><p>لكل باقة: النسبة التي تبدأ عندها، وحافز كل طلب مسلَّم، وحافز إضافي يُدفع مرة واحدة عند بلوغها.</p></div></div>
  <div class="padded">${st.draft?editor('incs-plan-form',st.draft.tiers,st.draft.sla,st.draft.note,cur):editor('incs-plan-form',plan.tiers,plan.sla_hours,plan.note,cur)}</div>
  <div class="incs-actions">${button('رجوع','incs-edit-cancel','','secondary')}<button type="submit" form="incs-plan-form" class="button primary">${icon('check')}<span>حفظ الخطة العامة</span></button></div></section>`;
 const inside=`<div class="padded">${!plan.pays?`<p class="incs-warn" role="status">${icon('warning-circle')}<span>الجدول بلا مبالغ بعد. يلزم ضبط الخطة قبل تفعيل الحوافز لأي كابتن.</span></p>`:''}
  ${scale(plan.tiers)}${ladder(plan.tiers,cur)}
  <dl class="transfer-facts incs-facts"><div><dt>مهلة التوصيل</dt><dd>${counted(plan.sla_hours,'ساعة')}</dd></div><div><dt>مدة الدورة</dt><dd>شهر من لحظة التفعيل</dd></div>${plan.updated_at?`<div><dt>آخر تعديل</dt><dd>${E((plan.updated_by||'')+' · '+date(plan.updated_at))}</dd></div>`:''}</dl></div>`;
 // A phone keeps the plan to one line above the captains; it unfolds with its tiers, and stays so while the list under it
 // is drawn again: the page on screen says so.
 const opened=globalThis.document?.querySelector('.incs-plan-fold[open]')?' open':'';
 if(compact())return `<section class="panel incs-plan" aria-labelledby="incs-plan-title"><details class="incs-plan-fold"${opened}><summary><span><b id="incs-plan-title">الخطة العامة</b><small>${plan.pays?E(planLine(plan)):'بلا مبالغ بعد. يلزم ضبطها قبل التفعيل.'}</small></span>${icon('caret-down')}</summary>${inside}</details>${can?button('تعديل الخطة','incs-edit','','secondary icon-button','pencil-simple'):''}</section>`;
 return `<section class="panel incs-plan" aria-labelledby="incs-plan-title">${panelHead('الخطة العامة','تسري على كل كابتن ليست له خطة خاصة. الحافز = حافز الباقة النهائية × الطلبات المسلَّمة في الدورة + حافزها الإضافي مرة واحدة.',can?button('تعديل الخطة','incs-edit','','primary','pencil-simple'):'')}
  ${inside}</section>`;
}
const cycleLine=c=>{
 if(!c.cycle)return `<span class="incs-cycle none">${icon('pause-circle')}<span>لم تُفعَّل بعد</span></span>`;
 const [label,tone]=CYCLE_STATES[c.cycle.state]||['—','gray'];
 return `<span class="incs-cycle ${E(c.cycle.state)}">${badge(label,tone)}<small>${c.cycle.state==='open'?'حتى '+E(dayText(c.cycle.ends_at)):'انتهت '+E(dayText(c.cycle.ends_at))}</small></span>`;
};
const planBadge=c=>c.tiers?badge('خطة خاصة','blue'):c.sla_hours?badge('مهلة خاصة','blue'):badge('الخطة العامة','gray');
function visible(st,plan){
 const q=st.q.trim();
 return plan.captains.filter(c=>(!q||String(c.name||'').includes(q)||String(c.phone||'').includes(q))
  &&(st.filter===''||(st.filter==='ready'&&c.can_activate)||(st.filter==='running'&&c.cycle?.state==='open')||(st.filter==='custom'&&c.custom)));
}
function captainList(st,plan){
 const rows=visible(st,plan),picked=new Set(st.selected),can=!!plan.can_edit;
 const pick=c=>can&&c.can_activate?`<input type="checkbox" class="incs-pick" data-incs-pick="${E(c.captain_id)}"${picked.has(c.captain_id)?' checked':''} aria-label="اختيار ${E(c.name)} للتفعيل">`:`<span class="incs-pick-off" aria-hidden="true"></span>`;
 if(!rows.length)return noRows({filtered:!!(st.q||st.filter),clear:clearButton('incs-reset'),title:'لا كباتن بعد',text:'يظهر هنا كل كابتن فعّال، لتخصيص خطته وتفعيل حوافزه.',icon:'users-three'});
 if(compact())return phoneCards(rows.map(c=>phoneCard({cls:'incs-card'+(picked.has(c.captain_id)?' picked':''),action:'incs-open',value:c.captain_id,attrs:`data-incs-captain="${E(c.captain_id)}"`,label:(can?'الخطة والتفعيل':'التفاصيل')+' · '+(c.name||''),
   title:c.name,tag:can&&c.can_activate?`<label class="incs-card-pick">${pick(c)}</label>`:'',lines:[{html:cycleLine(c)}],side:E([c.province,c.active?'':'موقوف'].filter(Boolean).join(' · ')),flags:planBadge(c),foot:true})),'الكباتن والتفعيل');
 const readyRows=rows.filter(c=>c.can_activate),all=can&&readyRows.length&&readyRows.every(c=>picked.has(c.captain_id));
 return `<div class="table-scroll"><table class="ops-table incs-table"><thead><tr><th class="select-cell">${can&&readyRows.length?`<input type="checkbox" data-incs-all${all?' checked':''} aria-label="اختيار كل الجاهزين للتفعيل">`:''}</th><th>الكابتن</th><th>الخطة</th><th>مهلة التوصيل</th><th>الدورة</th><th></th></tr></thead>
  <tbody>${rows.map(c=>`<tr data-incs-captain="${E(c.captain_id)}"${picked.has(c.captain_id)?' class="picked"':''}><td class="select-cell">${pick(c)}</td>
   <td><b>${E(c.name||'—')}</b><small class="creq-kind-line">${E(c.province||'')}${c.active?'':' · موقوف'}</small></td><td>${planBadge(c)}</td>
   <td>${c.sla_hours?counted(c.sla_hours,'ساعة'):`<small class="muted">${counted(plan.sla_hours,'ساعة')} (عامة)</small>`}</td><td>${cycleLine(c)}</td>
   <td>${button(can?'الخطة والتفعيل':'التفاصيل','incs-open',c.captain_id,'text','caret-left')}</td></tr>`).join('')}</tbody></table></div>`;
}
function selectionBar(st,plan){
 if(!plan.can_edit)return '';
 const n=st.selected.length,ready=plan.captains.filter(c=>c.can_activate).length;
 return `<div class="incs-dock${n?' on':''}" role="region" aria-label="تفعيل الحوافز">${n?`<b>${counted(n,'كابتن','محدد')}</b>${button('إلغاء التحديد','incs-clear','','text','x')}<button type="button" class="button primary" data-action="incs-activate-step">${icon('play')}<span>تفعيل الحوافز (${N(n)})</span></button>`
  :ready?`<span class="muted">يلزم اختيار الكباتن لتفعيل حوافزهم.</span>${button('تحديد كل الجاهزين ('+N(ready)+')','incs-pick-ready','','secondary','check-square')}`
  :'<span class="muted">لا كابتن جاهز للتفعيل الآن: كل كابتن فعّال دورته جارية.</span>'}</div>`;
}
function history(plan){
 const h=plan.history||[];if(!h.length)return '';
 const text=x=>!x?'الخطة العامة':formTiers(x.tiers).map(t=>`${t.name.replace(/^ال/,'')} ${pct(t.min)}: ${M(t.per_order,plan.currency)}${t.bonus?' + '+M(t.bonus,plan.currency):''}`).join(' · ')+(x.sla_hours?' · مهلة '+span(x.sla_hours,'ساعة'):'');
 return `<section class="panel"><details class="inc-history incs-history"><summary>${icon('clock-counter-clockwise')}سجل التعديلات (${N(h.length)})</summary><ol>${h.map(x=>`<li><b>${x.captain_id?E(x.captain||'كابتن'):'الخطة العامة'}</b>: ${E(text(x.after))}${x.note?` <q>${E(x.note)}</q>`:''}<small>${E(x.actor||'')} · ${E(date(x.at))}</small></li>`).join('')}</ol></details></section>`;
}
export function incentiveSettingsPage(s){
 const st=s.incentiveSettings||blankIncentiveSettings(),plan=st.plan;
 if(st.error&&!plan)return `<div class="inventory-status" role="alert"><p>${E(st.error)}</p>${button('إعادة المحاولة','incs-refresh')}</div>`;
 if(!plan)return `<div class="creq-wait" role="status" aria-live="polite"><span class="creq-wait-mark">${icon('leaf')}</span><span>جارٍ قراءة خطة الحوافز…</span></div>`;
 const counts={ready:plan.captains.filter(c=>c.can_activate).length,running:plan.captains.filter(c=>c.cycle?.state==='open').length,custom:plan.captains.filter(c=>c.custom).length};
 const notice=st.notice?`<div class="creq-done approved incs-notice" role="status"><span class="creq-done-mark">${icon('check-circle')}</span><div><b>${E(st.notice)}</b></div></div>`:'';
 const tabs=`<div class="segmented ops-tabs incs-filters" role="tablist" aria-label="فلاتر الكباتن">${FILTERS.map(([k,l])=>`<button type="button" role="tab" aria-selected="${k===st.filter}" class="button secondary ${k===st.filter?'selected':''}" data-action="incs-filter" data-value="${k}"><span>${E(l)}</span>${k?`<b class="ops-count">${N(counts[k])}</b>`:''}</button>`).join('')}</div>`;
 return `${notice}${planPanel(st,plan)}
  <section class="panel ops-panel incs-captains" aria-labelledby="incs-captains-title">${compact()?`<h2 class="sr-only" id="incs-captains-title">الكباتن والتفعيل</h2>${phoneTools(tabs)}${phoneTools(phoneSearch('data-incs-search',st.q,'البحث باسم الكابتن أو رقمه'),button('متابعة الحوافز','route','incentives','icon-button','percent'))}`
   :`<div class="panel-head"><div><h2 id="incs-captains-title">الكباتن والتفعيل</h2><p>يلزم تفعيل الحوافز لكابتن أو أكثر: تبدأ دورته الآن وتمتد شهرًا بالخطة السارية لحظتها، ثم تنتظر المراجعة والصرف في «حوافز التوصيل».</p></div>${button('متابعة الحوافز','route','incentives','secondary','percent')}</div>
   <div class="toolbar creq-toolbar"><div class="creq-tools"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-incs-search aria-label="البحث باسم الكابتن أو رقمه" placeholder="اسم الكابتن أو رقمه…" value="${E(st.q)}"></label></div>${tabs}</div>`}
   ${captainList(st,plan)}${selectionBar(st,plan)}</section>${history(plan)}`;
}

// ---- A captain's plan (full screen on phones) ----
function captainSheet(c,plan,st){
 const cur=plan.currency,can=!!plan.can_edit,own=!!c.tiers;
 const head=`<header class="sheet-head"><div><span class="eyebrow">NATURECARE · إعدادات حوافز التوصيل</span><h2 id="sheet-title" tabindex="-1">${E(c.name||'')}</h2><p>${E([c.province,c.active?'':'موقوف'].filter(Boolean).join(' · '))}</p></div>${button('إغلاق','close','','icon-button','x')}</header>`;
 const cyc=c.cycle?`<section class="detail-block"><h3>الدورة ${c.cycle.cycle_no?`<bdi dir="ltr">#${E(c.cycle.cycle_no)}</bdi>`:''} ${badge(...(CYCLE_STATES[c.cycle.state]||['—','gray']))}</h3><dl class="transfer-facts">
   <div><dt>بدأت</dt><dd>${E(dayText(c.cycle.starts_at))}</dd></div><div><dt>${c.cycle.state==='open'?'تنتهي':'انتهت'}</dt><dd>${E(dayText(c.cycle.ends_at))}</dd></div><div><dt>خطتها</dt><dd>${c.cycle.plan_source==='captain'?'خطة خاصة':'الخطة العامة'}</dd></div></dl>
   ${c.cycle.state==='open'?'<p class="muted inc-hint">الدورة الجارية تبقى على خطتها. أي تعديل هنا يسري على الدورة التالية.</p>':''}</section>`
  :`<section class="detail-block"><h3>الدورة</h3><p class="muted">لم تُفعَّل حوافز هذا الكابتن بعد.</p></section>`;
 const activate=can&&c.can_activate?`<section class="detail-block incs-activate-one"><h3>التفعيل</h3><p>تبدأ دورة جديدة الآن وتنتهي نحو ${E(dayText(monthLater()))}، بال${own?'خطة الخاصة':'خطة العامة'} كما هي الآن، ويصل الكابتن إشعار.</p>${button('تفعيل حوافز هذا الكابتن','incs-activate-one',c.captain_id,'primary','play')}</section>`:'';
 let body;
 if(st.step==='captain-edit'){
  const mode=st.mode||(own?'own':'global');
  const choice=`<fieldset class="incs-mode"><legend>خطة هذا الكابتن</legend>
   <label class="incs-mode-option"><input type="radio" name="mode" value="global"${mode==='global'?' checked':''} data-incs-mode><span><b>الخطة العامة</b><small>يتبع الباقات العامة ويتغير معها.</small></span></label>
   <label class="incs-mode-option"><input type="radio" name="mode" value="own"${mode==='own'?' checked':''} data-incs-mode><span><b>خطة خاصة به</b><small>باقاته ومبالغه هو، مستقلة عن الخطة العامة.</small></span></label></fieldset>`;
  body=mode==='own'?editor('incs-captain-form',c.tiers||plan.tiers,c.sla_hours,c.note,cur,choice)
   :`<form id="incs-captain-form" class="inc-form incs-editor" novalidate>${choice}${ladder(plan.tiers,cur)}
     <div class="form-grid"><label class="field"><span>مهلة توصيل خاصة (ساعات، اختيارية)</span><input name="sla" type="number" inputmode="numeric" min="1" max="720" step="1" value="${E(c.sla_hours??'')}" placeholder="${E(N(plan.sla_hours))} كالخطة العامة"><small class="muted">يمكن تركها فارغة ليتبع مهلة الخطة العامة.</small></label>
     <label class="field wide"><span>ملاحظة (اختيارية)</span><input name="note" maxlength="300" value="${E(c.note||'')}"></label></div>
     <div id="incs-error" class="form-error" role="alert" tabindex="-1"></div></form>`;
 }else{
  body=`<section class="detail-block"><h3>${own?'خطة خاصة':'يتبع الخطة العامة'} ${can?button('تعديل','incs-captain-edit',c.captain_id,'text','pencil-simple'):''}</h3>${ladder(c.tiers||plan.tiers,cur)}
   <dl class="transfer-facts"><div><dt>مهلة التوصيل</dt><dd>${counted(c.sla_hours||plan.sla_hours,'ساعة')}${c.sla_hours?' (خاصة)':''}</dd></div>${c.updated_at?`<div><dt>آخر تعديل</dt><dd>${E((c.updated_by||'')+' · '+date(c.updated_at))}</dd></div>`:''}${c.note?`<div><dt>ملاحظة</dt><dd>${E(c.note)}</dd></div>`:''}</dl></section>${activate}${cyc}`;
 }
 const result=st.result&&st.result.one?resultBlock(st.result):'';
 const foot=st.step==='captain-edit'?`${button('رجوع','incs-step-cancel','','secondary')}<button type="submit" form="incs-captain-form" class="button primary">${icon('check')}<span>حفظ خطة الكابتن</span></button>`:button('إغلاق','close','','secondary');
 return head+`<div class="sheet-body incs-sheet">${result}${body}</div><footer class="sheet-footer">${foot}</footer>`;
}
const monthLater=()=>{const d=new Date();d.setMonth(d.getMonth()+1);return d.toISOString();};
function resultBlock(r){
 const started=r.started||[],skipped=r.skipped||[];
 return `<div class="incs-result" role="status">${started.length?`<div class="creq-done approved"><span class="creq-done-mark">${icon('check-circle')}</span><div><b>بدأت دورة ${N(started.length)} ${started.length===1?'كابتن':'كباتن'}</b><small>تنتهي ${E(dayText(started[0].ends_at))}. وصلهم إشعار.</small></div></div>`:''}
  ${skipped.length?`<div class="incs-skipped"><b>${icon('warning-circle')} لم يُفعَّل ${N(skipped.length)}</b><ul>${skipped.map(x=>`<li><span>${E(x.name||'—')}</span><small>${E(SKIP[x.reason]||x.message||'')}${x.reason==='running'&&x.ends_at?' · تنتهي '+E(dayText(x.ends_at)):''}</small></li>`).join('')}</ul></div>`:''}</div>`;
}
function activateSheet(st,plan){
 const chosen=plan.captains.filter(c=>st.selected.includes(c.captain_id));
 const head=`<header class="sheet-head"><div><span class="eyebrow">NATURECARE · تفعيل حوافز التوصيل</span><h2 id="sheet-title" tabindex="-1">${st.result?'نتيجة التفعيل':'تفعيل '+N(chosen.length)+' '+(chosen.length===1?'كابتن':'كباتن')}</h2></div>${button('إغلاق','close','','icon-button','x')}</header>`;
 if(st.result)return head+`<div class="sheet-body incs-sheet">${resultBlock(st.result)}</div><footer class="sheet-footer">${button('تم','close','','primary')}</footer>`;
 return head+`<div class="sheet-body incs-sheet"><form id="incs-activate-form" class="inc-form" novalidate>
  <ol class="incs-timeline" aria-label="ما يحدث بعد التفعيل"><li class="now"><b>الآن</b><span>تبدأ دورة لكل كابتن بالخطة السارية لحظتها، ويصله إشعار.</span></li>
   <li><b>${E(dayText(monthLater()))}</b><span>تنتهي الدورة، ويُحسب الحافز من الطلبات التي أُسندت إليه خلالها.</span></li>
   <li><b>بعد النهاية</b><span>تراجع الكشف وتعتمده وتصرفه في «حوافز التوصيل»، ثم تعيد التفعيل من هنا أو تتركه موقوفًا.</span></li></ol>
  <ul class="incs-chosen">${chosen.map(c=>`<li><span>${E(c.name)}</span>${planBadge(c)}</li>`).join('')}</ul>
  <label class="field wide"><span>ملاحظة (اختيارية، تُحفظ مع الدورة)</span><input name="note" maxlength="300"></label>
  <div id="incs-error" class="form-error" role="alert" tabindex="-1"></div></form></div>
  <footer class="sheet-footer">${button('رجوع','close','','secondary')}<button type="submit" form="incs-activate-form" class="button primary">${icon('play')}<span>بدء الدورة الآن</span></button></footer>`;
}

// ---- Controller ----
export function incentiveSettingsController(ctx){
 const {state,backend}=ctx;let read=0,searchTimer=null,openId=null;
 const st=()=>state.incentiveSettings;
 // A redraw (a resize, a refresh) keeps what is being typed: the search, and the plan editor through its draft.
 const paint=()=>{if(state.route!==INCENTIVE_SETTINGS_ROUTE)return;const a=document.activeElement,typing=a?.matches?.('[data-incs-search]')?a.selectionStart:null;
  const field=a?.closest?.('#incs-plan-form')&&a.name?a.name:null;ctx.render();
  if(typing!=null){const input=document.querySelector('[data-incs-search]');if(input){input.focus({preventScroll:true});input.setSelectionRange(typing,typing);}}
  if(field)document.querySelector(`#incs-plan-form [name="${field}"]`)?.focus({preventScroll:true});};
 const keep=form=>{const f=form.elements;st().draft={tiers:TIER_KEYS.map(([key,name])=>({key,name,min:f[key+'-min'].value,per_order:f[key+'-per_order'].value,bonus:f[key+'-bonus'].value})),sla:f.sla.value,note:f.note.value};};
 async function load(){
  if(!state.user)return;
  const s=st(),mine=++read,session=ctx.session();s.loading=true;s.error='';paint();
  try{const p=await backend.rpc('admin_incentive_plan',{});
   if(!p||!Array.isArray(p.tiers)||!Array.isArray(p.captains))throw Error('تعذّر قراءة خطة الحوافز. يلزم تحديث الصفحة بعد قليل.');
   if(mine===read&&session===ctx.session())accept(p);
  }catch(e){if(mine===read&&session===ctx.session())s.error=missingFunction(e)?'هذا القسم يحتاج تحديث الخادم.':arabicError(e,'تعذّر التحميل.');}
  finally{if(mine===read&&session===ctx.session()){s.loading=false;paint();}}
 }
 function accept(p){const s=st();s.plan=p;const ready=new Set(p.captains.filter(c=>c.can_activate).map(c=>c.captain_id));s.selected=s.selected.filter(id=>ready.has(id));}
 const error=m=>{const el=document.querySelector('#incs-error');if(el){el.textContent=m||'';if(m)el.focus?.();}else if(m)ctx.notify(m,{kind:'error'});};
 const captain=id=>st().plan?.captains.find(c=>c.captain_id===id);
 function showCaptain(){const c=captain(openId);if(c)ctx.openSheet(captainSheet(c,st().plan,st()));}
 async function act(name,args,done,after,control,words){
  if(ctx.isBusy())return;
  const session=ctx.session(),buttons=[...document.querySelectorAll('#sheet .sheet-footer button,#sheet form button,#main .incs-plan button,#main .incs-dock button')];
  const free=working(control,words);
  ctx.setBusy(true);buttons.forEach(b=>b.disabled=true);error('');
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session())return;
   const r=await backend.rpc(name,args);
   if(session!==ctx.session())return;
   ctx.setDirty(false);ctx.setBusy(false);after(r);if(done)ctx.notify(done);
  }catch(e){if(session===ctx.session()){error(arabicError(e,'تعذّر الحفظ. يمكن إعادة المحاولة.'));buttons.forEach(b=>{if(b.isConnected)b.disabled=false;});}}
  finally{ctx.setBusy(false);free();}
 }
 function togglePick(id,on){const s=st(),set=new Set(s.selected);if(on)set.add(id);else set.delete(id);s.selected=[...set];s.notice='';paint();}
 async function click(a,v,el){
  const s=st();
  if(a==='incs-refresh'){void load();return;}
  if(a==='incs-reset'){s.q='';s.filter='';paint();return;}
  if(a==='incs-filter'){s.filter=v;paint();return;}
  if(a==='incs-edit'){s.editing=true;s.draft=null;s.notice='';paint();document.querySelector('#incs-plan-form [name=bronze-min]')?.focus();return;}
  if(a==='incs-edit-cancel'){s.editing=false;s.draft=null;ctx.setDirty(false);paint();document.querySelector('[data-action="incs-edit"]')?.focus();return;}
  if(a==='incs-clear'){s.selected=[];paint();return;}
  if(a==='incs-pick-ready'){s.selected=s.plan.captains.filter(c=>c.can_activate).map(c=>c.captain_id);paint();document.querySelector('[data-action="incs-activate-step"]')?.focus();return;}
  if(a==='incs-activate-step'){if(!s.selected.length)return;s.result=null;s.step='activate';openId=null;ctx.openSheet(activateSheet(s,s.plan));return;}
  if(a==='incs-open'){openId=v;s.step=null;s.mode=null;s.result=null;showCaptain();return;}
  if(a==='incs-captain-edit'){s.step='captain-edit';s.mode=null;showCaptain();document.querySelector('#incs-captain-form input:checked')?.focus();return;}
  if(a==='incs-step-cancel'){s.step=null;s.mode=null;ctx.setDirty(false);showCaptain();return;}
  if(a==='incs-activate-one'){void act('admin_incentive_activate',{p_captains:[v],p_note:null},null,r=>{s.result={...r,one:true};s.step=null;void load().then(showCaptain);},el,'جارٍ التفعيل…');return;}
 }
 async function submit(form){
  const s=st(),pressed=form.querySelector('[type=submit]')||document.querySelector(`#sheet [type=submit][form="${form.id}"]`);
  if(form.id==='incs-plan-form'||form.id==='incs-captain-form'){
   const f=form.elements,own=form.id==='incs-plan-form'||f.mode?.value==='own';
   let tiers=null;
   if(own){tiers=readTiers(form);const bad=checkTiers(tiers);if(bad){error(bad.message);f[bad.key+'-'+bad.field]?.focus();return true;}}
   const raw=String(f.sla.value).trim(),sla=raw===''?null:parse(raw);
   if(form.id==='incs-plan-form'&&sla==null){error('يلزم كتابة مهلة التوصيل.');f.sla.focus();return true;}
   if(sla!=null&&(!Number.isInteger(sla)||sla<1||sla>720)){error('مهلة التوصيل تكون بين ساعة واحدة و720 ساعة.');f.sla.focus();return true;}
   const payload=tiers&&tiers.map(({key,min,per_order,bonus})=>({key,min,per_order,bonus})),note=f.note.value.trim()||null;
   if(form.id==='incs-plan-form'){
    await act('admin_incentive_plan_set',{p_tiers:payload,p_sla_hours:sla,p_note:note},'حُفظت الخطة العامة.',p=>{accept(p);s.editing=false;s.draft=null;s.notice='حُفظت الخطة العامة. تسري على الدورات التي تبدأ من الآن.';paint();document.querySelector('[data-action="incs-edit"]')?.focus();},pressed);
   }else{
    await act('admin_incentive_captain_plan_set',{p_captain:openId,p_tiers:payload,p_sla_hours:sla,p_note:note},null,p=>{accept(p);s.step=null;s.mode=null;paint();showCaptain();
     ctx.notify(payload||sla?'حُفظت خطة الكابتن.':'عاد الكابتن إلى الخطة العامة.');},pressed);
   }
   return true;
  }
  if(form.id==='incs-activate-form'){
   await act('admin_incentive_activate',{p_captains:s.selected,p_note:form.elements.note.value.trim()||null},null,r=>{
    s.result=r;s.selected=[];ctx.openSheet(activateSheet(s,s.plan));void load();
    ctx.notify(r.started?.length?`بدأت دورة ${N(r.started.length)} ${r.started.length===1?'كابتن':'كباتن'}.`:'لم يُفعَّل أحد.',{kind:r.started?.length?'success':'info'});},pressed,'جارٍ التفعيل…');
   return true;
  }
  return false;
 }
 // Live: the scale, the «غير مصنف» limit and each tier's example follow what is typed.
 function preview(form){
  const tiers=readTiers(form),cur=st().plan?.currency||'';
  for(const t of tiers){const el=form.querySelector(`[data-incs-sample="${t.key}"]`);if(el)el.innerHTML=Number.isFinite(t.per_order)&&Number.isFinite(t.bonus)?sampleText(t,cur):'يلزم كتابة المبالغ أرقامًا.';}
  const below=form.querySelector('[data-incs-below]');if(below&&Number.isFinite(tiers[0].min))below.textContent=`كل نسبة أقل من ${pct(tiers[0].min)}: لا حافز في الدورة.`;
  const box=form.querySelector('.incs-preview');if(box&&tiers.every(t=>Number.isFinite(t.min)))box.innerHTML=scale(tiers.map(t=>({...t,min_percent:t.min})));
 }
 document.addEventListener('input',e=>{
  const form=e.target.closest?.('#incs-plan-form,#incs-captain-form,#incs-activate-form');
  if(form){ctx.setDirty(true);if(form.id==='incs-plan-form')keep(form);if(e.target.matches('[data-incs-tier]'))preview(form);}
  const q=e.target.closest?.('[data-incs-search]');if(!q||state.route!==INCENTIVE_SETTINGS_ROUTE)return;
  clearTimeout(searchTimer);searchTimer=setTimeout(()=>{const s=st();if(s.q===q.value)return;s.q=q.value;paint();},200);
 });
 document.addEventListener('change',e=>{
  if(state.route!==INCENTIVE_SETTINGS_ROUTE&&!e.target.closest?.('#sheet'))return;
  const p=e.target.closest?.('[data-incs-pick]');if(p){togglePick(p.dataset.incsPick,p.checked);return;}
  if(e.target.matches?.('[data-incs-all]')){const s=st();s.selected=e.target.checked?visible(s,s.plan).filter(c=>c.can_activate).map(c=>c.captain_id):[];paint();return;}
  if(e.target.matches?.('[data-incs-mode]')){const s=st();s.mode=e.target.value;ctx.setDirty(true);showCaptain();document.querySelector(`#incs-captain-form [data-incs-mode][value="${s.mode}"]`)?.focus();}
 });
 document.addEventListener('click',e=>{const row=e.target.closest?.('tr[data-incs-captain]');if(!row||e.target.closest('button,a,input,select,label'))return;if(getSelection()?.toString())return;void click('incs-open',row.dataset.incsCaptain);});
 return {load,click,submit,reset:()=>{openId=null;clearTimeout(searchTimer);}};
}
