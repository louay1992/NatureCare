// «طلبات انتظار المنتجات» (owner's decisions 9.5, 9.6 and 10, docs/product-availability-plan.ar.md). What the marketers'
// waiting orders need, gathered by the server (admin_wait_supply_drafts) per destination captain:
// - «المحافظات (شحن)»: a ready transfer draft from the main warehouse for each captain warehouse. Review the products, the
//   orders behind each quantity and their age, edit the quantities, then create the real transfer (stock_transfer_action
//   create, the same request-id rule as console-transfers.js), share it on WhatsApp or print a clear Arabic PDF for the
//   shipping officer.
// - «دمشق وريفها (توريد مباشر)»: a pickup list for each captain: collect from the main warehouse, or take it from captain X
//   (with his phone), or hand the order to him. PDF and WhatsApp for the captain.
// - «إعدادات الانتظار»: the two wait fields with their real meaning, the direct-supply hours and governorates and the
//   owner's gate switch (admin_availability_settings / admin_save_availability_settings).
// Kept visibly apart from the captains' own supply requests (console-supply.js): another badge and source label.
import {arabicError} from './console-errors.js';
import {showFieldErrors,tellForm,working} from './console-feedback.js';
import {escapeHTML as E,number as N,longDate,longDateTime,span,counted} from './console-model.js';
import {icon,button,badge,empty,panelHead} from './console-views.js';
import {onPhone,phoneTools} from './console-phone-lists.js';
import {localPhone} from './mobile-number.js';

export const WAIT_ROUTE='wait-supply';
export const blankWaitSupply=()=>({tab:'shipping',groups:null,loading:false,error:'',settings:null,settingsLoading:false,settingsError:'',
 open:null,qty:{},transfers:{},created:{},creating:null,notice:'',gateWarn:false});
const TABS=[['shipping','المحافظات (شحن)','truck'],['direct','دمشق وريفها (توريد مباشر)','map-pin'],['settings','إعدادات الانتظار','sliders-horizontal']];
export const groupKey=g=>g.route+':'+g.warehouse_id;
const ageText=v=>{if(!v)return '';const h=Math.max(0,(Date.now()-new Date(v).getTime())/36e5);return h<1?'أقل من ساعة':h<24?span(Math.floor(h),'ساعة'):span(Math.floor(h/24),'يوم');};
const ageTone=v=>{const h=(Date.now()-new Date(v).getTime())/36e5;return h>=72?'red':h>=24?'amber':'blue';};
const orderNos=g=>[...new Set(g.items.flatMap(i=>(i.orders||[]).map(o=>o.order_no)))];
const pieces=g=>g.items.reduce((a,i)=>a+Number(i.qty||0),0);
const sourceTag=()=>'<span class="wsup-source">'+icon('basket')+'<span>من طلبات المسوّقات بانتظار التوريد</span></span>';
const intl=p=>{const l=localPhone(p||'');return /^09\d{8}$/.test(l)?'963'+l.slice(1):'';};
const pickupWord=i=>i.route==='direct_peer'?(i.source_captain?'يأخذ من الكابتن '+i.source_captain.name:'عند كابتن آخر في المنطقة'):'يستلم من المستودع الرئيسي';
export const shipQty=(st,g,i)=>{const v=st.qty[groupKey(g)]?.[i.product_id];return v==null?Number(i.qty)||0:v;};

// ---- The page ----
function groupCard(st,g,i){
 const key=groupKey(g),done=st.created[key];
 return `<button type="button" class="record-card pl-card wsup-card" style="--i:${Math.min(i,8)}" data-action="wsup-open" data-value="${E(key)}" data-wsup-row="${E(key)}">
  <span class="record-card-top"><span class="record-card-title">${E(g.captain_name||'—')}</span>${done?badge('أُنشئت مسودة مناقلة','green'):badge('منذ '+ageText(g.oldest),ageTone(g.oldest))}</span>
  <span class="record-card-meta">${E([g.province_name,g.warehouse_name].filter(Boolean).join(' · '))}</span>
  <span class="record-card-meta is-short">${g.items.slice(0,2).map(x=>`<bdi>${E(x.name)}</bdi> <b>× ${N(g.route==='shipping'?shipQty(st,g,x):x.waiting)}</b>`).join(' · ')}${g.items.length>2?` · +${N(g.items.length-2)}`:''}</span>
  <span class="record-card-foot"><small>${counted(orderNos(g).length,'طلب')} · ${counted(g.items.length,'منتج')}</small></span></button>`;
}
function groupTable(st,list){
 return `<div class="table-scroll"><table class="ops-table wsup-table"><thead><tr><th>${list[0]?.route==='shipping'?'الوجهة والكابتن':'الكابتن'}</th><th>المحافظة</th><th>المنتجات</th><th>الطلبات</th><th>أقدم انتظار</th><th>الحالة</th></tr></thead><tbody>
  ${list.map(g=>{const key=groupKey(g),done=st.created[key];return `<tr data-wsup-row="${E(key)}"><td><button type="button" class="button text" data-action="wsup-open" data-value="${E(key)}"><b>${E(g.captain_name||'—')}</b></button><small class="creq-kind-line">${E(g.warehouse_name||'')}</small></td>
   <td>${E(g.province_name||'—')}</td><td>${counted(g.items.length,'منتج')}<small class="creq-kind-line">${g.route==='shipping'?counted(g.items.reduce((a,x)=>a+shipQty(st,g,x),0),'قطعة')+' للشحن':counted(g.items.reduce((a,x)=>a+Number(x.waiting||0),0),'قطعة')+' للاستلام'}</small></td>
   <td>${N(orderNos(g).length)}</td><td>${badge(ageText(g.oldest),ageTone(g.oldest))}</td><td>${done?badge('أُنشئت مسودة مناقلة','green'):g.route==='shipping'?badge('مسودة جاهزة','amber'):badge('قائمة استلام','blue')}</td></tr>`;}).join('')}</tbody></table></div>`;
}
function settingsPanel(st,canEdit){
 const x=st.settings;
 if(st.settingsError&&!x)return `<div class="inventory-status" role="alert"><p>${E(st.settingsError)}</p>${button('إعادة المحاولة','wsup-refresh','settings')}</div>`;
 if(!x)return '<p class="padded" role="status">جارٍ قراءة إعدادات الانتظار…</p>';
 const chosen=new Set((x.direct_supply_provinces||[]).map(p=>p.id));
 return `<form id="wsup-settings-form" data-unsaved class="wsup-settings" novalidate><fieldset ${canEdit?'':'disabled'}>
  <div class="wsup-set-grid">
   <label class="wsup-set-field"><span class="wsup-set-label"><b>ما تراه المسوّقة عند اختيار الانتظار (أيام)</b><small>«يتوفر خلال [N] أيام» عند تأكيد طلب بانتظار التوريد في المحافظات.</small></span><input type="number" name="stock_lead_days" min="1" max="60" step="1" inputmode="numeric" required value="${E(x.stock_lead_days)}"></label>
   <label class="wsup-set-field"><span class="wsup-set-label"><b>استلام الكابتن بعد تأكيد مسؤول الشحن (ساعات)</b><small>بعد إرسال المناقلة تتغير حالة الطلب إلى «في الطريق، خلال [H] ساعة» ويصل المسوّقة إشعار.</small></span><input type="number" name="stock_transit_hours" min="1" max="720" step="1" inputmode="numeric" required value="${E(x.stock_transit_hours)}"></label>
   <label class="wsup-set-field"><span class="wsup-set-label"><b>التوريد المباشر في دمشق وريفها (ساعات)</b><small>«غير متوفر حاليًا عند كابتن المنطقة، يتوفر خلال [H] ساعة»؛ الكابتن يستلم من الرئيسي أو من كابتن آخر.</small></span><input type="number" name="direct_supply_hours" min="1" max="720" step="1" inputmode="numeric" required value="${E(x.direct_supply_hours)}"></label>
  </div>
  <fieldset class="wsup-provinces"><legend>محافظات التوريد المباشر</legend><p class="muted">بلا شحن: يستلم الكابتن النقص من المستودع الرئيسي أو من كابتن آخر في المحافظة نفسها.</p>
   <div class="wsup-prov-grid">${(x.provinces||[]).map(p=>`<label class="wsup-prov"><input type="checkbox" name="direct_supply_provinces" value="${E(p.id)}"${chosen.has(p.id)?' checked':''}><span>${E(p.name)}</span></label>`).join('')}</div></fieldset>
  <div class="wsup-gate${x.availability_gate?'':' off'}"><label class="av-switch"><input type="checkbox" name="availability_gate" role="switch"${x.availability_gate?' checked':''}><span class="av-track" aria-hidden="true"></span><span><b>تفعيل التحقق من التوفّر عند الإرسال</b><small>يرفض الخادم أي طلب لا يغطيه المخزون أو التوريد، ويعرض السبب للمسوّقة بجانب المنتج.</small></span></label>
   <p class="wsup-gate-warn" data-wsup-gate-warn role="alert"${x.availability_gate&&!st.gateWarn?' hidden':''}>${icon('warning-circle')} عند الإيقاف تُقبل الطلبات حتى لو لم يتوفر المنتج في المحافظة، ولا يُطلب من المسوّقة الموافقة على الانتظار. تبقى الوسوم والتنبيهات تعمل. يلزم استخدامه للطوارئ فقط.</p></div>
  <p class="form-error" data-wsup-settings-error role="alert"></p>
  ${canEdit?`<div class="wsup-settings-foot"><button type="submit" class="button primary">${icon('check')}<span>حفظ إعدادات الانتظار</span></button></div>`:''}</fieldset></form>`;
}
export function waitSupplyPage(s){
 const st=s.waitSupply||blankWaitSupply(),groups=st.groups,tab=st.tab;
 const counts={shipping:groups?groups.filter(g=>g.route==='shipping').length:null,direct:groups?groups.filter(g=>g.route==='direct').length:null};
 const tabs=`<nav class="segmented compact-tabs wsup-tabs" role="tablist" aria-label="طلبات انتظار المنتجات">${TABS.map(([k,l,i])=>`<button type="button" role="tab" aria-selected="${tab===k}" class="button ${tab===k?'selected':'plain'}" data-action="wsup-tab" data-value="${k}">${icon(i)}<span>${E(l)}</span>${counts[k]!=null?` <b class="tab-count">${N(counts[k])}</b>`:''}</button>`).join('')}</nav>`;
 const canEdit=!s.scoped||s.permissions?.get('stock')==='write';
 let body;
 if(tab==='settings')body=settingsPanel(st,canEdit);
 else if(st.error&&!groups)body=`<div class="inventory-status" role="alert"><p>${E(st.error)}</p>${button('إعادة المحاولة','wsup-refresh')}</div>`;
 else if(!groups)body=`<div class="wsup-skeleton" role="status" aria-label="جارٍ تجميع طلبات الانتظار">${'<span></span>'.repeat(4)}</div>`;
 else{
  const list=groups.filter(g=>g.route===tab);
  body=!list.length?empty(tab==='shipping'?'لا طلبات انتظار للشحن':'لا قوائم استلام في دمشق وريفها',tab==='shipping'?'حين تؤكد مسوّقة طلبًا بانتظار التوريد في محافظة، يظهر هنا في مسودة مناقلة لكابتن الوجهة.':'حين ينقص منتج عند كابتن في دمشق أو ريفها، يظهر هنا ما يستلمه من الرئيسي أو من كابتن آخر.','','','check-circle')
   :`<div class="wsup-list-cards">${list.map((g,i)=>groupCard(st,g,i)).join('')}</div><div class="wsup-list-table">${groupTable(st,list)}</div>`;
 }
 const caption=tab==='shipping'?'مسودة مناقلة جاهزة لكل كابتن وجهة، من طلبات المسوّقات التي تنتظر التوريد. تختلف عن «طلبات التوريد» التي يرسلها الكابتن بنفسه.'
  :tab==='direct'?'ما يستلمه كل كابتن في دمشق وريفها: من المستودع الرئيسي، أو من كابتن آخر لديه المنتج.':'المدد التي تراها المسوّقة والكابتن، ومحافظات التوريد المباشر، ومفتاح التحقق عند الإرسال.';
 return `<section class="panel ops-panel wsup-panel" aria-busy="${!!st.loading}">${onPhone()?`<h2 class="sr-only">طلبات انتظار المنتجات</h2>${phoneTools(tabs,tab==='settings'?'':button('تحديث','wsup-refresh','','icon-button','arrows-clockwise'))}
  <details class="page-about pl-note"><summary><span>${E(caption)}</span>${icon('caret-down')}</summary><div>${sourceTag()}${button('طلبات الكباتن أنفسهم','supply-open','requests','text','arrow-left')}</div></details>`
  :`${panelHead('طلبات انتظار المنتجات',caption,tab==='settings'?'':button('تحديث','wsup-refresh','','secondary','arrows-clockwise'))}
  <div class="wsup-distinct">${sourceTag()}<span class="muted">طلبات الكباتن أنفسهم في «المستودعات والمخزون ← التوريد».</span>${button('طلبات الكباتن','supply-open','requests','text','arrow-left')}</div>
  ${tabs}`}<div class="wsup-body">${body}</div></section>`;
}

// ---- One group, full screen on phones and beside the list on desktop ----
export function groupSheet(st,g,canEdit){
 const key=groupKey(g),ship=g.route==='shipping',done=st.created[key],busy=st.creating===key;
 const facts=`<dl class="transfer-facts wsup-facts">
  ${ship?`<div><dt>المصدر</dt><dd>${E(g.source_name||'المستودع الرئيسي')}</dd></div><div><dt>الوجهة</dt><dd>${E(g.warehouse_name)}</dd></div>`:`<div><dt>مستودع الكابتن</dt><dd>${E(g.warehouse_name)}</dd></div>`}
  <div><dt>الكابتن</dt><dd>${E(g.captain_name||'—')}${g.captain_phone?` · <a href="tel:${E(localPhone(g.captain_phone))}" dir="ltr">${E(localPhone(g.captain_phone))}</a>`:''}</dd></div>
  <div><dt>المحافظة</dt><dd>${E(g.province_name||'—')}</dd></div>
  <div class="wide"><dt>المناطق</dt><dd>${E((g.areas||[]).join('، ')||'—')}</dd></div>
  <div><dt>أقدم انتظار</dt><dd>${E(ageText(g.oldest))} ${badge(ship?'شحن':'توريد مباشر',ship?'amber':'blue')}</dd></div></dl>`;
 const orders=i=>`<details class="wsup-orders"><summary>${counted((i.orders||[]).length,'طلب')} وراء هذه الكمية</summary><ul>${(i.orders||[]).map(o=>`<li><bdi dir="ltr">#${E(o.order_no)}</bdi><span>${E(o.marketer||'—')}</span><b>× ${N(o.qty)}</b><small>منذ ${E(ageText(o.since))}</small></li>`).join('')}</ul></details>`;
 const lines=ship?`<div class="wsup-lines">${g.items.map(i=>`<article class="wsup-line"><div class="wsup-line-head"><b>${E(i.name)}</b><small dir="ltr">${E(i.barcode||'بلا باركود')}</small></div>
   <div class="wsup-line-nums"><span><small>ينتظر</small><b>${N(i.waiting)}</b></span><span><small>بالطريق</small><b>${N(i.covered)}</b></span>
   <label class="field compact"><span>للشحن</span><input type="number" min="0" max="10000" step="1" inputmode="numeric" data-wsup-qty="${E(i.product_id)}" value="${E(shipQty(st,g,i))}" ${canEdit&&!done?'':'disabled'} aria-label="${E('كمية الشحن · '+i.name)}"></label></div>${orders(i)}</article>`).join('')}</div>`
  :`<div class="wsup-lines">${g.items.map(i=>`<article class="wsup-line pickup ${i.route}"><div class="wsup-line-head"><b>${E(i.name)}</b><small dir="ltr">${E(i.barcode||'بلا باركود')}</small></div>
   <p class="wsup-pickup">${icon(i.route==='direct_peer'?'users-three':'warehouse')}<b>${E(pickupWord(i))}</b>${i.source_captain?.phone?` · <a href="tel:${E(localPhone(i.source_captain.phone))}" dir="ltr">${E(localPhone(i.source_captain.phone))}</a>`:''}<span class="wsup-pick-qty">× ${N(i.waiting)}</span></p>
   ${i.route==='direct_peer'&&i.source_captain?`<p class="wsup-reassign">${icon('info')} أو إسناد الطلب إلى الكابتن ${E(i.source_captain.name)} ليوصله من مخزونه.${canEdit?(i.orders||[]).map(o=>button('إسناد #'+o.order_no+' إلى '+i.source_captain.name,'wsup-assign',o.order_id+':'+i.source_captain.id,'text','arrow-left')).join(''):''}</p>`:''}${orders(i)}</article>`).join('')}</div>`;
 const head=`<header class="sheet-head"><div><span class="eyebrow">NATURECARE · انتظار المنتجات</span><h2 id="sheet-title">${E(ship?'مسودة مناقلة · '+(g.captain_name||''):'قائمة استلام · '+(g.captain_name||''))}</h2><p>${E(ship?'لمسؤول الشحن':'للكابتن')} · ${counted(orderNos(g).length,'طلب')}</p></div>${button('إغلاق','close','','icon-button','x')}</header>`;
 const notice=done?`<div class="wsup-done" role="status">${icon('check-circle')}<span>أُنشئت مسودة المناقلة. يلزم تجهيزها وإرسالها من «مناقلات المستودعات».</span>${button('فتح المناقلة','transfer-view',done,'text','arrow-left')}</div>`:'';
 const actions=`<footer class="sheet-footer wsup-footer">${button('واتساب','wsup-share',key,'secondary','chat-circle')}${button('تحميل PDF','wsup-pdf',key,'secondary','download-simple')}
  ${ship&&canEdit&&!done?`<button type="button" class="button primary" data-action="wsup-create" data-value="${E(key)}" ${busy?'disabled aria-busy="true"':''}>${icon('truck')}<span>${busy?'جارٍ الإنشاء…':'إنشاء المناقلة'}</span></button>`:''}</footer>`;
 return `${head}<div class="sheet-body wsup-sheet" data-wsup-group="${E(key)}">${sourceTag()}${notice}${facts}<p class="form-error" data-wsup-error role="alert"></p>${lines}</div>${actions}`;
}

// ---- Text and print for the shipping officer or the captain ----
export function shareText(st,g){
 const ship=g.route==='shipping',d=longDate(Date.now());
 const rows=g.items.map(i=>ship?`• ${i.name}${i.barcode?' ('+i.barcode+')':''}: ${N(shipQty(st,g,i))}`:`• ${i.name}${i.barcode?' ('+i.barcode+')':''} × ${N(i.waiting)} — ${pickupWord(i)}${i.source_captain?.phone?' '+localPhone(i.source_captain.phone):''}`);
 return [ship?'NatureCare · مسودة مناقلة انتظار':'NatureCare · قائمة استلام للكابتن',
  ship?`من: ${g.source_name||'المستودع الرئيسي'}`:'',`إلى: ${g.warehouse_name}`,`الكابتن: ${g.captain_name||'—'}${g.captain_phone?' · '+localPhone(g.captain_phone):''}`,
  `المحافظة: ${g.province_name||'—'}`,(g.areas||[]).length?`المناطق: ${g.areas.join('، ')}`:'','',...rows,'',`الطلبات: ${orderNos(g).map(n=>'#'+n).join('، ')}`,
  `التاريخ: ${d}`,`المرجع: ${refOf(g)}`].filter((x,i,a)=>x!==''||a[i-1]!=='').join('\n');
}
export const refOf=g=>'WS-'+String(g.warehouse_id||'').slice(0,8).toUpperCase()+'-'+new Date().toISOString().slice(0,10).replaceAll('-','');
export function shareLink(st,g){const phone=g.route==='direct'?intl(g.captain_phone):'';return 'https://wa.me/'+phone+'?text='+encodeURIComponent(shareText(st,g));}
export function printDocument(st,g){
 const ship=g.route==='shipping',when=longDateTime(Date.now());
 const rows=g.items.map((i,n)=>`<tr><td>${n+1}</td><td><b>${E(i.name)}</b></td><td dir="ltr" class="code">${E(i.barcode||'—')}</td><td class="num">${N(ship?shipQty(st,g,i):i.waiting)}</td>${ship?'':`<td>${E(pickupWord(i))}${i.source_captain?.phone?'<br><span dir="ltr">'+E(localPhone(i.source_captain.phone))+'</span>':''}</td>`}<td>${(i.orders||[]).map(o=>'#'+E(o.order_no)).join('، ')}</td></tr>`).join('');
 return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${E((ship?'مناقلة انتظار ':'قائمة استلام ')+(g.captain_name||'')+' '+refOf(g))}</title>
 <style>@font-face{font-family:NCArabic;src:url(/console-assets/arabic-regular.ttf)}@font-face{font-family:NCArabic;font-weight:700;src:url(/console-assets/arabic-bold.ttf)}
 @page{size:A4;margin:16mm}body{font:14px/1.7 NCArabic,sans-serif;color:#20372f;margin:0}header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #173f36;padding-bottom:10px;margin-bottom:16px}
 h1{font-size:22px;margin:0;color:#173f36}.brand{font-weight:700;color:#285b47;letter-spacing:.5px}.ref{font-size:12px;color:#6d7970;text-align:left}dl{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 16px;margin:0 0 16px;padding:12px;background:#f5f6f1;border-radius:8px}
 dt{font-size:11px;color:#6d7970}dd{margin:0;font-weight:700}.wide{grid-column:1/-1}table{width:100%;border-collapse:collapse;margin-top:8px}th{background:#173f36;color:#fff;font-weight:700;font-size:12px}th,td{padding:8px;border-bottom:1px solid #d9ded3;text-align:right;vertical-align:top}
 .num{font-size:18px;font-weight:700;text-align:center}.code{font-family:monospace;font-size:12px}footer{margin-top:28px;display:grid;grid-template-columns:1fr 1fr;gap:24px;font-size:12px}footer span{border-top:1px solid #20372f;padding-top:6px}</style></head>
 <body><header><div><div class="brand">NatureCare</div><h1>${ship?'مسودة مناقلة لطلبات الانتظار':'قائمة استلام للكابتن'}</h1></div><div class="ref">المرجع ${E(refOf(g))}<br>${E(when)}</div></header>
 <dl>${ship?`<div><dt>المصدر</dt><dd>${E(g.source_name||'المستودع الرئيسي')}</dd></div>`:''}<div><dt>${ship?'الوجهة':'مستودع الكابتن'}</dt><dd>${E(g.warehouse_name)}</dd></div><div><dt>الكابتن</dt><dd>${E(g.captain_name||'—')}</dd></div>
 <div><dt>موبايل الكابتن</dt><dd dir="ltr">${E(g.captain_phone?localPhone(g.captain_phone):'—')}</dd></div><div><dt>المحافظة</dt><dd>${E(g.province_name||'—')}</dd></div><div class="wide"><dt>المناطق</dt><dd>${E((g.areas||[]).join('، ')||'—')}</dd></div></dl>
 <table><thead><tr><th>#</th><th>المنتج</th><th>الباركود</th><th>${ship?'الكمية':'الكمية'}</th>${ship?'':'<th>من أين</th>'}<th>الطلبات</th></tr></thead><tbody>${rows}</tbody></table>
 <p>أرقام الطلبات المرتبطة: ${orderNos(g).map(n=>'#'+E(n)).join('، ')}</p>
 <footer><span>${ship?'توقيع مسؤول الشحن':'توقيع أمين المستودع'}</span><span>توقيع الكابتن عند الاستلام</span></footer></body></html>`;
}
function printGroup(st,g){
 const frame=document.createElement('iframe');frame.title='مستند طلبات الانتظار';frame.className='transfer-print-frame';
 frame.addEventListener('load',()=>{const page=frame.contentWindow;page.addEventListener('afterprint',()=>frame.remove(),{once:true});
  page.document.fonts?.ready.then(()=>{page.focus();page.print();});},{once:true});
 frame.srcdoc=printDocument(st,g);document.body.append(frame);
}

// ---- Home: one row per part that has waiting orders ----
export function waitHomeItems(s){
 const groups=s.data?.waitSupply;if(!Array.isArray(groups)||!groups.length)return [];
 const out=[];
 for(const [route,label,tab] of [['shipping','مسودة مناقلة لطلبات الانتظار','shipping'],['direct','قائمة استلام في دمشق وريفها','direct']]){
  const list=groups.filter(g=>g.route===route);if(!list.length)continue;
  const oldest=list.map(g=>g.oldest).sort()[0];
  out.push({tone:ageTone(oldest)==='red'?'red':'amber',icon:route==='shipping'?'truck':'basket',title:`${N(list.length)} ${label}`,
   text:list.slice(0,3).map(g=>g.captain_name+' ('+(g.province_name||g.warehouse_name)+')').join('، '),meta:'من طلبات المسوّقات · الأقدم منذ '+ageText(oldest),label:'مراجعة',action:'wsup-home',value:tab});
 }
 return out;
}

/** host: {state, backend, sheet, render(), notify(), openRecord(html,record), closeSheet(), verifyAccess(), confirm(), session(), canEdit(), setBusy(v), homeChanged()} */
export function waitSupplyController(host){
 const {state,backend,sheet}=host;let read=0;
 const st=()=>state.waitSupply;
 const find=key=>(st().groups||[]).find(g=>groupKey(g)===key);
 const showing=key=>sheet.open&&sheet.querySelector(`[data-wsup-group="${CSS.escape(key)}"]`);
 const repaintGroup=key=>{const g=find(key);if(g&&showing(key))sheet.innerHTML=groupSheet(st(),g,host.canEdit());};
 async function load(){
  const s=st(),r=++read,session=host.session();s.loading=true;s.error='';if(state.route===WAIT_ROUTE)host.render();
  try{const groups=await backend.waitSupplyDrafts();if(r!==read||session!==host.session())return;s.groups=groups;state.data.waitSupply=groups;}
  catch(e){if(r===read)s.error=arabicError(e,'تعذّر التحميل.');}
  finally{if(r===read){s.loading=false;if(state.route===WAIT_ROUTE)host.render();host.homeChanged();if(s.open)repaintGroup(s.open);}}
 }
 async function loadSettings(){
  const s=st();s.settingsLoading=true;s.settingsError='';
  try{s.settings=await backend.availabilitySettings();}catch(e){s.settingsError=arabicError(e,'تعذّر التحميل.');}
  finally{s.settingsLoading=false;if(state.route===WAIT_ROUTE)host.render();}
 }
 async function create(key){
  const s=st(),g=find(key);if(!g||s.creating||s.created[key])return;
  const items=g.items.map(i=>({product_id:i.product_id,qty:shipQty(s,g,i)})).filter(i=>i.qty>0);
  const error=sheet.querySelector('[data-wsup-error]');
  if(!items.length){if(error)error.textContent='يلزم إدخال كمية واحدة على الأقل للشحن.';return;}
  if(items.some(i=>!Number.isInteger(i.qty)||i.qty<0||i.qty>10000)){if(error)error.textContent='الكميات أعداد صحيحة من 0 إلى 10000.';return;}
  const payload={source_id:g.source_id,captain_id:g.captain_id,items,note:'من طلبات انتظار المنتجات · الطلبات '+orderNos(g).map(n=>'#'+n).join('، ')+' · '+refOf(g)};
  // One transfer id per group; a new request id only when the payload changes, so a retry after a lost answer is one transfer.
  const sig=JSON.stringify(payload),t=s.transfers[key]||(s.transfers[key]={id:crypto.randomUUID()});
  if(t.sig!==sig){t.sig=sig;t.request=crypto.randomUUID();}
  s.creating=key;host.setBusy(true);repaintGroup(key);
  try{
   if(!await host.verifyAccess())return;
   const r=await backend.waitSupplyTransfer(t.id,t.request,payload);
   s.created[key]=r?.id||t.id;
   host.notify('أُنشئت مسودة المناقلة. يلزم تجهيزها وإرسالها من «مناقلات المستودعات».');
  }catch(e){const el=sheet.querySelector('[data-wsup-error]');if(el)el.textContent=arabicError(e,'تعذّر إنشاء المناقلة.');}
  finally{s.creating=null;host.setBusy(false);repaintGroup(key);if(state.route===WAIT_ROUTE)host.render();}
 }
 sheet.addEventListener('input',e=>{
  const t=e.target;if(!t.matches?.('[data-wsup-qty]'))return;
  const key=t.closest('[data-wsup-group]')?.dataset.wsupGroup;if(!key)return;
  const v=t.value.trim(),s=st();(s.qty[key]||(s.qty[key]={}))[t.dataset.wsupQty]=v===''?0:Number(v);
 });
 return {
  load,loadSettings,
  enter(){const s=st();if(!s.groups&&!s.loading)void load();if(s.tab==='settings'&&!s.settings&&!s.settingsLoading)void loadSettings();},
  open(key){const g=find(key),s=st();if(!g)return;s.open=key;host.openRecord(groupSheet(s,g,host.canEdit()),{kind:'wsup',id:key});},
  async click(a,v){
   const s=st();
   if(a==='wsup-tab'){s.tab=v;host.render();if(v==='settings'&&!s.settings)void loadSettings();return;}
   if(a==='wsup-refresh'){if(v==='settings'||s.tab==='settings')return loadSettings();return load();}
   if(a==='wsup-open')return this.open(v);
   if(a==='wsup-create')return create(v);
   if(a==='wsup-pdf'){const g=find(v);if(g)printGroup(s,g);return;}
   if(a==='wsup-share'){const g=find(v);if(g)window.open(shareLink(s,g),'_blank','noopener');return;}
   if(a==='wsup-assign'){
    const [order,captain]=v.split(':');
    const said=await host.ask({title:'إسناد الطلب إلى كابتن آخر؟',description:'يوصله الكابتن من مخزونه بدل انتظار الاستلام. يتحقق الخادم من الإسناد قبل حفظه.',label:'إسناد',busy:'جارٍ الإسناد…',
     failure:'تعذّر الإسناد.',run:async()=>{if(!await host.verifyAccess())return false;await backend.assign(order,captain);return true;}});
    if(said?.result){host.notify('أُسند الطلب. أُعيد تجميع قوائم الاستلام.');await load();}
   }
  },
  change(t){
   if(t.name==='availability_gate'){
    const warn=document.querySelector('[data-wsup-gate-warn]');st().gateWarn=!t.checked;if(warn)warn.hidden=t.checked;t.closest('.wsup-gate')?.classList.toggle('off',!t.checked);
   }
  },
  async submitSettings(form){
   const s=st(),error=form.querySelector('[data-wsup-settings-error]'),v=n=>Number(form.elements[n].value);
   const data={stock_lead_days:v('stock_lead_days'),stock_transit_hours:v('stock_transit_hours'),direct_supply_hours:v('direct_supply_hours'),
    availability_gate:form.elements.availability_gate.checked,direct_supply_provinces:[...form.querySelectorAll('[name="direct_supply_provinces"]:checked')].map(x=>x.value)};
   const wrong=[['stock_lead_days',60,'الأيام'],['stock_transit_hours',720,'الساعات'],['direct_supply_hours',720,'الساعات']].filter(([k,most])=>!Number.isInteger(data[k])||data[k]<1||data[k]>most);
   if(wrong.length){showFieldErrors(form,wrong.map(([k,most,what])=>[form.elements[k],`${what} رقم بلا كسور من 1 إلى ${N(most)}.`]));return;}
   if(s.settings.availability_gate&&!data.availability_gate&&!await host.confirm('إيقاف التحقق من التوفّر؟','تُقبل الطلبات حتى لو لم يتوفر المنتج، ولا يُطلب من المسوّقة الموافقة على الانتظار. تبقى الوسوم والتنبيهات تعمل.','إيقاف التحقق'))return;
   const free=working(form.querySelector('[type=submit]'));error.textContent='';host.setBusy(true);
   try{if(!await host.verifyAccess())return;s.settings=await backend.saveAvailabilitySettings(data);s.gateWarn=false;host.notify('حُفظت إعدادات الانتظار. تسري على التحقق والطلبات الجديدة فورًا.');host.render();}
   catch(e){tellForm(error,arabicError(e,'تعذّر الحفظ.'));}
   finally{host.setBusy(false);free();}
  },
  reset(){read++;},
 };
}
