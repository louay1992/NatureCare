import { escapeHTML as E, number as N, date, shortDate, counted, change } from './console-model.js';
import { badge, button, empty, icon, panelHead, listHead, noRows, clearButton } from './console-views.js';
import { transferWorkspace } from './console-transfers.js';
import { hasSupply, supplyPanel } from './console-supply.js';
import { pager, PAGE_SIZES } from './console-pager.js';
import {onPhone,phoneTools,phoneFilters,clearFilters,phoneSheet,phoneSearch,phoneCard,phoneCards,quietHead,foldPanel} from './console-phone-lists.js';
import {heads,sortField} from './console-sort.js';
import {runoutWorkspace,stockViews,shelfState,daysOf,whyNoDays} from './console-runout.js';

export const STOCK_PAGE_SIZE = 50;
export const blankStock = () => ({
  view:'', warehouse:'', warehouses:null, tab:'inventory', search:'', category:'', availability:'all', sort:'urgent',
  offset:0, movementOffset:0, pageSize:STOCK_PAGE_SIZE, page:null, movements:null, loading:false, error:'', packed:null,
  paging:null, pageError:'', failed:null,
  // days: what the proposed transfer of this warehouse is counted from; plain: the server does not know it (console-stock-days.js).
  days:null, plain:false
});
export const blankInvoices = () => ({
  warehouse:'', status:'all', search:'', offset:0, page:null, loading:false, error:'', paging:null, pageError:'', failed:null
});

export function stockQuery(state, offset=state.offset, limit=state.pageSize||STOCK_PAGE_SIZE) {
  return {p_warehouse:state.warehouse,p_search:state.search,p_category:state.category||null,
    p_state:state.availability,p_sort:state.sort==='urgent'?'name':state.sort,p_offset:offset,p_limit:limit};
}

/** A captain's warehouse on a server that says how long its products last. */
const lasting = (s,w=s.stock.warehouses?.find(x=>x.id===s.stock.warehouse)) => !!w&&!w.main&&w.out!=null&&!s.runout?.missing&&!s.stock.plain;
const inDays = s => lasting(s)&&s.stock.sort==='urgent'&&['all','short','out','low'].includes(s.stock.availability);
/** What the list on screen is read with: [function, arguments]. What runs out first comes from the server in its order, with its
    days; the other orders, and the states it does not know, are the list as it always was. */
export const stockRead = s => inDays(s)?['admin_stock_runout',{...stockQuery(s.stock),p_sort:'urgent'}]:['admin_inventory_page',stockQuery(s.stock)];
/** A page of that list. What was never stocked here stands after everything else: it is left out, and out of the total. */
export const stockPage = page => page?.counts ? {...page,total:page.total-(page.total===page.counts.all?page.counts.none:0),
  rows:page.rows.filter(r=>r.state!=='none').map(r=>({...r,qty:Number(r.available)+Number(r.reserved)}))} : page;
/** The warehouse whose proposed transfer stands on this page, or ''. */
export const fillTarget = s => {const w=s.stock.warehouses?.find(x=>x.id===(s.stock.warehouse||(s.stock.view==='runout'?s.runout.warehouse:'')));return lasting(s,w)?w.id:'';};

// What a row says of its product here. A server with one rule for what is low (console-runout.js) says it itself.
const rowState = row => row.state ? shelfState(row.state) : stockStates[row.stock_state];
const lowWords = w => w.out==null ? 'منخفض أو نافد' : 'مواضع منخفضة أو نافدة';
const stockStates = {low:['منخفض','amber'],out:['نفد','red'],ok:['متوفر','green']};
export const invoiceStates = {pending:['بانتظار الاعتماد','amber'],approved:['معتمدة','green'],rejected:['مرفوضة','red']};
// A captain's own invoice (captain 3.3.0 sends it from the product gallery with this source) is told apart from the
// administration's, so it is clear who brought the goods in.
export const SELF_INVOICE_SOURCE='فاتورة ذاتية من الكابتن';
export const selfInvoice = invoice => invoice?.submitted_by_admin===false&&!invoice.legacy;
export const invoiceOrigin = invoice => selfInvoice(invoice)?badge('ذاتية · كابتن','blue'):'';
export const invoiceSource = invoice => invoice.source===SELF_INVOICE_SOURCE?'':invoice.source;
const movementKinds = {invoice:'إدخال فاتورة',adjust:'تسوية جرد',sale:'صرف بيع',return:'مرتجع',
  transfer_in:'مناقلة واردة',transfer_out:'مناقلة صادرة',unpack:'تفكيك',pack:'تجميع'};

const select = (label,key,options,value,kind='stock') => `<label class="field compact"><span>${label}</span>
  <select data-${kind}-field="${key}">${options.map(([id,name])=>`<option value="${E(id)}"${id===value?' selected':''}>${E(name)}</option>`).join('')}</select></label>`;
const search = (label,value,kind) => `<label class="page-search inventory-search">${icon('magnifying-glass')}
  <input type="search" maxlength="120" aria-label="${E(label)}" placeholder="${E(label)}" data-${kind}-search value="${E(value)}"></label>`;

// The shared pager (console-pager.js) under an inventory table. `page` is the page on screen (its offset is the one the
// server answered); `model` carries the page still loading and a failed fetch, so the table stays while it loads.
export function stockPager(page,action,model={},{size=STOCK_PAGE_SIZE,sizes=null,noun='',offset=page?.offset}={}) {
  return pager({total:page?.total,offset:offset??0,size,action,noun,sizes,reload:'inventory-retry',label:'صفحات الجدول',
    pending:model.loading?model.paging:null,error:model.pageError,failed:model.failed});
}
// A paged table dims and keeps its rows while the next page loads.
export const paged = (model,table) => `<div class="paged${model.loading?' is-loading':''}"${model.loading?' aria-busy="true"':''}>${table}</div>`;

/** How fast a product sells here, to one decimal; to two where that would be nothing. */
export const perDay = v => `يُباع <b>${N(v,{max:v<.1?2:1})}</b> يوميًا`;
// A captain warehouse with low or empty products offers a transfer draft from the main warehouse for exactly those.
export const lowTransfer = (w,style='secondary') => !w.main&&Number(w.low)>0?button('مناقلة للمنخفض','transfer-low',w.id,style,'truck'):'';

/** What fills a captain's warehouse at once: the proposed transfer with its number, its room while it is read, or on a server
    without it the draft of the low products. */
export function fillWarehouse(s,w) {
  if (!w||!lasting(s,w)) return w?lowTransfer(w):'';
  if (s.scoped&&s.permissions?.get('transfers')!=='write') return '';
  const d=s.stock.days?.warehouse===w.id?s.stock.days:null;
  if (!d||d.loading&&!d.draft) return '<div class="rs-entry" aria-hidden="true"><i class="rs-room"></i></div>';
  return d.draft?d.entry(d.draft,w.id):`<div class="rs-entry" data-restock>${lowTransfer(w)}</div>`;
}

// A second, explicit action only for turning off an in-progress count. On a phone its explanation unfolds, and what turning
// it off does is always read whole.
// Never show a guessed setting to an older server or expose a write to readers.
export function quickCountPanel(s) {
  const q = s.data?.stockAttention?.quick_count, st = s.stock;
  if (typeof q?.enabled !== 'boolean' || !Number.isSafeInteger(q.revision)) return '';
  const writable = !s.scoped || s.permissions?.get('stock') === 'write';
  const ask = q.enabled && st.confirmQuick === q.revision;
  const caption = ask
    ? 'سيُغلق العدّ الجاري ويختفي من تطبيق جميع الكباتن. يمكنهم استئناف المسودة في الجلسة نفسها عند إعادة التفعيل.'
    : 'يعدّ الكابتن الموجود فعلًا ويراجع الفروقات دون تغيير رصيد المخزون.';
  const state = badge(q.enabled ? 'متاح للكباتن' : 'مخفي عن الكباتن', q.enabled ? 'green' : 'gray');
  const controls = !writable ? '' : st.savingQuick
    ? '<span role="status">جارٍ حفظ الإعداد…</span>'
    : ask ? button('تأكيد الإيقاف','inventory-quick-save',q.revision,'primary','pause') + button('رجوع','inventory-quick-cancel','','text')
    : q.enabled ? button('إيقاف وإخفاء','inventory-quick-ask',q.revision,'secondary','pause')
      : button('تفعيل وإظهار','inventory-quick-save',q.revision,'primary','eye');
  const error = st.quickError ? `<p class="form-error padded" role="alert">${E(st.quickError)}</p>` : '';
  return `<section class="panel" aria-label="العدّ السريع" aria-busy="${!!st.savingQuick}">
    ${onPhone() ? foldPanel('quick-count','العدّ السريع للكباتن',state,`<p class="pl-fold-text">${E(caption)}</p>${controls?`<div class="button-row wrap">${controls}</div>`:''}${error}`,!!(ask||error))
      : panelHead('العدّ السريع للكباتن',caption,`<div class="button-row wrap">${state}${controls}</div>`)+error}</section>`;
}

function warehouseDirectory(s) {
  const stock = s.stock;
  if (stock.error) return inventoryError(stock.error,'inventory-retry');
  if (!stock.warehouses) return '<p class="padded" role="status">جارٍ تحميل المستودعات…</p>';
  if (!stock.warehouses.length) return noRows({title:'لا مستودعات بعد',text:'لكل كابتن مستودع يخرج منه طلبه.',icon:'warehouse'});
  if (onPhone()) return `<section class="panel">${listHead('دليل المستودعات')}${phoneCards(stock.warehouses.map(w=>phoneCard({attrs:`data-warehouse-row="${E(w.id)}"`,title:w.name,
    tag:`<span data-live-state>${w.low?badge('منخفض أو نافد '+N(w.low),'amber'):w.main?badge('رئيسي','green'):''}</span>`,lines:[[w.main&&w.low?'رئيسي':'',w.province,w.captains,counted(w.products,'صنف','موجود')].filter(Boolean).join(' · ')],
    action:'inventory-warehouse',value:w.id,label:'عرض مخزون '+w.name,foot:lowTransfer(w)})),'المستودعات')}</section>`;
  // The list is whole here, and read again while it is on screen: it keeps the order of the press.
  const th=heads(s,'warehouses'),rows=s.sorts?.arrange('warehouses',stock.warehouses,{name:w=>w.name,province:w=>w.province,captain:w=>w.captains,products:w=>Number(w.products),low:w=>Number(w.low)||null})||stock.warehouses;
  return `<section class="panel">${panelHead('دليل المستودعات')}
    <div class="table-scroll stock-data"><table><thead><tr>${th('name','المستودع')}${th('province','المحافظة')}${th('captain','الكابتن')}${th('products','أصناف موجودة')}${th('low',lowWords(rows[0]))}<th></th></tr></thead>
    <tbody>${rows.map(w=>`<tr data-warehouse-row="${E(w.id)}"><td><strong>${E(w.name)}</strong>${w.main?badge('رئيسي','green'):''}</td>
      <td>${E(w.province||'—')}</td><td>${E(w.captains||'—')}</td><td>${N(w.products)}</td>
      <td data-live-state>${w.low?badge(N(w.low),'amber'):'—'}</td>
      <td><span class="row-actions">${lowTransfer(w,'text')}${button('عرض المخزون','inventory-warehouse',w.id,'text','arrow-left')}</span></td></tr>`).join('')}</tbody></table></div></section>`;
}

export function inventoryError(message, action) {
  return `<div class="inventory-status" role="alert"><p>${E(message)}</p>${button('إعادة المحاولة',action)}</div>`;
}

export function movementTable(data,offset,action='inventory-move-page',model={}) {
  if (!data?.rows.length) return empty('لا حركات بعد','تظهر هنا كل كمية تدخل إلى هذا المخزون أو تخرج منه.','','','clock-counter-clockwise');
  if (onPhone()) return `${paged(model,phoneCards(data.rows.map(m=>phoneCard({attrs:`data-movement-row="${E(m.id)}"`,title:m.name,tag:`<b class="amount">${change(m.qty)}</b>`,
    lines:[`${movementKinds[m.kind]||m.kind} · ${date(m.created_at)}`,m.note&&{short:m.note}],side:m.qty_after==null?'':`${m.qty_before==null?'':'قبلها '+N(m.qty_before)+' · '}بعدها ${N(m.qty_after)}`,
    flags:m.inventory_invoice_id?button(m.reference||'فاتورة','invoice-view',m.inventory_invoice_id,'text'):m.stock_transfer_id?button('مناقلة '+N(m.transfer_no),'transfer-view',m.stock_transfer_id,'text'):m.order_no?`<small>طلب ${N(m.order_no)}</small>`:''})),'حركات المخزون'))}
  ${stockPager(data,action,model,{offset:data.offset??offset,noun:'حركة'})}`;
  return `${paged(model,`<div class="table-scroll stock-data"><table><thead><tr><th>المنتج</th><th>الحركة</th><th>الكمية</th><th>قبل</th><th>بعد</th><th>المصدر والتوقيت</th></tr></thead>
  <tbody>${data.rows.map(m=>`<tr data-movement-row="${E(m.id)}"><td>${E(m.name)}</td><td>${E(movementKinds[m.kind]||m.kind)}</td>
    <td><b>${change(m.qty)}</b></td><td>${m.qty_before==null?'—':N(m.qty_before)}</td>
    <td>${m.qty_after==null?'—':N(m.qty_after)}</td><td><strong>${m.inventory_invoice_id?button(m.reference||'فاتورة','invoice-view',m.inventory_invoice_id,'text'):m.stock_transfer_id?button('مناقلة '+N(m.transfer_no),'transfer-view',m.stock_transfer_id,'text'):m.order_no?'طلب '+N(m.order_no):'—'}</strong>
      <small class="inventory-note">${E(date(m.created_at))}${m.note?' · '+E(m.note):''}</small></td></tr>`).join('')}</tbody></table></div>`)}
  ${stockPager(data,action,model,{offset:data.offset??offset,noun:'حركة'})}`;
}

export function warehouseWorkspace(s) {
  const st = s.stock;
  // A failed reading says so alone: an empty panel beside it would claim that nothing was asked for.
  if (!st.warehouse&&st.view==='runout') return stockViews(s)+runoutWorkspace(s);
  if (!st.warehouse) return stockViews(s)+quickCountPanel(s)+(st.error&&!hasSupply(s)?'':supplyPanel(s))+warehouseDirectory(s);
  const w = st.warehouses?.find(row=>row.id===st.warehouse) || s.data.warehouses.find(row=>row.id===st.warehouse);
  if (!w) return st.error?inventoryError(st.error,'inventory-retry'):'<p role="status">جارٍ تحميل المستودع…</p>';
  const header = `<section class="panel warehouse-profile"><div>
    ${button(st.view==='runout'?'ينفد قريبًا':'كل المستودعات','inventory-warehouse','','text','caret-left')}
    <h2>${E(w.name)}</h2><p>${E([w.province,w.captains].filter(Boolean).join(' · '))}</p></div>
    <div class="warehouse-counts"><span><b>${w.products==null?'—':N(w.products)}</b>أصناف موجودة</span>
      ${w.out!=null&&w.low>0?`<button type="button" class="count-open" data-action="stock-short" data-value="${E(w.id)}"><b>${N(w.low)}</b>${lowWords(w)}</button>`:`<span><b>${w.low==null?'—':N(w.low)}</b>${lowWords(w)}</span>`}${onPhone()&&lasting(s,w)?'':fillWarehouse(s,w)}</div>
  </section><nav class="segmented compact-tabs inventory-tabs" aria-label="أقسام المستودع">
    ${[['inventory','المخزون'],['movements','الحركات'],['invoices','الفواتير'],['transfers','المناقلات']].map(([key,label])=>
      `<button type="button" class="button ${st.tab===key?'selected':'plain'}" aria-pressed="${st.tab===key}" data-action="inventory-tab" data-value="${key}">${label}</button>`).join('')}
    </nav>`;
  const shelf = onPhone()&&lasting(s,w)?(fill=>fill&&`<div class="rs-shelf">${fill}</div>`)(fillWarehouse(s,w)):'';
  if (st.tab==='invoices') return header+invoiceWorkspace(s,true)+shelf;
  if (st.tab==='transfers') return header+transferWorkspace(s,true)+shelf;
  if (st.tab==='movements') return header+`<section class="panel">${quietHead('سجل الحركات','يمكن اختيار منتج من جدول المخزون للاطلاع على حركاته وحده.')}
    ${st.error?inventoryError(st.error,'inventory-retry'):st.loading&&!st.movements?'<p class="padded" role="status">جارٍ تحميل الحركات…</p>':movementTable(st.movements,st.movementOffset,'inventory-move-page',st)}</section>`+shelf;
  const action = `<div class="inventory-actions">${button('تصدير النتائج Excel','export-inventory',w.id)}${button('استيراد جرد','select-inventory',w.id)}
    <input hidden id="inventory-file" type="file" accept=".xlsx"></div>`;
  const choices=`${select('الصنف','category',[['','كل الأصناف'],...s.data.categories.map(p=>[p.id,p.name])],st.category)}
    ${select('التوفر','availability',[['all','كل الحالات'],['available','متوفر للبيع'],...(w.out==null?[]:[['short','منخفض أو نافد']]),['low','منخفض'],['out','نافد'],...(w.none==null?[]:[['none','لم يُخزَّن']])],st.availability)}
    ${select('الترتيب','sort',[...(lasting(s)&&(inDays(s)||st.sort!=='urgent')?[['urgent','ينفد أولًا']]:[]),['name','الاسم'],['quantity','الأكثر توفرًا'],['recent','آخر حركة']],inDays(s)?'urgent':stockQuery(st).p_sort)}`;
  if (onPhone()) return header+`<section class="panel">${listHead('أصناف المستودع')}
    ${phoneTools(phoneSearch('maxlength="120" data-stock-search',st.search,'البحث باسم المنتج أو رمزه'),
      phoneFilters('stock-filters',choices,{active:[st.category,st.availability&&st.availability!=='all'].filter(Boolean).length,clear:clearFilters('list-clear','stock'),count:st.page?counted(st.page.total,'صنف'):''}),
      phoneSheet('stock-tools','أدوات المخزون',`${icon('dots-three')}<span class="sr-only">أدوات المخزون</span>`,`<div class="pl-menu">${action}</div>`))}
    ${stockResults(s)}
  </section>`+shelf;
  return header+`<section class="panel">${panelHead('أصناف المستودع','المتاح للبيع = الموجود فعليًا ناقص المحجوز.',action)}
    <div class="inventory-toolbar">${search('البحث باسم المنتج أو رمزه',st.search,'stock')}
    ${choices}</div>
    ${stockResults(s)}
  </section>`;
}

// The pair of a pack just opened or assembled is lit once: later draws of the page leave it as any other row.
const PACKED_MS=2500;
// How long a product lasts here: nothing is left of it (then how fast it sells), or why its days cannot be said.
const SOON=14;
function lastsHere(s,row,word='') {
  const line=row.available<1&&s.stock.days?.draft&&[...s.stock.days.draft.items,...s.stock.days.draft.more].find(i=>i.product_id===row.product_id);
  if (row.available<1) return line?.daily!=null?perDay(line.daily):row.days_reason?E(whyNoDays(row)):'—';
  return row.days_left==null?E(whyNoDays(row)):`${word}<b class="rs-left${row.days_left<=SOON?' is-soon':''}">${E(daysOf(row.days_left))}</b>`;
}
const boxesHere = (s,row) => row.openable>0?`<span class="pack-strip is-sachet">${icon('package')}<span class="pack-strip-text">داخل العلب ${counted(row.openable,'ظرف')}</span></span><span class="pack-actions">${button('فتح علبة','inventory-pack','open:'+row.product_id,'text','box-arrow-up')}</span>`:'';
function daysResults(s,packed) {
  const st=s.stock,th=heads(s,'stock:days'),lit=row=>packed?.id===row.product_id||packed?.pair===row.product_id?` data-packed style="--since:${Math.round(packed.at-performance.now())}ms"`:'';
  const foot=stockPager(st.page,'inventory-page',st,{size:st.pageSize||STOCK_PAGE_SIZE,sizes:PAGE_SIZES,noun:'منتج'})
    +(st.page.offset+(st.pageSize||STOCK_PAGE_SIZE)>=st.page.total?'<p class="rs-others">ما توقف بيعه وما لم يُخزَّن هنا يظهر في ترتيب الاسم.</p>':'');
  if (onPhone()) return `<p class="rs-count">${counted(st.page.total,'منتج')} · ينفد أولًا</p>${paged(st,phoneCards(st.page.rows.map(row=>phoneCard({attrs:`data-stock-row="${E(row.product_id)}"${lit(row)}`,cls:'rs-card',
    title:row.name,flags:`${row.available<1?badge('نفد','red'):badge('المتاح '+N(row.available),rowState(row)[1])}${row.incoming?`<small class="rs-coming">${icon('truck')} في الطريق ${N(row.incoming)}</small>`:''}<span class="rs-card-days">${lastsHere(s,row,'يكفي ')}</span>`,
    action:'inventory-product',value:row.product_id,label:'سجل حركة '+row.name,foot:boxesHere(s,row)})),'أصناف المستودع'))}${foot}`;
  return `${paged(st,`<div class="table-scroll stock-data rs-table"><table><thead><tr>${th('name','المنتج')}<th scope="col">الصنف</th><th scope="col">الموجود</th><th scope="col">المحجوز</th>${th('quantity','المتاح')}${th('days','يكفي')}<th scope="col">في الطريق</th><th></th></tr></thead>
  <tbody>${st.page.rows.map(row=>`<tr data-stock-row="${E(row.product_id)}"${lit(row)}><td><strong>${E(row.name)}</strong><small class="inventory-code" dir="ltr">${E(row.code)}</small>${boxesHere(s,row)}</td>
    <td>${E(row.category||'—')}</td><td>${N(row.qty)}</td><td>${N(row.reserved)}</td><td>${badge(N(row.available)+' · '+(row.available<1?'نفد':rowState(row)[0]),rowState(row)[1])}</td>
    <td class="rs-lasts">${lastsHere(s,row)}</td><td>${row.incoming?N(row.incoming):'—'}</td><td>${button('سجل الحركة','inventory-product',row.product_id,'text')}</td></tr>`).join('')}</tbody></table></div>`)}${foot}`;
}
export const daysWait = n => `<div class="rs-wait" role="status"><span class="sr-only">جارٍ قراءة كم يكفي المخزون…</span>${'<i></i>'.repeat(n)}</div>`;
function stockResults(s) {
  const st=s.stock,th=heads(s,lasting(s)?'stock:days':'stock');
  const packed=st.packed&&performance.now()-st.packed.at<PACKED_MS?st.packed:null;
  if (st.error) return inventoryError(st.error,'inventory-retry');
  if (st.loading&&!st.page) return inDays(s)?daysWait(6):'<p class="padded" role="status">جارٍ البحث في المخزون…</p>';
  if (!st.page?.rows.length) return noRows({filtered:!!(st.search?.trim()||st.category||st.availability&&st.availability!=='all'),clear:clearButton('list-clear','stock'),title:'لا أصناف في هذا المستودع بعد',text:'تدخل الكميات بفاتورة منتجات أو بمناقلة من مستودع آخر.',icon:'package'});
  if (st.page.counts) return daysResults(s,packed);
  if (onPhone()) return `${paged(st,phoneCards(st.page.rows.map(row=>phoneCard({attrs:`data-stock-row="${E(row.product_id)}"${packed?.id===row.product_id||packed?.pair===row.product_id?` data-packed style="--since:${Math.round(packed.at-performance.now())}ms"`:''}`,
    title:row.name,tag:badge(N(row.available)+' · '+rowState(row)[0],rowState(row)[1]),
    lines:[{html:[row.code?`<bdi>${E(row.code)}</bdi>`:'',E(row.category||'')].filter(Boolean).join(' · ')},`الموجود ${N(row.qty)} · المحجوز ${N(row.reserved)}${row.last_movement?' · آخر حركة '+date(row.last_movement):''}`],
    action:'inventory-product',value:row.product_id,label:'سجل حركة '+row.name,foot:packStrip(row)})),'أصناف المستودع'))}
    ${stockPager(st.page,'inventory-page',st,{size:st.pageSize||STOCK_PAGE_SIZE,sizes:PAGE_SIZES,noun:'صنف'})}`;
  return `${paged(st,`<div class="table-scroll stock-data"><table><thead><tr>${th('name','المنتج')}<th>الصنف</th><th>الموجود</th><th>المحجوز</th>${th('quantity','المتاح')}${th('recent','آخر حركة')}<th></th></tr></thead>
  <tbody>${st.page.rows.map(row=>`<tr data-stock-row="${E(row.product_id)}"${packed?.id===row.product_id||packed?.pair===row.product_id?` data-packed style="--since:${Math.round(packed.at-performance.now())}ms"`:''}><td><strong>${E(row.name)}</strong><small class="inventory-code" dir="ltr">${E(row.code)}</small>${packStrip(row)}</td>
    <td>${E(row.category||'—')}</td><td>${N(row.qty)}</td><td>${N(row.reserved)}</td>
    <td>${badge(N(row.available)+' · '+rowState(row)[0],rowState(row)[1])}</td>
    <td>${row.last_movement?E(date(row.last_movement)):'—'}</td><td>${button('سجل الحركة','inventory-product',row.product_id,'text')}</td></tr>`).join('')}</tbody></table></div>`)}
    ${stockPager(st.page,'inventory-page',st,{size:st.pageSize||STOCK_PAGE_SIZE,sizes:PAGE_SIZES,noun:'صنف'})}`;
}

export function invoiceWorkspace(s, scoped=false) {
  const inv = s.invoices;
  const warehouse = scoped?s.stock.warehouse:inv.warehouse;
  const phone=onPhone(),add=button('فاتورة جديدة','invoice-new',warehouse,phone?'primary icon-button':'primary','plus');
  const choices=`${scoped?'':select('المستودع','warehouse',[['','كل المستودعات'],...s.data.warehouses.map(w=>[w.id,w.name])],inv.warehouse,'invoice')}
    ${select('الحالة','status',[['all','كل الحالات'],...Object.entries(invoiceStates).map(([key,labels])=>[key,labels[0]])],inv.status,'invoice')}${phone?sortField(s,'invoices'):''}`,th=heads(s,'invoices');
  return `<section class="panel">${phone?`${listHead('فواتير المنتجات')}${phoneTools(phoneSearch('maxlength="120" data-invoice-search',inv.search,'البحث برقم الفاتورة أو المرجع أو المصدر'),
      phoneFilters('invoice-filters',choices,{active:[!scoped&&inv.warehouse,inv.status&&inv.status!=='all'].filter(Boolean).length,clear:clearFilters('list-clear','invoices'),count:inv.page?counted(inv.page.total,'فاتورة'):''}),add)}`
    :`${(scoped?panelHead:listHead)('فواتير المنتجات','تدخل البنود إلى المخزون عند اعتماد الفاتورة.',add)}
    <div class="inventory-toolbar">${search('البحث برقم الفاتورة أو المرجع أو المصدر',inv.search,'invoice')}
    ${choices}</div>`}
    ${inv.error?inventoryError(inv.error,'inventory-retry'):inv.loading&&!inv.page?'<p class="padded" role="status">جارٍ تحميل الفواتير…</p>':
      inv.page?.rows.length?phone?`${paged(inv,phoneCards(inv.page.rows.map(row=>phoneCard({action:'invoice-view',value:row.id,attrs:`data-invoice-row="${E(row.id)}"`,
        title:row.invoice_no?'فاتورة #'+row.invoice_no:row.reference,tag:`<span data-live-state>${badge(...invoiceStates[row.status])}</span>`,
        lines:[`${row.warehouse_name} · ${row.submitter_name}${selfInvoice(row)?' · فاتورة ذاتية':''}`,{html:`${shortDate(row.received_on)} · ${counted(row.lines,'صنف')}${row.invoice_no&&row.reference?` · <bdi>${E(row.reference)}</bdi>`:''}${invoiceSource(row)?' · '+E(invoiceSource(row)):''}`}]})),'فواتير المنتجات'))}${stockPager(inv.page,'invoice-page',inv,{noun:'فاتورة'})}`:`${paged(inv,`<div class="table-scroll stock-data"><table><thead><tr>${th('number','رقم الفاتورة والمرجع')}${th('warehouse','المستودع')}${th('sender','المُرسل')}${th('received','تاريخ الاستلام')}${th('lines','الأصناف')}${th('status','الحالة')}<th></th></tr></thead><tbody>
      ${inv.page.rows.map(row=>`<tr data-invoice-row="${E(row.id)}"${selfInvoice(row)?' class="self-invoice"':''}><td><strong>${E(row.invoice_no?'#'+row.invoice_no:row.reference)}</strong><small class="inventory-note">${E([row.invoice_no?row.reference:'',invoiceSource(row)].filter(Boolean).join(' · '))}</small></td>
        <td>${E(row.warehouse_name)}</td><td>${E(row.submitter_name)} ${invoiceOrigin(row)}</td><td><b class="nowrap">${shortDate(row.received_on)}</b></td><td>${N(row.lines)}</td>
        <td data-live-state>${badge(...invoiceStates[row.status])}</td><td>${button('عرض الفاتورة','invoice-view',row.id,'text','arrow-left')}</td></tr>`).join('')}
      </tbody></table></div>`)}${stockPager(inv.page,'invoice-page',inv,{noun:'فاتورة'})}`:noRows({filtered:!!(inv.search?.trim()||!scoped&&inv.warehouse||inv.status&&inv.status!=='all'),clear:clearButton('list-clear','invoices'),title:'لا فواتير بعد',text:'تدخل البضاعة إلى المستودع بفاتورة، وتظهر الفواتير هنا.',icon:'list'})}</section>`;
}

// ---- Boxes that open into sachets (docs/packs.ar.md) ----
// A box and its sachet are two products; admin_inventory_page gives each of their rows the pair's numbers in this
// warehouse (pack: box and sachet, each on hand and free, can_open, can_assemble, role). The row says which one it is,
// what is opened or closed beside it, and offers «فتح علبة» and «تجميع ظروف» (stock write; hidden for reading staff).
export function packStrip(row) {
  const p=row.pack;if(!p?.box||!p?.sachet)return '';
  const box=p.role==='box';
  const pair=box?`علبة من ${counted(p.size,'ظرف','',{after:true})} · ظرفها «${E(p.sachet.name)}»`:`ظرف من «${E(p.box.name)}» · ${counted(Number(p.size),'ظرف')} في العلبة`;
  const other=box?`المفتوح ${counted(Number(p.sachet.on_hand)||0,'ظرف')}`:`المغلق ${counted(Number(p.box.on_hand)||0,'علبة')}`;
  return `<span class="pack-strip ${box?'is-box':'is-sachet'}">${icon('package')}<span class="pack-strip-text">${pair}<small>${E(other)}</small></span></span>
    <span class="pack-actions">${button('فتح علبة','inventory-pack','open:'+row.product_id,'text','box-arrow-up')}${button('تجميع ظروف','inventory-pack','assemble:'+row.product_id,'text','box-arrow-down')}</span>`;
}
// The pair after opening or assembling some boxes.
export function packAfter(p,mode,boxes) {
  const k=Math.max(0,Number(boxes)||0),units=k*Number(p.size),sign=mode==='open'?1:-1;
  return {box:Number(p.box.on_hand)-sign*k,sachet:Number(p.sachet.on_hand)+sign*units};
}
export const packMax=(p,mode)=>Math.max(0,Number(mode==='open'?p.can_open:p.can_assemble)||0);
// Why nothing can be opened or assembled now, in the server's own terms (reserved stock never opens or closes).
function packBlocked(p,mode) {
  if(mode==='open')return Number(p.box.on_hand)>0?`العلب المغلقة هنا (${counted(Number(p.box.on_hand),'علبة')}) محجوزة كلها لطلبات، والمحجوز لا يُفتح.`:'لا علب مغلقة من «'+p.box.name+'» في هذا المستودع.';
  return `الظروف المفتوحة المتاحة ${N(Number(p.sachet.free)||0)} فقط، والعلبة من ${counted(p.size,'ظرف','',{after:true})}.`;
}
function packReserved(p,mode) {
  const box=Number(p.box.on_hand)-Number(p.box.free),sachet=Number(p.sachet.on_hand)-Number(p.sachet.free);
  if(mode==='open'&&box>0)return `${counted(box,'علبة')} محجوزة لطلبات لا تُفتح.`;
  if(mode==='assemble'&&sachet>0)return `${counted(sachet,'ظرف')} محجوزة لطلبات لا تعود علبة.`;
  return '';
}
const PACK_MODES=[['open','فتح علبة','box-arrow-up'],['assemble','تجميع ظروف','box-arrow-down']];
// The sheet: the action, the pair with its two numbers, how many boxes (a stepper up to what is free), the pair after,
// and the confirm button that says exactly what it will do.
export function packSheet(p,{mode,warehouse,product}) {
  const max=packMax(p,mode),boxes=max?1:0;
  return `<header class="sheet-head"><div><span class="eyebrow">NATURECARE · المخزون</span><h2 id="sheet-title" tabindex="-1">العلب والظروف</h2><p>${E(warehouse||'')}</p></div>${button('إغلاق','close','','icon-button','x')}</header>
  <form id="pack-form" class="pack-sheet" data-product="${E(product)}" data-mode="${mode}" novalidate aria-busy="false">
   <div class="sheet-body pack-body">
    <div class="offer-seg pack-mode" role="radiogroup" aria-label="الإجراء">${PACK_MODES.map(([v,l,i])=>`<label class="offer-seg-opt"><input type="radio" name="mode" value="${v}" ${v===mode?'checked':''}>${icon(i)}<span>${l}</span></label>`).join('')}</div>
    <div class="pack-pair" data-flow="${mode}">
     <div class="pack-tile is-box"><span class="pack-tile-art" aria-hidden="true">${icon('package')}</span><b>${E(p.box.name)}</b><small>علب مغلقة</small><strong><bdi data-pack-box>${N(Number(p.box.on_hand)||0)}</bdi></strong><small>الحر منها <bdi data-pack-box-free>${N(Number(p.box.free)||0)}</bdi></small></div>
     <span class="pack-flow" aria-hidden="true">${icon('arrow-left')}<small>× ${N(Number(p.size))}</small></span>
     <div class="pack-tile is-sachet"><span class="pack-tile-art" aria-hidden="true">${icon('stack')}</span><b>${E(p.sachet.name)}</b><small>ظروف مفتوحة</small><strong><bdi data-pack-sachet>${N(Number(p.sachet.on_hand)||0)}</bdi></strong><small>الحر منها <bdi data-pack-sachet-free>${N(Number(p.sachet.free)||0)}</bdi></small></div>
    </div>
    <div class="field pack-count"><label for="pack-boxes">عدد العلب</label>
     <div class="pack-stepper"><button type="button" class="pack-step" data-action="inventory-pack-step" data-value="-1" aria-label="علبة أقل">${icon('minus')}</button><input id="pack-boxes" name="boxes" type="text" inputmode="numeric" dir="ltr" autocomplete="off" enterkeyhint="done" value="${boxes}" aria-describedby="pack-help pack-error"><button type="button" class="pack-step" data-action="inventory-pack-step" data-value="1" aria-label="علبة أكثر">${icon('plus')}</button>
      <button type="button" class="offer-chip-btn pack-all" data-action="inventory-pack-step" data-value="max">الكل <bdi data-pack-max>${N(max)}</bdi></button></div>
     <small class="field-help" id="pack-help" data-pack-help></small>
    </div>
    <p class="pack-after" data-pack-after aria-live="polite"></p>
    <p class="pack-note" data-pack-note></p>
    <p class="form-error pack-error" id="pack-error" role="alert" data-pack-error></p>
   </div>
   <footer class="sheet-footer">${button('رجوع','close','','secondary')}<button type="submit" class="button primary" data-pack-submit>${icon('check')}<span></span></button></footer>
  </form>`;
}
// Keeps the sheet in step with its action and count. Returns the count to send, or null when it cannot be sent.
export function packSync(form,p) {
  const mode=form.querySelector('[name=mode]:checked')?.value||'open',max=packMax(p,mode),input=form.elements.boxes;
  form.dataset.mode=mode;form.querySelector('.pack-pair').dataset.flow=mode;
  const raw=String(input.value||'').replace(/[٠-٩]/g,c=>c.charCodeAt(0)-0x660).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-0x6f0).replace(/\D/g,'');
  if(raw!==input.value)input.value=raw;
  const k=raw===''?null:Number(raw),ok=max>0&&Number.isInteger(k)&&k>=1&&k<=max;
  form.querySelector('[data-pack-max]').textContent=N(max);
  for(const b of form.querySelectorAll('.pack-step,.pack-all,#pack-boxes'))b.disabled=!max;
  form.querySelector('.pack-step[data-value="-1"]').disabled=!max||!(k>1);
  form.querySelector('.pack-step[data-value="1"]').disabled=!max||(k!=null&&k>=max);
  input.setAttribute('aria-invalid',String(max>0&&k!=null&&!ok));
  form.querySelector('[data-pack-help]').textContent=max?`من علبة واحدة إلى ${counted(max,'علبة','',{after:true})}${mode==='open'?' مغلقة حرة':' تكفيها الظروف الحرة'}.`:'';
  const after=form.querySelector('[data-pack-after]');
  if(!max)after.innerHTML=`${icon('warning-circle')}<span>${E(packBlocked(p,mode))}</span>`;
  else if(!ok)after.innerHTML=`${icon('info')}<span>${k!=null&&k>max?`المتاح ${counted(max,'علبة')} فقط.`:'يلزم كتابة عدد العلب.'}</span>`;
  else{const a=packAfter(p,mode,k);after.innerHTML=`${icon('arrow-left')}<span>بعد التنفيذ: العلب المغلقة <b>${N(Number(p.box.on_hand))}</b> ← <b>${N(a.box)}</b> · الظروف المفتوحة <b>${N(Number(p.sachet.on_hand))}</b> ← <b>${N(a.sachet)}</b></span>`;}
  after.classList.toggle('blocked',!max);
  const note=packReserved(p,mode),noteBox=form.querySelector('[data-pack-note]');noteBox.textContent=note;noteBox.hidden=!note;
  const label=!max?(mode==='open'?'لا علب للفتح':'لا ظروف تكفي علبة'):ok?`${mode==='open'?'فتح':'تجميع'} ${counted(k,'علبة','',{after:true})}${mode==='assemble'?` من ${counted(k*Number(p.size),'ظرف','',{after:true})}`:''}`:(mode==='open'?'فتح علب':'تجميع ظروف');
  const submit=form.querySelector('[data-pack-submit]');submit.querySelector('span').textContent=label;submit.disabled=!ok||form.getAttribute('aria-busy')==='true';
  return ok?k:null;
}
// The pair's numbers redrawn in an open sheet (after a refusal the list is read again and the sheet follows it).
export function packPaint(form,p) {
  for(const [key,value] of [['box',p.box.on_hand],['box-free',p.box.free],['sachet',p.sachet.on_hand],['sachet-free',p.sachet.free]]){
    const el=form.querySelector(`[data-pack-${key}]`);if(el)el.textContent=N(Number(value)||0);
  }
}
// What was done, for the toast.
export function packDone(mode,k,p,warehouse) {
  const where=warehouse?` في «${warehouse}»`:'';
  return mode==='open'?`فُتحت ${counted(k,'علبة')} من «${p.box.name}»${where}؛ الظروف المفتوحة الآن ${N(Number(p.sachet.on_hand)||0)}.`
    :`جُمعت ${counted(k,'علبة')} من ظروف «${p.sachet.name}»${where}؛ العلب المغلقة الآن ${N(Number(p.box.on_hand)||0)}.`;
}
