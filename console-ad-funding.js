import { date, escapeHTML as E, matches, money as M, number as N, counted } from './console-model.js';
import { icon,noRows } from './console-views.js';
import { signAdsCreative } from './console-ad-creative.js';
import { createPartnerAccounts } from './console-ad-partner-accounts.js';
import { createPartnerCalculator } from './console-ad-partner-calculator.js';
import { arabicError, serviceError } from './console-errors.js';
import { createLeaveGuard } from './console-feedback.js';
import {resultOf} from './console-results.js';

const TABS = [
  ['campaigns', 'الحملات', 'target'],
  ['pages', 'تفويض الصفحات', 'shield-check'],
  ['settlement', 'التقارير والتسوية', 'wallet'],
  ['support', 'دعم الحملات', 'note-pencil'],
  ['settings', 'الإعدادات', 'sliders-horizontal'],
];
const CAMPAIGN_STATES = {
  draft: ['مسودة', 'gray'], submitted: ['بانتظار المراجعة', 'amber'],
  changes_needed: ['بانتظار تعديل المسوّقة', 'amber'], quoted: ['بانتظار قبول السعر', 'amber'],
  funded: ['محجوزة الميزانية', 'blue'], meta_review: ['قيد مراجعة Meta', 'blue'],
  active: ['نشطة', 'green'], pause_requested: ['إيقاف مطلوب', 'amber'], paused: ['متوقفة مؤقتًا', 'amber'],
  stopped: ['بانتظار التسوية', 'blue'], settled: ['تمت التسوية', 'green'],
  cancelled: ['ملغاة', 'gray'], rejected: ['مرفوضة', 'red'],
};
const PAGE_STATES = {
  pending: ['طلب جديد', 'amber'], awaiting_meta: ['بانتظار موافقة Meta', 'amber'],
  verification: ['قيد التحقق', 'blue'], verified: ['جاهزة للإعلان', 'green'],
  rejected: ['مرفوضة', 'red'], revoked: ['سُحب التفويض', 'red'],
};
const ACCOUNT_STATES = {
  pending: ['بانتظار التحقق', 'amber'], verified: ['تم التحقق', 'green'], failed: ['تعذّر التحقق', 'red'],
};
const EVENTS = {
  draft: 'حُفظت المسودة', submitted: 'أُرسل الطلب', request_changes: 'طُلب تعديل', changes_needed: 'طُلب تعديل',
  reject: 'رُفض الطلب', rejected: 'رُفض الطلب', quote: 'أُرسل عرض سعر', quoted: 'أُرسل عرض سعر',
  automation_approved: 'موافقة التشغيل الآلي', automation_stop: 'طلب إنهاء التشغيل', automation_review: 'مراجعة التشغيل',
  accept_quote: 'قُبل عرض السعر', funded: 'حُجزت الميزانية', meta_review: 'رُبطت حملة Meta',
  activate: 'تأكد التشغيل', active: 'تأكد التشغيل', pause_request: 'طُلب إيقاف مؤقت', pause_requested: 'طُلب إيقاف مؤقت',
  pause_confirm: 'تأكد الإيقاف المؤقت', paused: 'تأكد الإيقاف المؤقت', stop_confirm: 'تأكد انتهاء العرض',
  stopped: 'تأكد انتهاء العرض', report: 'أضيف تقرير', settle: 'اعتمدت التسوية', settled: 'اعتمدت التسوية',
  cancelled: 'أُلغي الطلب', support: 'استفسار المسوّقة', support_request: 'استفسار المسوّقة', support_reply: 'رد الإدارة',
  draft_saved: 'حُفظت المسودة', submitted_funded: 'أُرسل الطلب وحُجز السقف الموافق عليه',
  submitted_awaiting_authorization: 'أُرسل الطلب والحجز بعد اكتمال التفويض', funded_after_authorization: 'حُجز السقف بعد اكتمال التفويض',
  approval_returned: 'أُعيد الطلب لتغيّر الشروط أو التفويض',
};
const OBJECTIVES = [['messages', 'رسائل'], ['traffic', 'زيارات'], ['reach', 'وصول'], ['engagement', 'تفاعل'], ['leads', 'عملاء محتملون'], ['sales', 'مبيعات']];
const PAGE_ICONS = { pending: 'clock-counter-clockwise', awaiting_meta: 'clock-counter-clockwise',
  verification: 'eye', verified: 'check-circle', rejected: 'warning-circle', revoked: 'warning-circle' };
const BADGE_ICONS = { gray: 'file-text', amber: 'clock-counter-clockwise', blue: 'eye', green: 'check-circle', red: 'warning-circle' };
const ACTION_ICONS = {
  page_awaiting_meta: 'arrow-up-right', page_verify: 'shield-check', page_reject: 'warning-circle', page_revoke: 'x',
  request_changes: 'note-pencil', reject: 'x', quote: 'file-text', meta_review: 'target', activate: 'check-circle',
  pause_confirm: 'clock-counter-clockwise', stop_confirm: 'check-circle', report: 'chart-line-up', settle: 'wallet', settle_overrun: 'wallet',
  link_order: 'package', support_reply: 'note-pencil', update_settings: 'sliders-horizontal',
  'add-account': 'plus', 'primary-account': 'check-circle', 'partner-calc': 'sliders-horizontal',
};
const CONFIRMATIONS = {
  automate: 'اعتمدت الحملة للتجهيز. تظهر حالة العرض هنا.', automation_stop: 'سُجّل طلب الإيقاف. ننتظر تأكيد Meta.',
  page_awaiting_meta: 'تم تسجيل طلب التفويض.', page_verify: 'أصبحت الصفحة جاهزة للإعلان.',
  page_reject: 'ثُبّت رفض التفويض.', page_revoke: 'عُطّلت الصفحة في NatureCare.',
  request_changes: 'أُرسل طلب التعديل.', reject: 'ثُبّت رفض الحملة.', quote: 'أُرسل عرض السعر لصاحبة الحملة.',
  meta_review: 'رُبطت الحملة بمعرّف Meta.', activate: 'ثُبّت بدء عرض الإعلان.', pause_confirm: 'ثُبّت الإيقاف المؤقت.',
  stop_confirm: 'ثُبّت انتهاء العرض.', report: 'حُفظ تقرير الحملة.', settle: 'اعتمدت التسوية وصدر الإيصال.',
  settle_overrun: 'اعتمدت المطابقة وسُجّل فرق المصروف على الشركة.',
  link_order: 'رُبط الطلب المسلّم بالحملة.', support_reply: 'أُرسل الرد لصاحبة الحملة.', update_settings: 'حُفظت سياسة التمويل.',
};
const FLOWER = '<img class="ads-flower" src="/console-assets/ads-flower.svg" width="32" height="32" alt="" aria-hidden="true">';
const badge = (label, tone) =>
  `<span class="badge ads-badge ${E(tone)}">${icon(BADGE_ICONS[tone] || 'file-text')}<span>${E(label)}</span></span>`;
const announcement = (message, tone) =>
  `<span class="ads-feedback ${E(tone)}">${icon(tone === 'success' ? 'check-circle' : 'warning-circle')}<span>${E(message)}</span></span>`;
const HELD = new Set(['funded', 'meta_review', 'active', 'pause_requested', 'paused', 'stopped']);
const REPORTABLE = new Set(['active', 'pause_requested', 'paused', 'stopped']);
const SUPPORT_EVENTS = new Set(['support', 'support_request', 'support_reply']);
const list = (value) => Array.isArray(value) ? value : [];
const platform = (key) => ({ facebook: 'فيسبوك', instagram: 'إنستغرام' }[key] || '—');
const objective = (key) => ({ messages: 'استفسارات ورسائل', visits: 'زيارات صفحة العرض', sales: 'طلبات ومبيعات', reach: 'وصول',
  engagement: 'تفاعل', traffic: 'زيارات صفحة العرض', awareness: 'وعي بالمنتج', conversions: 'تحويلات', leads: 'عملاء محتملون' }[key] || key || '—');
const stage = (value, states) => badge(...(states[value] || ['غير متاح', 'gray']));
// A request sent with the owner's approval of the cap that waits for its identity: held once when the identity is ready.
const campaignStage = (c) => c.hold_pending ? badge('بانتظار التفويض · الموافقة محفوظة', 'amber') : stage(c.status, CAMPAIGN_STATES);
const percentOf = (rate) => rate == null ? null : `${N(Math.round(Number(rate) * 10000) / 100)}%`;
const dateOrNone = (value) => value ? date(value) : '—';
const displayed = (value) => value == null || value === '' ? '—' : value;
const currency = (data, campaign) => campaign?.quote?.wallet_currency || data.settings.currency || 'ل.س';
const moneyOrNone = (value, currency) => value == null ? '—' : M(value, currency);
const countOrNone = (value) => value == null ? '—' : N(value);
const relatedPage = (data, campaign) => data.pages.find((page) => page.id === campaign.page_id) || {};
const pageIdentity = (page) => page.label || 'صفحة غير متحقَّق منها';
const longField = (label, value) => `<div class="detail-line ads-detail-long"><dt>${E(label)}</dt><dd>${E(displayed(value))}</dd></div>`;
const textField = (label, value) => `<div class="detail-line"><dt>${E(label)}</dt><dd>${E(displayed(value))}</dd></div>`;
const act = (label, action, options = {}) => {
  const { id = '', style = 'secondary', symbol = '', attrs = '' } = options;
  return `<button type="button" class="button ${E(style)}" data-ads-action="${E(action)}" data-ads-id="${E(id)}" ${attrs}>${symbol ? icon(symbol) : ''}<span>${E(label)}</span></button>`;
};

function safeURL(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
function link(label, value) {
  const url = safeURL(value);
  return url ? `<a href="${E(url)}" target="_blank" rel="noopener noreferrer">${E(label)}</a>` : `<span>${E(displayed(value))}</span>`;
}
function linkField(label, title, value) {
  return `<div class="detail-line"><dt>${E(label)}</dt><dd>${value ? link(title, value) : '—'}</dd></div>`;
}

// Link-only identities still need separate evidence. A discovered Facebook Page
// never needs a person to certify that our own server submitted a request.
const connectedPage = (p) => p.platform === 'facebook' && !!p.meta_discovered_id && !p.simulated;
const openPage = (p) => ['pending', 'verification', 'awaiting_meta'].includes(p.status);
const companyBlocked = (p) => openPage(p) && ['permissions', 'account'].includes(p.access_state);
const needsOperator = (p) => openPage(p) && (p.access_state
  ? ['manual_review', 'assignment', 'ineligible', 'funding'].includes(p.access_state)
  : p.status === 'verification' || (p.status === 'pending' && !connectedPage(p)));
const accessLabels = {
  checking: 'جارٍ التحقق تلقائيًا', pending: 'بانتظار مسؤول الصفحة', retry: 'إعادة تحقق تلقائية',
  unknown: 'نتيجة الإرسال غير مؤكدة', assignment: 'يلزم إسناد الصفحة', funding: 'حملة بانتظار الحجز',
  ineligible: 'مراجعة أهلية الصفحة', manual_review: 'بحاجة لمتابعة', renew: 'بانتظار تفويض المسوّقة',
  permissions: 'صلاحيات الشركة', account: 'حساب الشركة الإعلاني',
};
function pageStage(p) {
  if (connectedPage(p) && openPage(p)) {
    if (Object.hasOwn(accessLabels, p.access_state)) return badge(accessLabels[p.access_state], needsOperator(p) || companyBlocked(p) ? 'amber' : 'blue');
    if (p.status === 'pending') return badge('متصلة · بانتظار التفعيل', 'blue');
  }
  return stage(p.status, PAGE_STATES);
}
function summary(data) {
  const waiting = data.campaigns.filter((c) => c.hold_pending).length;
  const review = data.campaigns.filter((c) => c.status === 'submitted' && !c.hold_pending).length +
    data.pages.filter(needsOperator).length + Number(data.pages.some(companyBlocked));
  const live = data.campaigns.filter((c) => ['active', 'pause_requested'].includes(c.status)).length;
  const amounts = new Map();
  for (const campaign of data.campaigns) {
    if (!HELD.has(campaign.status) || !campaign.quote || campaign.receipt) continue;
    const label = currency(data, campaign);
    amounts.set(label, (amounts.get(label) || 0) + (Number(campaign.quote.total) || 0));
  }
  const held = [...amounts].map(([label, amount]) => M(amount, label)).join(' · ') || M(0, currency(data));
  const closed = data.campaigns.filter((c) => c.status === 'settled').length;
  return [
    ['بانتظار المراجعة', N(review), waiting ? `طلب حملة أو تفويض · ${N(waiting)} بانتظار التفويض` : 'طلب حملة أو تفويض', 'eye'],
    ['نشطة لدى Meta', N(live), 'حملة جارية أو تنتظر تأكيد إيقاف', 'target'],
    ['إجمالي المحجوز', held, 'للحملات قيد المعالجة', 'wallet'],
    ['حملات مسوّاة', N(closed), 'أُغلق حجزها بعد المطابقة', 'check-circle'],
  ].map(([label, amount, hint, symbol]) => `<article class="metric"><div class="metric-top"><span>${E(label)}</span>
    <span class="metric-icon" aria-hidden="true">${icon(symbol)}</span></div>
    <strong><bdi>${E(amount)}</bdi></strong><small>${E(hint)}</small></article>`).join('');
}
function empty(title, cue, symbol = 'target') {
  return `<div class="empty ads-empty"><span class="empty-icon">${icon(symbol)}</span><h3>${E(title)}</h3><p>${E(cue)}</p></div>`;
}
function statusStrip(data) {
  return data.enabled ? `<p class="ads-status-line">${badge('استقبال الطلبات مفعّل', 'green')}</p>`
    : `<div class="ads-status-line">${badge('استقبال الطلبات متوقف', 'gray')}<span>تبقى مراجعة الحملات القائمة وإقفال حجوزاتها متاحة حسب الصلاحية.</span></div>`;
}
function campaignRow(c, data) {
  const p = relatedPage(data, c), amount = (value) => M(value, currency(data, c));
  const funding = c.receipt ? `المصروف النهائي ${amount(c.receipt.total)}`
    : HELD.has(c.status) && c.quote ? `محجوز ${amount(c.quote.total)}`
    : c.quote ? `عرض ${amount(c.quote.total)}` : c.budget != null ? `مطلوب ${amount(c.budget)}` : '';
  return `<article class="ads-row"><span class="round-icon ads-row-symbol" aria-hidden="true">${icon('target')}</span>
    <div class="ads-row-copy"><h3>${E(c.title || 'حملة إعلانية')}</h3>
      <p>${E([c.owner_name, p.label || '', platform(p.platform || c.platform)].filter(Boolean).join(' · '))}</p>
      <small>${E(dateOrNone(c.updated_at || c.created_at))}</small>
    </div><div class="ads-row-status">${campaignStage(c)}${funding ? `<strong>${E(funding)}</strong>` : ''}</div>
    ${act('التفاصيل', 'campaign', { id: c.id, attrs: `aria-label="تفاصيل ${E(c.title || 'الحملة')}"` })}</article>`;
}
function pageRow(page) {
  return `<article class="ads-row"><span class="round-icon ads-row-symbol" aria-hidden="true">${icon(PAGE_ICONS[page.status] || 'shield-check')}</span>
    <div class="ads-row-copy"><h3>${E(pageIdentity(page))}</h3>
      <p>${E([page.owner_name, platform(page.platform)].filter(Boolean).join(' · '))}</p>
      <small>${E(dateOrNone(page.updated_at || page.verified_at))}</small>
    </div><div class="ads-row-status">${pageStage(page)}</div>
    ${act('التفاصيل', 'page', { id: page.id, attrs: `aria-label="تفاصيل ${E(pageIdentity(page))}"` })}</article>`;
}
function supportEvents(c) {
  return list(c.events).filter((event) => SUPPORT_EVENTS.has(event.kind));
}
function selectedRows(data, tab, query, filterValue) {
  if (tab === 'pages') {
    return data.pages.filter((p) => (filterValue === 'review' ? needsOperator(p)
      : filterValue === 'company' ? companyBlocked(p) : !filterValue || p.status === filterValue) &&
      matches(query, p.label, p.owner_name, p.meta_discovered_id, p.meta_page_id, p.url, platform(p.platform)));
  }
  return data.campaigns.filter((c) => {
    const page = relatedPage(data, c);
    if (tab === 'settlement' && !HELD.has(c.status) && !c.receipt && !c.report) return false;
    if (tab === 'support' && !supportEvents(c).length) return false;
    return (!filterValue || (filterValue === 'hold_pending' ? c.hold_pending : c.status === filterValue)) &&
      matches(query, c.title, c.owner_name, c.meta_campaign_id, c.id, page.label, platform(page.platform));
  });
}
function queue(data, tab, query, currentFilter, pageLimit = 40) {
  const isPages = tab === 'pages';
  const filtering = currentFilter || query.trim();
  const states = isPages ? { review: ['بحاجة لتدخّل الفريق'], company: ['مشكلة في إعدادات الشركة'], ...PAGE_STATES } : CAMPAIGN_STATES;
  const blocked = isPages ? data.pages.filter(companyBlocked).length : 0;
  const title = { campaigns: 'طلبات الحملات', pages: 'الصفحات الإعلانية', settlement: 'تقارير الحملات والمطابقة', support: 'متابعة الاستفسارات' }[tab];
  const emptyLabel = { campaigns: 'لا حملات بعد', pages: 'لا طلبات تفويض بعد', settlement: 'لا مبالغ قيد المطابقة',
    support: 'لا استفسارات بعد' }[tab];
  const cue = { campaigns: 'ستظهر هنا طلبات المسوّقات والمشرفات للمراجعة والتشغيل.',
    pages: 'عند طلب تفويض صفحة من Plus، يمكن التحقق من هويتها من هنا.',
    settlement: 'يظهر المصروف الموثق وحالة الحجز بعد قبول عرض الحملة.',
    support: 'تظهر هنا المحادثات التي بدأت من صفحة الحملة.' }[tab];
  const rows = selectedRows(data, tab, query, currentFilter);
  const shown = isPages ? rows.slice(0, pageLimit) : rows;
  const notice = blocked ? `<p class="ads-status-line" role="status">${badge('إعدادات الشركة', 'amber')}
    <span>توقّف تفعيل ${counted(blocked, 'صفحة', '', { after: true })}. يلزم مراجعة صلاحيات الشركة وحساب الإعلان في Meta مرة واحدة.</span>
    ${currentFilter === 'company' ? '' : act('عرض الصفحات المتأثرة', 'company-pages')}</p>` : '';
  return `${notice}<section class="panel ads-queue" aria-labelledby="ads-queue-title">
    <div class="panel-head ads-queue-head"><div><h2 id="ads-queue-title">${title}</h2><p data-ads-count${rows.length ? resultOf(rows.length, 'نتيجة') : ''}>${counted(rows.length, 'نتيجة')}</p></div>
      <form class="ads-filter" data-ads-filter><label class="field"><span>بحث</span><input type="search" name="query"
        autocomplete="off" placeholder="الاسم أو رقم المرجع" value="${E(query)}"></label>
      <label class="field"><span>الحالة</span><select name="filter"><option value="">كل الحالات</option>
      ${Object.entries(isPages ? states : { ...states, hold_pending: ['بانتظار التفويض'] }).map(([v, [name]]) => `<option value="${v}"${v === currentFilter ? ' selected' : ''}>${name}</option>`).join('')}</select></label>
      <button type="submit" class="button secondary">${icon('magnifying-glass')} تطبيق الفلاتر</button></form></div>
    <div class="ads-rows">${rows.length ? shown.map((row) => isPages ? pageRow(row) : campaignRow(row, data)).join('')
      : noRows({ filtered: Boolean(filtering), clear: act('مسح البحث والفلاتر', 'clear-filters'), off: !data.enabled && tab === 'campaigns' ? 'استقبال طلبات الحملات متوقف. تظهر الطلبات هنا بعد تفعيله.' : '', title: emptyLabel, text: cue, icon: 'target' })}</div>
    ${shown.length < rows.length ? act('عرض المزيد', 'more-pages') : ''}
    </section>`;
}
function accountCard(account, primary, verifying) {
  const { account_id: id, name, currency, timezone_name: zone, status, error, verified_at: verifiedAt } = account;
  const isPrimary = id === primary;
  const ready = status === 'verified';
  const label = name || 'حساب Meta';
  const action = ready && !isPrimary ? 'primary-account' : 'verify-account';
  const actionLabel = action === 'primary-account' ? 'تعيين كرئيسي' : status === 'pending' ? 'التحقق' : 'إعادة التحقق';
  return `<article class="ads-row ads-account-row" data-ads-account-id="${E(id)}">
    <span class="round-icon ads-row-symbol" aria-hidden="true">${icon('target')}</span>
    <div class="ads-row-copy"><h3>${E(label)}</h3>
      <p><bdi>${E(id)}</bdi>${currency ? ` <span aria-hidden="true">·</span> <bdi>${E(currency)}</bdi>` : ''}
        ${zone ? ` <span aria-hidden="true">·</span> <bdi>${E(zone)}</bdi>` : ''}</p>
      ${verifiedAt ? `<small>آخر تحقّق ${E(dateOrNone(verifiedAt))}</small>` : ''}
      ${error ? `<p class="ads-account-error">${E(error)}</p>` : ''}
    </div>
    <div class="ads-row-status">${isPrimary ? badge('الحساب الرئيسي', 'blue') : ''}
      ${verifying ? badge('جارٍ التحقق', 'blue') : stage(status, ACCOUNT_STATES)}</div>
    ${act(verifying ? 'جارٍ التحقق…' : actionLabel, action, { id, symbol: action === 'primary-account' ? 'check-circle' : 'shield-check',
      attrs: `aria-label="${E(`${actionLabel} ${label} ${id}`)}"${verifying ? ' disabled aria-busy="true"' : ''}` })}
  </article>`;
}
function accountHistory(registered) {
  const accountName = (id) => registered.accounts.find((account) => account.account_id === id)?.name || id;
  return registered.history.length ? `<details class="ads-fold ads-account-history"><summary>سجل تبديل الحساب</summary>
    <ol class="ads-events">${registered.history.map((item) => `<li><strong><bdi>${E(accountName(item.account_id))}</bdi></strong>
      <time>${E(dateOrNone(item.created_at))}</time><p>${E(item.actor_name || 'الإدارة')}${item.previous_account_id ?
        ` <span aria-hidden="true">·</span> الحساب السابق <bdi>${E(accountName(item.previous_account_id))}</bdi>` : ''}</p></li>`).join('')}</ol></details>` : '';
}
function accountsPanel({ registered, failure, waiting, verifying }) {
  const ready = registered && !waiting;
  return `<section class="panel ads-accounts" aria-labelledby="ads-accounts-title">
    <div class="panel-head ads-queue-head"><div><h2 id="ads-accounts-title">الحسابات الإعلانية</h2>
      <p>الحساب الرئيسي يُستخدم لعروض الأسعار الجديدة.</p></div>
      ${ready ? act('إضافة حساب', 'add-account', { style: 'primary', symbol: 'plus' }) : ''}</div>
    ${failure ? `<div class="ads-settings-content"><p class="ads-inline-error" role="alert">${E(failure.message)}</p>
      ${act('إعادة المحاولة', 'reload-accounts', { symbol: 'arrows-clockwise' })}</div>` : ''}
    ${waiting && !registered ? '<div class="ads-settings-content muted" role="status" aria-busy="true">جارٍ تحميل الحسابات الإعلانية…</div>' : ''}
    ${registered?.accounts.length ? `<div class="ads-rows">${registered.accounts.map((account) =>
      accountCard(account, registered.primary_account_id, account.account_id === verifying)).join('')}</div>` :
      ready && !failure ? empty('لا حسابات مضافة', 'يلزم إضافة حساب Meta متاح لـ NatureCare للتحقق من جاهزيته.', 'target') : ''}
    ${registered ? accountHistory(registered) : ''}</section>`;
}
function settingsPanel(data, accounts) {
  const s = data.settings;
  const canEdit = data.can_settings === true || data.can_configure === true;
  return `${canEdit ? accountsPanel(accounts) : ''}<section class="panel ads-settings"><div class="panel-head"><div><h2>سياسة التمويل الإعلاني</h2>
      <p>الحدود المعتمدة للطلبات الجديدة بالدفع من الرصيد المالي.</p></div></div>
    <div class="ads-settings-content"><dl class="detail-grid">
      ${textField('استقبال الطلبات', data.enabled ? 'مفعّل' : 'متوقف')}
      ${textField('الميزانية الدنيا', moneyOrNone(s.min_budget, currency(data)))}
      ${textField('الميزانية العليا', moneyOrNone(s.max_budget, currency(data)))}
      ${textField('المدة القصوى', s.max_duration_days == null ? null : counted(s.max_duration_days, 'يوم'))}
      ${textField('التسعير الفوري', s.pricing?.available ? 'مفعّل' : s.pricing?.reason || 'غير مفعّل')}
      ${textField('رسوم الخدمة', percentOf(s.pricing?.fee_rate))}
      ${textField('الضريبة', percentOf(s.pricing?.tax_rate))}
      ${textField('سعر الصرف المثبت', s.pricing?.fx_rate == null ? null : `1 ${s.pricing.provider_currency} = ${N(s.pricing.fx_rate)} ${currency(data)}`)}
      ${textField('أقل ميزانية يومية', s.pricing?.min_daily_budget == null ? null : `${N(s.pricing.min_daily_budget)} ${s.pricing.provider_currency}`)}
      ${textField('صلاحية الملخص', s.pricing?.quote_minutes == null ? null : counted(s.pricing.quote_minutes, 'دقيقة'))}
      ${textField('الأهداف المتاحة', list(s.objectives).map((key) => OBJECTIVES.find(([k]) => k === key)?.[1] || key).join('، '))}
      ${textField('المزوّد التجريبي', s.simulation ? 'مفعّل (معاينة فقط)' : 'متوقف')}
    </dl>${canEdit ? act('تعديل سياسة التمويل', 'edit-settings', { style: 'primary', symbol: 'sliders-horizontal' })
      : '<p class="muted">تعديل السياسة متاح لمالك النظام.</p>'}</div></section>`;
}

function detailBlock(title, content) {
  return `<section class="ads-detail-block"><h3>${E(title)}</h3>${content}</section>`;
}
function details(fields) {
  return `<dl class="detail-grid">${fields.join('')}</dl>`;
}
function actionsMarkup(actions, id) {
  return actions.length ? `<div class="ads-detail-actions">${actions.map(([key, label, style]) =>
    act(label, key, { id, style, symbol: ACTION_ICONS[key] })).join('')}</div>` : '';
}
function pageDetail(page, data) {
  const actions = [];
  if (data.can_operate && !connectedPage(page) && openPage(page)) actions.push(['page_awaiting_meta', 'توثيق تفويض خارجي', 'secondary']);
  if (data.can_operate && (!page.access_state || needsOperator(page)) && ['awaiting_meta', 'verification'].includes(page.status)) actions.push(['page_verify', 'التحقق من الهوية وتفعيلها', 'primary']);
  if (data.can_operate && ['pending', 'awaiting_meta', 'verification'].includes(page.status)) actions.push(['page_reject', 'رفض التفويض', 'danger']);
  if (data.can_operate && page.status === 'verified') actions.push(['page_revoke', 'سحب التفعيل', 'danger']);
  return `${pageStage(page)}${details([
    textField('صاحبة الصفحة', page.owner_name), textField('المنصة', platform(page.platform)),
    page.meta_page_id || page.meta_discovered_id ? textField('معرّف صفحة Meta', page.meta_page_id || page.meta_discovered_id) : '',
    page.verified_at ? textField('آخر تحقّق', dateOrNone(page.verified_at)) : '',
    linkField('صفحة العرض', 'عرض الصفحة', page.url),
    page.approval_url ? linkField('رابط الموافقة', 'فتح Meta', page.approval_url) : '',
    page.note && (!page.access_state || !openPage(page)) ? longField('الملاحظة', page.note) : '',
  ])}${actionsMarkup(actions, page.id)}`;
}
function campaignActions(c, data) {
  const s = c.status;
  const actions = [];
  const owner = data.can_operate && data.can_finance && data.can_settings;
  if (owner && data.enabled && 'automation' in c && !c.automation && s === 'funded' && !c.meta_campaign_id &&
      c.quote?.auto && !c.quote.funding_partner_id && c.quote.meta_ad_account_id && relatedPage(data, c).status === 'verified' &&
      relatedPage(data, c).platform === 'facebook' && !relatedPage(data, c).simulated && !c.audience?.trim() &&
      (c.creative_type === 'image' || c.post?.meta_post_id && ['reach', 'engagement'].includes(c.objective)) &&
      (c.objective !== 'messages' || (c.objective_details?.message_destination === 'messenger' &&
      !c.objective_details?.welcome_message && !c.objective_details?.quick_replies?.length)) &&
      (c.objective !== 'leads' || c.objective_details?.form_id) && (c.objective !== 'sales' || c.objective_details?.pixel_id)) {
    actions.push(['automate', 'مراجعة وتشغيل الإعلان', 'primary']);
  }
  if (data.can_operate && data.enabled && ['submitted', 'quoted'].includes(s) && !c.hold_pending) {
    actions.push(['quote', s === 'quoted' ? 'استبدال عرض السعر' : 'إصدار عرض السعر', 'primary']);
  }
  if (data.can_operate && ['submitted', 'quoted'].includes(s)) actions.push(['request_changes', 'طلب تعديل', 'secondary']);
  if (data.can_operate && ['submitted', 'quoted', 'funded'].includes(s) && !c.meta_campaign_id) {
    actions.push(['reject', s === 'funded' ? 'رفض الطلب وتحرير الحجز' : 'رفض الطلب', 'danger']);
  }
  if (data.can_operate && data.enabled && ['funded', 'paused'].includes(s) && relatedPage(data, c).status === 'verified') actions.push(['meta_review', 'ربط حملة Meta', 'primary']);
  if (data.can_operate && data.enabled && ['meta_review', 'paused'].includes(s) && relatedPage(data, c).status === 'verified') actions.push(['activate', 'تأكيد التشغيل في Meta', 'primary']);
  if (data.can_operate && s === 'pause_requested') actions.push(['pause_confirm', 'توثيق الإيقاف المؤقت', 'secondary']);
  if (data.can_operate && ['meta_review', 'active', 'pause_requested', 'paused'].includes(s)) actions.push(['stop_confirm', 'توثيق انتهاء العرض', 'secondary']);
  if (data.can_operate && c.tracking_code && ['active', 'stopped', 'settled'].includes(s)) {
    actions.push(['link_order', 'ربط طلب مسلَّم', 'secondary']);
  }
  if (data.can_operate && REPORTABLE.has(s)) actions.push(['report', 'إضافة تقرير Meta', 'secondary']);
  if (s === 'stopped') {
    const overCap = c.report && c.quote && Number(c.report.spent) > Number(c.quote.media_budget);
    if (data.can_finance && !overCap) actions.push(['settle', 'مطابقة المصروف وإقفال الحجز', 'primary']);
    if (data.can_reconcile_overrun && c.quote) actions.push(['settle_overrun', 'مطابقة فرق تتحمّله الشركة', overCap ? 'primary' : 'secondary']);
  }
  // A campaign run on an agency's ad account is reconciled with the agency's invoice in its own calculator and ledger,
  // separately from settling the member's wallet above.
  if (c.quote?.funding_partner_id && ['stopped', 'settled'].includes(s) && (data.can_finance || data.can_settings)) {
    actions.push(['partner-calc', 'حاسبة تمويل الوسيط', 'secondary']);
  }
  if (data.can_operate && supportEvents(c).length) actions.push(['support_reply', 'ردّ على الاستفسار', 'secondary']);
  if (['queued', 'building', 'monitor'].includes(c.automation?.phase)) {
    const keep = actions.filter(([key]) => ['support_reply', 'link_order'].includes(key));
    if (owner && s !== 'stopped' && !c.automation.stop) keep.push(['automation_stop', 'إنهاء الإعلان والتسوية', 'danger']);
    return keep;
  }
  return actions;
}
function creativeField(c) {
  if (typeof c.creative_url !== 'string' || !c.creative_url.startsWith('ads-creatives/')) {
    return linkField('المادة الإعلانية', 'فتح الرابط', c.creative_url);
  }
  return `<div class="detail-line ads-detail-long"><dt>المادة الإعلانية المرفقة</dt><dd>
    ${act('عرض المرفق', 'creative', { id: c.id, symbol: 'eye' })}
    <div data-ads-creative-preview role="status"></div></dd></div>`;
}
function campaignDetail(c, data, view) {
  const page = relatedPage(data, c);
  const q = c.quote, report = c.report, receipt = c.receipt;
  const amount = (value) => M(value, currency(data, c));
  const history = view === 'support' ? supportEvents(c) : list(c.events);
  const eventList = history.length ? `<ol class="ads-events">${history.map((event) =>
    `<li><strong>${E(EVENTS[event.kind] || 'تحديث الحملة')}</strong><time>${E(dateOrNone(event.created_at))}</time>
    ${event.note ? `<p>${E(event.note)}</p>` : ''}</li>`).join('')}</ol>` : '';
  const state = campaignStage(c);
  if (view === 'support') {
    return state + detailBlock('مراسلات الحملة', eventList) +
      (data.can_operate ? actionsMarkup([['support_reply', 'ردّ على الاستفسار', 'primary']], c.id) : '');
  }

  const placements = { feed: 'الموجز', reels: 'ريلز', stories: 'القصص' };
  const identity = details([
    textField('صاحبة الحملة', c.owner_name),
    ...(c.automation ? [textField('المتابعة الآلية', c.automation.issue ? 'بحاجة إلى مراجعة سجل الحملة' :
      c.automation.phase === 'done' ? 'اكتملت التسوية' : c.automation.stop ? 'طلب إنهاء' : c.automation.phase === 'monitor' ? 'متابعة الإنفاق والنتائج' : 'قيد التجهيز')] : []),
    textField('الصفحة المعروضة', pageIdentity(page)), textField('المنصة', platform(page.platform || c.platform)),
    textField('حالة التفويض', PAGE_STATES[page.status]?.[0]), textField('الهدف', objective(c.objective)),
    textField('المنطقة', c.region), textField('الميزانية المطلوبة', moneyOrNone(c.budget, currency(data, c))),
    textField('المدة بالأيام', c.duration_days), textField('موعد البدء المطلوب', dateOrNone(c.start_at)),
    textField('نوع الترويج', c.mode === 'advanced' ? 'متقدّم' : 'سريع'),
    textField('مواضع العرض', list(c.placements).map((value) => placements[value] || value).join('، ')),
    longField('الجمهور', c.audience), linkField('وجهة الإعلان', 'فتح الوجهة', c.destination),
    creativeField(c), textField('مرجع حملة Meta', c.meta_campaign_id),
    longField('العنوان الإعلاني', c.headline), longField('نص الإعلان', c.body),
    ...(c.provider_budget != null ? [textField('ميزانية Meta', `${c.budget_type === 'daily' ? 'يومية' : 'إجمالية'} · ${N(c.provider_budget)}`)] : []),
    ...(c.post ? [longField('المنشور المروّج', `${c.post.caption || ''}${c.post.simulated ? ' (تجريبي)' : ''}`)] : []),
    ...(c.objective_details?.message_destination ? [textField('وجهة الرسائل', { messenger: 'ماسنجر', whatsapp: 'واتساب', instagram_direct: 'رسائل إنستغرام' }[c.objective_details.message_destination])] : []),
    ...(c.objective_details?.welcome_message ? [longField('رسالة الترحيب', c.objective_details.welcome_message)] : []),
  ]);
  const approval = c.approval ? detailBlock(c.hold_pending ? 'موافقة محفوظة · الحجز بعد اكتمال التفويض' : 'موافقة صاحبة الطلب على السقف', details([
    textField('السقف الموافق عليه', amount(c.approval.approved_total)), textField('وقت الموافقة', dateOrNone(c.approval.approved_at)),
    textField('نسخة التسعير', c.approval.pricing_version), textField('سعر الصرف', c.approval.fx_rate),
    textField('عملة Meta', c.approval.provider_currency), textField('بصمة الحقول', c.approval.fields),
  ])) : '';
  const quote = q ? detailBlock(`عرض السعر · نسخة ${N(q.version)}`, details([
    ...(q.meta_ad_account_id ? [textField('حساب Meta المرتبط بالعرض', q.meta_ad_account_id)] : []),
    textField('الإنفاق الإعلاني الأقصى', amount(q.media_budget)), textField('رسوم الخدمة', amount(q.fee)), textField('الضريبة', amount(q.tax)),
    textField('سقف الحجز', amount(q.total)), textField('عملة Meta', q.currency), textField('سعر التحويل المتفق عليه', q.fx_rate),
    textField('صالح حتى', dateOrNone(q.expires_at)), longField('ملاحظة العرض', q.note),
  ])) : '';
  const performance = report ? detailBlock('آخر تقرير من Meta', details([
    textField('الإنفاق الموثّق', amount(report.spent)),
    ...(report.provider_spent == null ? [] : [textField('الإنفاق بعملة Meta', M(report.provider_spent, q?.currency || ''))]),
    textField('مرات الظهور', countOrNone(report.impressions)), textField('النقرات', countOrNone(report.clicks)),
    textField('المحادثات', countOrNone(report.messages)), textField('آخر تحديث', dateOrNone(report.created_at)),
    ...(q && Number(report.spent) > Number(q.media_budget)
      ? [longField('فرق يتطلب مراجعة', 'الإنفاق الموثّق تجاوز حد الإعلان المعتمد. يلزم مراجعة الفاتورة قبل التسوية.')] : []),
    longField('مرجع الإثبات', report.note), linkField('مرفق الإثبات', 'فتح الإثبات', report.evidence_url),
  ])) : '';
  const attribution = c.tracking_code ? detailBlock('الطلبات المرتبطة بالحملة', details([
    textField('رمز التتبّع', c.tracking_code), textField('طلبات مسلَّمة مثبّتة', countOrNone(c.delivered_orders)),
    textField('التكلفة لكل طلب مسلّم', moneyOrNone(c.cost_per_delivered_order, currency(data, c))),
  ])) : '';
  const statement = receipt ? detailBlock('إيصال التسوية', details([
    textField('المحجوز قبل الإقفال', amount(receipt.reserved)), textField('المصروف الإعلاني', amount(receipt.spent)),
    ...(receipt.provider_spent == null ? [] : [textField('الإنفاق بعملة Meta', M(receipt.provider_spent, q?.currency || ''))]),
    ...(Number(receipt.company_covered_amount) > 0 ? [
      textField('إجمالي المصروف الإعلاني الفعلي', amount(receipt.actual_media_spent)),
      textField('فرق تحمّلته NatureCare', amount(receipt.company_covered_amount)),
    ] : []),
    textField('الرسوم', amount(receipt.fee)), textField('الضريبة', amount(receipt.tax)),
    textField('إجمالي المدفوع', amount(receipt.total)), textField('عاد للرّصيد المتاح', amount(receipt.released)),
    textField('تاريخ الإقفال', dateOrNone(receipt.settled_at)), longField('مرجع المطابقة', receipt.note),
    linkField('مرفق التسوية', 'فتح الإثبات', receipt.evidence_url),
  ])) : '';
  const actions = actionsMarkup(campaignActions(c, data), c.id);
  const events = eventList ? `<details class="ads-fold"><summary>سجل الحملة</summary>${eventList}</details>` : '';
  if (view === 'settlement' || c.status === 'settled') {
    return state + statement + performance + quote + attribution + actions +
      `<details class="ads-fold"><summary>هوية الإعلان والخطة</summary>${identity}</details>` + events;
  }
  return state + detailBlock('هوية الإعلان والخطة', identity) + approval + quote + actions + performance + attribution + statement + events;
}

const COMMANDS = {
  automate: ['مراجعة وتشغيل الإعلان', 'ستُنشأ الحملة متوقفة أولًا. بعد مطابقة الهوية والحساب ستبدأ تلقائيًا وقد يترتب عليها إنفاق فعلي. ستُسوّى التكلفة من الحجز الحالي بعد توقف العرض واستقرار التقارير.', 'أوافق على التشغيل والإنفاق'],
  automation_stop: ['إنهاء الإعلان والتسوية', 'سيُطلب إيقاف الحملة نهائيًا. يبقى الحجز حتى تأكيد التوقف ومطابقة المصروف.', 'تأكيد الإنهاء', 'danger'],
  page_awaiting_meta: ['تسجيل طلب التفويض', 'يلزم إرسال طلب الوصول للإعلانات في Meta قبل تسجيله هنا.', 'تسجيل الإرسال'],
  page_verify: ['التحقق من هوية الصفحة', 'يلزم التحقق من اختيار الصفحة في NatureCare Ads قبل تفعيلها.', 'تفعيل الصفحة'],
  page_reject: ['رفض التفويض', 'يظهر السبب لصاحبة الطلب في صفحاتها الإعلانية.', 'رفض التفويض', 'danger'],
  page_revoke: ['تعطيل الصفحة الإعلانية في NatureCare', 'يتعطّل استخدام الصفحة في Plus. يلزم مراجعة صلاحيات الشريك في Meta لإلغائها هناك، والتحقق من توقف أي عرض قائم قبل التسوية.', 'تعطيل الصفحة في Plus', 'danger'],
  request_changes: ['طلب تعديل الحملة', 'يلزم توضيح التعديل المطلوب لصاحبة الحملة لتتمكّن من إرسالها مجددًا.', 'إرسال طلب التعديل'],
  reject: ['رفض الحملة', 'سيظهر السبب في التطبيق بجانب الحملة.', 'رفض الحملة', 'danger'],
  quote: ['عرض السعر', 'يلزم التحقق من هوية الصفحة والمواد والوجهة. النقل إلى مرحلة الحجز يبدأ بموافقة صاحبة الرصيد.', 'إرسال عرض السعر'],
  meta_review: ['ربط الحملة في Meta', 'يلزم إنشاء الحملة في Meta وهي متوقفة وقابلة للربط من دون إنفاق. يلزم مطابقة معرّف الهوية وربط رقم الحملة هنا قبل تشغيلها في Meta.', 'ربط الحملة المتوقفة'],
  activate: ['تأكيد بدء العرض', 'بعد حفظ مرجع الحملة والحجز هنا، يلزم تشغيلها في Meta. يلزم تثبيت هذا الإجراء بعد التحقق من حالة العرض وهوية الصفحة هناك.', 'تأكيد التشغيل'],
  pause_confirm: ['تأكيد الإيقاف المؤقت', 'يلزم تسجيل تأكيد Meta. يبقى الحجز قائمًا إلى حين التسوية.', 'تأكيد الإيقاف'],
  stop_confirm: ['توثيق انتهاء العرض', 'يلزم التحقق من توقف العرض في Meta. تنتقل الحملة إلى المطابقة المالية.', 'تسجيل الانتهاء'],
  report: ['تحديث تقرير الحملة', 'يلزم إدخال البيانات من تقرير Meta وتحديد مرجع التحقق من الإنفاق.', 'حفظ التقرير'],
  settle: ['مطابقة المصروف وإقفال الحجز', 'تُخصم التكلفة الموثّقة، ويعود الفرق من الحجز إلى الرصيد المتاح.', 'اعتماد التسوية'],
  settle_overrun: ['مطابقة المصروف فوق السقف', 'تتحمّل NatureCare الزيادة المثبتة على سقف الإعلان. يُحفظ المصروف الفعلي والإثبات ويُحمّل رصيد المسوّقة القيمة ضمن العرض الذي وافقت عليه.', 'اعتماد المطابقة مع فارق الشركة'],
  support_reply: ['الرد على الاستفسار', 'يصل الرد إلى صاحبة الحملة في تطبيق Plus.', 'إرسال الرد'],
  link_order: ['ربط طلب مسلَّم', 'يتحقق الخادم من تسليم الطلب ومن مطابقته لصاحبة الحملة ورمز التتبع.', 'ربط الطلب'],
  update_settings: ['ضبط سياسة التمويل', 'يحدّد التفعيل استقبال الطلبات الجديدة. تستمر تسوية الطلبات القائمة عند إيقافه.', 'اعتماد السياسة'],
  'add-account': ['إضافة حساب إعلاني', 'يلزم اختيار حساب متاح لـ NatureCare أو إدخال معرّفه من Meta.', 'إضافة وتحقق'],
  'primary-account': ['تعيين الحساب الرئيسي', 'يُستخدم الحساب الجديد لعروض الأسعار الجديدة. تظل العروض السابقة والحملات محفوظة في حساباتها.', 'تأكيد التعيين'],
};

function input(label, name, value = '', opts = {}) {
  const { type = 'text', required = true, min = null, max = null, step = null, pattern = null, size = 300,
    hint = '', readonly = false, direction = type === 'text' ? 'auto' : 'ltr' } = opts;
  return `<label class="field"><span>${E(label)}${required ? '' : ' (اختياري)'}</span>
    <input name="${E(name)}" type="${E(type)}" dir="${direction}" value="${E(value)}"
      ${required ? 'required' : ''}${readonly ? ' readonly' : ''}${min == null ? '' : ` min="${E(min)}"`}${max == null ? '' : ` max="${E(max)}"`}
      ${step == null ? '' : ` step="${E(step)}"`}${pattern ? ` pattern="${E(pattern)}"` : ''}
      maxlength="${E(size)}" autocomplete="off">${hint ? `<small class="muted">${E(hint)}</small>` : ''}</label>`;
}
const quantity = (label, name, value, options = {}) => input(label, name, value, { type: 'number', min: 0, step: 1, ...options });
const cash = (label, name, value, options = {}) => quantity(label, name, value, { step: '0.01', ...options });
const note = (label = 'سبب الإجراء أو مرجع التحقق', name = 'note') =>
  `<label class="field ads-wide-input"><span>${E(label)}</span><textarea rows="3" name="${E(name)}" required maxlength="1000"></textarea></label>`;
function localDate(value) {
  const stamp = new Date(value);
  return new Date(stamp.getTime() - stamp.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function commandBody(action, subject, data) {
  const s = data.settings;
  const q = subject?.quote || {};
  const r = subject?.report || {};
  const title = subject?.title || subject?.label || '';
  const account = s.meta_ad_account;
  const adCurrency = (action === 'quote' ? account?.currency : null) || q.currency || s.meta_currency || '';
  const evidence = input('رابط الإثبات لدى Meta', 'evidence_url', '', { type: 'url', required: false, size: 1024 });
  const held = q.total == null ? '' : `<p class="ads-balance-note">المحجوز لهذه الحملة <strong>${E(M(q.total, currency(data, subject)))}</strong></p>`;
  const proof = note('مرجع التقرير أو الفاتورة');
  const fx = q.requires_provider_spent === true;
  const conversion = fx ? '<div class="ads-wide-input ads-balance-note" aria-live="polite">المصروف بعملة الرصيد <strong data-ads-converted></strong></div>' : '';
  const spendInput = (settlement, overrun = false) => fx
    ? cash(`الإنفاق المثبت بعملة Meta (${q.currency})`, 'provider_spent', r.provider_spent ?? '',
      { step: '0.000001', hint: `سعر التحويل المعتمد ${q.fx_rate}.` })
    : cash(settlement ? 'تكلفة الإعلان المثبتة (بالرصيد المالي)' : 'الإنفاق حتى الآن (بالرصيد المالي)', 'spent', r.spent ?? '',
      { max: settlement && !overrun ? q.media_budget : null });
  const common = {
    automate: () => details([
      textField('الهدف', objective(subject.objective)), textField('الوجهة', subject.destination),
      textField('الصفحة', relatedPage(data, subject).label), textField('الحساب', q.meta_ad_account_id),
      textField('المنطقة', subject.region), textField('المدة بالأيام', N(subject.duration_days)),
      textField('سقف الإنفاق الإجمالي', M(q.media_budget, q.wallet_currency)),
      textField('المحجوز شاملًا الرسوم', M(q.total, q.wallet_currency)),
      textField('نص الإعلان', subject.body || 'بدون نص إضافي'),
    ]) + '<label class="ads-wide-input"><input type="checkbox" name="consent" required> راجعت المادة والهدف والجمهور وأوافق على التشغيل الفعلي ضمن السقف.</label>',
    automation_stop: () => '',
    page_awaiting_meta: () => input('رابط طلب الموافقة في Meta', 'approval_url', '', { type: 'url', required: false, size: 1024 }) +
      note('ملاحظة لصاحبة الصفحة'),
    page_verify: () => input('معرّف الصفحة في Meta', 'meta_page_id', subject.meta_page_id || '', { pattern: '[0-9]+', size: 32, direction: 'ltr' }) +
      input('اسم الصفحة الظاهر في المعاينة', 'label', subject.label || '', { size: 160 }) + note('مرجع التحقق من Meta'),
    quote: () => (account ? `<input type="hidden" name="expected_meta_ad_account_id" value="${E(account.account_id)}">
      <p class="ads-wide-input ads-balance-note">حساب Meta <strong><bdi>${E(account.name || account.account_id)}</bdi></strong></p>`
      : '<input type="hidden" name="expected_meta_ad_account_id" value="">') +
      cash('ميزانية الإعلان (بالرصيد المالي)', 'media_budget', q.media_budget ?? subject.budget ?? '',
      { min: s.min_budget ?? 1, max: s.max_budget }) +
      cash('الرسوم (بالرصيد المالي)', 'fee', q.fee ?? '0') + cash('الضريبة (بالرصيد المالي)', 'tax', q.tax ?? '0') +
      input('عملة حساب Meta', 'currency', adCurrency, { pattern: '[A-Za-z]{3}', size: 3, direction: 'ltr',
        readonly: Boolean(account), hint: account ? '' : 'يلزم إدخال رمز العملة من الفوترة في Meta.' }) +
      input('وحدات الرصيد لكل وحدة من عملة Meta', 'fx_rate', account && adCurrency !== q.currency ? '' : q.fx_rate ?? '1',
        { type: 'number', min: '0.000001', step: 'any' }) +
      input('انتهاء العرض', 'expires_at', localDate(Date.now() + 24 * 60 * 60 * 1000), { type: 'datetime-local', hint: 'يُقرأ هذا الموعد بالتوقيت المحلي لجهازك.' }) +
      '<div class="ads-wide-input ads-balance-note" aria-live="polite">سقف الحجز <strong data-ads-total></strong></div>' + note('ملاحظة لصاحبة الحملة'),
    meta_review: () => input('معرّف حملة Meta', 'meta_campaign_id', subject.meta_campaign_id || '',
      { pattern: '[0-9]+', size: 32, direction: 'ltr' }) +
      input('معرّف الهوية كما يظهر في Meta', 'meta_identity_id', '', { pattern: '[0-9]+', size: 32, direction: 'ltr',
        hint: relatedPage(data, subject).meta_page_id ? `المعرّف المعتمد ${relatedPage(data, subject).meta_page_id}.` : '' }) +
      note('مرجع معاينة الهوية في مواضع العرض'),
    report: () => spendInput(false) + conversion +
      quantity('مرات الظهور', 'impressions', r.impressions ?? '', { required: false }) +
      quantity('النقرات', 'clicks', r.clicks ?? '', { required: false }) +
      quantity('المحادثات', 'messages', r.messages ?? '', { required: false }) + evidence + proof,
    settle: () => `${held}${spendInput(true)}${conversion}
      ${cash('الرسوم المثبتة', 'fee', 0, { max: q.fee })}${cash('الضريبة المثبتة', 'tax', 0, { max: q.tax })}
      ${evidence}${proof}<div class="ads-wide-input ads-balance-note" aria-live="polite">إجمالي الخصم <strong data-ads-total></strong>
      <span> · المتبقي الذي يتحرر <strong data-ads-release></strong></span></div>`,
    settle_overrun: () => `${held}${spendInput(true, true)}${conversion}
      ${cash('الرسوم المثبتة', 'fee', 0, { max: q.fee })}${cash('الضريبة المثبتة', 'tax', 0, { max: q.tax })}
      ${input('رابط إثبات المطابقة', 'evidence_url', '', { type: 'url', size: 1024 })}${proof}
      <div class="ads-wide-input ads-balance-note" aria-live="polite">
        من رصيد المسوّقة <strong data-ads-total></strong>
        <span> · فرق تتحمّله الشركة <strong data-ads-company></strong></span>
        <span> · الرصيد المُحرّر <strong data-ads-release></strong></span>
      </div>
      <label class="ads-toggle ads-wide-input"><input type="checkbox" name="cover_company_variance" required>
        <span>أؤكد تحميل فرق تكلفة الإعلان المثبتة على NatureCare.</span></label>`,
    link_order: () => input('رقم الطلب', 'order_no', '', { pattern: '[0-9]{1,18}', size: 18, direction: 'ltr',
      hint: `رمز التتبع المطلوب في ملاحظات الطلب ${subject.tracking_code}.` }),
    support_reply: () => note('الرد لصاحبة الطلب', 'message'),
    update_settings: () => `<label class="ads-toggle ads-wide-input"><input type="checkbox" name="enabled"${data.enabled ? ' checked' : ''}>
      <span>السماح بطلبات ترويج جديدة</span></label>` +
      cash('الميزانية الدنيا', 'min_budget', s.min_budget ?? '', { min: '0.01' }) +
      cash('الميزانية العليا', 'max_budget', s.max_budget ?? '', { min: '0.01' }) +
      quantity('المدة القصوى بالأيام', 'max_duration_days', s.max_duration_days ?? '', { min: 1, max: 90 }) +
      `<p class="ads-wide-input ads-balance-note">التسعير الفوري: يحسب الخادم السقف من ميزانية Meta وسعر الصرف المثبت والرسوم والضريبة، وتوافق المسوّقة عليه قبل الإرسال. يمكن ترك سعر الصرف فارغًا لإيقافه والعودة لعروض السعر اليدوية.</p>` +
      quantity('رسوم الخدمة %', 'fee_percent', s.pricing?.fee_rate == null ? '' : Math.round(Number(s.pricing.fee_rate) * 10000) / 100, { min: 0, max: 100, step: '0.01' }) +
      quantity('الضريبة %', 'tax_percent', s.pricing?.tax_rate == null ? '' : Math.round(Number(s.pricing.tax_rate) * 10000) / 100, { min: 0, max: 100, step: '0.01' }) +
      input('عملة Meta', 'provider_currency', s.pricing?.provider_currency || 'USD', { pattern: '[A-Za-z]{3}', size: 3, direction: 'ltr' }) +
      cash(`سعر الصرف (${currency(data)} لكل وحدة)`, 'fx_rate', s.pricing?.fx_rate ?? '', { min: '0.000001', step: 'any', required: false }) +
      cash('أقل ميزانية يومية بعملة Meta', 'min_daily_budget', s.pricing?.min_daily_budget ?? 1, { min: '0.01' }) +
      quantity('صلاحية الملخص بالدقائق', 'quote_minutes', s.pricing?.quote_minutes ?? 30, { min: 5, max: 1440 }) +
      `<fieldset class="ads-wide-input ads-objectives"><legend>الأهداف المتاحة للمسوّقات</legend>${OBJECTIVES.map(([key, name]) =>
        `<label class="ads-toggle"><input type="checkbox" name="objective" value="${key}"${list(s.objectives).includes(key) ? ' checked' : ''}><span>${E(name)}</span></label>`).join('')}</fieldset>` +
      `<label class="ads-toggle ads-wide-input"><input type="checkbox" name="simulation"${s.simulation ? ' checked' : ''}>
      <span>المزوّد التجريبي (للمعاينة فقط، لا يصل شيء إلى Meta)</span></label>`,
  };
  return `${title ? `<div class="ads-wide-input ads-subject">${E(title)}</div>` : ''}
    ${['meta_review', 'activate'].includes(action) && q.meta_ad_account_id ?
      `<p class="ads-wide-input ads-balance-note">ربط الحملة بحساب Meta المثبّت على العرض <strong><bdi>${E(q.meta_ad_account_id)}</bdi></strong>.</p>` : ''}
    ${action === 'meta_review' ? `<div class="ads-wide-input ads-balance-note">${link('فتح مدير إعلانات Meta', 'https://adsmanager.facebook.com/')}</div>` : ''}
    ${(common[action] || (() => note()))()}`;
}

const NUMBER_FIELDS = new Set(['provider_spent', 'media_budget', 'fee', 'tax', 'fx_rate', 'spent', 'impressions', 'clicks', 'messages',
  'min_budget', 'max_budget', 'max_duration_days', 'fee_percent', 'tax_percent', 'min_daily_budget', 'quote_minutes']);
const accountId = (value) => String(value || '').trim().replace(/^act_/i, '').replace(/[٠-٩۰-۹]/g, (digit) =>
  String(digit.charCodeAt(0) - (digit <= '٩' ? 0x660 : 0x6f0)));
function formPayload(form, action) {
  const values = new FormData(form), out = {};
  for (const [key, raw] of values) {
    const value = String(raw).trim();
    if (action === 'update_settings' && (key === 'objective' || key === 'simulation')) continue;
    if (key === 'expected_meta_ad_account_id') {
      out[key] = value || null;
      continue;
    }
    if (!value) {
      if (form.elements.namedItem(key)?.required) throw new Error('يلزم إكمال الحقول المطلوبة قبل الحفظ.');
      continue;
    }
    out[key] = NUMBER_FIELDS.has(key) ? Number(value) : value;
  }
  if (out.expires_at) {
    const expiration = new Date(out.expires_at);
    if (!Number.isFinite(expiration.getTime()) || expiration.getTime() <= Date.now()) throw new Error('انتهاء العرض يجب أن يكون في المستقبل.');
    out.expires_at = expiration.toISOString();
  }
  if (out.currency) out.currency = out.currency.toUpperCase();
  if (action === 'settle_overrun') {
    out.cover_company_variance = Boolean(form.elements.cover_company_variance.checked);
    if (!out.cover_company_variance) throw new Error('يلزم تأكيد تحميل الفرق على NatureCare قبل التسوية.');
  }
  if (action === 'update_settings') {
    out.enabled = Boolean(form.elements.enabled.checked);
    if (out.min_budget > out.max_budget) throw new Error('الميزانية العليا يجب ألا تقل عن الميزانية الدنيا.');
    if ('fee_percent' in out || 'tax_percent' in out) {
      const rate = (n) => (Math.round(Number(n ?? 0) * 100) / 10000).toFixed(4);
      if (!(out.fee_percent >= 0 && out.fee_percent <= 100) || !((out.tax_percent ?? 0) >= 0 && (out.tax_percent ?? 0) <= 100)) {
        throw new Error('النسب بين 0 و100.');
      }
      out.fee_rate = rate(out.fee_percent);
      out.tax_rate = rate(out.tax_percent);
      delete out.fee_percent;
      delete out.tax_percent;
    }
    if (form.elements.namedItem('fx_rate')) out.fx_rate = out.fx_rate ? String(out.fx_rate) : null;
    if (out.min_daily_budget != null) out.min_daily_budget = String(out.min_daily_budget);
    if (out.provider_currency) out.provider_currency = out.provider_currency.toUpperCase();
    const objectives = [...form.querySelectorAll('input[name="objective"]:checked')].map((box) => box.value);
    if (form.querySelector('input[name="objective"]')) {
      if (!objectives.length) throw new Error('يلزم اختيار هدف واحد على الأقل.');
      out.objectives = objectives;
    }
    if (form.elements.namedItem('simulation')) out.simulation = Boolean(form.elements.simulation.checked);
  }
  for (const name of ['approval_url', 'evidence_url']) {
    if (out[name] && !safeURL(out[name])) throw new Error('يلزم إدخال رابط آمن يبدأ بـ HTTPS.');
  }
  return out;
}
function checkedWorkspace(value) {
  if (!value || typeof value.enabled !== 'boolean' || !value.settings ||
    !Array.isArray(value.pages) || !Array.isArray(value.campaigns)) throw new Error('تعذّر قراءة بيانات التمويل الإعلاني.');
  return value;
}
function checkedAccounts(value) {
  if (!value || !Array.isArray(value.accounts) || !Array.isArray(value.history)) {
    throw new Error('تعذّر قراءة الحسابات الإعلانية.');
  }
  return value;
}
async function metaAdsRequest(backend, body) {
  const { data, error } = await backend.client.functions.invoke('ads-meta-connect', { body });
  if (error) throw new Error(await serviceError(error, 'تعذّر الاتصال بخدمة Meta. يمكن إعادة المحاولة.'));
  return data;
}
const showError = (element, error) => {
  element.textContent = arabicError(error, 'تعذّر إكمال العملية. يمكن إعادة المحاولة.');
  element.hidden = false;
};
export function createAdFunding({ backend, setBusy = () => {}, leaveGuard = createLeaveGuard(), kept = () => ({}) }) {
  const root = document.createElement('div');
  root.className = 'ads-workspace';
  root.innerHTML = `<header class="club-hero ads-hero"><div class="ads-hero-main"><span class="round-icon ads-hero-icon">${FLOWER}</span>
    <div><h1>التمويل الإعلاني</h1><p>تفويض الصفحات، مراجعة الحملات ومطابقة الرصيد.</p></div></div>
    <div class="club-hero-actions">${act('تحديث', 'reload', { symbol: 'arrows-clockwise' })}</div></header><div data-ads-status role="status" aria-atomic="true"></div>
    <div class="ads-content" data-ads-content></div>`;
  const content = root.querySelector('[data-ads-content]');
  const status = root.querySelector('[data-ads-status]');
  const dialog = document.createElement('dialog');
  dialog.className = 'ads-dialog';
  dialog.setAttribute('data-ads-dialog', '');
  dialog.setAttribute('aria-labelledby', 'ads-dialog-title');
  const viewport = window.visualViewport;
  function fitDialogViewport() {
    if (!dialog.open || !viewport) return;
    dialog.style.setProperty('--ads-visible-height', `${viewport.height}px`);
    const compact = viewport.height < window.innerHeight - 80;
    dialog.toggleAttribute('data-ads-viewport-compact', compact);
    if (compact) dialog.style.setProperty('--ads-visible-top', `${viewport.offsetTop + 8}px`);
    else dialog.style.removeProperty('--ads-visible-top');
  }
  viewport?.addEventListener('resize', fitDialogViewport);
  viewport?.addEventListener('scroll', fitDialogViewport);
  let alive = true, data = null, error = null, loading = null, working = false, focusBack = null;
  let pageLimit = 40;
  let tab = 'campaigns', selected = null, command = null;
  // The pages open at those that wait for the team.
  const firstView = (name) => name === 'pages' && data?.pages?.some(needsOperator) ? 'review' : '';
  let { query, filterValue } = { query: '', filterValue: '', ...kept(tab) };
  let partnerAccounts = null, partnerCalculator = null, settlementView = 'campaigns';
  const partnerFinance = () => data?.can_finance === true || data?.can_settings === true;
  function settlementSwitch() {
    return `<nav class="segmented ap-settlement-switch" aria-label="التقارير والتسوية">${[['campaigns', 'مطابقة الحملات', 'wallet'],
      ['partner', 'حاسبة تمويل الوسيط', 'sliders-horizontal']].map(([id, label, symbol]) => act(label, 'settlement-view',
      { id, style: id === settlementView ? 'selected' : 'plain', symbol, attrs: `aria-pressed="${id === settlementView}"` })).join('')}</nav>`;
  }
  // The agency screens keep their own state; each paint moves the same element back into its slot instead of rebuilding it.
  function mountPartner() {
    const accountsSlot = content.querySelector('[data-ap-slot="accounts"]');
    if (accountsSlot) {
      const fresh = !partnerAccounts;
      partnerAccounts ||= createPartnerAccounts({ backend, leaveGuard });
      accountsSlot.append(partnerAccounts.root);
      if (fresh) void partnerAccounts.reload();
    }
    const calculatorSlot = content.querySelector('[data-ap-slot="calculator"]');
    if (calculatorSlot) {
      const fresh = !partnerCalculator;
      partnerCalculator ||= createPartnerCalculator({ backend, leaveGuard, kept: kept('statements') });
      calculatorSlot.append(partnerCalculator.root);
      if (fresh) void partnerCalculator.reload();
    }
  }
  const accounts = { registered: null, failure: null, waiting: false, verifying: null };
  let accountLoading = null;
  function setStatus(message = '', tone) {
    status.classList.toggle('sr-only', !tone);
    if (tone) status.innerHTML = announcement(message, tone);
    else status.textContent = message;
  }
  function captureFocus() {
    const active = document.activeElement;
    if (!active || !content.contains(active)) return () => {};
    const chooser = active.closest('[data-ads-filter]');
    if (chooser) {
      // Keep draft filters if a slow refresh finishes while the operator is entering them.
      const fields = { query: chooser.elements.query.value, filter: chooser.elements.filter.value };
      const target = active.name || '', start = active.selectionStart, end = active.selectionEnd;
      return () => {
        const form = root.querySelector('[data-ads-filter]');
        if (!form) return;
        form.elements.query.value = fields.query;
        form.elements.filter.value = fields.filter;
        const focus = target ? form.elements.namedItem(target) : form.querySelector('button');
        focus?.focus({ preventScroll: true });
        if (target === 'query' && start != null && end != null) focus.setSelectionRange(start, end);
      };
    }
    const { adsAction: action, adsId: id } = active.dataset || {};
    return () => {
      if (!action) return;
      content.querySelector(`[data-ads-action="${CSS.escape(action)}"][data-ads-id="${CSS.escape(id || '')}"]`)?.focus({ preventScroll: true });
    };
  }
  function paint({ keepFocus = false } = {}) {
    if (!alive) return;
    const restoreFocus = keepFocus ? captureFocus() : () => {};
    if (!data) {
      content.innerHTML = error
        ? `<section class="panel ads-panel-message" role="alert">${empty('تعذّر فتح التمويل الإعلاني', arabicError(error,'يمكن إعادة المحاولة.'), 'warning-circle')}
          ${act('إعادة المحاولة', 'reload', { style: 'primary' })}</section>`
        : `<section class="ads-skeleton-wrap" aria-busy="true" aria-label="جارٍ تحميل التمويل الإعلاني">
          <div class="metrics ads-skeleton" aria-hidden="true">${Array(4).fill('<div class="metric"><i></i><i></i></div>').join('')}</div>
          <div class="panel ads-skeleton-list" aria-hidden="true">${Array(3).fill('<div><i></i><i></i><i></i></div>').join('')}</div>
        </section>`;
      return;
    }
    content.innerHTML = `${statusStrip(data)}<section class="metrics ads-stats" aria-label="ملخص الحملات">${summary(data)}</section>
      <nav class="segmented ads-tabs" aria-label="أقسام التمويل الإعلاني">${TABS.map(([id, label, symbol]) =>
        act(label, 'tab', { id, style: id === tab ? 'selected' : 'plain', symbol,
          attrs: `data-ads-tab="${id}" aria-pressed="${id === tab}"` })).join('')}</nav>
      ${tab === 'settings' ? settingsPanel(data, accounts) + (data.can_settings === true ? '<div class="ap-slot" data-ap-slot="accounts"></div>' : '')
        : tab === 'settlement' && partnerFinance() ? settlementSwitch() + (settlementView === 'partner' ? '<div class="ap-slot" data-ap-slot="calculator"></div>'
          : queue(data, tab, query, filterValue)) : queue(data, tab, query, filterValue, pageLimit)}`;
    mountPartner();
    restoreFocus();
  }
  function rememberAccounts(response) {
    accounts.registered = checkedAccounts(response);
    const primary = accounts.registered.accounts.find((account) => account.account_id === accounts.registered.primary_account_id);
    if (data) data.settings = { ...data.settings, meta_ad_account: primary ?? null };
  }
  function loadAccounts() {
    if (accountLoading) return accountLoading;
    accounts.waiting = true;
    accounts.failure = null;
    paint({ keepFocus: true });
    accountLoading = Promise.resolve().then(() => backend.rpc('ads_admin_accounts'))
      .then(rememberAccounts)
      .catch((failure) => { accounts.failure = failure; })
      .finally(() => {
        accountLoading = null;
        accounts.waiting = false;
        paint({ keepFocus: true });
      });
    return accountLoading;
  }
  function reload() {
    if (!alive || working) return Promise.resolve();
    if (loading) return loading;
    error = null;
    root.setAttribute('aria-busy', 'true');
    const refresh = root.querySelector('[data-ads-action="reload"]');
    refresh.disabled = true;
    refresh.setAttribute('aria-busy', 'true');
    refresh.querySelector('span').textContent = 'جارٍ التحديث';
    if (!data) paint();
    loading = Promise.resolve().then(() => backend.rpc('ads_admin_workspace')).then((value) => {
      if (!alive) return;
      data = checkedWorkspace(value);
      setStatus('عُرضت آخر بيانات الحملات.');
      paint({ keepFocus: true });
      if (partnerAccounts?.root.isConnected) void partnerAccounts.reload();
      if (partnerCalculator?.root.isConnected) void partnerCalculator.reload();
      if (tab === 'settings' && (data.can_settings === true || data.can_configure === true)) void loadAccounts();
    }).catch((failure) => {
      if (!alive) return;
      error = failure;
      if (data) setStatus(`تعذّر التحديث. تُعرض آخر بيانات محمّلة. ${failure?.message || ''}`, 'warning');
      else paint();
    }).finally(() => {
      loading = null;
      if (alive) {
        root.removeAttribute('aria-busy');
        refresh.disabled = false;
        refresh.removeAttribute('aria-busy');
        refresh.querySelector('span').textContent = 'تحديث';
      }
    });
    return loading;
  }
  function activeSubject() {
    if (selected?.type === 'page') return data.pages.find((value) => value.id === selected.id);
    if (selected?.type === 'campaign') return data.campaigns.find((value) => value.id === selected.id);
    return null;
  }
  function showDialog(title, body, { confirmed = '', focusAction = '' } = {}) {
    dialog.innerHTML = `<header class="ads-dialog-head"><h2 id="ads-dialog-title" tabindex="-1">${E(title)}</h2>
      ${act('إغلاق', 'close', { symbol: 'x' })}</header><div class="ads-dialog-body">
      ${confirmed ? `<div role="status" tabindex="-1" data-ads-confirmed>${announcement(confirmed, 'success')}</div>` : ''}${body}</div>`;
    if (!dialog.open) dialog.showModal();
    fitDialogViewport();
    const scroll = dialog.querySelector('.ads-dialog-body');
    scroll.scrollTop = 0;
    const focus = focusAction ? dialog.querySelector(`[data-ads-action="${CSS.escape(focusAction)}"]`) : null;
    if (focus) focus.focus();
    else (dialog.querySelector('[data-ads-confirmed]') || dialog.querySelector('#ads-dialog-title')).focus({ preventScroll: true });
  }
  function renderDetails(options) {
    command = null;
    const subject = activeSubject();
    if (!subject) return dialog.close();
    if (selected.type === 'page') showDialog(pageIdentity(subject), pageDetail(subject, data), options);
    else showDialog(subject.title || 'تفاصيل الحملة', campaignDetail(subject, data, tab), options);
  }
  function returnToDetails() {
    if (!selected) return dialog.close();
    renderDetails({ focusAction: command?.action });
  }
  function accountCommandBody(action, targetAccount) {
    if (action === 'add-account') {
      return `<div class="ads-wide-input" data-ads-account-picker></div>
        ${input('معرّف حساب Meta', 'account_id', '', { size: 34, direction: 'ltr', hint: 'الصقي معرّف الحساب من إعدادات Meta.' })}`;
    }
    const primary = accounts.registered?.accounts.find((account) => account.account_id === accounts.registered.primary_account_id);
    return `<div class="ads-wide-input">${details([
      textField('الحساب الحالي', primary ? `${primary.name || 'حساب Meta'} · ${primary.account_id}` : 'غير معيّن'),
      textField('الحساب الجديد', `${targetAccount.name || 'حساب Meta'} · ${targetAccount.account_id}`),
      textField('عملة الحساب الجديد', targetAccount.currency),
    ])}</div>`;
  }
  async function loadAvailableAccounts() {
    const host = dialog.querySelector('[data-ads-account-picker]');
    if (!host) return;
    host.innerHTML = '<p class="muted" role="status" aria-busy="true">جارٍ جلب الحسابات المتاحة من Meta…</p>';
    try {
      const result = await metaAdsRequest(backend, { action: 'list_accounts' });
      if (!host.isConnected) return;
      if (!Array.isArray(result?.accounts)) throw new Error(result?.message || 'تعذّر جلب قائمة Meta.');
      host.innerHTML = result.accounts.length ? `<label class="field"><span>حساب متاح لدى Meta</span>
        <select name="available_account"${working ? ' disabled' : ''}><option value="">الاختيار من القائمة</option>
        ${result.accounts.map((account) => `<option value="${E(account.account_id)}">${E([
          account.name || 'حساب Meta', account.account_id, account.currency,
        ].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>` :
        '<p class="muted" role="status">لإضافة حساب، يلزم إدخال معرّفه في الحقل أدناه.</p>';
    } catch (failure) {
      if (!host.isConnected) return;
      host.innerHTML = `<div class="ads-account-picker-error">
        <p class="muted" role="status">${E(failure.message)} يمكن إدخال المعرّف.</p>
        ${act('إعادة جلب الحسابات', 'reload-available-accounts', { symbol: 'arrows-clockwise' })}</div>`;
      if (working) host.querySelector('button').disabled = true;
    }
  }
  function openCommand(action, opener, targetAccount = null) {
    const dialogWasOpen = dialog.open;
    if (!dialogWasOpen) focusBack = opener;
    const subject = activeSubject();
    const [title, description, confirm, tone = 'primary'] = COMMANDS[action];
    const accountAction = action === 'add-account' || action === 'primary-account';
    command = { action, reviewedQuote: subject?.quote?.id, requestId: null, fingerprint: null, targetAccount, expectedPrimary: accounts.registered?.primary_account_id ?? null };
    showDialog(title, `<p class="ads-command-note">${E(description)}</p>
      <form data-ads-command="${E(action)}" class="ads-command-form" data-unsaved><div class="ads-command-grid">${accountAction ?
        accountCommandBody(action, targetAccount) : commandBody(action, subject, data)}</div>
      <p class="ads-inline-error" data-ads-form-error role="alert" tabindex="-1" hidden></p>
      <footer class="ads-detail-actions ads-command-actions">${act('رجوع', 'command-back', { symbol: 'arrow-right' })}
        <button type="submit" class="button ${E(tone)}">${icon(ACTION_ICONS[action] || 'check-circle')}
          <span data-ads-submit-label>${E(confirm)}</span></button></footer></form>`);
    paintCost(dialog.querySelector('form'));
    if (action === 'add-account') void loadAvailableAccounts();
  }
  function paintCost(form) {
    if (!form) return;
    const v = (key) => Number(form.elements.namedItem(key)?.value) || 0;
    const subject = activeSubject(), label = currency(data, subject);
    const converted = form.querySelector('[data-ads-converted]');
    const spend = converted ? Math.round((v('provider_spent') * Number(subject?.quote?.fx_rate) + Number.EPSILON) * 100) / 100 : v('spent');
    if (converted) converted.textContent = M(spend, label);
    const variance = form.querySelector('[data-ads-company]');
    const companyCovered = variance ? Math.max(0, spend - Number(subject?.quote?.media_budget ?? 0)) : 0;
    if (variance) variance.textContent = M(companyCovered, label);
    const total = v('media_budget') + spend - companyCovered + v('fee') + v('tax');
    const totalLabel = form.querySelector('[data-ads-total]');
    if (totalLabel) totalLabel.textContent = M(total, label);
    const release = form.querySelector('[data-ads-release]');
    if (release) release.textContent = M(Math.max(0, Number(subject?.quote?.total ?? 0) - total), label);
  }
  async function showCreative(button) {
    const current = activeSubject();
    const host = dialog.querySelector('[data-ads-creative-preview]');
    if (!host || current?.id !== button.dataset.adsId) return;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    host.textContent = 'جارٍ فتح المرفق…';
    try {
      const url = await signAdsCreative(backend, current.creative_url);
      if (!alive || !host.isConnected || activeSubject()?.id !== current.id) return;
      const verified = safeURL(url);
      if (!verified) throw new Error('تعذّر فتح رابط المرفق.');
      if (current.creative_type === 'video' || /\.mp4$/i.test(current.creative_url)) {
        const video = document.createElement('video');
        video.controls = true; video.preload = 'metadata'; video.src = verified;
        host.replaceChildren(video);
      } else {
        const image = document.createElement('img');
        image.src = verified; image.alt = `مادة إعلان ${current.title || ''}`;
        host.replaceChildren(image);
      }
    } catch (failure) {
      if (host.isConnected) host.textContent = failure?.message || 'تعذّر فتح المرفق.';
    } finally {
      if (button.isConnected) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
      }
    }
  }
  async function verifyAccount(id) {
    const result = await metaAdsRequest(backend, { action: 'verify_account', account_id: id });
    if (!result?.verified) throw new Error(result?.message || 'تعذّر التحقق من حساب Meta.');
  }
  async function verifyAccountFromList(id) {
    working = true;
    accounts.verifying = id;
    setBusy(true);
    setStatus('جارٍ التحقق من الحساب في Meta.');
    paint({ keepFocus: true });
    try {
      if (accountLoading) await accountLoading;
      if (!alive) return;
      await verifyAccount(id);
      if (alive) setStatus('تم التحقق من الحساب.', 'success');
    } catch (failure) {
      if (alive) setStatus(failure.message, 'warning');
    } finally {
      if (alive) {
        await loadAccounts();
        accounts.verifying = null;
        paint({ keepFocus: true });
        root.querySelector(`[data-ads-account-id="${CSS.escape(id)}"] button`)?.focus({ preventScroll: true });
        setBusy(false);
      }
      working = false;
    }
  }
  async function saveAccountCommand(action, body) {
    if (accountLoading) await accountLoading;
    if (!alive) return;
    if (action === 'add-account') {
      const id = accountId(body.account_id);
      if (!/^[0-9]{5,30}$/.test(id)) throw new Error('يلزم إدخال معرّف حساب Meta بالأرقام.');
      rememberAccounts(await backend.rpc('ads_admin_account_action', { p_action: 'add', p_account_id: id }));
      try {
        await verifyAccount(id);
        if (alive) setStatus('أُضيف الحساب وتم التحقق منه. يمكن تعيينه رئيسيًا.', 'success');
      } catch (failure) {
        if (alive) setStatus(`أُضيف الحساب. ${failure.message}`, 'warning');
      }
    } else {
      const id = command.targetAccount.account_id;
      try {
        await verifyAccount(id);
        if (!alive) return;
        rememberAccounts(await backend.rpc('ads_admin_account_action', {
          p_action: 'set_primary', p_account_id: id, p_expected_primary_id: command.expectedPrimary,
        }));
        if (!alive) return;
        setStatus('تعيّن الحساب الرئيسي لعروض الأسعار الجديدة.', 'success');
      } catch (failure) {
        if (alive) await loadAccounts();
        throw failure;
      }
    }
    if (!alive) return;
    await loadAccounts();
    if (alive) dialog.close();
  }
  function onClick(event) {
    const target = event.target.closest('[data-ads-action]');
    if (!target || working) return;
    const action = target.dataset.adsAction, id = target.dataset.adsId;
    if (action === 'reload') return void reload();
    if (action === 'creative') return void showCreative(target);
    if (action === 'close' || action === 'command-back') {
      return void leaveGuard.ask(dialog).then((yes) => { if (yes) action === 'close' ? dialog.close() : returnToDetails(); });
    }
    if (!data) return;
    if (action === 'reload-accounts') return void loadAccounts();
    if (action === 'reload-available-accounts') return void loadAvailableAccounts();
    if (action === 'verify-account') return void verifyAccountFromList(id);
    if (action === 'add-account' || action === 'primary-account') {
      const account = accounts.registered?.accounts.find((value) => value.account_id === id);
      if (action === 'primary-account' && !account) return;
      selected = null;
      return openCommand(action, target, account);
    }
    if (action === 'settlement-view') {
      settlementView = id;
      paint();
      root.querySelector(`[data-ads-action="settlement-view"][data-ads-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (action === 'partner-calc') {
      dialog.close();
      tab = 'settlement'; settlementView = 'partner'; query = ''; filterValue = '';
      paint();
      void partnerCalculator?.openCampaign(id);
      return;
    }
    if (action === 'more-pages' && tab === 'pages') {
      pageLimit += 40;
      paint();
      root.querySelectorAll('[data-ads-action="page"]')[pageLimit - 40]?.focus();
      return;
    }
    if (action === 'clear-filters') {
      pageLimit = 40; query = ''; filterValue = '';
      paint();
      root.querySelector('[data-ads-filter] input')?.focus({ preventScroll: true });
      return;
    }
    if (action === 'company-pages' && tab === 'pages') {
      pageLimit = 40; query = ''; filterValue = 'company';
      paint();
      root.querySelector('[data-ads-filter] select')?.focus();
      return;
    }
    if (action === 'tab') {
      tab = id;
      pageLimit = 40;
      ({ query, filterValue } = { query: '', filterValue: firstView(tab), ...kept(tab) });
      paint();
      root.querySelector(`[data-ads-tab="${CSS.escape(tab)}"]`)?.focus({ preventScroll: true });
      if (tab === 'settings' && (data.can_settings === true || data.can_configure === true)) void loadAccounts();
    } else if (['page', 'campaign'].includes(action)) {
      selected = { type: action, id }; focusBack = target;
      renderDetails();
    } else if (action === 'edit-settings') {
      selected = null;
      openCommand('update_settings', target);
    } else if (COMMANDS[action] && activeSubject()?.id === id) openCommand(action, target);
  }
  root.addEventListener('click', onClick);
  root.addEventListener('submit', (event) => {
    const form = event.target.closest('[data-ads-filter]');
    if (!form) return;
    event.preventDefault();
    query = form.elements.query.value;
    pageLimit = 40;
    filterValue = form.elements.filter.value;
    paint();
    const rows = selectedRows(data, tab, query, filterValue);
    setStatus(`نتائج الفلاتر ${N(rows.length)}.`);
    root.querySelector('[data-ads-filter] input')?.focus({ preventScroll: true });
  });
  dialog.addEventListener('click', onClick);
  dialog.addEventListener('input', (event) => {
    const form = event.target.closest('[data-ads-command]');
    if (form) paintCost(form);
  });
  dialog.addEventListener('change', ({ target }) => {
    if (target.name === 'available_account' && target.value) target.form.elements.account_id.value = target.value;
  });
  dialog.addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-ads-command]');
    if (!form || working || !command) return;
    event.preventDefault();
    const errorBox = form.querySelector('[data-ads-form-error]');
    const submit = form.querySelector('button[type="submit"]');
    let body;
    try {
      if (command.action === 'automate' && !form.elements.namedItem('consent')?.checked) {
        throw new Error('يلزم مراجعة تفاصيل الإعلان وتأكيد الموافقة على التشغيل.');
      }
      body = formPayload(form, command.action);
      const fingerprint = JSON.stringify(body);
      if (fingerprint !== command.fingerprint) {
        command.fingerprint = fingerprint;
        command.requestId = crypto.randomUUID();
      }
    } catch (failure) {
      showError(errorBox, failure); return errorBox.focus();
    }
    // A refresh begun before this decision must complete before we submit the new state.
    if (loading) await loading;
    if (!alive || !form.isConnected || working) return;
    working = true; setBusy(true); errorBox.hidden = true;
    submit.disabled = true; submit.setAttribute('aria-busy', 'true');
    form.setAttribute('aria-busy', 'true');
    const submitLabel = submit.querySelector('[data-ads-submit-label]'), originalLabel = submitLabel.textContent;
    submitLabel.textContent = 'جارٍ الحفظ…';
    const action = command.action;
    const buttons = [...dialog.querySelectorAll('button[data-ads-action]')];
    buttons.forEach((button) => { button.disabled = true; });
    const addingAccount = action === 'add-account';
    if (addingAccount) form.querySelectorAll('input, select').forEach((field) => { field.disabled = true; });
    try {
      if (addingAccount || action === 'primary-account') {
        submitLabel.textContent = 'جارٍ التحقق…';
        return await saveAccountCommand(action, body);
      }
      const subject = activeSubject();
      if ((action === 'meta_review' || action === 'activate') && subject?.quote?.meta_ad_account_id) {
        submitLabel.textContent = 'جارٍ التحقق في Meta…';
        const verification = await metaAdsRequest(backend, { action: 'verify_launch', campaign_id: subject.id,
          meta_campaign_id: body.meta_campaign_id || subject.meta_campaign_id });
        if (!verification?.verified) throw new Error(verification?.message || 'تعذّر التحقق من الحملة في Meta.');
        if (!alive) return;
        submitLabel.textContent = 'جارٍ الحفظ…';
      }
      let result;
      if (['automate', 'automation_stop'].includes(action)) {
        result = await backend.rpc('campaign_approve', {
          p_campaign: subject.id, p_quote: command.reviewedQuote, p_stop: action === 'automation_stop',
        });
      } else if (command.action === 'link_order') {
        result = await backend.rpc('ads_link_delivered_order', { p_campaign: selected.id, p_order_no: body.order_no });
      } else {
        result = await backend.rpc('ads_admin_action', {
          p_action: command.action, p_id: selected?.id ?? null, p_payload: body, p_request_id: command.requestId,
        });
      }
      if (!alive) return;
      data = checkedWorkspace(result);
      paint();
      const confirmation = CONFIRMATIONS[action] || 'ثُبّت الإجراء في سجل التمويل الإعلاني.';
      if (selected) {
        setStatus();
        renderDetails({ confirmed: confirmation });
      } else {
        setStatus(confirmation, 'success');
        dialog.close();
      }
    } catch (failure) {
      if (action === 'quote' && failure?.message?.startsWith('تغيّر الحساب الإعلاني الرئيسي')) {
        try {
          const latest = checkedWorkspace(await backend.rpc('ads_admin_workspace'));
          if (alive) { data = latest; paint(); }
        } catch {
          // Keep the submitted fields and the original conflict message for retry.
        }
      }
      if (alive) {
        showError(errorBox, failure);
        errorBox.focus();
      }
    } finally {
      working = false;
      if (alive) setBusy(false);
      if (submit.isConnected) {
        submit.disabled = false; submit.removeAttribute('aria-busy'); form.removeAttribute('aria-busy');
        submitLabel.textContent = originalLabel;
        dialog.querySelectorAll('button[data-ads-action]').forEach((button) => { button.disabled = false; });
        if (addingAccount) form.querySelectorAll('input, select').forEach((field) => { field.disabled = false; });
      }
    }
  });
  // Escape steps from a command back to its subject, and closes the details.
  leaveGuard.window(dialog, { busy: () => working, close() { if (command && selected) returnToDetails(); else dialog.close(); } });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    dialog.replaceChildren();
    const prior = focusBack;
    focusBack = null; selected = null; command = null;
    if (!alive) return;
    const original = prior?.isConnected ? prior : prior?.dataset.adsAction && root.querySelector(
      `[data-ads-action="${CSS.escape(prior.dataset.adsAction)}"][data-ads-id="${CSS.escape(prior.dataset.adsId || '')}"]`);
    const accountAction = prior?.dataset.adsId && root.querySelector(`[data-ads-account-id="${CSS.escape(prior.dataset.adsId)}"] button`);
    (original || accountAction || root.querySelector(`[data-ads-tab="${CSS.escape(tab)}"]`) || root.querySelector('button'))?.focus({ preventScroll: true });
  });
  // The filters of its list, for the keeper of every list's filters (console-filters.js).
  const partnerFilters = () => tab === 'settlement' && partnerFinance() && settlementView === 'partner' ? partnerCalculator?.listFilters : null;
  const listFilters = { name: () => partnerFilters()?.name() ?? tab, get: () => partnerFilters()?.get() ?? { query, filterValue },
    first: () => ({ filterValue: firstView(tab) }), show() { if (partnerFilters()) return partnerFilters().show(); pageLimit = 40; paint(); },
    put(next) { if (partnerFilters()) partnerFilters().put(next); else ({ query, filterValue } = { query, filterValue, ...next }); } };
  return {
    listFilters,
    mount(slot) {
      if (root.parentNode !== slot) slot.replaceChildren(root);
      if (!dialog.isConnected) document.body.append(dialog);
      if (!data && !error) {
        paint();
        void reload();
      }
    },
    reload,
    destroy() {
      alive = false;
      partnerAccounts?.destroy(); partnerCalculator?.destroy();
      viewport?.removeEventListener('resize', fitDialogViewport);
      viewport?.removeEventListener('scroll', fitDialogViewport);
      if (dialog.open) dialog.close();
      dialog.remove();
      root.remove();
    },
  };
}
