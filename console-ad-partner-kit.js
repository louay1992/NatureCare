// Shared pieces of the ads funding agency screens: badges, money in each currency's own decimals, one dialog that becomes
// a bottom sheet on phones and keeps its fields above the keyboard, and the owner's strong-session check.
import { escapeHTML as E } from './console-model.js';
import { icon } from './console-views.js';

const THREE = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);
const NONE = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'UGX', 'XAF', 'XOF', 'PYG']);
export const digits = (currency) => THREE.has(currency) ? 3 : NONE.has(currency) ? 0 : 2;
export const list = (value) => Array.isArray(value) ? value : [];
export const request = () => crypto.randomUUID();
export function amount(value, currency) {
  if (value == null || value === '') return '—';
  const n = Number(value), places = digits(currency);
  if (!Number.isFinite(n)) return '—';
  const text = new Intl.NumberFormat('en-US', { minimumFractionDigits: places, maximumFractionDigits: places }).format(n);
  return `<bdi class="ap-money" dir="ltr">${E(text)} ${E(currency || '')}</bdi>`;
}
export const tag = (label, tone = 'gray', symbol) =>
  `<span class="badge ads-badge ${E(tone)}">${symbol ? icon(symbol) : ''}<span>${E(label)}</span></span>`;

// The owner's agency actions change who may reach NatureCare or which account spends: they ask for the strong session first.
export async function ownerReady() {
  const mfa = globalThis.OwnerMfa;
  return mfa?.ensure ? await mfa.ensure() !== false : true;
}

export function createSheet(className = '') {
  const dialog = document.createElement('dialog');
  dialog.className = `ads-dialog ap-sheet ${className}`;
  dialog.setAttribute('aria-labelledby', 'ap-sheet-title');
  let back = null, submit = null, busy = false, forced = false;
  // One message strip that lives as long as the sheet, pinned under its title: a success stays in sight while the body
  // scrolls, and screen readers hear it even though the modal makes the rest of the page inert. A new body never
  // recreates it, so each message is announced once.
  const live = document.createElement('div');
  live.className = 'ap-sheet-live';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  live.dataset.apSheetLive = '';
  let speaking = 0;
  function speak(markup) {
    cancelAnimationFrame(speaking);
    live.innerHTML = '';
    if (markup) speaking = requestAnimationFrame(() => { live.innerHTML = markup; });
  }
  const viewport = window.visualViewport;
  function fit() {
    if (!dialog.open || !viewport) return;
    dialog.style.setProperty('--ads-visible-height', `${viewport.height}px`);
    const compact = viewport.height < window.innerHeight - 80;
    dialog.toggleAttribute('data-ads-viewport-compact', compact);
    if (compact) dialog.style.setProperty('--ads-visible-top', `${viewport.offsetTop + 8}px`);
    else dialog.style.removeProperty('--ads-visible-top');
  }
  viewport?.addEventListener('resize', fit);
  viewport?.addEventListener('scroll', fit);
  // A person cannot dismiss the sheet while it saves; the screen closes it itself once the save succeeded.
  function close({ force = false } = {}) {
    if (busy && !force) return;
    if (dialog.open) { forced = force; dialog.close(); }
  }
  // Chrome lets a page refuse Escape or the back gesture only once per click: a sheet that is still saving opens again
  // with its content, so the result of the save (such as a one-time invite link) is never lost.
  dialog.addEventListener('close', (event) => {
    const wasForced = forced;
    forced = false;
    if (busy && !wasForced) { event.stopImmediatePropagation(); dialog.showModal(); fit(); return; }
    submit = null; speak(''); dialog.innerHTML = '';
    // A paint may have replaced the button that opened the sheet: return focus to its successor with the same action.
    const { apAct: act, apId: id } = back?.dataset || {};
    const successor = !back?.isConnected && act
      ? document.querySelector(`[data-ap-act="${CSS.escape(act)}"]${id ? `[data-ap-id="${CSS.escape(id)}"]` : ''}`) : null;
    (back?.isConnected ? back : successor)?.focus?.({ preventScroll: true });
    back = null;
  });
  dialog.addEventListener('cancel', (event) => { if (busy) event.preventDefault(); });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-ap-close]')) close();
  });
  dialog.addEventListener('submit', async (event) => {
    const form = event.target.closest('form');
    if (!form || !submit || busy) return;
    event.preventDefault();
    const error = form.querySelector('[data-ap-sheet-error]');
    const button = form.querySelector('button[type="submit"]');
    const label = button?.querySelector('span');
    const before = label?.textContent;
    busy = true;
    if (error) { error.hidden = true; error.textContent = ''; }
    form.setAttribute('aria-busy', 'true');
    if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); if (label) label.textContent = button.dataset.busy || 'جارٍ الحفظ…'; }
    try {
      await submit(form, (text) => { if (label) label.textContent = text; });
    } catch (failure) {
      if (error) { error.textContent = failure?.message || 'تعذّر إكمال العملية. أعد المحاولة.'; error.hidden = false; error.focus?.(); }
    } finally {
      busy = false;
      if (form.isConnected) {
        form.removeAttribute('aria-busy');
        if (button) { button.disabled = false; button.removeAttribute('aria-busy'); if (label) label.textContent = before; }
      }
    }
  });
  return {
    dialog,
    get open() { return dialog.open; },
    show(title, body, onSubmit, { opener } = {}) {
      // A sheet that changes step keeps the element that first opened it, so closing returns focus there.
      if (!dialog.open) back = opener || document.activeElement;
      submit = onSubmit || null;
      dialog.innerHTML = `<header class="ads-dialog-head"><h2 id="ap-sheet-title">${E(title)}</h2>
        <button type="button" class="button icon-only text" data-ap-close aria-label="إغلاق">${icon('x')}</button></header>
        <div class="ads-dialog-body">${body}</div>`;
      dialog.querySelector('.ads-dialog-body').before(live);
      speak('');
      if (!dialog.isConnected) document.body.append(dialog);
      if (!dialog.open) dialog.showModal();
      fit();
      // A confirmation that cannot be undone starts on «إلغاء», so a second Enter never confirms it by accident.
      let first = dialog.querySelector('[autofocus], input:not([type=hidden]):not([disabled]), select, textarea, button[type="submit"]');
      if (first?.matches('button.danger[type="submit"]')) first = dialog.querySelector('.ads-command-actions [data-ap-close]') || first;
      first?.focus({ preventScroll: true });
    },
    replace(body, title) {
      const target = dialog.querySelector('.ads-dialog-body');
      if (target) target.innerHTML = body;
      if (title) { const heading = dialog.querySelector('#ap-sheet-title'); if (heading) heading.textContent = title; }
      speak('');
      submit = null;
      dialog.querySelector('[data-ap-focus]')?.focus({ preventScroll: true });
    },
    // Heard only: for results the screen already shows elsewhere.
    announce(text) { speak(`<span class="sr-only">${E(text)}</span>`); },
    // Seen and heard: the outcome of the step that just finished. The markup is the screen's own, already escaped.
    notify(markup) { speak(`<p class="ads-feedback success ap-done">${icon('check-circle')}<span>${markup}</span></p>`); },
    close: () => close({ force: true }),
    destroy() { busy = false; close(); viewport?.removeEventListener('resize', fit); viewport?.removeEventListener('scroll', fit); dialog.remove(); },
  };
}

export const sheetError = '<p class="form-error ads-inline-error" data-ap-sheet-error role="alert" tabindex="-1" hidden></p>';
// `close` is «رجوع» in a question, where «إلغاء» could be read as the action itself.
export const actions = (submitLabel, symbol = 'check', busyLabel = 'جارٍ الحفظ…', danger = false, close = 'إلغاء') =>
  `<div class="ads-command-actions"><button type="button" class="button secondary" data-ap-close>${E(close)}</button>
    <button type="submit" class="button ${danger ? 'danger' : 'primary'}" data-busy="${E(busyLabel)}">${icon(symbol)}<span>${E(submitLabel)}</span></button></div>`;

export function inviteLink(token) {
  return `${location.origin}/account-setup.html#partner-invite=${encodeURIComponent(token)}`;
}

// The invite form shared by «المستخدمون» and «حسابات الوسطاء»: a new agency, or a new representative for an existing one.
export function inviteFields(partners, chosen = '') {
  const active = list(partners).filter((p) => p.status === 'active');
  return `<div class="ads-command-grid ap-invite-grid">
    <label class="field"><span>الجهة</span><select name="partner_id" data-ap-partner-choice>
      <option value="">جهة جديدة</option>${active.map((p) => `<option value="${E(p.id)}"${p.id === chosen ? ' selected' : ''}>${E(p.name)}</option>`).join('')}</select></label>
    <label class="field" data-ap-new-partner${chosen ? ' hidden' : ''}><span>اسم الجهة الجديدة</span><input name="partner_name" maxlength="120" autocomplete="organization"
      placeholder="مثال: وكالة الضياء للتسويق"${chosen ? ' disabled' : ''}></label>
    <label class="field ap-wide"><span>بريد ممثل الجهة</span><input name="email" type="email" dir="ltr" inputmode="email" maxlength="254" autocomplete="off" required>
      <small>الدعوة مرتبطة بهذا البريد وهذه الجهة فقط، وتنتهي بعد 48 ساعة، وتُستخدم مرة واحدة.</small></label></div>`;
}
// Choosing an existing agency hides the new-agency name and takes it out of the form, so nothing typed there is ignored silently.
export function choosePartner(select) {
  const field = select.closest('form, .ap-invite-grid')?.querySelector('[data-ap-new-partner]');
  if (!field) return;
  field.hidden = Boolean(select.value);
  const input = field.querySelector('input');
  if (input) input.disabled = field.hidden;
}
export function invitePayload(form) {
  const fields = new FormData(form);
  const email = String(fields.get('email') || '').trim().toLowerCase();
  const partner = String(fields.get('partner_id') || '');
  const name = String(fields.get('partner_name') || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('أدخل بريدًا صحيحًا لممثل الجهة.');
  if (!partner && name.length < 2) throw new Error('اكتب اسم الجهة الجديدة أو اختر جهة موجودة.');
  return partner ? { partner_id: partner, email } : { partner_name: name, email };
}
export function inviteResult(invite) {
  const link = inviteLink(invite.token);
  return `<div class="ap-invite-result"><span class="round-icon ap-success-mark" aria-hidden="true">${icon('check')}</span>
    <h3>جهّزنا رابط الدعوة</h3>
    <p>أرسله بنفسك إلى <bdi dir="ltr">${E(invite.email)}</bdi> ممثلًا عن <strong>${E(invite.partner_name)}</strong>.
      يظهر الرابط الآن فقط؛ إن فقدته أعد إصدار الدعوة.</p>
    <label class="field"><span>رابط الدعوة</span><input data-ap-link readonly dir="ltr" value="${E(link)}"></label>
    <p class="muted">تنتهي الصلاحية ${E(new Intl.DateTimeFormat('ar-SY', { timeZone: 'Asia/Damascus', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(invite.expires_at)))}.</p>
    <div class="ads-command-actions"><button type="button" class="button secondary" data-ap-close>تم</button>
      <button type="button" class="button primary" data-ap-copy data-ap-focus>${icon('copy')}<span>نسخ الرابط</span></button></div></div>`;
}
export async function copyLink(button) {
  const input = button.closest('.ads-dialog, form, .ap-invite-result')?.querySelector('[data-ap-link]');
  if (!input) return;
  try {
    await navigator.clipboard.writeText(input.value);
  } catch {
    input.select();
    document.execCommand?.('copy');
  }
  const label = button.querySelector('span');
  const live = button.closest('.ads-dialog')?.querySelector('[data-ap-sheet-live]');
  if (live) { live.innerHTML = ''; requestAnimationFrame(() => { live.innerHTML = '<span class="sr-only">نُسخ رابط الدعوة.</span>'; }); }
  if (label) { label.textContent = 'نُسخ الرابط'; setTimeout(() => { if (label.isConnected) label.textContent = 'نسخ الرابط'; }, 2400); }
  button.classList.add('is-done');
}
