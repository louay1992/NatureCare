// Shipping section of the console: orders that a shipping company delivers and collects the cash for.
// Screens and the controller wired to the console session (same pattern as console-captain-ops.js and
// console-peer-transfers.js). Every rule (stages, fees, settlement, profit) is a server decision; this file only
// reads and calls the functions in 20261202050000_shipping_orders_foundation.sql and 20261202060000_shipping_settlements.sql,
// the collection-fee bands of 20261202110000_shipping_collection_fees.sql, and the payments of 20261202210000_shipping_payments.sql
// (cash to the company with the collection fee inside the total, or Sham Cash in advance confirmed here by the administration).
// Since 20261205150000_shipping_captain_accounts (owner, 5 December 2026) the administration deals only with the delivery
// captain who runs the shipping areas: a delivered order's price falls on him like a delivery order (his «رصيد الشحن»,
// received from «المالية»), and what a shipping company owes him is between them. The console records no company
// settlement and writes nothing off; the earlier statements stay readable as history.
import {escapeHTML as E, number as N, date, longDate, money, counted, change, span} from './console-model.js';
import {badge, button, empty, icon, listHead, noRows, clearButton} from './console-views.js';
import {recordBar} from './console-record-bar.js';
import {sheetHead} from './console-forms.js';
import {arabicError, missingFunction} from './console-errors.js';
import {showFieldErrors, tellForm} from './console-feedback.js';
import {contact, person} from './console-contact.js';
import {onPhone, phoneTools, phoneSearch, phoneFilters, clearFilters, phoneCard, phoneCards, quietHead, foldHead, cardFacts} from './console-phone-lists.js';

export const SHIPPING_ROUTES = ['shipping'];
const STAGES = {
  awaiting_confirmation:['بانتظار تأكيد الزبون','blue'], awaiting_handoff:['جاهز للتسليم للشركة','blue'], handed_to_carrier:['تم التسليم للشركة','blue'],
  in_transit:['في الطريق','blue'], arrived:['تم الوصول','blue'], delivery_failed:['محاولة فاشلة','amber'], delivered_by_carrier:['تم التسليم','green'],
  return_started:['قيد الرجوع','amber'], return_received:['رجع إلينا','gray'], reassigned:['حُوّلت لطلب آخر','gray']
};
const COD = {not_due:['لم يُسلَّم بعد','gray'], due_from_carrier:['مستحق على الشركة (سابقًا)','amber'], settled:['على رصيد الكابتن','green'], written_off:['مشطوب سابقًا','red']};
const TABS = [['orders','الطلبات','package'], ['settlements','أرصدة الشحن','wallet'], ['setup','شركات الشحن','map-pin']];
const BEARERS = {naturecare:'الشركة (NatureCare)', captain:'الكابتن'};
const pill = (map, key) => badge(...(map[key] || ['—', 'gray']));
const option = (value, label, selected) => `<option value="${E(value)}"${String(value) === String(selected) ? ' selected' : ''}>${E(label)}</option>`;
// After «عن»: [one, two, 3–10, 11–99, hundreds].
const field = (label, input, hint = '') => `<label class="field"><span>${E(label)}</span>${input}${hint ? `<small>${E(hint)}</small>` : ''}</label>`;

export const blankShipping = () => ({tab:'orders', overview:null, fees:null, loading:false, error:'',
  orders:{filters:{company:'', stage:'', cod:'', waiting:'', search:''}, offset:0, result:null},
  settlements:{company:'', rows:null}});

const skeleton = (rows = 4) => `<div class="ship-skeleton" role="status" aria-label="جارٍ التحميل">${'<i></i>'.repeat(rows)}</div>`;
// One table for every list: on a phone each row becomes a card and every cell carries its column label.
const table = (heads, rows) => `<div class="table-scroll"><table class="ship-table"><thead><tr>${heads.map(h => `<th>${E(h)}</th>`).join('')}</tr></thead><tbody>
  ${rows.map(r => `<tr>${r.map((c, i) => `<td data-label="${E(heads[i] || '')}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const DAY = 86400000;
// A delivered order is late when the company has held its money longer than the company's agreed remittance days.
const late = (x, ov) => x.cod_state === 'due_from_carrier' && x.delivered_at && ov
  ? Date.now() - Date.parse(x.delivered_at) > Number(ov.companies.find(c => c.id === x.company_id)?.remit_days ?? 9999) * DAY : false;
const waybill = x => x.waybill_no ? (x.tracking_url ? `<a href="${E(x.tracking_url)}" target="_blank" rel="noopener noreferrer"><bdi>${E(x.waybill_no)}</bdi></a>` : `<bdi>${E(x.waybill_no)}</bdi>`) : 'بلا بوليصة';
// A delivered order: its price on the captain's shipping balance; prepaid orders owe nothing; earlier settlements by the
// administration (before 5 December 2026) owe nothing either. An order the customer sent back after delivery owes
// nothing as well, whatever the company still holds for it.
const codPill = (x, ov) => late(x, ov) ? badge('متأخر عن مهلة الشركة', 'red')
  : x.cod_state === 'settled' && x.status === 'returned' ? badge('رجع بعد التسليم · لا مستحق')
  : x.cod_state === 'settled' && paidAhead(x) ? badge('مدفوع مسبقًا', 'green')
  : x.cod_state === 'settled' && x.owed_amount != null && !Number(x.owed_amount) ? badge('مُسوّى', 'green') : pill(COD, x.cod_state);
// The order's total (the collection fee inside it) and what the company collects: nothing when paid in advance.
const prepaid = x => x.payment_method === 'shamcash_prepaid';
// Nothing to collect at the door: Sham Cash to the administration, or a delivered order the company collected nothing for
// (the server's carrier_order_state reads both as prepaid).
const paidAhead = x => prepaid(x) || (x.cod_amount != null && !Number(x.cod_amount));
// What a delivered order's sheet says about its money, in the order of carrier_order_state: the captain's shipping
// balance carries the price only when he owes it (owed_amount); otherwise the sheet says why nothing is owed. An order
// the administration settled with the company before 5 December 2026 kept owed_amount 0 and reads 'settled'.
function deliveredNote(x) {
  if (paidAhead(x)) return prepaid(x) ? 'دُفع مسبقًا بشام كاش إلى الإدارة: لم تحصّل الشركة شيئًا، ولا مبلغ على رصيد الكابتن.'
    : 'مدفوع مسبقًا: لم تحصّل الشركة شيئًا، ولا مبلغ على رصيد الكابتن.';
  if (x.cod_state === 'written_off') return 'مشطوب سابقًا: لا مبلغ على رصيد الكابتن.';
  if (Number(x.owed_amount) > 0) return `ثمن الطلب ${money(x.owed_amount)} على رصيد الشحن لدى الكابتن، وما تدفعه الشركة له بينه وبينها.`;
  if (x.cod_state === 'settled') return 'سوّته الإدارة مع الشركة سابقًا: لا مبلغ على رصيد الكابتن.';
  return 'لا مبلغ على رصيد الكابتن لهذا الطلب.';
}
const orderTotal = x => x.total != null ? Number(x.total) : Number(x.items_total) + Number(x.delivery_fee);
const companyAmount = x => x.cod_amount != null ? Number(x.cod_amount) : prepaid(x) ? 0 : orderTotal(x);
const payPill = x => !prepaid(x) ? '' : x.payment_status === 'paid' ? badge('مدفوع مسبقًا · شام كاش', 'green') : badge('بانتظار الدفع المسبق', 'amber');

// Phones: an order is its customer, its stage, where it goes and with whom, and the money; the rest is in its sheet.
const amountOf = x => prepaid(x) ? orderTotal(x) : companyAmount(x);
const orderCard = (x, ov) => phoneCard({action: 'ship-order', value: x.id, attrs: `data-ship-row="${E(x.id)}"`, title: x.customer_name || '—', tag: pill(STAGES, x.stage),
  lines: [`#${N(x.order_no)} · ${[x.province, x.area].filter(Boolean).join('، ') || '—'}`,
    {html: `${E(x.company_name)} · ${x.waybill_no ? `<bdi>${E(x.waybill_no)}</bdi>` : 'بلا بوليصة'}`}],
  amount: E(money(amountOf(x))), flags: (x.due?.state ? badge(x.due.state === 'pickup' ? 'جاهز للاستلام' : 'حان موعد استرداده', x.due.state === 'pickup' ? 'amber' : 'red') : '')
    + (prepaid(x) ? payPill(x) : x.cod_state === 'not_due' ? '' : codPill(x, ov))});

// The captains who run shipping areas: what each owes the administration for delivered shipping orders.
function summaryCards(o) {
  if (!o) return skeleton(2);
  const officers = o.officers || [];
  if (!officers.length) return '';
  if (onPhone()) return `<div class="pl-strip">${officers.map(x => `<section class="panel"><h3>${E(x.name)}</h3><strong>${money(x.shipping_balance)}</strong><small>رصيد الشحن المستحق · عند الشركة ${N(x.in_flight)}</small></section>`).join('')}</div>`;
  return `<div class="summary-grid">${officers.map(x => `<section class="panel summary-card">
    <h3>${E(x.name)}</h3>
    <p class="summary-amount"><strong>${money(x.shipping_balance)}</strong><span>رصيد الشحن المستحق للإدارة</span></p>
    <p>${badge(`سُلّم للزبون ${N(x.delivered)}`, 'green')} <span class="summary-meta">عند الشركة ${N(x.in_flight)}${x.last_delivered ? ' · آخر تسليم ' + date(x.last_delivered) : ''}</span></p></section>`).join('')}</div>`;
}

// `waits`: the server knows what waits in the orders (admin_waiting_work); an older one would not say that it ignored the filter.
function ordersTab(s, waits) {
  const o = s.orders, r = o.result, f = o.filters, ov = s.overview;
  const phoneView = onPhone();
  const rows = !r ? skeleton(5) : !r.rows.length
    ? noRows({filtered: Object.values(f).some(Boolean), clear: clearButton('ship-clear'), title: 'لا طلبات شحن بعد', text: 'تظهر هنا الطلبات التي تقع في مناطق الشحن بعد إنشائها.', icon: 'package'})
    : (phoneView ? phoneCards(r.rows.map(x => orderCard(x, ov)), 'طلبات الشحن') : table(['الطلب', 'الزبون', 'المنطقة', 'الشركة والبوليصة', 'المرحلة', 'المبلغ', 'المال', 'مسؤول الشحن', ''], r.rows.map(x => [
        `<strong>#${N(x.order_no)}</strong><small class="inventory-note">${date(x.created_at)}</small>`,
        `${E(x.customer_name)}<small class="inventory-note">${contact(x.customer_phone, 'الزبون ' + x.customer_name)}</small>`,
        `${E(x.province || '—')}<small class="inventory-note">${E(x.area || '')}</small>`,
        `${E(x.company_name)}<small class="inventory-note">${waybill(x)}</small>`,
        `${pill(STAGES, x.stage)}${x.due && x.due.state ? ' ' + badge(x.due.state === 'pickup' ? 'جاهز للاستلام' : 'حان موعد استرداده', x.due.state === 'pickup' ? 'amber' : 'red') + `<small class="inventory-note">منذ ${span(x.due.days, 'يوم')} عند الشركة</small>` : ''}${x.return_loss_bearer && Number(x.return_loss_amount) ? `<small class="inventory-note">خسارة ${money(x.return_loss_amount)} على ${E(BEARERS[x.return_loss_bearer])}</small>` : ''}`,
        prepaid(x) ? `${money(orderTotal(x))}<small class="inventory-note">${payPill(x)}</small>` : money(companyAmount(x)) + (Number(x.collection_fee) > 0 ? `<small class="inventory-note">منها رسوم التحصيل ${money(x.collection_fee)}</small>` : ''),
        codPill(x, ov), E(x.officer_name || '—'), button('إجراء', 'ship-order', x.id, 'text')])))
      + `<div class="pager"><span>${counted(r.total, 'طلب')}</span><span class="button-row">${button('السابق', 'ship-page', 'prev', 'secondary', 'arrow-right')}${button('التالي', 'ship-page', 'next', 'secondary', 'arrow-left')}</span></div>`;
  const fields = `<label class="field compact"><span>الشركة</span><select data-ship-filter="company">${option('', 'كل الشركات', f.company)}${(ov?.companies || []).map(c => option(c.id, c.name, f.company)).join('')}</select></label>
      <label class="field compact"><span>المرحلة</span><select data-ship-filter="stage">${option('', 'كل المراحل', f.stage)}${Object.entries(STAGES).map(([k, [l]]) => option(k, l, f.stage)).join('')}</select></label>
      <label class="field compact"><span>المال</span><select data-ship-filter="cod">${option('', 'الكل', f.cod)}${[['not_due', 'لم يُسلَّم بعد'], ['settled', 'سُلّم للزبون']].map(([k, l]) => option(k, l, f.cod)).join('')}</select></label>${waits || f.waiting ? `
      <label class="field compact"><span>بحاجة لإجراء</span><select data-ship-filter="waiting">${option('', 'الكل', f.waiting)}${[['due', 'بعد مهلة الشركة'], ['payment', 'بانتظار تأكيد الدفع المسبق']].map(([k, l]) => option(k, l, f.waiting)).join('')}</select></label>` : ''}`;
  if (phoneView) return `<section class="panel" aria-busy="${s.loading}">${listHead('طلبات الشحن')}
    ${phoneTools(phoneSearch('data-ship-filter="search"', f.search, 'البحث برقم الطلب أو الزبون أو الموبايل أو البوليصة'),
      phoneFilters('ship-filters', fields, {active: [f.company, f.stage, f.cod, f.waiting].filter(Boolean).length, clear: clearFilters('ship-clear'), count: r ? counted(r.total, 'طلب') : ''}))}${rows}</section>`;
  return `<section class="panel" aria-busy="${s.loading}">${listHead('طلبات الشحن', 'كل طلب في منطقة شحن، بمرحلته وما تحصّله الشركة من الزبون. عند التسليم يقع ثمنه على رصيد الشحن لدى الكابتن.')}
    <div class="inventory-toolbar">
      ${fields}
      <label class="field compact"><span>بحث</span><input type="search" data-ship-filter="search" value="${E(f.search)}" placeholder="رقم الطلب، الزبون، الموبايل، البوليصة"></label>
    </div>${rows}</section>`;
}

// The button says what it does and how much: a payout is money handed over, not a status to tick.
const payable = (title, caption, rows, action, verb, emptyText) => `<section class="panel" data-ship-owed="${action === 'ship-pay-back' ? 'shipping_losses' : 'shipping_fees'}">${foldHead(title, caption)}
  ${!rows.length ? `<p class="padded">${emptyText}</p>` : onPhone() ? phoneCards(rows.map(x => phoneCard({attrs: 'data-ship-row', title: x.name, tag: `<b class="amount">${money(x.total)}</b>`, lines: [counted(x.orders, 'طلب')], foot: button(`${verb} ${money(x.total)}`, action, x.captain_id, 'secondary', 'wallet')})), title)
    : table(['الكابتن', 'الطلبات', 'المبلغ', ''], rows.map(x => [E(x.name), N(x.orders), money(x.total), button(`${verb} ${money(x.total)}`, action, x.captain_id, 'text', 'wallet')]))}</section>`;

function settlementsTab(s) {
  const ov = s.overview, h = s.settlements.rows, officers = ov?.officers || [];
  const fees = ov?.officer_fees || [], losses = ov?.return_losses || [], back = ov?.reimbursements || [];
  return `<section class="panel">${quietHead('أرصدة الشحن لدى الكباتن', 'ثمن طلبات الشحن التي سلّمتها الشركات للزبائن، على مسؤول الشحن. تستلم دفعاته من «التحصيل والحسابات» باختيار «رصيد الشحن». ما تدفعه شركات الشحن له بينه وبينها.')}
    ${!ov ? skeleton(3) : !officers.length ? empty('لا مسؤول شحن بعد', 'يلزم ربط منطقة شحن بكابتن وشركة من «خريطة التوصيل».', '', '', 'truck')
      : onPhone() ? phoneCards(officers.map(x => phoneCard({attrs: 'data-ship-row', title: x.name, tag: `<b class="amount">${money(x.shipping_balance)}</b>`,
          lines: [`سُلّم للزبون ${N(x.delivered)} · عند الشركة ${N(x.in_flight)}${x.last_delivered ? ' · آخر تسليم ' + date(x.last_delivered) : ''}`],
          foot: Number(x.shipping_balance) > 0 ? button('كشف الحساب والاستلام', 'finance-captain', x.captain_id, 'secondary', 'wallet') : ''})), 'أرصدة الشحن لدى الكباتن')
      : table(['الكابتن', 'رصيد الشحن', 'سُلّم للزبون', 'عند الشركة', 'آخر تسليم', ''], officers.map(x => [`<strong>${E(x.name)}</strong>`, `<strong>${money(x.shipping_balance)}</strong>`,
          N(x.delivered), N(x.in_flight), x.last_delivered ? date(x.last_delivered) : '—', Number(x.shipping_balance) > 0 ? button('كشف الحساب والاستلام', 'finance-captain', x.captain_id, 'text', 'wallet') : '']))}</section>
  ${payable('أجرة شحن الطلبات المدفوعة مسبقًا', 'أجرة الشحن وأجر المسؤول على الزبون. في الطلب النقدي يأخذهما الكابتن مما تدفعه الشركة، فلا تدفع الإدارة شيئًا. وفي الطلب المدفوع مسبقًا بشام كاش وصلت أجرة الشحن كلها إلى الإدارة مع ثمن الطلب، فتسلّمها للمسؤول بعد التسليم.', fees, 'ship-pay-fees', 'تسليم', 'لا أجرة شحن لتسليمها.')}
  ${payable('تعويض المرتجعات على الشركة', 'دفع الكابتن ثمن المرتجع من جيبه والخسارة على NatureCare، فتعوّضه.', back, 'ship-pay-back', 'تعويض', 'لا تعويضات مستحقة.')}
  <section class="panel">${foldHead('خسائر المرتجعات على الكباتن', 'يدفعها الكابتن من جيبه عند استلام المرتجع، فلا تُقيَّد على عهدته ولا يُطالَب بها. للعلم فقط.')}
    ${!losses.length ? '<p class="padded">لا خسائر على الكباتن.</p>' : onPhone() ? phoneCards(losses.map(x => phoneCard({attrs: 'data-ship-row', title: x.name, tag: `<b class="amount">${money(x.total)}</b>`, lines: [counted(x.orders, 'طلب')]})), 'خسائر المرتجعات على الكباتن') : table(['الكابتن', 'الطلبات', 'المبلغ الذي تحمّله'], losses.map(x => [E(x.name), N(x.orders), money(x.total)]))}</section>
  ${ov && Number(ov.legacy_settlements) ? `<section class="panel">${foldHead('كشوف التسوية السابقة', 'تحويلات سجّلتها الإدارة من الشركات قبل 5 كانون الأول 2026. للعلم فقط؛ لم تعد الإدارة تسجّل تسويات الشركات.')}
    ${!h ? skeleton(3) : !h.length ? '<p class="padded">لا كشوف.</p>'
      : onPhone() ? phoneCards(h.map(x => phoneCard({attrs: 'data-ship-row', title: x.company_name, tag: `<b class="amount">${money(x.received_amount)}</b>`,
          lines: [`كشف #${N(x.settlement_no)} · ${longDate(x.received_on)} · ${counted(x.orders, 'طلب')}`], flags: Number(x.difference) === 0 ? badge('مطابق', 'green') : badge(change(x.difference), Number(x.difference) < 0 ? 'red' : 'amber'),
          more: cardFacts([['الإجمالي', money(x.gross_amount)], ['الرسوم', money(x.fees_total)], ['المتوقع', money(x.expected_net)], ['المستلم', money(x.received_amount)], ['سجّله', E(x.created_by || '')]])})), 'كشوف التسوية السابقة')
      : table(['الكشف', 'الشركة', 'تاريخ الاستلام', 'الطلبات', 'الإجمالي', 'الرسوم', 'المتوقع', 'المستلم', 'الفرق'], h.map(x => [`#${N(x.settlement_no)}<small class="inventory-note">${E(x.created_by || '')}</small>`,
          E(x.company_name), longDate(x.received_on), N(x.orders), money(x.gross_amount), money(x.fees_total), money(x.expected_net), money(x.received_amount),
          Number(x.difference) === 0 ? badge('مطابق', 'green') : badge(change(x.difference), Number(x.difference) < 0 ? 'red' : 'amber')]))}</section>` : ''}`;
}

// ───────────── collection fees: fixed fee by order amount band, per company and officer, with area exceptions ─────────────
const amount = v => { const t = String(v ?? '').replace(/[\s,٬،]/g, '').replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632); return /^\d{1,12}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN; };
const bandText = t => `${t.to == null ? `من ${N(t.from)} وما فوق` : `من ${N(t.from)} إلى ${N(t.to)}`}: <b>${money(t.fee)}</b>`;
export const bandList = tiers => tiers?.length ? `<ul class="ship-bands">${tiers.map(t => `<li>${bandText(t)}</li>`).join('')}</ul>` : badge('لم تُحدَّد بعد', 'amber');
const changedBy = x => x.updated_at ? `${x.updated_by_admin ? 'لوحة التحكم' : 'مسؤول الشحن'}<small class="inventory-note">${E(date(x.updated_at))}</small>` : '—';

function feesPanel(s) {
  const f = s.fees;
  const body = !f ? skeleton(2) : !f.length ? empty('لا مسؤولي شحن بعد', 'يلزم ربط منطقة شحن بشركة ومسؤول؛ يحدد المسؤول رسومها من تطبيقه وتظهر هنا.', '', '', 'wallet')
    : (rows => onPhone() ? phoneCards(rows.map(([, , bands, exceptions, by, edit], i) => phoneCard({attrs: 'data-ship-row', title: f[i].company, tag: f[i].tiers?.length ? '' : badge('ناقصة', 'amber'),
        lines: [f[i].captain_name], side: `${counted(f[i].tiers?.length || 0, 'شريحة')} · ${f[i].exceptions.length ? 'مناطق مستثناة: ' + N(f[i].exceptions.length) : 'بلا استثناءات'}`,
        more: cardFacts([['الشرائح', bands], ['استثناءات المناطق', exceptions], ['آخر تعديل', by]]) + `<span class="pl-card-actions">${edit}</span>`})), 'رسوم التحصيل')
      : table(['الشركة', 'مسؤول الشحن', 'الشرائح', 'استثناءات المناطق', 'آخر تعديل', ''], rows))(f.map((x, i) => {
        const free = (x.areas || []).filter(a => !x.exceptions.some(e => e.area_id === a.area_id));
        const exceptions = x.exceptions.map(e => `<div class="ship-exception"><b>${E(e.name)}</b>${bandList(e.tiers)}${button('تعديل', 'ship-fees', `${i}|${e.area_id}`, 'text', 'pencil-simple')}</div>`).join('');
        return [`<strong>${E(x.company)}</strong>`, E(x.captain_name), bandList(x.tiers),
          (exceptions || '<span class="inventory-note">لا استثناءات</span>') + (free.length ? button('استثناء لمنطقة', 'ship-fees', `${i}|new`, 'text', 'plus') : ''),
          changedBy(x), button('تعديل الشرائح', 'ship-fees', `${i}|`, 'text', 'pencil-simple')];
      }));
  return `<section class="panel">${foldHead('رسوم التحصيل', 'مبلغ ثابت تقتطعه شركة الشحن حسب قيمة الطلب. يحدده مسؤول الشحن من تطبيقه، وتراه وتعدّله هنا. التعديل يسري على الطلبات الجديدة فقط؛ كل طلب يحتفظ بشرائح وقت إنشائه.')}${body}</section>`;
}

export const bandRow = (t, i, removeAction = 'ship-band-remove') => `<div class="ship-band" data-band>
    <span class="ship-band-head"><i>${N(i + 1)}</i>من <b data-from>${N(t.from ?? 0)}</b> ل.س</span>
    ${field('إلى (ل.س)', `<input name="to" inputmode="numeric" autocomplete="off" placeholder="وما فوق" value="${t.to == null ? '' : E(N(t.to))}">`)}
    ${field('رسوم التحصيل (ل.س)', `<input name="fee" inputmode="numeric" autocomplete="off" placeholder="مثلًا 1,500" value="${t.fee == null ? '' : E(N(t.fee))}">`)}
    <button type="button" class="button text" data-action="${removeAction}" data-value="${i}" aria-label="حذف الشريحة ${N(i + 1)}">${icon('x')}</button></div>`;


export function readShippingBands(container) {
  let from = 0;
  const bands = [...container.querySelectorAll('[data-band]')];
  return bands.map((band, i) => {
    const end = band.querySelector('[name=to]').value.trim();
    const to = end === '' ? null : amount(end);
    const fee = amount(band.querySelector('[name=fee]').value);
    if (to === null && i < bands.length - 1) throw Error(`يلزم كتابة نهاية الشريحة ${N(i + 1)}. الأخيرة وحدها تمتد «وما فوق».`);
    if (to !== null && (!Number.isInteger(to) || to < from)) throw Error(`نهاية الشريحة ${N(i + 1)} يجب أن تكون مبلغًا صحيحًا لا يقل عن ${money(from)}.`);
    if (!Number.isFinite(fee)) throw Error(`يلزم كتابة رسوم تحصيل الشريحة ${N(i + 1)}.`);
    const tier = {from, to, fee};
    if (to !== null) from = to + 1;
    return tier;
  });
}

export function paintShippingBandStarts(container) {
  let from = 0;
  for (const band of container.querySelectorAll('[data-band]')) {
    band.querySelector('[data-from]').textContent = Number.isFinite(from) ? N(from) : '…';
    const end = band.querySelector('[name=to]').value.trim();
    from = end === '' ? NaN : amount(end) + 1;
  }
}

export function changeShippingBands(container, add, index, removeAction = 'ship-band-remove') {
  if (!container) return;
  const bands = [...container.querySelectorAll('[data-band]')].map(band => ({
    to: band.querySelector('[name=to]').value, fee: band.querySelector('[name=fee]').value
  }));
  if (add) {
    if (bands.length >= 20) return 'عشرون شريحة على الأكثر.';
    bands.push({to: '', fee: ''});
  } else {
    if (bands.length === 1 || index < 0 || index >= bands.length || !Number.isInteger(index)) return;
    const [removed] = bands.splice(index, 1);
    if (index === bands.length) bands.at(-1).to = removed.to;
  }
  container.innerHTML = bands.map((_, i) => bandRow({from: 0, to: null, fee: null}, i, removeAction)).join('');
  const rows = [...container.querySelectorAll('[data-band]')];
  rows.forEach((row, i) => {
    row.querySelector('[name=to]').value = bands[i].to;
    row.querySelector('[name=fee]').value = bands[i].fee;
  });
  paintShippingBandStarts(container);
  rows[Math.min(add ? bands.length - 2 : index, bands.length - 1)]?.querySelector(add ? '[name=to]' : 'button')?.focus();
}

function feesSheet(x, area) {
  const exc = area && area !== 'new' ? x.exceptions.find(e => e.area_id === area) : null;
  const free = (x.areas || []).filter(a => !x.exceptions.some(e => e.area_id === a.area_id));
  const tiers = (exc ? exc.tiers : x.tiers).length ? (exc ? exc.tiers : x.tiers) : area === 'new' && x.tiers.length ? x.tiers : [{from: 0, to: null, fee: null}];
  const title = exc ? `استثناء ${exc.name}` : area === 'new' ? 'استثناء جديد لمنطقة' : 'شرائح رسوم التحصيل';
  return `${sheetHead(title, `${x.company} · ${x.captain_name}`)}<form id="ship-fees-form" data-captain="${E(x.captain_id)}" data-company="${E(x.company_id)}" data-area="${E(exc ? exc.area_id : '')}" novalidate><div class="sheet-body">
    ${area === 'new' ? field('المنطقة', `<select name="area" required>${option('', 'اختيار المنطقة', '')}${free.map(a => option(a.area_id, a.province ? `${a.name} · ${a.province}` : a.name, '')).join('')}</select>`, 'منطقة تتقاضى فيها الشركة رسومًا مختلفة عن شرائحها العامة. بدأنا من شرائح الشركة.') : ''}
    <p class="ship-note">الشريحة الأولى تبدأ من 0، وكل شريحة تبدأ بعد نهاية السابقة مباشرة. يلزم ترك «إلى» فارغًا في الأخيرة لتعني «وما فوق».</p>
    <div class="ship-bands-edit" data-ship-bands>${tiers.map((tier, i) => bandRow(tier, i)).join('')}</div>
    ${button('إضافة شريحة', 'ship-band-add', '', 'secondary', 'plus')}
  ${formError}</div>${footer('حفظ الشرائح', exc ? button('إزالة الاستثناء', 'ship-fees-clear', '', 'danger', 'x') : '')}</form>`;
}

function setupTab(s) {
  const ov = s.overview;
  const companies = !ov ? skeleton(2) : !ov.companies.length ? empty('لا شركات شحن بعد', 'يلزم إضافة شركة لاختيارها عند إعداد منطقة شحن.', '', '', 'truck')
    : onPhone() ? phoneCards(ov.companies.map(c => phoneCard({attrs: 'data-ship-row', title: c.name, tag: c.active ? feeState(s, c) : badge('موقوفة', 'gray'),
        lines: [`مهلة التحويل ${counted(c.remit_days, 'يوم')} · خسارة المرتجع على ${BEARERS[c.return_loss_bearer]}`],
        foot: button(`المناطق (${N(c.areas)})`, 'coverage-company', c.id, 'secondary', 'map-pin') + button('تعديل', 'ship-company', c.id, 'secondary', 'pencil-simple')})), 'شركات الشحن')
    : table(['الشركة', 'رابط التتبع', 'مهلة التحويل', 'رسوم التحصيل', 'خسارة المرتجع الافتراضية', 'المناطق', ''], ov.companies.map(c => [
        `<strong>${E(c.name)}</strong>${c.active ? '' : ' ' + badge('موقوفة', 'gray')}`, c.tracking_url ? '<bdi>' + E(c.tracking_url) + '</bdi>' : '—', counted(c.remit_days, 'يوم'),
        feeState(s, c), E(BEARERS[c.return_loss_bearer]), button('مناطق الشركة (' + N(c.areas) + ')','coverage-company',c.id,'text','map-pin'),
        button('تعديل', 'ship-company', c.id, 'text', 'pencil-simple')]));
  return `<section class="panel">${quietHead('شركات الشحن', 'شركات النقل وشروطها.', button('شركة جديدة', 'ship-company', '', 'primary', 'plus'))}${companies}</section>
    ${feesPanel(s)}`;
}

// Whether every officer of a company has its bands; the bands themselves are in the «رسوم التحصيل» panel.
function feeState(s, c) {
  if (!s.fees) return '…';
  const rows = s.fees.filter(x => x.company_id === c.id);
  return !rows.length ? '—' : rows.every(x => x.tiers.length) ? badge('محددة بالشرائح', 'green') : badge('ناقصة عند مسؤول', 'amber');
}

export function shippingPage(st) {
  const s = st.shipping;
  const body = s.error ? `<section class="error-panel" role="alert"><h2>تعذّر تحميل الشحن</h2><p>${E(s.error)}</p>${button('إعادة المحاولة', 'ship-retry', '', 'primary', 'arrows-clockwise')}</section>`
    : s.tab === 'settlements' ? settlementsTab(s) : s.tab === 'setup' ? setupTab(s) : summaryCards(s.overview) + ordersTab(s, st.waitingWork?.known === true);
  return `<div class="ship-tabs" role="tablist" aria-label="أقسام الشحن">${TABS.map(([k, l, i]) => `<button type="button" role="tab" class="button ${s.tab === k ? 'primary' : 'secondary'}" aria-selected="${s.tab === k}" data-action="ship-tab" data-value="${k}">${icon(i)}<span>${l}</span></button>`).join('')}</div><div class="ship-body" data-tab="${s.tab}">${body}</div>`;
}

const footer = (label, extra = '') => `<footer class="sheet-footer">${extra}${button('رجوع', 'close', '', 'secondary')}<button type="submit" class="button primary"><span>${E(label)}</span></button></footer>`;
const formError = '<p class="form-error" role="alert" data-ship-error tabindex="-1"></p>';

function companySheet(c = {}) {
  return `${sheetHead(c.id ? 'تعديل شركة الشحن' : 'شركة شحن جديدة')}<form id="ship-company-form" data-id="${E(c.id || '')}" novalidate><div class="sheet-body"><div class="form-grid">
    ${field('اسم الشركة', `<input name="name" maxlength="120" required value="${E(c.name || '')}">`)}
    ${field('رابط التتبع', `<input name="tracking_url" dir="ltr" inputmode="url" placeholder="https://…/{waybill}" value="${E(c.tracking_url || '')}">`, 'يبدأ بـ https ويحوي {waybill} مكان رقم البوليصة. اختياري.')}
    ${field('مهلة التحويل (يومًا)', `<input name="remit_days" type="number" min="0" max="90" step="1" required value="${E(c.remit_days ?? 7)}">`, 'بعدها يُعدّ المبلغ متأخرًا.')}
    <p class="ship-note">رسوم التحصيل ليست نسبة: هي شرائح بمبلغ ثابت حسب قيمة الطلب، يحددها مسؤول الشحن لكل شركة وتظهر في «رسوم التحصيل» أسفل الصفحة.</p>
    ${field('خسارة المرتجع تقع افتراضيًا على', `<select name="return_loss_bearer">${Object.entries(BEARERS).map(([k, l]) => option(k, l, c.return_loss_bearer || 'naturecare')).join('')}</select>`, 'يمكن تغييرها عند استلام كل مرتجع.')}
    ${field('ملاحظات', `<textarea name="notes" rows="2" maxlength="1000">${E(c.notes || '')}</textarea>`)}
    <label class="peer-setting-toggle"><span><b>شركة فعّالة</b></span><input type="checkbox" name="active"${c.active === false ? '' : ' checked'}></label>
  </div>${formError}</div>${footer('حفظ الشركة')}</form>`;
}

function journey(x) {
  const back = ['return_started', 'return_received'].includes(x.stage);
  const steps = back ? [['awaiting_confirmation', 'تأكيد الزبون'], ['handed_to_carrier', 'تم التسليم للشركة'], ['return_started', 'قيد الرجوع'], ['return_received', 'رجع إلينا']]
    : [['awaiting_confirmation', 'تأكيد الزبون'], ['handed_to_carrier', 'تم التسليم للشركة'], ['in_transit', 'في الطريق'], ['arrived', 'تم الوصول'], ['delivered_by_carrier', 'تم التسليم']];
  const key = x.stage === 'delivery_failed' ? 'arrived' : x.stage === 'awaiting_handoff' ? 'awaiting_confirmation' : x.stage;
  const at = Math.max(0, steps.findIndex(([k]) => k === key));
  return `<ol class="ship-journey${x.stage === 'delivery_failed' ? ' has-warning' : ''}" style="--at:${at};--steps:${steps.length}" aria-label="مراحل الشحنة">${steps.map(([, l], i) =>
    `<li class="${i < at ? 'is-done' : i === at ? 'is-current' : ''}"${i === at ? ' aria-current="step"' : ''}><i>${i < at ? icon('check') : ''}</i><span>${E(l)}</span></li>`).join('')}</ol>`;
}

function orderSummary(x, ov) {
  const row = (k, v) => `<div><dt>${E(k)}</dt><dd>${v}</dd></div>`;
  return `<div class="sheet-body ship-summary">${journey(x)}${x.stage === 'delivery_failed' ? `<p class="ship-warning" role="status">${icon('warning-circle')}<span>آخر محاولة تسليم فشلت؛ يلزم متابعة الزبون أو بدء الرجوع.</span></p>` : ''}
    <dl class="ship-facts">${row('الزبون', person('الزبون', x.customer_name, x.customer_phone))}${row('المنطقة', `${E(x.province || '—')} · ${E(x.area || '')}`)}
      ${row('الشركة والبوليصة', `${E(x.company_name)} · ${waybill(x)}`)}${row('مسؤول الشحن', E(x.officer_name || '—'))}
      ${row('قيمة المنتجات', money(x.items_total))}${row('أجرة الشحن على الزبون', money(x.delivery_fee) + (Number(x.officer_fee) > 0 ? `<small class="inventory-note">منها أجر مسؤول الشحن ${money(x.officer_fee)}</small>` : ''))}
      ${x.collection_fee != null ? row('رسوم التحصيل على الزبون', prepaid(x) ? `${money(0)}<small class="inventory-note">لا تُحسب مع الدفع المسبق بشام كاش؛ تُضاف إذا تغيّرت طريقة الدفع إلى نقدًا لشركة الشحن</small>` : `${money(x.collection_fee)}<small class="inventory-note">على المنتجات والشحن معًا (${money(Number(x.items_total) + Number(x.delivery_fee))})</small>`) : ''}
      ${row('إجمالي الطلب', `<b>${money(orderTotal(x))}</b>`)}
      ${'payment_method' in x ? row('طريقة الدفع', prepaid(x) ? `شام كاش مسبقًا إلى رمز الإدارة ${payPill(x)}${x.paid_at ? ' · ' + date(x.paid_at) : ''}` : 'نقدًا لشركة الشحن عند الاستلام') : ''}
      ${row('تحصّله الشركة من الزبون', prepaid(x) ? (!x.tsa_managed||x.payment_status==='paid'?'لا شيء · مدفوع مسبقًا':'لا شيء · بانتظار الدفع') : money(companyAmount(x)))}${row('حالة المال', codPill(x, ov))}
      ${x.stage === 'delivered_by_carrier' && Number(x.owed_amount) ? row('على رصيد الشحن لدى الكابتن', money(x.owed_amount)) : ''}
      ${'expected_fee' in x && x.collection_fee == null ? row('رسوم التحصيل المتوقعة', x.expected_fee == null ? badge('لا شريحة تغطي المبلغ', 'amber') : money(x.expected_fee)) : ''}
      ${prepaid(x) && Number(x.delivery_fee) > 0 ? row('أجرة الشحن للمسؤول', money(x.delivery_fee) + (x.officer_fee_paid_at ? ' · سلّمتها الإدارة' : ' · تسلّمها الإدارة بعد التسليم')) : Number(x.delivery_fee) > 0 ? row('أجرة الشحن للمسؤول', money(x.delivery_fee) + '<small class="inventory-note">يأخذها الكابتن مما تدفعه الشركة</small>') : ''}
      ${x.shipping_handed_at ? row('سُلّم للشركة', date(x.shipping_handed_at)) : ''}${x.delivered_at ? row('استلمه الزبون', date(x.delivered_at)) : ''}</dl></div>`;
}

// The step a shipment waits for, by where it stands; the server takes any of the others from there too (shipping_progress).
const NEXT_STEP = {handed_to_carrier:'progress-in_transit', in_transit:'progress-arrived', arrived:'deliver', delivery_failed:'deliver', return_started:'receive_return'};
const SHIP_STEPS = [['progress-in_transit', 'الشحنة في الطريق', 'truck'], ['progress-arrived', 'تم الوصول', 'map-pin'], ['deliver', 'استلمها الزبون ودفع', 'check'],
  ['progress-delivery_failed', 'محاولة فاشلة', 'warning-circle'], ['start_return', 'بدأ الرجوع', 'arrow-right'], ['receive_return', 'رجعت الشحنة إلينا', 'package']];
export function shipmentSheet(x, ov) {
  const stage = x.stage, step = NEXT_STEP[stage];
  const act = ([op, label, i], style = 'secondary') => button(label, 'ship-op', `${op}|${x.id}`, style, i);
  // What stands already is not offered again, but another attempt may fail as the one before did.
  const others = SHIP_STEPS.filter(([op]) => step && stage !== 'return_started' && op !== step && op !== 'progress-' + stage || stage === 'delivery_failed' && op === 'progress-delivery_failed');
  const {footer: bar, block} = recordBar({next: step ? act(SHIP_STEPS.find(s => s[0] === step), 'primary') : '', others: others.map(s => act(s))});
  // Prepaid shipping: the customer pays the administration's Sham Cash code; the administration confirms it here, and only
  // then can the officer hand the parcel to the company.
  if (x.tsa_managed && prepaid(x) && x.payment_status !== 'paid' && ['awaiting_confirmation', 'awaiting_handoff'].includes(stage))
    return `${sheetHead('طلب شحن #' + N(x.order_no), x.company_name)}${orderSummary(x, ov)}<p class="info-note">بانتظار مطابقة حوالة شام كاش إلى الإدارة. يمكنك متابعة الشحنة بعد اعتمادها.</p>${bar}`;
  const head = sheetHead('طلب شحن #' + N(x.order_no), `${x.company_name} · ${x.customer_name}`) + orderSummary(x, ov);
  if (prepaid(x) && x.payment_status !== 'paid' && ['awaiting_confirmation', 'awaiting_handoff'].includes(stage))
    return `<form id="ship-order-form" data-op="confirm_payment" data-id="${E(x.id)}" data-request="${E(crypto.randomUUID())}" novalidate>${head}<div class="sheet-body" data-testid="ship-confirm-payment">
        <p>${payPill(x)} اختار الزبون الدفع المسبق بشام كاش: ${money(orderTotal(x))} إلى رمز الإدارة، دون رسوم تحصيل.</p>
        <p class="ship-note">يلزم التأكد من وصول المبلغ إلى حساب شام كاش للإدارة، ثم التأكيد. بعدها يسلّم مسؤول الشحن الشحنة للشركة ولا تحصّل الشركة شيئًا.</p>${formError}</div>
        ${recordBar({next: '<button type="submit" class="button primary"><span>تأكيد استلام الدفع</span></button>'}).footer}</form>`;
  const track = step && x.tracking_url ? ` <a href="${E(x.tracking_url)}" target="_blank" rel="noopener noreferrer">تتبع الشحنة</a>` : '';
  const said = stage === 'awaiting_confirmation' || stage === 'awaiting_handoff'
    ? 'يتولّى مسؤول الشحن التواصل مع الزبون وتأكيد المعلومات والمبلغ ثم تصوير إشعار الشحن وتسليم الشحنة للشركة من تطبيقه. لا يمكن إتمام هذه الخطوات من اللوحة.'
    : step ? '' : stage === 'delivered_by_carrier' ? E(deliveredNote(x)) : 'لا إجراءات متاحة لهذه الحالة.';
  return `${head}<div class="sheet-body"><p>${pill(STAGES, stage)}${track}${!step && !stage.startsWith('awaiting') ? ' ' + codPill(x, ov) : ''}</p>${said ? `<p>${said}</p>` : ''}${block}</div>${bar}`;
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

export function shippingController(ctx) {
  const {state, backend, sheet} = ctx;
  const s = () => state.shipping;
  let reads = 0, current = null, ordersById = new Map();
  async function call(name, args) {
    const r = await backend.request(name, args);
    if (r.error) throw Error(missingFunction(r.error) ? 'قسم الشحن غير مثبّت على هذا الخادم بعد.' : arabicError(r.error, 'تعذّر تنفيذ العملية. يلزم تحديث القسم ثم إعادة المحاولة.'));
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
      if (st.tab === 'setup') jobs.push(call('admin_shipping_fees', {}).then(v => { if (read === reads && session === ctx.session()) st.fees = v; }));
      await Promise.all(jobs);
      // The earlier company statements, read only when there are any.
      if (st.tab === 'settlements' && Number(st.overview?.legacy_settlements) && read === reads)
        await call('admin_shipping_settlements', {p_company: null, p_offset: 0}).then(v => { if (read === reads && session === ctx.session()) st.settlements.rows = v.rows; });
    } catch (e) { if (read === reads && session === ctx.session()) st.error = arabicError(e); }
    finally { if (read === reads && session === ctx.session()) { st.loading = false; ctx.render(); } }
  }
  const find = id => ordersById.get(id);
  async function click(action, value) {
    const st = s();
    switch (action) {
      case 'ship-tab': st.tab = value; st.error = ''; return load();
      case 'ship-retry': return load();
      case 'ship-clear': st.orders.filters = blankShipping().orders.filters; st.orders.offset = 0; return load();
      case 'ship-page': st.orders.offset = Math.max(0, st.orders.offset + (value === 'next' ? 50 : -50)); if (st.orders.result && st.orders.offset >= st.orders.result.total) st.orders.offset -= 50; return load();
      case 'ship-company': {
        const c = st.overview?.companies.find(c => c.id === value);
        return ctx.openSheet(companySheet(c));
      }
      case 'ship-fees': {
        const [i, area] = value.split('|'), x = st.fees?.[Number(i)]; if (!x) return;
        return ctx.openSheet(feesSheet(x, area));
      }
      case 'ship-band-add': case 'ship-band-remove': {
        const warning = changeShippingBands(sheet.querySelector('[data-ship-bands]'), action === 'ship-band-add', Number(value));
        if (warning) return ctx.notify(warning, {kind: 'info'});
        ctx.setDirty?.(true);
        return;
      }
      case 'ship-fees-clear': {
        const form = sheet.querySelector('#ship-fees-form'); if (!form) return;
        const x = st.fees?.find(x => x.captain_id === form.dataset.captain && x.company_id === form.dataset.company), area = x?.exceptions.find(e => e.area_id === form.dataset.area);
        if (!await ctx.ask({title: `إزالة استثناء ${area?.name || 'المنطقة'}؟`, description: `تعود المنطقة إلى شرائح ${x?.company || 'الشركة'} العامة في الطلبات الجديدة.`, label: 'إزالة الاستثناء', tone: 'danger'}) || !form.isConnected) return;
        form.dataset.clear = '1'; return submit(form);
      }
      case 'ship-order': { const x = find(value); if (x) { current = x; ctx.openRecord(shipmentSheet(x, st.overview), {kind: 'shipment', id: x.id}); } return; }
      case 'ship-op': { const [op, id] = value.split('|'); return opClick(op, id); }
      case 'ship-pay-fees': case 'ship-pay-back': {
        const group = (action === 'ship-pay-fees' ? st.overview.officer_fees : st.overview.reimbursements).find(x => x.captain_id === value); if (!group) return;
        if (ctx.isBusy()) return;
        const fees = action === 'ship-pay-fees', sum = money(group.total), label = `${fees ? 'تسليم' : 'تعويض'} ${sum}`;
        // The server has no way back from a payout recorded by mistake, so the question names everything it is for.
        const done = await ctx.ask({title: `${fees ? 'تسليم أجرة الشحن للكابتن' : 'تعويض الكابتن'} ${group.name}؟`,
          description: `${sum} عن ${counted(group.orders, fees ? 'طلب' : 'مرتجع', '', {after:true})}. يُسجَّل الدفع فور التأكيد، ولا يمكن التراجع عنه من اللوحة.`, label, icon: 'wallet',
          failure: 'تعذّر تسجيل العملية. يلزم تحديث القسم والتحقق منها.', run: async () => {
            ctx.setBusy(true);
            try { return await ctx.verifyAccess() ? await call(fees ? 'admin_pay_officer_fees' : 'admin_pay_return_reimbursements', {p_orders: group.order_ids}) : null; }
            finally { ctx.setBusy(false); }
          }});
        if (!done || done.result === null) return;
        // The server counts what it recorded now: orders already paid from another window are not paid twice.
        const n = Number(done.result), all = n >= group.order_ids.length;
        ctx.notify(all ? `سُجّل ${label} للكابتن ${group.name}.` : n ? `سُجّل ${N(n)} من ${N(group.order_ids.length)}، وما بقي مسجّل من قبل.` : 'هذه الدفعة مسجّلة من قبل، ولم يُسجّل شيء جديد.', all ? {} : {kind: 'info'});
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
    const fail = (m, field) => { if (field && showFieldErrors(form, [[field, m]])) return; tellForm(error, m); error.focus({preventScroll: true}); };
    let name, args, done;
    if (form.id === 'ship-company-form') {
      if (!el.name.value.trim()) return fail('يلزم كتابة اسم الشركة.', el.name);
      name = 'admin_save_shipping_company';
      args = {p_id: form.dataset.id || null, p_data: {name: el.name.value.trim(), tracking_url: el.tracking_url.value.trim(), remit_days: Number(el.remit_days.value),
        return_loss_bearer: el.return_loss_bearer.value, notes: el.notes.value, active: el.active.checked}};
      done = 'حُفظت الشركة.';
    } else if (form.id === 'ship-fees-form') {
      const clear = form.dataset.clear === '1';
      delete form.dataset.clear;
      let tiers;
      try { tiers = clear ? [] : readShippingBands(form); }
      catch (e) { return fail(e.message); }
      if (el.area && !el.area.value) return fail('يلزم اختيار المنطقة.', el.area);
      name = 'admin_save_shipping_fees';
      args = {p_captain: form.dataset.captain, p_company: form.dataset.company, p_area: form.dataset.area || el.area?.value || null, p_tiers: tiers};
      done = clear ? 'أُزيل الاستثناء.' : 'حُفظت شرائح رسوم التحصيل. تسري على الطلبات الجديدة.';
    } else if (form.id === 'ship-order-form') {
      const op = form.dataset.op, id = form.dataset.id, note = el.note?.value.trim() || null;
      if (op === 'confirm_payment') { name = 'captain_confirm_payment'; args = {p_order: id, p_request: form.dataset.request}; done = 'سُجّل استلام الدفع المسبق. يستطيع مسؤول الشحن تسليم الشحنة للشركة.'; }
      else if (op === 'deliver') { name = 'shipping_deliver'; args = {p_order: id, p_note: note}; done = current && prepaid(current) ? 'سُجّل التسليم للزبون. الطلب مدفوع مسبقًا، فلا مستحق على الشركة.' : 'سُجّل التسليم للزبون. ثمن الطلب على رصيد الشحن لدى الكابتن.'; }
      else if (op === 'start_return') { name = 'shipping_start_return'; args = {p_order: id, p_note: note}; done = 'بدأ الرجوع.'; }
      else if (op === 'receive_return') { name = 'shipping_receive_return'; args = {p_order: id, p_bearer: el.bearer.value, p_loss: Number(el.loss.value || 0), p_note: note}; done = 'استُلم المرتجع وأُلغي الطلب.'; }
      else if (op.startsWith('progress-')) { const stage = op.slice(9); if (stage === 'delivery_failed' && !note) return fail('يلزم كتابة سبب فشل المحاولة.', el.note); name = 'shipping_progress'; args = {p_order: id, p_stage: stage, p_note: note}; done = 'حُدّثت مرحلة الشحنة.'; }
      else return;
    } else return;
    const buttons = [...sheet.querySelectorAll('button,input,select,textarea')].filter(b => !b.disabled), submitBtn = form.querySelector('[type="submit"]'), old = submitBtn.innerHTML;
    ctx.setBusy(true); form.setAttribute('aria-busy', 'true'); buttons.forEach(b => b.disabled = true); submitBtn.innerHTML = `${icon('leaf')}<span>جارٍ الحفظ…</span>`;
    try {
      if (!await ctx.verifyAccess() || session !== ctx.session()) return;
      await call(name, args);
      if (session !== ctx.session()) return;
      ctx.setDirty(false); ctx.setBusy(false); await ctx.closeSheet(); ctx.notify(done); void load();
    } catch (e) { if (session === ctx.session() && form.isConnected) fail(arabicError(e, 'تعذّر الحفظ. يلزم التحقق من الاتصال وإعادة المحاولة.')); }
    finally { ctx.setBusy(false); if (form.isConnected) { form.removeAttribute('aria-busy'); buttons.forEach(b => b.disabled = false); submitBtn.innerHTML = old; } }
  }
  // Sheet-level interactions that need no server round trip.
  function sheetInput(target) {
    if (target.closest('#ship-fees-form') && target.name === 'to') return paintShippingBandStarts(target.form);
  }
  function reset() { reads++; current = null; ordersById = new Map(); }
  return {load, click, filter, submit, sheetInput, reset};
}
