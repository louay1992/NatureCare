// The space of an ads funding agency's representative: only «ربط الحسابات الإعلانية». The agency signs in on Meta's own
// login, picks one of the ad accounts Meta proved, and follows NatureCare's review. Every request is checked on the
// server; this page only draws what the agency's own workspace returns.
import { date, escapeHTML as E } from './console-model.js';
import { icon } from './console-views.js';
import { arabicError, serviceError } from './console-errors.js';

const STATES = {
  pending_review: ['بانتظار مراجعة NatureCare', 'amber', 'clock-counter-clockwise'],
  pending_action: ['يحتاج إجراءً منك', 'amber', 'warning-circle'],
  approved: ['معتمد لدى NatureCare', 'green', 'check-circle'],
  rejected: ['مرفوض', 'red', 'warning-circle'],
  suspended: ['معلّق من NatureCare', 'red', 'warning-circle'],
  needs_reverify: ['يحتاج إعادة تحقق', 'amber', 'arrows-clockwise'],
  revoked: ['أُنهي الربط', 'gray', 'x'],
};
const ACCESS = { advertise: ['صلاحية الإعلان', 'green'], read_only: ['للقراءة فقط', 'amber'], none: ['بلا صلاحية', 'red'] };
const BILLING = { ready: ['وسيلة دفع مفعّلة', 'green'], missing: ['لا توجد وسيلة دفع', 'red'], unknown: ['وسيلة الدفع غير ظاهرة', 'gray'] };
const META_STATUS = { 1: 'نشط', 2: 'معطّل', 3: 'مبالغ غير مسددة', 7: 'مراجعة مخاطر', 8: 'بانتظار التسوية', 9: 'فترة سماح', 100: 'قيد الإغلاق', 101: 'مغلق' };
const OUTCOMES = {
  cancelled: 'ألغيت الموافقة في Meta. لم يتغيّر أي حساب.',
  denied: 'رفضت Meta الموافقة. لم يتغيّر أي حساب.',
  missing_permission: 'لم تُمنح صلاحية إدارة الإعلانات وقراءة حافظة الأعمال معًا. يلزم إعادة الربط والموافقة على الصلاحيتين.',
  disabled: 'تعذّر إكمال الربط لأن حساب Meta غير متاح. يلزم مراجعة حالة حسابك في Meta ثم إعادة المحاولة.',
  exchange_failed: 'تعذّر تأكيد الموافقة مع Meta. يمكن إعادة المحاولة بعد قليل.',
};
const SIMULATIONS = [['ready', 'موافقة'], ['denied', 'رفض'], ['missing_permission', 'صلاحية ناقصة'], ['no_assets', 'بلا حسابات'], ['disabled', 'حساب معطّل']];
const list = (value) => Array.isArray(value) ? value : [];
const tag = ([label, tone], symbol) => `<span class="badge ads-badge ${E(tone)}">${symbol ? icon(symbol) : ''}<span>${E(label)}</span></span>`;
const request = () => crypto.randomUUID();

async function invoke(backend, body) {
  const { data, error } = await backend.client.functions.invoke('ads-meta-connect', { body });
  if (error) throw new Error(await serviceError(error, 'تعذّر الاتصال بخدمة Meta. يمكن إعادة المحاولة.'));
  return data;
}

function steps(current) {
  const names = ['الدخول عبر Meta', 'اختيار الحساب', 'مراجعة NatureCare'];
  return `<ol class="ap-steps" aria-label="مراحل الربط">${names.map((name, index) => `<li class="${index < current ? 'done' : index === current ? 'current' : ''}"
    ${index === current ? 'aria-current="step"' : ''}><span>${index < current ? icon('check') : index + 1}</span>${E(name)}</li>`).join('')}</ol>`;
}

function accountFacts(account) {
  return `<p class="ap-facts"><bdi dir="ltr">${E(account.account_id)}</bdi><span aria-hidden="true">·</span><bdi>${E(account.currency)}</bdi>
    <span aria-hidden="true">·</span><bdi>${E(account.timezone_name || '')}</bdi></p>`;
}

function proved(attempt, linked, choosing, picked) {
  const assets = attempt.assets || {};
  const accounts = list(assets.accounts);
  if (!accounts.length) {
    return `<div class="ap-stage" data-stage="empty">${steps(1)}<div class="ap-note warning">${icon('warning-circle')}<p>لم تُظهر Meta أي حساب إعلاني تابع لحافظة أعمال في هذه الموافقة.
      يلزم إضافة الحساب إلى حافظة الأعمال أو طلب الصلاحية من مسؤولها عليه، ثم إعادة الربط.</p></div>
      <div class="ap-actions"><button type="button" class="button primary" data-ap-action="start">${icon('arrow-up-right')}<span>إعادة الربط عبر Meta</span></button></div></div>`;
  }
  const groups = list(assets.businesses).map((business) => [business, accounts.filter((a) => a.business_id === business.id)]);
  return `<form class="ap-stage" data-stage="choose" data-ap-choose>${steps(1)}
    <div><h3>الحسابات التي أثبتتها Meta</h3><p class="muted">يلزم اختيار حساب واحد. يُحفظ بانتظار مراجعة NatureCare ولا يُستخدم قبل اعتماده.</p></div>
    ${groups.map(([business, rows]) => `<fieldset class="ap-business"><legend>${icon('users-three')}<span>${E(business.name)}</span>
      <bdi class="muted" dir="ltr">${E(business.id)}</bdi></legend>
      ${rows.map((a) => {
        const already = linked.has(a.account_id);
        return `<label class="ap-choice${already ? ' is-linked' : ''}"><input type="radio" name="account" value="${E(a.account_id)}"
          data-business="${E(a.business_id)}" ${already ? 'disabled' : a.account_id === picked ? 'checked' : ''}>
          <span class="ap-choice-copy"><strong>${E(a.name)}</strong>${accountFacts(a)}
            <span class="ap-tags">${tag(ACCESS[a.access] || ACCESS.none)}${tag(BILLING[a.billing] || BILLING.unknown)}
            ${tag([META_STATUS[a.account_status] || 'حالة غير معروفة', a.account_status === 1 ? 'green' : 'amber'])}
            ${already ? tag(['مرتبط بجهتك', 'blue'], 'check-circle') : ''}</span></span></label>`;
      }).join('')}</fieldset>`).join('')}
    <p class="form-error" data-ap-error role="alert" hidden></p>
    <div class="ap-actions ap-sticky"><button type="submit" class="button primary" ${choosing ? 'disabled aria-busy="true"' : ''}>
      ${icon('shield-check')}<span>${choosing ? 'جارٍ الحفظ…' : 'حفظ الحساب للمراجعة'}</span></button>
      <button type="button" class="button text" data-ap-action="start">${icon('arrows-clockwise')}<span>ربط حساب Meta آخر</span></button></div></form>`;
}

function connectPanel(doc, view) {
  const attempt = doc.attempt;
  const linked = new Set(list(doc.accounts).filter((a) => a.status !== 'revoked').map((a) => a.account_id));
  let body;
  if (view.starting) {
    body = `<div class="ap-stage" data-stage="opening" role="status">${steps(0)}<p class="ap-opening">${icon('arrow-up-right')}
      <span>جارٍ فتح صفحة Meta الرسمية…</span></p></div>`;
  } else if (attempt?.status === 'ready') {
    body = proved(attempt, linked, view.choosing, view.picked);
  } else {
    const outcome = attempt && ['failed', 'cancelled'].includes(attempt.status) ? OUTCOMES[attempt.outcome] || OUTCOMES.exchange_failed : '';
    const expired = attempt?.status === 'expired';
    body = `<div class="ap-stage" data-stage="start">${steps(linked.size ? 2 : 0)}
      ${outcome ? `<div class="ap-note warning" role="status">${icon('warning-circle')}<p>${E(outcome)}</p></div>` : ''}
      ${expired ? `<div class="ap-note" role="status">${icon('clock-counter-clockwise')}<p>انتهت صلاحية نتيجة الربط السابقة. يلزم بدء ربط جديد.</p></div>` : ''}
      <div class="ap-explain"><h3>ما الذي تطلبه NatureCare من Meta؟</h3>
        <ul><li>${icon('target')}<span><strong>إدارة الإعلانات</strong> على الحساب الذي تختاره فقط، لتشغيل الحملات الممولة عبر جهتك بعد اعتمادها.</span></li>
        <li>${icon('users-three')}<span><strong>قراءة حافظة الأعمال</strong> لمعرفة الجهة المالكة للحساب وحالته ووسيلة الدفع.</span></li></ul>
        <p class="muted">لا نطلب كلمة مرور Meta ولا أي مفتاح. يمكنك سحب الإذن من إعدادات حافظة الأعمال في أي وقت.</p></div>
      ${view.error ? `<p class="form-error" role="alert">${E(view.error)}</p>` : ''}
      <div class="ap-actions"><button type="button" class="button primary" data-ap-action="start">${icon('arrow-up-right')}
        <span>${linked.size ? 'ربط حساب آخر عبر Meta' : 'المتابعة إلى Meta'}</span></button></div>
      ${doc.simulation ? `<details class="ap-simulate"><summary>${icon('eye')}<span>معاينة فقط: محاكاة رد Meta</span></summary>
        <p class="muted">لا تُستدعى Meta ولا يُنفق أي مبلغ. لا تُعد المحاكاة اختبارًا حيًا.</p>
        <div class="ap-sim-buttons">${SIMULATIONS.map(([key, label]) => `<button type="button" class="button secondary" data-ap-action="simulate" data-ap-value="${key}">${E(label)}</button>`).join('')}</div></details>` : ''}
    </div>`;
  }
  return `<section class="panel ap-connect" aria-labelledby="ap-connect-title"><div class="panel-head"><div><h2 id="ap-connect-title">ربط حساب إعلاني</h2>
    <p>عبر تسجيل الدخول الرسمي من Meta لحافظات الأعمال.</p></div></div><div class="ap-connect-body">${body}</div></section>`;
}

function linkedPanel(doc, view) {
  const accounts = list(doc.accounts);
  return `<section class="panel ap-linked" aria-labelledby="ap-linked-title"><div class="panel-head"><div><h2 id="ap-linked-title">حساباتك المرتبطة</h2>
    <p>تتابع هنا قرار NatureCare وحالة كل حساب.</p></div></div>
    ${accounts.length ? `<div class="ap-cards">${accounts.map((a) => {
      const [label, tone, symbol] = STATES[a.status] || ['غير معروف', 'gray', 'info'];
      const checking = view.checking === a.id;
      return `<article class="ap-card" data-ap-account="${E(a.id)}" data-ap-account-id="${E(a.account_id)}"><div class="ap-card-head"><span class="round-icon" aria-hidden="true">${icon('target')}</span>
        <div><h3>${E(a.name)}</h3>${accountFacts(a)}<p class="muted">${E(a.business_name)}</p></div></div>
        <div class="ap-tags">${tag([label, tone], symbol)}${tag(ACCESS[a.access] || ACCESS.none)}${tag(BILLING[a.billing] || BILLING.unknown)}
          ${a.simulated ? tag(['محاكاة معاينة', 'gray'], 'eye') : ''}</div>
        ${a.status_reason ? `<p class="ap-reason">${E(a.status_reason)}</p>` : ''}
        ${view.checkError?.id === a.id ? `<p class="form-error ap-check-error" role="alert">${E(view.checkError.message)}</p>` : ''}
        <p class="muted ap-checked">${a.checked_at ? `آخر تحقق ${E(date(a.checked_at))}` : 'لم يُتحقق بعد'}</p>
        ${['revoked', 'rejected'].includes(a.status) ? '' : `<button type="button" class="button secondary" data-ap-action="check" data-ap-value="${E(a.id)}"
          ${checking ? 'disabled aria-busy="true"' : ''}>${icon('arrows-clockwise')}<span>${checking ? 'جارٍ التحقق…' : 'إعادة التحقق'}</span></button>`}
      </article>`;
    }).join('')}</div>` : `<div class="ap-empty">${icon('target')}<p>لم تربط أي حساب بعد. يلزم البدء من «المتابعة إلى Meta».</p></div>`}</section>`;
}

export function createPartnerSpace({ backend, onLogout }) {
  const root = document.createElement('main');
  root.className = 'ap-space';
  root.id = 'main';
  root.tabIndex = -1;
  let alive = true, doc = null, failure = null, loading = null;
  const view = { starting: false, choosing: false, checking: null, checkError: null, picked: '', error: '' };
  // The announcer outlives every repaint: only its text changes, so screen readers hear each result once.
  const live = document.createElement('div');
  live.className = 'ap-live';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  function paint() {
    if (!alive) return;
    const head = `<header class="ap-space-head"><div class="ap-brand"><img class="ads-flower" src="/console-assets/ads-flower.svg" width="32" height="32" alt="" aria-hidden="true">
      <span><small>NatureCare · وسيط تمويل إعلاني</small><strong>${E(doc?.partner?.name || 'مساحة الوسيط')}</strong></span></div>
      <button type="button" class="button text ap-logout" data-ap-action="logout" aria-label="تسجيل الخروج">${icon('sign-out')}<span>تسجيل الخروج</span></button></header>
      <div class="ap-title"><h1>ربط الحسابات الإعلانية</h1>${doc?.member?.email ? `<p><bdi dir="ltr">${E(doc.member.email)}</bdi></p>` : ''}</div>
      <div data-ap-live-slot></div>`;
    if (!doc) {
      root.innerHTML = head + (failure
        ? `<section class="panel ap-blocked" role="alert">${icon('warning-circle')}<h2>تعذّر فتح مساحة الوسيط</h2><p>${E(failure.message || 'يمكن إعادة المحاولة.')}</p>
          <button type="button" class="button primary" data-ap-action="reload">${icon('arrows-clockwise')}<span>إعادة المحاولة</span></button></section>`
        : `<section class="panel ap-skeleton" aria-busy="true" aria-label="جارٍ تحميل مساحة الوسيط"><i></i><i></i><i></i></section>`);
    } else {
      root.innerHTML = head + `<div class="ap-grid">${connectPanel(doc, view)}${linkedPanel(doc, view)}</div>`;
    }
    root.querySelector('[data-ap-live-slot]').replaceWith(live);
  }
  async function reload() {
    if (loading) return loading;
    loading = backend.rpc('ads_partner_workspace').then((value) => {
      if (!value?.partner || !Array.isArray(value.accounts)) throw new Error('تعذّر قراءة مساحة الوسيط.');
      doc = value; failure = null;
    }).catch((error) => { failure = error; doc = null; }).finally(() => { loading = null; paint(); });
    return loading;
  }
  function say(message) {
    paint();
    live.innerHTML = message ? `<span class="ads-feedback success">${icon('check-circle')}<span>${E(message)}</span></span>` : '';
    clearTimeout(say.timer);
    say.timer = setTimeout(() => { live.textContent = ''; }, 5000);
  }
  async function start() {
    if (view.starting) return;
    view.starting = true; view.error = ''; paint();
    try {
      const result = await invoke(backend, { action: 'partner_start' });
      if (typeof result?.authorizationUrl !== 'string' || !/^https:\/\/www\.facebook\.com\//.test(result.authorizationUrl)) {
        throw new Error('تعذّر فتح صفحة Meta الآن. يمكن إعادة المحاولة.');
      }
      location.assign(result.authorizationUrl);
    } catch (error) {
      view.starting = false; view.error = arabicError(error); paint();
      root.querySelector('[data-ap-action="start"]')?.focus();
    }
  }
  async function simulate(scenario) {
    try {
      doc = await backend.rpc('ads_partner_action', { p_action: 'simulate_connect', p_payload: { scenario }, p_request_id: request() });
      paint();
    } catch (error) { view.error = arabicError(error); paint(); }
  }
  // The choice stays on screen while it saves and after a refusal: the form is locked in place, never redrawn empty.
  async function choose(form) {
    const picked = form.querySelector('input[name="account"]:checked');
    const error = form.querySelector('[data-ap-error]');
    if (!picked) { error.textContent = 'يلزم اختيار حساب من القائمة.'; error.hidden = false; return; }
    if (view.choosing) return;
    view.choosing = true; view.picked = picked.value;
    const submit = form.querySelector('button[type="submit"]'), label = submit?.querySelector('span'), before = label?.textContent;
    error.hidden = true;
    form.setAttribute('aria-busy', 'true');
    form.querySelectorAll('input[name="account"], [data-ap-action="start"]').forEach((control) => { control.dataset.apLocked = String(control.disabled); control.disabled = true; });
    if (submit) { submit.setAttribute('aria-disabled', 'true'); submit.setAttribute('aria-busy', 'true'); if (label) label.textContent = 'جارٍ الحفظ…'; }
    try {
      doc = await backend.rpc('ads_partner_action', { p_action: 'select_account', p_request_id: request(),
        p_payload: { attempt_id: doc.attempt.id, business_id: picked.dataset.business, account_id: picked.value } });
      view.choosing = false; view.picked = '';
      say('حُفظ الحساب بانتظار مراجعة NatureCare.');
      const card = root.querySelector(`[data-ap-account-id="${CSS.escape(picked.value)}"]`);
      card?.classList.add('is-new');
      (card?.querySelector('.button') || root.querySelector('[data-ap-action="start"]'))?.focus({ preventScroll: true });
    } catch (failure) {
      view.choosing = false;
      if (!form.isConnected) { paint(); return; }
      form.removeAttribute('aria-busy');
      form.querySelectorAll('[data-ap-locked]').forEach((control) => { control.disabled = control.dataset.apLocked === 'true'; delete control.dataset.apLocked; });
      if (submit) { submit.removeAttribute('aria-disabled'); submit.removeAttribute('aria-busy'); if (label) label.textContent = before; submit.focus({ preventScroll: true }); }
      error.textContent = failure.message; error.hidden = false;
    }
  }
  // A re-check reports its failure on the account's own card, and a new attempt clears the old message first.
  async function check(id) {
    if (view.checking) return;
    view.checking = id; view.checkError = null; paint();
    let message = '';
    try {
      await invoke(backend, { action: 'partner_check', account: id });
      await reload();
    } catch (error) {
      message = arabicError(error,'تعذّر التحقق من Meta. يمكن إعادة المحاولة.');
      view.checkError = { id, message };
    }
    view.checking = null;
    if (message) paint(); else say('اكتمل التحقق من Meta.');
    root.querySelector(`[data-ap-action="check"][data-ap-value="${CSS.escape(id)}"]`)?.focus();
  }
  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ap-action]');
    if (!button || button.disabled) return;
    const { apAction: action, apValue: value } = button.dataset;
    if (action === 'logout') onLogout?.();
    else if (action === 'reload') void reload();
    else if (action === 'start') void start();
    else if (action === 'simulate') void simulate(value);
    else if (action === 'check') void check(value);
  });
  root.addEventListener('submit', (event) => {
    if (!event.target.matches('[data-ap-choose]')) return;
    event.preventDefault();
    void choose(event.target);
  });
  root.addEventListener('change', (event) => {
    if (event.target.name === 'account') root.querySelector('[data-ap-error]')?.setAttribute('hidden', '');
  });
  // Returning from Meta in the same tab restores the page from the back-forward cache: read the workspace again.
  const onShow = (event) => { if (event.persisted) { view.starting = false; void reload(); } };
  window.addEventListener('pageshow', onShow);
  paint();
  return {
    root, reload,
    destroy() { alive = false; clearTimeout(say.timer); window.removeEventListener('pageshow', onShow); root.remove(); },
  };
}
