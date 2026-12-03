// Shipping section of the console: orders that a shipping company delivers and collects the cash for.
// Screens and the controller wired to the console session (same pattern as console-captain-ops.js and
// console-peer-transfers.js). Every rule (stages, fees, settlement, profit) is a server decision; this file only
// reads and calls the functions in 20261202050000_shipping_orders_foundation.sql and 20261202060000_shipping_settlements.sql,
// the collection-fee bands of 20261202110000_shipping_collection_fees.sql, and the payments of 20261202210000_shipping_payments.sql
// (cash to the company with the collection fee inside the total, or Sham Cash in advance confirmed here by the administration).
import {escapeHTML as E, number as N, date} from './console-model.js';
import {badge, button, empty, icon, panelHead} from './console-views.js';
import {sheetHead} from './console-forms.js';

export const SHIPPING_ROUTES = ['shipping'];
const STAGES = {
  awaiting_confirmation:['بانتظار تأكيد الزبون','blue'], awaiting_handoff:['جاهز للتسليم للشركة','blue'], handed_to_carrier:['تم التسليم للشركة','blue'],
  in_transit:['في الطريق','blue'], arrived:['تم الوصول','blue'], delivery_failed:['محاولة فاشلة','amber'], delivered_by_carrier:['تم التسليم','green'],
  return_started:['قيد الرجوع','amber'], return_received:['رجع إلينا','gray'], reassigned:['حُوّلت لطلب آخر','gray']
};
const COD = {not_due:['لا مستحق','gray'], due_from_carrier:['مستحق على الشركة','amber'], settled:['استُلم المال','green'], written_off:['مشطوب','red']};
const TABS = [['orders','الطلبات','package'], ['settlements','التسويات والمستحقات','wallet'], ['setup','الشركات والمناطق','map-pin']];
const BEARERS = {naturecare:'الشركة (NatureCare)', captain:'الكابتن'};
const pill = (map, key) => badge(...(map[key] || ['—', 'gray']));
const option = (value, label, selected) => `<option value="${E(value)}"${String(value) === String(selected) ? ' selected' : ''}>${E(label)}</option>`;
const money = v => `${N(v)} ل.س`;
const field = (label, input, hint = '') => `<label class="field"><span>${E(label)}</span>${input}${hint ? `<small>${E(hint)}</small>` : ''}</label>`;

export const blankShipping = () => ({tab:'orders', overview:null, coverage:null, fees:null, loading:false, error:'',
  orders:{filters:{company:'', stage:'', cod:'', search:''}, offset:0, result:null},
  settlements:{company:'', rows:null}});

const skeleton = (rows = 4) => `<div class="ship-skeleton" role="status" aria-label="جارٍ التحميل">${'<i></i>'.repeat(rows)}</div>`;
// One table for every list: on a phone each row becomes a card and every cell carries its column label.
const table = (heads, rows) => `<div class="table-scroll"><table class="ship-table"><thead><tr>${heads.map(h => `<th>${E(h)}</th>`).join('')}</tr></thead><tbody>
  ${rows.map(r => `<tr>${r.map((c, i) => `<td data-label="${E(heads[i] || '')}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const DAY = 86400000;
// A delivered order is late when the company has held its money longer than the company's agreed remittance days.
const late = (x, ov) => x.cod_state === 'due_from_carrier' && x.delivered_at && ov
  ? Date.now() - Date.parse(x.delivered_at) > Number(ov.companies.find(c => c.id === x.company_id)?.remit_days ?? 9999) * DAY : false;
const phone = v => `<a href="tel:${E(v)}" dir="ltr"><bdi>${E(v)}</bdi></a>`;
const waybill = x => x.waybill_no ? (x.tracking_url ? `<a href="${E(x.tracking_url)}" target="_blank" rel="noopener noreferrer"><bdi>${E(x.waybill_no)}</bdi></a>` : `<bdi>${E(x.waybill_no)}</bdi>`) : 'بلا بوليصة';
const codPill = (x, ov) => late(x, ov) ? badge('متأخر عن مهلة الشركة', 'red') : pill(COD, x.cod_state);
// The order's total (the collection fee inside it) and what the company collects: nothing when paid in advance.
const prepaid = x => x.payment_method === 'shamcash_prepaid';
const orderTotal = x => x.total != null ? Number(x.total) : Number(x.items_total) + Number(x.delivery_fee);
const companyAmount = x => x.cod_amount != null ? Number(x.cod_amount) : prepaid(x) ? 0 : orderTotal(x);
const payPill = x => !prepaid(x) ? '' : x.payment_status === 'paid' ? badge('مدفوع مسبقاً · شام كاش', 'green') : badge('بانتظار الدفع المسبق', 'amber');

function summaryCards(o) {
  if (!o) return skeleton(2);
  if (!o.companies.length) return '';
  return `<div class="summary-grid">${o.companies.filter(c => c.active || c.due_count || c.in_flight).map(c => `<section class="panel summary-card${c.overdue_count ? ' is-late' : ''}">
    <h3>${E(c.name)}${c.active ? '' : ' (موقوفة)'}</h3>
    <p class="summary-amount"><strong>${money(c.due_total)}</strong><span>مستحقة على الشركة · ${N(c.due_count)} طلب</span></p>
    <p>${c.overdue_count ? badge(`${N(c.overdue_count)} متأخرة عن ${N(c.remit_days)} يوماً`, 'red') : badge(`ضمن مهلة ${N(c.remit_days)} يوماً`, 'green')}
      <span class="summary-meta">${N(c.in_flight)} عند الشركة · ${N(c.areas)} منطقة</span></p></section>`).join('')}</div>`;
}

function ordersTab(s) {
  const o = s.orders, r = o.result, f = o.filters, ov = s.overview;
  const rows = !r ? skeleton(5) : !r.rows.length
    ? empty('لا توجد طلبات شحن مطابقة', Object.values(f).some(Boolean) ? 'غيّر الفلاتر أو امسحها.' : 'تظهر هنا الطلبات التي تقع في مناطق الشحن بعد إنشائها.', '', '', 'package')
    : table(['الطلب', 'الزبون', 'المنطقة', 'الشركة والبوليصة', 'المرحلة', 'المبلغ', 'المال', 'مسؤول الشحن', ''], r.rows.map(x => [
        `<strong>#${N(x.order_no)}</strong><small class="inventory-note">${date(x.created_at)}</small>`,
        `${E(x.customer_name)}<small class="inventory-note">${phone(x.customer_phone)}</small>`,
        `${E(x.province || '—')}<small class="inventory-note">${E(x.area || '')}</small>`,
        `${E(x.company_name)}<small class="inventory-note">${waybill(x)}</small>`,
        `${pill(STAGES, x.stage)}${x.due && x.due.state ? ' ' + badge(x.due.state === 'pickup' ? 'جاهز للاستلام' : 'حان موعد استرداده', x.due.state === 'pickup' ? 'amber' : 'red') + `<small class="inventory-note">منذ ${N(x.due.days)} يوماً عند الشركة</small>` : ''}${x.return_loss_bearer && Number(x.return_loss_amount) ? `<small class="inventory-note">خسارة ${money(x.return_loss_amount)} على ${E(BEARERS[x.return_loss_bearer])}</small>` : ''}`,
        prepaid(x) ? `${money(orderTotal(x))}<small class="inventory-note">${payPill(x)}</small>` : money(companyAmount(x)) + (Number(x.collection_fee) > 0 ? `<small class="inventory-note">منها رسوم التحصيل ${money(x.collection_fee)}</small>` : ''),
        codPill(x, ov), E(x.officer_name || '—'), button('إجراء', 'ship-order', x.id, 'text')]))
      + `<div class="pager"><span>${N(r.total)} طلب</span><span class="button-row">${button('السابق', 'ship-page', 'prev', 'secondary', 'arrow-right')}${button('التالي', 'ship-page', 'next', 'secondary', 'arrow-left')}</span></div>`;
  const active = Object.values(f).some(Boolean);
  return `<section class="panel" aria-busy="${s.loading}">${panelHead('طلبات الشحن', 'كل طلب في منطقة شحن، بمرحلته ومبلغه المستحق على الشركة.', active ? button('مسح الفلاتر', 'ship-clear', '', 'text', 'x') : '')}
    <div class="inventory-toolbar">
      <label class="field compact"><span>الشركة</span><select data-ship-filter="company">${option('', 'كل الشركات', f.company)}${(ov?.companies || []).map(c => option(c.id, c.name, f.company)).join('')}</select></label>
      <label class="field compact"><span>المرحلة</span><select data-ship-filter="stage">${option('', 'كل المراحل', f.stage)}${Object.entries(STAGES).map(([k, [l]]) => option(k, l, f.stage)).join('')}</select></label>
      <label class="field compact"><span>المال</span><select data-ship-filter="cod">${option('', 'الكل', f.cod)}${Object.entries(COD).filter(([k]) => k !== 'not_due').map(([k, [l]]) => option(k, l, f.cod)).join('')}</select></label>
      <label class="field compact"><span>بحث</span><input type="search" data-ship-filter="search" value="${E(f.search)}" placeholder="رقم الطلب، الزبون، الهاتف، البوليصة"></label>
    </div>${rows}</section>`;
}

const payable = (title, caption, rows, action, doneLabel, emptyText) => `<section class="panel">${panelHead(title, caption)}
  ${!rows.length ? `<p class="padded">${emptyText}</p>` : table(['الكابتن', 'الطلبات', 'المبلغ', ''], rows.map(x => [E(x.name), N(x.orders), money(x.total), button(doneLabel, action, x.captain_id, 'text', 'check')]))}</section>`;

function settlementsTab(s) {
  const ov = s.overview, h = s.settlements.rows;
  const fees = ov?.officer_fees || [], losses = ov?.return_losses || [], back = ov?.reimbursements || [];
  return `<section class="panel">${panelHead('مستحقات الشركات', 'المبالغ التي حصّلتها الشركة من الزبائن ولم تصلنا بعد.', button('تسجيل تحويل من شركة', 'ship-settle', '', 'primary', 'plus'))}
    ${!ov ? skeleton(3) : !ov.companies.length ? empty('لا توجد شركات شحن', 'أضف شركة من تبويب «الشركات والمناطق».', '', '', 'truck')
      : table(['الشركة', 'المستحق', 'عدد الطلبات', 'أقدم استحقاق', 'المتأخر', ''], ov.companies.map(c => [`<strong>${E(c.name)}</strong>`, money(c.due_total), N(c.due_count),
          c.oldest_due ? date(c.oldest_due) : '—', c.overdue_count ? badge(N(c.overdue_count) + ' طلب', 'red') : '—', c.due_count ? button('تسجيل تحويل', 'ship-settle', c.id, 'text') : '']))}</section>
  <section class="panel">${panelHead('كشوف التسوية', 'كل تحويل سُجّل من شركة، بالرسوم والفرق عن المتوقع.')}
    ${!h ? skeleton(3) : !h.length ? empty('لا توجد كشوف بعد', 'تظهر هنا التحويلات بعد تسجيلها.', '', '', 'wallet')
      : table(['الكشف', 'الشركة', 'تاريخ الاستلام', 'الطلبات', 'الإجمالي', 'الرسوم', 'المتوقع', 'المستلم', 'الفرق'], h.map(x => [`#${N(x.settlement_no)}<small class="inventory-note">${E(x.created_by || '')}</small>`,
          E(x.company_name), E(x.received_on), N(x.orders), money(x.gross_amount), money(x.fees_total), money(x.expected_net), money(x.received_amount),
          Number(x.difference) === 0 ? badge('مطابق', 'green') : badge((Number(x.difference) > 0 ? '+' : '') + N(x.difference), Number(x.difference) < 0 ? 'red' : 'amber')]))}</section>
  ${payable('أجور مسؤولي الشحن غير المدفوعة', 'تُدفع من الشركة عن كل طلب سُلّم للزبون.', fees, 'ship-pay-fees', 'تم الدفع', 'لا أجور مستحقة.')}
  ${payable('تعويض المرتجعات على الشركة', 'دفع الكابتن ثمن المرتجع من جيبه والخسارة على NatureCare، فتعوّضه.', back, 'ship-pay-back', 'تم التعويض', 'لا تعويضات مستحقة.')}
  <section class="panel">${panelHead('خسائر المرتجعات على الكباتن', 'يدفعها الكابتن من جيبه عند استلام المرتجع، فلا تُقيَّد على عهدته ولا يُطالَب بها. للعلم فقط.')}
    ${!losses.length ? '<p class="padded">لا خسائر على الكباتن.</p>' : table(['الكابتن', 'الطلبات', 'المبلغ الذي تحمّله'], losses.map(x => [E(x.name), N(x.orders), money(x.total)]))}</section>`;
}

// ───────────── collection fees: fixed fee by order amount band, per company and officer, with area exceptions ─────────────
const amount = v => { const t = String(v ?? '').replace(/[\s,٬،]/g, '').replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632); return /^\d{1,12}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN; };
const bandText = t => `${t.to == null ? `من ${N(t.from)} وما فوق` : `من ${N(t.from)} إلى ${N(t.to)}`}: <b>${money(t.fee)}</b>`;
const bandList = tiers => tiers?.length ? `<ul class="ship-bands">${tiers.map(t => `<li>${bandText(t)}</li>`).join('')}</ul>` : badge('لم تُحدَّد بعد', 'amber');
const changedBy = x => x.updated_at ? `${x.updated_by_admin ? 'لوحة التحكم' : 'مسؤول الشحن'}<small class="inventory-note">${E(date(x.updated_at))}</small>` : '—';

function feesPanel(s) {
  const f = s.fees;
  const body = !f ? skeleton(2) : !f.length ? empty('لا مسؤولي شحن بعد', 'اربط منطقة شحن بشركة ومسؤول؛ يحدد المسؤول رسومها من تطبيقه وتظهر هنا.', '', '', 'wallet')
    : table(['الشركة', 'مسؤول الشحن', 'الشرائح', 'استثناءات المناطق', 'آخر تعديل', ''], f.map((x, i) => {
        const free = (x.areas || []).filter(a => !x.exceptions.some(e => e.area_id === a.area_id));
        const exceptions = x.exceptions.map(e => `<div class="ship-exception"><b>${E(e.name)}</b>${bandList(e.tiers)}${button('تعديل', 'ship-fees', `${i}|${e.area_id}`, 'text', 'pencil-simple')}</div>`).join('');
        return [`<strong>${E(x.company)}</strong>`, E(x.captain_name), bandList(x.tiers),
          (exceptions || '<span class="inventory-note">لا استثناءات</span>') + (free.length ? button('استثناء لمنطقة', 'ship-fees', `${i}|new`, 'text', 'plus') : ''),
          changedBy(x), button('تعديل الشرائح', 'ship-fees', `${i}|`, 'text', 'pencil-simple')];
      }));
  return `<section class="panel">${panelHead('رسوم التحصيل', 'مبلغ ثابت تقتطعه شركة الشحن حسب قيمة الطلب. يحدده مسؤول الشحن من تطبيقه، وتراه وتعدّله هنا. التعديل يسري على الطلبات الجديدة فقط؛ كل طلب يحتفظ بشرائح وقت إنشائه.')}${body}</section>`;
}

const bandRow = (t, i) => `<div class="ship-band" data-band>
    <span class="ship-band-head"><i>${N(i + 1)}</i>من <b data-from>${N(t.from ?? 0)}</b> ل.س</span>
    ${field('إلى (ل.س)', `<input name="to" inputmode="numeric" autocomplete="off" placeholder="وما فوق" value="${t.to == null ? '' : E(N(t.to))}">`)}
    ${field('رسوم التحصيل (ل.س)', `<input name="fee" inputmode="numeric" autocomplete="off" placeholder="مثلاً 1,500" value="${t.fee == null ? '' : E(N(t.fee))}">`)}
    <button type="button" class="button text" data-action="ship-band-remove" data-value="${i}" aria-label="حذف الشريحة ${N(i + 1)}">${icon('x')}</button></div>`;

function feesSheet(x, area) {
  const exc = area && area !== 'new' ? x.exceptions.find(e => e.area_id === area) : null;
  const free = (x.areas || []).filter(a => !x.exceptions.some(e => e.area_id === a.area_id));
  const tiers = (exc ? exc.tiers : x.tiers).length ? (exc ? exc.tiers : x.tiers) : area === 'new' && x.tiers.length ? x.tiers : [{from: 0, to: null, fee: null}];
  const title = exc ? `استثناء ${exc.name}` : area === 'new' ? 'استثناء جديد لمنطقة' : 'شرائح رسوم التحصيل';
  return `${sheetHead(title, `${x.company} · ${x.captain_name}`)}<form id="ship-fees-form" data-captain="${E(x.captain_id)}" data-company="${E(x.company_id)}" data-area="${E(exc ? exc.area_id : '')}" novalidate><div class="sheet-body">
    ${area === 'new' ? field('المنطقة', `<select name="area" required>${option('', 'اختر المنطقة', '')}${free.map(a => option(a.area_id, a.province ? `${a.name} · ${a.province}` : a.name, '')).join('')}</select>`, 'منطقة تتقاضى فيها الشركة رسوماً مختلفة عن شرائحها العامة. بدأنا من شرائح الشركة.') : ''}
    <p class="ship-note">الشريحة الأولى تبدأ من 0، وكل شريحة تبدأ بعد نهاية السابقة مباشرة. اترك «إلى» فارغاً في الأخيرة لتعني «وما فوق».</p>
    <div class="ship-bands-edit" data-ship-bands>${tiers.map(bandRow).join('')}</div>
    ${button('إضافة شريحة', 'ship-band-add', '', 'secondary', 'plus')}
  ${formError}</div>${footer('حفظ الشرائح', exc ? button('إزالة الاستثناء', 'ship-fees-clear', '', 'danger', 'x') : '')}</form>`;
}

function setupTab(s) {
  const ov = s.overview, cov = s.coverage;
  const companies = !ov ? skeleton(2) : !ov.companies.length ? empty('لا توجد شركات شحن', 'أضف أول شركة ثم حوّل محافظاتك إلى «شحن».', '', '', 'truck')
    : table(['الشركة', 'رابط التتبع', 'مهلة التحويل', 'رسوم التحصيل', 'خسارة المرتجع الافتراضية', 'المناطق', ''], ov.companies.map(c => [
        `<strong>${E(c.name)}</strong>${c.active ? '' : ' ' + badge('موقوفة', 'gray')}`, c.tracking_url ? '<bdi>' + E(c.tracking_url) + '</bdi>' : '—', `${N(c.remit_days)} يوماً`,
        feeState(s, c), E(BEARERS[c.return_loss_bearer]), N(c.areas), button('تعديل', 'ship-company', c.id, 'text', 'pencil-simple')]));
  const provinces = !cov ? skeleton(3) : cov.provinces.map(p => {
    const shipping = p.areas.filter(a => a.mode === 'shipping').length;
    return `<details class="panel-section"><summary><strong>${E(p.name)}</strong> ${shipping ? badge(`${N(shipping)} من ${N(p.areas.length)} شحن`, 'blue') : badge('توصيل', 'gray')}
      ${button('تعيين نوع التنفيذ', 'ship-areas', p.id, 'text', 'sliders-horizontal')}</summary>
      ${p.areas.length ? table(['المنطقة', 'النوع', 'الشركة', 'الكابتن / مسؤول الشحن', 'أجرة الزبون', 'أجر المسؤول'], p.areas.map(a => [
        `${E(a.name)}${a.active ? '' : ' ' + badge('موقوفة', 'gray')}`, a.mode === 'shipping' ? badge('شحن', 'blue') : badge('توصيل', 'gray'),
        E(ov?.companies.find(c => c.id === a.company_id)?.name || '—'), E(a.captain_name || 'غير مربوط'), money(a.delivery_fee), a.mode === 'shipping' ? money(a.officer_fee) : '—'])) : '<p class="padded">لا مناطق في هذه المحافظة.</p>'}</details>`;
  }).join('');
  return `<section class="panel">${panelHead('شركات الشحن', 'كل شركة تتعامل معها، بشروطها.', button('شركة جديدة', 'ship-company', '', 'primary', 'plus'))}${companies}</section>
    ${feesPanel(s)}
    <section class="panel">${panelHead('نوع التنفيذ حسب المحافظة والمنطقة', 'الطلب الجديد يأخذ نوع منطقته وقت إنشائه ولا يتغير بعده. طبّق على المحافظة كلها أو على مناطق منها.')}${provinces}</section>`;
}

// Whether every officer of a company has its bands; the bands themselves are in the «رسوم التحصيل» panel.
function feeState(s, c) {
  if (!s.fees) return '…';
  const rows = s.fees.filter(x => x.company_id === c.id);
  return !rows.length ? '—' : rows.every(x => x.tiers.length) ? badge('محددة بالشرائح', 'green') : badge('ناقصة عند مسؤول', 'amber');
}

export function shippingPage(st) {
  const s = st.shipping;
  const body = s.error ? `<section class="error-panel" role="alert"><h2>تعذر تحميل الشحن</h2><p>${E(s.error)}</p>${button('إعادة المحاولة', 'ship-retry', '', 'primary', 'arrows-clockwise')}</section>`
    : s.tab === 'settlements' ? settlementsTab(s) : s.tab === 'setup' ? setupTab(s) : summaryCards(s.overview) + ordersTab(s);
  return `<div class="ship-tabs" role="tablist" aria-label="أقسام الشحن">${TABS.map(([k, l, i]) => `<button type="button" role="tab" class="button ${s.tab === k ? 'primary' : 'secondary'}" aria-selected="${s.tab === k}" data-action="ship-tab" data-value="${k}">${icon(i)}<span>${l}</span></button>`).join('')}</div><div class="ship-body" data-tab="${s.tab}">${body}</div>`;
}

const footer = (label, extra = '') => `<footer class="sheet-footer">${extra}${button('إلغاء', 'close', '', 'secondary')}<button type="submit" class="button primary"><span>${E(label)}</span></button></footer>`;
const formError = '<p class="form-error" role="alert" data-ship-error tabindex="-1"></p>';

function companySheet(c = {}) {
  return `${sheetHead(c.id ? 'تعديل شركة الشحن' : 'شركة شحن جديدة')}<form id="ship-company-form" data-id="${E(c.id || '')}" novalidate><div class="sheet-body"><div class="form-grid">
    ${field('اسم الشركة', `<input name="name" maxlength="120" required value="${E(c.name || '')}">`)}
    ${field('رابط التتبع', `<input name="tracking_url" dir="ltr" inputmode="url" placeholder="https://…/{waybill}" value="${E(c.tracking_url || '')}">`, 'يبدأ بـ https ويحوي {waybill} مكان رقم البوليصة. اختياري.')}
    ${field('مهلة التحويل (يوماً)', `<input name="remit_days" type="number" min="0" max="90" step="1" required value="${E(c.remit_days ?? 7)}">`, 'بعدها يُعدّ المبلغ متأخراً.')}
    <p class="ship-note">رسوم التحصيل ليست نسبة: هي شرائح بمبلغ ثابت حسب قيمة الطلب، يحددها مسؤول الشحن لكل شركة وتظهر في «رسوم التحصيل» أسفل الصفحة.</p>
    ${field('خسارة المرتجع تقع افتراضياً على', `<select name="return_loss_bearer">${Object.entries(BEARERS).map(([k, l]) => option(k, l, c.return_loss_bearer || 'naturecare')).join('')}</select>`, 'يمكن تغييرها عند استلام كل مرتجع.')}
    ${field('ملاحظات', `<textarea name="notes" rows="2" maxlength="1000">${E(c.notes || '')}</textarea>`)}
    <label class="peer-setting-toggle"><span><b>شركة فعالة</b></span><input type="checkbox" name="active"${c.active === false ? '' : ' checked'}></label>
  </div>${formError}</div>${footer('حفظ الشركة')}</form>`;
}

function areasSheet(province, s) {
  const ov = s.overview, cap = s.coverage.captains;
  return `${sheetHead('نوع التنفيذ: ' + province.name, 'الطلبات الجديدة فقط تتأثر؛ ما أُنشئ قبلاً يبقى كما هو.')}<form id="ship-areas-form" data-province="${E(province.id)}" novalidate><div class="sheet-body"><div class="form-grid">
    ${field('النوع', `<select name="mode" data-ship-mode>${option('shipping', 'شحن عبر شركة', 'shipping')}${option('delivery', 'توصيل بكابتن', 'shipping')}</select>`)}
    <div data-ship-only class="form-grid wide">
      ${field('شركة الشحن', `<select name="company">${option('', 'اختر الشركة', '')}${ov.companies.filter(c => c.active).map(c => option(c.id, c.name, '')).join('')}</select>`)}
      ${field('أجر مسؤول الشحن لكل طلب (ل.س)', '<input name="officer_fee" type="number" min="0" step="0.01" value="0">', 'يُدفع من الشركة عن كل طلب يُسلَّم للزبون.')}
    </div>
    ${field('مسؤول الشحن / الكابتن', `<select name="officer">${option('', 'اختر الكابتن', '')}${cap.map(c => option(c.id, c.name, '')).join('')}</select>`, 'يخرج الطلب من مستودعه، وهو من يتابع الشحنة.')}
    ${field('أجرة الزبون لكل طلب في هذه المناطق (ل.س)', '<input name="delivery_fee" type="number" min="0" step="0.01" placeholder="اتركها فارغة لإبقاء أجرة كل منطقة">', 'تُحصَّل من الزبون وتُدفع لشركة الشحن ضمن مبلغ الطلب.')}
  </div>
  <fieldset class="field wide"><legend>المناطق</legend>
    <label><input type="checkbox" data-ship-all checked> كل مناطق المحافظة (${N(province.areas.length)})</label>
    <div class="check-grid">${province.areas.map(a => `<label><input type="checkbox" name="areas" value="${E(a.id)}" checked> ${E(a.name)} ${a.mode === 'shipping' ? '(شحن)' : ''}</label>`).join('')}</div>
  </fieldset>${formError}</div>${footer('تطبيق')}</form>`;
}

function journey(x) {
  const back = ['return_started', 'return_received'].includes(x.stage);
  const steps = back ? [['awaiting_confirmation', 'تأكيد الزبون'], ['handed_to_carrier', 'تم التسليم للشركة'], ['return_started', 'قيد الرجوع'], ['return_received', 'رجع إلينا']]
    : [['awaiting_confirmation', 'تأكيد الزبون'], ['handed_to_carrier', 'تم التسليم للشركة'], ['in_transit', 'في الطريق'], ['arrived', 'تم الوصول'], ['delivered_by_carrier', 'تم التسليم'], ['settled', 'استُلم المال']];
  const key = x.cod_state === 'settled' ? 'settled' : x.stage === 'delivery_failed' ? 'arrived' : x.stage === 'awaiting_handoff' ? 'awaiting_confirmation' : x.stage;
  const at = Math.max(0, steps.findIndex(([k]) => k === key));
  return `<ol class="ship-journey${x.stage === 'delivery_failed' ? ' has-warning' : ''}" style="--at:${at};--steps:${steps.length}" aria-label="مراحل الشحنة">${steps.map(([, l], i) =>
    `<li class="${i < at ? 'is-done' : i === at ? 'is-current' : ''}"${i === at ? ' aria-current="step"' : ''}><i>${i < at ? icon('check') : ''}</i><span>${E(l)}</span></li>`).join('')}</ol>`;
}

function orderSummary(x, ov) {
  const row = (k, v) => `<div><dt>${E(k)}</dt><dd>${v}</dd></div>`;
  return `<div class="sheet-body ship-summary">${journey(x)}${x.stage === 'delivery_failed' ? `<p class="ship-warning" role="status">${icon('warning-circle')}<span>آخر محاولة تسليم فشلت؛ تابع الزبون أو ابدأ الرجوع.</span></p>` : ''}
    <dl class="ship-facts">${row('الزبون', `${E(x.customer_name)} · ${phone(x.customer_phone)}`)}${row('المنطقة', `${E(x.province || '—')} · ${E(x.area || '')}`)}
      ${row('الشركة والبوليصة', `${E(x.company_name)} · ${waybill(x)}`)}${row('مسؤول الشحن', E(x.officer_name || '—'))}
      ${row('قيمة المنتجات', money(x.items_total))}${row('أجرة الشحن على الزبون', money(x.delivery_fee))}
      ${x.collection_fee != null ? row('رسوم التحصيل على الزبون', prepaid(x) ? `${money(0)}<small class="inventory-note">لا تُحسب مع الدفع المسبق بشام كاش؛ تُضاف إذا تغيّرت طريقة الدفع إلى نقداً لشركة الشحن</small>` : `${money(x.collection_fee)}<small class="inventory-note">على المنتجات والشحن معاً (${money(Number(x.items_total) + Number(x.delivery_fee))})</small>`) : ''}
      ${row('إجمالي الطلب', `<b>${money(orderTotal(x))}</b>`)}
      ${'payment_method' in x ? row('طريقة الدفع', prepaid(x) ? `شام كاش مسبقاً إلى رمز الإدارة ${payPill(x)}${x.paid_at ? ' · ' + date(x.paid_at) : ''}` : 'نقداً لشركة الشحن عند الاستلام') : ''}
      ${row('المبلغ على الشركة', prepaid(x) ? 'لا شيء · مدفوع مسبقاً' : money(companyAmount(x)))}${row('حالة المال', codPill(x, ov))}
      ${'expected_fee' in x && x.collection_fee == null ? row('رسوم التحصيل المتوقعة', x.expected_fee == null ? badge('لا شريحة تغطي المبلغ', 'amber') : money(x.expected_fee)) : ''}
      ${x.officer_fee != null ? row('أجر مسؤول الشحن', money(x.officer_fee) + (x.officer_fee_paid_at ? ' · مدفوع' : '')) : ''}
      ${x.shipping_handed_at ? row('سُلّم للشركة', date(x.shipping_handed_at)) : ''}${x.delivered_at ? row('استلمه الزبون', date(x.delivered_at)) : ''}</dl></div>`;
}

function orderSheet(x, ov) {
  const stage = x.stage, open = ['handed_to_carrier', 'in_transit', 'delivery_failed'].includes(stage);
  const act = (label, op, style = 'secondary', i = '') => button(label, 'ship-op', `${op}|${x.id}`, style, i);
  const close = `<footer class="sheet-footer">${button('إغلاق', 'close', '', 'secondary')}</footer>`;
  // Prepaid shipping: the customer pays the administration's Sham Cash code; the administration confirms it here, and only
  // then can the officer hand the parcel to the company.
  const confirmPay = prepaid(x) && x.payment_status !== 'paid' && ['awaiting_confirmation', 'awaiting_handoff'].includes(stage)
    ? `<form id="ship-order-form" data-op="confirm_payment" data-id="${E(x.id)}" data-request="${E(crypto.randomUUID())}" novalidate><div class="sheet-body" data-testid="ship-confirm-payment">
        <p>${payPill(x)} اختار الزبون الدفع المسبق بشام كاش: ${money(orderTotal(x))} إلى رمز الإدارة، دون رسوم تحصيل.</p>
        <p class="ship-note">تأكّد من وصول المبلغ إلى حساب شام كاش للإدارة، ثم أكّد. بعدها يسلّم مسؤول الشحن الشحنة للشركة ولا تحصّل الشركة شيئاً.</p>${formError}</div>
        ${footer('تأكيد استلام الدفع')}</form>` : '';
  if (confirmPay) return `${sheetHead('طلب شحن #' + N(x.order_no), `${x.company_name} · ${x.customer_name}`)}${orderSummary(x, ov)}${confirmPay}`;
  const body = stage === 'awaiting_confirmation' || stage === 'awaiting_handoff'
    ? `<div class="sheet-body"><p>${pill(STAGES, stage)}</p><p>يتولّى مسؤول الشحن التواصل مع الزبون وتأكيد المعلومات والمبلغ ثم تصوير إشعار الشحن وتسليم الشحنة للشركة من تطبيقه. لا يمكن إتمام هذه الخطوات من اللوحة.</p></div>${close}`
    : open ? `<div class="sheet-body"><p>${pill(STAGES, stage)} ${x.tracking_url ? `<a href="${E(x.tracking_url)}" target="_blank" rel="noopener noreferrer">تتبع الشحنة</a>` : ''}</p>
        <div class="peer-detail-actions">${act('الشحنة في الطريق', 'progress-in_transit', 'secondary', 'truck')}${act('تم الوصول', 'progress-arrived', 'secondary', 'map-pin')}${act('محاولة فاشلة', 'progress-delivery_failed', 'secondary', 'warning-circle')}
        ${act('استلمها الزبون ودفع', 'deliver', 'primary', 'check')}${act('بدأ الرجوع', 'start_return', 'secondary', 'arrow-right')}${act('رجعت الشحنة إلينا', 'receive_return', 'secondary', 'package')}</div></div>${close}`
    : stage === 'return_started' ? `<div class="sheet-body"><p>${pill(STAGES, stage)}</p><div class="peer-detail-actions">${act('رجعت الشحنة إلينا', 'receive_return', 'primary', 'package')}</div></div>${close}`
    : stage === 'delivered_by_carrier' && x.cod_state === 'due_from_carrier'
      ? `<form id="ship-order-form" data-op="write_off" data-id="${E(x.id)}" novalidate><div class="sheet-body"><p>${pill(COD, x.cod_state)} ${money(x.cod_amount)} على ${E(x.company_name)}.</p>
          ${field('شطب المبلغ (ضياع أو نزاع نهائي): السبب', '<textarea name="note" rows="2" maxlength="500" required></textarea>', 'لا يُقيَّد ربح المسوّقة لطلب مشطوب.')}${formError}</div>${footer('شطب المبلغ')}</form>`
      : `<div class="sheet-body"><p>${pill(STAGES, stage)} ${pill(COD, x.cod_state)}</p><p>لا إجراءات متاحة لهذه الحالة.</p></div>${close}`;
  return `${sheetHead('طلب شحن #' + N(x.order_no), `${x.company_name} · ${x.customer_name}`)}${orderSummary(x, ov)}${body}`;
}

function opSheet(x, op, note) {
  const failed = op === 'progress-delivery_failed';
  const receive = op === 'receive_return';
  const title = {deliver:'تأكيد التسليم للزبون', start_return:'بدء الرجوع', receive_return:'استلام المرتجع', 'progress-in_transit':'الشحنة في الطريق','progress-arrived':'تم الوصول', 'progress-delivery_failed':'محاولة فاشلة'}[op];
  return `${sheetHead(title, 'طلب شحن #' + N(x.order_no))}<form id="ship-order-form" data-op="${E(op)}" data-id="${E(x.id)}" novalidate><div class="sheet-body"><div class="form-grid">
    ${receive ? field('خسارة المرتجع تقع على', `<select name="bearer">${Object.entries(BEARERS).map(([k, l]) => option(k, l, note.bearer)).join('')}</select>`) +
      field('مبلغ الخسارة (ل.س)', '<input name="loss" type="number" min="0" step="0.01" value="0">', 'أجرة الذهاب والعودة التي ضاعت. صفر إن لم تكن هناك خسارة.') : ''}
    ${field(failed ? 'سبب فشل المحاولة' : 'ملاحظة', `<textarea name="note" rows="2" maxlength="500" ${failed ? 'required' : ''}></textarea>`)}
  </div>${formError}</div>${footer('تأكيد')}</form>`;
}

function settleSheet(s, companyId, rows, request) {
  const ov = s.overview;
  const list = !companyId ? '<p class="padded">اختر الشركة لعرض طلباتها المستحقة.</p>' : !rows.length ? '<p class="padded">لا طلبات مستحقة على هذه الشركة.</p>'
    : `<label class="ship-all"><input type="checkbox" data-ship-pickall checked> تحديد كل الطلبات (${N(rows.length)})</label><div class="table-scroll"><table><thead><tr><th></th><th>الطلب</th><th>الزبون</th><th>البوليصة</th><th>المبلغ</th><th>رسوم الشركة</th></tr></thead><tbody>
      ${rows.map(x => `<tr><td><input type="checkbox" data-ship-calc name="pick" value="${E(x.id)}" checked aria-label="اختيار الطلب ${N(x.order_no)}"></td><td>#${N(x.order_no)}</td><td>${E(x.customer_name)}</td>
        <td><bdi>${E(x.waybill_no || '')}</bdi></td><td data-cod="${E(x.cod_amount)}">${money(x.cod_amount)}</td>
        <td><input type="number" data-ship-calc name="fee-${E(x.id)}" data-no="${E(x.order_no)}" min="0" step="0.01" value="${x.expected_fee == null ? '' : E(x.expected_fee)}"${x.expected_fee == null ? ' placeholder="اكتب الرسوم" class="needs-value"' : ''} aria-label="رسوم الطلب ${N(x.order_no)}"></td></tr>`).join('')}</tbody></table></div>
      <p class="ship-note">رسوم كل طلب من شرائحه المحفوظة وقت إنشائه؛ عدّلها إن اختلف كشف الشركة.</p>
      <p class="padded" data-ship-totals role="status"></p>`;
  return `${sheetHead('تسجيل تحويل من شركة شحن', 'الطلبات المختارة تصبح «استُلم المال» ويُقيَّد ربح المسوّقات.')}<form id="ship-settle-form" data-request="${E(request)}" novalidate><div class="sheet-body"><div class="form-grid">
    ${field('الشركة', `<select name="company" data-ship-settle-company>${option('', 'اختر الشركة', companyId)}${ov.companies.map(c => option(c.id, c.name, companyId)).join('')}</select>`)}
    ${field('تاريخ الاستلام', `<input name="received_on" type="date" required value="${new Date().toISOString().slice(0, 10)}">`)}
    ${field('المبلغ المستلم فعلياً (ل.س)', '<input name="received" type="number" min="0" step="0.01" required data-ship-calc>', 'ما دخل حسابك أو يدك من هذا التحويل.')}
    ${field('ملاحظة', '<input name="note" maxlength="500">')}
  </div>${list}${formError}</div>${footer('تسجيل التحويل')}</form>`;
}

export function shippingController(ctx) {
  const {state, backend, sheet} = ctx;
  const s = () => state.shipping;
  let reads = 0, sheetRead = 0, settle = null, current = null, ordersById = new Map();
  const missing = e => ['PGRST202', '42883'].includes(String(e?.code)) || /could not find the function/i.test(e?.message || '');
  async function call(name, args) {
    const r = await backend.client.rpc(name, args);
    if (r.error) throw Error(missing(r.error) ? 'قسم الشحن غير مثبّت على هذا الخادم بعد.' : r.error.message || 'تعذّر تنفيذ العملية.');
    return r.data;
  }
  async function loadOrders(read, session) {
    const o = s().orders, result = await call('admin_shipping_orders', {p_filters: {...o.filters, offset: o.offset}});
    if (read === reads && session === ctx.session()) { o.result = result; ordersById = new Map(result.rows.map(r => [r.id, r])); }
  }
  async function load() {
    if (!state.user || state.route !== 'shipping') return;
    const st = s(), read = ++reads, session = ctx.session();
    st.loading = true; st.error = ''; ctx.render();
    try {
      const jobs = [call('admin_shipping_overview', {}).then(v => { if (read === reads && session === ctx.session()) st.overview = v; })];
      if (st.tab === 'orders') jobs.push(loadOrders(read, session));
      if (st.tab === 'setup') jobs.push(call('admin_shipping_coverage', {}).then(v => { if (read === reads && session === ctx.session()) st.coverage = v; }),
        call('admin_shipping_fees', {}).then(v => { if (read === reads && session === ctx.session()) st.fees = v; }));
      if (st.tab === 'settlements') jobs.push(call('admin_shipping_settlements', {p_company: st.settlements.company || null, p_offset: 0}).then(v => { if (read === reads && session === ctx.session()) st.settlements.rows = v.rows; }));
      await Promise.all(jobs);
    } catch (e) { if (read === reads && session === ctx.session()) st.error = e.message; }
    finally { if (read === reads && session === ctx.session()) { st.loading = false; ctx.render(); } }
  }
  const find = id => ordersById.get(id);
  async function dueOrders(company) {
    const rows = []; let offset = 0, total = 1;
    while (rows.length < total && offset < 500) {
      const r = await call('admin_shipping_orders', {p_filters: {company, cod: 'due_from_carrier', offset}});
      rows.push(...r.rows); total = r.total; offset += 50; if (!r.rows.length) break;
    }
    return rows;
  }
  async function openSettle(company = '') {
    const read = ++sheetRead; settle = {company, request: crypto.randomUUID(), rows: []};
    try { if (company) settle.rows = await dueOrders(company); } catch (e) { ctx.notify(e.message); return; }
    if (read !== sheetRead) return;
    ctx.openSheet(settleSheet(s(), company, settle.rows, settle.request)); totals();
  }
  function totals() {
    const form = sheet.querySelector('#ship-settle-form'), out = form?.querySelector('[data-ship-totals]'); if (!out) return;
    let gross = 0, fees = 0;
    form.querySelectorAll('input[name=pick]:checked').forEach(p => { gross += Number(p.closest('tr').querySelector('[data-cod]').dataset.cod); fees += Number(form.elements['fee-' + p.value]?.value || 0); });
    const received = Number(form.elements.received.value || 0), net = gross - fees;
    out.textContent = `الإجمالي ${N(gross)} − رسوم ${N(fees)} = المتوقع ${N(net)} ل.س.` + (form.elements.received.value === '' ? '' : ` الفرق عن المستلم: ${N(received - net)} ل.س.`);
  }
  async function click(action, value) {
    const st = s();
    switch (action) {
      case 'ship-tab': st.tab = value; st.error = ''; return load();
      case 'ship-retry': return load();
      case 'ship-clear': st.orders.filters = {company: '', stage: '', cod: '', search: ''}; st.orders.offset = 0; return load();
      case 'ship-page': st.orders.offset = Math.max(0, st.orders.offset + (value === 'next' ? 50 : -50)); if (st.orders.result && st.orders.offset >= st.orders.result.total) st.orders.offset -= 50; return load();
      case 'ship-company': {
        const c = st.overview?.companies.find(c => c.id === value);
        return ctx.openSheet(companySheet(c));
      }
      case 'ship-areas': {
        const p = st.coverage?.provinces.find(p => p.id === value); if (!p) return;
        if (!st.overview?.companies.some(c => c.active)) return ctx.notify('أضف شركة شحن فعالة أولاً.');
        return ctx.openSheet(areasSheet(p, st));
      }
      case 'ship-fees': {
        const [i, area] = value.split('|'), x = st.fees?.[Number(i)]; if (!x) return;
        return ctx.openSheet(feesSheet(x, area));
      }
      case 'ship-band-add': case 'ship-band-remove': {
        const box = sheet.querySelector('[data-ship-bands]'); if (!box) return;
        const bands = [...box.querySelectorAll('[data-band]')].map(b => ({to: b.querySelector('[name=to]').value, fee: b.querySelector('[name=fee]').value}));
        if (action === 'ship-band-add') { if (bands.length >= 20) return ctx.notify('عشرون شريحة على الأكثر.'); bands.push({to: '', fee: ''}); }
        else { if (bands.length === 1) return; const at = Number(value); const removed = bands.splice(at, 1)[0]; if (at === bands.length && bands.length) bands[bands.length - 1].to = removed.to; }
        // Re-render the rows (numbers and remove buttons follow the new order), then put back what was typed.
        box.innerHTML = bands.map((_, i) => bandRow({from: 0, to: null, fee: null}, i)).join('');
        box.querySelectorAll('[data-band]').forEach((row, i) => { row.querySelector('[name=to]').value = bands[i].to; row.querySelector('[name=fee]').value = bands[i].fee; });
        ctx.setDirty?.(true); bandStarts();
        if (action === 'ship-band-add') box.querySelectorAll('[data-band]')[bands.length - 2]?.querySelector('[name=to]')?.focus();
        return;
      }
      case 'ship-fees-clear': {
        const form = sheet.querySelector('#ship-fees-form'); if (!form || !confirm('إزالة هذا الاستثناء؟ تعود المنطقة إلى شرائح الشركة للطلبات الجديدة.')) return;
        form.dataset.clear = '1'; return submit(form);
      }
      case 'ship-order': { const x = find(value); if (x) { current = x; ctx.openSheet(orderSheet(x, st.overview)); } return; }
      case 'ship-op': { const [op, id] = value.split('|'); return opClick(op, id); }
      case 'ship-settle': return openSettle(value);
      case 'ship-pay-fees': case 'ship-pay-back': {
        const group = (action === 'ship-pay-fees' ? st.overview.officer_fees : st.overview.reimbursements).find(x => x.captain_id === value); if (!group) return;
        if (ctx.isBusy()) return; ctx.setBusy(true);
        try {
          if (!await ctx.verifyAccess()) return;
          const n = await call(action === 'ship-pay-fees' ? 'admin_pay_officer_fees' : 'admin_pay_return_reimbursements', {p_orders: group.order_ids});
          ctx.notify(action === 'ship-pay-fees' ? `سُجّل دفع ${N(n)} أجر.` : `سُجّل تعويض ${N(n)} مرتجع.`);
        } catch (e) { ctx.notify(e.message); } finally { ctx.setBusy(false); }
        return load();
      }
    }
  }
  // A stage action opens its own small form for the order currently shown in the sheet.
  function opClick(value, orderId) {
    const x = current && (!orderId || current.id === orderId) ? current : null; if (!x) return;
    ctx.openSheet(opSheet(x, value, {bearer: (s().overview.companies.find(c => c.id === x.company_id) || {}).return_loss_bearer || 'naturecare'}));
  }
  function filter(input, immediate = false) {
    const o = s().orders; o.filters[input.dataset.shipFilter] = input.value; o.offset = 0;
    clearTimeout(filter.timer); filter.timer = setTimeout(load, immediate ? 0 : 350);
  }
  async function submit(form) {
    if (ctx.isBusy()) return;
    const error = form.querySelector('[data-ship-error]'), session = ctx.session(), el = form.elements; error.textContent = '';
    const fail = m => { error.textContent = m; error.focus(); };
    let name, args, done;
    if (form.id === 'ship-company-form') {
      if (!el.name.value.trim()) return fail('اكتب اسم الشركة.');
      name = 'admin_save_shipping_company';
      args = {p_id: form.dataset.id || null, p_data: {name: el.name.value.trim(), tracking_url: el.tracking_url.value.trim(), remit_days: Number(el.remit_days.value),
        return_loss_bearer: el.return_loss_bearer.value, notes: el.notes.value, active: el.active.checked}};
      done = 'حُفظت الشركة.';
    } else if (form.id === 'ship-areas-form') {
      const areas = [...form.querySelectorAll('input[name=areas]:checked')].map(i => i.value), shipping = el.mode.value === 'shipping';
      if (!areas.length) return fail('اختر منطقة واحدة على الأقل.');
      if (shipping && !el.company.value) return fail('اختر شركة الشحن.');
      if (!el.officer.value) return fail('اختر الكابتن أو مسؤول الشحن.');
      const fee = el.delivery_fee.value, wage = el.officer_fee?.value;
      name = 'admin_set_fulfillment';
      args = {p_province: form.dataset.province, p_areas: areas, p_mode: el.mode.value, p_company: shipping ? el.company.value : null, p_officer: el.officer.value,
        p_delivery_fee: fee === '' ? null : Number(fee), p_officer_fee: shipping && wage !== '' ? Number(wage) : null};
      done = 'طُبّق نوع التنفيذ على المناطق المختارة.';
    } else if (form.id === 'ship-settle-form') {
      const boxes = [...form.querySelectorAll('input[name=pick]:checked')], blank = boxes.find(i => el['fee-' + i.value].value.trim() === '');
      if (!el.company.value || !boxes.length) return fail('اختر الشركة وطلباً واحداً على الأقل.');
      if (blank) { const input = el['fee-' + blank.value]; fail(`اكتب رسوم تحصيل الطلب #${N(input.dataset.no)}؛ لا شريحة تغطي مبلغه.`); input.focus(); return; }
      const picked = boxes.map(i => ({order_id: i.value, fee: Number(el['fee-' + i.value].value)}));
      if (el.received.value === '') return fail('اكتب المبلغ المستلم فعلياً.');
      name = 'admin_record_carrier_settlement';
      args = {p_request: form.dataset.request, p_company: el.company.value, p_received_on: el.received_on.value, p_received: Number(el.received.value), p_items: picked, p_note: el.note.value.trim() || null};
      done = 'سُجّل التحويل وقُيّدت أرباح الطلبات.';
    } else if (form.id === 'ship-fees-form') {
      const clear = form.dataset.clear === '1', tiers = []; let from = 0;
      if (!clear) {
        const bands = [...form.querySelectorAll('[data-band]')];
        for (const [i, b] of bands.entries()) {
          const toText = b.querySelector('[name=to]').value.trim(), feeText = b.querySelector('[name=fee]').value.trim();
          const to = toText === '' ? null : amount(toText), fee = amount(feeText);
          if (to === null && i < bands.length - 1) return fail(`اكتب نهاية الشريحة ${N(i + 1)}؛ الأخيرة وحدها تبقى «وما فوق».`);
          if (to !== null && (!Number.isInteger(to) || to < from)) return fail(`نهاية الشريحة ${N(i + 1)} يجب أن تكون مبلغاً صحيحاً لا يقل عن ${N(from)} ل.س.`);
          if (feeText === '' || Number.isNaN(fee)) return fail(`اكتب رسوم تحصيل الشريحة ${N(i + 1)}.`);
          tiers.push({from, to, fee}); if (to !== null) from = to + 1;
        }
      }
      if (el.area && !el.area.value) return fail('اختر المنطقة.');
      name = 'admin_save_shipping_fees';
      args = {p_captain: form.dataset.captain, p_company: form.dataset.company, p_area: form.dataset.area || el.area?.value || null, p_tiers: tiers};
      done = clear ? 'أُزيل الاستثناء.' : 'حُفظت شرائح رسوم التحصيل. تسري على الطلبات الجديدة.';
    } else if (form.id === 'ship-order-form') {
      const op = form.dataset.op, id = form.dataset.id, note = el.note?.value.trim() || null;
      if (op === 'write_off') { if (!note) return fail('اكتب سبب الشطب.'); name = 'admin_write_off_shipping_order'; args = {p_order: id, p_reason: note}; done = 'شُطب المبلغ.'; }
      else if (op === 'confirm_payment') { name = 'captain_confirm_payment'; args = {p_order: id, p_request: form.dataset.request}; done = 'سُجّل استلام الدفع المسبق. يستطيع مسؤول الشحن تسليم الشحنة للشركة.'; }
      else if (op === 'deliver') { name = 'shipping_deliver'; args = {p_order: id, p_note: note}; done = current && prepaid(current) ? 'سُجّل التسليم للزبون. الطلب مدفوع مسبقاً، فلا مستحق على الشركة.' : 'سُجّل التسليم للزبون. المبلغ مستحق على الشركة.'; }
      else if (op === 'start_return') { name = 'shipping_start_return'; args = {p_order: id, p_note: note}; done = 'بدأ الرجوع.'; }
      else if (op === 'receive_return') { name = 'shipping_receive_return'; args = {p_order: id, p_bearer: el.bearer.value, p_loss: Number(el.loss.value || 0), p_note: note}; done = 'استُلم المرتجع وأُلغي الطلب.'; }
      else if (op.startsWith('progress-')) { const stage = op.slice(9); if (stage === 'delivery_failed' && !note) return fail('اكتب سبب فشل المحاولة.'); name = 'shipping_progress'; args = {p_order: id, p_stage: stage, p_note: note}; done = 'حُدّثت مرحلة الشحنة.'; }
      else return;
    } else return;
    const buttons = [...sheet.querySelectorAll('button,input,select,textarea')].filter(b => !b.disabled), submitBtn = form.querySelector('[type="submit"]'), old = submitBtn.innerHTML;
    ctx.setBusy(true); form.setAttribute('aria-busy', 'true'); buttons.forEach(b => b.disabled = true); submitBtn.innerHTML = `${icon('leaf')}<span>جارٍ الحفظ…</span>`;
    try {
      if (!await ctx.verifyAccess() || session !== ctx.session()) return;
      await call(name, args);
      if (session !== ctx.session()) return;
      ctx.setDirty(false); ctx.setBusy(false); await ctx.closeSheet(); ctx.notify(done); void load();
    } catch (e) { if (session === ctx.session() && form.isConnected) fail(e.message || 'تعذّر الحفظ. تحقّق من الاتصال وأعد المحاولة.'); }
    finally { ctx.setBusy(false); if (form.isConnected) { form.removeAttribute('aria-busy'); buttons.forEach(b => b.disabled = false); submitBtn.innerHTML = old; } }
  }
  // Each band starts right after the previous end: shown live while the ends are typed.
  function bandStarts() {
    let from = 0;
    sheet.querySelectorAll('#ship-fees-form [data-band]').forEach(b => {
      b.querySelector('[data-from]').textContent = Number.isFinite(from) ? N(from) : '…';
      const to = b.querySelector('[name=to]').value.trim(); from = to === '' ? NaN : amount(to) + 1;
    });
  }
  // Sheet-level interactions that need no server round trip.
  function sheetInput(target) {
    if (target.closest('#ship-fees-form') && target.name === 'to') return bandStarts();
    if (target.matches('[data-ship-calc]')) return totals();
    if (target.matches('[data-ship-mode]')) { const only = sheet.querySelector('[data-ship-only]'); if (only) only.hidden = target.value !== 'shipping'; return; }
    if (target.matches('[data-ship-pickall]')) { sheet.querySelectorAll('input[name=pick]').forEach(i => { i.checked = target.checked; }); return totals(); }
    if (target.matches('[data-ship-all]')) { sheet.querySelectorAll('input[name=areas]').forEach(i => { i.checked = target.checked; }); return; }
    if (target.matches('input[name=areas]')) { const all = sheet.querySelector('[data-ship-all]'); if (all) all.checked = [...sheet.querySelectorAll('input[name=areas]')].every(i => i.checked); return; }
    if (target.matches('[data-ship-settle-company]')) { void openSettle(target.value); }
  }
  function reset() { reads++; sheetRead++; settle = null; current = null; ordersById = new Map(); }
  return {load, click, filter, submit, sheetInput, reset};
}
