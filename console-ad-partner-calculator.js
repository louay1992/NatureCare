// «التمويل الإعلاني ← التقارير والتسوية ← حاسبة تمويل الوسيط» for the owner and the authorised accountant. The server computes
// every amount (ads_partner_calculate) and owns every record (ads_partner_settlement); this screen gathers the terms in three
// groups, shows the result before anything is saved, and keeps estimates apart from the statements that create a debt.
import { date, longDate, escapeHTML as E, dayKey, sheetStamp, counted } from './console-model.js';
import { icon, noRows } from './console-views.js';
import { createLeaveGuard } from './console-feedback.js';
import { actions, amount, createSheet, digits, list, request, sheetError, tag } from './console-ad-partner-kit.js';

const VIEWS = [['calc', 'الحاسبة', 'sliders-horizontal'], ['statements', 'الكشوف', 'file-text'], ['balances', 'أرصدة الوسطاء', 'wallet']];
const MODES = [['estimate', 'تقدير قبل التشغيل'], ['actual', 'مطابقة حملة منتهية']];
const STATUS = { estimate: ['تقدير', 'gray'], draft: ['مسودة', 'amber'], approved: ['معتمد', 'green'], reversed: ['معكوس', 'red'] };
const BALANCE = { due_to_partner: ['مستحق للوسيط', 'amber'], settled: ['مسدّد', 'green'], credit_to_naturecare: ['رصيد لصالح NatureCare', 'blue'] };
const LINES = { net: 'صافي الإعلان', meta_tax: 'ضريبة Meta', commission: 'العمولة', commission_tax: 'ضريبة العمولة', payment_fees: 'أجور الدفع',
  partner_credit: 'رصيد الوسيط المستقل' };
const ENTRIES = { invoice: 'فاتورة معتمدة', payment: 'دفعة للوسيط', refund: 'مبلغ ردّه الوسيط', reversal: 'عكس الفاتورة' };
const REQUIRED = ['spend', 'meta_tax', 'commission_fixed', 'commission_rate', 'commission_tax', 'payment_fees'];
// Server messages begin with the field's label, so the field to fix is marked without parsing anything else.
const LABELS = [['رصيد Meta المطبّق', 'meta_credit'], ['ضريبة Meta', 'meta_tax'], ['مصروف Meta', 'spend'], ['العمولة الثابتة', 'commission_fixed'],
  ['نسبة العمولة', 'commission_rate'], ['ضريبة العمولة', 'commission_tax'], ['أجور الدفع', 'payment_fees'], ['رصيد الوسيط المستقل', 'partner_credit'],
  ['الحد الأدنى للعمولة', 'commission_min'], ['سعر الصرف', 'fx_rate'], ['تاريخ الصرف', 'fx_date'], ['العملتان مختلفتان', 'fx_rate'],
  ['رمز العملة', 'settlement_currency'], ['أدخل مرجع فاتورة Meta', 'meta_invoice_ref'], ['أدخل مرجع فاتورة الوسيط', 'partner_invoice_ref'],
  ['الدليل', 'evidence'], ['المرجع', 'partner_invoice_ref']];
const ARABIC = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2',
  '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9', '٫': '.' };

// The same reading of a typed amount as the server: Arabic or Latin digits, an Arabic or Latin decimal mark, grouping removed.
export function readAmount(value) {
  let raw = String(value ?? '').trim().replace(/[٠-٩۰-۹٫]/g, (c) => ARABIC[c]).replace(/[٬\s ]/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw)) raw = raw.replaceAll(',', '');
  return /^\d{1,13}(\.\d{1,6})?$/.test(raw) ? Number(raw) : null;
}
// What remains after payments, in whole minor units of the settlement currency so the preview matches the server's rounding.
export function remainingAfter(due, paid, refunded, currency) {
  const scale = 10 ** digits(currency);
  const minor = (value) => Math.round(Number(value || 0) * scale);
  return (minor(due) - (minor(paid) - minor(refunded))) / scale;
}
// The report and the invoice differ once the gap reaches half a minor unit of the Meta currency, as the server rounds it.
const differsBy = (gap, currency) => gap != null && Number.isFinite(Number(gap)) && Math.abs(Number(gap)) >= 10 ** -digits(currency) / 2;
const stateOf = (remaining) => remaining > 0 ? 'due_to_partner' : remaining < 0 ? 'credit_to_naturecare' : 'settled';
const csvCell = (value) => { const s = String(value ?? ''); return `"${(/^[\s]*[=+\-@]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };
export const settlementCsv = (headers, rows) => `﻿${[headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}`;

function field(name, label, values, { hint = '', type = 'text', required = false, mode = 'decimal', dir = 'ltr', readonly = false, max = 40, placeholder = '' } = {}) {
  return `<label class="field ap-field"><span>${E(label)}${required ? ' <b class="ap-required" aria-hidden="true">*</b>' : ''}</span>
    <input name="${name}" type="${type}" dir="${dir}" ${type === 'text' ? `inputmode="${mode}" maxlength="${max}" autocomplete="off"` : ''}
      value="${E(values[name] ?? '')}"${placeholder ? ` placeholder="${E(placeholder)}"` : ''}${required ? ' aria-required="true"' : ''}${readonly ? ' readonly' : ''}${hint ? ` aria-describedby="ap-hint-${name}"` : ''}>
    ${hint ? `<small id="ap-hint-${name}">${E(hint)}</small>` : ''}</label>`;
}
const currencyField = (name, label, values, readonly) =>
  field(name, label, values, { mode: 'text', max: 3, readonly, required: true, hint: readonly ? 'مثبّتة من عرض الحملة ولا تتغير هنا.' : 'ثلاثة أحرف مثل USD.' });

const spendHint = (v) => v.spend_includes_tax ? 'المبلغ يشمل ضريبة Meta؛ تُطرح مرة واحدة.' : 'قبل ضريبة Meta.';
const settlementHint = (meta) => meta ? `تركها فارغة للتسوية بعملة Meta ${meta}.` : 'يمكن تركها فارغة للتسوية بعملة Meta.';
const direction = (key, meta, settle) => key === 'meta_to_settlement' ? `1 ${meta} = السعر × ${settle}` : `1 ${settle} = السعر × ${meta}`;

function group(key, title, symbol, body, note = '') {
  return `<fieldset class="ap-group" data-ap-group="${key}"><legend><span class="round-icon" aria-hidden="true">${icon(symbol)}</span><span>${E(title)}</span></legend>
    ${note ? `<p class="ap-group-note">${note}</p>` : ''}<div class="ap-group-grid">${body}</div></fieldset>`;
}

export function createPartnerCalculator({ backend, leaveGuard = createLeaveGuard(), kept = {} }) {
  const root = document.createElement('section');
  root.className = 'ap-calc';
  root.setAttribute('aria-labelledby', 'ap-calc-title');
  const sheet = createSheet('ap-calc-sheet', leaveGuard);
  let alive = true, doc = null, failure = null, loading = null, timer = 0, sequence = 0;
  const known = { accounts: new Map(), campaigns: new Map() };
  const filled = (values) => Object.fromEntries(Object.entries(values).filter(([, value]) => value));
  const view = { tab: 'calc', mode: 'estimate', campaign: '', values: {}, result: null, error: null, field: '', computing: false,
    filters: filled(kept), saveError: '', detail: null, breakdownOpen: null };

  root.innerHTML = `<div class="panel-head ap-calc-head"><div><h2 id="ap-calc-title" tabindex="-1">حاسبة تمويل الوسيط</h2>
      <p>تقدير التكلفة قبل التشغيل، ومطابقة فاتورة الوسيط بعد انتهاء الحملة، ثم الاعتماد والدفعات والمبالغ المردودة.</p></div></div>
    <nav class="segmented ap-calc-views" aria-label="أقسام حاسبة الوسيط">${VIEWS.map(([key, label, symbol]) => `<button type="button" class="button plain"
      data-ap-view="${key}" aria-pressed="false">${icon(symbol)}<span>${E(label)}</span></button>`).join('')}</nav>
    <div class="ap-live sr-only" role="status" aria-live="polite" data-ap-live></div>
    <div data-ap-pane="calc"></div><div data-ap-pane="statements" hidden></div><div data-ap-pane="balances" hidden></div>`;
  const pane = (key) => root.querySelector(`[data-ap-pane="${key}"]`);
  const live = root.querySelector('[data-ap-live]');
  // While a sheet is open the page behind it is inert to assistive technology: announce through the sheet's own region.
  const say = (text) => {
    if (sheet.open) { sheet.announce(text); return; }
    live.textContent = ''; requestAnimationFrame(() => { live.textContent = text; });
  };

  // ── Loading ────────────────────────────────────────────────────────────────────────────────────────────────────────────
  function remember(value) {
    for (const s of list(value.statements)) {
      if (s.account_id) known.accounts.set(s.account_id, s.partner_name || '');
      if (s.campaign_id) known.campaigns.set(s.campaign_id, s.campaign_title || 'حملة');
    }
    for (const c of list(value.eligible)) {
      if (c.account_id) known.accounts.set(c.account_id, c.partner_name || '');
      known.campaigns.set(c.campaign_id, c.title || 'حملة');
    }
  }
  async function reload() {
    if (loading) return loading;
    loading = backend.rpc('ads_partner_settlement_workspace', { p_filters: view.filters }).then((value) => {
      if (!value || !Array.isArray(value.statements) || !Array.isArray(value.eligible)) throw new Error('تعذّر قراءة كشوف الوسطاء.');
      doc = value; failure = null; remember(value);
    }).catch((error) => { failure = error; }).finally(() => { loading = null; paintAll(); });
    return loading;
  }
  function eligible(id) { return list(doc?.eligible).find((c) => c.campaign_id === id); }

  // ── Calculator ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  function terms() {
    const v = view.values, campaign = view.mode === 'actual' ? eligible(view.campaign) : null;
    const meta = (campaign?.meta_currency || v.meta_currency || '').toUpperCase(), settle = (v.settlement_currency || meta).toUpperCase();
    const out = { meta_currency: meta, settlement_currency: settle, spend_includes_tax: v.spend_includes_tax === true,
      commission_base: v.commission_base || 'net' };
    for (const key of [...REQUIRED, 'meta_credit', 'partner_credit', 'commission_min']) if (String(v[key] ?? '').trim()) out[key] = String(v[key]).trim();
    if (meta && settle && meta !== settle) Object.assign(out, { fx_rate: String(v.fx_rate || '').trim(), fx_direction: v.fx_direction || 'meta_to_settlement',
      fx_date: v.fx_date || '', fx_reference: String(v.fx_reference || '').trim() });
    return out;
  }
  function missing() {
    const t = terms(), gaps = REQUIRED.filter((key) => !String(view.values[key] ?? '').trim());
    if (!/^[A-Z]{3}$/.test(t.meta_currency)) gaps.push('meta_currency');
    // Left empty, the settlement currency follows Meta's; only a typed code that is not three letters is missing.
    if (String(view.values.settlement_currency ?? '').trim() && !/^[A-Z]{3}$/.test(t.settlement_currency)) gaps.push('settlement_currency');
    if (view.mode === 'actual' && !view.campaign) gaps.push('campaign');
    return gaps;
  }
  function calcForm() {
    const v = view.values, actual = view.mode === 'actual', campaign = actual ? eligible(view.campaign) : null;
    const meta = (campaign?.meta_currency || v.meta_currency || '').toUpperCase(), settle = (v.settlement_currency || meta).toUpperCase();
    const fx = meta && settle && meta !== settle;
    const choices = list(doc?.eligible);
    const campaignPicker = actual ? `<div class="ap-campaign">${choices.length ? `<label class="field ap-wide"><span>الحملة المنتهية الممولة عبر وسيط</span>
        <select name="campaign" data-ap-campaign><option value="">اختيار الحملة</option>${choices.map((c) => `<option value="${E(c.campaign_id)}"${c.campaign_id === view.campaign ? ' selected' : ''}>
          ${E(c.title)} · ${E(c.partner_name)}</option>`).join('')}</select></label>` : `<div class="ap-empty ap-wide">${icon('check-circle')}
          <p>لا توجد حملة ممولة عبر وسيط بانتظار المطابقة. تظهر الحملة هنا بعد توقفها أو انتهائها.</p></div>`}
      ${campaign ? `<dl class="ap-pinned"><div><dt>الوسيط</dt><dd>${E(campaign.partner_name)}</dd></div><div><dt>الحساب الإعلاني</dt><dd><bdi dir="ltr">${E(campaign.account_id)}</bdi></dd></div>
        <div><dt>عملة Meta</dt><dd><bdi>${E(campaign.meta_currency)}</bdi></dd></div><div><dt>مصروف التقرير</dt><dd>${campaign.report_spend == null ? 'لا تقرير بعد' : amount(campaign.report_spend, campaign.meta_currency)}</dd></div></dl>
        <p class="muted ap-pin-note">الوسيط والحساب والعملة مأخوذة من عرض الحملة المثبّت على الخادم، ولا تُعدّل من هنا.</p>` : ''}</div>` : '';
    return `<form class="ap-calc-form" data-ap-calc novalidate>
      <div class="ap-mode" role="radiogroup" aria-label="نوع الحساب">${MODES.map(([key, label]) => `<label class="ap-mode-option"><input type="radio" name="mode" value="${key}"
        ${key === view.mode ? 'checked' : ''}><span>${E(label)}</span></label>`).join('')}</div>
      <p class="ap-mode-note">${actual ? 'المطابقة تُنشئ مسودة كشف. لا يُسجَّل دين على NatureCare إلا بعد اعتمادها.' : 'التقدير للمعاينة والتخطيط فقط: لا يُنشئ دينًا ولا دفعات.'}</p>
      ${campaignPicker}
      <div class="ap-calc-layout"><div class="ap-groups">
      ${group('meta', 'مصروف Meta', 'target', `
        ${field('spend', 'مصروف Meta الإجمالي', v, { required: true, hint: spendHint(v) })}
        <label class="ap-check ap-wide"><input type="checkbox" name="spend_includes_tax"${v.spend_includes_tax ? ' checked' : ''}><span>المصروف المدخل يشمل ضريبة Meta</span></label>
        ${field('meta_tax', 'ضريبة Meta', v, { required: true, hint: 'صفر إن لم توجد.' })}
        ${field('meta_credit', 'رصيد Meta المطبّق', v, { hint: 'يُطرح من المصروف مرة واحدة، ولا يُحسب خصمًا من الوسيط.' })}
        ${actual ? currencyField('meta_currency_view', 'عملة Meta', { meta_currency_view: meta }, true) : currencyField('meta_currency', 'عملة Meta', v, false)}
        ${actual ? field('meta_invoice_ref', 'مرجع فاتورة Meta', v, { mode: 'text', max: 120, hint: 'أو كتابة دليلها في الحقل التالي.' })
          + `<label class="field ap-field ap-wide"><span>دليل الفاتورة أو رابطه</span><textarea name="evidence" rows="2" maxlength="500">${E(v.evidence || '')}</textarea></label>` : ''}`)}
      ${group('terms', 'شروط الوسيط', 'users-three', `
        ${field('settlement_currency', 'عملة التسوية مع الوسيط', v, { mode: 'text', max: 3, placeholder: meta, hint: settlementHint(meta) })}
        ${field('commission_fixed', 'العمولة الثابتة', v, { required: true, hint: 'بعملة التسوية. صفر إن لم توجد.' })}
        ${field('commission_rate', 'نسبة العمولة %', v, { required: true, hint: 'بين 0 و100. صفر إن لم توجد.' })}
        <label class="field ap-field"><span>أساس النسبة</span><select name="commission_base">
          <option value="net"${v.commission_base !== 'net_with_tax' ? ' selected' : ''}>صافي الإعلان</option>
          <option value="net_with_tax"${v.commission_base === 'net_with_tax' ? ' selected' : ''}>صافي الإعلان مع ضريبة Meta</option></select></label>
        ${field('commission_min', 'الحد الأدنى للعمولة', v, { hint: 'اختياري، يُطبَّق على إجمالي العمولة.' })}
        ${field('commission_tax', 'ضريبة العمولة', v, { required: true, hint: 'صفر إن لم توجد.' })}
        ${field('payment_fees', 'أجور الدفع المتفق عليها', v, { required: true, hint: 'صفر إن لم توجد.' })}
        ${field('partner_credit', 'رصيد أو خصم مستقل من الوسيط', v, { hint: 'يُطرح من المستحق.' })}
        <div class="ap-fx ap-wide" role="group" aria-label="صرف فاتورة الوسيط" data-ap-fx${fx ? '' : ' hidden'}><p class="ap-group-note">${icon('info')} العملتان مختلفتان. هذا صرف فاتورة الوسيط وحده، منفصل عن صرف عرض العضوة.</p>
          ${field('fx_rate', 'سعر الصرف المتفق عليه', v, { required: true })}
          <label class="field ap-field"><span>اتجاه السعر</span><select name="fx_direction">
            <option value="meta_to_settlement"${v.fx_direction !== 'settlement_to_meta' ? ' selected' : ''}>${E(direction('meta_to_settlement', meta, settle))}</option>
            <option value="settlement_to_meta"${v.fx_direction === 'settlement_to_meta' ? ' selected' : ''}>${E(direction('settlement_to_meta', meta, settle))}</option></select></label>
          ${field('fx_date', 'تاريخ السعر', v, { type: 'date', required: true })}
          ${field('fx_reference', 'مرجع السعر', v, { mode: 'text', max: 120, dir: 'auto', required: true, hint: 'مثل رقم الاتفاق أو نشرة الصرف.' })}</div>
        ${actual ? field('partner_invoice_ref', 'مرجع فاتورة الوسيط', v, { mode: 'text', max: 120, required: true }) : ''}`)}
      ${group('payments', 'الدفعات', 'credit-card', `
        ${field('expected_paid', actual ? 'دفعة مخططة للمعاينة' : 'دفعات متوقعة', v, { hint: 'لا تُسجَّل؛ تُظهر المتبقي فقط.' })}
        ${field('expected_refunded', 'مبالغ يردّها الوسيط', v, { hint: 'لا تُسجَّل؛ تُظهر المتبقي فقط.' })}`,
        actual ? 'تُسجَّل الدفعات الفعلية والمبالغ المردودة من الكشف بعد اعتماده، كلٌّ بمرجعه ودليله.' : '')}
      ${actual ? `<div class="ap-discrepancy" data-ap-discrepancy hidden><label class="field ap-field ap-wide"><span>سبب اختلاف التقرير عن الفاتورة</span>
        <textarea name="discrepancy_reason" rows="2" maxlength="300">${E(v.discrepancy_reason || '')}</textarea><small>مطلوب قبل الاعتماد.</small></label></div>` : ''}
      </div><aside class="ap-total" data-ap-total aria-labelledby="ap-total-title"><div class="ap-total-body" data-ap-total-body></div>
        <p class="ap-total-error" role="alert" data-ap-calc-error hidden>${icon('warning-circle')}<span></span></p>
        <p class="ap-total-error" role="alert" data-ap-save-error hidden>${icon('warning-circle')}<span></span></p>
        <button type="submit" class="button primary ap-save" disabled>${icon(actual ? 'file-text' : 'check')}<span>${actual ? 'حفظ مسودة الكشف' : 'حفظ التقدير'}</span></button></aside></div></form>`;
  }
  function totalMarkup() {
    const gaps = missing(), r = view.result, actual = view.mode === 'actual', campaign = actual ? eligible(view.campaign) : null;
    if (gaps.length) {
      return `<h3 id="ap-total-title" class="ap-total-label">مستحق الوسيط</h3><p class="ap-total-start">${icon('sliders-horizontal')}
        <span>${gaps.includes('campaign') ? 'يلزم اختيار الحملة أولًا.' : `يظهر المستحق بعد إكمال ${counted(gaps.length, 'حقل', 'مطلوب', { after: true })}.`}</span></p>`;
    }
    if (view.error && !r) return '<h3 id="ap-total-title" class="ap-total-label">مستحق الوسيط</h3>';
    if (!r) return `<h3 id="ap-total-title" class="ap-total-label">مستحق الوسيط</h3><p class="ap-total-start" aria-busy="true"><span>جارٍ الحساب…</span></p>`;
    const remaining = remainingAfter(r.due, readAmount(view.values.expected_paid) ?? 0, readAmount(view.values.expected_refunded) ?? 0, r.currency);
    const planned = String(view.values.expected_paid || view.values.expected_refunded || '').trim();
    const differs = campaign?.report_spend != null && differsBy(Number(r.spend_before_tax) - Number(campaign.report_spend), r.meta_currency);
    const fx = r.fx ? `<p class="ap-fx-line">${icon('arrows-clockwise')} صرف الوسيط ${E(r.fx.rate)} · ${E(r.fx.direction === 'meta_to_settlement' ? `${r.meta_currency}→${r.currency}` : `${r.currency}→${r.meta_currency}`)}
      · ${E(longDate(r.fx.date))} · ${E(r.fx.reference)}</p>` : '';
    return `<div class="ap-total-main${view.computing ? ' is-computing' : ''}" aria-busy="${view.computing}">
        <h3 id="ap-total-title" class="ap-total-label">مستحق الوسيط</h3>
        <strong class="ap-total-amount" data-ap-amount>${amount(r.due, r.currency)}</strong>
        ${planned ? `<p class="ap-total-remaining"><span>المتبقي بعد الدفعات المتوقعة</span>${amount(remaining, r.currency)} ${tag(...BALANCE[stateOf(remaining)])}</p>` : ''}
        ${differs ? `<p class="ap-total-warning">${icon('warning-circle')}<span>مصروف التقرير ${amount(campaign.report_spend, r.meta_currency)} يختلف عن الفاتورة ${amount(r.spend_before_tax, r.meta_currency)}. يلزم كتابة السبب.</span></p>` : ''}
      </div>
      <details class="ap-breakdown" data-ap-breakdown${(view.breakdownOpen ?? matchMedia('(min-width: 960px)').matches) ? ' open' : ''}><summary>تفصيل البنود وأثر كل بند</summary>
        <p class="ap-net">صافي الإعلان بعملة Meta: ${amount(r.net, r.meta_currency)}${r.fx ? '' : ' · عامل التحويل 1'}</p>${fx}
        <ol class="ap-lines">${list(r.lines).map((line) => `<li class="${line.effect === 'subtract' ? 'is-minus' : ''}"><span>${E(LINES[line.key] || line.key)}</span>
          <span class="ap-sign" aria-label="${line.effect === 'subtract' ? 'يُطرح' : 'يُضاف'}">${line.effect === 'subtract' ? '−' : '+'}</span>${amount(line.amount, r.currency)}</li>`).join('')}
          <li class="ap-line-total"><span>المستحق</span><span class="ap-sign" aria-hidden="true">=</span>${amount(r.due, r.currency)}</li></ol>
        ${r.commission_min_applied ? `<p class="muted">طُبّق الحد الأدنى للعمولة ${amount(r.commission_min, r.currency)}.</p>` : ''}</details>`;
  }
  function paintTotal({ pulse = false } = {}) {
    const box = root.querySelector('[data-ap-total]'), body = box?.querySelector('[data-ap-total-body]');
    if (!body) return;
    const before = body.querySelector('[data-ap-amount]')?.textContent;
    // Keep the breakdown as it is on screen: the toggle event can arrive after an edit has already asked for a repaint.
    const shown = body.querySelector('[data-ap-breakdown]');
    if (shown) view.breakdownOpen = shown.open;
    body.innerHTML = totalMarkup();
    // The save button and its message are never rebuilt, so a press that lands while the amount refreshes still counts.
    const save = box.querySelector('.ap-save'), saveError = box.querySelector('[data-ap-save-error]');
    if (save && !save.hasAttribute('aria-busy')) save.disabled = !view.result || view.computing || Boolean(view.error);
    if (saveError) { saveError.hidden = !view.saveError; saveError.querySelector('span').textContent = view.saveError; }
    // The calculation error stays in one element and changes only with its text, so it is announced once per error.
    const calcError = box.querySelector('[data-ap-calc-error]'), message = missing().length ? '' : view.error || '';
    if (calcError && calcError.querySelector('span').textContent !== message) {
      calcError.querySelector('span').textContent = message; calcError.hidden = !message;
    }
    const after = body.querySelector('[data-ap-amount]');
    if (pulse && after && before && before !== after.textContent) {
      after.classList.remove('is-updated'); void after.offsetWidth; after.classList.add('is-updated');
    }
    const result = view.result, campaign = view.mode === 'actual' ? eligible(view.campaign) : null;
    const reason = root.querySelector('[data-ap-discrepancy]');
    if (reason) reason.hidden = !(result && campaign?.report_spend != null && differsBy(Number(result.spend_before_tax) - Number(campaign.report_spend), result.meta_currency));
    root.querySelectorAll('[data-ap-calc] [aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
    if (view.field) root.querySelector(`[data-ap-calc] [name="${view.field}"]`)?.setAttribute('aria-invalid', 'true');
  }
  function fieldOf(message) {
    return LABELS.find(([label]) => String(message || '').startsWith(label))?.[1] || '';
  }
  let computedKey = '';
  function compute() {
    if (missing().length) {
      clearTimeout(timer); ++sequence; computedKey = '';
      view.field = ''; view.result = null; view.error = null; view.computing = false; paintTotal(); return;
    }
    // A blur or a repeated value with the same terms asks nothing new of the server and leaves the total as it is.
    const key = JSON.stringify(terms());
    if (key === computedKey && (view.result || view.computing || view.error)) return;
    clearTimeout(timer); computedKey = key;
    view.field = ''; view.computing = true; paintTotal();
    const ticket = ++sequence;
    timer = setTimeout(async () => {
      try {
        const result = await backend.rpc('ads_partner_calculate', { p_terms: terms() });
        if (ticket !== sequence || !alive) return;
        view.result = result; view.error = null;
        say(`مستحق الوسيط ${Number(result.due).toFixed(digits(result.currency))} ${result.currency}`);
      } catch (error) {
        if (ticket !== sequence || !alive) return;
        view.error = error.message; view.field = fieldOf(error.message); view.result = null;
      } finally {
        if (ticket === sequence && alive) { view.computing = false; paintTotal({ pulse: true }); }
      }
    }, 320);
  }
  // On phones and tablets the total is pinned to the bottom: its measured height keeps a focused field above it.
  const totalSize = typeof ResizeObserver === 'function' ? new ResizeObserver(([entry]) => {
    root.style.setProperty('--ap-total-h', `${Math.ceil(entry.target.getBoundingClientRect().height)}px`);
  }) : null;
  function paintCalc({ focus = '' } = {}) {
    const target = pane('calc');
    if (!doc) { target.innerHTML = state(); return; }
    target.innerHTML = calcForm();
    totalSize?.disconnect();
    const box = target.querySelector('[data-ap-total]');
    if (box) totalSize?.observe(box);
    paintTotal();
    compute();
    if (focus) target.querySelector(focus)?.focus({ preventScroll: true });
  }
  // Currency and tax changes adjust the visible form in place: rebuilding it on a field's blur would swallow the tap that
  // caused the blur, such as a press on the save button.
  function syncForm() {
    const form = root.querySelector('[data-ap-calc]');
    if (!form) return;
    const v = view.values, campaign = view.mode === 'actual' ? eligible(view.campaign) : null;
    const meta = (campaign?.meta_currency || v.meta_currency || '').toUpperCase(), settle = (v.settlement_currency || meta).toUpperCase();
    const fx = form.querySelector('[data-ap-fx]');
    if (fx) fx.hidden = !(meta && settle && meta !== settle);
    form.querySelectorAll('[name="fx_direction"] option').forEach((option) => { option.textContent = direction(option.value, meta, settle); });
    const settlement = form.querySelector('[name="settlement_currency"]');
    if (settlement) settlement.placeholder = meta;
    const hint = form.querySelector('#ap-hint-settlement_currency');
    if (hint) hint.textContent = settlementHint(meta);
    const spend = form.querySelector('#ap-hint-spend');
    if (spend) spend.textContent = spendHint(v);
  }
  function readForm(form) {
    for (const element of form.elements) {
      if (!element.name || element.name === 'mode' || element.name === 'campaign' || element.name === 'meta_currency_view') continue;
      view.values[element.name] = element.type === 'checkbox' ? element.checked : element.value;
    }
  }

  // ── Statements ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  function filterFields(f) {
    const partners = list(doc?.partners);
    const options = (map, chosen) => [...map].map(([id, label]) => `<option value="${E(id)}"${id === chosen ? ' selected' : ''}>${E(label)}</option>`).join('');
    return `<div class="ap-filter-grid">
      <label class="field"><span>بحث</span><input name="q" type="search" value="${E(f.q || '')}" maxlength="80" placeholder="مرجع، حملة، حساب، سيناريو"></label>
      <label class="field"><span>الجهة</span><select name="partner_id"><option value="">كل الجهات</option>${partners.map((p) => `<option value="${E(p.id)}"${p.id === f.partner_id ? ' selected' : ''}>${E(p.name)}</option>`).join('')}</select></label>
      <label class="field"><span>الحساب الإعلاني</span><select name="account_id" dir="auto"><option value="">كل الحسابات</option>${options(new Map([...known.accounts].map(([id, name]) => [id, `${id}${name ? ` · ${name}` : ''}`])), f.account_id)}</select></label>
      <label class="field"><span>الحملة</span><select name="campaign_id"><option value="">كل الحملات</option>${options(known.campaigns, f.campaign_id)}</select></label>
      <label class="field"><span>النوع</span><select name="kind"><option value="">التقديرات والكشوف</option><option value="estimate"${f.kind === 'estimate' ? ' selected' : ''}>التقديرات</option>
        <option value="actual"${f.kind === 'actual' ? ' selected' : ''}>كشوف المطابقة</option></select></label>
      <label class="field"><span>الحالة</span><select name="status"><option value="">كل الحالات</option>${Object.entries(STATUS).map(([key, [label]]) => `<option value="${key}"${f.status === key ? ' selected' : ''}>${E(label)}</option>`).join('')}</select></label>
      <label class="field"><span>من تاريخ</span><input name="from" type="date" value="${E(f.from || '')}"></label>
      <label class="field"><span>إلى تاريخ</span><input name="to" type="date" value="${E(f.to || '')}"></label></div>`;
  }
  const active = () => Object.values(view.filters).filter(Boolean).length;
  function statementTitle(s) { return s.kind === 'estimate' ? (s.scenario || 'تقدير') : (s.campaign_title || 'حملة'); }
  function statements() {
    const rows = list(doc.statements), count = active();
    return `<div class="ap-list-head"><div><h3>التقديرات وكشوف المطابقة</h3><p class="muted">${counted(rows.length, 'نتيجة')}${rows.length >= 300 ? ' · تُعرض أحدث 300، ويمكن تضييق الفلاتر' : ''} · توقيت دمشق</p></div>
        <div class="ap-tools"><button type="button" class="button secondary ap-filter-open" data-ap-act="filters" aria-haspopup="dialog">${icon('sliders-horizontal')}<span>الفلاتر${count ? ` (${count})` : ''}</span></button>
        <button type="button" class="button secondary" data-ap-act="export"${rows.length ? '' : ' disabled'}>${icon('download-simple')}<span>تصدير الكشوف CSV</span></button>
        <button type="button" class="button text" data-ap-act="export-ledger"${rows.some((s) => list(s.entries).length) ? '' : ' disabled'}>${icon('download-simple')}<span>تصدير الحركات</span></button></div></div>
      <form class="ap-filters" data-ap-filters>${filterFields(view.filters)}<div class="ap-filter-actions"><button type="submit" class="button primary">${icon('magnifying-glass')}<span>تطبيق</span></button></div></form>
      ${rows.length ? `<div class="ap-table-wrap"><table class="ap-table"><caption class="sr-only">التقديرات وكشوف المطابقة</caption><thead><tr><th scope="col">الكشف</th><th scope="col">الجهة والحساب</th>
        <th scope="col">الحالة</th><th scope="col">المستحق</th><th scope="col">المتبقي</th><th scope="col">التاريخ</th></tr></thead><tbody>
        ${rows.map((s) => `<tr data-ap-row="${E(s.id)}"><th scope="row"><button type="button" class="ap-row-open" data-ap-act="open" data-ap-id="${E(s.id)}">${E(statementTitle(s))}</button>
            <small>${s.kind === 'estimate' ? 'تقدير' : 'مطابقة فعلية'}${s.partner_invoice_ref ? ` · <bdi dir="ltr">${E(s.partner_invoice_ref)}</bdi>` : ''}</small></th>
          <td data-label="الجهة">${E(s.partner_name || '—')}${s.account_id ? `<small><bdi dir="ltr">${E(s.account_id)}</bdi></small>` : ''}</td>
          <td data-label="الحالة">${tag(...(STATUS[s.status] || STATUS.estimate))}${s.needs_handling ? tag('تحتاج معالجة', 'red', 'warning-circle') : ''}</td>
          <td data-label="المستحق">${amount(s.due, s.currency)}</td>
          <td data-label="المتبقي">${s.remaining == null ? '<span class="muted">—</span>' : `${amount(s.remaining, s.currency)}<small>${E(BALANCE[s.balance_state]?.[0] || '')}</small>`}</td>
          <td data-label="التاريخ"><time>${E(date(s.created_at))}</time></td></tr>`).join('')}</tbody></table></div>`
        : noRows({ filtered: count > 0, clear: `<button type="button" class="button secondary" data-ap-act="clear-filters">${icon('x')}<span>مسح البحث والفلاتر</span></button>`, title: 'لا كشوف بعد',
          text: 'يبدأ كل كشف من الحاسبة.', add: '<button type="button" class="button secondary" data-ap-view="calc">فتح الحاسبة</button>', icon: 'file-text' })}`;
  }
  function balances() {
    const rows = list(doc.balances);
    return `<div class="ap-list-head"><div><h3>أرصدة الوسطاء</h3><p class="muted">من دفتر الوسطاء وحده، منفصل عن أرصدة العضوات. كل عملة على حدة.</p></div></div>
      ${rows.length ? `<div class="ap-cards ap-balances">${rows.map((b) => `<article class="ap-card"><div class="ap-card-head"><span class="round-icon" aria-hidden="true">${icon('wallet')}</span>
          <div><h3>${E(b.partner_name)}</h3><p class="ap-facts"><bdi>${E(b.currency)}</bdi></p></div>${tag(...(BALANCE[b.balance_state] || BALANCE.settled))}</div>
          <dl class="ap-sums"><div><dt>المفوتر المعتمد</dt><dd>${amount(b.invoiced, b.currency)}</dd></div><div><dt>صافي المدفوع</dt><dd>${amount(b.net_paid, b.currency)}</dd></div>
          <div class="is-total"><dt>المتبقي</dt><dd>${amount(b.remaining, b.currency)}</dd></div></dl></article>`).join('')}</div>`
        : `<div class="ap-empty">${icon('wallet')}<p>لا أرصدة بعد. يظهر الرصيد عند اعتماد أول كشف.</p></div>`}`;
  }
  function state() {
    return failure ? `<div class="ap-blocked" role="alert"><p>${E(failure.message)}</p><button type="button" class="button secondary" data-ap-act="reload">${icon('arrows-clockwise')}<span>إعادة المحاولة</span></button></div>`
      : '<div class="ap-skeleton" aria-busy="true" aria-label="جارٍ تحميل حاسبة الوسيط"><i></i><i></i><i></i></div>';
  }
  function paintList() {
    pane('statements').innerHTML = doc ? statements() : state();
    pane('balances').innerHTML = doc ? balances() : state();
  }
  function paintTabs({ animate = false } = {}) {
    root.querySelectorAll('[data-ap-view]').forEach((button) => {
      if (!button.closest('.ap-calc-views')) return;
      const on = button.dataset.apView === view.tab;
      button.classList.toggle('selected', on); button.classList.toggle('plain', !on); button.setAttribute('aria-pressed', String(on));
    });
    for (const [key] of VIEWS) pane(key).hidden = key !== view.tab;
    if (animate) { pane(view.tab).classList.remove('ap-enter'); void pane(view.tab).offsetWidth; pane(view.tab).classList.add('ap-enter'); }
  }
  let calcPainted = false;
  function paintAll() {
    if (!alive) return;
    paintTabs();
    // The visible form is never rebuilt under the person's hands; a hidden one is, so its campaigns stay current.
    if (!calcPainted || !doc || view.tab !== 'calc') { paintCalc(); calcPainted = Boolean(doc); }
    paintList();
    if (sheet.open && view.detail && sheet.dialog.querySelector('[data-ap-detail]')) detail(view.detail, { keep: true });
  }

  // ── Statement detail and its actions ───────────────────────────────────────────────────────────────────────────────────
  const once = { key: '', id: '' };
  function requestFor(action, payload) {
    const key = JSON.stringify([action, payload]);
    if (key !== once.key) { once.key = key; once.id = request(); }
    return once.id;
  }
  async function settle(action, payload) {
    const result = await backend.rpc('ads_partner_settlement', { p_action: action, p_payload: payload, p_request_id: requestFor(action, payload) });
    once.key = '';
    if (result && Array.isArray(result.statements)) remember(result);
    await reload();
    return result;
  }
  function find(id) { return list(doc?.statements).find((s) => s.id === id); }
  function detailMarkup(s) {
    const r = s.result || {}, t = s.terms || {}, entries = list(s.entries);
    const differs = differsBy(s.discrepancy, r.meta_currency);
    const buttons = [];
    if (s.status === 'draft') buttons.push(['approve', 'اعتماد الكشف', 'primary', 'check-circle']);
    if (s.status === 'approved') buttons.push(['payment', 'تسجيل دفعة', 'primary', 'credit-card']);
    if (['approved', 'reversed'].includes(s.status) && Number(s.net_paid) > 0) buttons.push(['refund', 'تسجيل مبلغ مردود', 'secondary', 'arrows-clockwise']);
    if (['estimate', 'draft'].includes(s.status)) buttons.push(['edit', s.kind === 'estimate' ? 'فتح في الحاسبة' : 'تعديل المسودة', 'secondary', 'sliders-horizontal']);
    if (s.status === 'approved') buttons.push(['reverse', 'عكس الكشف', 'text danger', 'clock-counter-clockwise']);
    if (['estimate', 'draft'].includes(s.status)) buttons.push(['discard', s.kind === 'estimate' ? 'حذف التقدير' : 'حذف المسودة', 'text danger', 'x']);
    return `<div class="ap-detail" data-ap-detail="${E(s.id)}">
      <div class="ap-tags">${tag(...(STATUS[s.status] || STATUS.estimate))}${tag(s.kind === 'estimate' ? 'تقدير لا يُنشئ دينًا' : 'مطابقة فعلية', 'gray')}
        ${s.balance_state ? tag(...BALANCE[s.balance_state]) : ''}</div>
      ${s.needs_handling ? `<p class="ap-alert" role="note">${icon('warning-circle')}<span>فاتورة الوسيط <bdi dir="ltr">${E(s.partner_invoice_ref)}</bdi> مسجّلة لحملة أخرى أيضًا. تحتاج توزيعًا موثّقًا على الحملات قبل الاعتماد؛ لن يُسجَّل إجمالي الفاتورة مرة لكل حملة.</span></p>` : ''}
      ${differs ? `<p class="ap-alert is-warning">${icon('warning-circle')}<span>مصروف التقرير ${amount(s.report_spend, r.meta_currency)} يختلف عن الفاتورة ${amount(r.spend_before_tax, r.meta_currency)}.
        ${s.discrepancy_reason ? `السبب: ${E(s.discrepancy_reason)}` : 'يلزم سبب قبل الاعتماد.'}</span></p>` : ''}
      <dl class="ap-sums ap-sums-wide">
        <div class="is-total"><dt>مستحق الوسيط</dt><dd>${amount(s.due, s.currency)}</dd></div>
        ${s.remaining != null ? `<div><dt>${s.status === 'reversed' ? 'المفوتر بعد العكس' : 'المفوتر المعتمد'}</dt><dd>${amount(s.invoiced, s.currency)}</dd></div><div><dt>صافي المدفوع</dt><dd>${amount(s.net_paid, s.currency)}</dd></div>
          <div class="is-total"><dt>المتبقي</dt><dd>${amount(s.remaining, s.currency)}</dd></div>` : ''}</dl>
      <dl class="ap-pinned">
        ${s.partner_name ? `<div><dt>الوسيط</dt><dd>${E(s.partner_name)}</dd></div>` : ''}${s.account_id ? `<div><dt>الحساب</dt><dd><bdi dir="ltr">${E(s.account_id)}</bdi></dd></div>` : ''}
        ${s.campaign_title ? `<div><dt>الحملة</dt><dd>${E(s.campaign_title)}</dd></div>` : ''}${s.scenario ? `<div><dt>السيناريو</dt><dd>${E(s.scenario)}</dd></div>` : ''}
        <div><dt>عملة Meta / التسوية</dt><dd><bdi>${E(r.meta_currency || t.meta_currency)}</bdi> / <bdi>${E(s.currency)}</bdi></dd></div>
        ${s.meta_invoice_ref ? `<div><dt>فاتورة Meta</dt><dd><bdi dir="ltr">${E(s.meta_invoice_ref)}</bdi></dd></div>` : ''}
        ${s.partner_invoice_ref ? `<div><dt>فاتورة الوسيط</dt><dd><bdi dir="ltr">${E(s.partner_invoice_ref)}</bdi></dd></div>` : ''}
        ${s.evidence ? `<div class="ap-wide"><dt>الدليل</dt><dd dir="auto">${E(s.evidence)}</dd></div>` : ''}</dl>
      <details class="ads-fold"><summary>تفصيل البنود</summary><p class="ap-net">صافي الإعلان بعملة Meta: ${amount(r.net, r.meta_currency)}${r.fx ? ` · صرف ${E(r.fx.rate)} (${E(longDate(r.fx.date))}، ${E(r.fx.reference)})` : ' · عامل التحويل 1'}</p>
        <ol class="ap-lines">${list(r.lines).map((line) => `<li class="${line.effect === 'subtract' ? 'is-minus' : ''}"><span>${E(LINES[line.key] || line.key)}</span>
          <span class="ap-sign">${line.effect === 'subtract' ? '−' : '+'}</span>${amount(line.amount, s.currency)}</li>`).join('')}
          <li class="ap-line-total"><span>المستحق</span><span class="ap-sign">=</span>${amount(s.due, s.currency)}</li></ol></details>
      ${entries.length ? `<section class="ap-entries" aria-labelledby="ap-entries-title"><h3 id="ap-entries-title">الحركات وأثرها على المتبقي</h3><ol>${entries.map((e) => `<li class="is-${E(e.kind)}"><div><strong>${E(ENTRIES[e.kind] || e.kind)}</strong>
          <small><bdi dir="ltr">${E(e.reference)}</bdi> · ${E(date(e.created_at))} · <bdi dir="ltr">${E(e.actor_email || '')}</bdi></small>${e.note ? `<p>${E(e.note)}</p>` : ''}</div>
          ${amount(e.kind === 'payment' || e.kind === 'reversal' ? -Number(e.amount) : e.amount, e.currency)}</li>`).join('')}</ol></section>` : ''}
      <p class="muted ap-audit">أنشأه <bdi dir="ltr">${E(s.created_by_email || '—')}</bdi> ${E(date(s.created_at))}${s.approved_at ? ` · اعتمده <bdi dir="ltr">${E(s.approved_by_email || '')}</bdi> ${E(date(s.approved_at))}` : ''}
        ${s.reversed_at ? ` · عكسه <bdi dir="ltr">${E(s.reversed_by_email || '')}</bdi> ${E(date(s.reversed_at))}: ${E(s.reverse_reason || '')}` : ''}</p>
      ${[['ap-detail-danger', buttons.filter((b) => b[2].includes('danger'))], ['ap-detail-actions', buttons.filter((b) => !b[2].includes('danger'))]]
        .map(([kind, row]) => row.length ? `<div class="${kind}">${row.map(([key, label, style, symbol]) => `<button type="button" class="button ${style}" data-ap-do="${key}" data-ap-id="${E(s.id)}">${icon(symbol)}<span>${E(label)}</span></button>`).join('')}</div>` : '').join('')}
    </div>`;
  }
  function detail(id, { keep = false, notice = '', noticeMarkup = '' } = {}) {
    const s = find(id);
    if (!s) { if (sheet.open) sheet.close(); view.detail = null; return; }
    view.detail = id;
    const shown = noticeMarkup || (notice ? E(notice) : '');
    if (keep && sheet.open) sheet.replace(detailMarkup(s), statementTitle(s));
    else sheet.show(statementTitle(s), detailMarkup(s));
    if (shown) sheet.notify(shown);
  }
  function movementForm(s, kind) {
    const refund = kind === 'refund';
    return `<form class="ads-command-form" data-ap-kind="${kind}" novalidate><p class="ads-command-note">${refund ? `صافي المدفوع على هذا الكشف ${amount(s.net_paid, s.currency)}. لا يتجاوزه المبلغ المردود.`
      : `المتبقي ${amount(s.remaining, s.currency)}. يمكن تسجيل دفعات جزئية؛ لكل دفعة مرجعها المستقل.`}</p>
      <div class="ads-command-grid"><label class="field"><span>المبلغ (${E(s.currency)})</span><input name="amount" inputmode="decimal" dir="ltr" autocomplete="off" required maxlength="24"></label>
        <label class="field"><span>${refund ? 'مرجع المبلغ المردود' : 'مرجع الدفعة'}</span><input name="reference" dir="ltr" maxlength="120" autocomplete="off" required></label>
        <label class="field ap-wide"><span>الدليل أو رابطه</span><input name="evidence" dir="auto" maxlength="500" autocomplete="off"></label>
        <label class="field ap-wide"><span>ملاحظة</span><input name="note" maxlength="300" autocomplete="off"></label></div>
      <p class="ap-preview" data-ap-preview aria-live="polite"></p>${sheetError}${actions(refund ? 'تسجيل المبلغ المردود' : 'تسجيل الدفعة', refund ? 'arrows-clockwise' : 'credit-card', 'جارٍ التسجيل…')}
      <button type="button" class="button text ap-back" data-ap-back="${E(s.id)}">${icon('arrow-up-right')}<span>رجوع إلى الكشف</span></button></form>`;
  }
  function action(kind, id) {
    const s = find(id);
    if (!s) return;
    const back = `<button type="button" class="button text ap-back" data-ap-back="${E(id)}">${icon('arrow-up-right')}<span>رجوع إلى الكشف</span></button>`;
    const fields = (form) => Object.fromEntries([...new FormData(form)].map(([k, value]) => [k, String(value).trim()]));
    if (kind === 'edit') {
      sheet.close();
      view.mode = s.kind === 'estimate' ? 'estimate' : 'actual';
      view.campaign = s.campaign_id || '';
      view.values = { ...Object.fromEntries(Object.entries(s.terms || {}).map(([k, value]) => [k, typeof value === 'boolean' ? value : String(value ?? '')])),
        meta_invoice_ref: s.meta_invoice_ref || '', partner_invoice_ref: s.partner_invoice_ref || '', evidence: s.evidence || '',
        discrepancy_reason: s.discrepancy_reason || '', scenario: s.scenario || '', partner_id: s.partner_id || '' };
      if (s.kind === 'actual' && !eligible(s.campaign_id) && doc) doc.eligible = [...list(doc.eligible), { campaign_id: s.campaign_id, title: s.campaign_title,
        partner_name: s.partner_name, partner_id: s.partner_id, account_id: s.account_id, meta_currency: s.result?.meta_currency, report_spend: s.report_spend }];
      view.tab = 'calc'; paintTabs(); paintCalc({ focus: '[name="spend"]' });
      root.querySelector('#ap-calc-title')?.scrollIntoView({ block: 'start' });
      say('فُتح الكشف في الحاسبة.');
      return;
    }
    if (kind === 'approve') {
      const differs = differsBy(s.discrepancy, s.result?.meta_currency);
      sheet.show('اعتماد الكشف', `<form class="ads-command-form" novalidate><p class="ads-command-note">يُسجَّل المستحق ${amount(s.due, s.currency)} على دفتر ${E(s.partner_name)} بمرجع
        <bdi dir="ltr">${E(s.partner_invoice_ref)}</bdi>. بعد الاعتماد لا يُعدّل الكشف؛ التصحيح بعكس موثّق.</p>
        ${differs ? `<label class="field"><span>سبب اختلاف التقرير عن الفاتورة</span><textarea name="discrepancy_reason" rows="3" maxlength="300" required>${E(s.discrepancy_reason || '')}</textarea></label>` : ''}
        <label class="field"><span>دليل إضافي (اختياري)</span><input name="evidence" dir="auto" maxlength="500"></label>
        ${sheetError}${actions('اعتماد الكشف', 'check-circle', 'جارٍ الاعتماد…')}${back}</form>`, async (form) => {
        const f = fields(form);
        await settle('approve', { statement_id: id, ...(f.discrepancy_reason ? { discrepancy_reason: f.discrepancy_reason } : {}), ...(f.evidence ? { evidence: f.evidence } : {}) });
        detail(id, { keep: true, notice: 'اعتُمد الكشف وسُجّل المستحق في دفتر الوسيط.' });
      });
    } else if (kind === 'payment' || kind === 'refund') {
      sheet.show(kind === 'payment' ? 'تسجيل دفعة للوسيط' : 'تسجيل مبلغ ردّه الوسيط', movementForm(s, kind), async (form) => {
        const f = fields(form);
        if (readAmount(f.amount) == null || readAmount(f.amount) <= 0) throw new Error('المبلغ: يلزم إدخال مبلغ أكبر من صفر');
        await settle(kind, { statement_id: id, amount: f.amount, reference: f.reference, ...(f.evidence ? { evidence: f.evidence } : {}), ...(f.note ? { note: f.note } : {}) });
        const updated = find(id);
        detail(id, { keep: true, noticeMarkup: `${kind === 'payment' ? 'سُجّلت الدفعة' : 'سُجّل المبلغ المردود'}.${updated ? ` المتبقي الآن ${amount(updated.remaining, updated.currency)}.` : ''}` });
      });
    } else if (kind === 'reverse') {
      sheet.show('عكس الكشف المعتمد', `<form class="ads-command-form" novalidate><p class="ads-command-note">يبقى الكشف الأصلي وفاتورته في السجل، ويُضاف قيد عكس بالمبلغ نفسه.
        الدفعات المسجلة تبقى، وقد يظهر رصيد لصالح NatureCare حتى يردّه الوسيط أو يُعتمد كشف مصحّح.</p>
        <label class="field"><span>سبب العكس</span><textarea name="reason" rows="3" minlength="3" maxlength="300" required></textarea></label>
        <label class="field"><span>الدليل (اختياري)</span><input name="evidence" dir="auto" maxlength="500"></label>
        ${sheetError}${actions('عكس الكشف', 'clock-counter-clockwise', 'جارٍ العكس…', true)}${back}</form>`, async (form) => {
        const f = fields(form);
        if ((f.reason || '').length < 3) throw new Error('يلزم كتابة سبب العكس');
        await settle('reverse', { statement_id: id, reason: f.reason, ...(f.evidence ? { evidence: f.evidence } : {}) });
        detail(id, { keep: true, notice: 'عُكس الكشف. يمكنك الآن إنشاء الكشف المصحّح للحملة.' });
      });
    } else if (kind === 'discard') {
      sheet.show(s.kind === 'estimate' ? 'حذف التقدير' : 'حذف المسودة', `<form class="ads-command-form"><p class="ads-command-note">${s.kind === 'estimate' ? 'التقدير لا يؤثر على أي دفتر.' : 'المسودة لم تُسجّل أي مبلغ بعد.'}</p>
        ${sheetError}${actions('حذف', 'x', 'جارٍ الحذف…', true)}${back}</form>`, async () => {
        await settle('discard', { statement_id: id });
        sheet.close(); view.detail = null; say('حُذف.');
        pane('statements').querySelector('[data-ap-act="filters"]')?.focus({ preventScroll: true });
      });
    }
  }
  function saveCalc(form) {
    readForm(form);
    if (view.mode === 'actual') {
      const v = view.values;
      const payload = { campaign_id: view.campaign, terms: terms(), meta_invoice_ref: v.meta_invoice_ref || '', partner_invoice_ref: v.partner_invoice_ref || '',
        evidence: v.evidence || '', discrepancy_reason: v.discrepancy_reason || '' };
      const button = form.querySelector('.ap-save'), label = button?.querySelector('span'), before = label?.textContent;
      if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); label.textContent = 'جارٍ الحفظ…'; }
      view.saveError = '';
      settle('save_actual', payload).then(() => {
        Object.assign(view.values, { meta_invoice_ref: '', partner_invoice_ref: '', evidence: '', discrepancy_reason: '' });
        view.campaign = ''; view.result = null;
        const draft = list(doc?.statements).find((s) => s.campaign_id === payload.campaign_id && s.status === 'draft');
        view.tab = 'statements'; paintTabs({ animate: true }); paintCalc();
        if (draft) detail(draft.id, { notice: 'حُفظت مسودة الكشف. يلزم مراجعتها ثم اعتمادها.' });
        else say('حُفظت مسودة الكشف.');
      }).catch((error) => {
        view.saveError = error.message; view.field = fieldOf(error.message); paintTotal();
        root.querySelector('[data-ap-save-error]')?.scrollIntoView({ block: 'nearest' });
        if (view.field) root.querySelector(`[data-ap-calc] [name="${view.field}"]`)?.focus();
      }).finally(() => {
        if (button?.isConnected) { button.disabled = false; button.removeAttribute('aria-busy'); label.textContent = before; }
      });
      return;
    }
    const partners = list(doc?.partners);
    sheet.show('حفظ التقدير', `<form class="ads-command-form" novalidate><p class="ads-command-note">يُحفظ التقدير ${amount(view.result?.due, view.result?.currency)} للمقارنة والتخطيط. لا يُنشئ دينًا ولا دفعات.</p>
      <div class="ads-command-grid"><label class="field"><span>الوسيط (اختياري)</span><select name="partner_id"><option value="">بلا وسيط محدد</option>
        ${partners.map((p) => `<option value="${E(p.id)}"${p.id === view.values.partner_id ? ' selected' : ''}>${E(p.name)}</option>`).join('')}</select></label>
      <label class="field"><span>اسم السيناريو</span><input name="scenario" maxlength="120" value="${E(view.values.scenario || '')}" placeholder="مثال: حملة رمضان بعمولة 10%"></label></div>
      ${sheetError}${actions('حفظ التقدير', 'check', 'جارٍ الحفظ…')}</form>`, async (sheetForm) => {
      const f = Object.fromEntries(new FormData(sheetForm));
      const scenario = String(f.scenario || '').trim();
      if (!f.partner_id && scenario.length < 2) throw new Error('يلزم اختيار وسيط أو كتابة اسم للسيناريو.');
      await settle('save_estimate', { terms: terms(), ...(f.partner_id ? { partner_id: f.partner_id } : {}), ...(scenario ? { scenario } : {}) });
      view.values.scenario = scenario; view.values.partner_id = f.partner_id;
      const saved = list(doc?.statements).find((s) => s.kind === 'estimate');
      sheet.replace(`<div class="ap-invite-result"><span class="round-icon ap-success-mark" aria-hidden="true">${icon('check')}</span><h3>حُفظ التقدير</h3>
        <p>${saved ? `${E(statementTitle(saved))}: ${amount(saved.due, saved.currency)}` : ''}</p><div class="ads-command-actions">
        <button type="button" class="button secondary" data-ap-close>متابعة الحساب</button>
        <button type="button" class="button primary" data-ap-show-statements data-ap-focus>${icon('file-text')}<span>عرض الكشوف</span></button></div></div>`);
      // The heading shows the result; the announcement adds the amount for a reader whose focus is on «عرض الكشوف».
      say(saved ? `حفظنا ${statementTitle(saved)} بمستحق ${Number(saved.due).toFixed(digits(saved.currency))} ${saved.currency}.` : 'حفظنا التقدير.');
    });
  }
  function exportCsv(kind) {
    const rows = list(doc?.statements);
    const stamp = dayKey();
    let text;
    if (kind === 'ledger') {
      text = settlementCsv(['الجهة', 'الكشف', 'الحساب', 'نوع الحركة', 'المبلغ', 'العملة', 'المرجع', 'التاريخ (دمشق)'],
        rows.flatMap((s) => list(s.entries).map((e) => [s.partner_name, statementTitle(s), s.account_id, ENTRIES[e.kind] || e.kind, e.amount, e.currency, e.reference, sheetStamp(e.created_at)])));
    } else {
      text = settlementCsv(['النوع', 'الحالة', 'الجهة', 'الكشف', 'الحساب', 'العملة', 'المستحق', 'المفوتر', 'صافي المدفوع', 'المتبقي', 'حالة الرصيد',
        'فاتورة Meta', 'فاتورة الوسيط', 'تحتاج معالجة', 'التاريخ (دمشق)'], rows.map((s) => [s.kind === 'estimate' ? 'تقدير' : 'مطابقة فعلية',
        STATUS[s.status]?.[0] || s.status, s.partner_name || '', statementTitle(s), s.account_id || '', s.currency, s.due, s.kind === 'actual' ? s.invoiced : '',
        s.kind === 'actual' ? s.net_paid : '', s.remaining ?? '', BALANCE[s.balance_state]?.[0] || '', s.meta_invoice_ref || '', s.partner_invoice_ref || '',
        s.needs_handling ? 'نعم' : '', dayKey(s.created_at)]));
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = `NatureCare-partner-${kind === 'ledger' ? 'ledger' : 'statements'}-${stamp}.csv`;
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    say('جُهّز ملف التصدير.');
  }
  function applyFilters(form) {
    view.filters = Object.fromEntries([...new FormData(form)].map(([k, value]) => [k, String(value).trim()]).filter(([, value]) => value));
    return reload().then(() => say(`نتائج الفلاتر ${list(doc?.statements).length}.`));
  }

  // ── Events ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
  root.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-ap-view]');
    if (tab) { view.tab = tab.dataset.apView; paintTabs({ animate: true }); root.querySelector(`.ap-calc-views [data-ap-view="${view.tab}"]`)?.focus({ preventScroll: true }); return; }
    const button = event.target.closest('[data-ap-act]');
    if (!button || button.disabled) return;
    const { apAct: act, apId: id } = button.dataset;
    if (act === 'reload') void reload();
    else if (act === 'open') detail(id);
    else if (act === 'export') exportCsv('statements');
    else if (act === 'export-ledger') exportCsv('ledger');
    else if (act === 'clear-filters') { view.filters = {}; void reload().then(() => pane('statements').querySelector('[data-ap-act="filters"]')?.focus({ preventScroll: true })); }
    else if (act === 'filters') {
      sheet.show('فلاتر الكشوف', `<form class="ads-command-form ap-filter-sheet" novalidate>${filterFields(view.filters)}${sheetError}${actions('عرض النتائج', 'magnifying-glass', 'جارٍ تطبيق الفلاتر…')}</form>`,
        async (form) => { await applyFilters(form); sheet.close(); });
    }
  });
  root.addEventListener('input', (event) => {
    const form = event.target.closest('[data-ap-calc]');
    if (!form || event.target.name === 'mode' || event.target.name === 'campaign') return;
    readForm(form);
    if (view.saveError) view.saveError = '';
    if (['expected_paid', 'expected_refunded', 'meta_invoice_ref', 'partner_invoice_ref', 'evidence', 'discrepancy_reason'].includes(event.target.name)) { paintTotal(); return; }
    if (['meta_currency', 'settlement_currency'].includes(event.target.name)) syncForm();
    compute();
  });
  // The breakdown stays as the person left it while the total recalculates; only its first state follows the screen width.
  root.addEventListener('toggle', (event) => {
    if (event.target.matches?.('[data-ap-breakdown]')) view.breakdownOpen = event.target.open;
  }, true);
  root.addEventListener('change', (event) => {
    const form = event.target.closest('[data-ap-calc]');
    if (!form) return;
    readForm(form);
    const { name } = event.target;
    if (name === 'mode') { view.mode = event.target.value; view.result = null; paintCalc({ focus: `[name="mode"][value="${view.mode}"]` }); }
    else if (name === 'campaign') { view.campaign = event.target.value; view.result = null; paintCalc({ focus: '[data-ap-campaign]' }); }
    else if (['settlement_currency', 'meta_currency', 'spend_includes_tax'].includes(name)) { syncForm(); compute(); }
  });
  root.addEventListener('submit', (event) => {
    const filters = event.target.closest('[data-ap-filters]');
    if (filters) { event.preventDefault(); void applyFilters(filters).then(() => pane('statements').querySelector('[data-ap-filters] [name="q"]')?.focus({ preventScroll: true })); return; }
    const form = event.target.closest('[data-ap-calc]');
    if (!form) return;
    event.preventDefault();
    if (!view.result || view.computing || view.error) return;
    saveCalc(form);
  });
  sheet.dialog.addEventListener('click', (event) => {
    const run = event.target.closest('[data-ap-do]');
    if (run) { action(run.dataset.apDo, run.dataset.apId); return; }
    const back = event.target.closest('[data-ap-back]');
    if (back) { void leaveGuard.ask(sheet.dialog).then((yes) => { if (yes) detail(back.dataset.apBack); }); return; }
    if (event.target.closest('[data-ap-show-statements]')) { sheet.close(); view.tab = 'statements'; paintTabs(); root.querySelector('.ap-calc-views [data-ap-view="statements"]')?.focus(); }
  });
  sheet.dialog.addEventListener('input', (event) => {
    const preview = sheet.dialog.querySelector('[data-ap-preview]'), s = find(view.detail);
    if (!preview || !s || event.target.name !== 'amount') return;
    const value = readAmount(event.target.value);
    if (value == null || value <= 0) { preview.textContent = ''; return; }
    const refund = event.target.form?.dataset.apKind === 'refund';
    const after = remainingAfter(s.remaining, refund ? 0 : value, refund ? value : 0, s.currency);
    preview.innerHTML = `المتبقي بعد التسجيل ${amount(after, s.currency)} · ${E(BALANCE[stateOf(after)][0])}`;
  });
  sheet.dialog.addEventListener('close', () => { view.detail = null; });

  // The filters of its list, for the keeper of every list's filters (console-filters.js).
  const listFilters = { name: () => view.tab, get: () => view.filters, put(next) { view.filters = filled({ ...view.filters, ...next }); }, show: () => loading ? loading.then(() => reload()) : reload() };
  return {
    root,
    listFilters,
    reload,
    // The campaign screen's entry: open the reconciliation of this agency-funded campaign directly.
    async openCampaign(campaignId) {
      if (!doc) await reload();
      const open = list(doc?.statements).find((s) => s.campaign_id === campaignId && ['draft', 'approved'].includes(s.status));
      if (open) { view.tab = 'statements'; paintTabs(); detail(open.id); return; }
      view.tab = 'calc'; view.mode = 'actual'; view.campaign = eligible(campaignId) ? campaignId : '';
      paintTabs(); paintCalc({ focus: view.campaign ? '[name="spend"]' : '[data-ap-campaign]' });
      root.querySelector('#ap-calc-title')?.scrollIntoView({ block: 'start' });
    },
    destroy() { alive = false; clearTimeout(timer); totalSize?.disconnect(); sheet.destroy(); root.remove(); },
  };
}
