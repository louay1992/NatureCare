// Investment centre of the console (route `investments`): the page and its eleven destinations as pure HTML.
// Every figure, limit and permission here is what the server answered (docs/investment/server-contract.md, section 5);
// this file adds nothing up and decides nothing. The five wallet figures stay separate on every screen, and an amount
// that contains principal is never called «ربح».
import {escapeHTML as E, number as N, date, counted} from './console-model.js';
import {badge, button, empty, icon, noRows, clearButton} from './console-views.js';
import {contact} from './console-contact.js';
import {foldNote, onPhone, phoneCard, phoneCards, phoneFilters, clearFilters, phoneSearch, phoneTools} from './console-phone-lists.js';
import {resultOf} from './console-results.js';

export const INVEST_TABS = [
  ['overview', 'نظرة عامة', 'squares-four'], ['deposits', 'الإيداعات', 'download-simple'], ['wallets', 'المحافظ والكشوف', 'wallet'],
  ['positions', 'المشاركات', 'plant'], ['campaigns', 'الفرص الجماعية', 'users-three'], ['baskets', 'السلال', 'stack'],
  ['sales', 'المبيعات والاستبعاد', 'package'], ['coverage', 'التغطية', 'warehouse'], ['settlements', 'التسويات', 'calendar-blank'],
  ['settings', 'الإعدادات', 'sliders-horizontal'], ['log', 'السجل', 'clock-counter-clockwise'],
];
export const CHANNELS = {captain_cash: 'نقدي عبر الكابتن', shamcash: 'شام كاش'};
export const DEPOSIT_STATES = {
  pending: ['بانتظار الكابتن', 'amber'], confirmed: ['معتمد', 'green'], declined: ['تعذّر الاستلام', 'red'], cancelled: ['ملغى', 'gray'],
  awaiting_transfer: ['بانتظار التحويل', 'gray'], pending_review: ['بانتظار التحقق', 'amber'], needs_info: ['مطلوب توضيح', 'blue'], rejected: ['مرفوض', 'red'],
};
export const MODELS = {selected: 'استثماري المختار', collective: 'فرصة جماعية', basket: 'سلة'};
export const POSITION_STATES = {held: ['محجوزة حتى التفعيل', 'blue'], active: ['نشطة', 'green'], completed: ['مكتملة', 'gray'], closed: ['مقفلة', 'gray'], cancelled: ['ملغاة', 'red']};
export const CAMPAIGN_STATES = {draft: ['مسودة', 'gray'], open: ['الاكتتاب مفتوح', 'blue'], active: ['نشطة', 'green'], closed: ['مقفلة', 'gray'], cancelled: ['ملغاة', 'red']};
export const BASKET_STATES = {preview: ['معاينة فقط', 'blue'], enabled: ['مفعّلة', 'green'], disabled: ['موقوفة', 'gray']};
export const ATTRIBUTIONS = {seller: ['بيع مسوّقة', 'green'], company: ['بيع الشركة', 'gray'], review: ['يحتاج مراجعة', 'amber'], personal: ['شراء شخصي', 'blue']};
export const SALE_STATES = {open: ['لم يُحصَّل ثمنه بعد', 'blue'], eligible: ['مؤهل للتسوية', 'green'], void: ['ملغى أو مرتجع', 'gray']};
export const LINK_STATES = {reserved: ['محجوز لطلب لم يُحصَّل بعد', 'blue'], eligible: ['بانتظار التسوية', 'amber'], settled: ['مسوّى', 'green'], released: ['أُفرج عنه', 'gray'], disputed: ['مرتجع بعد التسوية: بانتظار قرار', 'red']};
// Why a link was released or suspended (invest_links.reason), and why a sale became void (invest_sale_items.void_reason).
export const LINK_REASONS = {order_cancelled: 'أُلغي الطلب أو أُرجع قبل التسوية.', written_off: 'شُطب تحصيل شركة الشحن قبل التسوية.', quantity: 'نقصت كمية البند في الطلب.',
  warehouse: 'خرج البيع من مستودع خارج نطاق المشاركة.', returned_after_settlement: 'أُرجع الطلب بعد صرف التسوية.', written_off_after_settlement: 'شُطب تحصيل شركة الشحن بعد صرف التسوية.'};
export const VOID_REASONS = {written_off: 'شُطب تحصيل شركة الشحن', order_cancelled: 'أُلغي الطلب أو أُرجع'};
export const SKIP_REASONS = {
  self: 'البيع من المستثمِرة نفسها، ومبيعاتها مستبعدة دائمًا.', team: 'البيع من فريقها، وسياسة مشاركتها تستبعد مبيعات الفريق.',
  earlier_order: 'الطلب أُنشئ قبل تأكيد المشاركة.', warehouse: 'البيع خرج من مستودع خارج نطاق شروط المشاركة.',
  review: 'نسبة البيع قيد المراجعة، فلا يُربط قبل حسمها.', personal: 'شراء شخصي من الرصيد: خارج الاستثمار حتى يُحسم القرار المفتوح.',
};
export const ROLES = {marketer: 'مسوّقة', supervisor: 'مشرفة', manager: 'مديرة', deputy: 'نائبة'};
export const LOG_ENTITIES = {settings: 'الإعدادات', transfer: 'تحويل داخلي', deposit: 'إيداع', terms: 'شروط منتج', position: 'مشاركة', campaign: 'فرصة جماعية', basket: 'سلة', sale: 'بيع', settlement: 'تسوية', adjust: 'قيد تصحيح'};
export const ACTORS = {investor: 'مستثمِرة', captain: 'كابتن', admin: 'الإدارة', system: 'النظام'};
export const RUN_MODES = {closed_days: 'الأيام المغلقة', now: 'حتى هذه اللحظة'};
export const TEAM_POLICIES = {exclude: 'استبعاد مبيعات الفريق', count: 'احتساب مبيعات الفريق'};
// Open financial decisions (docs/investment/open-decisions.ar.md): shown as open, with what runs meanwhile.
export const OPEN_DECISIONS = [
  ['قاعدة تخصيص المبيعات للمشاركات', 'تُحسب القطعة لأقدم مشاركة مؤهلة.'],
  ['معنى الحد الأعلى', 'سقف على مجموع القطع غير المسوّاة للمستثمِرة في المنتج.'],
  ['تغيير سياسة مبيعات الفريق على العقود القائمة', 'المشاركات القائمة تبقى على شروطها، والتغيير للجديدة فقط.'],
  ['نقص التغطية والتلف والقطع غير المباعة', 'لا إجراء تلقائي. النقص يظهر في «التغطية».'],
  ['المرتجع بعد الصرف والإقفال المبكر والشراء الشخصي', 'الربط يُعلَّق بلا قيد ولا دين، والإقفال المبكر مقفل.'],
  ['الفرص الجماعية: فشل الاكتتاب والمبيعات المؤهلة', 'لا تُفعَّل الدفعة إلا باكتمال الحصص، والإلغاء قبل التفعيل يردّ الاكتتابات.'],
];

// `arrive` is a one-shot flag: the list just changed shape (first content, empty, error), so it may animate in once.
const list = (filters = {}) => ({filters, offset: 0, total: 0, rows: [], loaded: false, loading: false, error: '', arrive: false, shape: ''});
export const blankInvest = () => ({
  tab: 'overview', missing: false, loading: false, error: '', enter: '', changed: '', overview: null, settings: null, draft: {}, settingsNotice: '', qr: {},
  deposits: list({channel: '', status: 'open', q: ''}), walletView: 'wallets', wallets: list({q: ''}), transfers: list({direction: '', q: ''}),
  positions: list({model: '', status: '', q: ''}), campaigns: list({status: '', q: ''}), baskets: {...list(), enabled: false},
  sales: list({attribution: '', state: '', link_status: '', q: ''}), coverage: list(),
  settlements: {...list(), mode: 'closed_days', preview: null, previewLoading: false, previewError: ''}, log: list({entity: '', q: ''}),
});

// ---- small pieces ----------------------------------------------------------------------------------------------
export const pill = (map, key, label) => badge(label || map[key]?.[0] || '—', map[key]?.[1] || 'gray');
export const amount = (v, currency) => v == null || v === '' ? '<span class="inv-none">—</span>'
  : `<span class="inv-amount"><bdi>${N(v)}</bdi> <small>${E(currency || 'ل.س')}</small></span>`;
export const count = v => v == null || v === '' ? '<span class="inv-none">—</span>' : `<bdi class="inv-count">${N(v)}</bdi>`;
export const code = v => v ? `<bdi class="inv-code">${E(v)}</bdi>` : '<span class="inv-none">—</span>';
export const person = r => `<b>${E(r.user_name || '—')}</b>${r.user_phone ? `<small>${contact(r.user_phone, r.user_name || '')}</small>` : ''}`;
export const option = (value, label, selected) => `<option value="${E(value)}"${String(value) === String(selected ?? '') ? ' selected' : ''}>${E(label)}</option>`;
// The inner wrapper keeps a cell's lines together when the row becomes a labelled card on a phone.
export const cell = (label, html, cls = label ? '' : 'inv-act') => `<td data-label="${E(label)}"${cls ? ` class="${cls}"` : ''}><div class="inv-cell">${html}</div></td>`;
export const table = (heads, rows, cls = '') => `<div class="table-scroll"><table class="inv-table${cls ? ' ' + cls : ''}"><thead><tr>${heads.map(h => h ? `<th scope="col">${E(h)}</th>` : '<th scope="col" class="inv-act"><span class="sr-only">إجراء</span></th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
export const skeleton = (rows = 5) => `<div class="inv-skeleton" role="status" aria-label="جارٍ التحميل">${'<i></i>'.repeat(rows)}</div>`;
export const note = (text, tone = '', i = 'warning-circle') => `<p class="inv-note${tone ? ' ' + tone : ''}">${icon(i)}<span>${E(text)}</span></p>`;
export const errorBlock = (message, action = 'inv-retry', arrive = false) => `<div class="inv-error${arrive ? ' is-arriving' : ''}" role="alert"><span class="inv-error-mark">${icon('warning-circle')}</span><div><h3>تعذّر تحميل البيانات</h3><p>${E(message)}</p></div>${button('إعادة المحاولة', action, '', 'secondary', 'arrows-clockwise')}</div>`;
const act = (label, action, value, style = 'text') => `<button type="button" class="button ${style} inv-row-action" data-action="${action}" data-value="${E(value)}"><span>${E(label)}</span></button>`;
const search = (key, value, placeholder) => onPhone() ? phoneSearch(`data-inv-filter="${key}:q"`, value, placeholder.replace('…', ''), 'اسم أو رقم') : `<label class="inv-search"><span class="sr-only">${E(placeholder)}</span>${icon('magnifying-glass')}<input type="search" data-inv-filter="${key}:q" value="${E(value)}" placeholder="${E(placeholder)}" autocomplete="off"></label>`;
const select = (key, name, label, options, value) => `<label class="inv-select"><span class="sr-only">${E(label)}</span><select data-inv-filter="${key}:${name}" aria-label="${E(label)}">${options.map(([v, l]) => option(v, l, value)).join('')}</select></label>`;
const segment = (label, items, value, action, prefix) => `<div class="inv-seg" role="group" aria-label="${E(label)}">${items.map(([v, l]) => `<button type="button" aria-pressed="${String(v) === String(value)}" data-action="${action}" data-value="${E(prefix + v)}">${E(l)}</button>`).join('')}</div>`;
const states = map => Object.entries(map).map(([k, v]) => [k, v[0]]);

function pager(key, l) {
  if (!l.loaded || l.total <= 50) return l.loaded && l.rows.length ? `<footer class="inv-pager"><span>${counted(l.total || l.rows.length, 'سجل')}</span></footer>` : '';
  const from = l.offset + 1, to = Math.min(l.offset + l.rows.length, l.total);
  return `<footer class="inv-pager"><span>عرض <bdi>${N(from)}–${N(to)}</bdi> من <bdi>${N(l.total)}</bdi></span><div class="button-row">
   <button type="button" class="button secondary" data-action="inv-page" data-value="${key}:prev"${l.offset ? '' : ' disabled'}>${icon('arrow-right')}<span>السابق</span></button>
   <button type="button" class="button secondary" data-action="inv-page" data-value="${key}:next"${to < l.total ? '' : ' disabled'}><span>التالي</span>${icon('arrow-left')}</button></div></footer>`;
}
// One list in every state: first load (skeleton), refresh (content stays), empty, error with retry.
const FIRST_VIEW = {deposits: {status: 'open'}};
function frame(key, l, heads, row, blank, card) {
  if (l.error && !l.loaded) return errorBlock(l.error, 'inv-retry', l.arrive);
  if (!l.loaded) return skeleton(6);
  const [title, text, icon] = blank, filtered = Object.entries(l.filters).some(([k, v]) => v && v !== FIRST_VIEW[key]?.[k]);
  const body = l.rows.length ? onPhone() ? phoneCards(l.rows.map(card)) : table(heads, l.rows.map(row)) : noRows({filtered, clear: clearButton('inv-clear', key), title, text, icon});
  return `${l.error ? note('تعذّر التحديث: ' + l.error + ' المعروض آخر ما وصل من الخادم.', 'warn') : ''}<div class="inv-list${l.loading ? ' is-refreshing' : ''}${l.arrive ? ' is-arriving' : ''}" aria-busy="${Boolean(l.loading)}"${l.rows.length ? resultOf(l.total || l.rows.length, 'سجل') : ''}>${body}</div>${pager(key, l)}`;
}
// On a phone the destination already carries the name of its list: a reader hears it, and its explanation is one line
// that unfolds after the records. The filters stand behind one button, and the search takes the rest of the row.
const panel = (title, caption, tools, body, extra = '', second = false) => onPhone() ? `<section class="panel inv-panel is-phone">${second ? `<header class="inv-panel-head"><h2>${E(title)}</h2></header>` : `<h2 class="sr-only">${E(title)}</h2>`}${tools || extra ? phoneTools(tools, extra) : ''}${body}${caption ? foldNote(caption) : ''}</section>` : `<section class="panel inv-panel"><header class="inv-panel-head"><div><h2>${E(title)}</h2>${caption ? `<p>${E(caption)}</p>` : ''}</div>${extra}</header>${tools ? `<div class="inv-tools">${tools}</div>` : ''}${body}</section>`;

const toolbar = (key, l, find, ...choices) => {
  if (!onPhone()) return choices.join('') + find;
  const active = Object.entries(l.filters).filter(([k, v]) => k !== 'q' && v && v !== FIRST_VIEW[key]?.[k]).length;
  return find + phoneFilters(`inv-${key}-filters`, choices.join(''), {active, clear: clearFilters('inv-clear', key), count: l.loaded ? counted(l.total || l.rows.length, 'سجل') : ''});
};
// One record of a list as a phone card. It opens its own details when it has them.
const phoneRow = (st, id, card, action = '') => phoneCard({attrs: 'data-inv-row', cls: id != null && st.changed === id ? 'is-changed' : '', action, value: action ? id : '', ...card});
const ref = v => `<bdi class="inv-code">${E(v || '—')}</bdi>`;
const sum = (v, currency) => v == null || v === '' ? '—' : N(v) + ' ' + (currency || 'ل.س');

// ---- overview --------------------------------------------------------------------------------------------------
const kpi = (key, label, value, currency, hint, i, open, tone = '') => `<button type="button" class="inv-kpi${tone ? ' ' + tone : ''}" data-action="inv-open" data-value="${open}">
  <span class="inv-kpi-top"><span>${E(label)}</span>${icon(i)}</span>
  <strong>${value == null ? '<span class="inv-none">—</span>' : `<bdi data-inv-roll="${key}" data-inv-value="${E(value)}">${N(value)}</bdi>`}${currency ? ` <small>${E(currency)}</small>` : ''}</strong>
  <small>${E(hint)}</small></button>`;
const ATTENTION = [
  ['shamcash_review', 'تحويلات شام كاش بانتظار التحقق', 'يلزم مراجعة المرجع والمبلغ ثم الاعتماد أو طلب توضيح.', 'credit-card'],
  ['cash_pending', 'طلبات إيداع نقدي بانتظار الكابتن', 'لا يُضاف شيء إلى المحفظة قبل تأكيد الكابتن.', 'truck'],
  ['sales_review', 'مبيعات تحتاج مراجعة النسبة', 'لا تُربط بمشاركة قبل حسم صاحبة البيع.', 'package'],
  ['uncovered_products', 'منتجات مموّلة بلا تغطية مخزون', 'الممول المفتوح أكبر من المخزون في النطاق.', 'warehouse'],
  ['disputed_links', 'مرتجعات بعد التسوية بانتظار قرار', 'معلّقة بلا قيد ولا دين حتى يحسم المالك سياستها.', 'arrows-clockwise'],
];
const gate = (on, onLabel, offLabel) => `<span class="inv-gate ${on ? 'on' : 'off'}"><i></i>${E(on ? onLabel : offLabel)}</span>`;
function overview(st) {
  const o = st.overview;
  if (!o) return st.error ? errorBlock(st.error) : `<div class="inv-kpis">${'<div class="inv-kpi is-skeleton"><i></i><i></i><i></i></div>'.repeat(6)}</div>${skeleton(4)}`;
  const t = o.totals || {}, a = o.attention || {}, set = o.settings || st.settings || {}, job = o.job || {}, cur = o.currency || set.currency, run = job.last_run;
  const features = [['selected_enabled', 'استثماري المختار'], ['collective_enabled', 'الفرص الجماعية'], ['baskets_enabled', 'السلال'], ['transfers_enabled', 'التحويل الداخلي'], ['cash_deposit_enabled', 'إيداع نقدي عبر الكابتن'], ['shamcash_enabled', 'إيداع شام كاش']];
  const waiting = ATTENTION.reduce((sum, [k]) => sum + (Number(a[k]) || 0), 0);
  return `${st.error ? note('تعذّر التحديث: ' + st.error + ' المعروض آخر ما وصل من الخادم.', 'warn') : ''}
  <section class="inv-kpis${st.enter === 'overview' ? ' is-entering' : ''}" aria-label="مجاميع محافظ الاستثمار">
   ${kpi('available', 'متاح في المحافظ', t.available, cur, t.wallets == null ? 'يموّل مشاركة أو يُحوَّل للرصيد المالي' : counted(t.wallets, 'محفظة') + ' · يموّل مشاركة أو يُحوَّل', 'wallet', 'wallets')}
   ${kpi('held', 'محجوز لاكتتابات', t.held, cur, 'اكتتابات جماعية لم تُفعَّل بعد', 'clock-counter-clockwise', 'positions:held')}
   ${kpi('active_principal', 'أصل نشط', t.active_principal, cur, 'مموَّل ولم يُسترد بعد', 'plant', 'positions:active')}
   ${kpi('recovered_principal', 'أصل مسترد', t.recovered_principal, cur, 'أعادته التسويات حتى الآن', 'arrows-clockwise', 'settlements')}
   ${kpi('realized_profit', 'ربح محقق', t.realized_profit, cur, 'دفعته التسويات فعلًا', 'chart-line-up', 'settlements', 'gold')}
   ${kpi('pending_deposits', 'إيداعات قيد الانتظار', t.pending_deposits, cur, (t.pending_deposit_count == null ? '' : counted(t.pending_deposit_count, 'طلب') + ' · ') + 'ليست ضمن المتاح', 'download-simple', 'deposits:open')}
  </section>
  <div class="inv-columns">
   <section class="panel inv-panel inv-attention"><header class="inv-panel-head"><div><h2>ينتظر إجراءً</h2><p>${waiting ? 'كل بند يفتح قائمته مفلترة.' : 'لا شيء ينتظرك الآن.'}</p></div></header>
    <div class="inv-attention-list">${ATTENTION.map(([k, title, text, i]) => { const n = Number(a[k]) || 0; return `<button type="button" class="inv-attention-row${n ? ' warn' : ''}" data-action="inv-open" data-value="att:${k}"><span class="inv-attention-count">${a[k] == null ? '—' : N(n)}</span><span class="inv-attention-text"><b>${E(title)}</b><small>${E(text)}</small></span>${icon('caret-left')}</button>`; }).join('')}</div>
   </section>
   <section class="panel inv-panel"><header class="inv-panel-head"><div><h2>مفاتيح التشغيل</h2><p>المال الحقيقي لا يتحرك إلا بمفتاحين: القسم والتسوية.</p></div>${button('فتح الإعدادات', 'inv-tab', 'settings', 'secondary', 'sliders-horizontal')}</header>
    <dl class="inv-facts">
     <div><dt>قسم الاستثمار</dt><dd>${gate(set.enabled, 'مفتوح', 'مغلق')}<small>${set.enabled ? 'تراه المستثمِرات بحسب مفاتيح المزايا.' : 'لا إيداعات ولا مشاركات جديدة. إتمام ما في الطريق وتصحيحه متاحان.'}</small></dd></div>
     <div><dt>صرف التسويات</dt><dd>${gate(set.settlement_enabled, 'مفعّل', 'موقوف')}<small>${set.settlement_enabled ? 'المهمة اليومية تكتب الأصل والربح.' : 'لا يُكتب أي صرف، والمعاينة متاحة.'}</small></dd></div>
    </dl>
    <ul class="inv-chips" aria-label="المزايا">${features.map(([k, l]) => `<li class="${set[k] ? 'on' : 'off'}">${icon(set[k] ? 'check' : 'x')}<span>${E(l)}</span></li>`).join('')}</ul>
   </section>
  </div>
  <div class="inv-columns">
   <section class="panel inv-panel"><header class="inv-panel-head"><div><h2>مهمة التسوية اليومية</h2><p>تصرف الأصل والربح عن القطع المسلَّمة والمحصَّلة، مرة واحدة لكل ربط.</p></div>${button('فتح التسويات', 'inv-tab', 'settlements', 'secondary', 'calendar-blank')}</header>
    <dl class="inv-facts">
     <div><dt>الجدولة</dt><dd>${gate(job.scheduled ?? set.job_scheduled, 'مجدولة يوميًا', 'غير مجدولة')}</dd></div>
     <div><dt>روابط بانتظار التسوية</dt><dd>${count(job.awaiting_links)}</dd></div>
     <div><dt>آخر تشغيل</dt><dd>${run ? `${code(run.reference)} <small>${date(run.at)}</small>` : 'لم تُشغَّل بعد'}</dd></div>
     ${run ? `<div><dt>أصل مسترد في آخر تشغيل</dt><dd>${amount(run.principal, cur)}</dd></div><div><dt>ربح محقق في آخر تشغيل</dt><dd>${amount(run.profit, cur)}</dd></div>` : ''}
    </dl>
   </section>
   <section class="panel inv-panel inv-decisions"><header class="inv-panel-head"><div><h2>قرارات مالية مفتوحة</h2><p>لم تُحسم بعد. يعمل النظام بأكثر القيم تحفظًا حتى يقررها المالك.</p></div><span class="inv-lock">${icon('shield-check')}<span>بانتظار قرار المالك</span></span></header>
    <ol class="inv-decision-list">${OPEN_DECISIONS.map(([title, now]) => `<li><b>${E(title)}</b><small>يعمل الآن: ${E(now)}</small></li>`).join('')}</ol>
   </section>
  </div>`;
}

// ---- lists -----------------------------------------------------------------------------------------------------
function deposits(st) {
  const l = st.deposits, f = l.filters;
  const tools = toolbar('deposits', l, search('deposits', f.q, 'البحث برقم الطلب أو المرجع أو الاسم أو الموبايل…'),
    segment('قناة الإيداع', [['', 'كل القنوات'], ...Object.entries(CHANNELS)], f.channel, 'inv-filter', 'deposits:channel:'),
    select('deposits', 'status', 'حالة الطلب', [['open', 'المفتوحة'], ['done', 'المنتهية'], ['', 'كل الحالات'], ...states(DEPOSIT_STATES)], f.status));
  const flags = d => (d.reversed ? `<span class="inv-flag calm">${icon('arrows-clockwise')}صُحّح بقيد عكسي</span>` : '') + (Number(d.duplicates) ? `<span class="inv-flag">${icon('warning-circle')}مرجع مكرر في ${counted(d.duplicates, 'طلب', 'آخر', { after: true })}</span>` : '');
  const card = d => phoneRow(st, d.id, {title: d.user_name || '—', tag: pill(DEPOSIT_STATES, d.status, d.status_label),
    lines: [{html: `${ref(d.reference)} · ${E(CHANNELS[d.channel] || d.channel || '—')} · ${date(d.created_at)}`}], amount: amount(d.amount, d.currency),
    side: d.confirmed_amount != null && Number(d.confirmed_amount) !== Number(d.amount) ? `المعتمد ${N(d.confirmed_amount)}` : '', flags: flags(d)}, 'inv-deposit');
  const row = d => {
    const review = d.status === 'pending_review', differs = d.confirmed_amount != null && Number(d.confirmed_amount) !== Number(d.amount);
    return `<tr${st.changed === d.id ? ' class="is-changed"' : ''}>${cell('الطلب', `${code(d.reference)}<small>${date(d.created_at)}</small>`)}${cell('صاحبة الطلب', person(d))}${cell('القناة', E(CHANNELS[d.channel] || d.channel || '—'))}
     ${cell('المبلغ', amount(d.amount, d.currency) + (differs ? `<small>المعتمد ${N(d.confirmed_amount)}</small>` : ''), 'inv-end')}
     ${cell('الحالة', pill(DEPOSIT_STATES, d.status, d.status_label) + flags(d))}
     ${cell('', act(review ? 'مراجعة' : 'التفاصيل', 'inv-deposit', d.id, review ? 'secondary' : 'text'))}</tr>`;
  };
  return panel('طلبات الإيداع', 'لا يُضاف مبلغ إلى أي محفظة قبل تأكيد الكابتن أو اعتماد الإدارة.', tools,
    frame('deposits', l, ['الطلب', 'صاحبة الطلب', 'القناة', 'المبلغ', 'الحالة', ''], row, ['لا طلبات إيداع مفتوحة', 'تظهر هنا طلبات الإيداع فور إنشائها من التطبيق.', 'download-simple'], card));
}
function wallets(st) {
  const view = st.walletView === 'transfers' ? 'transfers' : 'wallets', l = st[view], f = l.filters;
  const switcher = segment('عرض المحافظ', [['wallets', 'الأرصدة'], ['transfers', onPhone() ? 'التحويلات' : 'التحويلات الداخلية']], view, 'inv-wallet-view', '');
  if (view === 'wallets') {
    const card = w => { const b = w.wallet || {}, cur = st.wallets.currency; return phoneRow(st, w.user_id, {title: w.user_name || '—', tag: w.user_role ? `<small>${E(ROLES[w.user_role] || w.user_role)}</small>` : '',
      lines: [`أصل نشط ${N(b.active_principal)} · أصل مسترد ${N(b.recovered_principal)}`, `ربح محقق ${N(b.realized_profit)} · محجوز ${N(b.held)}`],
      amount: amount(b.available, cur), side: 'المتاح' + (Number(b.pending_deposit_count) ? ` · إيداع معلّق ${N(b.pending_deposits)}` : '')}, 'inv-statement'); };
    const row = w => { const b = w.wallet || {}, cur = st.wallets.currency; return `<tr${st.changed === w.user_id ? ' class="is-changed"' : ''}>${cell('صاحبة المحفظة', person(w) + (w.user_role ? `<small>${E(ROLES[w.user_role] || w.user_role)}</small>` : ''))}
      ${cell('متاح', amount(b.available, cur), 'inv-end')}${cell('محجوز', amount(b.held, cur), 'inv-end')}${cell('أصل نشط', amount(b.active_principal, cur), 'inv-end')}
      ${cell('أصل مسترد', amount(b.recovered_principal, cur), 'inv-end')}${cell('ربح محقق', amount(b.realized_profit, cur), 'inv-end')}
      ${cell('إيداعات معلّقة', Number(b.pending_deposit_count) ? `${amount(b.pending_deposits, cur)}<small>${counted(b.pending_deposit_count, 'طلب')}</small>` : '<span class="inv-none">—</span>', 'inv-end')}
      ${cell('', act('الكشف', 'inv-statement', w.user_id, 'secondary'))}</tr>`; };
    return panel('أرصدة محافظ الاستثمار', 'خمسة أرقام منفصلة لكل محفظة. المتاح وحده يموّل مشاركة أو يُحوَّل.', onPhone() ? search('wallets', f.q, 'البحث بالاسم أو الموبايل…') + switcher : switcher + search('wallets', f.q, 'البحث بالاسم أو الموبايل…'),
      frame('wallets', l, ['صاحبة المحفظة', 'متاح', 'محجوز', 'أصل نشط', 'أصل مسترد', 'ربح محقق', 'إيداعات معلّقة', ''], row, ['لا محافظ بعد', 'تظهر المحفظة عند أول حركة لصاحبتها.', 'wallet'], card));
  }
  const way = {to_invest: ['إلى محفظة الاستثمار', 'green'], to_wallet: ['إلى الرصيد المالي', 'blue']};
  const move = m => m ? `<span class="inv-move"><bdi>${N(m.before)}</bdi>${icon('arrow-left')}<bdi>${N(m.after)}</bdi></span>` : '<span class="inv-none">—</span>';
  const row = t => `<tr>${cell('التحويل', `${code(t.reference)}<small>${date(t.at)}</small>`)}${cell('صاحبة الحساب', person(t))}${cell('الاتجاه', pill(way, t.direction))}${cell('المبلغ', amount(t.amount, t.currency), 'inv-end')}
    ${cell('الرصيد المالي', move(t.financial), 'inv-end')}${cell('محفظة الاستثمار', move(t.investment), 'inv-end')}</tr>`;
  const line = (label, m) => m ? {html: `${label} ${move(m)}`} : null;
  const card = t => phoneRow(st, null, {title: t.user_name || '—', tag: pill(way, t.direction), lines: [{html: `${ref(t.reference)} · ${date(t.at)}`}, line('المالي', t.financial), line('الاستثمار', t.investment)], amount: amount(t.amount, t.currency)});
  const direction = select('transfers', 'direction', 'اتجاه التحويل', [['', 'كل الاتجاهات'], ['to_invest', 'إلى محفظة الاستثمار'], ['to_wallet', 'إلى الرصيد المالي']], f.direction), find = search('transfers', f.q, 'البحث بالمرجع أو الاسم…');
  return panel('التحويلات الداخلية', 'قيدان مرتبطان في عملية واحدة: لا يُنشأ مال ولا يختفي.', onPhone() ? toolbar('transfers', l, find, direction) + switcher : switcher + direction + find,
    frame('transfers', l, ['التحويل', 'صاحبة الحساب', 'الاتجاه', 'المبلغ', 'الرصيد المالي', 'محفظة الاستثمار'], row, ['لا تحويلات بعد', 'يظهر هنا كل تحويل بين الرصيد المالي ومحفظة الاستثمار.', 'arrows-clockwise'], card));
}
// `brief` (lists): the bar and one line; the four counts are read out and shown in full in the details sheet.
export function progress(p = {}, brief = false) {
  const parts = [['waiting', 'بانتظار البيع'], ['reserved', 'محجوز لطلب'], ['awaiting_settlement', 'بانتظار التسوية'], ['settled', 'مسوّى']];
  const total = parts.reduce((sum, [k]) => sum + (Number(p[k]) || 0), 0);
  if (brief) return `<div class="inv-progress brief" role="img" aria-label="${E(parts.map(([k, l]) => l + ' ' + (p[k] == null ? '—' : N(p[k]))).join('، '))}"><div class="inv-progress-bar">${total ? parts.map(([k]) => Number(p[k]) ? `<i class="${k}" style="flex-grow:${Number(p[k])}"></i>` : '').join('') : ''}</div>
   <small>مسوّى ${count(p.settled)} من <bdi>${N(total)}</bdi></small></div>`;
  return `<div class="inv-progress" role="img" aria-label="${E(parts.map(([k, l]) => l + ' ' + (p[k] == null ? '—' : N(p[k]))).join('، '))}"><div class="inv-progress-bar">${total ? parts.map(([k]) => Number(p[k]) ? `<i class="${k}" style="flex-grow:${Number(p[k])}"></i>` : '').join('') : ''}</div>
   <small>${parts.map(([k, l]) => `<span class="${k}">${E(l)} ${count(p[k])}</span>`).join('')}</small></div>`;
}
function positions(st) {
  const l = st.positions, f = l.filters;
  const tools = toolbar('positions', l, search('positions', f.q, 'البحث بالمرجع أو الاسم أو المنتج…'),
    segment('نوع المشاركة', [['', 'كل الأنواع'], ...Object.entries(MODELS)], f.model, 'inv-filter', 'positions:model:'),
    select('positions', 'status', 'حالة المشاركة', [['', 'كل الحالات'], ['open', 'المفتوحة'], ['done', 'المنتهية'], ...states(POSITION_STATES)], f.status));
  const units = p => p.model === 'collective' ? `<bdi>${N(p.shares)}</bdi> من ${counted(p.shares_total, 'حصة', '', { after: true })}` : counted(p.pieces, 'قطعة');
  const card = p => phoneRow(st, p.id, {title: p.product?.name || p.campaign?.title || '—', tag: pill(POSITION_STATES, p.status, p.status_label),
    lines: [{html: `${ref(p.reference)} · ${units(p)} · ${E(p.user_name || '—')}`, short: true}, `أصل مسترد ${N(p.recovered_principal)} · ربح محقق ${N(p.realized_profit)}`],
    amount: amount(p.principal, p.currency), side: 'الأصل'}, 'inv-position');
  const row = p => `<tr${st.changed === p.id ? ' class="is-changed"' : ''}>${cell('المشاركة', `${code(p.reference)}<small>${E(MODELS[p.model] || p.model || '')}</small>`)}${cell('المستثمِرة', person(p))}${cell('المنتج', `<b class="inv-wrap">${E(p.product?.name || p.campaign?.title || '—')}</b><small>${units(p)}</small>`)}
    ${cell('التقدم', progress(p.progress, true))}
    ${cell('المبالغ', `<dl class="inv-lines"><div><dt>الأصل</dt><dd>${amount(p.principal, p.currency)}</dd></div><div><dt>أصل مسترد</dt><dd>${amount(p.recovered_principal, p.currency)}</dd></div><div><dt>ربح محقق</dt><dd>${amount(p.realized_profit, p.currency)}</dd></div></dl>`)}
    ${cell('الحالة', pill(POSITION_STATES, p.status, p.status_label))}${cell('', act('التفاصيل', 'inv-position', p.id))}</tr>`;
  return panel('المشاركات', 'كل مشاركة تحتفظ بشروطها التي تأكدت بها، ولا تغيّرها نسخة لاحقة.', tools,
    frame('positions', l, ['المشاركة', 'المستثمِرة', 'المنتج', 'التقدم', 'المبالغ', 'الحالة', ''], row, ['لا مشاركات بعد', 'تظهر المشاركة هنا عند تأكيدها من التطبيق.', 'plant'], card));
}
export const share = (done, total) => { const r = Number(total) > 0 ? Math.max(0, Math.min(1, Number(done) / Number(total))) : 0; return `<div class="inv-share"><div class="inv-share-bar"><i style="transform:scaleX(${r})"></i></div><small><bdi>${N(done)}</bdi> من <bdi>${N(total)}</bdi></small></div>`; };
function campaigns(st) {
  const l = st.campaigns, f = l.filters;
  const tools = toolbar('campaigns', l, search('campaigns', f.q, 'البحث بالعنوان أو المرجع…'), select('campaigns', 'status', 'حالة الفرصة', [['', 'كل الحالات'], ...states(CAMPAIGN_STATES)], f.status));
  const card = c => phoneRow(st, c.id, {title: c.title || '—', tag: pill(CAMPAIGN_STATES, c.status, c.status_label),
    lines: [{html: `${ref(c.reference)} · ${counted(c.batch_qty, 'قطعة')}`}, {html: `الحصص المكتتبة <bdi>${N(c.subscribed_shares)}</bdi> من <bdi>${N(c.shares_total)}</bdi>${c.closes_at ? ` · يغلق ${date(c.closes_at)}` : ''}`}], amount: amount(c.share_price, c.currency), side: 'للحصة'}, 'inv-campaign');
  const row = c => `<tr${st.changed === c.id ? ' class="is-changed"' : ''}>${cell('الفرصة', `<b>${E(c.title || '—')}</b><small>${code(c.reference)} · ${E(c.product?.name || '')}</small>`)}${cell('الحالة', pill(CAMPAIGN_STATES, c.status, c.status_label))}
    ${cell('الحصص المكتتبة', share(c.subscribed_shares, c.shares_total))}${cell('سعر الحصة', amount(c.share_price, c.currency), 'inv-end')}${cell('الدفعة', counted(c.batch_qty, 'قطعة'))}
    ${cell('يغلق الاكتتاب', date(c.closes_at))}${cell('', act(c.status === 'draft' ? 'تحرير' : 'فتح', 'inv-campaign', c.id, 'secondary'))}</tr>`;
  return panel('الفرص الجماعية', 'دفعة واحدة تُقسَّم حصصًا. لا تُفعَّل قبل اكتمال كل الحصص.', tools,
    frame('campaigns', l, ['الفرصة', 'الحالة', 'الحصص المكتتبة', 'سعر الحصة', 'الدفعة', 'يغلق الاكتتاب', ''], row, ['لا فرص بعد', 'تبدأ الفرصة مسودة، وتُراجع أرقامها، ثم يُفتح الاكتتاب حين تجهز.', 'users-three'], card),
    button('فرصة جديدة', 'inv-campaign-new', '', 'primary', 'plus'));
}
function baskets(st) {
  const l = st.baskets, on = Boolean(st.settings?.baskets_enabled ?? l.enabled);
  // The basket JSON has no currency of its own: its items carry it, then the list page.
  const cur = b => b.items?.find(i => i.currency)?.currency || l.currency || st.settings?.currency;
  const card = b => `<article class="inv-basket${st.changed === b.id ? ' is-changed' : ''}"><header><div><h3>${E(b.title || '—')}</h3>${b.note ? `<p>${E(b.note)}</p>` : ''}</div>${pill(BASKET_STATES, b.status)}</header>
    <ul>${(b.items || []).map(i => `<li><span>${E(i.product?.name || '—')}</span><span>${counted(i.pieces, 'قطعة')} × ${amount(i.unit_cost, i.currency || cur(b))}</span>${i.allowed === false && i.reason ? `<small class="inv-flag">${icon('warning-circle')}${E(i.reason)}</small>` : ''}</li>`).join('')}</ul>
    <dl class="inv-facts compact"><div><dt>أصل السلة</dt><dd>${amount(b.principal, cur(b))}</dd></div><div><dt>الربح الثابت عند اكتمال البيع</dt><dd>${amount(b.profit_at_completion, cur(b))}</dd></div></dl>
    ${b.available === false && b.reason ? note(b.reason, 'warn') : ''}<footer>${act('تحرير السلة', 'inv-basket', b.id, 'secondary')}</footer></article>`;
  const body = l.error && !l.loaded ? errorBlock(l.error) : !l.loaded ? skeleton(3)
    : l.rows.length ? `<div class="inv-basket-grid${l.loading ? ' is-refreshing' : ''}${l.arrive ? ' is-arriving' : ''}">${l.rows.map(card).join('')}</div>` : noRows({off: on ? '' : 'لا تظهر السلال في التطبيق قبل تفعيلها من إعدادات الاستثمار.', on: act('الإعدادات', 'inv-tab', 'settings', 'primary', 'sliders-horizontal'), title: 'لا سلال بعد', text: 'السلة مجموعة من منتجين أو ثلاثة بقطع كاملة، تُموَّل كلها أو لا شيء.', icon: 'stack'});
  return panel('السلال', 'امتداد اختياري، مغلق افتراضيًا. لا يظهر في التطبيق إلا بعد تفعيله من الإعدادات.', '',
    note(on ? 'ميزة السلال مفعّلة: السلال «المفعّلة» فقط تُعرض للتمويل، و«المعاينة» تُعرض بلا تمويل.' : 'ميزة السلال مغلقة الآن. يمكنك تجهيز السلال هنا، ولن تظهر لأحد قبل تفعيل الميزة.', on ? '' : 'calm', on ? 'check-circle' : 'shield-check') + body,
    button('سلة جديدة', 'inv-basket-new', '', 'primary', 'plus'));
}
function sales(st) {
  const l = st.sales, f = l.filters;
  const tools = toolbar('sales', l, search('sales', f.q, 'البحث برقم الطلب أو المنتج أو البائعة…'), select('sales', 'attribution', 'نسبة البيع', [['', 'كل النِّسب'], ...states(ATTRIBUTIONS)], f.attribution),
    select('sales', 'state', 'حالة البيع', [['', 'كل الحالات'], ...states(SALE_STATES)], f.state), select('sales', 'link_status', 'حالة الربط', [['', 'كل الروابط'], ...states(LINK_STATES)], f.link_status));
  const card = s => phoneRow(st, s.order_item_id, {title: s.product?.name || '—', tag: pill(SALE_STATES, s.state), lines: [{html: `<bdi class="inv-code">#${E(s.order_no)}</bdi> · ${counted(s.qty, 'قطعة')} · ${date(s.order_created_at)}`}, {short: s.seller_name || 'بلا بائعة'}],
    side: `مربوط <bdi>${N(s.linked)}</bdi> · غير مربوط <bdi>${N(s.unlinked)}</bdi>`, flags: pill(ATTRIBUTIONS, s.attribution)}, 'inv-sale');
  const row = s => `<tr${st.changed === s.order_item_id ? ' class="is-changed"' : ''}>${cell('الطلب', `<bdi class="inv-code">#${E(s.order_no)}</bdi><small>${date(s.order_created_at)}</small>`)}${cell('المنتج', `<b>${E(s.product?.name || '—')}</b><small>${counted(s.qty, 'قطعة')}</small>`)}
    ${cell('البائعة', s.seller_name ? `<b>${E(s.seller_name)}</b><small>${E(ROLES[s.seller_role] || '')}${s.supervisor_name ? ' · مشرفتها ' + E(s.supervisor_name) : ''}</small>` : '<span class="inv-none">بلا بائعة</span>')}
    ${cell('النسبة', pill(ATTRIBUTIONS, s.attribution) + (s.team_at_correction ? '<small>بفريق اليوم لا وقت الطلب</small>' : ''))}${cell('الحالة', pill(SALE_STATES, s.state) + (s.void_reason ? `<small>${E(VOID_REASONS[s.void_reason] || s.void_reason)}</small>` : ''))}${cell('الربط', `مربوط <bdi>${N(s.linked)}</bdi> · غير مربوط <bdi>${N(s.unlinked)}</bdi>${(s.skipped || []).length ? `<small>تجاوز ${counted(s.skipped.length, 'مشاركة', '', { after: true })}</small>` : ''}`)}
    ${cell('', act(s.attribution === 'review' ? 'مراجعة النسبة' : 'التفاصيل', 'inv-sale', s.order_item_id, s.attribution === 'review' ? 'secondary' : 'text'))}</tr>`;
  return panel('المبيعات كما يراها محرك الاستثمار', 'لكل بند: لمن نُسب، وبأي مشاركة رُبط، ولماذا تجاوز غيرها.', tools,
    frame('sales', l, ['الطلب', 'المنتج', 'البائعة', 'النسبة', 'الحالة', 'الربط', ''], row, ['لا مبيعات بعد', 'تظهر هنا بنود الطلبات لمنتجات عليها مشاركات.', 'package'], card));
}
function coverage(st) {
  const l = st.coverage;
  const row = c => { const short = Number(c.uncovered) > 0, stock = Number(c.stock_in_scope) || 0, funded = Number(c.funded_open) || 0, ratio = stock ? Math.min(1, funded / stock) : funded ? 1 : 0;
    return `<tr${short ? ' class="is-short"' : ''}>${cell('المنتج', `<b>${E(c.name || '—')}</b>${c.enabled === false ? '<small>الاستثمار غير مفعّل</small>' : c.paused ? '<small>مشاركات جديدة موقوفة</small>' : ''}`)}
     ${cell('ممول مفتوح', count(c.funded_open), 'inv-end')}${cell('مخزون في النطاق', count(c.stock_in_scope), 'inv-end')}${cell('محجوز لطلبات', count(c.order_reserved), 'inv-end')}${cell('يقبل تمويلًا', count(c.fundable), 'inv-end')}
     ${cell('التغطية', `<div class="inv-cover${short ? ' short' : ''}"><div class="inv-share-bar"><i style="transform:scaleX(${ratio})"></i></div>${short ? `<span class="inv-flag">${icon('warning-circle')}نقص ${counted(c.uncovered, 'قطعة')}</span>` : '<small>مغطّى</small>'}</div>`)}
     ${cell('', act('شروط المنتج', 'inv-product', c.product_id))}</tr>`; };
  const card = c => phoneRow(st, c.product_id, {title: c.name || '—', tag: Number(c.uncovered) > 0 ? `<span class="inv-flag">${icon('warning-circle')}نقص ${counted(c.uncovered, 'قطعة')}</span>` : badge('مغطّى', 'green'),
    lines: [`ممول مفتوح ${N(c.funded_open)} · مخزون في النطاق ${N(c.stock_in_scope)}`, `محجوز لطلبات ${N(c.order_reserved)} · يقبل تمويلًا ${N(c.fundable)}`],
    side: c.enabled === false ? 'الاستثمار غير مفعّل' : c.paused ? 'مشاركات جديدة موقوفة' : ''}, 'inv-product');
  const body = l.error && !l.loaded ? errorBlock(l.error) : !l.loaded ? skeleton(5)
    : `<div class="inv-list${l.loading ? ' is-refreshing' : ''}${l.arrive ? ' is-arriving' : ''}">${l.rows.length ? onPhone() ? phoneCards(l.rows.map(card)) : table(['المنتج', 'ممول مفتوح', 'مخزون في النطاق', 'محجوز لطلبات', 'يقبل تمويلًا', 'التغطية', ''], l.rows.map(row)) : empty('لا منتجات مموّلة', 'يظهر المنتج هنا عند تفعيل الاستثمار به.', '', '', 'warehouse')}</div>`;
  return panel('تغطية الكميات الممولة', 'بالقطع: الممول المفتوح مقابل المخزون في نطاق المستودعات. النقص لا يُعالَج تلقائيًا، وقراره مفتوح.', '', body);
}
export function previewBlock(p, loading, error) {
  if (error) return `<div class="inv-preview">${note(error, 'warn')}</div>`;
  if (!p) return `<div class="inv-preview">${loading ? skeleton(2) : ''}</div>`;
  const cur = p.currency, rows = p.rows || [];
  return `<div class="inv-preview${loading ? ' is-refreshing' : ''}" aria-busy="${Boolean(loading)}">
   <dl class="inv-facts six"><div><dt>حتى</dt><dd>${date(p.cutoff)}</dd></div><div><dt>روابط تُسوّى</dt><dd>${count(p.links)}</dd></div><div><dt>قطع</dt><dd>${count(p.pieces)}</dd></div><div><dt>مشاركات</dt><dd>${count(p.positions)}</dd></div>
    <div><dt>أصل يُسترد</dt><dd>${amount(p.principal, cur)}</dd></div><div><dt>ربح يتحقق</dt><dd>${amount(p.profit, cur)}</dd></div></dl>
   ${rows.length ? onPhone() ? phoneCards(rows.map(r => phoneCard({title: r.user_name || '—', lines: [{html: `${ref(r.reference)} · ${E(MODELS[r.model] || '')} · ${counted(r.pieces, 'قطعة')}`}], amount: amount(r.principal, cur), side: `أصل يُسترد · ربح ${N(r.profit)}`}))) : table(['المشاركة', 'المستثمِرة', 'قطع', 'أصل يُسترد', 'ربح يتحقق'], rows.map(r => `<tr>${cell('المشاركة', `${code(r.reference)}<small>${E(MODELS[r.model] || '')}</small>`)}${cell('المستثمِرة', `<b>${E(r.user_name || '—')}</b>`)}${cell('قطع', count(r.pieces), 'inv-end')}${cell('أصل يُسترد', amount(r.principal, cur), 'inv-end')}${cell('ربح يتحقق', amount(r.profit, cur), 'inv-end')}</tr>`), 'compact') : '<p class="inv-quiet">لا شيء يُسوّى بهذا النطاق الآن.</p>'}</div>`;
}
function settlements(st) {
  const l = st.settlements, on = Boolean(st.settings?.settlement_enabled), p = l.preview, nothing = p && !Number(p.links);
  const row = r => `<tr${st.changed === r.id ? ' class="is-changed"' : ''}>${cell('التشغيل', `${code(r.reference)}<small>${date(r.at)}</small>`)}${cell('النطاق', `${E(RUN_MODES[r.mode] || r.mode || '—')}<small>حتى ${date(r.cutoff)}</small>`)}${cell('بواسطة', E(r.by || 'النظام'))}
    ${cell('روابط', count(r.links), 'inv-end')}${cell('قطع', count(r.pieces), 'inv-end')}${cell('مشاركات', count(r.positions), 'inv-end')}${cell('أصل مسترد', amount(r.principal), 'inv-end')}${cell('ربح محقق', amount(r.profit), 'inv-end')}</tr>`;
  const card = r => phoneRow(st, null, {title: r.reference || '—', cls: st.changed === r.id ? 'is-changed' : '', tag: `<small>${date(r.at)}</small>`, lines: [`${RUN_MODES[r.mode] || r.mode || '—'} · بواسطة ${r.by || 'النظام'}`, `${counted(r.positions, 'مشاركة')} · ${counted(r.pieces, 'قطعة')} · روابط ${N(r.links)}`],
    amount: amount(r.principal), side: `أصل مسترد · ربح ${N(r.profit)}`});
  return `<section class="panel inv-panel"><header class="inv-panel-head"><div><h2>معاينة التسوية</h2><p>ما الذي سيُصرف لو شُغّلت الآن. المعاينة لا تكتب شيئًا.</p></div>${gate(on, 'صرف التسويات مفعّل', 'صرف التسويات موقوف')}</header>
    ${on ? '' : note('صرف التسويات موقوف من الإعدادات: المهمة اليومية والتشغيل اليدوي لا يكتبان أي صرف حتى يُفعَّل المفتاح. المعاينة تبقى متاحة.', 'calm', 'shield-check')}
    <div class="inv-tools">${segment('نطاق التسوية', Object.entries(RUN_MODES), l.mode, 'inv-settle-mode', '')}<span class="inv-quiet">${l.mode === 'now' ? 'كل ما سُلّم وحُصّل حتى هذه اللحظة.' : 'الأيام التي انتهت بتوقيت دمشق فقط.'}</span></div>
    ${previewBlock(p, l.previewLoading, l.previewError)}
    <footer class="inv-panel-foot"><button type="button" class="button primary" data-action="inv-settle-run"${on && p && !nothing && !l.previewLoading ? '' : ' disabled'}>${icon('check-circle')}<span>تشغيل التسوية الآن</span></button>
     <small>${!on ? 'التشغيل مقفل ما دام الصرف موقوفًا.' : nothing ? 'لا شيء يُصرف بهذا النطاق.' : 'يُطلب تأكيدك قبل الصرف، وكل ربط يُدفع مرة واحدة مهما تكرر التشغيل.'}</small></footer></section>
   ${panel('سجل التسويات', 'كل تشغيل برقمه ومبالغه: الأصل والربح منفصلان.', '', frame('settlements', l, ['التشغيل', 'النطاق', 'بواسطة', 'روابط', 'قطع', 'مشاركات', 'أصل مسترد', 'ربح محقق'], row, ['لا تسويات بعد', 'يظهر هنا كل تشغيل يومي أو يدوي.', 'calendar-blank'], card), '', true)}`;
}
function log(st) {
  const l = st.log, f = l.filters;
  const tools = toolbar('log', l, search('log', f.q, 'البحث بالمرجع أو الاسم أو الملاحظة…'), select('log', 'entity', 'نوع السجل', [['', 'كل الأنواع'], ...Object.entries(LOG_ENTITIES)], f.entity));
  const card = e => phoneRow(st, null, {title: e.label || e.action || '—', tag: `<small>${date(e.at)}</small>`, lines: [{html: `${E(LOG_ENTITIES[e.entity] || e.entity || '—')} · ${ref(e.reference)} · ${E(e.actor_name || ACTORS[e.actor_kind] || '—')}`}, e.note ? {short: e.note} : null]});
  const row = e => `<tr>${cell('الوقت', date(e.at))}${cell('بواسطة', `<b>${E(e.actor_name || ACTORS[e.actor_kind] || '—')}</b>${e.actor_name && ACTORS[e.actor_kind] ? `<small>${E(ACTORS[e.actor_kind])}</small>` : ''}`)}${cell('النوع', E(LOG_ENTITIES[e.entity] || e.entity || '—'))}
    ${cell('الإجراء', `<b>${E(e.label || e.action || '—')}</b>`)}${cell('المرجع', code(e.reference))}${cell('ملاحظة', e.note ? `<span class="inv-wrap">${E(e.note)}</span>` : '<span class="inv-none">—</span>')}</tr>`;
  return panel('سجل التغييرات والإجراءات', 'مَن فعل ماذا ومتى، على الإعدادات والإيداعات والمشاركات والتسويات.', tools,
    frame('log', l, ['الوقت', 'بواسطة', 'النوع', 'الإجراء', 'المرجع', 'ملاحظة'], row, ['لا سجلات بعد', 'يُكتب هنا كل تغيير وكل إجراء إداري.', 'clock-counter-clockwise'], card));
}

// ---- settings --------------------------------------------------------------------------------------------------
const toggle = (key, v, title, text, locked = false) => `<label class="inv-switch${locked ? ' is-locked' : ''}"><input type="checkbox" name="${key}" data-inv-setting${v[key] ? ' checked' : ''}${locked ? ' disabled' : ''}><i aria-hidden="true"></i><span><b>${E(title)}</b><small>${E(text)}</small></span>${locked ? `<em class="inv-lock">${icon('shield-check')}<span>بانتظار قرار المالك</span></em>` : ''}</label>`;
const input = (key, v, label, hint, attrs = '') => `<label class="field"><span>${E(label)}</span><input name="${key}" data-inv-setting value="${E(v[key] ?? '')}" ${attrs}>${hint ? `<small>${E(hint)}</small>` : ''}</label>`;
const money = 'type="number" inputmode="decimal" min="0" step="0.01" dir="ltr"';
// The optional QR image of the Sham Cash account: a private file, shown through a signed link, replaced by a new
// file name (nothing in that bucket is updated or deleted) and adopted only when the settings are saved.
function qrBlock(saved, draft, qr = {}) {
  const changed = 'shamcash_qr_path' in draft, path = changed ? draft.shamcash_qr_path : saved.shamcash_qr_path;
  const state = changed ? (path ? 'رُفعت صورة جديدة. تُعتمد عند حفظ الإعدادات.' : 'ستُزال الصورة عند حفظ الإعدادات.') : path ? 'صورة محفوظة. تظهر لصاحبة الطلب مع وجهة التحويل.' : 'لا توجد صورة. الرمز والاسم يكفيان، والصورة تسهّل التحويل فقط.';
  return `<div class="inv-qr" data-inv-qr>${qr.url && qr.path === path ? `<img src="${E(qr.url)}" alt="صورة رمز QR لحساب شام كاش" width="72" height="72">` : ''}
    <div><b>صورة رمز QR (اختيارية)</b><small data-inv-qr-state>${qr.busy ? 'جارٍ رفع الصورة…' : E(qr.error || state)}</small></div>
    <label class="button secondary"${qr.busy ? ' aria-disabled="true"' : ''}><input type="file" accept="image/jpeg,image/png,image/webp" data-inv-qr-file${qr.busy ? ' disabled' : ''}>${icon(qr.busy ? 'leaf' : 'upload-simple')}<span>${path ? 'استبدال الصورة' : 'رفع صورة'}</span></label>
    ${path && !(qr.url && qr.path === path) ? `<button type="button" class="button text" data-action="inv-qr-show"><span>عرض الصورة</span></button>` : ''}
    ${path || changed ? `<button type="button" class="button text" data-action="inv-qr-clear"><span>${changed ? 'تراجع عن الصورة' : 'إزالة الصورة'}</span></button>` : ''}
    <small class="inv-quiet">JPEG أو PNG أو WebP حتى 5 ميغابايت. ملف خاص يُعرض برابط مؤقت.</small></div>`;
}
function settings(st) {
  const saved = st.settings;
  if (!saved) return st.error ? errorBlock(st.error) : skeleton(6);
  const v = {...saved, ...st.draft}, dirty = Object.keys(st.draft).length > 0, cur = saved.currency || 'ل.س';
  const card = (title, text, body) => `<section class="panel inv-panel inv-setting"><header class="inv-panel-head"><div><h2>${E(title)}</h2>${text ? `<p>${E(text)}</p>` : ''}</div></header><div class="inv-setting-body">${body}</div></section>`;
  return `<form id="inv-settings-form" class="inv-settings" novalidate data-revision="${E(saved.revision)}">
   ${st.settingsNotice ? note(st.settingsNotice, 'warn') : ''}
   ${card('تشغيل القسم', 'المفتاح الرئيسي. إغلاقه يوقف الإيداعات والمشاركات الجديدة فقط.', toggle('enabled', v, 'قسم الاستثمار مفتوح للمستثمِرات', 'يفتح المحفظة والتحويل والإيداع والمشاركات بحسب المفاتيح التالية.') + note('الإغلاق لا يمنع إتمام ما هو في الطريق ولا تصحيحه: اعتماد طلب شام كاش أُرسل قبل الإغلاق، وتصحيح إيداع، وقيد التصحيح الإداري تبقى متاحة.', 'calm', 'shield-check'))}
   ${card('المزايا', 'كل ميزة بمفتاحها. إغلاق ميزة لا يمسّ ما تأكد قبل إغلاقها.',
     toggle('selected_enabled', v, 'استثماري المختار', 'تمويل قطع من منتج بعينه بشروطه.') + toggle('collective_enabled', v, 'الفرص الجماعية', 'الاكتتاب بحصص في دفعة واحدة.')
     + toggle('baskets_enabled', v, 'السلال (امتداد اختياري)', 'منتجان أو ثلاثة يُموَّلون معًا. مغلقة افتراضيًا.') + toggle('transfers_enabled', v, 'التحويل الداخلي', 'بين الرصيد المالي ومحفظة الاستثمار، بلا رسوم.'))}
   ${card('سياسة مبيعات الفريق', 'تخص المشرفة المستثمِرة: هل تُحسب مبيعات فريقها لمشاركتها؟',
     `<div class="inv-choice" role="radiogroup" aria-label="سياسة مبيعات الفريق">${[['exclude', 'استبعاد مبيعات الفريق', 'مبيعات فريق المشرفة لا تُحسب لمشاركتها، وتذهب لأقدم مشاركة مؤهلة أخرى أو لمخزون الشركة.'], ['count', 'احتساب مبيعات الفريق', 'مبيعات فريقها تُحسب لمشاركتها مثل أي بيع مؤهل.']]
       .map(([k, t, d]) => `<label class="inv-radio"><input type="radio" name="team_sales_policy" data-inv-setting value="${k}"${v.team_sales_policy === k ? ' checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>`).join('')}</div>
      ${note('مبيعات المستثمِرة نفسها مستبعدة دائمًا في الحالتين، ولا مفتاح يغيّر ذلك.', 'calm', 'shield-check')}${note('التغيير يخص المشاركات الجديدة فقط. كل مشاركة قائمة تبقى على السياسة التي تأكدت بها، ويستطيع كل منتج أن يحدد سياسته في شروطه.', 'calm', 'file-text')}`)}
   ${card('الإيداع النقدي عبر الكابتن', 'المحفظة وعهدة الكابتن ترتفعان معًا عند تأكيده، مرة واحدة.',
     toggle('cash_deposit_enabled', v, 'قبول طلبات الإيداع النقدي', 'كابتن منطقة صاحبة الطلب يستلم المبلغ ويؤكده.')
     + `<div class="form-grid">${input('cash_deposit_min', v, 'أدنى مبلغ (' + cur + ')', '', money)}${input('cash_deposit_max', v, 'أقصى مبلغ (' + cur + ')', 'يمكن تركه فارغًا لعدم وضع حد أقصى.', money)}</div>`)}
   ${card('قناة شام كاش', 'تحويل خارجي تتحقق منه الإدارة قبل أي إضافة إلى المحفظة.',
     toggle('shamcash_enabled', v, 'قبول طلبات شام كاش', 'يتطلب رمز استلام واسم حساب صالحين.')
     + `<div class="form-grid">${input('shamcash_code', v, 'رمز الاستلام', 'يُعرض لصاحبة الطلب بعد بدء طلبها فقط.', 'dir="ltr" maxlength="160" autocomplete="off"')}${input('shamcash_name', v, 'اسم الحساب المستلم', '', 'maxlength="120" autocomplete="off"')}
       <label class="field wide"><span>تعليمات التحويل</span><textarea name="shamcash_instructions" data-inv-setting maxlength="600" rows="3">${E(v.shamcash_instructions ?? '')}</textarea><small>تظهر مع الوجهة داخل الطلب. لا يُطلب من أحد كلمة سر أو رمز دخول.</small></label>
       ${input('shamcash_min', v, 'أدنى مبلغ (' + cur + ')', '', money)}${input('shamcash_max', v, 'أقصى مبلغ (' + cur + ')', 'يمكن تركه فارغًا لعدم وضع حد أقصى.', money)}</div>
      ${qrBlock(saved, st.draft, st.qr)}
      ${note('إيقاف القناة يمنع بدء طلبات جديدة فقط. الطلبات السابقة تبقى مفتوحة للمراجعة والاعتماد.', 'calm', 'shield-check')}${note('تغيير الرمز أو الاسم لا يغيّر وجهة أي طلب سابق: كل طلب يحفظ نسخة من الوجهة لحظة بدئه.', 'calm', 'file-text')}`)}
   ${card('التسوية اليومية', 'تصرف الأصل والربح عن القطع المسلَّمة والمحصَّلة.',
     toggle('settlement_enabled', v, 'صرف التسويات مفعّل', 'عند الإيقاف تعمل المهمة بلا كتابة أي صرف، والمعاينة تبقى متاحة.')
     + `<dl class="inv-facts compact"><div><dt>المهمة اليومية</dt><dd>${gate(saved.job_scheduled, 'مجدولة', 'غير مجدولة')}</dd></div></dl>`)}
   ${card('قرارات مفتوحة', 'مقفلة هنا حتى يحسمها المالك. قيمها الحالية هي الأكثر تحفظًا.',
     toggle('early_close_enabled', saved, 'الإقفال المبكر لمشاركة فيها قطع غير مباعة', saved.early_close_enabled ? 'مفعّل من الخادم.' : 'مغلق: يُرفض الإقفال ما دامت في المشاركة قطع غير مسوّاة.', true)
     + `<div class="inv-switch is-locked is-static"><span><b>قاعدة تخصيص المبيعات</b><small>${saved.allocation_policy === 'oldest_eligible' || !saved.allocation_policy ? 'أقدم مشاركة مؤهلة (القاعدة الوحيدة المنفَّذة).' : E(saved.allocation_policy)}</small></span><em class="inv-lock">${icon('shield-check')}<span>بانتظار قرار المالك</span></em></div>`)}
   <footer class="inv-savebar${dirty ? ' is-dirty' : ''}" data-inv-savebar><p class="form-error" role="alert" data-inv-error tabindex="-1"></p>
    <span class="inv-savebar-state">${dirty ? 'تغييرات غير محفوظة' : `الإصدار <bdi>${N(saved.revision)}</bdi>${saved.updated_at ? ' · آخر حفظ ' + date(saved.updated_at) : ''}${saved.updated_by ? ' · ' + E(saved.updated_by) : ''}`}</span>
    <button type="button" class="button secondary" data-action="inv-settings-reset"${dirty ? '' : ' disabled'}><span>تراجع</span></button>
    <button type="submit" class="button primary"${dirty ? '' : ' disabled'}><span>حفظ الإعدادات</span></button></footer></form>`;
}

// ---- page ------------------------------------------------------------------------------------------------------
const VIEWS = {overview, deposits, wallets, positions, campaigns, baskets, sales, coverage, settlements, settings, log};
export function investPage(state) {
  const st = state.invest || blankInvest(), tab = VIEWS[st.tab] ? st.tab : 'overview', a = st.overview?.attention || {}, set = st.settings || st.overview?.settings;
  if (st.missing) return `<div class="inv"><section class="panel inv-missing"><span class="inv-missing-mark">${icon('plant')}</span><h2>قسم الاستثمار غير مثبّت على هذا الخادم بعد</h2>
    <p>هذه النسخة من اللوحة أحدث من الخادم. تظهر المحافظ والإيداعات والمشاركات هنا بعد تطبيق تحديث قاعدة البيانات، ولا يُعرض أي رقم قبل ذلك.</p>${button('إعادة الفحص', 'inv-retry', '', 'secondary', 'arrows-clockwise')}</section></div>`;
  const marks = {deposits: (Number(a.shamcash_review) || 0) + (Number(a.cash_pending) || 0), sales: Number(a.sales_review) || 0, coverage: Number(a.uncovered_products) || 0};
  return `<div class="inv" data-inv-tab="${tab}">
   <header class="inv-gates" aria-label="حالة التشغيل">${set ? gate(set.enabled, ...(onPhone() ? ['القسم مفتوح', 'القسم مغلق'] : ['القسم مفتوح للمستثمِرات', 'القسم مغلق أمام المستثمِرات'])) + gate(set.settlement_enabled, ...(onPhone() ? ['الصرف مفعّل', 'الصرف موقوف'] : ['صرف التسويات مفعّل', 'صرف التسويات موقوف'])) : '<span class="inv-gate off is-skeleton"><i></i>جارٍ قراءة حالة التشغيل…</span>'}
    <span class="inv-gates-end">${st.overview?.as_of && (!onPhone() || tab === 'overview') ? `<small>حتى ${date(st.overview.as_of)}</small>` : ''}<button type="button" class="button icon-button${st.loading ? ' is-reading' : ''}" data-action="inv-retry" aria-label="تحديث بيانات الاستثمار" title="تحديث">${icon('arrows-clockwise')}</button></span></header>
   <nav class="inv-nav" aria-label="أقسام مركز الاستثمار"><button type="button" class="inv-nav-arrow start" data-action="inv-strip" data-value="prev" tabindex="-1" aria-hidden="true">${icon('arrow-right')}</button>
    <div class="inv-nav-track" role="tablist" aria-orientation="horizontal">${INVEST_TABS.map(([id, label, i]) => `<button type="button" role="tab" class="inv-tab" id="inv-tab-${id}" aria-selected="${id === tab}" aria-controls="inv-panel" tabindex="${id === tab ? 0 : -1}" data-action="inv-tab" data-value="${id}">${icon(i)}<span>${label}</span>${marks[id] ? `<b class="inv-tab-mark" aria-label="${N(marks[id])} بانتظار إجراء">${N(marks[id])}</b>` : ''}</button>`).join('')}</div>
    <button type="button" class="inv-nav-arrow end" data-action="inv-strip" data-value="next" tabindex="-1" aria-hidden="true">${icon('arrow-left')}</button></nav>
   <div class="inv-body${st.enter === 'tab' ? ' is-entering' : ''}" id="inv-panel" role="tabpanel" aria-labelledby="inv-tab-${tab}">${VIEWS[tab](st)}</div></div>`;
}
