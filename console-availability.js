// «إدارة توفّر المنتج» (docs/product-availability-plan.ar.md 5.1 and 9; server contract docs/product-availability-api.md).
// One sheet per product: five state cards, the automatic/manual switch, «سيتوفر قريبًا» line, the blocked visibility,
// a live warehouse scan by governorate, the server's suggestion, the editor of governorates and areas, the live preview
// of the marketer's card, the demand behind the product and its history. Nothing publishes before «حفظ»; the save waits
// for the server, which checks the revision (a newer decision → «حُفظ قرار أحدث…» with a reload).
// Phones: a full-screen sheet rising from the bottom; desktop: a panel beside the catalogue list.
// The sheet repaints by slot, so a choice never replays the motion of the parts it did not change.
import {arabicError} from './console-errors.js';
import {escapeHTML as E,number as N,money as M,date,shortDate,ago,counted,matches} from './console-model.js';
import {icon,button,badge,emptyMark} from './console-views.js';
import {tasksLeft,queueMark} from './console-presentation.js';
import {resultOf} from './console-results.js';

export const STATES=[
 ['available','متاح للطلب','check-circle','green','يُطلب في كل المحافظات المخدومة.'],
 ['out','نفد المخزون','package','red','لا طلبات جديدة. يُفحص الرصيد فورًا.'],
 ['soon','سيتوفر قريبًا','clock-counter-clockwise','amber','وسم إعلامي؛ الطلب يحسمه المخزون.'],
 ['unavailable','غير متاح للطلب حاليًا','pause','gray','لا طلبات جديدة حتى تغيّر القرار.'],
 ['provinces','متوفر فقط في محافظات محددة','map-pin','blue','تختار المحافظات، والمناطق حيث يخدم أكثر من مستودع.'],
];
const STATE=Object.fromEntries(STATES.map(s=>[s[0],s]));
const BLOCKED=new Set(['out','unavailable']);
export const stateName=k=>STATE[k]?.[1]||'—';

/** The marketer's wording of a label (the server's shape: docs/product-availability-api.md). */
export function labelText(l){
 if(!l)return '—';
 if(l.label)return l.label;
 if(l.state==='provinces'){
  const ps=l.provinces||[];if(!ps.length)return 'متوفر في محافظات محددة';
  return 'متوفر فقط في '+ps.map(p=>p.areas?.length?'محافظة '+p.name+' في المناطق: '+p.areas.map(a=>a.name).join('، '):p.name).join(' و');
 }
 if(l.state==='out'&&l.on_request)return 'نفد عند الكباتن، ويُطلب بانتظار التوريد';
 return stateName(l.state);
}
const toneOf=l=>l?.state==='provinces'?'blue':STATE[l?.state]?.[3]||'gray';

// ---- The catalogue list: the «التوفّر» badge and the filter ----
export const AVAIL_FILTERS=[['','كل حالات التوفّر'],['available','متاح للطلب'],['provinces','محافظات محددة'],['out','نفد المخزون'],['soon','سيتوفر قريبًا'],['unavailable','غير متاح للطلب حاليًا'],['manual','قرار يدوي'],['watched','مسوّقات بانتظار التنبيه']];
export function availabilityMatches(entry,filter){
 if(!filter)return true;if(!entry)return false;
 if(filter==='manual')return entry.mode==='manual';
 if(filter==='watched')return Number(entry.demand?.watchers)>0;
 if(filter==='soon')return entry.state==='soon'||entry.soon===true;
 return entry.state===filter;
}
/** The list's cell or card chip: the label, «يدوي», and the marketers waiting for an alert. Opens the manager. */
export function availabilityBadge(id,entry,{loading=false,compact=false}={}){
 if(!entry)return loading?`<span class="av-cell-skeleton" aria-hidden="true"></span>`:`<button type="button" class="av-chip gray" data-action="avail-open" data-value="${E(id)}"><i></i><span>إدارة التوفّر</span></button>`;
 const w=Number(entry.demand?.watchers)||0,text=entry.state==='provinces'&&compact?'محافظات محددة':labelText({...entry,label:compact?null:entry.label});
 return `<button type="button" class="av-chip ${toneOf(entry)}${entry.visibility==='hide'?' hidden-card':''}" data-action="avail-open" data-value="${E(id)}" title="${E(labelText(entry))}"><i></i><span class="av-chip-text">${E(text)}</span>${entry.mode==='manual'?'<b class="av-manual">يدوي</b>':''}${w?`<b class="av-watch" title="${E(counted(w,'مسوّقة')+' بانتظار التنبيه')}">${icon('bell')}${N(w)}</b>`:''}</button>`;
}
/** The studio's «العرض والنشر» tab: the current label and the way in. */
export function availabilityStudioEntry(id,entry){
 return `<section class="wide av-studio-entry"><span class="round-icon ${toneOf(entry)}">${icon(STATE[entry?.state]?.[2]||'map-pin')}</span><div class="grow"><h3>توفّر المنتج للمسوّقات</h3>
  <p>${entry?E(labelText(entry))+(entry.mode==='manual'?' · قرار يدوي':' · يتبع المخزون'):'الوسم الذي تراه المسوّقة، حسب المحافظة والمخزون.'}</p></div>${button('إدارة توفّر المنتج','avail-open',id,'secondary','sliders-horizontal')}</section>`;
}

// ---- The sheet's model ----
const draftOf=d=>{
 const areas=(d.areas||[]).map(a=>a.id),scope={};
 for(const a of d.areas||[])scope[a.province_id]='areas';
 return {mode:d.mode||'auto',state:d.state||'available',soon_line:!!d.soon_line,blocked_visibility:d.blocked_visibility||'show',
  label_text:d.label_text||'',eta_date:d.eta_date||'',eta_source:d.eta_source||'',internal_note:d.internal_note||'',
  provinces:(d.provinces||[]).map(p=>p.id),areas,scope};
};
const provinceNames=(m,extra=[])=>{const map=new Map();for(const p of [...extra,...(m.info?.decision?.provinces||[]),...(m.scan?.provinces||[])])if(p?.id&&p.name&&!map.has(p.id))map.set(p.id,p.name);return map;};
const multiSet=m=>new Set([...(m.info?.multi_provinces||[]),...(m.scan?.provinces||[]).filter(p=>p.multi).map(p=>p.id)]);
const areaName=(m,id)=>{for(const p of m.scan?.provinces||[])for(const w of p.warehouses||[])for(const a of w.areas||[])if(a.id===id)return a.name;return (m.info?.decision?.areas||[]).find(a=>a.id===id)?.name||'';};
/** The label this draft would publish: computed here for the preview, the same shape the server answers. */
export function draftLabel(m,names){
 const d=m.draft;
 if(d.mode==='auto'){
  const s=m.scan?.suggestion,base=s?{state:s.state,provinces:s.provinces||[],on_request:!!s.on_request}:{...(m.info?.label||{})};
  delete base.label;return {...base,mode:'auto',soon:d.state==='soon'||d.soon_line,eta_date:d.eta_date||undefined};
 }
 const multi=multiSet(m);
 return {mode:'manual',state:d.state,blocked:BLOCKED.has(d.state),visibility:BLOCKED.has(d.state)?d.blocked_visibility:'show',label:d.label_text.trim()||null,
  provinces:d.state==='provinces'?d.provinces.map(id=>({id,name:names.get(id)||'',areas:multi.has(id)&&d.scope[id]==='areas'?d.areas.filter(a=>areaProvince(m,a)===id).map(a=>({id:a,name:areaName(m,a)})):undefined})):undefined,
  soon:d.state==='soon'||d.soon_line,eta_date:d.eta_date||undefined,eta_source:d.eta_date?d.eta_source:undefined};
}
const areaProvince=(m,id)=>{for(const p of m.scan?.provinces||[])for(const w of p.warehouses||[])if((w.areas||[]).some(a=>a.id===id))return p.id;return (m.info?.decision?.areas||[]).find(a=>a.id===id)?.province_id||null;};
export function draftPayload(m){
 const d=m.draft,multi=multiSet(m),provinces=d.state==='provinces'?d.provinces:[];
 const areas=d.state==='provinces'?d.areas.filter(a=>{const p=areaProvince(m,a);return p&&provinces.includes(p)&&multi.has(p)&&d.scope[p]==='areas';}):[];
 return {mode:d.mode,state:d.state,soon_line:d.soon_line,blocked_visibility:d.blocked_visibility,label_text:d.label_text.trim(),
  eta_date:d.eta_date||null,eta_source:d.eta_source.trim(),internal_note:d.internal_note.trim(),provinces,areas,
  scan:m.scan?{checked_at:m.scan.checked_at,fingerprint:m.scan.fingerprint,suggestion:m.scan.suggestion}:null};
}
export function draftProblem(m){
 const d=m.draft;
 if(d.mode==='manual'&&d.state==='provinces'&&!d.provinces.length)return ['prov','يلزم اختيار محافظة واحدة على الأقل.'];
 const multi=multiSet(m);
 for(const p of d.state==='provinces'?d.provinces:[])if(multi.has(p)&&d.scope[p]==='areas'&&!d.areas.some(a=>areaProvince(m,a)===p))return ['prov','يلزم اختيار منطقة واحدة على الأقل في كل محافظة «مناطق محددة»، أو اختيار «كل المحافظة».'];
 if(d.eta_date&&!d.eta_source.trim())return ['eta_source','اذكري مصدر الموعد المتوقع.'];
 return null;
}

// ---- The sheet's parts ----
function stateCards(m,ro){
 const d=m.draft;
 return `<fieldset class="av-states" ${ro?'disabled':''}><legend class="av-legend">حالة المنتج للمسوّقات</legend><div class="av-state-grid${d.mode==='auto'?' is-auto':''}">${STATES.map(([k,l,i,tone,hint])=>`<label class="av-state ${tone}${d.state===k&&d.mode==='manual'?' chosen':''}"><input type="radio" name="av_state" value="${k}"${d.state===k&&d.mode==='manual'?' checked':''}><span class="av-state-icon">${icon(i)}</span><span class="av-state-copy"><b>${E(l)}</b><small>${E(hint)}</small></span></label>`).join('')}</div></fieldset>
 <div class="av-switches">
  <label class="av-switch"><input type="checkbox" name="av_auto" role="switch"${d.mode==='auto'?' checked':''}${ro?' disabled':''}><span class="av-track" aria-hidden="true"></span><span><b>تحديث تلقائي</b><small>${d.mode==='auto'?'الوسم يتبع المخزون في كل محافظة لحظة بلحظة.':'يدوي: يبقى الوسم الذي تنشرينه، ويصلك تنبيه إذا تغيّر اقتراح المخزون.'}</small></span></label>
  <label class="av-switch"><input type="checkbox" name="av_soon" role="switch"${d.soon_line||d.state==='soon'?' checked':''}${ro||d.state==='soon'?' disabled':''}><span class="av-track" aria-hidden="true"></span><span><b>إضافة سطر «سيتوفر قريبًا»</b><small>سطر إعلامي تحت الوسم؛ لا يغيّر ما يُطلب.</small></span></label>
 </div>
 ${d.mode==='manual'&&BLOCKED.has(d.state)?`<fieldset class="av-visibility" ${ro?'disabled':''}><legend class="av-legend">ما تراه المسوّقة في الكتالوج</legend>
  <label class="av-option"><input type="radio" name="av_visibility" value="show"${d.blocked_visibility!=='hide'?' checked':''}><span>${icon('eye')}<b>يظهر بوسمه ولا يُطلب</b><small>تبقى البطاقة مع «نبّهيني عند التوفّر».</small></span></label>
  <label class="av-option"><input type="radio" name="av_visibility" value="hide"${d.blocked_visibility==='hide'?' checked':''}><span>${icon('x')}<b>يُخفى</b><small>تختفي البطاقة من كتالوج المسوّقة حتى تغيّري القرار.</small></span></label></fieldset>`:''}`;
}
function skeleton(){
 return `<div class="av-scan-skeleton" role="status" aria-label="جارٍ فحص المستودعات"><span class="av-sk-line wide"></span>${[0,1,2].map(i=>`<div class="av-sk-acc" style="--i:${i}"><span class="av-sk-line"></span><span class="av-sk-cells"><i></i><i></i><i></i><i></i></span></div>`).join('')}</div>`;
}
const qty=(v,figures)=>figures?`<b class="${Number(v)<=0?'av-zero':''}">${N(v)}</b>`:'<b class="av-hidden-n">—</b>';
function warehouseRow(w,full,figures,main){
 const f=full||{};
 const status=f.record==='none'?`<span class="av-wh-state none">${icon('info')}لا رصيد مسجّل</span>`:figures&&Number(f.net)<=0?`<span class="av-wh-state zero">صافي صفر</span>`:'';
 return `<tr class="${f.record==='none'?'is-none':figures&&Number(f.net)<=0?'is-zero':''}"><th scope="row"><span class="av-wh-name">${E(w.name||f.name)}${f.is_main||w.id===main?' <span class="av-main-badge">رئيسي</span>':''}</span><small>${E([(w.captains||f.captains||[]).join('، '),w.shared_with?.length?'يخدم أيضًا '+w.shared_with.join('، '):''].filter(Boolean).join(' · '))}</small>${status}</th>
  ${f.record==='none'?'<td colspan="4" class="av-none-cell">لم يُجرد هذا المنتج في المستودع بعد (ليس صفرًا).</td>':`<td>${qty(f.on_hand,figures)}</td><td>${qty(f.reserved,figures)}</td><td>${qty(f.committed,figures)}</td><td class="av-net">${qty(f.net,figures)}</td>`}</tr>`;
}
const tableHead='<thead><tr><th scope="col">المستودع</th><th scope="col">الموجود</th><th scope="col">المحجوز</th><th scope="col">الملتزم</th><th scope="col">الصافي</th></tr></thead>';
function scanBlock(m,ro){
 const s=m.scan;
 const head=(extra='')=>`<div class="av-block-head"><h3>${icon('warehouse')} فحص المستودعات</h3>${extra}</div>`;
 if(m.scanState==='idle')return `<section class="av-block av-scan">${head()}<p class="muted">يقرأ رصيد كل مستودع لهذا المنتج ويقترح وسمًا حسب المحافظة.</p>${button('فحص المستودعات','avail-scan','','secondary','magnifying-glass')}</section>`;
 if(m.scanState==='loading')return `<section class="av-block av-scan" aria-busy="true">${head()}${skeleton()}</section>`;
 if(m.scanState==='error')return `<section class="av-block av-scan">${head()}<div class="av-scan-failed" role="alert"><span class="round-icon red">${icon('warning-circle')}</span><div><b>تعذّر قراءة الرصيد</b><p>${E(m.scanError||'')}</p></div>${button('إعادة المحاولة','avail-scan','','secondary','arrows-clockwise')}</div></section>`;
 const byId=new Map(s.warehouses.map(w=>[w.id,w])),main=s.warehouses.find(w=>w.is_main||w.id===s.main_id);
 const unlinked=s.warehouses.filter(w=>!w.linked&&!w.is_main);
 const acc=(p,i)=>{
  const full=p.areas_covered>=p.areas_total&&p.areas_total>0,noneCovered=!p.areas_covered;
  const cov=noneCovered?badge('لا تغطية','red'):full?badge('تغطية كاملة','green'):badge('جزئية · '+N(p.areas_covered)+' من '+counted(p.areas_total,'منطقة','',{after:true}),'amber');
  return `<details class="av-acc" style="--i:${Math.min(i,10)}"${i<2?' open':''}><summary><span class="av-acc-title"><b>${E(p.name)}</b>${p.multi?`<small>${icon('users-three')} يخدمها ${counted((p.warehouses||[]).length,'مستودع')}</small>`:''}</span><span class="av-acc-meta">${s.figures?`<span class="av-units">${counted(p.units,'قطعة','',{mark:v=>`<b>${v}</b>`})}</span>`:''}${cov}</span>${icon('caret-down')}</summary>
   <div class="table-scroll"><table class="av-wh-table">${tableHead}<tbody>${(p.warehouses||[]).map(w=>warehouseRow(w,byId.get(w.id),s.figures,s.main_id)).join('')}</tbody></table></div>
   ${p.multi?`<p class="av-note">${icon('info')} أكثر من مستودع يخدم ${E(p.name)}: يظهر التوفّر للمسوّقة حسب المنطقة.</p>`:''}</details>`;
 };
 return `<section class="av-block av-scan">${head(`<span class="av-checked">${icon('clock-counter-clockwise')}<span>فُحص ${E(ago(s.checked_at))} · ${E(date(s.checked_at))}</span></span>${button('إعادة الفحص','avail-scan','','text','arrows-clockwise')}`)}
  ${s.figures?'':`<p class="info-note">${icon('shield-check')} الكميات مخفية: حسابك لا يملك قراءة المخزون. تظهر التغطية والاقتراح فقط.</p>`}
  ${main?`<div class="av-main-row"><table class="av-wh-table">${tableHead}<tbody>${warehouseRow(main,main,s.figures,s.main_id)}</tbody></table></div>`:''}
  <div class="av-accs">${s.provinces.length?s.provinces.map(acc).join(''):'<p class="muted">لا محافظات مخدومة بعد: لا كابتن ومستودع مربوطان بمنطقة فعّالة.</p>'}</div>
  ${unlinked.length?`<div class="av-unlinked"><h4>${icon('link-break')} مستودعات غير مربوطة بمنطقة</h4><ul>${unlinked.map(w=>`<li><b>${E(w.name)}</b>${badge('غير مربوط بمنطقة','gray')}${s.figures&&w.record!=='none'?`<small>صافي ${N(w.net)}</small>`:w.record==='none'?'<small>لا رصيد مسجّل</small>':''}</li>`).join('')}</ul><p class="av-note">رصيدها لا يدخل في الاقتراح لأنها لا تخدم أي منطقة.</p></div>`:''}
  <div class="av-transit"><h4>${icon('truck')} بالطريق</h4>${s.transit.length?`<ul>${s.transit.map(t=>`<li><b>مناقلة #${N(t.transfer_no)}</b> إلى ${E(t.destination||'')}${t.captain?' · الكابتن '+E(t.captain):''}${s.figures&&t.remaining!=null?` · ${counted(t.remaining,'قطعة','',{mark:v=>`<b>${v}</b>`})}`:''}<small>تصل نحو ${E(date(t.eta))}</small></li>`).join('')}</ul>`:'<p class="muted">لا مناقلات في الطريق لهذا المنتج.</p>'}</div></section>`;
}
function suggestionBlock(m,ro){
 const s=m.scan?.suggestion;if(!s||m.scanState!=='ready')return '';
 const text=s.text||(s.state==='available'?'متاح للطلب في كل المحافظات المخدومة':s.on_request?'نفد عند الكباتن، ومتوفر في المستودع الرئيسي بانتظار التوريد':'نفد من كل المستودعات');
 const same=m.draft.mode==='manual'&&m.draft.state===s.state&&(s.state!=='provinces'||sameSet(m.draft.provinces,(s.provinces||[]).map(p=>p.id)));
 return `<section class="av-suggest" aria-live="polite"><span class="av-suggest-mark">${icon('chart-line-up')}</span><div class="grow"><small>اقتراح من الرصيد</small><h3>${E(text)}</h3>${s.on_request&&s.state!=='available'?`<p>${icon('truck')} المستودع الرئيسي يغطي الطلب بانتظار التوريد.</p>`:''}</div>
  ${ro?'':`<div class="av-suggest-actions">${button(same?'الاقتراح معتمد في المسودة':'اعتماد الاقتراح','avail-suggest','apply',same?'plain':'primary','check')}${button('تعديل المحافظات والنص','avail-suggest','edit','secondary','pencil-simple')}${button('اعتماد نفد المخزون للجميع','avail-suggest','out','text','package')}</div>`}</section>`;
}
const sameSet=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
function editorBlock(m,ro,provinces){
 const d=m.draft,names=provinceNames(m,provinces),multi=multiSet(m);
 const showProv=d.mode==='manual'&&d.state==='provinces';
 const chips=d.provinces.map(id=>`<span class="av-prov-chip" data-chip="${E(id)}"><span>${E(names.get(id)||'محافظة')}</span>${ro?'':`<button type="button" class="av-chip-x" data-action="avail-prov-remove" data-value="${E(id)}" aria-label="${E('إزالة '+(names.get(id)||''))}">${icon('x')}</button>`}</span>`).join('');
 const scope=id=>{
  if(!multi.has(id))return '';
  const sp=m.scan?.provinces?.find(p=>p.id===id),mode=d.scope[id]==='areas'?'areas':'all';
  const groups=mode!=='areas'?'':!sp?`<p class="av-note">${icon('info')} يلزم فحص المستودعات لعرض المناطق حسب الكابتن.${button('فحص المستودعات','avail-scan','','text','magnifying-glass')}</p>`
   :sp.warehouses.map(w=>{const ids=(w.areas||[]).map(a=>a.id),all=ids.length&&ids.every(a=>d.areas.includes(a));
    return `<fieldset class="av-group"><legend><span><b>${E((w.captains||[]).join('، ')||'بلا كابتن')}</b><small>${E(w.name)}${m.scan.figures&&w.net!=null?' · صافي '+N(w.net):''}</small></span>${ro?'':`<button type="button" class="button text av-group-all" data-action="avail-group" data-value="${E(id+':'+w.id)}" aria-pressed="${all}">${all?'إلغاء المجموعة':'اختيار المجموعة'}</button>`}</legend>
     <div class="av-areas">${(w.areas||[]).map(a=>`<label class="av-area"><input type="checkbox" name="av_area" value="${E(a.id)}"${d.areas.includes(a.id)?' checked':''}${ro?' disabled':''}><span>${E(a.name)}</span></label>`).join('')}</div></fieldset>`;}).join('');
  return `<div class="av-scope" data-scope="${E(id)}"><div class="av-scope-head"><b>${E(names.get(id)||'')}</b><span class="av-seg" role="radiogroup" aria-label="${E('نطاق '+(names.get(id)||''))}">
   <label><input type="radio" name="av_scope_${E(id)}" value="all"${mode==='all'?' checked':''}${ro?' disabled':''}><span>كل المحافظة</span></label><label><input type="radio" name="av_scope_${E(id)}" value="areas"${mode==='areas'?' checked':''}${ro?' disabled':''}><span>مناطق محددة</span></label></span></div>${groups}</div>`;
 };
 const outside=d.label_text&&[...names.entries()].filter(([id,n])=>d.label_text.includes(n)&&!d.provinces.includes(id)).map(([,n])=>n);
 const placeholder=labelText({...draftLabel(m,names),label:null});
 return `<section class="av-block av-editor" id="av-editor">
  ${showProv?`<div class="av-block-head"><h3>${icon('map-pin')} المحافظات والمناطق</h3></div>
  <div class="av-prov-field"><div class="av-prov-chips" data-av-chips>${chips||'<span class="muted av-chips-empty">لم تُختر محافظة بعد</span>'}</div>
   ${ro?'':`<div class="av-typeahead"><label class="field"><span>إضافة محافظة</span><input type="search" data-av-typeahead autocomplete="off" role="combobox" aria-expanded="false" aria-controls="av-prov-list" aria-autocomplete="list" placeholder="اسم المحافظة…" data-av-key="typeahead"></label><div class="av-prov-list" id="av-prov-list" role="listbox" hidden></div></div>`}
   <p class="form-error" data-av-error="prov" role="alert"></p></div>
  ${d.provinces.map(scope).join('')}`:''}
  <div class="av-block-head"><h3>${icon('note-pencil')} نص الوسم والملاحظة</h3></div>
  <fieldset class="av-fields" ${ro?'disabled':''}>
   <label class="field wide"><span>نص الوسم للمسوّقة (اختياري)</span><input name="av_label" maxlength="160" value="${E(d.label_text)}" placeholder="${E(placeholder)}" data-av-key="label"><small class="field-hint">فارغًا يُكتب الوسم تلقائيًا من الحالة والنطاق.</small></label>
   ${outside&&outside.length?`<p class="av-warn" role="status">${icon('warning-circle')} النص يذكر ${E(outside.join('، '))} وهي خارج المحافظات المختارة.</p>`:''}
   <label class="field wide"><span>ملاحظة داخلية (لا تراها المسوّقة)</span><textarea name="av_note" rows="2" maxlength="1000" data-av-key="note">${E(d.internal_note)}</textarea></label>
   <div class="av-eta"><label class="field"><span>الموعد المتوقع (اختياري)</span><input type="date" name="av_eta" value="${E(d.eta_date)}" data-av-key="eta"></label>
    <label class="field"><span>مصدر الموعد${d.eta_date?' (مطلوب)':''}</span><input name="eta_source" maxlength="160" value="${E(d.eta_source)}" placeholder="مثل: المورد أكّد الشحنة" ${d.eta_date?'required':''} data-av-key="eta_source"></label></div>
   <p class="form-error" data-av-error="eta_source" role="alert"></p>
  </fieldset></section>`;
}
function previewBlock(m,product,provinces){
 const names=provinceNames(m,provinces),l=draftLabel(m,names),thumb=product?.thumb;
 const blocked=l.blocked||(l.mode==='auto'&&l.state==='out'&&!l.on_request),hidden=l.visibility==='hide';
 return `<section class="av-block av-preview-block"><div class="av-block-head"><h3>${icon('device-mobile')} معاينة بطاقة المسوّقة</h3>${l.mode==='manual'?badge('يدوي','blue'):badge('تلقائي','green')}</div>
  <div class="av-phone" aria-live="polite"><article class="av-card${hidden?' is-hidden':''}">
   <span class="av-card-img">${thumb?`<img src="${E(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:icon('leaf')}</span>
   <div class="av-card-body"><b class="av-card-name">${E(product?.name||m.name||'')}</b>${product?.price!=null?`<span class="av-card-price">${E(M(product.price))}</span>`:''}
    <span class="av-label ${toneOf(l)}" data-av-label="${E(l.state+'|'+labelText(l))}"><i></i><span>${E(labelText(l))}</span></span>
    ${l.soon&&l.state!=='soon'?`<span class="av-card-line">${icon('clock-counter-clockwise')}سيتوفر قريبًا</span>`:''}
    ${l.eta_date?`<span class="av-card-line">${icon('calendar-blank')}متوقع ${shortDate(String(l.eta_date).slice(0,10))}</span>`:''}
    <span class="av-card-action ${blocked?'muted':''}">${blocked?icon('bell')+'نبّهيني عند التوفّر':icon('plus')+'إضافة إلى السلة'}</span></div>
   ${hidden?`<span class="av-card-hidden">${icon('eye')}مخفية من كتالوج المسوّقة</span>`:''}</article></div>
  <p class="av-note">${icon('info')} المعاينة من المسودة. لا يُنشر شيء قبل «حفظ».</p></section>`;
}
function demandBlock(m){
 const d=m.info?.demand;if(!d)return '';
 const max=Math.max(1,...(d.watchers_by_province||[]).map(x=>Number(x.marketers)||0));
 return `<section class="av-block av-demand"><div class="av-block-head"><h3>${icon('users-three')} الطلب على المنتج</h3></div>
  <div class="av-demand-stats"><span><b>${N(d.watchers)}</b><small>مسوّقة تنتظر التنبيه</small></span><span><b>${N(d.waiting_orders)}</b><small>طلب بانتظار التوريد${d.waiting_units?' · '+counted(d.waiting_units,'قطعة'):''}</small></span><span><b>${N(d.open_inquiries)}</b><small>استعلام مفتوح</small></span></div>
  ${(d.watchers_by_province||[]).length?`<ul class="av-demand-bars">${d.watchers_by_province.map(x=>`<li><span>${E(x.name)}</span><span class="av-bar"><i style="transform:scaleX(${(Number(x.marketers)||0)/max})"></i></span><b>${N(x.marketers)}</b></li>`).join('')}</ul>`:''}
  ${Number(d.open_inquiries)?button('الرد على الاستعلامات','avail-inquiries','','secondary','chat-circle'):''}</section>`;
}
const eventSummary=e=>{const a=e.after||{},b=e.before;const part=x=>(x.mode==='auto'?'تلقائي':stateName(x.state))+(x.state==='provinces'&&x.provinces?.length?' ('+x.provinces.map(p=>p.name).join('، ')+')':'');return b?part(b)+' ← '+part(a):part(a);};
function historyBlock(m){
 const ev=m.info?.events||[];
 return `<details class="av-block av-history"><summary><h3>${icon('clock-counter-clockwise')} سجل القرار</h3><b class="count-label">${N(ev.length)}</b></summary>${ev.length?`<ol>${ev.map(e=>`<li><b>${E(eventSummary(e))}</b><small>${E(e.actor||'الإدارة')} · ${E(date(e.at))}</small>${e.after?.internal_note?`<p>${E(e.after.internal_note)}</p>`:''}</li>`).join('')}</ol>`:'<p class="muted">لم يُسجَّل قرار بعد؛ المنتج يتبع المخزون تلقائيًا.</p>'}</details>`;
}
function statusBlock(m){
 const l=m.info?.label;if(!l)return '';
 const dec=m.info.decision;
 return `<div class="av-now"><span class="av-label ${toneOf(l)}"><i></i><span>${E(labelText(l))}</span></span><small>المنشور الآن · ${l.mode==='manual'?'قرار يدوي':'يتبع المخزون'}${dec.decided_at?' · '+E(date(dec.decided_at)):''}</small></div>`;
}
function footer(m,ro){
 if(ro)return `<footer class="sheet-footer av-footer"><p class="av-ro">${icon('eye')} قراءة فقط: لا يمكن حفظ قرار التوفّر من هذا الحساب.</p></footer>`;
 if(m.conflict)return `<footer class="sheet-footer av-footer"><div class="av-conflict" role="alert">${icon('warning-circle')}<span>حُفظ قرار أحدث لهذا المنتج من حساب آخر. يلزم تحميل أحدث نسخة ثم إعادة تعديلك.</span></div>${button('تحميل أحدث نسخة','avail-reload','','primary','arrows-clockwise')}</footer>`;
 return `<footer class="sheet-footer av-footer"><p class="av-save-state" role="status" aria-live="polite">${m.saved?`<span class="av-saved">${icon('check-circle')}حُفظ ونُشر للمسوّقات</span>`:m.error?`<span class="av-save-error">${E(m.error)}</span>`:m.changed?'تعديلات غير محفوظة':''}</p>
  <button type="submit" class="button primary av-save" ${m.saving?'disabled aria-busy="true"':''}>${m.saving?`<svg class="av-draw" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Zm0 0 7-7"/></svg><span>جارٍ الحفظ…</span>`:`${icon('check')}<span>حفظ ونشر</span>`}</button></footer>`;
}

/** The whole sheet (first paint); later changes repaint one slot at a time. */
export function availabilitySheet(m,ctx){
 const ro=!ctx.canEdit||m.info?.can_edit===false;
 if(m.loadError)return `<header class="sheet-head" role="presentation"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">إدارة توفّر المنتج</h2><p>${E(m.name||'')}</p></div>${button('إغلاق','close','','icon-button','x')}</header>
  <div class="sheet-body"><div class="av-scan-failed" role="alert"><span class="round-icon red">${icon('warning-circle')}</span><div><b>تعذّرت قراءة قرار التوفّر</b><p>${E(m.loadError)}</p></div>${button('إعادة المحاولة','avail-reload','','secondary','arrows-clockwise')}</div></div>`;
 if(!m.info)return `<header class="sheet-head" role="presentation"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">إدارة توفّر المنتج</h2><p>${E(m.name||'')}</p></div>${button('إغلاق','close','','icon-button','x')}</header><div class="sheet-body av-body">${skeleton()}</div>`;
 return `<form class="av-sheet" data-av-form novalidate><header class="sheet-head" role="presentation"><div><span class="eyebrow">NATURECARE · التوفّر</span><h2 id="sheet-title">${E(m.info.name||m.name||'')}</h2><p>إدارة توفّر المنتج</p></div>${button('إغلاق','close','','icon-button','x')}</header>
  <div class="sheet-body av-body">
   <div data-av-slot="now">${statusBlock(m)}</div>
   <div data-av-slot="choose">${stateCards(m,ro)}</div>
   <div data-av-slot="scan">${scanBlock(m,ro)}</div>
   <div data-av-slot="suggest">${suggestionBlock(m,ro)}</div>
   <div data-av-slot="editor">${editorBlock(m,ro,ctx.provinces)}</div>
   <div data-av-slot="preview">${previewBlock(m,ctx.product,ctx.provinces)}</div>
   <div data-av-slot="demand">${demandBlock(m)}</div>
   <div data-av-slot="history">${historyBlock(m)}</div>
  </div><div data-av-slot="footer">${footer(m,ro)}</div></form>`;
}
const SLOTS={now:statusBlock,choose:(m,ro)=>stateCards(m,ro),scan:(m,ro)=>scanBlock(m,ro),suggest:(m,ro)=>suggestionBlock(m,ro),editor:(m,ro,c)=>editorBlock(m,ro,c.provinces),
 preview:(m,ro,c)=>previewBlock(m,c.product,c.provinces),demand:demandBlock,history:historyBlock,footer:(m,ro)=>footer(m,ro)};

/**
 * The sheet's behaviour. host: {state, backend, sheet, openRecord(html,record), closeSheet(), notify(text), verifyAccess(),
 * canEdit(), session(), isBusy(), setBusy(v), setDirty(v), product(id), provinces(), saved(id,result), inquiries()}.
 */
export function availabilityController(host){
 const {backend,sheet}=host;let m=null,scanRead=0;
 const ctx=()=>({canEdit:host.canEdit(),product:m&&host.product(m.id),provinces:host.provinces()});
 const ro=()=>{const c=ctx();return !c.canEdit||m?.info?.can_edit===false;};
 const live=()=>m&&sheet.open&&sheet.querySelector('[data-av-form],.av-body')&&sheet.dataset.avProduct===m.id;
 function paint(...slots){
  if(!live())return;const c=ctx(),r=ro(),form=sheet.querySelector('[data-av-form]');
  if(!form){sheet.innerHTML=availabilitySheet(m,c);sheet.dataset.avProduct=m.id;return;}
  const active=document.activeElement,key=active?.dataset?.avKey||(active?.name&&active.closest('[data-av-slot]')?'name:'+active.name+':'+(active.type==='radio'||active.type==='checkbox'?active.value:''):''),caret=active?.selectionStart;
  for(const s of slots){const el=form.querySelector(`[data-av-slot="${s}"]`);if(el)el.innerHTML=SLOTS[s](m,r,c);}
  if(key&&!form.contains(active)){
   const next=key.startsWith('name:')?form.querySelector(`[name="${CSS.escape(key.split(':')[1])}"]${key.split(':')[2]?`[value="${CSS.escape(key.split(':')[2])}"]`:''}`):form.querySelector(`[data-av-key="${key}"]`);
   next?.focus({preventScroll:true});if(caret!=null)try{next.setSelectionRange(caret,caret);}catch{}
  }
 }
 const touched=()=>{m.changed=true;m.saved=false;m.error='';host.setDirty(true);};
 async function load(id,name){
  const session=host.session();
  m={id,name,info:null,scan:null,scanState:'idle',scanError:'',draft:null,saving:false,saved:false,changed:false,conflict:false,error:'',loadError:''};
  host.openRecord(availabilitySheet(m,ctx()),{kind:'availability',id});sheet.dataset.avProduct=id;sheet.classList.add('av-open');
  try{
   const info=await backend.productAvailability(id);
   if(session!==host.session()||m?.id!==id)return;
   m.info=info;m.draft=draftOf(info.decision);
  }catch(e){if(m?.id===id)m.loadError=arabicError(e,'تعذّر الاتصال.');}
  if(!live())return;sheet.innerHTML=availabilitySheet(m,ctx());
  // A decision already «نفد المخزون» shows its warehouses straight away.
  if(m.info&&m.draft.mode==='manual'&&m.draft.state==='out')void scan();
 }
 async function scan(){
  if(!m)return;const id=m.id,read=++scanRead;
  m.scanState='loading';paint('scan','suggest');
  try{const r=await backend.productStockScan(id);if(read!==scanRead||m?.id!==id)return;m.scan=r;m.scanState='ready';}
  catch(e){if(read!==scanRead||m?.id!==id)return;m.scanState='error';m.scanError=e.message||'';}
  paint('scan','suggest','editor','preview');
 }
 function setState(state){
  m.draft.state=state;m.draft.mode='manual';touched();
  paint('choose','suggest','editor','preview','footer');
  if(state==='out'&&m.scanState!=='loading')void scan();
 }
 function typeahead(input){
  const list=sheet.querySelector('#av-prov-list');if(!list)return;
  const q=input.value.trim(),chosen=new Set(m.draft.provinces),all=[...provinceNames(m,host.provinces()).entries()].filter(([id])=>!chosen.has(id));
  const hits=all.filter(([,n])=>matches(q,n)).slice(0,8);
  list.innerHTML=hits.length?hits.map(([id,n],i)=>`<button type="button" role="option" class="av-prov-option" data-action="avail-prov-add" data-value="${E(id)}" aria-selected="${i===0}" id="av-opt-${E(id)}">${icon('map-pin')}<span>${E(n)}</span></button>`).join(''):`<p class="muted">${q?'لا محافظة بهذا الاسم.':'كل المحافظات مختارة.'}</p>`;
  list.hidden=false;input.setAttribute('aria-expanded','true');
 }
 function addProvince(id){
  if(!id||m.draft.provinces.includes(id))return;m.draft.provinces=[...m.draft.provinces,id];touched();
  paint('editor','preview','footer');
  sheet.querySelector(`[data-chip="${CSS.escape(id)}"]`)?.classList.add('entering');
  const input=sheet.querySelector('[data-av-typeahead]');input?.focus({preventScroll:true});
 }
 async function removeProvince(id){
  const chip=sheet.querySelector(`[data-chip="${CSS.escape(id)}"]`);
  if(chip&&!matchMedia('(prefers-reduced-motion:reduce)').matches&&document.documentElement.dataset.motion!=='reduced'){chip.classList.add('leaving');await new Promise(r=>setTimeout(r,160));}
  m.draft.provinces=m.draft.provinces.filter(p=>p!==id);delete m.draft.scope[id];touched();paint('editor','preview','footer');
  sheet.querySelector('[data-av-typeahead]')?.focus({preventScroll:true});
 }
 function suggest(kind){
  const s=m.scan?.suggestion;if(!s)return;
  if(kind==='out'){m.draft={...m.draft,mode:'manual',state:'out'};touched();paint('choose','suggest','editor','preview','footer');return;}
  const ids=(s.provinces||[]).map(p=>p.id),areas=[],scope={};
  for(const p of s.provinces||[])if(p.areas?.length){scope[p.id]='areas';areas.push(...p.areas.map(a=>a.id));}
  m.draft={...m.draft,mode:'manual',state:s.state,provinces:ids,areas,scope,label_text:kind==='apply'?'':m.draft.label_text};
  touched();paint('choose','suggest','editor','preview','footer');
  if(kind==='edit')requestAnimationFrame(()=>{const ed=sheet.querySelector('#av-editor');ed?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});(sheet.querySelector('[data-av-typeahead]')||sheet.querySelector('[name="av_label"]'))?.focus({preventScroll:true});});
 }
 function group(value){
  const [pid,wid]=value.split(':'),w=m.scan?.provinces?.find(p=>p.id===pid)?.warehouses?.find(x=>x.id===wid);if(!w)return;
  const ids=(w.areas||[]).map(a=>a.id),all=ids.every(a=>m.draft.areas.includes(a));
  m.draft.areas=all?m.draft.areas.filter(a=>!ids.includes(a)):[...new Set([...m.draft.areas,...ids])];touched();paint('editor','preview','footer');
  sheet.querySelector(`[data-action="avail-group"][data-value="${CSS.escape(value)}"]`)?.focus({preventScroll:true});
 }
 async function save(){
  if(!m?.info||m.saving||ro())return;
  const problem=draftProblem(m);
  if(problem){const el=sheet.querySelector(`[data-av-error="${problem[0]}"]`);if(el){el.textContent=problem[1];el.scrollIntoView({block:'center'});}else{m.error=problem[1];paint('footer');}return;}
  m.saving=true;m.error='';m.saved=false;host.setBusy(true);paint('footer');
  const id=m.id;
  try{
   if(!await host.verifyAccess()||m?.id!==id)return;
   const r=await backend.saveProductAvailability(id,Number(m.info.decision.revision)||0,draftPayload(m));
   if(m?.id!==id)return;
   m.info=r;m.draft=draftOf(r.decision);m.saved=true;m.changed=false;host.setDirty(false);host.saved(id,r);
   paint('now','choose','suggest','editor','preview','demand','history');
  }catch(e){
   if(m?.id!==id)return;
   if(/قرار أحدث/.test(e.message||''))m.conflict=true;else m.error=arabicError(e,'تعذّر حفظ القرار.');
  }finally{host.setBusy(false);if(m?.id===id){m.saving=false;paint('footer');}}
 }
 // Inputs inside the sheet: every change updates the draft and only the slots it affects.
 sheet.addEventListener('change',e=>{
  if(!m?.draft||!e.target.closest?.('[data-av-form]'))return;const t=e.target;
  if(t.name==='av_state')return setState(t.value);
  if(t.name==='av_auto'){m.draft.mode=t.checked?'auto':'manual';touched();paint('choose','suggest','editor','preview','footer');return;}
  if(t.name==='av_soon'){m.draft.soon_line=t.checked;touched();paint('preview','footer');return;}
  if(t.name==='av_visibility'){m.draft.blocked_visibility=t.value;touched();paint('preview','footer');return;}
  if(t.name?.startsWith('av_scope_')){m.draft.scope[t.name.slice(9)]=t.value;touched();paint('editor','preview','footer');if(t.value==='areas'&&!m.scan&&m.scanState!=='loading')void scan();return;}
  if(t.name==='av_area'){m.draft.areas=t.checked?[...new Set([...m.draft.areas,t.value])]:m.draft.areas.filter(a=>a!==t.value);touched();paint('editor','preview','footer');return;}
  if(t.name==='av_eta'){m.draft.eta_date=t.value;touched();paint('editor','preview','footer');}
 });
 sheet.addEventListener('input',e=>{
  if(!m?.draft||!e.target.closest?.('[data-av-form]'))return;const t=e.target;
  if(t.matches('[data-av-typeahead]'))return typeahead(t);
  if(t.name==='av_label'){m.draft.label_text=t.value;touched();paint('preview','footer');return;}
  if(t.name==='av_note'){m.draft.internal_note=t.value;touched();paint('footer');return;}
  if(t.name==='eta_source'){m.draft.eta_source=t.value;const el=sheet.querySelector('[data-av-error="eta_source"]');if(el)el.textContent='';touched();paint('preview','footer');}
 });
 sheet.addEventListener('focusin',e=>{if(e.target.matches?.('[data-av-typeahead]'))typeahead(e.target);});
 sheet.addEventListener('keydown',e=>{
  const t=e.target;if(!t.matches?.('[data-av-typeahead]'))return;
  const opts=[...sheet.querySelectorAll('.av-prov-option')],i=opts.findIndex(o=>o.getAttribute('aria-selected')==='true');
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const n=opts[(i+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length];opts.forEach(o=>o.setAttribute('aria-selected',String(o===n)));if(n)t.setAttribute('aria-activedescendant',n.id);}
  else if(e.key==='Enter'){e.preventDefault();const pick=opts[Math.max(0,i)];if(pick)addProvince(pick.dataset.value);}
  else if(e.key==='Escape'&&!sheet.querySelector('#av-prov-list')?.hidden){e.preventDefault();e.stopPropagation();sheet.querySelector('#av-prov-list').hidden=true;t.setAttribute('aria-expanded','false');}
 });
 sheet.addEventListener('focusout',e=>{if(!e.target.matches?.('[data-av-typeahead]'))return;setTimeout(()=>{const list=sheet.querySelector('#av-prov-list');if(list&&!list.contains(document.activeElement)&&document.activeElement!==e.target){list.hidden=true;e.target.setAttribute('aria-expanded','false');}},120);});
 sheet.addEventListener('submit',e=>{if(!e.target.matches?.('[data-av-form]'))return;e.preventDefault();void save();});
 sheet.addEventListener('close',()=>{delete sheet.dataset.avProduct;sheet.classList.remove('av-open');scanRead++;m=null;});
 return {
  open:(id,name)=>load(id,name),
  click(a,v){
   if(a==='avail-open')return load(v,host.product(v)?.name||'');
   if(!m)return;
   if(a==='avail-scan'||a==='avail-retry')return scan();
   if(a==='avail-reload')return load(m.id,m.name);
   if(a==='avail-prov-add')return addProvince(v);
   if(a==='avail-prov-remove')return removeProvince(v);
   if(a==='avail-suggest')return suggest(v);
   if(a==='avail-group')return group(v);
   if(a==='avail-inquiries'){host.setDirty(false);return host.inquiries(m.id);}
  },
  current:()=>m?.id||null,
 };
}

// ---- «استعلامات التوفّر»: what marketers asked when a product was unavailable (owner's decision 9.2) ----
// Grouped by product and governorate, so one reply answers every marketer who asked the same thing. Three ready replies,
// editable before sending; «متوفر، أرسلي طلبك» opens the product for her and checks it again.
export const REPLIES=[['not_before','لن يتاح قبل…','للأسف لن يتاح قبل [مدة]','clock-counter-clockwise'],['within','سيتوفر خلال…','سيتوفر خلال [مدة]','calendar-blank'],['available','متوفر الآن','متوفر، أرسلي طلبك','check-circle']];
export const blankInquiries=()=>({list:null,loading:false,error:'',product:'',drafts:{},sending:null,sent:{}});
const inqKey=q=>q.product_id+':'+q.province_id;
export function inquiryGroups(list,product=''){
 const map=new Map();
 for(const q of list||[]){if(q.status!=='open'||(product&&q.product_id!==product))continue;const k=inqKey(q);if(!map.has(k))map.set(k,{key:k,product_id:q.product_id,product_name:q.product_name,province_name:q.province_name,items:[]});map.get(k).items.push(q);}
 return [...map.values()].sort((a,b)=>b.items.length-a.items.length||String(a.items[0].created_at).localeCompare(String(b.items[0].created_at)));
}
export const replyText=(kind,period)=>{const t=REPLIES.find(r=>r[0]===kind)?.[2]||'';return t.replace('[مدة]',period?.trim()||'[مدة]');};
export function inquiriesWorkspace(iq,canEdit){
 if(iq.error&&!iq.list)return `<p class="form-error padded" role="alert">${E(iq.error)} ${button('إعادة المحاولة','inq-refresh','','text')}</p>`;
 if(!iq.list)return `<div class="wsup-skeleton" role="status" aria-label="جارٍ تحميل الاستعلامات">${'<span></span>'.repeat(3)}</div>`;
 const groups=inquiryGroups(iq.list,iq.product);tasksLeft('inquiries',iq.product?null:groups.length);
 const filter=iq.product?`<p class="inq-filter">${icon('leaf')} استعلامات منتج واحد ${button('عرض كل الاستعلامات','inq-all','','text','x')}</p>`:'';
 if(!groups.length)return filter+`<div class="empty"><span class="empty-icon">${iq.product?icon('chat-circle'):emptyMark(queueMark('inquiries','chat-circle'))}</span><h2>لا استعلامات مفتوحة</h2><p>حين تضغط مسوّقة «نبّهيني عند التوفّر» على منتج غير متاح، يصل استعلامها هنا لتردي عليه.</p></div>`;
 return filter+`<div class="inq-list"${resultOf(groups.reduce((n,g)=>n+g.items.length,0),'استعلام')}>${groups.map((g,gi)=>{
  const d=iq.drafts[g.key]||{kind:'within',period:'',text:replyText('within',''),ids:g.items.map(q=>q.id)},busy=iq.sending===g.key;
  return `<article class="inq-group" style="--i:${Math.min(gi,8)}" data-inq-group="${E(g.key)}"><header class="inq-head"><span class="round-icon amber">${icon('chat-circle')}</span><div class="grow"><h3>${E(g.product_name)} · ${E(g.province_name)}</h3><p>${N(g.items.length)} ${g.items.length===1?'مسوّقة تسأل':'مسوّقات يسألن'} · الأقدم ${E(date(g.items[0].created_at))}</p></div>${button('إدارة التوفّر','avail-open',g.product_id,'text','sliders-horizontal')}</header>
   <ul class="inq-people">${g.items.map(q=>`<li><label><input type="checkbox" data-inq-pick="${E(q.id)}"${d.ids.includes(q.id)?' checked':''}${canEdit?'':' disabled'}><span><b>${E(q.marketer||'—')}</b><small>${E([q.area_name,'× '+N(q.qty),date(q.created_at)].filter(Boolean).join(' · '))}</small></span></label></li>`).join('')}</ul>
   ${canEdit?`<div class="inq-reply"><div class="inq-presets" role="radiogroup" aria-label="نوع الرد">${REPLIES.map(([k,l,,i])=>`<label class="inq-preset${d.kind===k?' chosen':''}"><input type="radio" name="inq-kind-${E(g.key)}" value="${k}" data-inq-kind${d.kind===k?' checked':''}>${icon(i)}<span>${E(l)}</span></label>`).join('')}</div>
    ${d.kind!=='available'?`<label class="field compact inq-period"><span>المدة</span><input data-inq-period value="${E(d.period)}" placeholder="مثل: أسبوعين" maxlength="40"></label>`:''}
    <label class="field wide"><span>نص الرد (يصل للمسوّقة إشعارًا)</span><textarea data-inq-text rows="2" maxlength="300">${E(d.text)}</textarea></label>
    <p class="form-error" data-inq-error role="alert"></p>
    <div class="inq-send"><small>يصل الرد إلى ${N(d.ids.length)} من ${counted(g.items.length,'مسوّقة','',{after:true})}</small><button type="button" class="button primary" data-action="inq-send" data-value="${E(g.key)}"${busy||!d.ids.length?' disabled':''}${busy?' aria-busy="true"':''}>${icon('check')}<span>${busy?'جارٍ الإرسال…':d.ids.length>1?'إرسال الرد للجميع':'إرسال الرد'}</span></button></div></div>`:''}</article>`;}).join('')}</div>`;
}

/** host: {state, backend, render(), notify(), verifyAccess(), setBusy(v), homeChanged()}; state.inquiries holds the list. */
export function inquiriesController(host){
 const {state,backend}=host;let read=0;
 const iq=()=>state.inquiries;
 // Replies that were written and not sent wait in the page: only closing the page loses them.
 const written=()=>Object.values(iq().drafts).some(d=>d.edited||d.period);
 const draft=key=>{const q=iq(),g=inquiryGroups(q.list).find(x=>x.key===key);if(!g)return null;return q.drafts[key]||(q.drafts[key]={kind:'within',period:'',text:replyText('within',''),ids:g.items.map(x=>x.id),edited:false});};
 async function load(shared){
  const q=iq(),r=++read;q.loading=true;q.error='';
  try{const list=await (shared??backend.availabilityInquiries('open'));if(r!==read)return;q.list=list;state.data.inquiriesOpen=list.length;}
  catch(e){if(r===read)q.error=arabicError(e,'تعذّر التحميل.');}
  finally{if(r===read){q.loading=false;host.render();host.homeChanged();}}
 }
 function event(t){
  const box=t.closest?.('[data-inq-group]');if(!box)return false;const key=box.dataset.inqGroup,d=draft(key);if(!d)return true;
  const refocus=sel=>document.querySelector(`[data-inq-group="${CSS.escape(key)}"] ${sel}`)?.focus({preventScroll:true});
  if(t.matches('[data-inq-kind]')){d.kind=t.value;if(!d.edited)d.text=replyText(d.kind,d.period);host.render();refocus(`[data-inq-kind][value="${t.value}"]`);return true;}
  if(t.matches('[data-inq-period]')){d.period=t.value;if(!d.edited){d.text=replyText(d.kind,d.period);const ta=box.querySelector('[data-inq-text]');if(ta)ta.value=d.text;}return true;}
  if(t.matches('[data-inq-text]')){d.text=t.value;d.edited=true;return true;}
  if(t.matches('[data-inq-pick]')){d.ids=t.checked?[...new Set([...d.ids,t.dataset.inqPick])]:d.ids.filter(x=>x!==t.dataset.inqPick);host.render();refocus(`[data-inq-pick="${CSS.escape(t.dataset.inqPick)}"]`);return true;}
  return true;
 }
 async function send(key){
  const q=iq(),d=draft(key);if(!d||q.sending)return;
  const box=document.querySelector(`[data-inq-group="${CSS.escape(key)}"]`),error=box?.querySelector('[data-inq-error]');
  const text=d.text.trim();
  if(text.includes('[مدة]')){if(error)error.textContent='يلزم كتابة المدة بدل [مدة] قبل الإرسال.';return;}
  if(text.length<2){if(error)error.textContent='يلزم كتابة نص الرد.';return;}
  q.sending=key;host.setBusy(true);host.render();
  try{if(!await host.verifyAccess())return;const n=await backend.answerAvailabilityInquiry(d.ids,d.kind,text);delete q.drafts[key];host.notify(n>1?`أُرسل الرد إلى ${counted(n,'مسوّقة','',{after:true})}.`:'أُرسل الرد إلى المسوّقة.');}
  catch(e){q.sending=null;host.render();const el=document.querySelector(`[data-inq-group="${CSS.escape(key)}"] [data-inq-error]`);if(el)el.textContent=arabicError(e,'تعذّر الإرسال.');return;}
  finally{host.setBusy(false);}
  q.sending=null;await load();
 }
 return {load,event,send,draft:written,reset(){read++;}};
}
