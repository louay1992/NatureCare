import { escapeHTML as E, number as N, date } from './console-model.js';
import { badge, button, empty, icon, panelHead } from './console-views.js';
import { transferWorkspace } from './console-transfers.js';
import { supplyPanel } from './console-supply.js';

export const STOCK_PAGE_SIZE = 50;
export const blankStock = () => ({
  warehouse:'', warehouses:null, tab:'inventory', search:'', category:'', availability:'all', sort:'name',
  offset:0, movementOffset:0, page:null, movements:null, loading:false, error:''
});
export const blankInvoices = () => ({
  warehouse:'', status:'all', search:'', offset:0, page:null, loading:false, error:''
});

export function stockQuery(state, offset=state.offset, limit=STOCK_PAGE_SIZE) {
  return {p_warehouse:state.warehouse,p_search:state.search,p_category:state.category||null,
    p_state:state.availability,p_sort:state.sort,p_offset:offset,p_limit:limit};
}

const stockStates = {low:['منخفض','amber'],out:['نفد','red'],ok:['متوفر','green']};
export const invoiceStates = {pending:['بانتظار الاعتماد','amber'],approved:['معتمدة','green'],rejected:['مرفوضة','red']};
// A captain's own invoice (captain 3.3.0 sends it from the product gallery with this source) is told apart from the
// administration's, so it is clear who brought the goods in.
export const SELF_INVOICE_SOURCE='فاتورة ذاتية من الكابتن';
export const selfInvoice = invoice => invoice?.submitted_by_admin===false&&!invoice.legacy;
export const invoiceOrigin = invoice => selfInvoice(invoice)?badge('ذاتية · كابتن','blue'):'';
export const invoiceSource = invoice => invoice.source===SELF_INVOICE_SOURCE?'':invoice.source;
const movementKinds = {invoice:'إدخال فاتورة',adjust:'تسوية جرد',sale:'صرف بيع',return:'مرتجع',
  transfer_in:'مناقلة واردة',transfer_out:'مناقلة صادرة'};

const select = (label,key,options,value,kind='stock') => `<label class="field compact"><span>${label}</span>
  <select data-${kind}-field="${key}">${options.map(([id,name])=>`<option value="${E(id)}"${id===value?' selected':''}>${E(name)}</option>`).join('')}</select></label>`;
const search = (label,value,kind) => `<label class="page-search inventory-search">${icon('magnifying-glass')}
  <input type="search" maxlength="120" aria-label="${E(label)}" placeholder="${E(label)}" data-${kind}-search value="${E(value)}"></label>`;

export function stockPager(total,offset,action) {
  return `<div class="inventory-pager"><span>${total?N(offset+1)+'–'+N(Math.min(offset+STOCK_PAGE_SIZE,total))+' من '+N(total):'٠ نتائج'}</span>
    <div><button class="button secondary" type="button" data-action="${action}" data-value="prev"${offset<=0?' disabled':''}>السابق</button>
    <button class="button secondary" type="button" data-action="${action}" data-value="next"${offset+STOCK_PAGE_SIZE>=total?' disabled':''}>التالي</button></div></div>`;
}

// A captain warehouse with low or empty products offers a transfer draft from the main warehouse for exactly those.
const lowTransfer = (w,style='secondary') => !w.main&&Number(w.low)>0?button('مناقلة للمنخفض','transfer-low',w.id,style,'truck'):'';

function warehouseDirectory(s) {
  const stock = s.stock;
  if (stock.error) return inventoryError(stock.error,'inventory-retry');
  if (!stock.warehouses) return '<p class="padded" role="status">جارٍ تحميل المستودعات…</p>';
  if (!stock.warehouses.length) return empty('لا توجد مستودعات','أضف مستودعاً واربطه بالكابتن.','','','warehouse');
  return `<section class="panel">${panelHead('دليل المستودعات')}
    <div class="table-scroll stock-data"><table><thead><tr><th>المستودع</th><th>المحافظة</th><th>الكابتن</th><th>أصناف موجودة</th><th>منخفض أو نافد</th><th></th></tr></thead>
    <tbody>${stock.warehouses.map(w=>`<tr><td><strong>${E(w.name)}</strong>${w.main?badge('رئيسي','green'):''}</td>
      <td>${E(w.province||'—')}</td><td>${E(w.captains||'—')}</td><td>${N(w.products)}</td>
      <td>${w.low?badge(N(w.low),'amber'):'—'}</td>
      <td><span class="row-actions">${lowTransfer(w,'text')}${button('عرض المخزون','inventory-warehouse',w.id,'text','arrow-left')}</span></td></tr>`).join('')}</tbody></table></div></section>`;
}

function inventoryError(message, action) {
  return `<div class="inventory-status" role="alert"><p>${E(message)}</p>${button('إعادة المحاولة',action)}</div>`;
}

export function movementTable(data,offset,action='inventory-move-page') {
  if (!data?.rows.length) return empty('لا حركات مسجّلة','ستظهر حركة هذا المخزون هنا.');
  return `<div class="table-scroll stock-data"><table><thead><tr><th>المنتج</th><th>الحركة</th><th>الكمية</th><th>قبل</th><th>بعد</th><th>المصدر والتوقيت</th></tr></thead>
  <tbody>${data.rows.map(m=>`<tr><td>${E(m.name)}</td><td>${E(movementKinds[m.kind]||m.kind)}</td>
    <td><b dir="ltr">${m.qty>0?'+':''}${N(m.qty)}</b></td><td>${m.qty_before==null?'—':N(m.qty_before)}</td>
    <td>${m.qty_after==null?'—':N(m.qty_after)}</td><td><strong>${m.inventory_invoice_id?button(m.reference||'فاتورة','invoice-view',m.inventory_invoice_id,'text'):m.stock_transfer_id?button('مناقلة '+N(m.transfer_no),'transfer-view',m.stock_transfer_id,'text'):m.order_no?'طلب '+N(m.order_no):'—'}</strong>
      <small class="inventory-note">${E(date(m.created_at))}${m.note?' · '+E(m.note):''}</small></td></tr>`).join('')}</tbody></table></div>
  ${stockPager(data.total,offset,action)}`;
}

export function warehouseWorkspace(s) {
  const st = s.stock;
  if (!st.warehouse) return supplyPanel(s)+warehouseDirectory(s);
  const w = st.warehouses?.find(row=>row.id===st.warehouse) || s.data.warehouses.find(row=>row.id===st.warehouse);
  if (!w) return st.error?inventoryError(st.error,'inventory-retry'):'<p role="status">جارٍ تحميل المستودع…</p>';
  const header = `<section class="panel warehouse-profile"><div>
    ${button('كل المستودعات','inventory-warehouse','','text','caret-left')}
    <h2>${E(w.name)}</h2><p>${E(w.province||'')}${w.captains?' · '+E(w.captains):''}</p></div>
    <div class="warehouse-counts"><span><b>${w.products==null?'—':N(w.products)}</b>أصناف موجودة</span>
      <span><b>${w.low==null?'—':N(w.low)}</b>منخفض أو نافد</span>${lowTransfer(w)}</div>
  </section><nav class="segmented compact-tabs inventory-tabs" aria-label="أقسام المستودع">
    ${[['inventory','المخزون'],['movements','الحركات'],['invoices','الفواتير'],['transfers','المناقلات']].map(([key,label])=>
      `<button type="button" class="button ${st.tab===key?'selected':'plain'}" aria-pressed="${st.tab===key}" data-action="inventory-tab" data-value="${key}">${label}</button>`).join('')}
    </nav>`;
  if (st.tab==='invoices') return header+invoiceWorkspace(s,true);
  if (st.tab==='transfers') return header+transferWorkspace(s,true);
  if (st.tab==='movements') return header+`<section class="panel">${panelHead('سجل الحركات','اختر منتجاً من جدول المخزون للاطلاع على حركاته وحده.')}
    ${st.error?inventoryError(st.error,'inventory-retry'):st.loading&&!st.movements?'<p class="padded" role="status">جارٍ تحميل الحركات…</p>':movementTable(st.movements,st.movementOffset)}</section>`;
  const action = `<div class="inventory-actions">${button('تصدير النتائج Excel','export-inventory',w.id)}${button('استيراد جرد','select-inventory',w.id)}
    <input hidden id="inventory-file" type="file" accept=".xlsx"></div>`;
  return header+`<section class="panel">${panelHead('أصناف المستودع','المتاح للبيع = الموجود فعلياً ناقص المحجوز.',action)}
    <div class="inventory-toolbar">${search('ابحث باسم المنتج أو رمزه',st.search,'stock')}
    ${select('الصنف','category',[['','كل الأصناف'],...s.data.categories.map(p=>[p.id,p.name])],st.category)}
    ${select('التوفر','availability',[['all','كل الحالات'],['available','متوفر للبيع'],['low','منخفض'],['out','نافد']],st.availability)}
    ${select('الترتيب','sort',[['name','الاسم'],['quantity','الأكثر توفراً'],['recent','آخر حركة']],st.sort)}</div>
    ${stockResults(st)}
  </section>`;
}

function stockResults(st) {
  if (st.error) return inventoryError(st.error,'inventory-retry');
  if (st.loading&&!st.page) return '<p class="padded" role="status">جارٍ البحث في المخزون…</p>';
  if (!st.page?.rows.length) return empty('لا توجد منتجات مطابقة','راجع فلاتر الصنف والتوفر أو ابحث باسم آخر.');
  return `<div class="table-scroll stock-data"><table><thead><tr><th>المنتج</th><th>الصنف</th><th>الموجود</th><th>المحجوز</th><th>المتاح</th><th>آخر حركة</th><th></th></tr></thead>
  <tbody>${st.page.rows.map(row=>`<tr><td><strong>${E(row.name)}</strong><small class="inventory-code" dir="ltr">${E(row.code)}</small></td>
    <td>${E(row.category||'—')}</td><td>${N(row.qty)}</td><td>${N(row.reserved)}</td>
    <td>${badge(N(row.available)+' · '+stockStates[row.stock_state][0],stockStates[row.stock_state][1])}</td>
    <td>${row.last_movement?E(date(row.last_movement)):'—'}</td><td>${button('سجل الحركة','inventory-product',row.product_id,'text')}</td></tr>`).join('')}</tbody></table></div>
    ${stockPager(st.page.total,st.offset,'inventory-page')}`;
}

export function invoiceWorkspace(s, scoped=false) {
  const inv = s.invoices;
  const warehouse = scoped?s.stock.warehouse:inv.warehouse;
  return `<section class="panel">${panelHead('فواتير المنتجات','تدخل البنود إلى المخزون عند اعتماد الفاتورة.',button('إضافة فاتورة','invoice-new',warehouse,'primary','plus'))}
    <div class="inventory-toolbar">${search('ابحث برقم الفاتورة أو المرجع أو المصدر',inv.search,'invoice')}
    ${scoped?'':select('المستودع','warehouse',[['','كل المستودعات'],...s.data.warehouses.map(w=>[w.id,w.name])],inv.warehouse,'invoice')}
    ${select('الحالة','status',[['all','كل الحالات'],...Object.entries(invoiceStates).map(([key,labels])=>[key,labels[0]])],inv.status,'invoice')}</div>
    ${inv.error?inventoryError(inv.error,'inventory-retry'):inv.loading&&!inv.page?'<p class="padded" role="status">جارٍ تحميل الفواتير…</p>':
      inv.page?.rows.length?`<div class="table-scroll stock-data"><table><thead><tr><th>رقم الفاتورة والمرجع</th><th>المستودع</th><th>المُرسل</th><th>تاريخ الاستلام</th><th>الأصناف</th><th>الحالة</th><th></th></tr></thead><tbody>
      ${inv.page.rows.map(row=>`<tr${selfInvoice(row)?' class="self-invoice"':''}><td><strong>${E(row.invoice_no?'#'+row.invoice_no:row.reference)}</strong><small class="inventory-note">${E([row.invoice_no?row.reference:'',invoiceSource(row)].filter(Boolean).join(' · '))}</small></td>
        <td>${E(row.warehouse_name)}</td><td>${E(row.submitter_name)} ${invoiceOrigin(row)}</td><td><b dir="ltr">${E(row.received_on)}</b></td><td>${N(row.lines)}</td>
        <td>${badge(...invoiceStates[row.status])}</td><td>${button('عرض الفاتورة','invoice-view',row.id,'text','arrow-left')}</td></tr>`).join('')}
      </tbody></table></div>${stockPager(inv.page.total,inv.offset,'invoice-page')}`:empty('لا توجد فواتير مطابقة','أضف فاتورة أو غيّر التصفية.')}</section>`;
}
