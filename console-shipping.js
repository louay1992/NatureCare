// Shipping section of the console: orders that a shipping company delivers and collects the cash for.
// Screens and the controller wired to the console session (same pattern as console-captain-ops.js and
// console-peer-transfers.js). Every rule (stages, fees, settlement, profit) is a server decision; this file only
// reads and calls the functions in 20261202050000_shipping_orders_foundation.sql and 20261202060000_shipping_settlements.sql.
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

export const blankShipping = () => ({tab:'orders', overview:null, coverage:null, loading:false, error:'',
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
        x.cod_amount != null ? money(x.cod_amount) : money(Number(x.items_total) + Number(x.delivery_fee)),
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

function setupTab(s) {
  const ov = s.overview, cov = s.coverage;
  const companies = !ov ? skeleton(2) : !ov.companies.length ? empty('لا توجد شركات شحن', 'أضف أول شركة ثم حوّل محافظاتك إلى «شحن».', '', '', 'truck')
    : table(['الشركة', 'رابط التتبع', 'مهلة التحويل', 'عمولة الدفع عند الاستلام', 'خسارة المرتجع الافتراضية', 'المناطق', ''], ov.companies.map(c => [
        `<strong>${E(c.name)}</strong>${c.active ? '' : ' ' + badge('موقوفة', 'gray')}`, c.tracking_url ? '<bdi>' + E(c.tracking_url) + '</bdi>' : '—', `${N(c.remit_days)} يوماً`,
        `${N(c.cod_fee_percent)}٪ + ${money(c.cod_fee_flat)}`, E(BEARERS[c.return_loss_bearer]), N(c.areas), button('تعديل', 'ship-company', c.id, 'text', 'pencil-simple')]));
  const provinces = !cov ? skeleton(3) : cov.provinces.map(p => {
    const shipping = p.areas.filter(a => a.mode === 'shipping').length;
    return `<details class="panel-section"><summary><strong>${E(p.name)}</strong> ${shipping ? badge(`${N(shipping)} من ${N(p.areas.length)} شحن`, 'blue') : badge('توصيل', 'gray')}
      ${button('تعيين نوع التنفيذ', 'ship-areas', p.id, 'text', 'sliders-horizontal')}</summary>
      ${p.areas.length ? table(['المنطقة', 'النوع', 'الشركة', 'الكابتن / مسؤول الشحن', 'أجرة الزبون', 'أجر المسؤول'], p.areas.map(a => [
        `${E(a.name)}${a.active ? '' : ' ' + badge('موقوفة', 'gray')}`, a.mode === 'shipping' ? badge('شحن', 'blue') : badge('توصيل', 'gray'),
        E(ov?.companies.find(c => c.id === a.company_id)?.name || '—'), E(a.captain_name || 'غير مربوط'), money(a.delivery_fee), a.mode === 'shipping' ? money(a.officer_fee) : '—'])) : '<p class="padded">لا مناطق في هذه المحافظة.</p>'}</details>`;
  }).join('');
  return `<section class="panel">${panelHead('شركات الشحن', 'كل شركة تتعامل معها، بشروطها.', button('شركة جديدة', 'ship-company', '', 'primary', 'plus'))}${companies}</section>
    <section class="panel">${panelHead('نوع التنفيذ حسب المحافظة والمنطقة', 'الطلب الجديد يأخذ نوع منطقته وقت إنشائه ولا يتغير بعده. طبّق على المحافظة كلها أو على مناطق منها.')}${provinces}</section>`;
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
    ${field('عمولة الدفع عند الاستلام (٪)', `<input name="cod_fee_percent" type="number" min="0" max="100" step="0.01" required value="${E(c.cod_fee_percent ?? 0)}">`)}
    ${field('رسم ثابت لكل شحنة (ل.س)', `<input name="cod_fee_flat" type="number" min="0" step="0.01" required value="${E(c.cod_fee_flat ?? 0)}">`)}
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
      ${row('المبلغ على الشركة', money(x.cod_amount ?? Number(x.items_total) + Number(x.delivery_fee)))}${row('حالة المال', codPill(x, ov))}
      ${x.officer_fee != null ? row('أجر مسؤول الشحن', money(x.officer_fee) + (x.officer_fee_paid_at ? ' · مدفوع' : '')) : ''}
      ${x.shipping_handed_at ? row('سُلّم للشركة', date(x.shipping_handed_at)) : ''}${x.delivered_at ? row('استلمه الزبون', date(x.delivered_at)) : ''}</dl></div>`;
}

function orderSheet(x, ov) {
  const stage = x.stage, open = ['handed_to_carrier', 'in_transit', 'delivery_failed'].includes(stage);
  const act = (label, op, style = 'secondary', i = '') => button(label, 'ship-op', `${op}|${x.id}`, style, i);
  const close = `<footer class="sheet-footer">${button('إغلاق', 'close', '', 'secondary')}</footer>`;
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
  const ov = s.overview, c = ov.companies.find(c => c.id === companyId);
  const list = !companyId ? '<p class="padded">اختر الشركة لعرض طلباتها المستحقة.</p>' : !rows.length ? '<p class="padded">لا طلبات مستحقة على هذه الشركة.</p>'
    : `<label class="ship-all"><input type="checkbox" data-ship-pickall checked> تحديد كل الطلبات (${N(rows.length)})</label><div class="table-scroll"><table><thead><tr><th></th><th>الطلب</th><th>الزبون</th><th>البوليصة</th><th>المبلغ</th><th>رسوم الشركة</th></tr></thead><tbody>
      ${rows.map(x => `<tr><td><input type="checkbox" data-ship-calc name="pick" value="${E(x.id)}" checked aria-label="اختيار الطلب ${N(x.order_no)}"></td><td>#${N(x.order_no)}</td><td>${E(x.customer_name)}</td>
        <td><bdi>${E(x.waybill_no || '')}</bdi></td><td data-cod="${E(x.cod_amount)}">${money(x.cod_amount)}</td>
        <td><input type="number" data-ship-calc name="fee-${E(x.id)}" min="0" step="0.01" value="${(Number(x.cod_amount) * Number(c.cod_fee_percent) / 100 + Number(c.cod_fee_flat)).toFixed(2)}" aria-label="رسوم الطلب ${N(x.order_no)}"></td></tr>`).join('')}</tbody></table></div>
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
      if (st.tab === 'setup') jobs.push(call('admin_shipping_coverage', {}).then(v => { if (read === reads && session === ctx.session()) st.coverage = v; }));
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
        cod_fee_percent: Number(el.cod_fee_percent.value), cod_fee_flat: Number(el.cod_fee_flat.value), return_loss_bearer: el.return_loss_bearer.value, notes: el.notes.value, active: el.active.checked}};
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
      const picked = [...form.querySelectorAll('input[name=pick]:checked')].map(i => ({order_id: i.value, fee: Number(el['fee-' + i.value].value)}));
      if (!el.company.value || !picked.length) return fail('اختر الشركة وطلباً واحداً على الأقل.');
      if (el.received.value === '') return fail('اكتب المبلغ المستلم فعلياً.');
      name = 'admin_record_carrier_settlement';
      args = {p_request: form.dataset.request, p_company: el.company.value, p_received_on: el.received_on.value, p_received: Number(el.received.value), p_items: picked, p_note: el.note.value.trim() || null};
      done = 'سُجّل التحويل وقُيّدت أرباح الطلبات.';
    } else if (form.id === 'ship-order-form') {
      const op = form.dataset.op, id = form.dataset.id, note = el.note?.value.trim() || null;
      if (op === 'write_off') { if (!note) return fail('اكتب سبب الشطب.'); name = 'admin_write_off_shipping_order'; args = {p_order: id, p_reason: note}; done = 'شُطب المبلغ.'; }
      else if (op === 'deliver') { name = 'shipping_deliver'; args = {p_order: id, p_note: note}; done = 'سُجّل التسليم للزبون. المبلغ مستحق على الشركة.'; }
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
  // Sheet-level interactions that need no server round trip.
  function sheetInput(target) {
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
