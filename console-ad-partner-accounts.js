// «التمويل الإعلاني ← الإعدادات ← حسابات الوسطاء»: the owner invites agencies, reviews the ad accounts they linked through
// Meta, approves, rejects, re-checks or suspends them, and switches the account that executes new campaigns. Each change
// runs on the server with its own checks; this panel never reads a Meta token or a key.
import { date, escapeHTML as E, counted } from './console-model.js';
import { icon } from './console-views.js';
import { actions, choosePartner, copyLink, createSheet, inviteFields, invitePayload, inviteResult, list, ownerReady, request, sheetError, tag } from './console-ad-partner-kit.js';
import { serviceError } from './console-errors.js';

const STATES = {
  pending_review: ['بانتظار قرارك', 'amber', 'clock-counter-clockwise'], pending_action: ['ينتظر إجراء الوسيط', 'amber', 'warning-circle'],
  approved: ['معتمد', 'green', 'check-circle'], rejected: ['مرفوض', 'red', 'warning-circle'], suspended: ['معلّق', 'red', 'warning-circle'],
  needs_reverify: ['يحتاج إعادة تحقق', 'amber', 'arrows-clockwise'], revoked: ['أُنهي الربط', 'gray', 'x'],
};
const ACCESS = { advertise: ['صلاحية الإعلان', 'green'], read_only: ['للقراءة فقط', 'amber'], none: ['بلا صلاحية', 'red'] };
const BILLING = { ready: ['وسيلة دفع مفعّلة', 'green'], missing: ['بلا وسيلة دفع', 'red'], unknown: ['الدفع غير ظاهر', 'gray'] };
const META = { 1: 'نشط في Meta', 2: 'معطّل في Meta', 3: 'مبالغ غير مسددة', 7: 'مراجعة مخاطر', 8: 'بانتظار التسوية', 9: 'فترة سماح', 100: 'قيد الإغلاق', 101: 'مغلق' };
const INVITES = { pending: ['بانتظار القبول', 'amber'], accepted: ['قُبلت', 'green'], revoked: ['أُلغيت', 'gray'], replaced: ['استُبدلت', 'gray'], expired: ['انتهت', 'red'] };
const MEMBERS = { active: ['فعّال', 'green'], suspended: ['معلّق', 'red'], revoked: ['أُلغيت عضويته', 'gray'] };
const EVENTS = { linked: 'اختاره الوسيط', checked: 'التحقق من Meta', approve: 'اعتمده المالك', reject: 'رفضه المالك', suspend: 'علّقه المالك',
  release: 'أنهى المالك الربط', execution: 'عُيّن للتنفيذ' };
const VIEWS = [['review', 'تحتاج قرارًا'], ['approved', 'المعتمدة'], ['all', 'كل الحسابات'], ['agencies', 'الجهات والدعوات']];
const FRESH = 15 * 60 * 1000;
const fresh = (a) => a.check_ok && a.checked_at && Date.now() - Date.parse(a.checked_at) < FRESH;

async function invoke(backend, body) {
  const { data, error } = await backend.client.functions.invoke('ads-meta-connect', { body });
  if (error) throw new Error(await serviceError(error, 'تعذّر الاتصال بخدمة Meta. يمكن إعادة المحاولة.'));
  return data;
}

function executionCard(doc) {
  const x = doc.execution || {};
  const account = list(doc.accounts).find((a) => a.id === x.partner_account);
  const name = x.partner_account ? `${x.partner_name || 'وسيط'} · ${account?.name || 'حساب الوسيط'}` : 'حساب NatureCare الداخلي';
  const history = list(doc.execution_history);
  return `<section class="ap-exec" aria-labelledby="ap-exec-title"><div class="ap-exec-main"><span class="round-icon" aria-hidden="true">${icon('target')}</span>
    <div><small id="ap-exec-title">حساب التنفيذ للعروض الجديدة</small><strong>${E(name)}</strong>
      <p class="ap-facts">${x.account_id ? `<bdi dir="ltr">${E(x.account_id)}</bdi>` : 'لم يُحدد حساب داخلي'}${x.currency ? `<span aria-hidden="true">·</span><bdi>${E(x.currency)}</bdi>` : ''}
        <span aria-hidden="true">·</span><span>الإصدار ${E(x.version ?? '—')}</span></p></div></div>
    <button type="button" class="button secondary" data-ap-act="switch">${icon('arrows-clockwise')}<span>تبديل حساب التنفيذ</span></button>
    ${history.length ? `<details class="ads-fold ap-history"><summary>سجل التبديل (${history.length})</summary><ol class="ads-events">${history.map((h) => `<li>
      <strong>الإصدار ${E(h.version)}: <bdi dir="ltr">${E(h.account_id || 'الحساب الداخلي')}</bdi></strong><time>${E(date(h.created_at))}</time>
      <p>${E(h.actor_email || 'المالك')}${h.previous_account_id ? ` · كان <bdi dir="ltr">${E(h.previous_account_id)}</bdi>` : ''}</p></li>`).join('')}</ol></details>` : ''}
    <p class="muted ap-pin-note">العروض والحملات السابقة تبقى على الحساب والعملة المثبّتين فيها عند إنشائها.</p></section>`;
}

function accountCard(a, doc, view) {
  const [label, tone, symbol] = STATES[a.status] || ['غير معروف', 'gray', 'info'];
  const checking = view.checking === a.id;
  const open = list(a.open_campaigns);
  const executing = doc.execution?.partner_account === a.id;
  const buttons = [];
  if (!['rejected', 'revoked'].includes(a.status)) buttons.push(['check', checking ? 'جارٍ التحقق…' : 'التحقق الآن', 'secondary', 'arrows-clockwise', checking]);
  if (['pending_review', 'suspended'].includes(a.status)) buttons.push(['approve', a.status === 'suspended' ? 'رفع التعليق واعتماد' : 'اعتماد', 'primary', 'check-circle', !fresh(a)]);
  if (['pending_review', 'pending_action', 'needs_reverify'].includes(a.status)) buttons.push(['reject', 'رفض', 'secondary', 'x']);
  if (['approved', 'needs_reverify'].includes(a.status)) buttons.push(['suspend', 'تعليق', 'secondary', 'warning-circle']);
  if (!['revoked', 'rejected'].includes(a.status)) buttons.push(['release', 'إنهاء الربط', 'text danger', 'x']);
  return `<article class="ap-card" data-ap-card="${E(a.id)}"><div class="ap-card-head"><span class="round-icon" aria-hidden="true">${icon('target')}</span>
      <div><small>${E(a.partner_name)}</small><h3>${E(a.name)}</h3>
        <p class="ap-facts"><bdi dir="ltr">${E(a.account_id)}</bdi><span aria-hidden="true">·</span><bdi>${E(a.currency)}</bdi><span aria-hidden="true">·</span><span>${E(a.business_name)}</span></p></div></div>
    <div class="ap-tags">${tag(label, tone, symbol)}${executing ? tag('يُنفّذ العروض الجديدة', 'blue', 'target') : ''}${tag(...(ACCESS[a.access] || ACCESS.none))}
      ${tag(...(BILLING[a.billing] || BILLING.unknown))}${tag(META[a.meta_status] || 'حالة Meta غير معروفة', a.meta_status === 1 ? 'green' : 'amber')}
      ${a.simulated ? tag('محاكاة معاينة', 'gray', 'eye') : ''}</div>
    ${a.status_reason ? `<p class="ap-reason">${E(a.status_reason)}</p>` : ''}
    <p class="muted ap-checked">${a.checked_at ? `آخر تحقق ${E(date(a.checked_at))}${fresh(a) ? ' · حديث' : a.check_ok ? ' · قديم، يلزم تحقّق جديد قبل الاعتماد' : ' · لم ينجح'}` : 'لم يُتحقق بعد'}</p>
    ${open.length ? `<details class="ads-fold"><summary>${icon('warning-circle')} حملات مفتوحة على هذا الحساب (${open.length})</summary>
      <ul class="ap-open">${open.map((c) => `<li><span>${E(c.title)}</span><small>${E(c.status)}</small></li>`).join('')}</ul></details>` : ''}
    ${list(a.events).length ? `<details class="ads-fold"><summary>سجل الحساب</summary><ol class="ads-events">${list(a.events).slice(0, 12).map((e) => `<li>
      <strong>${E(EVENTS[e.kind] || e.kind)}</strong><time>${E(date(e.created_at))}</time>${e.note ? `<p>${E(e.note)}</p>` : ''}</li>`).join('')}</ol></details>` : ''}
    <div class="ap-card-actions">${buttons.map(([key, text, style, sym, off]) => `<button type="button" class="button ${style}" data-ap-act="${key}" data-ap-id="${E(a.id)}"
      ${off ? `disabled${key === 'check' ? ' aria-busy="true"' : ` title="الاعتماد يحتاج تحققًا ناجحًا خلال آخر 15 دقيقة"`}` : ''}>${icon(sym)}<span>${E(text)}</span></button>`).join('')}</div>
  </article>`;
}

function agencies(doc) {
  const partners = list(doc.partners);
  if (!partners.length) return `<div class="ap-empty">${icon('users-three')}<p>لا توجد جهات بعد. يلزم البدء بدعوة وسيط تمويل.</p></div>`;
  return `<div class="ap-cards">${partners.map((p) => {
    const members = list(doc.members).filter((m) => m.partner_id === p.id);
    const invites = list(doc.invites).filter((i) => i.partner_id === p.id && ['pending', 'expired'].includes(i.status)).slice(0, 6);
    const accounts = list(doc.accounts).filter((a) => a.partner_id === p.id && a.status !== 'revoked').length;
    return `<article class="ap-card ap-agency"><div class="ap-card-head"><span class="round-icon" aria-hidden="true">${icon('users-three')}</span>
      <div><h3>${E(p.name)}</h3><p class="ap-facts"><span>${counted(accounts, 'حساب')}</span><span aria-hidden="true">·</span><span>${counted(members.length, 'ممثل')}</span></p></div>
      ${tag(p.status === 'active' ? 'فعّالة' : 'معلّقة', p.status === 'active' ? 'green' : 'red')}</div>
      <h4>الممثلون</h4>${members.length ? `<ul class="ap-people">${members.map((m) => `<li><bdi dir="ltr">${E(m.email)}</bdi>${tag(...(MEMBERS[m.status] || MEMBERS.active))}
        <span class="ap-row-actions">${m.status === 'active' ? `<button type="button" class="button text" data-ap-act="suspend_member" data-ap-id="${E(m.user_id)}">تعليق</button>` : ''}
        ${m.status === 'suspended' ? `<button type="button" class="button text" data-ap-act="restore_member" data-ap-id="${E(m.user_id)}">استعادة</button>` : ''}
        ${m.status !== 'revoked' ? `<button type="button" class="button text danger" data-ap-act="revoke_member" data-ap-id="${E(m.user_id)}">إلغاء العضوية</button>` : ''}</span></li>`).join('')}</ul>`
        : '<p class="muted">لا ممثل مفعّل بعد.</p>'}
      ${invites.length ? `<h4>الدعوات</h4><ul class="ap-people">${invites.map((i) => `<li><bdi dir="ltr">${E(i.email)}</bdi>${tag(...(INVITES[i.status] || INVITES.pending))}
        <small class="muted">تنتهي ${E(date(i.expires_at))}</small><span class="ap-row-actions">
        <button type="button" class="button text" data-ap-act="reissue" data-ap-id="${E(i.id)}">${icon('copy')}<span>إعادة إصدار ونسخ</span></button>
        ${i.status === 'pending' ? `<button type="button" class="button text danger" data-ap-act="revoke_invite" data-ap-id="${E(i.id)}">إلغاء الدعوة</button>` : ''}</span></li>`).join('')}</ul>` : ''}
      <div class="ap-card-actions"><button type="button" class="button secondary" data-ap-act="invite" data-ap-id="${E(p.id)}">${icon('plus')}<span>دعوة ممثل</span></button>
        <button type="button" class="button text${p.status === 'active' ? ' danger' : ''}" data-ap-act="${p.status === 'active' ? 'suspend_partner' : 'restore_partner'}" data-ap-id="${E(p.id)}">
          ${p.status === 'active' ? 'تعليق الجهة' : 'استعادة الجهة'}</button></div></article>`;
  }).join('')}</div>`;
}

export function createPartnerAccounts({ backend, leaveGuard }) {
  const root = document.createElement('section');
  root.className = 'panel ap-owner';
  root.setAttribute('aria-labelledby', 'ap-owner-title');
  const sheet = createSheet('', leaveGuard);
  let alive = true, doc = null, failure = null, loading = null;
  const view = { tab: 'review', checking: null };
  // The announcer outlives every repaint: only its text changes, so screen readers hear each decision once.
  const live = document.createElement('div');
  live.className = 'ap-live';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  function paint() {
    if (!alive) return;
    const accounts = list(doc?.accounts);
    const review = accounts.filter((a) => ['pending_review', 'needs_reverify', 'suspended'].includes(a.status));
    const rows = view.tab === 'review' ? review : view.tab === 'approved' ? accounts.filter((a) => a.status === 'approved')
      : accounts;
    root.innerHTML = `<div class="panel-head ads-queue-head"><div><h2 id="ap-owner-title">حسابات الوسطاء</h2>
        <p>وكالات تموّل الإعلانات من حساباتها في Meta. لا يُنفّذ أي حساب قبل اعتمادك وتحققه.</p></div>
        <button type="button" class="button primary" data-ap-act="invite">${icon('plus')}<span>دعوة وسيط</span></button></div>
      <div data-ap-live-slot></div>
      ${!doc ? (failure ? `<div class="ap-blocked" role="alert"><p>${E(failure.message)}</p><button type="button" class="button secondary" data-ap-act="reload">${icon('arrows-clockwise')}<span>إعادة المحاولة</span></button></div>`
        : '<div class="ap-skeleton" aria-busy="true" aria-label="جارٍ تحميل حسابات الوسطاء"><i></i><i></i></div>') : `
      ${executionCard(doc)}
      <nav class="segmented ap-views" aria-label="عرض حسابات الوسطاء">${VIEWS.map(([key, text]) => `<button type="button" class="button ${key === view.tab ? 'selected' : 'plain'}"
        data-ap-act="view" data-ap-id="${key}" aria-pressed="${key === view.tab}"><span>${E(text)}</span>${key === 'review' && review.length ? ` <b class="count-label">${review.length}</b>` : ''}</button>`).join('')}</nav>
      ${view.tab === 'agencies' ? agencies(doc) : rows.length ? `<div class="ap-cards">${rows.map((a) => accountCard(a, doc, view)).join('')}</div>`
        : `<div class="ap-empty">${icon('check-circle')}<p>${view.tab === 'review' ? 'لا توجد حسابات بانتظار قرارك.' : 'لا توجد حسابات في هذا العرض.'}</p></div>`}`}`;
    root.querySelector('[data-ap-live-slot]').replaceWith(live);
  }
  async function reload() {
    if (loading) return loading;
    loading = backend.rpc('ads_partner_owner_workspace').then((value) => {
      if (!value || !Array.isArray(value.accounts) || !Array.isArray(value.partners)) throw new Error('تعذّر قراءة حسابات الوسطاء.');
      doc = value; failure = null;
    }).catch((error) => { failure = error; }).finally(() => { loading = null; paint(); });
    return loading;
  }
  function say(message) {
    paint();
    live.innerHTML = message ? `<span class="ads-feedback success">${icon('check-circle')}<span>${E(message)}</span></span>` : '';
    clearTimeout(say.timer);
    say.timer = setTimeout(() => { live.textContent = ''; }, 5000);
  }
  async function owner(action, payload) {
    if (!await ownerReady()) throw new Error('يلزم تأكيد هوية المالك بالتحقق الثنائي لإكمال العملية.');
    return backend.rpc('ads_partner_owner', { p_action: action, p_payload: payload, p_request_id: request() });
  }
  function focusCard(id) { root.querySelector(`[data-ap-card="${CSS.escape(id)}"] .button`)?.focus({ preventScroll: true }); }
  // A decision can move a card out of the current view: focus then goes to the card that took its place, or to the view
  // switch when the list emptied, never to the page body.
  function keepFocus(id) {
    const before = [...root.querySelectorAll('[data-ap-card]')].map((card) => card.dataset.apCard);
    const at = Math.max(before.indexOf(id), 0);
    return () => {
      const cards = [...root.querySelectorAll('[data-ap-card]')];
      const card = cards.find((c) => c.dataset.apCard === id) || cards[Math.min(at, cards.length - 1)];
      (card?.querySelector('.button:not(:disabled)') || root.querySelector('[data-ap-act="view"][aria-pressed="true"]')
        || root.querySelector('[data-ap-act="invite"]'))?.focus({ preventScroll: true });
    };
  }
  async function check(id) {
    view.checking = id; paint();
    let failed = null;
    try {
      await invoke(backend, { action: 'partner_check', account: id });
      await reload();
    } catch (error) { failed = error; failure = null; }
    view.checking = null; paint();
    const button = root.querySelector(`[data-ap-card="${CSS.escape(id)}"] [data-ap-act="check"]`);
    if (button) button.focus({ preventScroll: true }); else focusCard(id);
    if (!failed) { say('اكتمل التحقق من Meta.'); return; }
    sheet.show('تعذّر التحقق', `<p class="ads-inline-error" role="alert">${E(failed.message)}</p>
      <div class="ads-command-actions"><button type="button" class="button secondary" data-ap-close>إغلاق</button></div>`, null, { opener: button || undefined });
  }
  function invite(partnerId = '') {
    sheet.show('دعوة وسيط تمويل إعلاني', `<form class="ads-command-form" novalidate><p class="ads-command-note">تُنشئ الدعوة رابطًا خاصًا ترسله بنفسك. يدخل الممثل بالرابط ويؤكد بريده ويعيّن كلمة مروره.</p>
      ${inviteFields(doc?.partners, partnerId)}${sheetError}${actions('إنشاء الرابط', 'plus', 'جارٍ إنشاء الرابط…')}</form>`, async (form) => {
      const result = await owner('invite', invitePayload(form));
      sheet.replace(inviteResult(result.invite));
      void reload();
    });
  }
  function reason(title, note, action, id, submitLabel) {
    sheet.show(title, `<form class="ads-command-form" novalidate><p class="ads-command-note">${E(note)}</p>
      <label class="field"><span>السبب</span><textarea name="reason" rows="3" maxlength="300" aria-required="true"></textarea></label>
      ${sheetError}${actions(submitLabel, 'check', 'جارٍ الحفظ…', true, 'رجوع')}</form>`, async (form) => {
      const text = String(new FormData(form).get('reason') || '').trim();
      if (text.length < 3) throw new Error('يلزم كتابة سبب واضح من 3 أحرف على الأقل.');
      const refocus = keepFocus(id);
      doc = await owner(action, { account: id, reason: text });
      sheet.close(); say(action === 'account_reject' ? 'ثُبّت الرفض وسيظهر السبب للوسيط.' : 'عُلّق الحساب.'); refocus();
    });
  }
  // Only a step that takes something away is red; approving or restoring is the screen's ordinary primary action.
  function confirm(title, note, submitLabel, run, { danger = false, id = '' } = {}) {
    sheet.show(title, `<form class="ads-command-form"><p class="ads-command-note">${E(note)}</p>${sheetError}${actions(submitLabel, 'check', 'جارٍ التنفيذ…', danger, 'رجوع')}</form>`,
      async () => { const refocus = id ? keepFocus(id) : null; await run(); sheet.close(); refocus?.(); });
  }
  function switchExecution() {
    const x = doc.execution || {};
    const options = list(doc.accounts).filter((a) => a.status === 'approved');
    sheet.show('تبديل حساب التنفيذ', `<form class="ads-command-form"><p class="ads-command-note">يُطبَّق على عروض الأسعار الجديدة فقط. نتحقق من الحساب في Meta لحظة التبديل،
      ويُرفض التبديل إن غيّرت جلسة أخرى الحساب في الأثناء.</p><fieldset class="ap-choices"><legend>الحساب المنفّذ</legend>
      <label class="ap-choice"><input type="radio" name="account" value=""${!x.partner_account ? ' checked' : ''}><span class="ap-choice-copy"><strong>حساب NatureCare الداخلي</strong>
        <span class="ap-facts">${x.internal_account_id ? `<bdi dir="ltr">${E(x.internal_account_id)}</bdi>` : 'الحساب الرئيسي في إعدادات الحسابات الإعلانية'}</span></span></label>
      ${options.map((a) => `<label class="ap-choice"><input type="radio" name="account" value="${E(a.id)}"${a.id === x.partner_account ? ' checked' : ''}>
        <span class="ap-choice-copy"><strong>${E(a.partner_name)} · ${E(a.name)}</strong><span class="ap-facts"><bdi dir="ltr">${E(a.account_id)}</bdi>
        <span aria-hidden="true">·</span><bdi>${E(a.currency)}</bdi></span>${a.currency !== x.provider_currency ? `<span class="ap-reason">عملة الحساب لا تطابق عملة التسعير ${E(x.provider_currency || '')}</span>` : ''}</span></label>`).join('')}
      </fieldset>${options.length ? '' : '<p class="muted">لا توجد حسابات وسطاء معتمدة بعد.</p>'}${sheetError}${actions('التحقق ثم التبديل', 'arrows-clockwise', 'جارٍ التحقق من Meta…')}</form>`,
      async (form, progress) => {
        const chosen = String(new FormData(form).get('account') || '');
        if ((chosen || null) === (x.partner_account || null)) throw new Error('هذا هو الحساب المنفّذ حاليًا.');
        if (chosen) { await invoke(backend, { action: 'partner_check', account: chosen }); progress('جارٍ التبديل…'); }
        doc = await owner('set_execution', { account: chosen || null, expected_version: x.version });
        sheet.close(); await reload(); say('بُدّل حساب التنفيذ للعروض الجديدة.');
        root.querySelector('[data-ap-act="switch"]')?.focus({ preventScroll: true });
      });
  }
  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ap-act]');
    if (!button || button.disabled) return;
    const { apAct: act, apId: id } = button.dataset;
    const account = list(doc?.accounts).find((a) => a.id === id);
    if (act === 'reload') void reload();
    else if (act === 'view') { view.tab = id; paint(); root.querySelector(`[data-ap-act="view"][data-ap-id="${id}"]`)?.focus(); }
    else if (act === 'invite') invite(id || '');
    else if (act === 'check') void check(id);
    else if (act === 'switch') switchExecution();
    else if (act === 'approve') confirm('اعتماد الحساب', `يصبح «${account?.name}» متاحًا لتعيينه منفّذًا. آخر تحقق ناجح ${account?.checked_at ? date(account.checked_at) : ''}.`, 'اعتماد',
      async () => { doc = await owner('account_approve', { account: id }); say('اعتُمد الحساب.'); }, { id });
    else if (act === 'reject') reason('رفض الحساب', 'يظهر السبب لممثل الجهة ليعرف الإجراء المطلوب.', 'account_reject', id, 'رفض الحساب');
    else if (act === 'suspend') reason('تعليق الحساب', 'لا تُنشأ عروض جديدة عليه، وتبقى الحملات المفتوحة ظاهرة للمتابعة.', 'account_suspend', id, 'تعليق');
    else if (act === 'release') confirm('إنهاء الربط', 'يُحرَّر الحساب من الجهة ولا يعود للاستخدام إلا بربط ومراجعة جديدين. تبقى الحملات السابقة على حسابها المثبّت.', 'إنهاء الربط',
      async () => { doc = await owner('account_release', { account: id }); say('أُنهي ربط الحساب.'); }, { danger: true, id });
    else if (['suspend_member', 'restore_member', 'revoke_member'].includes(act)) {
      const words = { suspend_member: ['تعليق دخول الممثل', 'يتوقف دخوله إلى مساحة الوسيط، ويبقى تفويض Meta للجهة كما هو.', 'تعليق'],
        restore_member: ['استعادة دخول الممثل', 'يعود دخوله إلى مساحة الوسيط.', 'استعادة'],
        revoke_member: ['إلغاء عضوية الممثل', 'إلغاء نهائي. يحتاج دعوة جديدة للعودة، ولا يغيّر تفويض Meta للجهة.', 'إلغاء العضوية'] }[act];
      confirm(words[0], words[1], words[2], async () => { doc = await owner(act, { user_id: id }); say('حُفظ قرار الممثل.'); },
        { danger: act !== 'restore_member' });
    } else if (act === 'revoke_invite') confirm('إلغاء الدعوة', 'يتوقف الرابط فورًا.', 'إلغاء الدعوة', async () => { await owner('revoke_invite', { invite_id: id }); await reload(); say('أُلغيت الدعوة.'); }, { danger: true });
    else if (act === 'reissue') {
      sheet.show('إعادة إصدار الدعوة', `<form class="ads-command-form"><p class="ads-command-note">يتوقف الرابط السابق ويُنشأ رابط جديد صالح 48 ساعة.</p>${sheetError}${actions('إصدار رابط جديد', 'copy', 'جارٍ الإصدار…')}</form>`,
        async () => { const result = await owner('reissue', { invite_id: id }); sheet.replace(inviteResult(result.invite)); void reload(); });
    } else if (act === 'suspend_partner' || act === 'restore_partner') {
      confirm(act === 'suspend_partner' ? 'تعليق الجهة' : 'استعادة الجهة', act === 'suspend_partner'
        ? 'يتوقف دخول ممثليها وتتوقف العروض الجديدة على حساباتها، وتبقى الحملات المفتوحة ظاهرة.' : 'يعود ممثلوها الفعّالون ويمكن تعيين حساباتها المعتمدة.',
      act === 'suspend_partner' ? 'تعليق الجهة' : 'استعادة', async () => { doc = await owner(act, { partner_id: id }); say('حُفظ قرار الجهة.'); },
      { danger: act === 'suspend_partner' });
    }
  });
  sheet.dialog.addEventListener('click', (event) => { const copy = event.target.closest('[data-ap-copy]'); if (copy) void copyLink(copy); });
  sheet.dialog.addEventListener('change', (event) => {
    if (event.target.matches('[data-ap-partner-choice]')) choosePartner(event.target);
  });
  paint();
  return { root, reload, destroy() { alive = false; clearTimeout(say.timer); sheet.destroy(); root.remove(); } };
}
