// «الاستثمار بهذا المنتج»: the investment tab of the product studio (create and edit). It reads
// invest_admin_product and saves a new terms version with invest_admin_save_product_terms; the product form itself
// (commerce_save_product) never carries these fields: no input here has a `name`. The server decides every limit;
// the checks here only mirror it so a mistake is caught before the call. docs/investment/server-contract.md, 5.2.
import {arabicError} from './console-errors.js';
import {escapeHTML as E, number as N, date, counted} from './console-model.js';
import {icon} from './console-views.js';
import {damascusInput, damascusTime} from './console-sales-programme.js';
import {amount, count, note, skeleton, TEAM_POLICIES} from './console-invest-views.js';

// The empty root of the tab inside the studio form; the controller fills it when the tab is first opened.
export function investStudioPanel(id) {
  return `<div class="wide inv-terms" data-inv-terms-root data-product="${E(id || '')}"><p class="muted">يلزم فتح هذا التبويب لقراءة شروط الاستثمار من الخادم.</p></div>`;
}

const whole = (v, least = 0) => Number.isInteger(v) && v >= least;
// The same order as the server's checks; returns the first problem in Arabic, or ''.
export function termsProblem(v) {
  if (!(v.unit_cost > 0)) return 'كلفة استثمار القطعة مبلغ أكبر من صفر.';
  if (v.unit_profit == null || !(v.unit_profit >= 0)) return 'يلزم كتابة الربح الثابت للقطعة: صفر أو أكثر.';
  if (!whole(v.min_pieces, 1)) return 'الحد الأدنى عدد قطع صحيح أكبر من صفر.';
  if (!whole(v.max_pieces, 1) || v.max_pieces < v.min_pieces) return 'الحد الأعلى عدد قطع صحيح لا يقل عن الحد الأدنى.';
  if (!whole(v.eligible_qty)) return 'الكمية المتاحة للاستثمار عدد صحيح: صفر أو أكثر.';
  if (!whole(v.reserve_qty)) return 'احتياطي الشركة عدد صحيح: صفر أو أكثر.';
  return '';
}
const effective = (policy, general) => policy === 'inherit' || !policy ? general || 'exclude' : policy;

// What an investor will read for these terms. A fixed profit is tied to «عند اكتمال بيع القطع»: never a date, never a promise.
export function termsPreview(v, {name, currency, general, warehouses = []} = {}) {
  const cur = currency || 'ل.س', ready = v.unit_cost > 0 && v.unit_profit >= 0 && v.unit_profit != null, pieces = whole(v.min_pieces, 1) ? v.min_pieces : null;
  const scope = v.warehouse_ids?.length ? warehouses.filter(w => v.warehouse_ids.includes(w.id)).map(w => w.name).join('، ') : 'كل المستودعات';
  const state = !v.enabled ? ['غير معروض للتمويل', 'off'] : v.paused ? ['المشاركات الجديدة موقوفة مؤقتًا', 'off'] : ['معروض للتمويل', 'on'];
  return `<div class="inv-terms-card"><header><span class="inv-gate ${state[1]}"><i></i>${state[0]}</span><b>${E(name || 'هذا المنتج')}</b></header>
   <dl class="inv-facts compact"><div><dt>كلفة القطعة</dt><dd>${ready ? amount(v.unit_cost, cur) : '<span class="inv-none">—</span>'}</dd></div><div><dt>ربح ثابت للقطعة</dt><dd>${ready ? amount(v.unit_profit, cur) : '<span class="inv-none">—</span>'}</dd></div>
    <div><dt>حدود المشاركة</dt><dd>${pieces && whole(v.max_pieces, 1) ? `من <bdi>${N(v.min_pieces)}</bdi> إلى ${counted(v.max_pieces, 'قطعة', '', { after: true })}` : '<span class="inv-none">—</span>'}</dd></div><div><dt>مبيعات الفريق</dt><dd>${E(TEAM_POLICIES[effective(v.team_policy, general)] || '—')}</dd></div>
    <div><dt>المستودعات</dt><dd>${E(scope || 'كل المستودعات')}</dd></div></dl>
   ${ready && pieces ? `<p class="inv-terms-example">مثال بأدنى مشاركة: ${counted(pieces, 'قطعة')} = أصل ${amount(pieces * v.unit_cost, cur)}، وربح ثابت ${amount(pieces * v.unit_profit, cur)} عند اكتمال بيعها وتحصيلها.</p>` : ''}
   <p class="inv-quiet">مبيعات المستثمِرة نفسها مستبعدة دائمًا. الربح يُدفع عن كل قطعة تُباع وتُحصَّل، بلا موعد مضمون.</p></div>`;
}
const stat = (label, v, tone = '') => `<div class="inv-terms-stat${tone ? ' ' + tone : ''}"><span>${label}</span><strong>${count(v)}</strong></div>`;
const versionLine = (t, cur) => `<li><div><b>الإصدار <bdi>${N(t.version)}</bdi></b><small>يسري منذ ${date(t.effective_at)}${t.created_by ? ' · ' + E(t.created_by) : ''}</small></div>
  <span>${amount(t.unit_cost, t.currency || cur)} + ربح ${amount(t.unit_profit, t.currency || cur)} · من ${N(t.min_pieces)} إلى ${counted(t.max_pieces, 'قطعة', '', { after: true })} · ${E(TEAM_POLICIES[t.effective_team_policy] || '')}${t.enabled === false ? ' · غير مفعّل' : t.paused ? ' · موقوف' : ''}</span>${t.note ? `<p>${E(t.note)}</p>` : ''}</li>`;

export function termsPanel(m) {
  if (m.missing) return `<div class="inv-terms-missing">${icon('plant')}<div><b>قسم الاستثمار غير مثبّت على هذا الخادم بعد</b><p>تظهر شروط الاستثمار هنا بعد تطبيق تحديث قاعدة البيانات. ملف المنتج يعمل كالمعتاد.</p></div></div>`;
  if (m.error && !m.data) return `<div class="inv-error" role="alert"><span class="inv-error-mark">${icon('warning-circle')}</span><div><h3>تعذّر قراءة شروط الاستثمار</h3><p>${E(m.error)}</p></div><button type="button" class="button secondary" data-action="inv-terms-retry">${icon('arrows-clockwise')}<span>إعادة المحاولة</span></button></div>`;
  if (!m.data) return skeleton(5);
  const d = m.data, v = m.values, cur = m.currency || d.current?.currency || 'ل.س', general = d.general_team_policy || 'exclude', s = d.stats, now = d.current, next = (now?.version || 0) + (d.pending ? 2 : 1);
  const num = (key, label, hint, attrs = 'min="0" step="1" inputmode="numeric"') => `<label class="field"><span>${label}</span><input type="number" dir="ltr" data-inv-terms="${key}" value="${E(v[key] ?? '')}" ${attrs} autocomplete="off">${hint ? `<small>${hint}</small>` : ''}</label>`;
  const sw = (key, title, text) => `<label class="inv-switch"><input type="checkbox" data-inv-terms="${key}"${v[key] ? ' checked' : ''}><i aria-hidden="true"></i><span><b>${title}</b><small>${text}</small></span></label>`;
  return `<div class="inv-terms-body">
   ${m.notice ? `<p class="inv-note calm inv-stale" role="status">${icon('check-circle')}<span>${E(m.notice)}</span></p>` : ''}
   <header class="inv-terms-head"><div>${now ? `<span class="inv-gate ${now.enabled && !now.paused ? 'on' : 'off'}"><i></i>${now.enabled ? now.paused ? 'المشاركات الجديدة موقوفة' : 'الاستثمار مفعّل' : 'الاستثمار غير مفعّل'}</span><p>الإصدار الحالي <bdi>${N(now.version)}</bdi> · يسري منذ ${date(now.effective_at)}</p>`
     : `<span class="inv-gate off"><i></i>لا شروط بعد</span><p>${m.create ? 'منتج جديد: تُحفظ الشروط مباشرة بعد حفظ المنتج.' : 'لم تُحدَّد شروط استثمار لهذا المنتج.'}</p>`}</div></header>
   ${d.pending ? note(`الإصدار ${N(d.pending.version)} محفوظ وينتظر موعد سريانه ${date(d.pending.effective_at)}.`, 'calm', 'clock-counter-clockwise') : ''}
   ${note('حفظ الشروط ينشئ إصدارًا جديدًا. المشاركات القائمة تحتفظ بكلفتها وربحها وحدودها وسياستها كما تأكدت، ولا يغيّرها أي إصدار لاحق.', 'calm', 'shield-check')}
   ${s ? `<section class="inv-terms-stats" aria-label="إحصاءات الاستثمار الحالية">${stat('ممول مفتوح', s.funded_open)}${stat('مخزون في النطاق', s.stock_in_scope)}${stat('محجوز لطلبات', s.order_reserved)}${stat('يقبل تمويلًا', s.fundable)}${stat('بلا تغطية', s.uncovered, Number(s.uncovered) > 0 ? 'warn' : '')}${stat('مشاركات نشطة', s.positions_active)}${stat('مستثمِرات', s.investors)}</section>` : ''}
   <div class="inv-terms-grid"><div class="inv-terms-fields">
    ${sw('enabled', 'الاستثمار بهذا المنتج مفعّل', 'يظهر للمستثمِرات في «استثماري المختار» حين تُفتح الميزة.')}${sw('paused', 'إيقاف المشاركات الجديدة مؤقتًا', 'المشاركات القائمة تبقى بحقوقها كاملة: تُربط مبيعاتها وتُسوّى كالمعتاد.')}
    <div class="form-grid">${num('unit_cost', 'كلفة استثمار القطعة (' + E(cur) + ')', '', 'min="0.01" step="0.01" inputmode="decimal"')}${num('unit_profit', 'ربح ثابت للقطعة (' + E(cur) + ')', 'يُدفع عن كل قطعة تُباع وتُحصَّل.', 'min="0" step="0.01" inputmode="decimal"')}
     ${num('min_pieces', 'الحد الأدنى (قطعة)', '', 'min="1" step="1" inputmode="numeric"')}${num('max_pieces', 'الحد الأعلى (قطعة)', 'سقف على مجموع قطع المستثمِرة غير المسوّاة في المنتج. معناه النهائي قرار مفتوح.', 'min="1" step="1" inputmode="numeric"')}
     ${num('eligible_qty', 'الكمية المتاحة للاستثمار (قطعة)', 'أقصى ما يُموَّل من هذا المنتج.')}${num('reserve_qty', 'احتياطي الشركة (قطعة)', 'يبقى خارج التمويل من المخزون في النطاق.')}
     <fieldset class="inv-pick wide"><legend>نطاق المستودعات</legend><div>${(d.warehouses || []).map(w => `<label><input type="checkbox" data-inv-terms="warehouse" value="${E(w.id)}"${(v.warehouse_ids || []).includes(w.id) ? ' checked' : ''}><span>${E(w.name)}</span></label>`).join('') || '<span class="inv-quiet">لا مستودعات معرّفة.</span>'}</div><small>بلا اختيار: كل المستودعات. البيع من خارج النطاق لا يُحسب للمشاركة.</small></fieldset>
     <label class="field wide"><span>مبيعات الفريق لهذا المنتج</span><select data-inv-terms="team_policy">${[['inherit', 'حسب السياسة العامة (الآن: ' + (TEAM_POLICIES[general] || general) + ')'], ['exclude', TEAM_POLICIES.exclude], ['count', TEAM_POLICIES.count]].map(([k, l]) => `<option value="${k}"${v.team_policy === k ? ' selected' : ''}>${E(l)}</option>`).join('')}</select>
      <small data-inv-terms-effective>السياسة الفعلية لمشاركة جديدة: ${E(TEAM_POLICIES[effective(v.team_policy, general)])}. مبيعات المستثمِرة نفسها مستبعدة دائمًا.</small></label>
     <label class="field"><span>يسري من (توقيت دمشق)</span><input type="datetime-local" data-inv-terms="effective_at" value="${E(v.effective_at || '')}"><small>يمكن تركه فارغًا ليسري فور الحفظ. يُقبل موعد لاحق.</small></label>
     <label class="field"><span>ملاحظة الإصدار (اختيارية)</span><input data-inv-terms="note" maxlength="300" value="${E(v.note ?? '')}" autocomplete="off"></label></div></div>
    <aside class="inv-terms-preview" aria-live="polite"><h4>ما ستراه المستثمِرة</h4><div data-inv-terms-preview>${termsPreview(v, {name: d.product?.name || m.name, currency: cur, general, warehouses: d.warehouses || []})}</div></aside></div>
   <p class="form-error" role="alert" data-inv-error tabindex="-1">${E(m.problem || '')}</p>
   <footer class="inv-terms-foot">${m.create ? `<small>${icon('shield-check')}تُحفظ هذه الشروط مباشرة بعد حفظ المنتج، إن فعّلت الاستثمار أو عدّلت حقلًا هنا.</small>`
     : `<button type="button" class="button primary" data-action="inv-terms-save"><span>حفظ شروط الاستثمار</span></button><small>ينشئ الإصدار <bdi>${N(next)}</bdi>. زر «حفظ» في أسفل الملف يحفظ المنتج، ويحفظ هذه الشروط معه إن عدّلتها.</small>`}</footer>
   ${(d.versions || []).length ? `<section class="inv-terms-history"><h4>سجل الإصدارات</h4><ol>${d.versions.map(t => versionLine(t, cur)).join('')}</ol></section>` : ''}</div>`;
}

const blankValues = () => ({enabled: false, paused: false, unit_cost: null, unit_profit: null, min_pieces: null, max_pieces: null, eligible_qty: null, reserve_qty: 0, warehouse_ids: null, team_policy: 'inherit', effective_at: '', note: null});
const fromTerms = t => t ? {enabled: Boolean(t.enabled), paused: Boolean(t.paused), unit_cost: t.unit_cost, unit_profit: t.unit_profit, min_pieces: t.min_pieces, max_pieces: t.max_pieces, eligible_qty: t.eligible_qty, reserve_qty: t.reserve_qty ?? 0,
  warehouse_ids: t.warehouse_ids || null, team_policy: t.team_policy || 'inherit', effective_at: '', note: null} : blankValues();

// The controller of the tab. `ctx.call` is the investment centre's own caller (errors carry .missing and .stale).
export function investTermsController(ctx) {
  let m = null, carry = null, reads = 0;
  // A save whose answer was lost keeps its request UUID per product, also across closing and reopening the product.
  const lost = new Map();
  const UNKNOWN = 'لم يصل جواب الخادم، فلا يُعرف إن حُفظ الإصدار. يمكن إعادة الحفظ كما هو: يُرسل الطلب نفسه برقمه نفسه، فلا يُنشأ إصداران.';
  const root = () => ctx.sheet.querySelector('[data-inv-terms-root]');
  const draw = () => { const el = root(); if (el && m) el.innerHTML = termsPanel(m); };
  function read() {
    const el = root(), g = k => el.querySelector(`[data-inv-terms="${k}"]`), n = k => g(k).value === '' ? null : Number(g(k).value), picked = [...el.querySelectorAll('[data-inv-terms="warehouse"]:checked')].map(i => i.value);
    return {enabled: g('enabled').checked, paused: g('paused').checked, unit_cost: n('unit_cost'), unit_profit: n('unit_profit'), min_pieces: n('min_pieces'), max_pieces: n('max_pieces'), eligible_qty: n('eligible_qty'), reserve_qty: n('reserve_qty') ?? 0,
      warehouse_ids: picked.length ? picked : null, team_policy: g('team_policy').value, effective_at: g('effective_at').value, note: g('note').value.trim() || null};
  }
  async function load(product, create, name) {
    const mine = ++reads;
    m = {product, create, name, data: null, values: blankValues(), dirty: false, request: crypto.randomUUID(), sent: ''};
    draw();
    try {
      const settings = ctx.settings();
      const data = create ? {product: null, current: null, pending: null, versions: [], stats: null, warehouses: ctx.warehouses(), general_team_policy: (settings || await ctx.call('invest_admin_settings', {p_settings: null}))?.team_sales_policy}
        : await ctx.call('invest_admin_product', {p_product: product});
      if (mine !== reads || !m || m.product !== product) return;
      m.data = data; m.currency = data.current?.currency || ctx.settings()?.currency; m.values = fromTerms(data.current);
      // Terms typed before a product save that the server then refused: bring them back with its message.
      if (carry?.product === product) { Object.assign(m, {values: carry.values, dirty: true, request: carry.request, sent: carry.sent, problem: carry.error}); carry = null; }
    } catch (e) { if (mine !== reads || !m) return; m.missing = Boolean(e.missing); m.error = arabicError(e); }
    draw();
  }
  // Enter inside a field must not submit the product form around this tab.
  function guard(form) {
    if (form.dataset.invGuard) return; form.dataset.invGuard = '1';
    form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('input[data-inv-terms]')) e.preventDefault(); });
  }
  function open(form, createId) {
    const el = root(); if (!el) return;
    guard(form);
    const product = form.dataset.id || createId;
    if (m?.product === product && el.querySelector('.inv-terms-body,.inv-terms-missing')) return;
    return load(product, !form.dataset.id, form.elements.name?.value || '');
  }
  function input() {
    if (!m?.data || !root()) return;
    m.values = read(); m.dirty = true; m.problem = '';
    const el = root(), d = m.data, general = d.general_team_policy || 'exclude';
    el.querySelector('[data-inv-terms-preview]').innerHTML = termsPreview(m.values, {name: d.product?.name || ctx.sheet.querySelector('form.product-studio')?.elements.name?.value, currency: m.currency, general, warehouses: d.warehouses || []});
    el.querySelector('[data-inv-terms-effective]').textContent = `السياسة الفعلية لمشاركة جديدة: ${TEAM_POLICIES[effective(m.values.team_policy, general)]}. مبيعات المستثمِرة نفسها مستبعدة دائمًا.`;
    el.querySelector('[data-inv-error]').textContent = '';
  }
  function payload() {
    const v = m.values, data = {...v, effective_at: damascusTime(v.effective_at)}, body = {p_product: m.product, p_data: data}, sent = JSON.stringify(body);
    const had = lost.get(m.product);
    if (had?.sent === sent) m.request = had.request; else if (m.sent && m.sent !== sent) m.request = crypto.randomUUID();
    m.sent = sent;
    return {...body, p_request: m.request};
  }
  const problem = () => { if (!m?.dirty) return ''; if (root()) m.values = read(); try { damascusTime(m.values.effective_at); } catch (e) { return e.message; } return termsProblem(m.values); };
  const fail = text => { const p = root()?.querySelector('[data-inv-error]'); if (p) { p.textContent = text; if (text) p.scrollIntoView({block: 'center'}); p.focus({preventScroll: true}); } };
  async function save(button) {
    if (!m?.data || ctx.isBusy()) return;
    m.values = read(); m.dirty = true;
    const wrong = problem(); if (wrong) return fail(wrong);
    // Locked before anything is awaited (the access check is two calls), so a second click finds it busy.
    const el = root(), controls = [...el.querySelectorAll('input,select,button')].filter(c => !c.disabled), label = button.innerHTML;
    const free = () => { ctx.setBusy(false); if (el.isConnected) { el.removeAttribute('aria-busy'); controls.forEach(c => { c.disabled = false; }); button.innerHTML = label; } };
    ctx.setBusy(true); el.setAttribute('aria-busy', 'true'); controls.forEach(c => { c.disabled = true; });
    button.innerHTML = '<svg class="icon inv-wait" aria-hidden="true"><use href="/console-assets/icons.svg#leaf"></use></svg><span>جارٍ الحفظ…</span>';
    try { if (!await ctx.verifyAccess()) return free(); }
    catch (e) { free(); return fail(arabicError(e, 'تعذّر التحقق من صلاحية الدخول. يمكن إعادة المحاولة.')); }
    const product = m.product;
    try {
      const out = await ctx.call('invest_admin_save_product_terms', payload());
      ctx.setBusy(false); lost.delete(product);
      await load(product, false, m?.name);
      if (m?.product === product) { m.notice = `حُفظ الإصدار ${N(out?.version)} على الخادم${out?.effective_at && Date.parse(out.effective_at) > Date.now() ? '، ويسري ' + date(out.effective_at) : ''}. المشاركات القائمة لم تتغير.`; draw(); }
      ctx.saved();
    } catch (e) {
      ctx.setBusy(false);
      if (e.unknown) { lost.set(product, {request: m.request, sent: m.sent}); free(); return fail(UNKNOWN); }
      lost.delete(product);
      if (e.stale) { await load(product, false, m?.name); if (m?.product === product) { m.notice = 'تغيّرت شروط هذا المنتج على الخادم منذ فتحتها. هذه شروطه الآن: يلزم مراجعتها ثم الحفظ من جديد.'; draw(); } return; }
      if (el.isConnected) { el.removeAttribute('aria-busy'); controls.forEach(c => { c.disabled = false; }); button.innerHTML = label; }
      fail(e.message);
    }
  }
  // After the product form was saved: terms edited in the same sitting are saved with it (create and edit).
  // Returns the line to show in place of the usual "saved" toast, or '' when there was nothing to save.
  async function afterProductSaved(product) {
    if (!m?.dirty || m.product !== product) return '';
    const kept = {product, values: m.values};
    try {
      const out = await ctx.call('invest_admin_save_product_terms', payload());
      lost.delete(product); m = null; ctx.saved();
      return `حُفظ المنتج وشروط الاستثمار: الإصدار ${N(out?.version)}.`;
    } catch (e) {
      if (e.unknown) lost.set(product, {request: m.request, sent: m.sent}); else lost.delete(product);
      carry = {...kept, request: m.request, sent: m.sent, error: e.unknown ? UNKNOWN : e.message}; m = null;
      return 'حُفظ المنتج، لكن شروط الاستثمار لم تُحفظ: ' + e.message + ' يلزم فتح المنتج على تبويب «الاستثمار» وإعادة الحفظ؛ ما كتبته محفوظ هناك.';
    }
  }
  return {open, input, save, problem, fail, afterProductSaved, dirty: () => Boolean(m?.dirty && root()), retry: () => m && load(m.product, m.create, m.name), dismiss: () => { reads++; m = null; }};
}
