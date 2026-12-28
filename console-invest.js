// Investment centre of the console: the controller wired to the console session (same pattern as console-shipping.js).
// It reads and calls only the functions of docs/investment/server-contract.md (section 5). Money, stock, eligibility
// and limits are server decisions: nothing here shows a balance, a success or a profit before the server answered,
// and every write carries a client UUID that is repeated unchanged after a lost reply.
import {number as N} from './console-model.js';
import {blankInvest, investPage, INVEST_TABS} from './console-invest-views.js';
import * as sheets from './console-invest-sheets.js';
import {damascusTime} from './console-sales-programme.js';
import {investTermsController} from './console-invest-product.js';
import {arabicError, rawText} from './console-errors.js';

export {blankInvest, investPage};
export const INVEST_ROUTES = ['investments'];
// list key -> [function, argument style]
const LISTS = {
  deposits: ['invest_admin_deposits', 'filters'], wallets: ['invest_admin_wallets', 'filters'], transfers: ['invest_admin_transfers', 'filters'],
  positions: ['invest_admin_positions', 'filters'], campaigns: ['invest_admin_campaigns', 'filters'], sales: ['invest_admin_sales', 'filters'],
  log: ['invest_admin_log', 'filters'], settlements: ['invest_admin_settlements', 'offset'], baskets: ['invest_admin_baskets', 'none'], coverage: ['invest_admin_coverage', 'none'],
};
const ATTENTION = {
  shamcash_review: ['deposits', {channel: 'shamcash', status: 'pending_review'}], cash_pending: ['deposits', {channel: 'captain_cash', status: 'pending'}],
  sales_review: ['sales', {attribution: 'review'}], uncovered_products: ['coverage', null], disputed_links: ['sales', {link_status: 'disputed'}],
};
const STALE = 'تغيّر هذا السجل على الخادم منذ فتحته. هذه حالته الآن: يلزم مراجعتها ثم اتخاذ القرار من جديد.';
// No answer reached the console (network, gateway): for a read it is a plain failure; for a write the outcome is unknown.
const OFFLINE = 'تعذّر الاتصال بالخادم. يلزم التحقق من الشبكة ثم إعادة المحاولة.';
const UNKNOWN_SAME = 'لم يصل جواب الخادم، فلا يُعرف إن نُفّذ الإجراء. يمكن إعادة المحاولة: يُرسل الطلب نفسه برقمه نفسه، فلا يُنفَّذ مرتين.';
const UNKNOWN_REVISION = 'لم يصل جواب الخادم، فلا يُعرف إن حُفظ التعديل. يمكن إعادة المحاولة: إن كان قد حُفظ فسيجيب الخادم بأن السجل تغيّر وتُعرض حالته.';
const HELD = 'طلب سابق من هذه النافذة لم يُعرف مصيره بعد. يمكن إعادة إرساله كما هو أولًا، أو إغلاق النافذة وفتح السجل من جديد لمعرفة حالته.';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced';

export function investController(ctx) {
  const {state, backend, sheet} = ctx;
  const s = () => state.invest;
  const seq = {}, shown = new Map();
  let timer = null, sheetRead = 0, open = null;
  const fresh = (key, session) => { const mine = seq[key] = (seq[key] || 0) + 1; return () => mine === seq[key] && session === ctx.session(); };

  async function call(name, args = {}) {
    const r = await backend.request(name, args);
    if (!r.error) return r.data;
    const code = String(r.error.code || ''), raw = rawText(r.error), missing = ['PGRST202', '42883'].includes(code) || /could not find the function/i.test(raw);
    // A refusal by the server always carries an SQLSTATE; an error without one never reached a decision.
    const unknown = !missing && (!code || /failed to fetch|networkerror|load failed|timed? ?out|abort/i.test(raw));
    const e = Error(missing ? 'قسم الاستثمار غير مثبّت على هذا الخادم بعد.' : unknown ? OFFLINE : arabicError(r.error, 'تعذّر تنفيذ العملية. يلزم تحديث القسم ثم إعادة المحاولة.'));
    e.code = code; e.missing = missing; e.stale = code === 'NC409'; e.unknown = unknown;
    throw e;
  }

  // ---- painting ------------------------------------------------------------------------------------------------
  function paint() {
    if (state.route !== 'investments') return;
    const active = document.activeElement, key = active?.dataset?.invFilter, start = key && active.type === 'search' ? active.selectionStart : null;
    const setting = !key && active?.name && active.closest?.('#inv-settings-form') ? active.name : null;
    // A tab, a filter segment, a pager or a row button that was focused is focused again after the repaint.
    const again = !key && !setting && active?.closest?.('.inv') ? active.id ? '#' + CSS.escape(active.id)
      : active.dataset?.action ? `.inv [data-action="${CSS.escape(active.dataset.action)}"][data-value="${CSS.escape(active.dataset.value || '')}"]` : '' : '';
    ctx.render();
    if (again) document.querySelector(again)?.focus({preventScroll: true});
    if (key) { const el = document.querySelector(`[data-inv-filter="${key}"]`); el?.focus({preventScroll: true}); if (start != null) el?.setSelectionRange?.(start, start); }
    else if (setting) document.querySelector(`#inv-settings-form [name="${setting}"]:not([type=radio]),#inv-settings-form [name="${setting}"]:checked`)?.focus({preventScroll: true});
  }
  // The strip of destinations: which edges hide tabs (for the fades and the two arrows), and where it was scrolled.
  let stripAt = 0;
  function edges(track) {
    const nav = track.closest('.inv-nav'), max = track.scrollWidth - track.clientWidth, at = Math.abs(track.scrollLeft);
    nav.classList.toggle('more-start', max > 1 && at > 2); nav.classList.toggle('more-end', max > 1 && at < max - 2);
  }
  function strip(way) {
    const track = document.querySelector('.inv-nav-track'); if (!track) return;
    // In an RTL strip «next» is towards the left: a negative scroll offset.
    track.scrollBy({left: (way === 'next' ? -1 : 1) * Math.max(160, track.clientWidth * .6), behavior: reduced() ? 'auto' : 'smooth'});
  }
  // Called by the console after each repaint of this route: one-shot motion flags, and totals that changed roll from
  // the figure that was on screen to the server's new figure, ending exactly on it.
  function painted(root) {
    const st = s(); st.enter = ''; st.changed = '';
    for (const key of Object.keys(LISTS)) st[key].arrive = false;
    // The chosen destination sits mid-strip, so its neighbours show on both sides and nothing hides under the edge fade.
    const track = root.querySelector('.inv-nav-track'), chosen = track?.querySelector('[aria-selected="true"]');
    if (track) {
      if (track.scrollWidth > track.clientWidth + 1) {
        track.scrollLeft = stripAt;
        const t = track.getBoundingClientRect(), c = chosen?.getBoundingClientRect();
        // The strip moves only when the chosen tab is cut by an edge, and then just enough to show it with a neighbour.
        if (c && c.left < t.left + 40) track.scrollLeft += c.left - t.left - 56; else if (c && c.right > t.right - 40) track.scrollLeft += c.right - t.right + 56;
        stripAt = track.scrollLeft;
      } else stripAt = 0;
      edges(track);
      if (!track.dataset.invStrip) { track.dataset.invStrip = '1'; track.addEventListener('scroll', () => { stripAt = track.scrollLeft; edges(track); }, {passive: true}); }
    }
    for (const el of root.querySelectorAll('[data-inv-roll]')) {
      const key = el.dataset.invRoll, to = Number(el.dataset.invValue), from = shown.get(key);
      shown.set(key, to);
      if (from == null || from === to || reduced() || !Number.isFinite(to)) continue;
      const began = performance.now();
      const step = now => {
        if (!el.isConnected) return;
        const t = Math.min(1, (now - began) / 360);
        el.textContent = N(t < 1 ? Math.round(from + (to - from) * (1 - Math.pow(1 - t, 4))) : to);
        if (t < 1) requestAnimationFrame(step);
      };
      el.textContent = N(from); requestAnimationFrame(step);
    }
  }

  // ---- reading -------------------------------------------------------------------------------------------------
  function failed(e) { if (e.missing) s().missing = true; return e.message; }
  async function loadOverview(session) {
    const st = s(), mine = fresh('overview', session);
    try { const o = await call('invest_admin_overview'); if (mine()) { if (!st.overview && st.tab === 'overview') st.enter = 'overview'; st.overview = o; if (o?.settings && !Object.keys(st.draft).length) st.settings = o.settings; st.error = ''; st.missing = false; } }
    catch (e) { if (mine()) st.error = failed(e); }
  }
  async function loadList(key, session = ctx.session()) {
    const l = s()[key], [name, style] = LISTS[key], mine = fresh(key, session);
    l.loading = true; paint();
    try {
      const r = await call(name, style === 'filters' ? {p_filters: {...l.filters}, p_offset: l.offset} : style === 'offset' ? {p_offset: l.offset} : {});
      if (!mine()) return;
      l.rows = r?.rows || []; l.total = Number(r?.total ?? l.rows.length); l.currency = r?.currency; l.loaded = true; l.error = '';
      if (key === 'baskets') l.enabled = Boolean(r?.enabled);
    } catch (e) { if (mine()) l.error = failed(e); }
    finally {
      if (mine()) {
        // The list animates in only when its shape changed (first content, empty, error); a refresh keeps it still.
        const shape = l.error && !l.loaded ? 'error' : l.rows.length ? 'rows' : 'empty';
        l.arrive = shape !== l.shape; l.shape = shape; l.loading = false; paint();
      }
    }
  }
  async function loadSettings(session = ctx.session()) {
    const st = s(), mine = fresh('settings', session);
    try { const v = await call('invest_admin_settings', {p_settings: null}); if (mine()) { st.settings = v; st.error = ''; } }
    catch (e) { if (mine()) st.error = failed(e); }
    finally { if (mine()) paint(); }
  }
  async function loadPreview(session = ctx.session()) {
    const l = s().settlements, mine = fresh('preview', session);
    l.previewLoading = true; l.previewError = ''; paint();
    try { const p = await call('invest_admin_settlement_preview', {p_mode: l.mode}); if (mine()) l.preview = p; }
    catch (e) { if (mine()) l.previewError = failed(e); }
    finally { if (mine()) { l.previewLoading = false; paint(); } }
  }
  function loadTab(session = ctx.session()) {
    const st = s(), tab = st.tab;
    if (tab === 'overview') return Promise.resolve();
    if (tab === 'wallets') return loadList(st.walletView === 'transfers' ? 'transfers' : 'wallets', session);
    if (tab === 'settings') return loadSettings(session);
    if (tab === 'settlements') return Promise.all([loadList('settlements', session), loadPreview(session)]);
    return loadList(tab, session);
  }
  async function load() {
    if (!state.user || state.route !== 'investments') return;
    const st = s(), session = ctx.session();
    st.loading = true; paint();
    await Promise.all([loadOverview(session), loadTab(session)]);
    if (session === ctx.session()) { st.loading = false; paint(); }
  }
  function openTab(tab, filters = null, key = tab) {
    const st = s();
    if (!INVEST_TABS.some(t => t[0] === tab)) return;
    if (filters && st[key]?.filters) { for (const k of Object.keys(st[key].filters)) st[key].filters[k] = ''; Object.assign(st[key].filters, filters); st[key].offset = 0; }
    // The content enters only when a pointer chose the tab: a keyboard choice gets no motion.
    st.tab = tab; st.enter = document.activeElement?.matches?.('.inv-tab:focus-visible') ? '' : 'tab'; st.settingsNotice = '';
    paint();
    document.querySelector('.inv-nav')?.scrollIntoView({block: 'nearest'});
    return loadTab();
  }

  // ---- settings draft ------------------------------------------------------------------------------------------
  const NUMBERS = ['cash_deposit_min', 'cash_deposit_max', 'shamcash_min', 'shamcash_max'], NULLABLE = ['cash_deposit_max', 'shamcash_max', 'shamcash_code', 'shamcash_name', 'shamcash_instructions'];
  function setting(el) {
    const st = s(), key = el.name; if (!st.settings || !key) return;
    let v = el.type === 'checkbox' ? el.checked : el.value.trim();
    if (NUMBERS.includes(key)) v = v === '' ? (NULLABLE.includes(key) ? null : 0) : Number(v);
    else if (v === '' && NULLABLE.includes(key)) v = null;
    if (v === (st.settings[key] ?? (NULLABLE.includes(key) ? null : v))) delete st.draft[key]; else st.draft[key] = v;
    const bar = document.querySelector('[data-inv-savebar]'), dirty = Object.keys(st.draft).length > 0;
    if (!bar) return;
    bar.classList.toggle('is-dirty', dirty);
    bar.querySelectorAll('button').forEach(b => { b.disabled = !dirty; });
    if (dirty) bar.querySelector('.inv-savebar-state').textContent = 'تغييرات غير محفوظة';
    ctx.setDirty(false);
  }

  // A private object of the deposits bucket through a link that lives one minute, checked to be this project's storage.
  async function signedUrl(path, bucket = 'invest-deposit-proofs') {
    const r = await backend.client.storage.from(bucket).createSignedUrl(path, 60);
    const url = r.data?.signedUrl ? new URL(r.data.signedUrl) : null, home = new URL(window.DELIVERY_CONFIG.supabaseUrl);
    if (r.error || !url || url.origin !== home.origin || !['http:', 'https:'].includes(url.protocol)) throw Error('تعذّر تجهيز رابط خاص للملف.');
    return url.href;
  }
  // Sham Cash QR image (contract 5.1): a new object `channel/<new name>` for every upload (nothing there is updated
  // or deleted), and the path joins the settings draft: it is adopted only when the settings are saved.
  const QR_TYPES = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'};
  function qrDraft(path) {
    const st = s();
    if (path === (st.settings?.shamcash_qr_path ?? null)) delete st.draft.shamcash_qr_path; else st.draft.shamcash_qr_path = path;
  }
  async function qrUpload(input) {
    const st = s(), form = input.closest('form'), file = input.files?.[0], session = ctx.session();
    input.value = '';
    if (!file || !st.settings || st.qr.busy) return;
    if (!QR_TYPES[file.type]) return showError(form, 'صورة رمز QR يجب أن تكون JPEG أو PNG أو WebP.');
    if (file.size > 5 * 1024 * 1024) return showError(form, 'حجم الصورة أكبر من 5 ميغابايت.');
    st.qr = {busy: true}; paint();
    try {
      if (!await ctx.verifyAccess()) throw Error('انتهت الجلسة. يلزم تسجيل الدخول ثم إعادة الرفع.');
      const path = `channel/shamcash-qr-${Date.now()}.${QR_TYPES[file.type]}`;
      const r = await backend.client.storage.from('invest-deposit-proofs').upload(path, file, {contentType: file.type, upsert: false});
      if (r.error) throw Error('تعذّر رفع الصورة: ' + arabicError(r.error, 'يمكن إعادة المحاولة.'));
      if (session !== ctx.session()) return;
      qrDraft(path);
      st.qr = {path, url: await signedUrl(path).catch(() => '')};
    } catch (e) { if (session === ctx.session()) st.qr = {error: e.message}; }
    if (session === ctx.session()) paint();
  }
  async function qrShow() {
    const st = s(), path = 'shamcash_qr_path' in st.draft ? st.draft.shamcash_qr_path : st.settings?.shamcash_qr_path, session = ctx.session();
    if (!path) return;
    try { if (!await ctx.verifyAccess()) return; const url = await signedUrl(path); if (session === ctx.session()) st.qr = {path, url}; }
    catch (e) { if (session === ctx.session()) st.qr = {error: e.message}; }
    if (session === ctx.session()) paint();
  }
  function qrClear() {
    const st = s();
    if ('shamcash_qr_path' in st.draft) delete st.draft.shamcash_qr_path; else qrDraft(null);
    st.qr = {}; paint();
  }

  // ---- writing -------------------------------------------------------------------------------------------------
  // The message is brought into view: in a long form it sits far below the field that was just edited.
  const showError = (form, message) => {
    const p = form.querySelector('[data-inv-error]');
    if (!p) return void (message && ctx.notify(message, {kind: 'error'}));
    p.textContent = message;
    if (message) { p.scrollIntoView({block: 'center'}); p.focus({preventScroll: true}); }
  };
  // The UUID of one intent lives here, not on the form: redrawing a form or reopening a sheet never makes a second
  // UUID for the same intent. It is repeated unchanged after a lost reply, replaced only when what is being sent
  // changed (a different intent), and forgotten only when the server answered (accepted or refused).
  const intents = new Map();
  function intent(key, payload) {
    const sent = JSON.stringify(payload), had = intents.get(key);
    if (had?.sent === sent) return had.id;
    const made = {id: crypto.randomUUID(), sent, payload};
    intents.set(key, made);
    return made.id;
  }
  const answered = (key, r) => { if (r && !r.error?.unknown) intents.delete(key); return r; };
  // One send at a time. The form is locked before anything is awaited (the access check is two calls), so a second
  // Enter or click finds it busy. `same`: the call carries a request UUID, so repeating it is safe.
  async function run(form, job, same = true) {
    if (ctx.isBusy()) return null;
    const submit = [...form.querySelectorAll('[type=submit]')].find(b => !b.closest('[hidden]')), label = submit?.innerHTML, controls = [...form.querySelectorAll('input,select,textarea,button')].filter(c => !c.disabled);
    ctx.setBusy(true); form.setAttribute('aria-busy', 'true'); form.dataset.held = '1'; controls.forEach(c => { c.disabled = true; });
    showError(form, '');
    if (submit) submit.innerHTML = '<svg class="icon inv-wait" aria-hidden="true"><use href="/console-assets/icons.svg#leaf"></use></svg><span>جارٍ التنفيذ…</span>';
    const restore = () => { ctx.setBusy(false); if (!form.isConnected) return; form.removeAttribute('aria-busy'); controls.forEach(c => { c.disabled = false; }); if (submit) submit.innerHTML = label; };
    try { if (!await ctx.verifyAccess()) { restore(); delete form.dataset.held; return null; } }
    catch (e) { restore(); delete form.dataset.held; showError(form, arabicError(e,'تعذّر التحقق من صلاحية الدخول. يمكن إعادة المحاولة.')); return null; }
    try { const out = await job(); ctx.setBusy(false); return {out}; }
    catch (e) {
      restore();
      // A lost reply keeps the form as it is (never redrawn): the same request can only be sent again.
      if (e.unknown) e.message = same ? UNKNOWN_SAME : UNKNOWN_REVISION; else delete form.dataset.held;
      return {error: e};
    }
  }
  // Money-moving and irreversible actions take a second step inside their form: the fields are locked and what will
  // be written is restated from the server's row. Returns true when the administrator is confirming that same content.
  function confirmed(form, payload, step) {
    const sent = JSON.stringify(payload);
    if (form.dataset.confirm === sent && form.querySelector('.inv-confirm')) return true;
    form.querySelector('.inv-confirm')?.remove();
    const foot = form.querySelector('.inv-form-foot');
    for (const c of form.querySelectorAll('input,select,textarea')) if (!c.disabled) { c.disabled = true; c.dataset.invLocked = '1'; }
    foot.hidden = true; foot.insertAdjacentHTML('beforebegin', sheets.confirmBox(step));
    form.dataset.confirm = sent;
    const box = form.querySelector('.inv-confirm');
    box.scrollIntoView({block: 'center'});
    (box.querySelector('[data-inv-ack]') || box.querySelector('[type=submit]')).focus({preventScroll: true});
    return false;
  }
  function unconfirm(form) {
    if (!form || form.dataset.held) return;
    form.querySelector('.inv-confirm')?.remove(); delete form.dataset.confirm;
    for (const c of form.querySelectorAll('[data-inv-locked]')) { c.disabled = false; delete c.dataset.invLocked; }
    const foot = form.querySelector('.inv-form-foot'); if (foot) foot.hidden = false;
    form.querySelector('input:not([type=radio]),textarea,select')?.focus({preventScroll: true});
  }
  const receipt = (title, lines, text) => ctx.openSheet(sheets.receiptSheet(title, lines, text));
  async function finish(done, key, changed) {
    ctx.setDirty(false); await ctx.closeSheet(); ctx.notify(done);
    s().changed = changed || ''; void loadOverview(ctx.session()); if (key) void loadList(key);
  }

  async function saveSettings(form) {
    const st = s(), saved = st.settings, patch = {...st.draft};
    if (!saved || !Object.keys(patch).length) return;
    const v = {...saved, ...patch};
    if (v.shamcash_enabled && (!v.shamcash_code || !v.shamcash_name)) return showError(form, 'لتفعيل شام كاش يلزم إدخال رمز الاستلام واسم الحساب المستلم.');
    for (const [min, max, title] of [['cash_deposit_min', 'cash_deposit_max', 'الإيداع النقدي'], ['shamcash_min', 'shamcash_max', 'شام كاش']])
      if (!Number.isFinite(Number(v[min] ?? 0)) || (v[max] != null && !Number.isFinite(Number(v[max])))) return showError(form, `حدود ${title}: يلزم كتابة أرقام صحيحة.`);
      else if (v[max] != null && !(Number(v[max]) > 0 && Number(v[max]) >= Number(v[min] || 0))) return showError(form, `حدود ${title}: الحد الأقصى يجب أن يكون أكبر من صفر ولا يقل عن الحد الأدنى.`);
    const r = await run(form, () => call('invest_admin_settings', {p_settings: {...patch, revision: saved.revision}}), false);
    if (!r) return;
    if (r.error) {
      if (!r.error.stale) return showError(form, r.error.message);
      // Someone else saved first: show the server's values, keep nothing local, and let the administrator decide again.
      st.draft = {}; st.qr = {}; st.settingsNotice = 'حُفظت إعدادات أحدث من جهة أخرى قبل حفظك، فلم يُحفظ تعديلك. هذه القيم الحالية على الخادم: يلزم مراجعتها ثم التعديل والحفظ من جديد.';
      await loadSettings(); return void loadOverview(ctx.session());
    }
    st.settings = r.out; st.draft = {}; st.settingsNotice = '';
    if (st.overview) st.overview.settings = r.out;
    paint(); ctx.notify('حُفظت إعدادات الاستثمار على الخادم.'); void loadOverview(ctx.session());
  }

  // ---- deposits ------------------------------------------------------------------------------------------------
  async function show(title, read, draw) {
    const mine = ++sheetRead;
    ctx.openSheet(sheets.loadingSheet(title));
    // Only this swap, skeleton to details, animates the content in; a redraw of an open sheet stays still.
    try { const row = await read(); if (mine === sheetRead && sheet.open) { draw(row); sheet.querySelector('.inv-sheet')?.classList.add('is-arriving'); } }
    catch (e) { if (mine === sheetRead && sheet.open) ctx.openSheet(sheets.failedSheet(title, failed(e))); }
  }
  const openDeposit = (id, notice = '') => show('طلب إيداع', () => call('invest_admin_deposit', {p_id: id}), d => { open = {kind: 'deposit', row: d}; ctx.openSheet(sheets.depositSheet(d, {notice}), {kind: 'deposit', id}); });
  function choose(target, html) {
    const box = sheet.querySelector('[data-inv-decision]'); if (!box) return;
    const now = box.querySelector('form');
    if (now?.dataset.held) return showError(now, now.getAttribute('aria-busy') ? '' : HELD);
    if (now && [target.getAttribute('aria-selected'), target.getAttribute('aria-pressed')].includes('true')) return void now.querySelector('input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[type=submit]')?.focus({preventScroll: true});
    target.parentElement.querySelectorAll('[role=tab]').forEach(t => t.setAttribute('aria-selected', String(t === target)));
    target.parentElement.querySelectorAll('[aria-pressed]').forEach(t => t.setAttribute('aria-pressed', String(t === target)));
    box.innerHTML = html; box.classList.remove('is-entering'); void box.offsetWidth; box.classList.add('is-entering');
    box.querySelector('input,select,textarea')?.focus({preventScroll: true});
    box.scrollIntoView({block: 'nearest', behavior: reduced() ? 'auto' : 'smooth'});
  }
  // The proof is private: a signed link for one minute, accepted only from the storage origin.
  async function openProof() {
    const d = open?.row, out = sheet.querySelector('[data-inv-proof]'), mine = sheetRead;
    if (!d?.proof?.path || !out) return;
    out.textContent = 'جارٍ تجهيز رابط خاص…';
    try {
      if (!await ctx.verifyAccess()) return void (out.textContent = '');
      const href = await signedUrl(d.proof.path, d.proof.bucket || 'invest-deposit-proofs');
      if (mine !== sheetRead || !out.isConnected) return;
      out.innerHTML = '<a class="button text" target="_blank" rel="noopener noreferrer">فتح المرفق الآن</a><small>رابط خاص صالح لدقيقة واحدة.</small>';
      out.querySelector('a').href = href;
      setTimeout(() => { if (out.isConnected && mine === sheetRead) out.textContent = 'انتهت صلاحية الرابط. يلزم طلبه من جديد.'; }, 55000);
    } catch (e) { if (out.isConnected) out.textContent = arabicError(e,'تعذّر تجهيز رابط الإثبات.'); }
  }
  async function decideShamcash(form) {
    const d = open?.row, kind = form.dataset.kind; if (!d) return;
    // Arabic and Persian digits become Latin, as the server does; it then accepts only A-Z a-z 0-9 . _ : / # -
    const digits = v => v.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0);
    const value = Number(form.elements.amount?.value), reference = digits(form.elements.reference?.value.trim() || '') || null, text = form.elements.note?.value.trim() || null;
    if (kind === 'confirm' && !(value > 0)) return showError(form, 'يلزم كتابة المبلغ الذي وصل فعلًا إلى حساب الاستلام.');
    if (kind === 'confirm' && !reference) return showError(form, 'يلزم كتابة مرجع التحويل كما يظهر في كشف الحساب.');
    if (kind === 'confirm' && !/^[A-Za-z0-9._:\/#-]+$/.test(reference)) return showError(form, 'مرجع التحويل أحرف لاتينية وأرقام فقط، مع . _ : / # - وبلا مسافات.');
    if (kind !== 'confirm' && !text) return showError(form, kind === 'reject' ? 'يلزم كتابة سبب الرفض.' : 'يلزم كتابة السؤال الموجَّه إلى صاحبة الطلب.');
    const payload = {p_id: d.id, p_revision: d.revision, p_action: kind, p_amount: kind === 'confirm' ? value : null, p_reference: kind === 'confirm' ? reference : null, p_note: kind === 'confirm' ? null : text};
    if (kind === 'confirm' && !confirmed(form, payload, sheets.shamcashConfirm(d, value, reference))) return;
    const key = 'shamcash:' + d.id, r = answered(key, await run(form, () => call('invest_admin_shamcash_decide', {...payload, p_request: intent(key, payload)})));
    if (!r) return;
    if (r.error) return r.error.stale ? openDeposit(d.id, STALE) : showError(form, r.error.message);
    const out = r.out || {};
    if (kind !== 'confirm') return finish(kind === 'reject' ? 'رُفض الطلب. لم يُردّ أي مبلغ خارج التطبيق.' : 'أُرسل طلب التوضيح إلى صاحبة الطلب.', 'deposits', d.id);
    s().changed = d.id; ctx.setDirty(false); void loadOverview(ctx.session()); void loadList('deposits');
    receipt('تم اعتماد الإيداع', [['الطلب', sheets.codeText(out.reference || d.reference)], ['صاحبة الطلب', sheets.text(out.user_name || d.user_name)], ['المبلغ المعتمد', sheets.money(out.confirmed_amount, out.currency || d.currency)],
      ['الحالة على الخادم', sheets.text(out.status_label || 'معتمد')]], 'أضاف الخادم المبلغ المعتمد إلى محفظة صاحبة الطلب بقيد واحد لا يتكرر.');
  }

  async function actOnCash(form) {
    const d = open?.row, kind = form.dataset.kind; if (!d) return;
    const captain = form.elements.captain?.value, reason = form.elements.reason?.value.trim();
    if (kind === 'assign' && !captain) return showError(form, 'يلزم اختيار الكابتن الذي سيستلم المبلغ.');
    if (kind !== 'assign' && !reason) return showError(form, kind === 'cancel' ? 'يلزم كتابة سبب الإلغاء.' : 'يلزم كتابة سبب التصحيح.');
    const payload = {p_id: d.id, p_revision: d.revision, p_action: kind, p_payload: kind === 'assign' ? {captain_id: captain} : {reason}};
    if (kind === 'reverse' && !confirmed(form, payload, sheets.reverseConfirm(d, reason))) return;
    const key = 'cash:' + d.id, r = answered(key, await run(form, () => call('invest_admin_cash_deposit', {...payload, p_request: intent(key, payload)})));
    if (!r) return;
    if (r.error) return r.error.stale ? openDeposit(d.id, STALE) : showError(form, r.error.message);
    const out = r.out || {};
    if (kind === 'cancel') return finish('أُلغي طلب الإيداع. لم يُكتب أي قيد.', 'deposits', d.id);
    s().changed = d.id; ctx.setDirty(false); void loadOverview(ctx.session()); void loadList('deposits');
    // Assigning keeps the request open: show the server's new state in place.
    if (kind === 'assign') { open = {kind: 'deposit', row: out}; ctx.notify('أُسند الطلب.'); return ctx.openSheet(sheets.depositSheet(out), {kind: 'deposit', id: out.id}); }
    receipt(d.channel === 'shamcash' ? 'تم تصحيح الإيداع' : 'تم عكس الإيداع', [['الطلب', sheets.codeText(out.reference || d.reference)], ['صاحبة الطلب', sheets.text(out.user_name || d.user_name)], ['المبلغ المعكوس', sheets.money(out.confirmed_amount ?? d.confirmed_amount, out.currency || d.currency)],
      ['الحالة على الخادم', sheets.text(out.status_label || '—')]], d.channel === 'shamcash' ? 'كتب الخادم قيد تصحيح واحدًا في المحفظة، وصار مرجع التحويل متاحًا لطلبه الصحيح.' : 'كتب الخادم قيد تصحيح في المحفظة وقيدًا مقابلًا في عهدة الكابتن، مرة واحدة.');
  }

  // ---- campaigns -----------------------------------------------------------------------------------------------
  const lookups = () => ({products: state.data.products || [], warehouses: state.data.warehouses || [], currency: s().settings?.currency || s().overview?.currency});
  const drawCampaign = (c, notice = '') => { open = {kind: 'campaign', row: c}; ctx.openSheet(sheets.campaignSheet(c, {notice, settings: s().settings})); };
  const openCampaign = (id, notice = '') => show('فرصة جماعية', () => call('invest_admin_campaign', {p_id: id}), c => drawCampaign(c, notice));
  function editCampaign(c) { open = {kind: 'campaign-edit', row: c, id: c?.id || crypto.randomUUID()}; ctx.openSheet(sheets.campaignForm(c, lookups()));
    // An open campaign keeps its numbers: only the title, the note and the closing time can change.
    if (c?.status === 'open') for (const el of document.querySelectorAll('#inv-campaign-form :is(input,select,textarea)')) if (!['title', 'note', 'closes_at'].includes(el.name)) el.disabled = true;
  }
  const whole = v => Number.isInteger(v) && v > 0;
  function campaignValues(form) {
    const f = form.elements, n = k => f[k].value === '' ? null : Number(f[k].value), picked = [...form.querySelectorAll('[name=warehouse]:checked')].map(i => i.value);
    return {title: f.title.value.trim(), note: f.note.value.trim() || null, product_id: f.product_id.value || null, batch_qty: n('batch_qty'), shares_total: n('shares_total'), unit_cost: n('unit_cost'), unit_profit: n('unit_profit'),
      min_shares: n('min_shares'), max_shares: n('max_shares'), opens_at: f.opens_at.value, closes_at: f.closes_at.value, warehouse_ids: picked.length ? picked : null};
  }
  async function saveCampaign(form) {
    const c = open?.row, v = campaignValues(form), m = sheets.campaignMath(v);
    const problem = !v.title ? 'يلزم كتابة عنوان الفرصة.' : !v.product_id ? 'يلزم اختيار منتج الدفعة.' : !whole(v.batch_qty) ? 'قطع الدفعة عدد صحيح أكبر من صفر.' : !whole(v.shares_total) ? 'عدد الحصص عدد صحيح أكبر من صفر.'
      : !(v.unit_cost > 0) ? 'كلفة القطعة مبلغ أكبر من صفر.' : !(v.unit_profit >= 0) || v.unit_profit === null ? 'يلزم كتابة الربح الثابت للقطعة.' : !whole(v.min_shares) ? 'أدنى حصص للمكتتبة عدد صحيح أكبر من صفر.'
      : !whole(v.max_shares) || v.max_shares < v.min_shares ? 'أقصى حصص للمكتتبة لا يقل عن الأدنى.' : v.max_shares > v.shares_total ? 'أقصى حصص للمكتتبة لا يتجاوز عدد الحصص.' : !v.closes_at ? 'يلزم تحديد موعد إغلاق الاكتتاب.'
      : !m?.exact ? 'سعر الحصة لا يخرج بكسر من منزلتين: يلزم تغيير عدد الحصص أو كلفة القطعة.' : '';
    if (problem) return showError(form, problem);
    let data;
    try { data = {...v, opens_at: damascusTime(v.opens_at), closes_at: damascusTime(v.closes_at)}; } catch (e) { return showError(form, e.message); }
    if (data.opens_at && data.closes_at <= data.opens_at) return showError(form, 'موعد الإغلاق يجب أن يكون بعد موعد الفتح.');
    const id = open.id, r = await run(form, () => call('invest_admin_campaign_save', {p_id: id, p_revision: c?.revision ?? 0, p_data: data}), false);
    if (!r) return;
    if (r.error) return r.error.stale ? openCampaign(id, STALE) : showError(form, r.error.message);
    s().changed = id; ctx.setDirty(false); ctx.notify(c?.status === 'open' ? 'حُفظ تعديل الفرصة على الخادم.' : 'حُفظت المسودة على الخادم.'); void loadList('campaigns');
    drawCampaign(r.out);
  }
  async function actOnCampaign(form) {
    const c = open?.row, kind = form.dataset.kind, reason = form.elements.reason?.value.trim(); if (!c) return;
    if (form.elements.reason && !reason) return showError(form, 'يلزم كتابة السبب.');
    const payload = {p_id: c.id, p_revision: c.revision, p_action: kind, p_payload: reason ? {reason} : {}};
    if (kind === 'cancel' && !confirmed(form, payload, sheets.campaignCancelConfirm(c, reason))) return;
    const key = 'campaign:' + c.id, r = answered(key, await run(form, () => call('invest_admin_campaign_action', {...payload, p_request: intent(key, payload)})));
    if (!r) return;
    if (r.error) return r.error.stale ? openCampaign(c.id, STALE) : showError(form, r.error.message);
    s().changed = c.id; ctx.setDirty(false); void loadOverview(ctx.session()); void loadList('campaigns');
    ctx.notify({open: 'فُتح الاكتتاب.', activate: 'فُعّلت الدفعة.', cancel: 'أُلغيت الفرصة ورُدّت الاكتتابات.', close: 'أُقفلت الفرصة.'}[kind] || 'تم.');
    drawCampaign(r.out || c);
  }

  // ---- wallets -------------------------------------------------------------------------------------------------
  const openStatement = (user, offset = 0, notice = '') => show('كشف محفظة الاستثمار', () => call('invest_admin_statement', {p_user: user, p_offset: offset}),
    st => { open = {kind: 'statement', user, offset, row: st}; ctx.openSheet(sheets.statementSheet(st, {notice, offset})); });
  // Is the correction entry of this request already in the statement? (Its entry points back at the request UUID.)
  async function adjustWritten(user, id) {
    const st = await call('invest_admin_statement', {p_user: user, p_offset: 0});
    return (st.rows || []).some(e => e.ref_id === id || e.id === id);
  }
  async function adjust(form) {
    const user = open?.user, f = form.elements, value = Number(f.amount.value), reason = f.reason.value.trim(); if (!user) return;
    if (!(value > 0)) return showError(form, 'يلزم كتابة مبلغ أكبر من صفر.');
    if (!reason) return showError(form, 'يلزم كتابة سبب التصحيح.');
    const debit = f.direction.value === 'debit', payload = {p_user: user, p_amount: debit ? -value : value, p_reason: reason}, key = 'adjust:' + user, sent = JSON.stringify(payload), before = intents.get(key);
    if (!confirmed(form, payload, sheets.adjustConfirm(open.row, value, debit, reason))) return;
    // This call has no revision: its UUID is the only guard. A request whose answer was lost is looked up in the
    // statement before a different entry may be sent in its place.
    if (before && before.sent !== sent) {
      if (ctx.isBusy()) return;
      ctx.setBusy(true);
      const there = await adjustWritten(user, before.id).catch(() => null);
      ctx.setBusy(false);
      if (there === null) return showError(form, 'طلب قيد سابق لم يُعرف مصيره، وتعذّر الآن قراءة الكشف للتحقق منه. لم يُرسل شيء. يمكن إعادة المحاولة بعد عودة الاتصال.');
      intents.delete(key);
      if (there) { ctx.setDirty(false); void loadOverview(ctx.session()); void loadList('wallets'); return openStatement(user, 0, 'القيد السابق الذي لم يصل جوابه مسجَّل على الخادم ويظهر في هذا الكشف. لم يُرسل القيد الجديد: يلزم مراجعة الكشف ثم تسجيله إن كان ما زال لازمًا.'); }
    }
    const id = intent(key, payload), r = answered(key, await run(form, () => call('invest_admin_adjust', {...payload, p_id: id})));
    if (!r) return;
    if (r.error?.unknown) {
      // Tell the administrator what the server holds, without redrawing the form.
      const there = await adjustWritten(user, id).catch(() => null);
      if (there) { intents.delete(key); s().changed = user; ctx.setDirty(false); void loadOverview(ctx.session()); void loadList('wallets'); return openStatement(user, 0, 'لم يصل جواب الخادم، لكن القيد مسجَّل عليه ويظهر في هذا الكشف. فلا يُسجَّل مرة ثانية.'); }
      return showError(form, there === false ? 'لم يصل جواب الخادم، والقيد لا يظهر في الكشف حتى الآن. يمكن إعادة المحاولة كما هو: يُرسل الطلب نفسه برقمه نفسه، فلا يُسجَّل مرتين.' : r.error.message);
    }
    if (r.error) return r.error.stale ? openStatement(user, 0, STALE) : showError(form, r.error.message);
    s().changed = user; ctx.setDirty(false); void loadOverview(ctx.session()); void loadList('wallets');
    return openStatement(user, 0, 'سُجّل قيد التصحيح على الخادم. هذا الكشف بعده.');
  }

  // ---- participations ------------------------------------------------------------------------------------------
  const openPosition = (id, notice = '') => show('مشاركة', () => call('invest_admin_position', {p_id: id}), p => { open = {kind: 'position', row: p}; ctx.openSheet(sheets.positionSheet(p, {notice, settings: s().settings})); });
  async function closePosition(form) {
    const p = open?.row, reason = form.elements.reason.value.trim(); if (!p) return;
    if (!reason) return showError(form, 'يلزم كتابة سبب الإقفال.');
    const payload = {p_id: p.id, p_revision: p.revision, p_reason: reason};
    if (!confirmed(form, payload, sheets.closeConfirm(p, reason))) return;
    const key = 'close:' + p.id, r = answered(key, await run(form, () => call('invest_admin_close_position', {...payload, p_request: intent(key, payload)})));
    if (!r) return;
    if (r.error) return r.error.stale ? openPosition(p.id, STALE) : showError(form, r.error.message);
    const out = r.out || {};
    s().changed = p.id; ctx.setDirty(false); void loadOverview(ctx.session()); void loadList('positions');
    receipt('أُقفلت المشاركة', [['المشاركة', sheets.codeText(out.reference || p.reference)], ['المستثمِرة', sheets.text(out.user_name || p.user_name)], ['الحالة على الخادم', sheets.text(out.status_label || 'مقفلة')],
      ['أصل مسترد حتى الآن', sheets.money(out.recovered_principal, out.currency || p.currency)], ['ربح محقق حتى الآن', sheets.money(out.realized_profit, out.currency || p.currency)]], 'ردّ الخادم أصل القطع غير المسوّاة مرة واحدة بلا ربح.');
  }

  // ---- baskets -------------------------------------------------------------------------------------------------
  function editBasket(id) { const b = id ? s().baskets.rows.find(x => x.id === id) : null; if (id && !b) return; open = {kind: 'basket', row: b, id: b?.id || crypto.randomUUID()}; ctx.openSheet(sheets.basketForm(b, lookups())); }
  async function saveBasket(form) {
    const b = open?.row, f = form.elements, items = [];
    for (const n of [1, 2, 3]) {
      const product = f['product_' + n].value, pieces = f['pieces_' + n].value;
      if (!product && !pieces) continue;
      if (!product || !whole(Number(pieces))) return showError(form, `المنتج ${n}: يلزم اختيار المنتج وكتابة عدد قطع صحيح أكبر من صفر.`);
      items.push({product_id: product, pieces: Number(pieces)});
    }
    if (!f.title.value.trim()) return showError(form, 'يلزم كتابة اسم السلة.');
    if (items.length < 2) return showError(form, 'السلة تحتاج منتجين على الأقل، وثلاثة على الأكثر.');
    if (new Set(items.map(i => i.product_id)).size !== items.length) return showError(form, 'كل مكوّن يجب أن يكون منتجًا مختلفًا.');
    const data = {title: f.title.value.trim(), note: f.note.value.trim() || null, status: f.status.value, items};
    const r = await run(form, () => call('invest_admin_basket_save', {p_id: open.id, p_revision: b?.revision ?? 0, p_data: data}), false);
    if (!r) return;
    if (r.error) { if (r.error.stale) { ctx.setDirty(false); await ctx.closeSheet(); ctx.notify('تغيّرت السلة على الخادم منذ فتحتها. حُدّثت القائمة: يلزم فتحها من جديد.', {kind: 'info'}); return loadList('baskets'); } return showError(form, r.error.message); }
    return finish('حُفظت السلة على الخادم.', 'baskets', open.id);
  }

  // ---- sales ---------------------------------------------------------------------------------------------------
  function openSale(id) { const row = s().sales.rows.find(x => x.order_item_id === id); if (!row) return; open = {kind: 'sale', row}; ctx.openSheet(sheets.saleSheet(row, {staff: state.data.staff || []})); }
  async function saveAttribution(form) {
    const x = open?.row, f = form.elements, attribution = f.attribution.value, text = f.note.value.trim(); if (!x) return;
    if (!attribution) return showError(form, 'يلزم تحديد من يُنسب إليه هذا البيع.');
    if (attribution === 'seller' && !f.seller.value && !x.seller_name) return showError(form, 'يلزم اختيار صاحبة البيع.');
    if (!text) return showError(form, 'يلزم كتابة سبب التصحيح.');
    const payload = {p_item: x.order_item_id, p_attribution: attribution, p_seller: attribution === 'seller' ? f.seller.value || null : null, p_note: text};
    const key = 'attribution:' + x.order_item_id, r = answered(key, await run(form, () => call('invest_admin_sale_attribution', {...payload, p_request: intent(key, payload)})));
    if (!r) return;
    // The row came from the list: when the server says it moved on, the list is read again and the sheet closes on it.
    if (r.error?.stale) { ctx.setDirty(false); await ctx.closeSheet(); ctx.notify('تغيّر هذا البند على الخادم منذ فتحته. حُدّثت القائمة: يلزم فتحه من جديد ثم اتخاذ القرار.', {kind: 'info'}); return loadList('sales'); }
    if (r.error) return showError(form, r.error.message);
    return finish('حُفظ إصدار جديد لنسبة البيع.', 'sales', x.order_item_id);
  }

  // ---- settlements ---------------------------------------------------------------------------------------------
  function confirmSettle() {
    const l = s().settlements;
    if (!s().settings?.settlement_enabled || !l.preview || l.previewLoading) return;
    open = {kind: 'settle', mode: l.mode}; ctx.openSheet(sheets.settleSheet(l.preview, l.mode));
  }
  async function runSettle(form) {
    const payload = {p_mode: form.dataset.mode === 'now' ? 'now' : 'closed_days'};
    const key = 'settle:' + payload.p_mode, r = answered(key, await run(form, () => call('invest_admin_run_settlement', {...payload, p_request: intent(key, payload)})));
    if (!r) return;
    if (r.error?.stale) {
      // What would be paid changed since the preview: read it again and show the new figures before any second try.
      await loadPreview(); const l = s().settlements;
      if (open?.kind === 'settle' && sheet.open && l.preview) ctx.openSheet(sheets.settleSheet(l.preview, l.mode, STALE));
      return;
    }
    if (r.error) return showError(form, r.error.message);
    const out = r.out || {};
    s().changed = out.id || ''; ctx.setDirty(false); void loadOverview(ctx.session()); void loadList('settlements'); void loadPreview();
    receipt('تمت التسوية', sheets.runLines(out, s().settlements.preview?.currency), 'كتب الخادم هذه المبالغ في المحافظ: الأصل المسترد والربح المحقق منفصلان، وكل ربط دُفع مرة واحدة.');
  }

  // ---- events --------------------------------------------------------------------------------------------------
  async function click(action, value, target) {
    const st = s();
    switch (action) {
      case 'inv-tab': return openTab(value);
      case 'inv-strip': return strip(value);
      case 'inv-confirm-back': return unconfirm(target.closest('form'));
      case 'inv-retry': st.missing = false; return load();
      case 'inv-open': {
        if (value.startsWith('att:')) { const [tab, filters] = ATTENTION[value.slice(4)] || []; return tab && openTab(tab, filters); }
        const [tab, status] = value.split(':');
        return openTab(tab, status ? {status} : null);
      }
      case 'inv-filter': { const [key, name, v = ''] = value.split(':'); st[key].filters[name] = v; st[key].offset = 0; return loadList(key); }
      case 'inv-clear': { const l = st[value]; if (!l?.filters) return; l.filters = {...blankInvest()[value].filters}; l.offset = 0; return loadList(value); }
      case 'inv-page': { const [key, way] = value.split(':'), l = st[key]; l.offset = Math.max(0, l.offset + (way === 'next' ? 50 : -50)); return loadList(key); }
      case 'inv-wallet-view': st.walletView = value === 'transfers' ? 'transfers' : 'wallets'; paint(); return loadList(st.walletView);
      case 'inv-statement': return openStatement(value);
      case 'inv-statement-page': return open?.kind === 'statement' && openStatement(open.user, Math.max(0, open.offset + (value === 'next' ? 50 : -50)));
      case 'inv-adjust': return open?.kind === 'statement' && choose(target, sheets.adjustForm(open.row?.currency));
      case 'inv-position': return openPosition(value);
      case 'inv-close': return open?.kind === 'position' && choose(target, sheets.closeForm());
      case 'inv-sale': return openSale(value);
      case 'inv-basket': return editBasket(value);
      case 'inv-basket-new': return editBasket('');
      case 'inv-settle-run': return confirmSettle();
      case 'inv-settle-mode': st.settlements.mode = value === 'now' ? 'now' : 'closed_days'; return loadPreview();
      case 'inv-settings-reset': st.draft = {}; st.settingsNotice = ''; st.qr = {}; return paint();
      case 'inv-qr-show': return qrShow();
      case 'inv-qr-clear': return qrClear();
      case 'inv-deposit': return openDeposit(value);
      case 'inv-proof': return openProof();
      case 'inv-decision': return open?.kind === 'deposit' && choose(target, sheets.decisionForm(open.row, value));
      case 'inv-campaign': return openCampaign(value);
      case 'inv-campaign-new': return editCampaign(null);
      case 'inv-campaign-edit': return open?.kind === 'campaign' && editCampaign(open.row);
      case 'inv-campaign-action': return open?.kind === 'campaign' && choose(target, sheets.campaignActionForm(open.row, value));
      case 'inv-cash-action': return open?.kind === 'deposit' && choose(target, sheets.cashForm(open.row, value, state.data.captains));
      case 'inv-product': return ctx.openProduct(value);
      case 'inv-terms-save': return terms.save(target);
      case 'inv-terms-retry': return terms.retry();
    }
  }
  function filter(input, now = false) {
    const [key, name] = (input.dataset.invFilter || '').split(':'), l = s()[key];
    if (!l) return;
    l.filters[name] = input.value.trim(); l.offset = 0;
    clearTimeout(timer);
    if (now) return loadList(key);
    timer = setTimeout(() => loadList(key), 350);
  }
  async function submit(form) {
    if (form.id === 'inv-settings-form') return saveSettings(form);
    if (form.id === 'inv-decide-form') return decideShamcash(form);
    if (form.id === 'inv-cash-form') return actOnCash(form);
    if (form.id === 'inv-campaign-form') return saveCampaign(form);
    if (form.id === 'inv-settle-form') return runSettle(form);
    if (form.id === 'inv-adjust-form') return adjust(form);
    if (form.id === 'inv-close-form') return closePosition(form);
    if (form.id === 'inv-attribution-form') return saveAttribution(form);
    if (form.id === 'inv-basket-form') return saveBasket(form);
    if (form.id === 'inv-campaign-action-form') return actOnCampaign(form);
  }
  function sheetInput(target) {
    const form = target.closest('form'); if (!form) return;
    // The acknowledgement of a duplicated reference unlocks the final button of the confirmation step.
    if (target.matches('[data-inv-ack]')) { const go = form.querySelector('.inv-confirm [type=submit]'); if (go) go.disabled = !target.checked; return; }
    if (form.id === 'inv-campaign-form') { const out = form.querySelector('[data-inv-campaign-preview]'); if (out) out.innerHTML = sheets.campaignPreview(campaignValues(form), lookups().currency); }
    if (form.id === 'inv-attribution-form' && target.name === 'attribution') { const box = form.querySelector('[data-inv-seller]'); if (box) box.hidden = target.value !== 'seller'; }
    if (form.id === 'inv-decide-form' && target.name === 'amount') { const hint = form.querySelector('[data-inv-differs]'), declared = Number(target.dataset.declared); if (hint) hint.textContent = target.value !== '' && Number.isFinite(declared) && Number(target.value) !== declared ? `يختلف عن المبلغ المصرَّح به (${N(declared)}). يُعتمد ما تكتبه أنت.` : ''; }
  }
  function reset() { clearTimeout(timer); for (const k of Object.keys(seq)) seq[k]++; sheetRead++; open = null; shown.clear(); intents.clear(); stripAt = 0; }
  // The eleven destinations are one tab list: the arrows move between them (right is the previous one in Arabic),
  // Home and End reach the ends, and only the chosen tab is in the Tab order.
  document.addEventListener('keydown', e => {
    const tab = e.target.closest?.('.inv-nav-track [role=tab]'); if (!tab || e.altKey || e.ctrlKey || e.metaKey) return;
    const tabs = [...tab.parentElement.querySelectorAll('[role=tab]')], at = tabs.indexOf(tab);
    const to = {ArrowLeft: at + 1, ArrowRight: at - 1, Home: 0, End: tabs.length - 1}[e.key];
    if (to == null) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    next.focus(); if (next !== tab) void openTab(next.dataset.value);
  });
  // «الاستثمار بهذا المنتج» inside the product studio (console-invest-product.js) shares this caller and its errors.
  const terms = investTermsController({sheet, call, verifyAccess: ctx.verifyAccess, isBusy: ctx.isBusy, setBusy: ctx.setBusy,
    settings: () => s().settings || s().overview?.settings || null, warehouses: () => (state.data.warehouses || []).map(w => ({id: w.id, name: w.name})),
    saved: () => { if (state.route === 'investments') { void loadOverview(); if (s().coverage.loaded) void loadList('coverage'); } }});
  // Changed settings wait in the page: another section keeps them, only closing the page loses them.
  return {load, click, filter, submit, setting, qrUpload, sheetInput, painted, reset, terms, draft: () => Object.keys(s().draft).length > 0, uploading: () => Boolean(s().qr.busy)};
}
