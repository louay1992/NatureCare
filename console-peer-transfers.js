import {peerAnalyticsBody,peerRequestRows,peerRequestDetails,peerRequestStates,peerPdfHtml,printPeerReport} from './console-peer-reports.js';
// The two ends of one peer operation. All balances, permissions and final effects come from the server.
import {escapeHTML as E,number as N,money as M,date,counted} from './console-model.js';
import {icon,button,empty,attentionRow,noRows,clearButton} from './console-views.js';
import {excelReport} from './console-excel.js';
import {arabicError,missingFunction} from './console-errors.js';
import {showFieldErrors,working} from './console-feedback.js';
import {onPhone,phoneTools,phoneSearch,phoneFilters,phoneSheet,phoneCard,phoneCards,listHead} from './console-phone-lists.js';

export const PEER_ROUTES=['peer-stock','peer-cash'];
export const PEER_PAGE=50;
export const PEER_STATES={
 pending:['بانتظار الاستلام','amber','clock-counter-clockwise'],disputed:['بحاجة للمطابقة','red','warning-circle'],
 accepted:['مستلمة','green','check-circle'],rejected:['مرفوضة','gray','x'],
 cancelled:['ملغاة','gray','x'],reversed:['معكوسة','blue','arrows-clockwise']
};
const actionNames={send:'إرسال',create:'إنشاء',edit:'تعديل',hand_over:'تسليم مادي',handover:'تسليم مادي',accept:'تأكيد الاستلام',
 dispute:'تسجيل اختلاف',correct:'تصحيح وإعادة المراجعة',reject:'رفض الاستلام',cancel:'إلغاء',admin_accept:'مطابقة واعتماد إداري',admin_return:'إثبات إرجاع',reverse:'عكس موثق',remind:'تذكير',escalate:'تصعيد'};
const adminActions={
 admin_accept:{label:'اعتماد بعد المطابقة',title:'مطابقة الاستلام',body:'تُرحّل البنود أو المبلغ المعروض بالكامل بين الطرفين بعد تأكيد الاستلام الفعلي. لن تُسجّل مبيعات أو تسديدًا للإدارة.',check:'تحققت من استلام الطرف الثاني كامل الأصول المعروضة',flag:'received',icon:'check-circle'},
 admin_return:{label:'إثبات الإرجاع وفك الحجز',title:'مطابقة عودة الأصول',body:'لا يُفك الحجز إلا بعد التحقق من عدم التسليم أو عودة كامل الأصول إلى المرسل. يحتفظ السجل بكل الأحداث السابقة.',check:'تحققت من عدم التسليم أو عودة كامل الأصول إلى المصدر',flag:'returned',icon:'arrows-clockwise'},
 reverse:{label:'تسجيل حركة عكسية',title:'عكس عملية مستلمة',body:'يُسجّل الخادم حركتين عكسيتين مرتبطتين بالأصل بعد التحقق من توفر النقد أو البضاعة لدى المستلم. يبقى الإيصال الأصلي محفوظًا.',check:'تحققت من إعادة الأصول فعليًا ومن سبب العكس',flag:'returned',icon:'arrows-clockwise'}
};
const UNAVAILABLE='العمليات بين الكباتن غير مفعّلة على الخادم بعد.';
const routeKind=route=>route==='peer-cash'?'cash':'stock';
// The view of every captain and state is no filter; anything else narrows the list.
const filteredBy=f=>Object.entries(f).some(([key,value])=>key!=='kind'&&value&&value!=='all');
const initial=()=>({filters:{status:'all',captain_id:'',province_id:'',currency:'',search:'',from:'',to:''},offset:0,result:null,loading:false,error:''});
export const blankPeerTransfers=()=>({view:'operations',stock:initial(),cash:initial(),requests:initial(),analytics:{...initial(),filters:{...initial().filters,kind:'all'}},settings:null,policies:null,summary:{status:'idle',counts:null}});
const ref=t=>t.reference||`${t.kind==='cash'?'NC-CASH':'NC-STOCK'}-${t.transfer_no}`;
const stateBadge=t=>{const [label,tone,i]=PEER_STATES[t.status]||['غير متاحة','gray','warning-circle'];return `<span class="peer-status ${tone}">${icon(i)}${E(label)}</span>`;};
const kindLabel=kind=>kind==='cash'?'التحويلات المالية بين الكباتن':'المناقلات بين الكباتن';
const amount=t=>t.kind==='cash'?M(t.amount,t.currency):counted(t.units??t.items?.reduce((n,i)=>n+Number(i.qty),0)??0,'قطعة');
const smallStatus=st=>st.error?`<div class="peer-error" role="alert"><p>${E(st.error)}</p>${button('إعادة المحاولة','peer-retry','','secondary','arrows-clockwise')}</div>`:'';
// What an empty list says while the captains cannot send, and the button that opens the switch.
const OFF='لا يرسل الكباتن عمليات من تطبيقهم قبل تفعيلها من الإعدادات.',SWITCH=()=>button('الإعدادات','peer-settings','','primary','sliders-horizontal');
const settingsKnown=s=>s.peerTransfers?.settings;
const validSettings=x=>x&&typeof x.stock_enabled==='boolean'&&typeof x.cash_enabled==='boolean'&&['max_amount','daily_limit','reminder_hours','escalation_hours'].every(k=>x[k]==null||Number.isFinite(x[k]));
const options=(items,current)=>items.map(([v,l])=>`<option value="${E(v)}"${v===current?' selected':''}>${E(l)}</option>`).join('');
const filter=(label,key,content)=>`<label class="peer-filter"><span>${E(label)}</span>${content(key)}</label>`;

// A count-only optional home read; a failed or unavailable server never becomes a false zero.
// The captain transfers' part of «يحتاج تدخلك» on the home page: counts only, as rows of the page's one action list.
// Loading shows nothing new and a failed read is named once at the top of the page; neither reads as zero.
export function peerHomeItems(summary){
 const counts=summary?.status==='error'?null:summary?.counts;
 if(!counts)return [];
 return [
  counts.disputed>0&&{tone:'red',icon:'warning-circle',title:counted(counts.disputed,'عملية')+' بحاجة للمطابقة',text:'اختلاف موثّق بين الطرفين يحتاج المتابعة.',meta:'المسؤول: التشغيل',label:'مراجعة الخلافات',action:'peer-home-open',value:'disputed'},
  counts.overdue>0&&{tone:'amber',icon:'calendar-blank',title:counted(counts.overdue,'عملية','متأخر'),text:'تجاوزت مهلة المتابعة المحددة في القواعد.',meta:'المسؤول: التشغيل',label:'عرض المتأخرة',action:'peer-home-open',value:'overdue'},
  counts.pending>0&&{tone:'blue',icon:'clock-counter-clockwise',title:counted(counts.pending,'عملية')+' بانتظار الاستلام',text:'الحجز قائم حتى الاستلام أو حسم العملية.',meta:'المسؤول: التشغيل',label:'عرض المعلّقة',action:'peer-home-open',value:'pending'}
 ].filter(Boolean);
}
export function peerHomePanel(summary){
 if(summary?.status==='loading'&&!summary.counts)return '<p class="attention-pending" role="status">جارٍ التحقق من عمليات الكباتن المعلّقة…</p>';
 return peerHomeItems(summary).map(attentionRow).join('');
}

const modeTabs=mode=>`<div class="peer-modes" role="tablist" aria-label="أقسام التعاون">${[['operations','العمليات','arrows-clockwise'],['requests','طلبات التعاون','package'],['analytics','تقارير التعاون','chart-line-up']].map(([key,label,i])=>`<button type="button" role="tab" aria-selected="${mode===key}" class="button ${mode===key?'selected':'text'}" data-action="peer-mode" data-value="${key}">${icon(i)}<span>${label}</span></button>`).join('')}</div>`;
const currencyChoices=(s,current)=>[...new Set([current,s.data.settings?.currency,...(s.data.balances||[]).map(b=>b.currency),...(s.peerTransfers?.stock.result?.rows||[]).map(r=>r.currency),...(s.peerTransfers?.cash.result?.rows||[]).map(r=>r.currency),...(s.peerTransfers?.analytics.result?.summary?.by_currency||[]).map(r=>r.currency)].filter(Boolean))].map(c=>[c,c]);
function sharedFilters(s,f,{requests=false,analytics=false}={}){
 return `${filter('المحافظة','province_id',key=>`<select data-peer-filter="${key}">${options([['','كل المحافظات'],...(s.data.provinces||[]).map(p=>[p.id,p.name])],f.province_id)}</select>`)}
 ${!requests?filter('العملة','currency',key=>`<input type="search" data-peer-filter="${key}" list="peer-currency-options" value="${E(f.currency)}" placeholder="كل العملات" autocomplete="off"><datalist id="peer-currency-options">${currencyChoices(s,f.currency).map(([v])=>`<option value="${E(v)}"></option>`).join('')}</datalist>`):''}
 ${filter('من تاريخ','from',key=>`<input type="date" data-peer-filter="${key}" value="${E(f.from)}">`)}${filter('إلى تاريخ','to',key=>`<input type="date" data-peer-filter="${key}" value="${E(f.to)}">`)}
 ${analytics?filter('نوع العملية','kind',key=>`<select data-peer-filter="${key}">${options([['all','البضاعة والعهدة'],['stock','البضاعة'],['cash','العهدة']],f.kind)}</select>`):''}`;
}
// A phone keeps the search on its row and the other choices in one sheet; the button counts the ones that narrow the list.
const peerSearch=(f,label)=>phoneSearch('data-peer-filter="search"',f.search,label);
const narrowed=f=>Object.entries(f).filter(([key,value])=>!['kind','search'].includes(key)&&value&&value!=='all').length;
function auxiliaryPage(s,mode){
 const st=s.peerTransfers[mode],f=st.filters,requests=mode==='requests',set=settingsKnown(s);
 const blank={filtered:filteredBy(f),clear:clearButton('peer-clear'),off:set&&(requests?!set.stock_enabled:!set.stock_enabled&&!set.cash_enabled)?OFF:'',on:SWITCH()};
 const choices=`${requests?`${filter('الحالة','status',key=>`<select data-peer-filter="${key}">${options([['all','كل الحالات'],...Object.entries(peerRequestStates).map(([key,[label]])=>[key,label])],f.status)}</select>`)}${filter('الكابتن','captain_id',key=>`<select data-peer-filter="${key}">${options([['','كل الكباتن'],...s.data.captains.map(c=>[c.id,c.name])],f.captain_id)}</select>`)}`:''}${sharedFilters(s,f,{requests,analytics:!requests})}`;
 const top=onPhone()?`${listHead(requests?'طلبات التعاون بالبضاعة':'تقارير التعاون بين الكباتن')}${phoneTools(requests?peerSearch(f,'رقم الطلب أو الكابتن'):'',phoneFilters('peer-filters',choices,{active:narrowed(f),clear:clearButton('peer-clear')}),button('تحديث','peer-retry','','icon-button','arrows-clockwise'))}`
  :`<div class="panel-head"><div><h2>${requests?'طلبات التعاون بالبضاعة':'تقارير التعاون بين الكباتن'}</h2><p>${requests?'تراقب الإدارة الطلب دون الحجز أو الموافقة نيابة عن الكابتن المزوّد.':'المناقلات والتحويلات المالية بحسب الفترة والمحافظة، دون زيادة التحصيل.'}</p></div>${button('تحديث','peer-retry','','secondary','arrows-clockwise')}</div><form class="peer-filters peer-extended-filters" id="peer-filters">${requests?`${filter('بحث بالرقم أو الكابتن','search',key=>`<input type="search" data-peer-filter="${key}" value="${E(f.search)}" placeholder="رقم الطلب أو الكابتن…">`)}`:''}${choices}</form>`;
 return `<section class="panel peer-panel peer-auxiliary" aria-busy="${st.loading}">${top}${smallStatus(st)}${st.loading&&!st.result?'<div class="peer-loading" role="status">جارٍ تحميل بيانات التعاون…</div>':''}${requests?peerRequestRows(st.result,st.offset,st.loading,blank):`<div class="peer-analytics-body">${peerAnalyticsBody(st.result,blank)}</div>`}</section>`;
}

export function peerTransferPage(s){
 const routeType=routeKind(s.route),mode=s.peerTransfers?.view||'operations',st=s.peerTransfers?.[routeType]||initial(),p=st.result,rows=p?.rows||[],f=st.filters,kind=f.kind==='all'?'all':routeType,settings=settingsKnown(s);
 const stats=p?.stats||{};
 const metric=(key,label,i,caption)=>`<button type="button" class="peer-metric${f.status===key?' selected':''}" data-action="peer-status" data-value="${key}" aria-pressed="${f.status===key}"><span>${icon(i)}${E(label)}</span><strong>${N(stats[key]||0)}</strong><small>${E(caption)}</small></button>`;
 const tab=(k,label,i)=>`<button type="button" role="tab" aria-selected="${kind===k}" data-action="peer-route" data-value="peer-${k}" class="peer-tab${kind===k?' selected':''}">${icon(i)}<span>${label}</span></button>`;
 if(mode!=='operations')return `<section class="peer-workspace" aria-label="عمليات بين الكباتن"><div class="peer-switch" role="tablist" aria-label="نوع العملية">${tab('stock','المناقلات','package')}${tab('cash','التحويلات المالية','wallet')}</div>${modeTabs(mode)}${auxiliaryPage(s,mode)}</section>`;
 const phone=onPhone(),tools=`${button('الإعدادات','peer-settings','','secondary','sliders-horizontal')}${button('تصدير الكشف','peer-export','','secondary','download-simple')}${button('تحديث','peer-retry','','secondary','arrows-clockwise')}`;
 const choices=`${filter('الحالة','status',key=>`<select data-peer-filter="${key}">${options([['all','كل الحالات'],['open','العمليات المفتوحة'],...Object.entries(PEER_STATES).map(([k,[l]])=>[k,l]),['overdue','المتأخرة']],f.status)}</select>`)}
    ${filter('الكابتن','captain_id',key=>`<select data-peer-filter="${key}">${options([['','كل الكباتن'],...s.data.captains.map(c=>[c.id,c.name])],f.captain_id)}</select>`)}
    ${sharedFilters(s,f)}`;
 const visible=p?`${counted(p.total,'عملية',filteredBy(f)?'مطابق':'')}${rows.length?` · ${N(st.offset+1)}–${N(st.offset+rows.length)}`:''}`:'';
 return `<section class="peer-workspace" aria-label="عمليات بين الكباتن">
  <div class="peer-switch" role="tablist" aria-label="نوع العملية">${tab('stock','المناقلات','package')}${tab('cash','التحويلات المالية','wallet')}${kind==='all'?'<button type="button" role="tab" aria-selected="true" class="peer-tab selected" data-action="peer-scope-all">كل العمليات</button>':''}</div>${modeTabs(mode)}
  ${phone?'':`<div class="peer-intro"><div class="peer-emblem" aria-hidden="true">${icon(kind==='cash'?'wallet':kind==='all'?'arrows-clockwise':'package')}</div><div><h2>${kind==='all'?'كل العمليات بين الكباتن':kind==='cash'?'العهدة تنتقل. إجمالي الشركة ثابت.':'حجز واضح. استلام موثّق.'}</h2><p>${kind==='all'?'البضاعة والعهدة ضمن حالة المتابعة المختارة من الرئيسية.':kind==='cash'?'تنتقل مسؤولية النقد بعد الاستلام؛ التحويل ليس تحصيلًا جديدًا أو تسديدًا للشركة.':'لا تُتاح القطع للمستلم قبل التأكيد، وتبقى الفروقات محجوزة حتى المطابقة.'}</p></div>
   ${settings&&kind!=='all'?`<span class="peer-enabled ${settings[kind+'_enabled']?'active':''}">${settings[kind+'_enabled']?'مفعّل':'غير مفعّل'}</span>`:''}</div>`}
  <div class="peer-metrics${phone?' pl-strip':''}" aria-label="مؤشرات المطابقة">${metric('pending','بانتظار الاستلام','clock-counter-clockwise','الحجز قائم حتى حسم العملية')}${metric('disputed','بحاجة للمطابقة','warning-circle','اختلاف موثّق يحتاج متابعة')}${metric('overdue','متأخرة','calendar-blank','حسب مهلة الإدارة المعتمدة')}</div>
  <section class="panel peer-panel" aria-busy="${st.loading}">${phone?`${listHead(kind==='all'?'عمليات بين الكباتن':kindLabel(kind))}
   ${phoneTools(peerSearch(f,'رقم العملية أو الكابتن'),phoneFilters('peer-filters',choices,{active:narrowed(f),clear:clearButton('peer-clear'),count:p?counted(p.total,'عملية'):''}),
    phoneSheet('peer-tools','أدوات العمليات',`${icon('dots-three')}<span class="sr-only">أدوات العمليات</span>`,`<div class="pl-menu">${settings&&kind!=='all'?`<p>الإرسال من تطبيق الكباتن ${settings[kind+'_enabled']?'مفعّل':'غير مفعّل'}.</p>`:''}${tools}</div>`))}`:`<div class="panel-head"><div><h2>${kind==='all'?'عمليات بين الكباتن':kindLabel(kind)}</h2><p>${E(visible)} · توقيت دمشق</p></div><div class="peer-tools">${tools}</div></div>
   <form class="peer-filters" id="peer-filters" aria-label="فلاتر العمليات">
    ${filter('بحث بالرقم أو الكابتن','search',key=>`<input type="search" data-peer-filter="${key}" value="${E(f.search)}" placeholder="رقم العملية، اسم الكابتن…" autocomplete="off">`)}
    ${choices}
   </form>`}${smallStatus(st)}
   ${st.loading&&!p?`<div class="peer-loading" role="status"><span class="peer-load-mark" aria-hidden="true">${icon('leaf')}</span><div><b>جارٍ مطابقة السجل…</b><small>نحمّل الأرقام وحالة الطرفين.</small></div></div><div class="peer-skeleton" aria-hidden="true"></div>`:''}
   ${rows.length&&phone?phoneCards(rows.map(t=>phoneCard({action:'peer-details',value:t.id,attrs:`data-peer-row="${E(t.id)}"`,title:amount(t),tag:stateBadge(t),
     lines:[`${t.sender_name} ← ${t.receiver_name}`,{html:`<bdi>${E(ref(t))}</bdi> · ${E(date(t.created_at))}${t.handed_over?' · سُلّمت ماديًا':''}`}],flags:t.overdue?'<small class="peer-late">تجاوزت مهلة المتابعة</small>':''})),kindLabel(kind))
    :rows.length?`<div class="peer-rows">${rows.map(t=>`<article class="peer-row" data-peer-row="${E(t.id)}"><div class="peer-row-icon" aria-hidden="true">${icon(t.kind==='cash'?'wallet':'package')}</div><div class="peer-row-main"><button class="peer-reference" type="button" data-action="peer-details" data-value="${E(t.id)}"><bdi>${E(ref(t))}</bdi></button><p><b>${E(t.sender_name)}</b><span aria-label="إلى"> ← </span><b>${E(t.receiver_name)}</b></p><small>${E(date(t.created_at))}${t.handed_over?' · سُلّمت ماديًا':''}</small></div><div class="peer-row-value"><strong><bdi>${E(amount(t))}</bdi></strong>${stateBadge(t)}${t.overdue?'<small class="peer-late">تجاوزت مهلة المتابعة</small>':''}</div><button type="button" class="peer-open" data-action="peer-details" data-value="${E(t.id)}" aria-label="تفاصيل ${E(ref(t))}">${icon('caret-left')}</button></article>`).join('')}</div>`:p&&!st.loading&&!st.error?noRows({filtered:filteredBy(f),clear:clearButton('peer-clear'),off:settings&&(kind==='all'?!settings.stock_enabled&&!settings.cash_enabled:!settings[kind+'_enabled'])?OFF:'',on:SWITCH(),
    title:'لا عمليات بعد',text:'تظهر العملية هنا حين يرسلها كابتن من تطبيقه إلى كابتن آخر.',icon:kind==='cash'?'wallet':'package'}):''}
   ${p?`<div class="peer-pager"><span>${E(visible)}</span><div>${button('السابق','peer-page','prev','secondary').replace('<button ',st.loading||st.offset<=0?'<button disabled ':'<button ')}${button('التالي','peer-page','next','secondary').replace('<button ',st.loading||st.offset+PEER_PAGE>=p.total?'<button disabled ':'<button ')}</div></div>`:''}
   <div class="peer-export-error" role="alert"></div>
  </section><div class="info-note">${icon('shield-check')} لا يعتمد إقفال الجولة أو انتهاء المهلة عمليةً معلّقة، ولا يفك حجزها تلقائيًا.</div>
 </section>`;
}

const fact=(label,value)=>`<div><dt>${E(label)}</dt><dd>${E(value??'—')}</dd></div>`;
function balances(t){
 if(t.kind!=='cash'||!t.receipt)return '';
 return `<section class="peer-balances" aria-label="أثر التحويل على العهدة">${['sender','receiver'].map(key=>{
  const r=t.receipt[key];return r?`<div><span>${E(key==='sender'?t.sender_name:t.receiver_name)}</span><dl>${fact('قبل',M(r.before,t.currency))}${fact('بعد',M(r.after,t.currency))}</dl></div>`:'';
 }).join('')}</section>`;
}
function detailsHtml(t,notice=''){
 const actions=Array.isArray(t.actions)?t.actions.filter(a=>adminActions[a]):[];
 return `<div class="sheet-head"><div><span class="eyebrow">${t.kind==='cash'?'تحويل مالي بين الكباتن':'مناقلة بين الكباتن'}</span><h2 id="sheet-title"><bdi>${E(ref(t))}</bdi></h2></div>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body peer-detail" data-peer-detail="${E(t.id)}">
  ${notice?`<div class="peer-success" role="status">${icon('check-circle')}<div><b>${E(notice)}</b><small>حُفظ الأثر في سجل الطرفين.</small></div></div>`:''}
  <div class="peer-detail-top">${stateBadge(t)}<strong><bdi>${E(amount(t))}</bdi></strong></div>
  <div class="peer-parties"><div><small>من</small><b>${E(t.sender_name)}</b><span>${E(t.source_name||'')}</span></div><span class="peer-direction" aria-label="إلى">${icon('arrow-left')}</span><div><small>إلى</small><b>${E(t.receiver_name)}</b><span>${E(t.destination_name||'')}</span></div></div>
  <dl class="detail-grid">${fact('أُرسلت',date(t.created_at))}${fact('آخر تحديث',date(t.updated_at))}${fact('التسليم المادي',t.handed_over?'مسجّل؛ لا يُفك الحجز دون مطابقة':'لم يُسجّل بعد')}${fact('الملاحظة',t.note||'لا توجد ملاحظة')}</dl>
  ${t.status==='reversed'?'<div class="info-note">الأثر المعروض يخص الإيصال الأصلي؛ حركة إعادة الأصول محفوظة في سجل الإجراءات.</div>':''}
  ${balances(t)}
  ${t.kind==='stock'?`<section aria-label="بنود المناقلة" class="peer-items">${(t.items||[]).map(i=>`<article><div class="peer-product-image">${i.image?`<img src="${E(i.image)}" referrerpolicy="no-referrer" alt="" loading="lazy">`:icon('package')}</div><div><b>${E(i.name)}</b><small>${counted(i.qty,'قطعة')}</small></div>${i.source_before!=null?`<small>المصدر ${N(i.source_before)} ← ${N(i.source_after)}</small>`:''}${i.destination_before!=null?`<small>الوجهة ${N(i.destination_before)} ← ${N(i.destination_after)}</small>`:''}</article>`).join('')}</section>`:''}
  <details class="peer-events"${t.status==='disputed'?' open':''}><summary>سجل الإجراءات <b>${N(t.events?.length||0)}</b></summary><ol>${(t.events||[]).map(e=>`<li><span aria-hidden="true"></span><div><b>${E(actionNames[e.action]||e.action)}</b><small>${E(e.actor||'النظام')} · ${E(date(e.date))}</small>${e.note||e.payload?.note?`<p>${E(e.note||e.payload.note)}</p>`:''}${e.payload?.actual_amount!=null?`<p>المبلغ الفعلي المُبلغ عنه ${E(M(e.payload.actual_amount,t.currency))}</p>`:''}</div></li>`).join('')||'<li>لا أحداث بعد.</li>'}</ol></details>
  <section class="peer-proofs" aria-label="مرفقات التسليم"><button type="button" class="button text" data-action="peer-proofs" aria-expanded="false">${icon('stack')}<span>مرفقات التسليم</span></button><div class="peer-proof-content"></div></section>
  <div class="peer-detail-error" role="alert"></div>
 </div><div class="sheet-footer peer-detail-actions">${actions.map(a=>button(adminActions[a].label,'peer-operation',a,a==='admin_accept'?'primary':'secondary',adminActions[a].icon)).join('')}${button('تحديث التفاصيل','peer-detail-refresh',t.id,'text','arrows-clockwise')}</div>`;
}
function operationHtml(t,action){
 const a=adminActions[action];
 return `<div class="sheet-head"><div><span class="eyebrow"><bdi>${E(ref(t))}</bdi></span><h2 id="sheet-title">${E(a.title)}</h2></div>${button('رجوع','peer-detail-back',t.id,'icon-button','arrow-left')}</div><form id="peer-operation-form" novalidate data-id="${E(t.id)}" data-operation="${action}" class="peer-operation-form"><div class="sheet-body"><div class="peer-operation-value"><span>${stateBadge(t)}</span><strong><bdi>${E(amount(t))}</bdi></strong><p>${E(t.sender_name)} ← ${E(t.receiver_name)}</p></div><p>${E(a.body)}</p><label class="field"><span>سبب الإجراء وتفاصيل المطابقة</span><textarea name="note" rows="3" maxlength="500" required placeholder="ما تمت مراجعته وكيف تم التحقق من الأصول…"></textarea></label><label class="peer-verify"><input name="verified" type="checkbox" required><span>${E(a.check)}</span></label><div class="peer-form-error" role="alert" tabindex="-1"></div></div><div class="sheet-footer"><button type="submit" class="button primary">${icon(a.icon)}<span>${E(a.label)}</span></button>${button('رجوع للتفاصيل','peer-detail-back',t.id,'secondary')}</div></form>`;
}
function settingsHtml(x){
 const numeric=(name,label,suffix,min)=>`<label class="field"><span>${E(label)}</span><input name="${name}" type="number" min="${min}" step="${['max_amount','daily_limit'].includes(name)?'0.01':'1'}" inputmode="decimal" value="${E(x[name]??'')}" placeholder="غير محدد"><small>${E(suffix)}</small></label>`;
 return `<div class="sheet-head"><div><span class="eyebrow">عمليات بين الكباتن</span><h2 id="sheet-title">قواعد التفعيل والمتابعة</h2></div>${button('إغلاق','close','','icon-button','x')}</div><form id="peer-settings-form" novalidate><div class="sheet-body"><div class="peer-settings-toggles">${[['stock_enabled','المناقلات','package'],['cash_enabled','التحويلات المالية','wallet']].map(([key,label,i])=>`<label class="peer-setting-toggle">${icon(i)}<span><b>${label}</b><small>التفعيل يسمح بالإرسال من التطبيقات المتوافقة.</small></span><input type="checkbox" name="${key}"${x[key]?' checked':''}></label>`).join('')}</div><div class="form-grid">${numeric('max_amount','الحد الأعلى للتحويل المالي','فارغ: لا حد مالي إداري إضافي؛ لا يسمح بتجاوز العهدة المتاحة.',0.01)}${numeric('daily_limit','الحد اليومي لكل كابتن مرسل','فارغ: لا حد يومي عام إضافي. يطبق السقف على التحويلات الصادرة لكل كابتن، لكل عملة على حدة وفي يوم دمشق. العكس لا يحرّر الحد المستهلك.',0.01)}${numeric('reminder_hours','التذكير بعد (ساعة)','فارغ: لا تذكير زمني؛ العملية لا تعتمد تلقائيًا.',1)}${numeric('escalation_hours','التصعيد للإدارة بعد (ساعة)','فارغ: لا تصعيد زمني تلقائي؛ يبقى الحجز قائمًا.',1)}</div><div class="info-note">${icon('shield-check')} لا يغيّر تعديل القواعد الأرصدة أو المناقلات المسجّلة. لا تُفرض حدود مالية افتراضية.</div><div class="peer-form-error" role="alert" tabindex="-1"></div></div><div class="sheet-footer"><button class="button primary" type="submit">${icon('check-circle')}<span>حفظ القواعد</span></button>${button('قواعد كل كابتن','peer-policy','','secondary','users-three')}${button('رجوع','close','','text')}</div></form>`;
}
const triState=value=>value==null?'inherit':value?'enabled':'disabled';
function policyPickerHtml(rows,search=''){
 const q=search.trim().toLocaleLowerCase('ar'),matching=rows.filter(r=>!q||String(r.name||'').toLocaleLowerCase('ar').includes(q)),shown=matching.slice(0,30);
 return `<div class="sheet-head"><div><span class="eyebrow">صلاحيات التعاون والحدود</span><h2 id="sheet-title">قواعد كل كابتن</h2></div>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body"><label class="field"><span>البحث عن الكابتن</span><input type="search" data-peer-policy-search value="${E(search)}" placeholder="اسم الكابتن…"></label><div id="peer-policy-results"><p class="caption">${counted(matching.length,'كابتن','مطابق')}${matching.length>30?' · كتابة المزيد من الاسم لتضييق النتائج':''}</p><div class="peer-policy-list">${shown.map(r=>`<button type="button" class="peer-policy-person" data-action="peer-policy-person" data-value="${E(r.captain_id)}"><span class="peer-policy-avatar">${E((r.name||'ك').slice(0,1))}</span><span><b>${E(r.name)}</b><small>البضاعة: ${r.stock_enabled==null?'حسب العامة':r.stock_enabled?'مسموح':'ممنوع'} · العهدة: ${r.cash_enabled==null?'حسب العامة':r.cash_enabled?'مسموح':'ممنوع'}</small></span>${icon('caret-left')}</button>`).join('')||empty('لا كابتن مطابق','يمكن تجربة جزء من الاسم.','','','users-three')}</div></div></div>`;
}
function captainPolicyHtml(row,settings,notice=''){
 const permissions=[['stock_enabled','المناقلات'],['cash_enabled','التحويلات المالية']].map(([key,label])=>`<label class="field"><span>${E(label)}</span><select name="${key}">${options([['inherit','اتّباع القاعدة العامة'],['enabled','السماح للكابتن'],['disabled','منع الكابتن']],triState(row[key]))}</select><small>التفعيل العام ${settings[key]?'مفعّل':'متوقف'}. تسري القاعدة على الإرسال والاستقبال الجديدين، وتبقى المعلقات قابلة للتسوية. يلزم التفعيل العام للسماح الخاص.</small></label>`).join('');
 const bound=(key,label)=>`<label class="field"><span>${label}</span><input name="${key}" type="number" min="0.01" step="0.01" inputmode="decimal" value="${E(row[key]??'')}" placeholder="لا حد خاص"><small>الحد العام ${settings[key]==null?'غير محدد':E(N(settings[key]))}. تُطبق الحدود العامة والخاصة معًا.</small></label>`;
 return `<div class="sheet-head"><div><span class="eyebrow">قواعد كل كابتن</span><h2 id="sheet-title">${E(row.name)}</h2></div>${button('رجوع','peer-policy','','icon-button','arrow-left')}</div><form id="peer-captain-policy-form" data-captain="${E(row.captain_id)}" data-revision="${E(row.revision)}" novalidate><div class="sheet-body">${notice?`<div class="peer-success" role="status">${icon('check-circle')}<b>${E(notice)}</b></div>`:''}<div class="form-grid">${permissions}${bound('max_amount','الحد الأعلى للتحويل الواحد')}${bound('daily_limit','الحد اليومي للتحويلات الصادرة')}</div><div class="info-note">${icon('shield-check')} الحدود للتحويلات الصادرة لكل عملة على حدة، واليوم بتوقيت دمشق. تظل التحويلات المعتمدة والمعكوسة محسوبة ضمن استهلاك اليوم؛ الإلغاء أو الرفض يحرّران حد العملية غير المنفّذة.</div><div class="peer-form-error" role="alert" tabindex="-1"></div></div><div class="sheet-footer"><button type="submit" class="button primary">${icon('check-circle')}<span>حفظ قواعد الكابتن</span></button>${button('رجوع للقائمة','peer-policy','','secondary')}</div></form>`;
}
const csvCell=value=>{const s=String(value??'');return '"'+(/^[\s]*[=+\-@]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';};
const headers=['المرجع','النوع','المرسل','المستلم','الحالة','المبلغ','العملة','القطع','المستودع المصدر','المستودع الوجهة','عهدة المرسل قبل الاعتماد الأصلي','عهدة المرسل بعد الاعتماد الأصلي','عهدة المستلم قبل الاعتماد الأصلي','عهدة المستلم بعد الاعتماد الأصلي','تاريخ الإرسال بتوقيت دمشق'];
const values=t=>[ref(t),kindLabel(t.kind),t.sender_name,t.receiver_name,(PEER_STATES[t.status]||['غير متاحة'])[0],t.kind==='cash'?Number(t.amount):'',t.kind==='cash'?t.currency:'',t.kind==='stock'?Number(t.units):'',t.source_name||'',t.destination_name||'',t.kind==='cash'?t.receipt?.sender?.before??'':'',t.kind==='cash'?t.receipt?.sender?.after??'':'',t.kind==='cash'?t.receipt?.receiver?.before??'':'',t.kind==='cash'?t.receipt?.receiver?.after??'':'',date(t.created_at)];
export const peerCsv=rows=>'\uFEFF'+[headers,...rows.map(values)].map(row=>row.map(csvCell).join(',')).join('\r\n');

export function peerTransfersController(ctx){
 const {state,backend,sheet}=ctx,reads={stock:0,cash:0,requests:0,analytics:0};
 let modalRead=0,timer,details=null,operation=null,exporting=false,proofRead=0,proofRows=[],summaryRead=0,summaryInFlight=false;
 const readKey=()=>state.peerTransfers.view==='operations'?routeKind(state.route):state.peerTransfers.view;
 // A server without the peer migrations answers PGRST202 (or 42883). That is "not installed", not a failure: hide the
 // two routes and the home panel instead of showing raw PostgREST text.
 function hideRoutes(){document.querySelectorAll('.nav-item').forEach(a=>{if(PEER_ROUTES.includes(a.hash?.slice(1)))a.hidden=true;});}
 async function call(name,args){
  // Keep the raw error code for older installations, but share the home read budget.
  const r=await backend.request(name,args);
  if(r.error){if(missingFunction(r.error)){state.peerTransfers.available=false;hideRoutes();throw Error(UNAVAILABLE);}throw Error(arabicError(r.error,'تعذّر تنفيذ العملية. يلزم تحديث القسم وإعادة المحاولة.'));}
  state.peerTransfers.available=true;return r.data;
 }
 const current=()=>state.peerTransfers[readKey()];
 function paint(route){
  if(state.route!==route)return;
  const active=document.activeElement,filterKey=active?.dataset?.peerFilter,start=active?.selectionStart,end=active?.selectionEnd;
  const buttonAction=active?.dataset?.action,buttonValue=active?.dataset?.value;
  ctx.render();
  const next=filterKey?document.querySelector(`[data-peer-filter="${CSS.escape(filterKey)}"]`):buttonAction?document.querySelector(`[data-action="${CSS.escape(buttonAction)}"][data-value="${CSS.escape(buttonValue||'')}"]`):null;
  next?.focus({preventScroll:true});if(next&&next.type==='search'&&start!=null)next.setSelectionRange(start,end);
  const st=current();document.querySelector('[data-action="peer-page"][data-value="prev"]')?.toggleAttribute('disabled',st.loading||st.offset<=0);
  document.querySelector('[data-action="peer-page"][data-value="next"]')?.toggleAttribute('disabled',st.loading||!st.result||st.offset+PEER_PAGE>=st.result.total);
 }
 async function load(route=state.route){
  if(!PEER_ROUTES.includes(route)||!state.user)return;
  const key=readKey(),kind=routeKind(route),st=state.peerTransfers[key],read=++reads[key],session=ctx.session();
  st.loading=true;st.error='';paint(route);
  try{
   if(st.filters.from&&st.filters.to&&st.filters.to<st.filters.from)throw Error('تاريخ النهاية يجب أن يكون بعد البداية.');
   const filters={...st.filters,...(key==='analytics'?{}:{kind:key==='stock'||key==='cash'?st.filters.kind||kind:kind}),direction:'all'};
   const result=await call(key==='analytics'?'peer_transfer_analytics':key==='requests'?'peer_stock_request_page':'peer_transfer_page',{p_filters:filters,...(key==='analytics'?{}:{p_offset:st.offset})});
   if(key==='analytics'?!result?.summary||!Array.isArray(result.captains)||!Array.isArray(result.products)||!Array.isArray(result.routes):!result||!Array.isArray(result.rows)||!Number.isSafeInteger(result.total)||result.total<0)throw Error('تعذّر قراءة سجل العمليات؛ يلزم تحديث الصفحة.');
   if(read===reads[key]&&session===ctx.session())st.result=result;
   if(!state.peerTransfers.settings){
    const settings=await backend.rpc('peer_transfer_settings',{p_settings:null});
    if(!validSettings(settings))throw Error('تعذّر قراءة قواعد العمليات.');
    if(read===reads[key]&&session===ctx.session())state.peerTransfers.settings=settings;
   }
  }catch(e){if(read===reads[key]&&session===ctx.session())st.error=arabicError(e,'تعذّر تحميل العمليات.');}
  finally{if(read===reads[key]&&session===ctx.session()){st.loading=false;paint(route);}}
 }
 function paintSummary(){
  const slot=document.querySelector('[data-peer-alerts-slot]');if(!slot||state.route!=='home')return;
  const active=document.activeElement,hadFocus=slot.contains(active),action=hadFocus?active?.dataset?.action:null,value=hadFocus?active?.dataset?.value:null;
  slot.innerHTML=peerHomePanel(state.peerTransfers.summary);
  if(hadFocus)((action?slot.querySelector(`[data-action="${CSS.escape(action)}"][data-value="${CSS.escape(value||'')}"]`):null)||slot.querySelector('button')||document.getElementById('main'))?.focus({preventScroll:true});
  ctx.homeChanged?.();
 }
 async function readSummary(){
  const stats=await call('peer_transfer_attention');if(!stats||!['pending','disputed','overdue'].every(k=>Number.isSafeInteger(stats[k])&&stats[k]>=0))throw Error('summary_unavailable');
  return {pending:stats.pending,disputed:stats.disputed,overdue:stats.overdue};
 }
 // For the live home page, which draws the counts where they stand (console-home-live.js).
 async function quietSummary(){
  if(state.peerTransfers.available===false)return null;
  const read=summaryRead,counts=await readSummary();
  return ()=>{if(read===summaryRead)Object.assign(state.peerTransfers.summary,{counts,status:'ready'});};
 }
 async function loadSummary(){
  if(!state.user||state.route!=='home'||summaryInFlight||state.peerTransfers.available===false)return;
  const read=++summaryRead,session=ctx.session(),summary=state.peerTransfers.summary;summaryInFlight=true;summary.status='loading';paintSummary();
  try{
   const counts=await readSummary();
   if(read!==summaryRead||session!==ctx.session())return;
   summary.counts=counts;summary.status='ready';
  }catch{if(read===summaryRead&&session===ctx.session()){summary.counts=null;summary.status=state.peerTransfers.available===false?'idle':'error';}}
  finally{if(read===summaryRead&&session===ctx.session()){summaryInFlight=false;paintSummary();}}
 }
 async function open(id,notice='',jump=false){
  if(ctx.isBusy())return;
  const read=++modalRead,session=ctx.session();
  ctx.openSheet(`<div class="sheet-head"><h2 id="sheet-title">تفاصيل العملية</h2>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body peer-loading" data-peer-opening="${read}" role="status"><span class="peer-load-mark">${icon('leaf')}</span>جارٍ تحميل العملية…</div>`);
  try{
   const t=await backend.rpc('peer_transfer_details',{p_id:id});
   if(read!==modalRead||session!==ctx.session()||!sheet.open||!sheet.querySelector(`[data-peer-opening="${read}"]`))return;
   if(!t?.id||!Array.isArray(t.events)||!Array.isArray(t.items))throw Error('تعذّر قراءة تفاصيل العملية.');
   details=t;if(jump&&state.route!=='peer-'+t.kind)ctx.navigate('peer-'+t.kind);ctx.openSheet(detailsHtml(t,notice));
  }catch(e){if(read===modalRead&&session===ctx.session()&&sheet.open)ctx.openSheet(`<div class="sheet-head"><h2 id="sheet-title">تعذّر فتح العملية</h2>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body"><p role="alert">${E(arabicError(e))}</p>${button('إعادة المحاولة','peer-details',id)}</div>`);}
 }
 async function openRequest(id){
  if(ctx.isBusy())return;
  const read=++modalRead,session=ctx.session();details=null;proofRead++;proofRows=[];
  ctx.openSheet(`<div class="sheet-head"><h2 id="sheet-title">طلب تعاون</h2>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body peer-loading" data-peer-opening="${read}" role="status">جارٍ تحميل الطلب…</div>`);
  try{
   const result=await backend.rpc('peer_stock_request_details',{p_id:id});
   if(read!==modalRead||session!==ctx.session()||!sheet.querySelector(`[data-peer-opening="${read}"]`))return;
   if(!result?.id||!Array.isArray(result.items)||!Array.isArray(result.events))throw Error('تعذّر قراءة طلب التعاون.');
   ctx.openSheet(peerRequestDetails(result));
  }catch(e){if(read===modalRead&&session===ctx.session()&&sheet.open)ctx.openSheet(`<div class="sheet-head"><h2 id="sheet-title">طلب التعاون</h2>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body"><p role="alert">${E(arabicError(e,'تعذّر فتح الطلب.'))}</p>${button('إعادة المحاولة','peer-request-details',id)}</div>`);}
 }
 async function openPolicies(){
  if(ctx.isBusy())return;
  if(sheet.open){await ctx.closeSheet();if(sheet.open)return;}
  const read=++modalRead,session=ctx.session();
  ctx.openSheet(`<div class="sheet-head"><h2 id="sheet-title">قواعد كل كابتن</h2>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body peer-loading" data-peer-opening="${read}" role="status">جارٍ تحميل القواعد…</div>`);
  try{
   const result=await backend.rpc('peer_transfer_captain_policy',{p_captain:null,p_policy:null});
   if(read!==modalRead||session!==ctx.session()||!sheet.querySelector(`[data-peer-opening="${read}"]`))return;
   if(!Array.isArray(result?.rows)||!validSettings(result.settings))throw Error('تعذّر قراءة قواعد الكباتن.');
   state.peerTransfers.policies=result;ctx.openSheet(policyPickerHtml(result.rows));
  }catch(e){if(read===modalRead&&session===ctx.session()&&sheet.open)ctx.openSheet(`<div class="sheet-head"><h2 id="sheet-title">قواعد كل كابتن</h2>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body"><p role="alert">${E(arabicError(e,'تعذّر تحميل القواعد.'))}</p>${button('إعادة المحاولة','peer-policy')}</div>`);}
 }
 function policySearch(value){
  if(!state.peerTransfers.policies?.rows||!sheet.querySelector('[data-peer-policy-search]'))return;
  const template=document.createElement('template');template.innerHTML=policyPickerHtml(state.peerTransfers.policies.rows,value);
  const result=sheet.querySelector('#peer-policy-results');if(result)result.innerHTML=template.content.querySelector('#peer-policy-results').innerHTML;
 }
 async function saveCaptainPolicy(form){
  if(ctx.isBusy())return;
  const error=form.querySelector('.peer-form-error'),session=ctx.session(),modal=modalRead,p_captain=form.dataset.captain;
  const p_policy={revision:Number(form.dataset.revision)};error.textContent='';
  if(!Number.isSafeInteger(p_policy.revision)||p_policy.revision<0){error.textContent='تعذّر قراءة نسخة القواعد. يمكن إعادة فتحها.';error.focus();return;}
  for(const key of ['stock_enabled','cash_enabled']){
   const value=form.elements[key].value;if(!['inherit','enabled','disabled'].includes(value)){error.textContent='يلزم اختيار قاعدة صلاحية صحيحة.';error.focus();return;}
   p_policy[key]=value==='inherit'?null:value==='enabled';
  }
  for(const key of ['max_amount','daily_limit']){
   const raw=form.elements[key].value,value=raw===''?null:Number(raw);
   if(value!=null&&(!Number.isFinite(value)||value<=0||Math.abs(value*100-Math.round(value*100))>0.000001)){showFieldErrors(form,[[form.elements[key],'يلزم إدخال حد موجب بدقة منزلتين أو تركه دون حد خاص.']]);return;}
   p_policy[key]=value;
  }
  const controls=[...form.querySelectorAll('input,select,button')].filter(c=>!c.disabled),submit=form.querySelector('[type="submit"]'),before=submit.innerHTML;
  ctx.setBusy(true);form.setAttribute('aria-busy','true');controls.forEach(c=>c.disabled=true);submit.innerHTML=`${icon('leaf')}<span>جارٍ حفظ القواعد…</span>`;
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session()||modal!==modalRead)return;
   const result=await backend.rpc('peer_transfer_captain_policy',{p_captain,p_policy});
   if(session!==ctx.session()||modal!==modalRead||!form.isConnected)return;
   if(!Array.isArray(result?.rows)||!validSettings(result.settings))throw Error('تعذّر التحقق من حفظ قواعد الكابتن.');
   const row=result.rows.find(r=>r.captain_id===p_captain);if(!row)throw Error('تعذّر قراءة القاعدة المحفوظة.');
   state.peerTransfers.policies=result;ctx.setDirty(false);ctx.setBusy(false);ctx.openSheet(captainPolicyHtml(row,result.settings,'حُفظت قواعد الكابتن'));void load();
  }catch(e){if(session===ctx.session()&&form.isConnected){error.textContent=arabicError(e,'تعذّر حفظ القواعد؛ يمكن إعادة فتح أحدث نسخة.');error.focus();}}
  finally{ctx.setBusy(false);if(form.isConnected){form.removeAttribute('aria-busy');controls.forEach(c=>c.disabled=false);submit.innerHTML=before;}}
 }
 async function loadProofs(){
  const transfer=details?.id,panel=sheet.querySelector('.peer-proof-content'),toggle=sheet.querySelector('[data-action="peer-proofs"]');
  if(!transfer||!panel||!toggle||toggle.disabled)return;
  if(toggle.getAttribute('aria-expanded')==='true'&&panel.dataset.loaded==='true'){toggle.setAttribute('aria-expanded','false');panel.hidden=true;return;}
  const read=++proofRead,session=ctx.session(),modal=modalRead;toggle.disabled=true;toggle.setAttribute('aria-expanded','true');panel.hidden=false;panel.innerHTML='<p role="status">جارٍ تحميل المرفقات…</p>';
  try{
   const rows=await backend.rpc('peer_proof_list',{p_transfer:transfer});
   if(session!==ctx.session()||modal!==modalRead||read!==proofRead||details?.id!==transfer||!panel.isConnected)return;
   if(!Array.isArray(rows)||rows.some(r=>!r.id||r.bucket!=='captain-peer-proofs'||typeof r.path!=='string'||!r.path))throw Error('تعذّر قراءة مرفقات التسليم.');
   proofRows=rows;panel.dataset.loaded='true';
   panel.innerHTML=`<p class="caption">المرفق دليل مساعد للمراجعة؛ الاعتماد مرتبط بالتحقق من الاستلام الفعلي.</p>${rows.map(r=>`<article class="peer-proof-file" data-peer-proof="${E(r.id)}"><span>${icon(r.mime_type==='application/pdf'?'note-pencil':'image')}</span><div><b>${E(r.name||'مرفق تسليم')}</b><small>${E(date(r.created_at))} · ${Number.isFinite(Number(r.size_bytes))?N(Number(r.size_bytes)/1024)+' ك.ب':''}</small><div class="peer-proof-link"></div><p class="peer-proof-error" role="alert"></p></div>${button('عرض','peer-proof-open',r.id,'secondary','arrow-left')}</article>`).join('')||'<p>لا توجد مرفقات تسليم لهذه العملية.</p>'}`;
  }catch(e){if(session===ctx.session()&&modal===modalRead&&panel.isConnected)panel.innerHTML=`<p class="peer-form-error" role="alert">${E(arabicError(e,'تعذّر تحميل المرفقات.'))}</p>`;}
  finally{if(toggle.isConnected)toggle.disabled=false;}
 }
 async function openProof(id){
  const proof=proofRows.find(p=>p.id===id),row=sheet.querySelector(`[data-peer-proof="${CSS.escape(id)}"]`),session=ctx.session(),modal=modalRead;
  if(!proof||!row)return;
  const button=row.querySelector('[data-action="peer-proof-open"]'),error=row.querySelector('.peer-proof-error'),link=row.querySelector('.peer-proof-link');
  if(button.disabled)return;button.disabled=true;error.textContent='';link.innerHTML='';
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session()||modal!==modalRead||!row.isConnected)return;
   const result=await backend.client.storage.from(proof.bucket).createSignedUrl(proof.path,60);
   if(session!==ctx.session()||modal!==modalRead||!row.isConnected)return;
   if(result.error||!result.data?.signedUrl)throw Error('تعذّر تجهيز المرفق. يمكن إعادة المحاولة.');
   let target,configured;try{target=new URL(result.data.signedUrl);configured=new URL(DELIVERY_CONFIG.supabaseUrl);}catch{throw Error('تعذّر التحقق من رابط المرفق.');}
   if(target.origin!==configured.origin||!['https:','http:'].includes(target.protocol))throw Error('تعذّر التحقق من رابط المرفق.');
   const linkTicket=crypto.randomUUID();link.dataset.ticket=linkTicket;
   link.innerHTML=`<a class="button text" href="${E(target.href)}" target="_blank" rel="noopener noreferrer">فتح المرفق الآن</a><small>رابط خاص صالح لمدة دقيقة.</small>`;
   window.open(target.href,'_blank','noopener,noreferrer');
   setTimeout(()=>{if(link.isConnected&&link.dataset.ticket===linkTicket)link.innerHTML='<small>انتهت مدة الرابط. يلزم الضغط على عرض لتجديده.</small>';},55000);
  }catch(e){if(row.isConnected&&session===ctx.session()&&modal===modalRead)error.textContent=arabicError(e,'تعذّر فتح المرفق.');}
  finally{if(button.isConnected)button.disabled=false;}
 }
 function filter(input,immediate=false){
  if(!PEER_ROUTES.includes(state.route))return;
  const key=input.dataset.peerFilter;if(!['search','status','captain_id','province_id','currency','kind','from','to'].includes(key))return;
  const st=current();reads[readKey()]++;st.filters[key]=input.value;st.offset=0;clearTimeout(timer);
  if(immediate)void load();else timer=setTimeout(()=>void load(),300);
 }
 async function exportRows(format,control){
  if(exporting||ctx.isBusy())return;
  const st=current(),route=state.route,session=ctx.session(),modal=modalRead,filters={...st.filters,kind:st.filters.kind||routeKind(route),direction:'all'},error=document.querySelector('.peer-export-error');
  exporting=true;const free=working(control,'جارٍ التصدير…');if(error)error.textContent='';
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session())return;
   const result=await backend.rpc('peer_transfer_export',{p_filters:filters});
   if(session!==ctx.session()||modal!==modalRead||!sheet.open)return;
   const rows=result?.rows,total=result?.total;
   if(!Array.isArray(rows)||!Number.isSafeInteger(total)||total<0||total>5000||rows.length!==total
     ||new Set(rows.map(r=>r.id)).size!==rows.length||!Number.isFinite(Date.parse(result.issued_at)))
    throw Error('تعذّر قراءة نسخة متطابقة من الكشف. يلزم تحديث القائمة وإعادة التصدير.');
   let bytes,type,ext;
   if(format==='pdf'){
    const labels={province:(state.data.provinces||[]).find(p=>p.id===filters.province_id)?.name,captain:state.data.captains.find(c=>c.id===filters.captain_id)?.name};
    await printPeerReport(peerPdfHtml(result,filters,labels));ctx.notify('جُهّز الكشف للطباعة أو الحفظ PDF.');ctx.setDirty(false);await ctx.closeSheet();return;
   }
   if(format==='xlsx'){
    bytes=await excelReport('peer',rows,result.issued_at);type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';ext='xlsx';
   }else{bytes=peerCsv(rows);type='text/csv;charset=utf-8';ext='csv';}
   if(session!==ctx.session()||modal!==modalRead||!sheet.open)return;
   const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');a.href=url;a.download=`NatureCare-peer-${filters.kind}.${ext}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
   ctx.notify(`جُهّز كشف ${counted(rows.length,'عملية','مطابق',{after:true})}.`);ctx.setDirty(false);await ctx.closeSheet();
  }catch(e){const target=sheet.querySelector('.peer-form-error')||error;if(target)target.textContent=arabicError(e,'تعذّر تصدير الكشف.');}
  finally{exporting=false;free();}
 }
 async function click(a,v){
  if(a==='peer-route'){clearTimeout(timer);state.peerTransfers.view='operations';delete state.peerTransfers[routeKind(v)].filters.kind;ctx.navigate(v);if(state.route===v)document.querySelector(`#page [data-action="peer-route"][data-value="${CSS.escape(v)}"]`)?.focus({preventScroll:true});return;}
  if(a==='peer-scope-all'){await load();return;}
  if(a==='peer-summary-retry'){await loadSummary();return;}
  if(a==='peer-home-open'){if(!['open','pending','disputed','overdue'].includes(v))return;state.peerTransfers.view='operations';state.peerTransfers.stock={...initial(),filters:{...initial().filters,status:v,kind:'all'}};ctx.navigate('peer-stock');return;}
  if(a==='peer-mode'){if(!['operations','requests','analytics'].includes(v))return;clearTimeout(timer);state.peerTransfers.view=v;if(v==='requests'&&state.route!=='peer-stock')ctx.navigate('peer-stock');else{ctx.render();await load();}return;}
  if(a==='peer-retry'){await load();return;}
  if(a==='peer-status'){const st=current();st.filters.status=st.filters.status===v?'all':v;st.offset=0;await load();return;}
  if(a==='peer-clear'){clearTimeout(timer);const st=current(),kind=st.filters.kind;st.filters={...initial().filters,...(kind&&{kind})};st.offset=0;await load();return;}
  if(a==='peer-page'){const st=current();if(st.loading)return;const next=Math.max(0,st.offset+(v==='next'?PEER_PAGE:-PEER_PAGE));if(v==='next'&&next>=st.result?.total)return;st.offset=next;await load();return;}
  if(a==='peer-notification'){state.peerTransfers.view='operations';operation=null;await open(v,'',true);return;}
  if(a==='peer-request-details'){await openRequest(v);return;}
  if(a==='peer-request-transfer'){state.peerTransfers.view='operations';ctx.navigate('peer-stock');await open(v);return;}
  if(a==='peer-proofs'){await loadProofs();return;}
  if(a==='peer-proof-open'){await openProof(v);return;}
  if(a==='peer-policy'){await openPolicies();return;}
  if(a==='peer-policy-person'){const row=state.peerTransfers.policies?.rows.find(r=>r.captain_id===v);if(row){modalRead++;ctx.openSheet(captainPolicyHtml(row,state.peerTransfers.policies.settings));}return;}
  if(['peer-details','peer-detail-refresh','peer-detail-back'].includes(a)){operation=null;await open(v);return;}
  if(a==='peer-operation'){
   modalRead++;
   if(!details||!adminActions[v]||!details.actions?.includes(v)||ctx.isBusy())return;
   operation={action:v,request:crypto.randomUUID(),revision:details.revision,id:details.id,payload:null};ctx.openSheet(operationHtml(details,v));return;
  }
  if(a==='peer-settings'){
   const session=ctx.session(),read=++modalRead;ctx.openSheet(`<div class="sheet-head"><h2 id="sheet-title">قواعد العمليات</h2>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body peer-loading" data-peer-opening="${read}" role="status">جارٍ تحميل القواعد…</div>`);
   try{const x=await backend.rpc('peer_transfer_settings',{p_settings:null});if(!validSettings(x))throw Error('تعذّر قراءة قواعد العمليات.');if(session===ctx.session()&&read===modalRead&&sheet.open&&sheet.querySelector(`[data-peer-opening="${read}"]`)){state.peerTransfers.settings=x;ctx.openSheet(settingsHtml(x));}}
   catch(e){if(session===ctx.session()&&read===modalRead&&sheet.open&&sheet.querySelector(`[data-peer-opening="${read}"]`))ctx.openSheet(`<div class="sheet-head"><h2 id="sheet-title">قواعد العمليات</h2>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body"><p role="alert">${E(arabicError(e))}</p>${button('إعادة المحاولة','peer-settings')}</div>`);}return;
  }
  if(a==='peer-export'){
   modalRead++;
   ctx.openSheet(`<div class="sheet-head"><h2 id="sheet-title">تصدير كشف العمليات</h2>${button('إغلاق','close','','icon-button','x')}</div><div class="sheet-body"><p>كل العمليات المطابقة للفلاتر الحالية، حتى 5,000 عملية. يحافظ الكشف على العملات والمرسل والمستلم ومرجع العملية.</p><div class="peer-export-options">${button('ملف Excel','peer-export-format','xlsx','primary','download-simple')}${button('ملف CSV','peer-export-format','csv','secondary','download-simple')}${button('PDF / طباعة','peer-export-format','pdf','secondary','download-simple')}</div><div class="peer-form-error" role="alert"></div></div>`);return;
  }
  if(a==='peer-export-format')await exportRows(v,sheet.querySelector(`[data-action="peer-export-format"][data-value="${v}"]`));
 }
 async function submit(form){
  if(form.id==='peer-captain-policy-form'){await saveCaptainPolicy(form);return;}
  if(!['peer-operation-form','peer-settings-form'].includes(form.id)||ctx.isBusy())return;
  const error=form.querySelector('.peer-form-error'),session=ctx.session();
  error.textContent='';
  let args;
  if(form.id==='peer-operation-form'){
   if(!operation||operation.id!==form.dataset.id||operation.action!==form.dataset.operation)return;
   const note=form.elements.note.value.trim();if(!note||!form.elements.verified.checked){error.textContent='يلزم إدخال سبب الإجراء وتأكيد التحقق من الأصول.';error.focus();return;}
   const payload={note,[adminActions[operation.action].flag]:true};
   if(operation.payload&&JSON.stringify(operation.payload)!==JSON.stringify(payload))operation.request=crypto.randomUUID();
   operation.payload=payload;args={p_id:operation.id,p_request:operation.request,p_revision:operation.revision,p_action:operation.action,p_payload:payload};
  }else{
   const x={stock_enabled:form.elements.stock_enabled.checked,cash_enabled:form.elements.cash_enabled.checked};
   for(const key of ['max_amount','daily_limit','reminder_hours','escalation_hours']){const raw=form.elements[key].value;x[key]=raw===''?null:Number(raw);if(x[key]!=null&&(!Number.isFinite(x[key])||x[key]<=0||(!['max_amount','daily_limit'].includes(key)&&!Number.isInteger(x[key]))||(['max_amount','daily_limit'].includes(key)&&Math.abs(x[key]*100-Math.round(x[key]*100))>0.000001))){error.textContent='يلزم إدخال حدود موجبة صحيحة أو تركها غير محددة.';error.focus();return;}}
   if(x.reminder_hours!=null&&x.escalation_hours!=null&&x.escalation_hours<x.reminder_hours){error.textContent='مهلة التصعيد لا تسبق مهلة التذكير.';error.focus();return;}
   const revision=state.peerTransfers.settings?.revision;if(Number.isSafeInteger(revision))x.revision=revision;
   args={p_settings:x};
  }
  const buttons=[...sheet.querySelectorAll('button,input,select,textarea')].filter(b=>!b.disabled),submit=form.querySelector('[type="submit"]'),old=submit.innerHTML;
  ctx.setBusy(true);form.setAttribute('aria-busy','true');buttons.forEach(b=>b.disabled=true);submit.innerHTML=`${icon('leaf')}<span>جارٍ حفظ المطابقة…</span>`;
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session())return;
   const result=await backend.rpc(form.id==='peer-operation-form'?'peer_transfer_action':'peer_transfer_settings',args);
   if(session!==ctx.session())return;
   ctx.setDirty(false);ctx.setBusy(false);
   if(form.id==='peer-settings-form'){state.peerTransfers.settings=result;await ctx.closeSheet();ctx.notify('حُفظت قواعد عمليات الكباتن.');}
   else{const id=operation.id;operation=null;await open(id,'سُجّل الإجراء بنجاح');}
   void load();
  }catch(e){if(session===ctx.session()&&form.isConnected){error.textContent=arabicError(e,'تعذّر الحفظ. يلزم التحقق من الاتصال وإعادة المحاولة بنفس العملية.');error.focus();}}
  finally{ctx.setBusy(false);if(form.isConnected){form.removeAttribute('aria-busy');buttons.forEach(b=>b.disabled=false);submit.innerHTML=old;}}
 }
 function reset(){clearTimeout(timer);modalRead++;proofRead++;summaryRead++;summaryInFlight=false;for(const key of Object.keys(reads))reads[key]++;details=null;operation=null;proofRows=[];}
 return {load,loadSummary,quietSummary,click,filter,submit,reset,policySearch,dismiss:()=>{modalRead++;proofRead++;proofRows=[];}};
}

export async function buildPeerWorkbook(Excel,rows,issuedAt){
    const book=new Excel.Workbook(),ws=book.addWorksheet('عمليات الكباتن',{views:[{rightToLeft:true,state:'frozen',ySplit:1}]});
    book.created=new Date(issuedAt);book.creator='NatureCare';ws.columns=headers.map(header=>({header,width:26}));ws.getRow(1).font={bold:true};for(const row of rows)ws.addRow(values(row));
    return book.xlsx.writeBuffer();
}
