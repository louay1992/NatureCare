// Sheets of the investment centre: details, decisions and forms as pure HTML (the controller is console-invest.js).
// Every figure is the server's; a form only collects what the administrator decides, and the server refuses or accepts.
import {escapeHTML as E, number as N, date, change, counted} from './console-model.js';
import {button, icon} from './console-views.js';
import {sheetHead} from './console-forms.js';
import {contactLine, person as reach} from './console-contact.js';
import {damascusInput} from './console-sales-programme.js';
import {amount, code, count, pill, note, skeleton, errorBlock, table, cell, option, progress, share, person,
  CHANNELS, DEPOSIT_STATES, ROLES, MODELS, POSITION_STATES, CAMPAIGN_STATES, BASKET_STATES, ATTRIBUTIONS, SALE_STATES, LINK_STATES, LINK_REASONS, VOID_REASONS, SKIP_REASONS, RUN_MODES, TEAM_POLICIES} from './console-invest-views.js';

// Receipt values: escaped text, a code, or a server amount.
export const text = v => E(v ?? '—');
export const codeText = v => code(v);
export const money = (v, currency) => amount(v, currency);
export const formError = '<p class="form-error" role="alert" data-inv-error tabindex="-1"></p>';
export const footer = (label, style = 'primary', extra = '') => `<footer class="sheet-footer">${extra}${button('رجوع', 'close', '', 'secondary')}<button type="submit" class="button ${style}"><span>${E(label)}</span></button></footer>`;
export const facts = (rows, cls = '') => `<dl class="inv-facts${cls ? ' ' + cls : ''}">${rows.filter(Boolean).map(([label, html]) => `<div><dt>${E(label)}</dt><dd>${html}</dd></div>`).join('')}</dl>`;
export const block = (title, body, cls = '') => `<section class="inv-block${cls ? ' ' + cls : ''}"><h3>${E(title)}</h3>${body}</section>`;

export const loadingSheet = title => `${sheetHead(title, 'جارٍ القراءة من الخادم…')}<div class="sheet-body">${skeleton(5)}</div>`;
export const failedSheet = (title, message, retry = '') => `${sheetHead(title)}<div class="sheet-body">${errorBlock(message, retry || 'close')}</div>`;
const stale = text => text ? `<p class="inv-note warn inv-stale" role="status">${icon('arrows-clockwise')}<span>${E(text)}</span></p>` : '';
const textarea = (name, label, hint, max = 300) => `<label class="field wide"><span>${E(label)}</span><textarea name="${name}" rows="3" maxlength="${max}" required></textarea>${hint ? `<small>${E(hint)}</small>` : ''}</label>`;
const timeline = events => `<ol class="inv-timeline">${(events || []).map(e => `<li><i aria-hidden="true"></i><div><b>${E(e.label || e.kind || '—')}</b><small>${date(e.at)}${e.actor ? ' · ' + E(EVENT_ACTORS[e.actor] || e.actor) : ''}</small>${e.note ? `<p>${E(e.note)}</p>` : ''}</div></li>`).join('') || '<li class="inv-quiet">لا أحداث مسجّلة.</li>'}</ol>`;
const EVENT_ACTORS = {you: 'صاحبة الطلب', captain: 'الكابتن', admin: 'الإدارة', system: 'النظام'};
const choices = (label, items, action) => items.length === 1 ? `<div class="inv-actions">${items.map(([v, l]) => `<button type="button" class="button secondary" aria-pressed="false" data-action="${action}" data-value="${v}">${icon('note-pencil')}<span>${E(l)}</span></button>`).join('')}</div>`
  : `<div class="inv-seg inv-choices" role="group" aria-label="${E(label)}">${items.map(([v, l]) => `<button type="button" aria-pressed="false" data-action="${action}" data-value="${v}">${E(l)}</button>`).join('')}</div>`;

// ---- the confirmation step ---------------------------------------------------------------------------------------
// The second step of a money-moving or irreversible form: what will be written, restated from the server's row and
// the locked fields. `ack` (HTML) is a statement the administrator must tick before the final button is enabled.
export const confirmBox = ({title, lines, text = '', label, style = 'primary', ack = ''}) => `<section class="inv-confirm${style === 'danger' ? ' danger' : ''}" role="group" aria-label="${E(title)}">
  <h4>${icon(style === 'danger' ? 'warning-circle' : 'shield-check')}<span>${E(title)}</span></h4>${facts(lines, 'compact')}${text ? `<p>${E(text)}</p>` : ''}
  ${ack ? `<label class="inv-ack"><input type="checkbox" data-inv-ack><span>${ack}</span></label>` : ''}
  <div class="inv-confirm-foot"><button type="submit" class="button ${style}"${ack ? ' disabled' : ''}><span>${E(label)}</span></button><button type="button" class="button secondary" data-action="inv-confirm-back"><span>رجوع للتعديل</span></button></div></section>`;
const owner = (name, phone) => `<b>${E(name || '—')}</b>${phone ? ` <bdi>${E(phone)}</bdi>` : ''}`;
export function shamcashConfirm(d, value, reference) {
  const cur = d.currency, declared = d.shamcash?.declared_amount ?? d.amount, dups = d.duplicate_rows || [];
  return {title: 'المراجعة ثم تأكيد الاعتماد', label: 'نعم، اعتماد الإيداع',
    lines: [['الطلب', code(d.reference)], ['صاحبة الطلب', owner(d.user_name, d.user_phone)], ['يُضاف إلى محفظتها', amount(value, cur)],
      Number(declared) !== Number(value) ? ['المبلغ المصرَّح به', amount(declared, cur)] : null, ['مرجع التحويل المعتمد', code(reference)],
      d.shamcash?.reference && d.shamcash.reference !== reference ? ['المرجع المصرَّح به', code(d.shamcash.reference)] : null],
    text: 'يكتب الخادم قيدًا واحدًا في المحفظة ويُشعر صاحبة الطلب. لا يُلغى الاعتماد إلا بقيد تصحيح.',
    ack: dups.length ? `المرجع نفسه موجود في ${dups.map(r => code(r.reference)).join('، ')}. تحققتُ من كشف الحساب: هذا التحويل يخص هذا الطلب.` : ''};
}
export function reverseConfirm(d, reason) {
  const sham = d.channel === 'shamcash', cur = d.currency;
  return {title: sham ? 'المراجعة ثم تأكيد التصحيح' : 'المراجعة ثم تأكيد العكس', label: sham ? 'نعم، تصحيح الإيداع' : 'نعم، اعكس الإيداع', style: 'danger',
    lines: [['الطلب', code(d.reference)], ['صاحبة المحفظة', owner(d.user_name, d.user_phone)], ['يخرج من محفظتها', amount(d.confirmed_amount, cur)],
      sham ? (d.verified_reference ? ['مرجع يتحرر', code(d.verified_reference)] : null) : ['يخرج من عهدة الكابتن', `${amount(d.confirmed_amount, cur)}${d.cash?.captain_name ? ` <small>${E(d.cash.captain_name)}</small>` : ''}`], ['السبب', E(reason)]],
    text: 'يُرفض إذا كان المتاح في المحفظة أقل من المبلغ. لا يردّ مالًا خارج التطبيق، ولا يُكرَّر.'};
}
export function adjustConfirm(st, value, debit, reason) {
  const cur = st?.currency, u = st?.user || {};
  return {title: 'المراجعة ثم تأكيد القيد', label: debit ? 'نعم، اخصم المبلغ' : 'نعم، إضافة المبلغ', style: debit ? 'danger' : 'primary',
    lines: [['صاحبة المحفظة', owner(u.name, u.phone)], ['القيد', debit ? 'خصم من المحفظة' : 'إضافة إلى المحفظة'],
      ['المبلغ', `<span class="inv-signed ${debit ? 'out' : 'in'}"><bdi>${change(debit ? -value : value)}</bdi></span> <small>${E(cur || 'ل.س')}</small>`], ['المتاح الآن', amount(st?.wallet?.available, cur)], ['السبب', E(reason)]],
    text: 'قيد التصحيح لا يُحذف ولا يُعدَّل بعد تسجيله، ويظهر لصاحبة المحفظة في كشفها.'};
}
export function closeConfirm(p, reason) {
  return {title: 'المراجعة ثم تأكيد الإقفال', label: 'نعم، أقفل المشاركة', style: 'danger',
    lines: [['المشاركة', code(p.reference)], ['المستثمِرة', owner(p.user_name, p.user_phone)], ['أصل يُرد إلى محفظتها', amount(p.remaining_principal, p.currency)], ['ربح عن القطع غير المسوّاة', 'لا شيء'], ['السبب', E(reason)]],
    text: 'المبلغ المعروض هو الأصل الباقي كما قرأه الخادم. يحسبه الخادم من جديد لحظة الإقفال، وما يكتبه هو المرجع. لا رجوع عن الإقفال.'};
}
export function campaignCancelConfirm(c, reason) {
  // Only subscriptions still held are refunded; their amounts are the server's, listed in the sheet above.
  const held = (c.subscribers || []).filter(r => !r.status || r.status === 'held'), total = held.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  return {title: 'المراجعة ثم تأكيد الإلغاء', label: 'نعم، إلغاء الفرصة', style: 'danger',
    lines: [['الفرصة', `${E(c.title || '—')} ${code(c.reference)}`], ['اكتتابات تُرد', counted(held.length, 'اكتتاب')], ['حصص مكتتبة', count(c.subscribed_shares)],
      ['يُرد إلى المحافظ', held.length ? amount(total, c.currency) : 'لا شيء'], ['السبب', E(reason)]],
    text: 'المجموع من مبالغ المكتتبات المعروضة أعلاه. يردّ الخادم كل اكتتاب إلى محفظة صاحبته مرة واحدة، وتُغلق الفرصة نهائيًا.'};
}

// ---- deposits --------------------------------------------------------------------------------------------------
// The decision form of a Sham Cash request. Nothing is prefilled: the reviewer types what she saw in the receiving account.
export function decisionForm(d, kind) {
  const declared = d.shamcash?.declared_amount ?? d.amount;
  if (kind === 'confirm') return `<form id="inv-decide-form" class="inv-form" data-kind="confirm" novalidate>
    ${note('الصورة وحدها ليست دليلًا على وصول المبلغ. يكون الاعتماد بعد ظهور التحويل نفسه في حساب الاستلام.', 'warn')}
    <div class="form-grid"><label class="field"><span>المبلغ الذي وصل فعلًا (${E(d.currency || 'ل.س')})</span><input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" dir="ltr" required data-declared="${E(declared ?? '')}" autocomplete="off"><small data-inv-differs></small></label>
    <label class="field"><span>مرجع التحويل كما في كشف الحساب</span><input name="reference" dir="ltr" maxlength="120" required autocomplete="off" spellcheck="false"><small>يلزم كتابته من كشف حساب شام كاش، لا من كلام صاحبة الطلب. أحرف لاتينية وأرقام و . _ : / # - فقط.</small></label></div>
    ${formError}<footer class="inv-form-foot"><button type="submit" class="button primary"><span>اعتماد الإيداع</span></button><small>يُضاف المبلغ المعتمد إلى المحفظة مرة واحدة، والمرجع الواحد يُعتمد في طلب واحد فقط.</small></footer></form>`;
  if (kind === 'need_info') return `<form id="inv-decide-form" class="inv-form" data-kind="need_info" novalidate>
    <div class="form-grid">${textarea('note', 'السؤال الموجَّه إلى صاحبة الطلب', 'يظهر لها داخل الطلب كما تكتبه، ويبقى الطلب مفتوحًا حتى تجيب.')}</div>
    ${formError}<footer class="inv-form-foot"><button type="submit" class="button primary"><span>إرسال طلب التوضيح</span></button></footer></form>`;
  return `<form id="inv-decide-form" class="inv-form" data-kind="reject" novalidate>
    ${note('الرفض لا يردّ أي مبلغ خارج التطبيق. إن كان المال قد حُوّل فعلًا فمعالجته تجري خارج هذا النظام.', 'warn')}
    <div class="form-grid">${textarea('note', 'سبب الرفض', 'يظهر لصاحبة الطلب كما تكتبه.')}</div>
    ${formError}<footer class="inv-form-foot"><button type="submit" class="button danger"><span>رفض الطلب</span></button></footer></form>`;
}
// Administrative actions on a cash request: the server decides whether each is still allowed.
export function cashForm(d, kind, captains = []) {
  const reason = (label, hint) => `<div class="form-grid">${textarea('reason', label, hint)}</div>`;
  if (kind === 'assign') return `<form id="inv-cash-form" class="inv-form" data-kind="assign" novalidate>
    <div class="form-grid"><label class="field wide"><span>الكابتن الذي سيستلم المبلغ</span><select name="captain" required><option value="">اختيار كابتن…</option>${captains.filter(c => c.active !== false).map(c => option(c.id, c.name)).join('')}</select><small>الكابتن الحالي: ${E(d.cash?.captain_name || 'غير مسند')}. المحفظة لا تتغير بالإسناد.</small></label></div>
    ${formError}<footer class="inv-form-foot"><button type="submit" class="button primary"><span>إسناد الطلب</span></button></footer></form>`;
  if (kind === 'cancel') return `<form id="inv-cash-form" class="inv-form" data-kind="cancel" novalidate>
    ${note('الإلغاء متاح قبل تسليم النقد فقط. لا يُكتب أي قيد في المحفظة ولا في عهدة الكابتن.', 'calm', 'shield-check')}${reason('سبب الإلغاء', 'يظهر لصاحبة الطلب في مجرى طلبها.')}
    ${formError}<footer class="inv-form-foot"><button type="submit" class="button danger"><span>إلغاء طلب الإيداع</span></button></footer></form>`;
  // A confirmed Sham Cash approval is corrected by the same call: one wallet entry, and its reference becomes free again.
  const sham = d.channel === 'shamcash';
  return `<form id="inv-cash-form" class="inv-form" data-kind="reverse" novalidate>
    ${note(sham ? 'التصحيح يكتب قيد تصحيح واحدًا في المحفظة ويحرّر مرجع التحويل ليُعتمد في طلبه الصحيح. يُرفض إذا كان المتاح في المحفظة أقل من المبلغ، ولا يردّ مالًا خارج التطبيق.'
      : 'العكس يكتب قيد تصحيح واحدًا في المحفظة وقيدًا مقابلًا في عهدة الكابتن. يُرفض العكس إذا كان المتاح في المحفظة أقل من المبلغ.', 'warn')}${reason(sham ? 'سبب التصحيح' : 'سبب العكس', 'يُحفظ في السجل وفي مجرى الطلب.')}
    ${formError}<footer class="inv-form-foot"><button type="submit" class="button danger"><span>${sham ? 'تصحيح الإيداع' : 'عكس الإيداع'}</span></button></footer></form>`;
}
export function depositSheet(d, {notice = ''} = {}) {
  const sc = d.shamcash, c = d.cash, cur = d.currency, dest = sc?.destination || {}, dups = d.duplicate_rows || [];
  const who = facts([['صاحبة الطلب', `<b>${E(d.user_name || '—')}</b>${d.user_role ? ` <small>${E(ROLES[d.user_role] || d.user_role)}</small>` : ''}`], ['الموبايل', contactLine(d.user_phone, d.user_name || '') || '—'],
    ['المبلغ المطلوب', amount(d.amount, cur)], ['المبلغ المعتمد', d.confirmed_amount == null ? '<span class="inv-none">لم يُعتمد بعد</span>' : amount(d.confirmed_amount, cur)], d.verified_reference ? ['المرجع المعتمد', code(d.verified_reference)] : null,
    ['أُنشئ', date(d.created_at)], ['آخر تحديث', date(d.updated_at)], d.cancel_reason ? ['سبب الإلغاء', E(d.cancel_reason)] : null]);
  const reversed = d.reversed ? `<section class="inv-block inv-reversed" role="status"><h3>${icon('arrows-clockwise')}صُحّح هذا الإيداع بقيد عكسي</h3>${facts([['وقت التصحيح', date(d.reversed.at)], ['السبب', E(d.reversed.reason || '—')]], 'compact')}<p>${sc ? 'المبلغ خرج من المحفظة بقيد تصحيح واحد، ومرجع التحويل صار متاحًا لطلبه الصحيح.' : 'المبلغ خرج من المحفظة ومن عهدة الكابتن بقيدين مقابلين.'} الطلب يبقى «معتمدًا» في السجل، ولا يُصحَّح مرة ثانية.</p></section>` : '';
  const shamcash = sc ? block('وجهة التحويل وقت بدء الطلب', facts([['رمز الاستلام', code(dest.code)], ['اسم الحساب', E(dest.name || '—')], dest.instructions ? ['التعليمات', E(dest.instructions)] : null], 'compact')
      + '<p class="inv-quiet">نسخة محفوظة مع الطلب: لا يغيّرها تعديل الإعدادات لاحقًا.</p>')
    + block('ما صرّحت به صاحبة الطلب', facts([['مرجع التحويل', code(sc.reference)], ['المبلغ المصرَّح به', amount(sc.declared_amount, cur)], ['أُرسل', date(sc.submitted_at)],
      sc.info_request ? ['آخر طلب توضيح', E(sc.info_request)] : null, sc.reject_reason ? ['سبب الرفض', E(sc.reject_reason)] : null], 'compact'))
    + block('إثبات التحويل', d.proof?.path ? `<div class="inv-proof"><button type="button" class="button secondary" data-action="inv-proof">${icon('eye')}<span>عرض إثبات التحويل</span></button><span data-inv-proof aria-live="polite"></span></div><p class="inv-quiet">ملف خاص: يُفتح برابط مؤقت صالح لدقيقة واحدة.</p>` : '<p class="inv-quiet">لم يُرفق إثبات مع هذا الطلب.</p>')
    + (dups.length ? `<section class="inv-block inv-dup" role="alert"><h3>${icon('warning-circle')}المرجع نفسه موجود في طلب آخر</h3><ul>${dups.map(r => `<li>${code(r.reference)}<span>${E(r.user_name || '—')}</span>${pill(DEPOSIT_STATES, r.status)}${amount(r.amount, cur)}</li>`).join('')}</ul><p>المرجع الواحد يُعتمد في طلب واحد فقط. يلزم التحقق أيّ الطلبين صاحب التحويل قبل أي قرار.</p></section>` : '') : '';
  const cash = c ? block('الاستلام النقدي', facts([['المنطقة', E([c.area, c.province].filter(Boolean).join(' · ') || '—')], ['الكابتن', c.captain_name ? `<b>${reach('الكابتن', c.captain_name, c.captain_phone)}</b>` : '<span class="inv-none">غير مسند</span>'],
      ['جهة التواصل', reach('', c.contact_name, c.contact_phone) || '—'], c.note ? ['ملاحظة صاحبة الطلب', E(c.note)] : null, c.confirmed_at ? ['أكّده الكابتن', date(c.confirmed_at)] : null,
      c.difference_reason ? ['سبب اختلاف المبلغ', E(c.difference_reason)] : null, c.decline_reason ? ['سبب تعذّر الاستلام', E(c.decline_reason)] : null,
      d.custody_before != null || d.custody_after != null ? ['عهدة الكابتن', `<span class="inv-move">${count(d.custody_before)}${icon('arrow-left')}${count(d.custody_after)}</span> <small>${E(cur || '')}</small>`] : null], 'compact')) : '';
  const decide = sc && ['pending_review', 'needs_info'].includes(d.status) ? block('القرار', `${choices('قرار المراجعة', [['confirm', 'اعتماد'], ['need_info', 'طلب توضيح'], ['reject', 'رفض']], 'inv-decision')}<div data-inv-decision><p class="inv-quiet">يلزم اختيار القرار لتظهر حقوله. لا يتغير شيء قبل أن يؤكده الخادم.</p></div>`, 'inv-decide') : '';
  const cashActions = c && d.status === 'pending' ? [['assign', 'إسناد إلى كابتن آخر'], ['cancel', 'إلغاء الطلب']] : d.status === 'confirmed' && !d.reversed ? [['reverse', sc ? 'تصحيح الإيداع' : 'عكس الإيداع']] : [];
  const manage = cashActions.length ? block('إجراء إداري', `${choices('إجراء على الطلب', cashActions, 'inv-cash-action')}<div data-inv-decision><p class="inv-quiet">${d.status !== 'confirmed' ? 'الإلغاء متاح قبل تسليم النقد فقط.' : sc ? 'يُستعمل حين يُعتمد التحويل على طلب خطأ. يبقى متاحًا حتى والقسم مغلق.' : 'العكس يكتب قيد تصحيح في المحفظة وقيدًا مقابلًا في عهدة الكابتن.'}</p></div>`, 'inv-decide') : '';
  return `${sheetHead('طلب إيداع ' + (d.reference || ''), (CHANNELS[d.channel] || '') + ' · ' + (d.user_name || ''))}<div class="sheet-body inv-sheet">${stale(notice)}
   <div class="inv-sheet-state">${pill(DEPOSIT_STATES, d.status, d.status_label)}<span class="inv-quiet">${E(CHANNELS[d.channel] || '')}</span></div>${reversed}${who}${shamcash}${cash}${block('مجرى الطلب', timeline(d.events))}${decide}${manage}</div>
   <footer class="sheet-footer">${button('إغلاق', 'close', '', 'secondary')}</footer>`;
}

// ---- campaigns -------------------------------------------------------------------------------------------------
const numberField = (name, label, value, hint = '', attrs = 'min="1" step="1" inputmode="numeric"') => `<label class="field"><span>${E(label)}</span><input name="${name}" type="number" dir="ltr" value="${E(value ?? '')}" ${attrs} autocomplete="off">${hint ? `<small>${E(hint)}</small>` : ''}</label>`;
const warehousePicker = (warehouses, picked, hint) => `<fieldset class="inv-pick wide"><legend>نطاق المستودعات</legend><div>${warehouses.map(w => `<label><input type="checkbox" name="warehouse" value="${E(w.id)}"${(picked || []).includes(w.id) ? ' checked' : ''}><span>${E(w.name)}</span></label>`).join('') || '<span class="inv-quiet">لا مستودعات معرّفة.</span>'}</div><small>${E(hint)}</small></fieldset>`;
// Exact money for the live preview: the share price must come out with at most two decimals.
export function campaignMath(v) {
  const batch = Number(v.batch_qty), shares = Number(v.shares_total), cost = Number(v.unit_cost), profit = Number(v.unit_profit);
  if (!(batch > 0 && shares > 0 && cost > 0)) return null;
  return {price: batch * cost / shares, exact: Number.isInteger(batch) && Number.isInteger(shares) && (batch * Math.round(cost * 100)) % shares === 0, principal: batch * cost,
    profit: profit >= 0 ? batch * profit : null, shareProfit: profit >= 0 ? batch * profit / shares : null};
}
export function campaignPreview(v, currency) {
  const m = campaignMath(v), cur = currency || 'ل.س', money = x => x == null ? '<span class="inv-none">—</span>' : `<bdi>${N(x)}</bdi> <small>${E(cur)}</small>`;
  return `<dl class="inv-facts compact two"><div><dt>سعر الحصة</dt><dd>${m ? `<bdi data-inv-share-price>${N(m.price)}</bdi> <small>${E(cur)}</small>` : '<span class="inv-none" data-inv-share-price>—</span>'}</dd></div>
    <div><dt>أصل الدفعة كاملة</dt><dd>${money(m?.principal)}</dd></div><div><dt>الربح الثابت عند اكتمال بيع الدفعة</dt><dd>${money(m?.profit)}</dd></div><div><dt>ربح الحصة عند اكتمال بيع الدفعة</dt><dd>${money(m?.shareProfit)}</dd></div></dl>
    ${m && !m.exact ? note('سعر الحصة لا يخرج بكسر من منزلتين: يلزم تغيير عدد الحصص أو كلفة القطعة.', 'warn') : ''}<p class="inv-quiet">معاينة من الأرقام المكتوبة. الخادم يحسبها من جديد عند الحفظ، وحسابه هو المرجع.</p>`;
}
export function campaignForm(c, {products = [], warehouses = [], currency} = {}) {
  const v = c || {}, when = x => x ? damascusInput(x) : '';
  return `${v.status === 'open' ? sheetHead('تعديل فرصة مفتوحة ' + (c.reference || ''), 'الاكتتاب مفتوح: يُعدَّل العنوان والملاحظة وموعد الإغلاق فقط. الأرقام ثابتة.') : sheetHead(c ? 'تحرير مسودة ' + (c.reference || '') : 'فرصة جماعية جديدة', 'تُحفظ مسودة لا تراها المستثمِرات حتى تفتح الاكتتاب.')}<form id="inv-campaign-form" class="inv-form-sheet" novalidate><div class="sheet-body inv-sheet">
   <div class="form-grid"><label class="field wide"><span>عنوان الفرصة</span><input name="title" maxlength="120" value="${E(v.title ?? '')}" required autocomplete="off"></label>
    <label class="field wide"><span>المنتج</span><select name="product_id" required><option value="">اختيار المنتج…</option>${products.map(p => option(p.id, p.name, v.product?.id)).join('')}</select></label>
    ${numberField('batch_qty', 'قطع الدفعة', v.batch_qty, 'كمية واحدة تُشترى وتُباع كاملة.')}${numberField('shares_total', 'عدد الحصص', v.shares_total, 'يثبت عند التفعيل.')}
    ${numberField('unit_cost', 'كلفة القطعة (' + (currency || 'ل.س') + ')', v.unit_cost, '', 'min="0.01" step="0.01" inputmode="decimal"')}${numberField('unit_profit', 'ربح ثابت للقطعة (' + (currency || 'ل.س') + ')', v.unit_profit, 'يُدفع عن كل قطعة تُباع وتُحصَّل.', 'min="0" step="0.01" inputmode="decimal"')}
</div>
   <section class="inv-block inv-live" aria-live="polite"><h3>معاينة الأرقام</h3><div data-inv-campaign-preview>${campaignPreview(v, currency)}</div></section>
   <div class="form-grid">${numberField('min_shares', 'أدنى حصص للمكتتبة', v.min_shares)}${numberField('max_shares', 'أقصى حصص للمكتتبة', v.max_shares)}
    <label class="field"><span>يفتح الاكتتاب (توقيت دمشق)</span><input name="opens_at" type="datetime-local" value="${when(v.opens_at)}"><small>يمكن تركه فارغًا ليبدأ عند فتحك للاكتتاب.</small></label>
    <label class="field"><span>يغلق الاكتتاب (توقيت دمشق)</span><input name="closes_at" type="datetime-local" value="${when(v.closes_at)}" required></label>
    ${warehousePicker(warehouses, v.warehouse_ids, 'بلا اختيار: كل المستودعات. البيع من خارج النطاق لا يُحسب للدفعة.')}
    <label class="field wide"><span>ملاحظة تظهر للمستثمِرات (اختيارية)</span><textarea name="note" rows="2" maxlength="300">${E(v.note ?? '')}</textarea></label></div>${formError}</div>${footer(v.status === 'open' ? 'حفظ التعديل' : 'حفظ المسودة')}</form>`;
}
const CAMPAIGN_ACTIONS = {
  open: ['فتح الاكتتاب', 'تأكيد فتح الاكتتاب', 'primary', 'يُعرض الاكتتاب للمستثمِرات فور التأكيد. بعد الفتح لا تُعدَّل أرقام الفرصة.'],
  activate: ['تفعيل الدفعة', 'تأكيد تفعيل الدفعة', 'primary', 'يثبّت عدد الحصص والدفعة، ومن هذه اللحظة تُحسب مبيعات الدفعة المؤهلة. لا رجوع عن التفعيل.'],
  cancel: ['إلغاء الفرصة', 'تأكيد إلغاء الفرصة', 'danger', 'يُردّ كل اكتتاب إلى محفظة صاحبته مرة واحدة، وتُغلق الفرصة نهائيًا. متاح قبل التفعيل فقط.'],
  close: ['إقفال الفرصة', 'تأكيد إقفال الفرصة', 'danger', 'يُقفل الفرصة بعد تسوية كامل الدفعة، ويُدفع باقي التقريب مرة واحدة.'],
};
export function campaignActionForm(c, kind) {
  const [, label, style, text] = CAMPAIGN_ACTIONS[kind] || CAMPAIGN_ACTIONS.open, reason = kind === 'cancel' || kind === 'close';
  return `<form id="inv-campaign-action-form" class="inv-form" data-kind="${E(kind)}" novalidate>${note(text, style === 'danger' ? 'warn' : 'calm', style === 'danger' ? 'warning-circle' : 'shield-check')}
    ${reason ? `<div class="form-grid">${textarea('reason', kind === 'cancel' ? 'سبب الإلغاء' : 'سبب الإقفال', 'يُحفظ في السجل ويظهر في مجرى الفرصة.')}</div>` : ''}
    ${formError}<footer class="inv-form-foot"><button type="submit" class="button ${style}"><span>${label}</span></button></footer></form>`;
}
export function campaignSheet(c, {notice = '', settings} = {}) {
  const can = c.can || {}, cur = c.currency, subs = c.subscribers || [], left = Number(c.remaining_shares) || 0;
  const offered = {draft: ['open', 'cancel'], open: ['activate', 'cancel'], active: ['close']}[c.status] || [];
  const why = {activate: left ? `التفعيل ينتظر اكتتاب كل الحصص: باقٍ ${counted(left, 'حصة')}.` : 'الخادم لا يسمح بالتفعيل الآن.',
    close: settings?.early_close_enabled ? 'الإقفال متاح بعد تسوية كامل الدفعة.' : 'الإقفال متاح بعد تسوية كامل الدفعة. الإقفال وفي الدفعة قطع غير مباعة ينتظر قرار المالك.',
    cancel: 'الإلغاء متاح قبل التفعيل فقط.', open: 'الخادم لا يسمح بفتح الاكتتاب الآن.'};
  const buttons = offered.map(k => `<button type="button" class="button ${CAMPAIGN_ACTIONS[k][2] === 'danger' ? 'danger' : 'secondary'}" aria-pressed="false" data-action="inv-campaign-action" data-value="${k}"${can[k] ? '' : ' disabled'}><span>${CAMPAIGN_ACTIONS[k][0]}</span></button>`).join('');
  const blocked = offered.filter(k => !can[k]).map(k => `<p class="inv-quiet inv-why">${icon('shield-check')}<span>${E(why[k])}</span></p>`).join('');
  return `${sheetHead(c.title || 'فرصة جماعية', (c.reference || '') + (c.product?.name ? ' · ' + c.product.name : ''))}<div class="sheet-body inv-sheet">${stale(notice)}
   <div class="inv-sheet-state">${pill(CAMPAIGN_STATES, c.status, c.status_label)}${c.status === 'draft' ? button('تحرير المسودة', 'inv-campaign-edit', '', 'text', 'pencil-simple') : c.status === 'open' ? button('تعديل العنوان والموعد', 'inv-campaign-edit', '', 'text', 'pencil-simple') : ''}</div>
   ${facts([['سعر الحصة', amount(c.share_price, cur)], ['الحصص', counted(c.shares_total, 'حصة')], ['قطع الدفعة', counted(c.batch_qty, 'قطعة')], ['كلفة القطعة', amount(c.unit_cost, cur)], ['ربح ثابت للقطعة', amount(c.unit_profit, cur)],
     ['حدود المكتتبة', `من <bdi>${N(c.min_shares)}</bdi> إلى ${counted(c.max_shares, 'حصة', '', { after: true })}`], ['يفتح الاكتتاب', date(c.opens_at)], ['يغلق الاكتتاب', date(c.closes_at)], c.activated_at ? ['فُعّلت', date(c.activated_at)] : null, c.closed_at ? ['أُقفلت', date(c.closed_at)] : null,
     ['قطع مباعة من الدفعة', count(c.sold_units)], ['قطع مسوّاة', count(c.settled_units)], ['المستودعات', c.warehouses?.length ? E(c.warehouses.join('، ')) : 'كل المستودعات']])}
   ${c.note ? `<p class="inv-quiet">${E(c.note)}</p>` : ''}
   ${block('الاكتتاب', `${share(c.subscribed_shares, c.shares_total)}<p class="inv-quiet">${left ? `باقٍ ${counted(left, 'حصة')} حتى يكتمل الاكتتاب.` : 'اكتملت الحصص كلها.'}</p>`)}
   ${block('المكتتبات', subs.length ? table(['المستثمِرة', 'حصص', 'المبلغ', 'الحالة'], subs.map(r => `<tr>${cell('المستثمِرة', `<b>${E(r.user_name || '—')}</b>`)}${cell('حصص', count(r.shares), 'inv-end')}${cell('المبلغ', amount(r.amount, cur), 'inv-end')}${cell('الحالة', pill(POSITION_STATES, r.status))}</tr>`), 'compact') : '<p class="inv-quiet">لا مكتتبات بعد.</p>')}
   ${offered.length ? block('إجراءات الفرصة', `<div class="inv-actions">${buttons}</div>${blocked}<div data-inv-decision></div>`, 'inv-decide') : ''}</div>
   <footer class="sheet-footer">${button('إغلاق', 'close', '', 'secondary')}</footer>`;
}

// ---- wallets ---------------------------------------------------------------------------------------------------
export const walletFigures = (w = {}, cur) => `<div class="inv-figures">${[['متاح', w.available, 'يموّل مشاركة أو يُحوَّل'], ['محجوز', w.held, 'اكتتابات لم تُفعَّل'], ['أصل نشط', w.active_principal, 'مموَّل ولم يُسترد'], ['أصل مسترد', w.recovered_principal, 'أعادته التسويات'], ['ربح محقق', w.realized_profit, 'دفعته التسويات']]
  .map(([label, v, hint], i) => `<div class="inv-figure${i === 4 ? ' gold' : ''}"><span>${label}</span><strong>${amount(v, cur)}</strong><small>${hint}</small></div>`).join('')}</div>
  ${Number(w.pending_deposit_count) ? `<p class="inv-quiet">إيداعات قيد الانتظار: ${amount(w.pending_deposits, cur)} في ${counted(w.pending_deposit_count, 'طلب', '', { after: true })}. ليست ضمن المتاح.</p>` : ''}`;
export function adjustForm(cur) {
  return `<form id="inv-adjust-form" class="inv-form" novalidate>
    ${note('قيد التصحيح لا يُحذف ولا يُعدَّل بعد تسجيله، ويظهر لصاحبة المحفظة في كشفها بعنوان «تصحيح إداري».', 'warn')}
    <div class="inv-choice" role="radiogroup" aria-label="اتجاه القيد"><label class="inv-radio"><input type="radio" name="direction" value="credit" checked><span><b>إضافة إلى المحفظة</b><small>يزيد المتاح.</small></span></label>
     <label class="inv-radio"><input type="radio" name="direction" value="debit"><span><b>خصم من المحفظة</b><small>يُرفض إذا تجاوز المتاح.</small></span></label></div>
    <div class="form-grid"><label class="field"><span>المبلغ (${E(cur || 'ل.س')})</span><input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" dir="ltr" required autocomplete="off"></label>${textarea('reason', 'سبب التصحيح', 'يُحفظ مع القيد وفي السجل.')}</div>
    ${formError}<footer class="inv-form-foot"><button type="submit" class="button primary"><span>تسجيل القيد</span></button></footer></form>`;
}
export function statementSheet(st, {notice = '', offset = 0} = {}) {
  const u = st.user || {}, cur = st.currency, rows = st.rows || [], total = Number(st.total ?? rows.length), to = offset + rows.length;
  const row = e => `<tr>${cell('الحركة', `<b>${E(e.title || e.kind || '—')}</b><small>${code(e.reference)} · ${date(e.at)}</small>${e.note ? `<small class="inv-wrap">${E(e.note)}</small>` : ''}`)}
    ${cell('المبلغ', `<span class="inv-signed ${e.direction === 'in' ? 'in' : 'out'}"><bdi>${change(e.direction === 'in' ? e.amount : -e.amount)}</bdi></span>`, 'inv-end')}${cell('الرصيد قبل ← بعد', `<span class="inv-move"><bdi>${N(e.before)}</bdi>${icon('arrow-left')}<bdi>${N(e.after)}</bdi></span>`, 'inv-end')}</tr>`;
  return `${sheetHead('كشف محفظة الاستثمار', u.name || '')}<div class="sheet-body inv-sheet">${notice ? `<p class="inv-note calm inv-stale" role="status">${icon('check-circle')}<span>${E(notice)}</span></p>` : ''}
   ${u.phone ? facts([['الموبايل', contactLine(u.phone, u.name || '')]]) : ''}
   ${walletFigures(st.wallet, cur)}
   ${block('الحركات', rows.length ? table(['الحركة', 'المبلغ', 'الرصيد قبل ← بعد'], rows.map(row), 'compact') : '<p class="inv-quiet">لا حركات في هذه المحفظة بعد.</p>')}
   ${total > rows.length ? `<footer class="inv-pager"><span>عرض <bdi>${N(offset + 1)}–${N(to)}</bdi> من <bdi>${N(total)}</bdi></span><div class="button-row"><button type="button" class="button secondary" data-action="inv-statement-page" data-value="prev"${offset ? '' : ' disabled'}><span>الأحدث</span></button><button type="button" class="button secondary" data-action="inv-statement-page" data-value="next"${to < total ? '' : ' disabled'}><span>الأقدم</span></button></div></footer>` : ''}
   ${block('تصحيح إداري', `<div class="inv-actions"><button type="button" class="button secondary" aria-pressed="false" data-action="inv-adjust">${icon('note-pencil')}<span>قيد تصحيح</span></button></div><div data-inv-decision></div>`, 'inv-decide')}</div>
   <footer class="sheet-footer">${button('إغلاق', 'close', '', 'secondary')}</footer>`;
}

// ---- participations --------------------------------------------------------------------------------------------
export function closeForm() {
  return `<form id="inv-close-form" class="inv-form" novalidate>${note('يُردّ أصل القطع غير المسوّاة إلى المحفظة مرة واحدة بلا ربح، وتُقفل المشاركة نهائيًا.', 'warn')}
    <div class="form-grid">${textarea('reason', 'سبب الإقفال', 'يُحفظ في السجل ويظهر في مجرى المشاركة.')}</div>${formError}<footer class="inv-form-foot"><button type="submit" class="button danger"><span>تأكيد إقفال المشاركة</span></button></footer></form>`;
}
export function positionSheet(p, {notice = '', settings} = {}) {
  const cur = p.currency, links = p.links || [], runs = p.settlements || [], live = ['held', 'active'].includes(p.status), allowed = Boolean(settings?.early_close_enabled);
  const early = !live ? '' : !allowed ? block('الإقفال المبكر', `<p class="inv-locked">${icon('shield-check')}<span>الإقفال المبكر ينتظر قرار المالك: يُرفض ما دام مفتاحه مغلقًا في الإعدادات، ولا يُصرف مال بسياسة لم تُعتمد.</span></p>`)
    : block('الإقفال المبكر', p.can?.close ? `<div class="inv-actions"><button type="button" class="button danger" aria-pressed="false" data-action="inv-close">${icon('x')}<span>إقفال المشاركة</span></button></div><div data-inv-decision></div>`
      : '<p class="inv-quiet">الخادم لا يسمح بإقفال هذه المشاركة الآن.</p>', 'inv-decide');
  return `${sheetHead('مشاركة ' + (p.reference || ''), (MODELS[p.model] || '') + (p.user_name ? ' · ' + p.user_name : ''))}<div class="sheet-body inv-sheet">${stale(notice)}
   <div class="inv-sheet-state">${pill(POSITION_STATES, p.status, p.status_label)}<span class="inv-quiet">${E(MODELS[p.model] || '')}</span></div>
   ${facts([['المستثمِرة', `<b>${reach('', p.user_name, p.user_phone) || '—'}</b>`], ['المنتج', E(p.product?.name || '—')], p.campaign ? ['الفرصة', `${E(p.campaign.title || '')} ${code(p.campaign.reference)}`] : null, p.basket ? ['السلة', E(p.basket.title || '')] : null,
     ['الكمية', p.model === 'collective' ? `<bdi>${N(p.shares)}</bdi> من ${counted(p.shares_total, 'حصة', '', { after: true })}` : counted(p.pieces, 'قطعة')], ['كلفة القطعة', amount(p.unit_cost, cur)], ['ربح ثابت للقطعة', amount(p.unit_profit, cur)],
     ['إصدار الشروط', count(p.terms_version)], ['سياسة مبيعات الفريق', E(TEAM_POLICIES[p.team_policy] || p.team_policy || '—')], ['تأكدت', date(p.confirmed_at)]])}
   <div class="inv-figures three"><div class="inv-figure"><span>الأصل المموَّل</span><strong>${amount(p.principal, cur)}</strong><small>باقٍ منه ${p.remaining_principal == null ? '—' : N(p.remaining_principal)}</small></div>
    <div class="inv-figure"><span>أصل مسترد</span><strong>${amount(p.recovered_principal, cur)}</strong><small>أعادته التسويات</small></div><div class="inv-figure gold"><span>ربح محقق</span><strong>${amount(p.realized_profit, cur)}</strong><small>دفعته التسويات</small></div></div>
   ${block('تقدم القطع', progress(p.progress))}
   ${block('الروابط بالمبيعات', links.length ? table(['الطلب', 'قطع', 'الحالة', 'الوقت'], links.map(l => `<tr>${cell('الطلب', l.order_no == null ? '—' : `<bdi class="inv-code">#${E(l.order_no)}</bdi>`)}${cell('قطع', count(l.qty), 'inv-end')}${cell('الحالة', pill(LINK_STATES, l.status))}${cell('الوقت', date(l.at))}</tr>`), 'compact') : '<p class="inv-quiet">لم يُربط بيع بهذه المشاركة بعد.</p>')}
   ${block('التسويات', runs.length ? table(['التسوية', 'قطع', 'أصل مسترد', 'ربح محقق'], runs.map(r => `<tr>${cell('التسوية', `${code(r.reference)}<small>${E(r.day || '')}</small>`)}${cell('قطع', count(r.pieces), 'inv-end')}${cell('أصل مسترد', amount(r.principal, cur), 'inv-end')}${cell('ربح محقق', amount(r.profit, cur), 'inv-end')}</tr>`), 'compact') : '<p class="inv-quiet">لم تُسوَّ قطع من هذه المشاركة بعد.</p>')}
   ${block('مجرى المشاركة', timeline(p.events))}${early}</div>
   <footer class="sheet-footer">${button('إغلاق', 'close', '', 'secondary')}</footer>`;
}

// ---- baskets ---------------------------------------------------------------------------------------------------
export function basketForm(b, {products = []} = {}) {
  const v = b || {}, items = v.items || [];
  const line = n => { const it = items[n - 1] || {}; return `<div class="inv-basket-line"><label class="field"><span>المنتج ${n}${n === 3 ? ' (اختياري)' : ''}</span><select name="product_${n}"><option value="">${n === 3 ? 'بلا منتج ثالث' : 'اختيار المنتج…'}</option>${products.map(p => option(p.id, p.name, it.product?.id)).join('')}</select></label>
    <label class="field"><span>قطع</span><input name="pieces_${n}" type="number" dir="ltr" min="1" step="1" inputmode="numeric" value="${E(it.pieces ?? '')}" autocomplete="off"></label></div>`; };
  return `${sheetHead(b ? 'تحرير سلة' : 'سلة جديدة', 'منتجان أو ثلاثة بقطع كاملة، تُموَّل كلها معًا أو لا شيء.')}<form id="inv-basket-form" class="inv-form-sheet" novalidate><div class="sheet-body inv-sheet">
   ${note('السلال امتداد اختياري، مغلق افتراضيًا. شروط كل منتج (الكلفة والربح والحدود) تؤخذ من شروط استثماره وقت التمويل، لا من هنا.', 'calm', 'shield-check')}
   <div class="form-grid"><label class="field wide"><span>اسم السلة</span><input name="title" maxlength="120" value="${E(v.title ?? '')}" required autocomplete="off"></label>
    <label class="field wide"><span>الحالة</span><select name="status">${option('preview', 'معاينة فقط: تُعرض بلا تمويل', v.status || 'preview')}${option('enabled', 'مفعّلة: تقبل التمويل عند تفعيل الميزة', v.status)}${option('disabled', 'موقوفة: لا تُعرض', v.status)}</select></label></div>
   ${block('مكوّنات السلة', line(1) + line(2) + line(3))}
   <div class="form-grid"><label class="field wide"><span>ملاحظة تظهر للمستثمِرات (اختيارية)</span><textarea name="note" rows="2" maxlength="300">${E(v.note ?? '')}</textarea></label></div>${formError}</div>${footer('حفظ السلة')}</form>`;
}

// ---- sales -----------------------------------------------------------------------------------------------------
// The real order sources (orders.source).
const SOURCES = {operations: 'لوحة الإدارة', captain_sale: 'بيع الكابتن', marketer_app: 'تطبيق المسوّقة', personal_wallet: 'شراء من المحفظة الشخصية'};
export function saleSheet(x, {staff = []} = {}) {
  const links = x.links || [], skipped = x.skipped || [], sellers = staff.filter(m => ['marketer', 'supervisor'].includes(m.role));
  const fix = x.attribution !== 'review' ? '<p class="inv-quiet">تصحيح النسبة متاح للبنود التي تحتاج مراجعة فقط.</p>' : `<form id="inv-attribution-form" class="inv-form" novalidate>
    ${note('يُكتب إصدار جديد للنسبة ولا يُمحى السابق. الخادم يعيد حساب ربط هذا البيع بالمشاركات، ومبيعات المستثمِرة نفسها تبقى مستبعدة.', 'calm', 'shield-check')}
    <div class="form-grid"><label class="field"><span>لمن يُنسب هذا البيع؟</span><select name="attribution" required><option value="">اختيار…</option>${option('seller', 'بيع مسوّقة أو مشرفة')}${option('company', 'بيع الشركة')}${option('personal', 'شراء شخصي')}</select></label>
     <label class="field" data-inv-seller hidden><span>صاحبة البيع</span><select name="seller"><option value="">${x.seller_name ? 'كما هي: ' + E(x.seller_name) : 'اختيار صاحبة البيع…'}</option>${sellers.map(m => option(m.user_id || m.id, m.name + ' · ' + (ROLES[m.role] || m.role))).join('')}</select></label>
     ${textarea('note', 'سبب التصحيح', 'يُحفظ مع الإصدار الجديد وفي السجل.')}</div>${formError}<footer class="inv-form-foot"><button type="submit" class="button primary"><span>حفظ النسبة</span></button></footer></form>`;
  return `${sheetHead('بند من الطلب #' + (x.order_no ?? ''), x.product?.name || '')}<div class="sheet-body inv-sheet">
   <div class="inv-sheet-state">${pill(ATTRIBUTIONS, x.attribution)}${pill(SALE_STATES, x.state)}</div>
   ${facts([['المنتج', E(x.product?.name || '—')], ['الكمية', counted(x.qty, 'قطعة')], ['مصدر الطلب', E(SOURCES[x.source] || x.source || '—')], ['البائعة', x.seller_name ? `<b>${E(x.seller_name)}</b>${x.seller_role ? ` <small>${E(ROLES[x.seller_role] || x.seller_role)}</small>` : ''}` : '<span class="inv-none">بلا بائعة</span>'],
     x.supervisor_name ? ['مشرفتها', E(x.supervisor_name)] : null, ['إصدار النسبة', count(x.attribution_version)], ['أُنشئ الطلب', date(x.order_created_at)], ['صار مؤهلًا', x.eligible_at ? date(x.eligible_at) : '<span class="inv-none">ليس بعد</span>'],
     ['مربوط / غير مربوط', `<bdi>${N(x.linked)}</bdi> / ${counted(x.unlinked, 'قطعة')}`],
     x.void_reason ? ['سبب الإلغاء', E(VOID_REASONS[x.void_reason] || x.void_reason)] : null])}
   ${x.team_at_correction ? note('النسبة المصحّحة اعتمدت الفريق كما هو الآن لا وقت الطلب.', 'calm', 'users-three') : ''}
   ${block('رُبط بهذه المشاركات', links.length ? table(['المشاركة', 'المستثمِرة', 'قطع', 'الحالة'], links.map(l => `<tr>${cell('المشاركة', `${code(l.reference)}<small>${E(MODELS[l.model] || '')}</small>`)}${cell('المستثمِرة', `<b>${E(l.user_name || '—')}</b>`)}${cell('قطع', count(l.qty), 'inv-end')}${cell('الحالة', pill(LINK_STATES, l.status) + (l.reason ? `<small class="inv-wrap" data-inv-link-reason>${E(LINK_REASONS[l.reason] || l.reason)}</small>` : ''))}</tr>`), 'compact') : '<p class="inv-quiet">لم يُربط هذا البيع بأي مشاركة.</p>')}
   ${block('تجاوز هذه المشاركات', skipped.length ? `<ul class="inv-skips">${skipped.map(k => `<li>${code(k.reference)}<b>${E(k.user_name || '—')}</b><p>${E(SKIP_REASONS[k.reason] || k.reason || '—')}</p></li>`).join('')}</ul>` : '<p class="inv-quiet">لم يتجاوز هذا البيع أي مشاركة.</p>')}
   ${block('تصحيح النسبة', fix, 'inv-decide')}</div><footer class="sheet-footer">${button('إغلاق', 'close', '', 'secondary')}</footer>`;
}

// ---- settlements -----------------------------------------------------------------------------------------------
export const runLines = (r, currency) => [['التشغيل', code(r.reference)], ['النطاق', E(RUN_MODES[r.mode] || r.mode || '—')], ['حتى', date(r.cutoff)], ['روابط سُوّيت', count(r.links)], ['قطع', count(r.pieces)], ['مشاركات', count(r.positions)],
  ['أصل مسترد', amount(r.principal, currency)], ['ربح محقق', amount(r.profit, currency)]];
export function settleSheet(p, mode, notice = '') {
  const cur = p?.currency;
  return `${sheetHead('تشغيل التسوية الآن', RUN_MODES[mode] || '')}<form id="inv-settle-form" class="inv-form-sheet" data-mode="${E(mode)}" novalidate><div class="sheet-body inv-sheet">${stale(notice)}
   ${note('التشغيل يكتب قيود الأصل المسترد والربح المحقق في محافظ المستثمِرات. لا يُتراجع عنه من هنا.', 'warn')}
   ${facts([['النطاق', E(RUN_MODES[mode] || mode)], ['حتى', date(p?.cutoff)], ['روابط تُسوّى', count(p?.links)], ['قطع', count(p?.pieces)], ['مشاركات', count(p?.positions)], ['أصل يُسترد', amount(p?.principal, cur)], ['ربح يتحقق', amount(p?.profit, cur)]])}
   <p class="inv-quiet">هذه أرقام المعاينة. الخادم يحسب من جديد لحظة التشغيل، وما يكتبه هو المرجع. كل ربط يُدفع مرة واحدة مهما تكرر التشغيل.</p>${formError}</div>${footer('تأكيد التشغيل')}</form>`;
}

// Shown only after the server confirmed a write: its own values, with the drawn mark.
export function receiptSheet(title, lines, text = '') {
  return `${sheetHead(title, 'أكّده الخادم الآن.')}<div class="sheet-body inv-receipt" role="status">
   <svg class="inv-receipt-mark" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"></circle><path d="M15 24.5l6.2 6.2L33.5 18"></path></svg>
   ${facts(lines)}${text ? `<p class="inv-note calm">${icon('shield-check')}<span>${E(text)}</span></p>` : ''}</div>
   <footer class="sheet-footer">${button('تم', 'close', '', 'primary')}</footer>`;
}
