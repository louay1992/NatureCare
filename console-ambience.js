// «الأجواء الموسمية» (الكتالوج ← واجهة التطبيقات): which seasonal scene shows on the NatureCare Plus membership card of the
// marketer app, and when. The server decides for each marketer (supabase/migrations/20261206160000_seasonal_ambience.sql);
// this page reads and changes its state (admin_ambience, admin_ambience_save, admin_ambience_pause, admin_ambience_setup)
// and previews any scene at any Damascus instant with the console's copy of the decision (console-ambience-core.js) and
// the card drawn from the app's own scene description (console-ambience-art.js). Nothing is published by a preview or a
// draft; unsaved edits stay in this page until it closes.
// - Phone: the library, then a scene full screen (one history step: the phone's back returns to the same place in the
//   library); the actions sit in a bar at the bottom, above the keyboard and the gesture area.
// - Desktop (≥ 1024 px): the library and the scene side by side, the settings beside the preview.
// - Read only (no catalogue edit right): the preview and the simulation stay; nothing can be saved.
import { escapeHTML as E } from './console-model.js';
import { sheetHead } from './console-forms.js';
import { icon } from './console-views.js';
import { SCENES, sceneById, LAYERS, INTENSITY, sceneTexts, localOf, instantOf, parseLocal, formatLocal, decide, upcoming, explain } from './console-ambience-core.js';
import { mountSceneCard, mountThumb, loadSceneArt } from './console-ambience-art.js';
import { arabicFailure } from './console-errors.js';
import { working } from './console-feedback.js';

const ZONE = 'Asia/Damascus';
const DESKTOP = '(min-width:1024px)';
const KIND = { weather: 'الطقس', occasion: 'مناسبة عامة', membership: 'ذكرى العضوية' };
const ACTION_NAMES = { draft: 'حفظ مسودة', discard: 'تجاهل المسودة', schedule: 'جدولة', activate: 'تفعيل يدوي', stop: 'إيقاف مشهد',
  pause: 'إيقاف كل الأجواء', resume: 'استئناف الأجواء', setup: 'الترتيب وتاريخ التأسيس' };
const DURATIONS = [['1h', 'ساعة', 3600e3], ['6h', '6 ساعات', 6 * 3600e3], ['1d', 'يوم', 864e5], ['3d', '3 أيام', 3 * 864e5], ['7d', 'أسبوع', 7 * 864e5], ['until', 'حتى موعد', 0]];
const LADDER = [['paused', 'الإيقاف العام'], ['manual', 'تفعيل يدوي'], ['occasion', 'مناسبة عامة'], ['membership', 'ذكرى العضوية'], ['weather', 'الطقس']];
const HTTPS = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^\s]*)?$/;
/** Fixed Gregorian dates offered as a first window (month-day times, repeated every year). */
const PRESETS = {
  liberation_day: { start: '12-08T00:00', end: '12-09T00:00', label: 'عيد التحرير' },
  christmas: { start: '12-24T18:00', end: '12-26T00:00', label: '' },
  new_year: { start: '12-31T18:00', end: '01-02T00:00', label: '' },
  mothers_day: { start: '03-21T00:00', end: '03-22T00:00', label: '' },
};
const SCHEDULE_NOTES = {
  ramadan: 'تتغير مواعيد رمضان كل سنة: أضيفي موعد السنة بعد إعلان الرؤية.',
  eid_fitr: 'تتغير مواعيد العيد كل سنة: أضيفي موعد السنة بعد إعلان الرؤية.',
  eid_adha: 'تتغير مواعيد العيد كل سنة: أضيفي موعد السنة بعد إعلان الرؤية.',
  mawlid: 'يتغير موعد المولد كل سنة بالتقويم الميلادي: أضيفي موعد السنة.',
  hijri_new_year: 'أدخلي السنة الهجرية لكل موعد؛ المواعيد الهجرية لا تتكرر بالتقويم الميلادي.',
  easter: 'للفصح عادة موعدان في السنة: الشرقي والغربي. سمّي كل موعد ليظهر في السجل.',
  founding: 'بلا مواعيد يظهر المشهد يوم ذكرى التأسيس كل سنة، من تاريخ التأسيس في الإعدادات العامة.',
  snow: 'بلا مواعيد يبقى الطقس ظاهراً ما دام مفعّلاً، بعد المناسبات وذكرى العضوية.',
  rain: 'بلا مواعيد يبقى الطقس ظاهراً ما دام مفعّلاً، بعد المناسبات وذكرى العضوية.',
};

// ---- time in Damascus ----
const longTime = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
const shortTime = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: ZONE, day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
// The year a New Year greeting celebrates at a Damascus wall time: the one that has just begun on 1 January (its window
// ends at the start of 2 January), otherwise the coming one.
const comingYear = (local) => (local.m === 1 && local.d < 2 ? local.y : local.y + 1);
const dayOnly = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: ZONE, day: 'numeric', month: 'long', year: 'numeric' });
const when = (t) => (t == null ? '' : longTime.format(new Date(t)));
const short = (t) => (t == null ? '' : shortTime.format(new Date(t)));
const day = (t) => (t == null ? '' : dayOnly.format(new Date(t)));
const atText = (text) => { const l = parseLocal(text); return l ? instantOf(l) : null; };
const dateText = (text) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || '')); return m ? { y: +m[1], m: +m[2], d: +m[3], hh: 12, mm: 0 } : null; };
const completedYears = (from, to) => to.y - from.y - (to.m < from.m || (to.m === from.m && to.d < from.d) ? 1 : 0);
const plainDate = (l) => `${String(l.y).padStart(4, '0')}-${String(l.m).padStart(2, '0')}-${String(l.d).padStart(2, '0')}`;

// ---- the settings of a scene: what the page edits, and what the server receives ----
function normal(c = {}) {
  return {
    title: c.title || '', greeting: c.greeting || '', subtitle: c.subtitle || '',
    intensity: Number(c.intensity) || 2, days: Number(c.days) || 3,
    windows: (c.windows || []).map((w) => ({ start: w.start || '', end: w.end || '', yearly: !!w.yearly, label: w.label || '', year: w.year == null ? '' : String(w.year) })),
    story: (c.story || []).map((s) => ({ title: s.title || '', body: s.body || '', image_url: s.image_url || '' })),
  };
}
const baseOf = (s) => s.draft ?? s.config ?? {};
/** The config exactly as admin_ambience_save takes it (ambience_clean). */
export function configOf(id, w) {
  const kind = sceneById[id].kind, c = {};
  if (w.title.trim()) c.title = w.title.trim();
  if (w.greeting.trim()) c.greeting = w.greeting.trim();
  if (w.subtitle.trim()) c.subtitle = w.subtitle.trim();
  if (kind === 'weather') c.intensity = Number(w.intensity) || 2;
  if (kind === 'membership') c.days = Math.trunc(Number(w.days));
  if (kind !== 'membership') {
    c.windows = w.windows.map((x) => {
      const out = { start: x.start, end: x.end, yearly: id === 'hijri_new_year' ? false : !!x.yearly };
      if (x.label.trim()) out.label = x.label.trim();
      if ((id === 'new_year' || id === 'hijri_new_year') && String(x.year).trim()) out.year = Number(String(x.year).trim());
      return out;
    });
  }
  if (id === 'founding') {
    c.story = w.story.filter((s) => s.title.trim() || s.body.trim() || s.image_url.trim()).map((s) => {
      const out = { title: s.title.trim(), body: s.body.trim() };
      if (s.image_url.trim()) out.image_url = s.image_url.trim();
      return out;
    });
  }
  return c;
}
/** The first reason the server would refuse this config, in its own words (ambience_clean and admin_ambience_save). */
export function problemOf(id, c, action, foundedOn) {
  const kind = sceneById[id].kind;
  if (c.windows) {
    if (c.windows.length > 12) return 'المواعيد قائمة من 12 موعداً على الأكثر';
    for (const w of c.windows) {
      const s = parseLocal(w.start), e = parseLocal(w.end);
      if (!s || !e) return 'اكتبي البداية والنهاية بتاريخ ووقت دمشق';
      const sm = Date.UTC(s.y, s.m - 1, s.d, s.hh, s.mm), em = Date.UTC(e.y, e.m - 1, e.d, e.hh, e.mm);
      const real = (t, l) => { const d = new Date(t); return d.getUTCDate() === l.d && d.getUTCMonth() === l.m - 1 && l.hh < 24 && l.mm < 60; };
      if (!real(sm, s) || !real(em, e)) return 'تاريخ غير صحيح في المواعيد';
      if (em <= sm) return 'النهاية بعد البداية في كل موعد';
      if (em - sm > 62 * 864e5) return 'الموعد الواحد 62 يوماً على الأكثر';
      if (s.y < 2000 || s.y > 2200) return 'سنة الموعد خارج المدى';
      if ((w.label || '').length > 30) return 'النص «اسم الموعد» أطول من 30 حرفاً';
      if (w.year != null && (!Number.isInteger(w.year) || w.year < 1 || w.year > 9999)) return 'سنة المناسبة غير صالحة';
      if (id === 'hijri_new_year' && w.year == null) return 'أدخلي السنة الهجرية لكل موعد من مواعيد رأس السنة الهجرية';
      if (id === 'hijri_new_year' && (w.year < 1400 || w.year > 1600)) return 'السنة الهجرية بين 1400 و1600';
    }
  }
  if (kind === 'membership' && (!Number.isInteger(c.days) || c.days < 1 || c.days > 14)) return 'مدة الذكرى من يوم إلى 14 يوماً';
  if (c.story) {
    if (c.story.length > 3) return '«حكايتنا» ثلاث محطات على الأكثر';
    for (const s of c.story) if (s.image_url && (s.image_url.length > 2048 || !HTTPS.test(s.image_url))) return 'رابط صورة المحطة يبدأ بـ https://';
  }
  if (action === 'schedule') {
    if (id === 'founding' && !foundedOn && !(c.windows || []).length) return 'حدّدي تاريخ التأسيس في الإعدادات العامة، أو أضيفي موعداً للمشهد';
    if (kind === 'occasion' && id !== 'founding' && !(c.windows || []).length) return 'أضيفي موعداً واحداً على الأقل قبل الجدولة';
  }
  return '';
}

const call = async (request) => {
  const { data, error } = await request;
  if (error) { throw arabicFailure(error, 'تعذّر تنفيذ العملية. يلزم تحديث الصفحة والتحقق منها.'); }
  return data;
};
const counter = (value, max) => `<small class="amb-count" aria-hidden="true">${[...value].length}/${max}</small>`;
const btn = (label, amb, { style = 'secondary', i = '', attrs = '' } = {}) =>
  `<button type="button" class="button ${style}" data-amb="${amb}" ${attrs}>${i ? icon(i) : ''}<span>${E(label)}</span></button>`;

export function manageAmbience({ sheet, backend, show, setDirty, setBusy, notify, confirm, level }) {
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  const desktop = matchMedia(DESKTOP);
  const reduceQuery = matchMedia('(prefers-reduced-motion:reduce)');
  let data = null, skew = 0, selected = null, saving = false, card = null, thumbs = [], pushed = false, failure = '';
  let order = [], founded = '', folds = { setup: false, audit: false }, activate = { open: false, choice: '1d', until: '' };
  const work = {};
  // phone: the width of the phone in points; the card is that less the screen's 16-point margins (375 → 343, as the app).
  const sim = { theme: 'light', reduced: reduceQuery.matches, at: '', phone: innerWidth < 375 ? 320 : 375, handoff: true, joined: '', first: 'سارة' };
  let note = null, libraryNote = '', lastText = null; // note: {tone: 'ok' | 'error', text, stale}
  const now = () => Date.now() + skew;
  const live = () => sheet.open && !signal.aborted && !!studio()?.isConnected;
  const studio = () => sheet.querySelector('.amb-studio');
  const sceneOf = (id) => data?.scenes.find((s) => s.scene === id);
  const editable = () => !!data?.can_edit;
  const published = () => ({ paused: !!data.settings.paused, founded_on: data.settings.founded_on, scenes: data.scenes });
  const ordered = () => [
    ...data.scenes.filter((s) => s.kind === 'weather').sort((a, b) => a.rank - b.rank),
    ...occasionOrder().map(sceneOf).filter(Boolean),
    ...data.scenes.filter((s) => s.kind === 'membership'),
  ];
  const dirtyOf = (id) => { const s = sceneOf(id); return !!s && JSON.stringify(configOf(id, work[id])) !== JSON.stringify(configOf(id, normal(baseOf(s)))); };
  const setupDirty = () => !!data && (founded !== (data.settings.founded_on || '') || order.join() !== occasionOrder().join());
  const occasionOrder = () => data.scenes.filter((s) => s.kind === 'occasion').sort((a, b) => a.rank - b.rank || a.scene.localeCompare(b.scene)).map((s) => s.scene);
  const syncDirty = () => setDirty(!!data && (SCENES.some((s) => work[s.id] && dirtyOf(s.id)) || setupDirty()));

  // ---- the decision, in words ----
  function why(d) {
    if (!d?.scene) return d?.reason === 'paused' ? 'كل الأجواء متوقفة مؤقتاً.' : 'لا مشهد مفعّل في هذا الوقت: تظهر البطاقة بلا أجواء.';
    const name = sceneById[d.scene].name;
    if (d.layer === 'manual') return `${LAYERS.manual}: يتقدّم «${name}» على كل المواعيد حتى ينتهي.`;
    if (d.layer === 'occasion') return `${LAYERS.occasion}: موعد «${name}» مفتوح${d.label ? ` (${d.label})` : ''}، ولا يتقدّم عليه تفعيل يدوي ولا مناسبة قبله في الترتيب.`;
    if (d.layer === 'membership') return `${LAYERS.membership}: أتمّت ${d.years} ${d.years === 1 ? 'سنة' : d.years === 2 ? 'سنتين' : d.years <= 10 ? 'سنين' : 'سنة'} معنا، ولا مناسبة عامة مفتوحة.`;
    return `${LAYERS.weather}: ${d.until ? 'موعده مفتوح' : 'مفعّل بلا مواعيد'}، ولا تتقدّم عليه مناسبة ولا ذكرى.`;
  }
  const untilText = (d) => (d?.scene ? (d.until ? 'حتى ' + when(d.until) : 'بلا موعد انتهاء') : '');
  const ladder = (active) => `<ol class="amb-ladder" aria-label="ترتيب الأولوية">${LADDER.map(([key, label]) =>
    `<li class="${key === active ? 'on' : ''}"${key === active ? ' aria-current="step"' : ''}>${E(label)}</li>`).join('')}</ol>`;

  /** The next instant a scene shows by its own schedule (true when its window is open now). */
  function nextStart(s, t) {
    const solo = { paused: false, founded_on: data.settings.founded_on, scenes: [{ ...s, manual_since: null, manual_until: null }] };
    let d = decide(solo, t);
    if (d.scene) return true;
    for (let i = 0; i < 10 && d.next_check; i++) {
      t = Date.parse(d.next_check);
      d = decide(solo, t);
      if (d.scene) return t;
    }
    return null;
  }
  function statusOf(s, winner, t = now()) {
    const manual = s.manual_since && s.manual_until && Date.parse(s.manual_since) <= t && t < Date.parse(s.manual_until);
    if (!data.settings.paused && winner.scene === s.scene) return { tone: 'now', text: 'يظهر الآن' };
    if (manual) return { tone: 'manual', text: 'مفعّل يدوياً حتى ' + short(s.manual_until) };
    if (s.enabled) {
      if (s.kind === 'membership') return { tone: 'on', text: 'مفعّل لكل حساب في ذكراه' };
      if (s.kind === 'weather' && !(s.config?.windows || []).length) return { tone: 'on', text: 'مفعّل دائماً' };
      const next = nextStart(s, t);
      if (next === true) return { tone: 'on', text: 'موعده مفتوح، ويتقدّم عليه غيره' };
      if (next) return { tone: 'scheduled', text: 'التالي في ' + day(next) };
      return { tone: 'scheduled', text: 'مجدول' };
    }
    if (s.draft) return { tone: 'draft', text: 'مسودة' };
    return { tone: 'off', text: 'متوقف' };
  }
  const chip = (st) => `<span class="amb-status s-${st.tone}"><i aria-hidden="true"></i>${E(st.text)}</span>`;

  // ---- the shell ----
  const shellHTML = () => `<div class="amb-studio" data-view="library">
    ${sheetHead('الأجواء الموسمية', 'المشهد الذي يظهر على بطاقة العضوية في NatureCare Plus، ومتى يظهر. المعاينة هي البطاقة نفسها كما تراها المسوّقة.')}
    <div class="amb-panes">
      <section class="amb-library" aria-label="مكتبة المشاهد"><div class="amb-scroll" data-amb-scroll="library"></div></section>
      <section class="amb-detail-pane" aria-label="المشهد المختار"></section>
    </div>
  </div>`;
  const skeleton = () => `<div class="amb-skeleton" aria-busy="true" role="status"><span class="sr-only">جارٍ تحميل الأجواء الموسمية…</span>
    <i class="sk sk-now"></i>${'<i class="sk sk-row"></i>'.repeat(6)}</div>`;

  // ---- the library ----
  function nowBlock() {
    const state = published(), t = now();
    const winner = decide(state, t);
    const resumed = data.settings.paused ? decide({ ...state, paused: false }, t) : null;
    const shown = resumed || winner;
    const next = upcoming({ ...state, paused: false }, t);
    const paused = !!data.settings.paused;
    return `<section class="amb-now${paused ? ' paused' : ''}" aria-labelledby="amb-now-title">
      <div class="amb-now-main">
        <span class="amb-thumb lg" data-amb-thumb="${E(shown.scene || '')}"></span>
        <div class="amb-now-text">
          <span class="amb-eyebrow">ما يظهر الآن</span>
          <h3 id="amb-now-title">${paused ? 'لا شيء: الأجواء متوقفة' : shown.scene ? E(sceneById[shown.scene].name) : 'البطاقة بلا أجواء'}</h3>
          <p>${paused ? 'لا يظهر أي مشهد على بطاقة أي مسوّقة حتى تستأنفيها. الإيقاف يتقدّم على كل المشاهد والتفعيل اليدوي.' : E(why(winner))}</p>
          ${paused && resumed.scene ? `<p class="amb-muted">عند الاستئناف يظهر «${E(sceneById[resumed.scene].name)}» ${E(untilText(resumed))}.</p>` : !paused && winner.scene ? `<p class="amb-muted">${E(untilText(winner))}</p>` : ''}
        </div>
      </div>
      ${ladder(paused ? 'paused' : shown.layer)}
      <div class="amb-next"><span class="amb-eyebrow">المشهد التالي وموعده</span>
        <p>${next ? `<b>${E(sceneById[next.scene].name)}</b> · ${E(when(next.at))}` : 'لا مشهد آخر في المواعيد القادمة.'}</p></div>
      <p class="amb-muted amb-member-note">ذكرى العضوية تظهر لكل مسوّقة في ذكراها فقط، فوق الطقس وتحت المناسبات.</p>
      <p class="amb-inline-note" data-amb-note="library" role="status">${E(libraryNote)}</p>
      <button type="button" class="amb-pause" data-amb="pause" data-paused="${paused}" ${editable() ? '' : 'disabled'}>
        <span class="amb-pause-track" aria-hidden="true"><i></i></span>
        <span><b>${paused ? 'استئناف الأجواء' : 'إيقاف كل الأجواء'}</b><small>${paused ? 'الأجواء متوقفة الآن: لا يظهر أي مشهد' : 'يوقف كل المشاهد فوراً دون أن يمسّ إعداداتها'}</small></span>
      </button>
    </section>`;
  }
  function sceneItem(s, winner) {
    const meta = sceneById[s.scene], st = statusOf(s, winner);
    const extra = s.draft && (s.enabled || st.tone === 'now' || st.tone === 'manual') ? chip({ tone: 'draft', text: 'مسودة' }) : '';
    return `<li><button type="button" class="amb-scene" data-amb="open" data-scene="${E(s.scene)}" aria-current="${selected === s.scene}">
      <span class="amb-thumb" data-amb-thumb="${E(s.scene)}"></span>
      <span class="amb-scene-text"><b>${E(meta.name)}</b><small>${E(meta.motif || meta.short || '')}</small><span class="amb-chips-row">${chip(st)}${extra}</span></span>
      ${icon('caret-left')}
    </button></li>`;
  }
  function setupBlock() {
    const names = order.map((id, i) => `<li data-scene="${E(id)}"><span class="amb-rank-no">${i + 1}</span><b>${E(sceneById[id].name)}</b>
      <span class="amb-order-moves">
        <button type="button" class="button icon-button amb-up" data-amb="up" data-scene="${E(id)}" ${i === 0 || !editable() ? 'disabled' : ''} aria-label="تقديم ${E(sceneById[id].name)}">${icon('caret-down')}</button>
        <button type="button" class="button icon-button" data-amb="down" data-scene="${E(id)}" ${i === order.length - 1 || !editable() ? 'disabled' : ''} aria-label="تأخير ${E(sceneById[id].name)}">${icon('caret-down')}</button>
      </span></li>`).join('');
    const today = plainDate(localOf(now()));
    return `<details class="amb-fold" data-amb-fold="setup" ${folds.setup ? 'open' : ''}><summary><span><b>ترتيب المناسبات وتاريخ التأسيس</b><small>حين تتداخل مناسبتان تظهر الأعلى في الترتيب</small></span>${icon('caret-down')}</summary>
      <div class="amb-fold-body">
        <label class="field"><span>تاريخ تأسيس NatureCare</span><input type="date" data-amb-setup="founded" value="${E(founded)}" min="2000-01-01" max="${today}" ${editable() ? '' : 'disabled'}>
          <small class="field-help">مصدر ذكرى التأسيس: يظهر مشهدها في هذا اليوم كل سنة ما لم تحدّدي لها موعداً.</small></label>
        <ol class="amb-order" aria-label="ترتيب المناسبات العامة">${names}</ol>
        <div class="amb-inline-note" data-amb-note="setup" role="status"></div>
        ${editable() ? `<div class="button-row">${btn('حفظ الترتيب والتاريخ', 'setup', { style: 'primary', attrs: setupDirty() ? '' : 'disabled' })}${setupDirty() ? btn('تراجع', 'setup-reset', { style: 'text' }) : ''}</div>` : ''}
      </div></details>`;
  }
  function auditBlock() {
    const rows = [...(data.audit || [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (b.id || 0) - (a.id || 0)).map((x) => {
      const scene = x.scene ? sceneById[x.scene]?.name || x.scene : '';
      const until = x.action === 'activate' && x.after?.manual_until ? ' حتى ' + short(x.after.manual_until) : '';
      return `<li><b>${E(ACTION_NAMES[x.action] || x.action)}${scene ? ' · ' + E(scene) : ''}${E(until)}</b><small>${E(x.actor || 'النظام')} · ${E(when(x.at))}</small></li>`;
    }).join('');
    return `<details class="amb-fold" data-amb-fold="audit" ${folds.audit ? 'open' : ''}><summary><span><b>سجل التغييرات</b><small>من غيّر ماذا ومتى، الأحدث أولاً</small></span>${icon('caret-down')}</summary>
      <div class="amb-fold-body">${rows ? `<ol class="amb-audit">${rows}</ol>` : '<p class="amb-muted">لا تغييرات بعد.</p>'}</div></details>`;
  }
  function paintLibrary() {
    const box = sheet.querySelector('[data-amb-scroll="library"]');
    if (!box) return;
    if (!data) { box.innerHTML = failure ? `<div class="amb-failure" role="alert">${icon('warning-circle')}<p>${E(failure)}</p>${btn('إعادة المحاولة', 'retry', { style: 'primary', i: 'arrows-clockwise' })}</div>` : skeleton(); return; }
    const winner = decide(published(), now());
    const group = (title, caption, list) => `<h3 class="amb-group">${E(title)}${caption ? `<small>${E(caption)}</small>` : ''}</h3><ul class="amb-scenes">${list.map((s) => sceneItem(s, winner)).join('')}</ul>`;
    const all = ordered();
    box.innerHTML = nowBlock()
      + (editable() ? '' : `<p class="info-note amb-readonly">${icon('shield-check')} تحتاج صلاحية تعديل الكتالوج لتغيير الأجواء. المعاينة والمحاكاة متاحتان.</p>`)
      + group('الطقس', '', all.filter((s) => s.kind === 'weather'))
      + group('المناسبات العامة', 'بترتيب الأولوية عند التداخل', all.filter((s) => s.kind === 'occasion'))
      + group('ذكرى العضوية', '', all.filter((s) => s.kind === 'membership'))
      + setupBlock() + auditBlock();
    paintThumbs(box);
  }
  function paintThumbs(root) {
    for (const t of thumbs) t.destroy();
    thumbs = [];
    for (const host of root.querySelectorAll('[data-amb-thumb]')) {
      const id = host.dataset.ambThumb;
      if (!id) { host.classList.add('empty'); continue; }
      const s = sceneOf(id), size = host.classList.contains('lg') ? 64 : 56;
      thumbs.push(mountThumb(host, { scene: id, kind: s.kind, at: now(), intensity: Number(s.config?.intensity) || 2, size,
        year: id === 'new_year' ? comingYear(localOf(now())) : id === 'hijri_new_year' ? Number(s.config?.windows?.[0]?.year) || null : null, years: 1 }));
    }
  }

  // ---- a scene ----
  function simAt() { return atText(sim.at) ?? now(); }
  function member() {
    const joined = dateText(sim.joined);
    return joined ? { joined_at: new Date(instantOf(joined)).toISOString(), first_name: sim.first.trim() || null } : null;
  }
  /** The published state with this scene scheduled on the settings being edited. */
  function trial(id) {
    const config = configOf(id, work[id]);
    return { paused: false, founded_on: data.settings.founded_on, scenes: data.scenes.map((s) => (s.scene === id ? { ...s, enabled: true, config } : s)) };
  }
  /** The figures the art and the title show at the simulated instant. */
  function figures(id) {
    const at = simAt(), local = localOf(at), m = id === 'membership' ? member() : null;
    const d = decide(trial(id), at, m);
    const mine = d.scene === id ? d : null;
    let year = mine?.year ?? null, years = mine?.years ?? null;
    if (id === 'new_year' && year == null) year = comingYear(local);
    if (id === 'hijri_new_year' && year == null) year = Number(work[id].windows.find((w) => String(w.year).trim())?.year) || null;
    if (id === 'founding' && years == null) { const f = dateText(data.settings.founded_on); years = f ? Math.max(1, completedYears(f, local)) : 1; }
    if (id === 'membership' && years == null) { const j = dateText(sim.joined); years = j ? Math.max(1, completedYears(j, local)) : 1; }
    return { year, years: years == null ? null : Math.max(1, years) };
  }
  function cardOptions(id) {
    const s = sceneOf(id), f = figures(id);
    const texts = sceneTexts(id, configOf(id, work[id]), { firstName: sim.first, years: f.years });
    const first = sim.first.trim() || 'سارة';
    return {
      scene: id, kind: s.kind, title: texts.title, subtitle: id === 'liberation_day' ? texts.subtitle : '',
      name: first + ' الأحمد', theme: sim.theme, reduced: sim.reduced, intensity: Number(work[id].intensity) || 2,
      year: f.year, years: f.years, at: simAt(), width: sim.phone - 32,
      handoffFrom: id === 'eid_fitr' && sim.handoff ? 'ramadan' : null,
    };
  }
  function publishedBlock(s) {
    const t = now(), manual = s.manual_since && s.manual_until && t < Date.parse(s.manual_until);
    const lines = [];
    if (manual) lines.push(`<li>${icon('check-circle')}<span>مفعّل يدوياً ${Date.parse(s.manual_since) > t ? 'من ' + E(when(s.manual_since)) + ' ' : ''}حتى ${E(when(s.manual_until))}</span></li>`);
    if (s.enabled) lines.push(`<li>${icon('calendar-blank')}<span>${s.kind === 'membership' ? 'مفعّل لكل حساب في ذكرى انضمامه' : (s.config?.windows || []).length ? 'مفعّل حسب مواعيده' : s.kind === 'weather' ? 'مفعّل دائماً، بلا مواعيد' : 'مفعّل في ذكرى التأسيس'}</span></li>`);
    if (!s.enabled && !manual) lines.push(`<li>${icon('x')}<span>متوقف: لا يظهر في التطبيق</span></li>`);
    if (s.draft) lines.push(`<li>${icon('note-pencil')}<span>مسودة محفوظة لم تُنشر. تعرض هذه الصفحة المسودة؛ التطبيق يعرض المنشور.</span></li>`);
    const by = s.updated_by ? `آخر تعديل: ${E(s.updated_by)} · ${E(when(s.updated_at))}` : '';
    return `<section class="amb-block amb-published"><h3>المنشور في التطبيق</h3><ul class="amb-facts">${lines.join('')}</ul>${by ? `<p class="amb-muted">${by}</p>` : ''}</section>`;
  }
  function explainBlock(id) {
    const at = simAt(), m = id === 'membership' ? member() : null;
    const now1 = decide({ ...published(), paused: false }, at, m);
    const x = explain(trial(id), at, m);
    const name = (d) => (d?.scene ? '«' + sceneById[d.scene].name + '»' : 'البطاقة بلا أجواء');
    const paused = data.settings.paused ? `<p class="amb-warn">${icon('warning-circle')} كل الأجواء متوقفة الآن، فلا يظهر شيء حتى تستأنفيها. ما يلي هو ما يظهر بعد الاستئناف.</p>` : '';
    return `<div class="amb-explain-body">
      <p class="amb-muted">في ${E(when(at))} بتوقيت دمشق${m ? `، لحساب انضم في ${E(day(Date.parse(m.joined_at)))}` : ''}:</p>
      ${paused}
      <dl class="amb-explain-list">
        <div><dt>بالإعدادات المنشورة</dt><dd><b>${E(name(now1))}</b><small>${E(why(now1))} ${E(untilText(now1))}</small></dd></div>
        <div class="${x.winner.scene === id ? 'win' : ''}"><dt>لو جدولتِ هذه الإعدادات</dt><dd><b>${E(name(x.winner))}</b><small>${E(why(x.winner))} ${E(untilText(x.winner))}</small></dd></div>
        ${x.winner.scene ? `<div><dt>لو أُوقف الآن</dt><dd><b>${E(name(x.instead))}</b><small>${x.instead?.scene ? E(why(x.instead)) : 'لا مشهد آخر في هذا الوقت.'}</small></dd></div>` : ''}
        ${x.after ? `<div><dt>بعد انتهائه، ${E(when(x.after.at))}</dt><dd><b>${E(name(x.after))}</b><small>${x.after.scene ? E(why(x.after)) + ' ' + E(untilText(x.after)) : 'لا مشهد بعده في ذلك الوقت.'}</small></dd></div>` : ''}
      </dl>
      ${ladder(x.winner.layer || 'none')}
    </div>`;
  }
  function textsBlock(id) {
    const meta = sceneById[id], w = work[id], kind = meta.kind;
    if (kind === 'weather') return '';
    const defaults = sceneTexts(id, {}, { firstName: '', years: 1 });
    const field = (key, label, max, placeholder, area = false) => `<label class="field amb-text-field"><span>${E(label)}${counter(w[key], max)}</span>
      ${area ? `<textarea data-amb-field="${key}" maxlength="${max}" rows="2" placeholder="${E(placeholder)}">${E(w[key])}</textarea>`
        : `<input data-amb-field="${key}" maxlength="${max}" value="${E(w[key])}" placeholder="${E(placeholder)}">`}</label>`;
    const named = id === 'eid_fitr' || id === 'membership' || /\{الاسم\}/.test(w.title + w.greeting);
    return `<section class="amb-block"><h3>النصوص</h3>
      <p class="amb-muted">اتركي الحقل فارغاً ليظهر النص الأصلي. اكتبي <code dir="rtl">{الاسم}</code> ليظهر الاسم الأول للمسوّقة؛ ومن لا اسم لها يظهر لها النص بلا اسم.</p>
      ${field('title', 'العنوان على البطاقة', 40, meta.title || defaults.title)}
      ${field('greeting', 'التهنئة', 160, meta.greeting || defaults.greeting, true)}
      ${id === 'liberation_day' ? field('subtitle', 'السطر الثاني تحت العنوان', 60, meta.subtitle || '') : ''}
      <div class="button-row">${btn('إدراج {الاسم}', 'insert-name', { style: 'text', i: 'plus' })}</div>
      ${named ? `<p class="amb-muted">مع الاسم «${E(sim.first.trim() || 'سارة')}»: <b data-amb-title-live>${E(sceneTexts(id, configOf(id, w), { firstName: sim.first, years: figures(id).years }).title)}</b></p>` : ''}
    </section>`;
  }
  function windowRow(id, w, i) {
    const hijri = id === 'hijri_new_year', yearField = id === 'new_year' || hijri;
    return `<li class="amb-window" data-index="${i}">
      <div class="amb-window-head"><b>الموعد ${i + 1}</b>${btn('إزالة', 'win-remove', { style: 'text', attrs: `data-index="${i}" aria-label="إزالة الموعد ${i + 1}"` })}</div>
      <div class="amb-window-grid">
        <label class="field"><span>يبدأ (محسوب)</span><input type="datetime-local" data-amb-win="${i}:start" value="${E(w.start)}"></label>
        <label class="field"><span>ينتهي (غير محسوب)</span><input type="datetime-local" data-amb-win="${i}:end" value="${E(w.end)}"></label>
        <label class="field amb-text-field"><span>اسم الموعد (اختياري)${counter(w.label, 30)}</span><input data-amb-win="${i}:label" maxlength="30" value="${E(w.label)}" placeholder="${id === 'easter' ? 'الفصح الشرقي' : 'مثال: موعد هذه السنة'}"></label>
        ${yearField ? `<label class="field"><span>${hijri ? 'السنة الهجرية' : 'السنة المعروضة (اختياري)'}</span><input data-amb-win="${i}:year" inputmode="numeric" maxlength="4" value="${E(w.year)}" placeholder="${hijri ? '1449' : 'تُحسب تلقائياً'}" dir="ltr"></label>` : ''}
      </div>
      ${hijri ? '' : `<label class="check-field"><input type="checkbox" data-amb-win="${i}:yearly" ${w.yearly ? 'checked' : ''}><span>يتكرر كل سنة في التاريخ نفسه<small>للتواريخ الميلادية الثابتة فقط</small></span></label>`}
      <p class="amb-window-span amb-muted" data-amb-span="${i}">${E(spanText(w))}</p>
    </li>`;
  }
  function spanText(w) {
    const s = atText(w.start), e = atText(w.end);
    if (s == null || e == null) return 'اختاري البداية والنهاية بتوقيت دمشق.';
    if (e <= s) return 'النهاية قبل البداية.';
    const hours = Math.round((e - s) / 36e5);
    const span = hours < 48 ? `${hours} ساعة` : `${Math.round(hours / 24)} يوماً`;
    return `من ${when(s)} حتى ${when(e)} · ${span}${hours > 62 * 24 ? ' (أكثر من 62 يوماً)' : ''}`;
  }
  function scheduleBlock(id) {
    const meta = sceneById[id], w = work[id];
    if (meta.kind === 'membership') {
      return `<section class="amb-block"><h3>مدة الذكرى</h3>
        <label class="field amb-days"><span>عدد الأيام بعد تاريخ الانضمام</span>
        <span class="amb-stepper"><button type="button" class="button secondary" data-amb="days-down" aria-label="يوم أقل">−</button><input type="number" min="1" max="14" data-amb-field="days" value="${E(w.days)}" inputmode="numeric"><button type="button" class="button secondary" data-amb="days-up" aria-label="يوم أكثر">+</button></span>
        <small class="field-help">من يوم إلى 14 يوماً. تظهر الذكرى لصاحبة الحساب وحدها بعد كل سنة كاملة.</small></label></section>`;
    }
    const preset = PRESETS[id];
    const weather = meta.kind === 'weather';
    const intensity = weather ? `<div class="field"><span>الشدة</span><div class="amb-seg" role="group" aria-label="الشدة">${INTENSITY.map(([v, label]) =>
      `<button type="button" data-amb="intensity" data-value="${v}" aria-pressed="${Number(w.intensity) === v}">${E(label)}</button>`).join('')}</div></div>` : '';
    const story = id === 'founding' ? storyBlock(w) : '';
    const foundedLine = id === 'founding' ? `<p class="${data.settings.founded_on ? 'amb-muted' : 'amb-warn'}">${data.settings.founded_on ? `تاريخ التأسيس: ${E(day(instantOf(dateText(data.settings.founded_on))))}` : `${icon('warning-circle')} لم يُحدَّد تاريخ التأسيس بعد. حدّديه في «ترتيب المناسبات وتاريخ التأسيس».`}</p>` : '';
    return `<section class="amb-block"><h3>${weather ? 'الشدة والمواعيد' : 'المواعيد'}</h3>
      ${intensity}${foundedLine}
      <p class="amb-muted">بتوقيت دمشق. البداية محسوبة والنهاية غير محسوبة: يوم 8 كانون الأول كاملاً يبدأ 8 كانون الأول 00:00 وينتهي 9 كانون الأول 00:00. الموعد الواحد 62 يوماً على الأكثر، وحتى 12 موعداً.</p>
      ${SCHEDULE_NOTES[id] ? `<p class="amb-muted">${E(SCHEDULE_NOTES[id])}</p>` : ''}
      <ol class="amb-windows">${w.windows.map((x, i) => windowRow(id, x, i)).join('')}</ol>
      <div class="button-row">${w.windows.length < 12 ? btn('إضافة موعد', 'win-add', { style: 'secondary', i: 'plus' }) : ''}${preset && !w.windows.length ? btn('موعده المعتاد كل سنة', 'win-preset', { style: 'text', i: 'calendar-blank' }) : ''}</div>
    </section>${story}`;
  }
  function storyBlock(w) {
    const rows = w.story.map((s, i) => `<li class="amb-window" data-index="${i}">
      <div class="amb-window-head"><b>المحطة ${i + 1}</b>${btn('إزالة', 'story-remove', { style: 'text', attrs: `data-index="${i}" aria-label="إزالة المحطة ${i + 1}"` })}</div>
      <label class="field amb-text-field"><span>العنوان${counter(s.title, 40)}</span><input data-amb-story="${i}:title" maxlength="40" value="${E(s.title)}"></label>
      <label class="field amb-text-field"><span>النص${counter(s.body, 240)}</span><textarea data-amb-story="${i}:body" maxlength="240" rows="3">${E(s.body)}</textarea></label>
      <label class="field"><span>رابط صورة (اختياري)</span><input type="url" data-amb-story="${i}:image_url" maxlength="2048" dir="ltr" placeholder="https://" value="${E(s.image_url)}"></label>
    </li>`).join('');
    return `<section class="amb-block"><h3>«حكايتنا»</h3><p class="amb-muted">حتى ثلاث محطات تظهر في نافذة التهنئة. رابط الصورة يبدأ بـ https://.</p>
      <ol class="amb-windows">${rows}</ol>${w.story.length < 3 ? `<div class="button-row">${btn('إضافة محطة', 'story-add', { style: 'secondary', i: 'plus' })}</div>` : ''}</section>`;
  }
  function simBlock(id) {
    const meta = sceneById[id];
    const seg = (key, options, label) => `<div class="amb-seg" role="group" aria-label="${E(label)}">${options.map(([value, text, i]) =>
      `<button type="button" data-amb="sim" data-key="${key}" data-value="${value}" aria-pressed="${String(sim[key]) === String(value)}">${i ? icon(i) : ''}<span>${E(text)}</span></button>`).join('')}</div>`;
    return `<div class="amb-tools">
        ${btn('إعادة التشغيل', 'play', { style: 'secondary amb-play', i: 'arrows-clockwise' })}
        ${seg('theme', [['light', 'فاتح', 'sun'], ['night', 'ليلي', 'moon']], 'مظهر التطبيق')}
        <label class="amb-toggle"><input type="checkbox" data-amb-sim="reduced" ${sim.reduced ? 'checked' : ''}><span class="amb-toggle-track" aria-hidden="true"><i></i></span><span>تقليل الحركة</span></label>
        ${seg('phone', [['375', 'هاتف 375'], ['320', 'هاتف 320']], 'عرض الهاتف بالنقاط')}
      </div>
      <div class="amb-sim">
        <label class="field"><span>الوقت المحاكى بتوقيت دمشق</span><span class="amb-sim-at"><input type="datetime-local" data-amb-sim="at" value="${E(sim.at)}">${btn('الآن', 'sim-now', { style: 'text' })}</span></label>
        ${id === 'eid_fitr' ? `<label class="check-field"><input type="checkbox" data-amb-sim="handoff" ${sim.handoff ? 'checked' : ''}><span>بعد رمضان<small>يسلّم الفانوس المكان لزهرات الياسمين، كما تراه من رأت رمضان</small></span></label>` : ''}
        ${meta.kind === 'membership' ? `<fieldset class="amb-member"><legend>حساب مستحق للمحاكاة</legend>
          <label class="field"><span>تاريخ الانضمام</span><input type="date" data-amb-sim="joined" value="${E(sim.joined)}"></label>
          <label class="field"><span>الاسم الأول</span><input data-amb-sim="first" maxlength="40" value="${E(sim.first)}"></label></fieldset>`
        : `<label class="field amb-first"><span>الاسم الأول في المعاينة</span><input data-amb-sim="first" maxlength="40" value="${E(sim.first)}"></label>`}
      </div>`;
  }
  function actionsBlock(s) {
    if (!editable()) return `<footer class="amb-actions read">${btn('معاينة', 'preview', { style: 'secondary', i: 'eye' })}<p>${icon('shield-check')} تحتاج صلاحية تعديل الكتالوج للحفظ</p></footer>`;
    const t = now(), on = s.enabled || (s.manual_until && t < Date.parse(s.manual_until)), dirty = dirtyOf(s.scene);
    return `<footer class="amb-actions">
      ${activatePanel(s)}
      <div class="amb-actions-row">
        <div class="amb-actions-more">
          ${btn('معاينة', 'preview', { style: 'text', i: 'eye' })}
          ${btn('حفظ مسودة', 'draft', { style: 'text', i: 'note-pencil', attrs: dirty ? '' : 'disabled' })}
          ${s.draft ? btn('تجاهل المسودة', 'discard', { style: 'text', i: 'archive' }) : ''}
          ${btn('إيقاف', 'stop', { style: 'text amb-danger', i: 'x', attrs: on ? '' : 'disabled' })}
        </div>
        <div class="amb-actions-main">
          ${btn('تفعيل الآن', 'activate', { style: 'secondary', i: 'clock-counter-clockwise', attrs: `aria-expanded="${activate.open}" aria-controls="amb-activate"` })}
          ${btn('جدولة', 'schedule', { style: 'primary', i: 'calendar-blank' })}
        </div>
      </div>
    </footer>`;
  }
  function activateEnd() {
    if (activate.choice !== 'until') return now() + DURATIONS.find(([key]) => key === activate.choice)[2];
    return atText(activate.until);
  }
  function activatePanel(s) {
    const end = activateEnd(), name = sceneById[s.scene].name;
    const minLocal = formatLocal(localOf(now() + 5 * 60e3)), maxLocal = formatLocal(localOf(now() + 30 * 864e5));
    return `<div class="amb-activate" id="amb-activate" role="group" aria-labelledby="amb-activate-title" ${activate.open ? '' : 'hidden'}>
      <h3 id="amb-activate-title">تفعيل «${E(name)}» الآن</h3>
      <p class="amb-muted">يتقدّم على المواعيد والمناسبات لكل المسوّقات حتى ينتهي، ثم يعود القرار إلى المواعيد.${s.kind === 'membership' ? ' ذكرى العضوية تظهر لمن أتمّت سنة على الأقل.' : ''}</p>
      <div class="amb-durations" role="radiogroup" aria-label="المدة">${DURATIONS.map(([key, label]) =>
        `<label><input type="radio" name="amb-duration" value="${key}" data-amb-duration ${activate.choice === key ? 'checked' : ''}><span>${E(label)}</span></label>`).join('')}</div>
      <label class="field" ${activate.choice === 'until' ? '' : 'hidden'}><span>حتى (بتوقيت دمشق، 30 يوماً على الأكثر)</span><input type="datetime-local" data-amb-until value="${E(activate.until)}" min="${minLocal}" max="${maxLocal}"></label>
      <p class="amb-activate-end" role="status">${end ? 'ينتهي ' + E(when(end)) : 'اختاري موعد الانتهاء.'}</p>
      <div class="button-row">${btn('رجوع', 'activate-cancel', { style: 'secondary' })}${btn('تفعيل', 'activate-confirm', { style: 'primary', i: 'check' })}</div>
    </div>`;
  }
  function detailHTML(id) {
    const s = sceneOf(id), meta = sceneById[id];
    return `<article class="amb-detail" data-scene="${E(id)}" aria-labelledby="amb-detail-title">
      <header class="amb-detail-head">
        <button type="button" class="button icon-button amb-back" data-amb="back" aria-label="رجوع إلى المشاهد">${icon('arrow-right')}</button>
        <div class="amb-detail-title"><span class="amb-eyebrow">${E(KIND[meta.kind])}${meta.motif ? ' · ' + E(meta.motif) : ''}</span><h2 id="amb-detail-title" tabindex="-1">${E(meta.name)}</h2>
          <span data-amb-status>${chip(statusOf(s, decide(published(), now())))}</span></div>
      </header>
      <div class="amb-scroll" data-amb-scroll="detail">
        <div class="amb-detail-grid">
          <section class="amb-stage" aria-label="معاينة البطاقة">
            <div class="amb-phone"><div class="amb-card-host" data-amb-card></div></div>
            <p class="amb-caption">بطاقة العضوية كما تراها المسوّقة؛ الاسم واللقب والنقاط للتوضيح. ${E(meta.motion || '')}
              <span class="amb-pending" data-amb-pending hidden>رسم هذا المشهد قيد الإعداد، فتظهر البطاقة الآن بلا رسم.</span></p>
            ${simBlock(id)}
          </section>
          <div class="amb-settings">
            <div class="amb-note" data-amb-note="scene" role="status" aria-live="polite">${noteHTML()}</div>
            <section class="amb-block amb-explain"><h3>لماذا يظهر ما يظهر</h3><div data-amb-explain>${explainBlock(id)}</div></section>
            ${publishedBlock(s)}
            ${textsBlock(id)}
            ${scheduleBlock(id)}
          </div>
        </div>
      </div>
      ${actionsBlock(s)}
    </article>`;
  }
  function noteHTML() {
    if (!note) return '';
    return `<div class="amb-result ${note.tone}" ${note.tone === 'error' ? 'role="alert"' : ''}>${icon(note.tone === 'error' ? 'warning-circle' : 'check-circle')}<p>${E(note.text)}</p>${note.stale ? btn('تحديث البيانات', 'reload', { style: 'secondary', i: 'arrows-clockwise' }) : ''}</div>`;
  }
  function paintNote() { const box = sheet.querySelector('[data-amb-note="scene"]'); if (box) box.innerHTML = noteHTML(); }

  let fitWatch = null;
  function dropCard() {
    fitWatch?.disconnect();
    card?.destroy();
    card = null; fitWatch = null;
  }
  /** The card of the open scene: its entrance plays when the scene is opened; a repaint after a save shows it settled. */
  function mountCard({ play = true } = {}) {
    dropCard();
    const host = sheet.querySelector('[data-amb-card]');
    if (!host || !selected) return;
    const id = selected;
    card = mountSceneCard(host, { ...cardOptions(id), autoplay: play });
    // The phone is drawn at its real size; a narrower screen shows it scaled down whole, never reflowed.
    const phone = host.closest('.amb-phone'), mine = card;
    const fit = () => {
      if (card !== mine) return;
      const k = Math.min(1, phone.clientWidth / sim.phone);
      host.style.transform = k < 1 ? `scale(${k.toFixed(4)})` : '';
      host.style.marginBottom = k < 1 ? `${(-mine.el.offsetHeight * (1 - k)).toFixed(1)}px` : '';
    };
    fitWatch = new ResizeObserver(fit);
    fitWatch.observe(phone);
    fitWatch.observe(mine.el);
    fit();
    // A scene whose art is still being drawn (its file is not there yet) previews without art, and says so.
    loadSceneArt().then(({ missing }) => {
      const box = sheet.querySelector('[data-amb-pending]');
      if (box && selected === id) box.hidden = !missing.includes(id);
    });
  }
  const refreshCard = () => card?.update(cardOptions(selected));
  let explainTimer = 0;
  function refreshExplain(soon = false) {
    clearTimeout(explainTimer);
    const run = () => {
      const box = sheet.querySelector('[data-amb-explain]');
      if (box && selected && data) box.innerHTML = explainBlock(selected);
      const titleLive = sheet.querySelector('[data-amb-title-live]');
      if (titleLive) titleLive.textContent = sceneTexts(selected, configOf(selected, work[selected]), { firstName: sim.first, years: figures(selected).years }).title;
    };
    if (soon) explainTimer = setTimeout(run, 160); else run();
  }
  function refreshActions() {
    const draft = sheet.querySelector('.amb-actions [data-amb="draft"]');
    if (draft && selected && !saving) draft.disabled = !dirtyOf(selected);
  }
  function paintDetail({ motion = '', play = true } = {}) {
    const pane = sheet.querySelector('.amb-detail-pane');
    if (!pane) return;
    dropCard();
    if (!data || !selected) { pane.innerHTML = data ? `<div class="amb-empty">${icon('star-four')}<p>اختاري مشهداً لمعاينته وضبطه.</p></div>` : ''; return; }
    pane.innerHTML = detailHTML(selected);
    if (motion) pane.querySelector('.amb-detail').dataset.motion = motion;
    mountCard({ play });
  }
  function keepDetailScroll(fn) {
    const box = sheet.querySelector('[data-amb-scroll="detail"]'), top = box?.scrollTop || 0;
    fn();
    const next = sheet.querySelector('[data-amb-scroll="detail"]');
    if (next) next.scrollTop = top;
  }
  /** Repaints the scene's settings section (after adding or removing a window), keeping the scroll and the focus. */
  function repaintSettings(focusSelector = '') {
    keepDetailScroll(() => {
      const settings = sheet.querySelector('.amb-settings');
      if (!settings) return;
      const s = sceneOf(selected);
      settings.innerHTML = `<div class="amb-note" data-amb-note="scene" role="status" aria-live="polite">${noteHTML()}</div>
        <section class="amb-block amb-explain"><h3>لماذا يظهر ما يظهر</h3><div data-amb-explain>${explainBlock(selected)}</div></section>
        ${publishedBlock(s)}${textsBlock(selected)}${scheduleBlock(selected)}`;
    });
    if (focusSelector) sheet.querySelector(focusSelector)?.focus({ preventScroll: false });
  }

  // ---- views (phone: library ↔ scene; desktop: side by side) ----
  function setView(view, motion) {
    const root = studio();
    if (!root) return;
    root.dataset.view = view;
    const library = root.querySelector('.amb-library'), pane = root.querySelector('.amb-detail-pane');
    const phone = !desktop.matches;
    library.inert = phone && view === 'detail';
    pane.inert = phone && view === 'library';
    if (motion && phone && !reduceQuery.matches) {
      root.dataset.motion = motion;
      clearTimeout(setView.timer);
      setView.timer = setTimeout(() => { delete root.dataset.motion; }, 320);
    }
  }
  function openScene(id, { fromUser = true } = {}) {
    if (!sceneOf(id)) return;
    const phone = !desktop.matches;
    const same = selected === id;
    selected = id;
    work[id] ??= normal(baseOf(sceneOf(id)));
    activate = { open: false, choice: activate.choice, until: '' };
    note = null;
    for (const b of sheet.querySelectorAll('.amb-scene')) b.setAttribute('aria-current', String(b.dataset.scene === id));
    if (!same || phone || !sheet.querySelector('.amb-detail')) paintDetail({ motion: phone ? '' : 'swap' });
    if (phone) {
      setView('detail', fromUser ? 'forward' : '');
      if (fromUser && level && !pushed) { pushed = true; level.push(() => { pushed = false; showLibrary(); }); }
      sheet.querySelector('#amb-detail-title')?.focus({ preventScroll: true });
    } else setView('library');
  }
  function showLibrary() {
    if (!live()) return;
    const id = selected;
    const motion = !reduceQuery.matches;
    setView('library', 'back');
    dropCard();
    const pane = sheet.querySelector('.amb-detail-pane');
    const clear = () => { if (studio()?.dataset.view === 'library' && !desktop.matches) pane.innerHTML = ''; };
    if (motion) setTimeout(clear, 240); else clear();
    // The library kept its scroll (it was only hidden); the focus returns to the scene that was open.
    sheet.querySelector(`.amb-scene[data-scene="${CSS.escape(id || '')}"]`)?.focus({ preventScroll: true });
  }
  function back() {
    if (pushed) level.pop(); else showLibrary();
  }

  // ---- loading and saving ----
  // keepSetup: an unsaved order or founding date survives the reload (as unsaved scene edits do), until it is saved or reset.
  async function load({ reset = null, keepSetup = true } = {}) {
    const fresh = await call(backend.client.rpc('admin_ambience'));
    if (!live()) return false;
    const kept = keepSetup && setupDirty() ? { order: [...order], founded } : null;
    data = fresh;
    skew = data.now ? Date.parse(data.now) - Date.now() : 0;
    for (const s of data.scenes) {
      if (!sceneById[s.scene]) continue;
      if (!work[s.scene] || s.scene === reset || !dirtyOf(s.scene)) work[s.scene] = normal(baseOf(s));
    }
    const latest = occasionOrder();
    const same = kept && kept.order.length === latest.length && latest.every((id) => kept.order.includes(id));
    order = same ? kept.order : latest;
    founded = kept ? kept.founded : data.settings.founded_on || '';
    if (!sim.at) sim.at = formatLocal(localOf(now()));
    if (!sim.joined) { const l = localOf(now()); sim.joined = plainDate({ ...l, y: l.y - 1 }); }
    return true;
  }
  async function start() {
    failure = '';
    paintLibrary();
    try {
      if (!await load()) return;
    } catch (problem) {
      if (!live()) return;
      failure = 'تعذّر جلب الأجواء الموسمية: ' + problem.message;
      paintLibrary();
      return;
    }
    paintLibrary();
    if (desktop.matches) {
      const winner = decide(published(), now());
      openScene(winner.scene || ordered()[0]?.scene, { fromUser: false });
    }
    syncDirty();
  }
  const WORDS = { stop: 'جارٍ الإيقاف…', activate: 'جارٍ التفعيل…', 'activate-confirm': 'جارٍ التفعيل…', schedule: 'جارٍ الجدولة…', discard: 'جارٍ الحذف…' };
  const SAVING = ['draft', 'discard', 'stop', 'activate', 'activate-confirm', 'schedule', 'pause', 'setup', 'reload'];
  let giveBack = null;
  function busy(on, pressed) {
    if (!on) giveBack?.();
    giveBack = on && pressed?.classList.contains('button') ? working(pressed, WORDS[pressed.dataset.amb]) : null;
    saving = on;
    setBusy(on);
    for (const b of sheet.querySelectorAll('[data-amb]')) {
      if (!SAVING.includes(b.dataset.amb)) continue;
      if (on) { b.dataset.was = b.disabled ? '1' : ''; b.disabled = true; }
      else if ('was' in b.dataset) { b.disabled = b.dataset.was === '1'; delete b.dataset.was; }
    }
    if (pressed?.isConnected) {
      // A console button says what it is doing (`working`); the pause row keeps its words and says it is working.
      if (!pressed.classList.contains('button')) pressed.classList.toggle('waiting', on);
      pressed.setAttribute('aria-busy', String(on));
      const small = pressed.classList.contains('amb-pause') ? pressed.querySelector('small') : null;
      if (small && on) { pressed.dataset.label = small.textContent; small.textContent = 'لحظة…'; }
      else if (small && pressed.dataset.label) { small.textContent = pressed.dataset.label; delete pressed.dataset.label; }
    }
  }
  function afterSave(action, id) {
    const t = now(), winner = decide(published(), t), name = sceneById[id].name;
    const shows = data.settings.paused ? ' الأجواء كلها متوقفة، فلن يظهر شيء حتى تستأنفيها.'
      : winner.scene === id ? ' ويظهر الآن على بطاقة كل مسوّقة.'
      : winner.scene ? ` يظهر الآن «${sceneById[winner.scene].name}» ${untilText(winner)}.` : ' لا يظهر مشهد الآن.';
    if (action === 'draft') return 'حُفظت المسودة. لا يتغير شيء في تطبيق المسوّقة حتى تجدولي أو تفعّلي.';
    if (action === 'discard') return 'حُذفت المسودة. الإعدادات المنشورة كما هي.';
    if (action === 'schedule') return `جُدول «${name}».` + shows;
    if (action === 'activate') return `فُعّل «${name}» حتى ${when(sceneOf(id).manual_until)}.` + shows;
    if (action === 'stop') return `أُوقف «${name}».` + shows;
    return shows.trim();
  }
  async function save(action, pressed) {
    const id = selected, s = sceneOf(id);
    if (!s || saving || !editable()) return;
    const config = configOf(id, work[id]);
    const issue = action === 'stop' || action === 'discard' ? '' : problemOf(id, config, action, data.settings.founded_on);
    if (issue) { note = { tone: 'error', text: issue }; paintNote(); sheet.querySelector('[data-amb-note="scene"]')?.scrollIntoView({ block: 'nearest' }); return; }
    let until = null;
    if (action === 'activate') {
      until = activateEnd();
      if (!until || until <= now()) { note = { tone: 'error', text: 'اختاري موعد انتهاء للتفعيل بعد الآن' }; paintNote(); return; }
      if (until > now() + 30 * 864e5) { note = { tone: 'error', text: 'التفعيل اليدوي 30 يوماً على الأكثر. للمدد الأطول استعملي الجدولة' }; paintNote(); return; }
    }
    if (action === 'stop' && !await confirm(`إيقاف «${sceneById[id].name}»؟`, 'يتوقف المشهد ويُلغى تفعيله اليدوي إن وُجد. تبقى نصوصه ومواعيده محفوظة للمرة القادمة.', 'إيقاف')) return;
    if (action === 'discard' && !await confirm('تجاهل المسودة؟', 'تُحذف المسودة المحفوظة وتعود الصفحة إلى الإعدادات المنشورة.', 'تجاهل', 'danger')) return;
    if (!live()) return;
    const args = { p_scene: id, p_action: action, p_version: s.version };
    if (action === 'draft' || action === 'schedule' || action === 'activate') args.p_config = config;
    if (action === 'activate') args.p_until = new Date(until).toISOString();
    busy(true, pressed);
    note = null;
    paintNote();
    try {
      await call(backend.client.rpc('admin_ambience_save', args));
      if (!live()) return;
      await load({ reset: id });
      if (!live()) return;
      activate.open = false;
      note = { tone: 'ok', text: afterSave(action, id) };
      notify?.(note.text);
      paintLibrary();
      keepDetailScroll(() => paintDetail({ play: false }));
      syncDirty();
    } catch (problem) {
      if (!live()) return;
      note = { tone: 'error', text: problem.message, stale: problem.code === 'PT409' };
      paintNote();
      sheet.querySelector('[data-amb-note="scene"]')?.scrollIntoView({ block: 'nearest' });
    } finally {
      if (live()) busy(false, pressed);
      else setBusy(false);
      saving = false;
    }
  }
  async function pause(pressed) {
    if (saving || !editable()) return;
    const paused = !data.settings.paused;
    const ok = await confirm(paused ? 'إيقاف كل الأجواء؟' : 'استئناف الأجواء؟',
      paused ? 'لا يظهر أي مشهد على بطاقة أي مسوّقة حتى تستأنفيها. الإيقاف يتقدّم على كل المشاهد والتفعيل اليدوي، ولا يمسّ إعداداتها.'
        : 'تعود المشاهد إلى الظهور حسب مواعيدها وتفعيلها.', paused ? 'إيقاف الكل' : 'استئناف');
    if (!ok || !live()) return;
    busy(true, pressed);
    try {
      await call(backend.client.rpc('admin_ambience_pause', { p_paused: paused, p_version: data.settings.version }));
      if (!live()) return;
      await load();
      if (!live()) return;
      libraryNote = paused ? 'أُوقفت كل الأجواء. لا يظهر أي مشهد حتى تستأنفيها.' : 'استُؤنفت الأجواء، وتظهر المشاهد حسب مواعيدها.';
      notify?.(libraryNote);
      paintLibrary();
      if (selected && sheet.querySelector('.amb-detail')) keepDetailScroll(() => paintDetail({ play: false }));
      sheet.querySelector('[data-amb="pause"]')?.focus({ preventScroll: true });
    } catch (problem) {
      if (!live()) return;
      libraryNote = problem.message;
      if (problem.code === 'PT409') {
        const fresh = await settingsChanged(problem);
        if (!live()) return;
        libraryNote = fresh;
        paintLibrary();
        if (selected && sheet.querySelector('.amb-detail')) keepDetailScroll(() => paintDetail({ play: false }));
        sheet.querySelector('[data-amb="pause"]')?.focus({ preventScroll: true });
        return;
      }
      const box = sheet.querySelector('[data-amb-note="library"]');
      if (box) box.textContent = problem.message;
    } finally {
      if (live()) busy(false, pressed); else setBusy(false);
      saving = false;
    }
  }
  /** The global settings changed on another device (PT409): reload them so the next try sends their fresh version.
   * Unsaved scene edits, order and founding date stay (see load). Returns the server's words and what happened. */
  async function settingsChanged(problem) {
    const said = problem.message.trim(), joined = (more) => (/[.!؟?]$/.test(said) ? `${said} ${more}` : `${said}. ${more}`);
    try {
      await load();
      return joined('حُدّثت البيانات: راجعيها ثم أعيدي المحاولة.');
    } catch (again) {
      return joined(`وتعذّر تحديث البيانات (${again.message}). أغلقي الصفحة وافتحيها من جديد.`);
    }
  }
  async function saveSetup(pressed) {
    if (saving || !editable() || !setupDirty()) return;
    const box = () => sheet.querySelector('[data-amb-note="setup"]');
    const today = plainDate(localOf(now()));
    if (founded && (founded < '2000-01-01' || founded > today)) { box().textContent = 'تاريخ التأسيس بين 2000 واليوم'; return; }
    // The server keeps a founding date once set (an empty value leaves it as it was), so clearing it is refused here
    // rather than reported as saved: the founding anniversary is counted from it.
    if (!founded && data.settings.founded_on) { box().textContent = 'تاريخ التأسيس لا يُمسح بعد تحديده: عدّليه إلى التاريخ الصحيح، أو اضغطي «تراجع».'; return; }
    busy(true, pressed);
    try {
      await call(backend.client.rpc('admin_ambience_setup', { p_founded_on: founded || null, p_order: [...order], p_version: data.settings.version }));
      if (!live()) return;
      await load({ keepSetup: false });
      if (!live()) return;
      paintLibrary();
      if (selected && sheet.querySelector('.amb-detail')) keepDetailScroll(() => paintDetail({ play: false }));
      box().textContent = 'حُفظ الترتيب وتاريخ التأسيس.';
      notify?.('حُفظ ترتيب المناسبات وتاريخ التأسيس.');
      syncDirty();
    } catch (problem) {
      if (!live()) return;
      if (problem.code === 'PT409') {
        // The admin's order and date are kept (load keeps unsaved setup edits), so a second press retries them.
        let text = await settingsChanged(problem);
        if (!live()) return;
        if (setupDirty()) text = text.replace('راجعيها ثم أعيدي المحاولة.', 'بقي ترتيبكِ وتاريخكِ غير المحفوظين كما هما: راجعيهما ثم أعيدي الحفظ.');
        folds.setup = true;
        paintLibrary();
        if (selected && sheet.querySelector('.amb-detail')) keepDetailScroll(() => paintDetail({ play: false }));
        box().textContent = text;
        (sheet.querySelector('[data-amb="setup"]:not([disabled])') || sheet.querySelector('[data-amb-fold="setup"] summary'))?.focus({ preventScroll: true });
        syncDirty();
        return;
      }
      box().textContent = problem.message;
    } finally {
      if (live()) busy(false, pressed); else setBusy(false);
      saving = false;
    }
  }
  async function reload() {
    try {
      await load();
      if (!live()) return;
      note = { tone: 'ok', text: 'حُدّثت البيانات. تعديلاتكِ غير المحفوظة باقية: راجعيها ثم احفظي من جديد.' };
      paintLibrary();
      keepDetailScroll(() => paintDetail({ play: false }));
      syncDirty();
    } catch (problem) {
      if (live()) { note = { tone: 'error', text: problem.message, stale: true }; paintNote(); }
    }
  }

  // ---- events ----
  function editWindowField(target) {
    const [index, key] = target.dataset.ambWin.split(':'), w = work[selected].windows[Number(index)];
    if (!w) return;
    w[key] = key === 'yearly' ? target.checked : target.value;
    if (key === 'start' && w.start && !w.end) {
      const s = parseLocal(w.start);
      if (s) { const e = new Date(Date.UTC(s.y, s.m - 1, s.d + 1, s.hh, s.mm)); w.end = formatLocal({ y: e.getUTCFullYear(), m: e.getUTCMonth() + 1, d: e.getUTCDate(), hh: e.getUTCHours(), mm: e.getUTCMinutes() }); const end = sheet.querySelector(`[data-amb-win="${index}:end"]`); if (end) end.value = w.end; }
    }
    const span = sheet.querySelector(`[data-amb-span="${index}"]`);
    if (span) span.textContent = spanText(w);
    const count = target.closest('.field')?.querySelector('.amb-count');
    if (count && key === 'label') count.textContent = `${[...w.label].length}/30`;
  }
  function edited({ card: cardToo = false, explainToo = false } = {}) {
    if (cardToo) refreshCard();
    if (explainToo) refreshExplain(true);
    refreshActions();
    syncDirty();
  }
  sheet.addEventListener('input', (event) => {
    const t = event.target;
    if (!live() || !t.closest('.amb-studio')) return;
    if (t.dataset.ambField) {
      const key = t.dataset.ambField;
      work[selected][key] = key === 'days' ? t.value : t.value;
      const count = t.closest('.field')?.querySelector('.amb-count');
      if (count) count.textContent = `${[...t.value].length}/${t.maxLength}`;
      edited({ card: true, explainToo: key === 'days' || key === 'title' });
      return;
    }
    if (t.dataset.ambWin) { editWindowField(t); edited({ card: true, explainToo: true }); return; }
    if (t.dataset.ambStory) {
      const [index, key] = t.dataset.ambStory.split(':');
      work[selected].story[Number(index)][key] = t.value;
      const count = t.closest('.field')?.querySelector('.amb-count');
      if (count) count.textContent = `${[...t.value].length}/${t.maxLength}`;
      edited();
      return;
    }
    if (t.dataset.ambSim) {
      const key = t.dataset.ambSim;
      if (key === 'reduced' || key === 'handoff') return;
      sim[key] = t.value;
      refreshCard();
      refreshExplain(true);
      return;
    }
    if (t.matches('[data-amb-until]')) { activate.until = t.value; const end = activateEnd(); sheet.querySelector('.amb-activate-end').textContent = end ? 'ينتهي ' + when(end) : 'اختاري موعد الانتهاء.'; return; }
    if (t.dataset.ambSetup === 'founded') { founded = t.value; refreshSetupButtons(); syncDirty(); }
  }, { signal });
  sheet.addEventListener('change', (event) => {
    const t = event.target;
    if (!live() || !t.closest('.amb-studio')) return;
    if (t.dataset.ambWin?.endsWith(':yearly')) { editWindowField(t); edited({ explainToo: true }); return; }
    if (t.dataset.ambSim === 'reduced') { sim.reduced = t.checked; refreshCard(); return; }
    if (t.dataset.ambSim === 'handoff') { sim.handoff = t.checked; refreshCard(); return; }
    if (t.matches('[data-amb-duration]')) {
      activate.choice = t.value;
      if (t.value === 'until' && !activate.until) activate.until = formatLocal(localOf(now() + 864e5));
      const panel = sheet.querySelector('.amb-activate');
      panel.querySelector('[data-amb-until]').closest('.field').hidden = t.value !== 'until';
      panel.querySelector('[data-amb-until]').value = activate.until;
      const end = activateEnd();
      panel.querySelector('.amb-activate-end').textContent = end ? 'ينتهي ' + when(end) : 'اختاري موعد الانتهاء.';
    }
  }, { signal });
  function refreshSetupButtons() {
    const fold = sheet.querySelector('[data-amb-fold="setup"] .button-row');
    if (fold && editable()) fold.innerHTML = btn('حفظ الترتيب والتاريخ', 'setup', { style: 'primary', attrs: setupDirty() ? '' : 'disabled' }) + (setupDirty() ? btn('تراجع', 'setup-reset', { style: 'text' }) : '');
  }
  function moveOccasion(id, delta) {
    const i = order.indexOf(id), j = i + delta;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    const fold = sheet.querySelector('[data-amb-fold="setup"]');
    const list = fold?.querySelector('.amb-order');
    if (list) {
      const tmp = document.createElement('div');
      tmp.innerHTML = setupBlock();
      list.replaceWith(tmp.querySelector('.amb-order'));
      refreshSetupButtons();
      const again = fold.querySelector(`[data-amb="${delta < 0 ? 'up' : 'down'}"][data-scene="${CSS.escape(id)}"]`);
      (again && !again.disabled ? again : fold.querySelector(`[data-amb="${delta < 0 ? 'down' : 'up'}"][data-scene="${CSS.escape(id)}"]`))?.focus({ preventScroll: true });
      fold.querySelector('[data-amb-note="setup"]').textContent = `«${sceneById[id].name}» الآن في المرتبة ${j + 1}.`;
    }
    syncDirty();
  }
  sheet.addEventListener('click', (event) => {
    const b = event.target.closest('[data-amb]');
    if (!b || !live() || !b.closest('.amb-studio') || b.disabled) return;
    const a = b.dataset.amb, w = selected ? work[selected] : null;
    if (a === 'retry') { void start(); return; }
    if (a === 'open') { openScene(b.dataset.scene); return; }
    if (a === 'back') { back(); return; }
    if (a === 'play' || a === 'preview') {
      card?.play();
      if (a === 'preview') sheet.querySelector('.amb-stage')?.scrollIntoView({ block: 'nearest', behavior: sim.reduced ? 'instant' : 'smooth' });
      return;
    }
    if (a === 'sim') {
      sim[b.dataset.key] = b.dataset.key === 'phone' ? Number(b.dataset.value) : b.dataset.value;
      for (const x of b.parentElement.querySelectorAll('[data-amb="sim"]')) x.setAttribute('aria-pressed', String(x === b));
      refreshCard();
      return;
    }
    if (a === 'sim-now') { sim.at = formatLocal(localOf(now())); sheet.querySelector('[data-amb-sim="at"]').value = sim.at; refreshCard(); refreshExplain(); return; }
    if (a === 'intensity') {
      w.intensity = Number(b.dataset.value);
      for (const x of b.parentElement.querySelectorAll('[data-amb="intensity"]')) x.setAttribute('aria-pressed', String(x === b));
      edited({ card: true });
      return;
    }
    if (a === 'insert-name') {
      const el = (lastText?.isConnected && lastText) || sheet.querySelector('[data-amb-field="title"]');
      if (!el) return;
      const at = el.selectionStart ?? el.value.length, token = '{الاسم}';
      if ([...el.value].length + token.length > el.maxLength) return;
      el.value = el.value.slice(0, at) + token + el.value.slice(el.selectionEnd ?? at);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.focus();
      el.setSelectionRange(at + token.length, at + token.length);
      return;
    }
    if (a === 'days-down' || a === 'days-up') {
      w.days = Math.min(14, Math.max(1, (Number(w.days) || 3) + (a === 'days-up' ? 1 : -1)));
      sheet.querySelector('[data-amb-field="days"]').value = w.days;
      edited({ explainToo: true });
      return;
    }
    if (a === 'win-add') {
      const l = localOf(simAt()), start = formatLocal({ ...l, hh: 0, mm: 0 });
      const e = new Date(Date.UTC(l.y, l.m - 1, l.d + 1));
      w.windows.push({ start, end: formatLocal({ y: e.getUTCFullYear(), m: e.getUTCMonth() + 1, d: e.getUTCDate(), hh: 0, mm: 0 }), yearly: false, label: '', year: '' });
      repaintSettings(`[data-amb-win="${w.windows.length - 1}:start"]`);
      edited({ card: true, explainToo: true });
      return;
    }
    if (a === 'win-preset') {
      const p = PRESETS[selected], y = localOf(now()).y, endYear = p.end < p.start ? y + 1 : y;
      w.windows.push({ start: `${y}-${p.start}`, end: `${endYear}-${p.end}`, yearly: true, label: p.label, year: '' });
      repaintSettings(`[data-amb-win="${w.windows.length - 1}:start"]`);
      edited({ card: true, explainToo: true });
      return;
    }
    if (a === 'win-remove') {
      w.windows.splice(Number(b.dataset.index), 1);
      repaintSettings('[data-amb="win-add"]');
      edited({ card: true, explainToo: true });
      return;
    }
    if (a === 'story-add') { w.story.push({ title: '', body: '', image_url: '' }); repaintSettings(`[data-amb-story="${w.story.length - 1}:title"]`); edited(); return; }
    if (a === 'story-remove') { w.story.splice(Number(b.dataset.index), 1); repaintSettings('[data-amb="story-add"]'); edited(); return; }
    if (a === 'activate') {
      activate.open = !activate.open;
      const panel = sheet.querySelector('.amb-activate');
      panel.hidden = !activate.open;
      b.setAttribute('aria-expanded', String(activate.open));
      if (activate.open) panel.querySelector('[data-amb-duration]:checked')?.focus();
      return;
    }
    if (a === 'activate-cancel') { activate.open = false; sheet.querySelector('.amb-activate').hidden = true; sheet.querySelector('[data-amb="activate"]')?.focus(); return; }
    if (a === 'activate-confirm') { void save('activate', b); return; }
    if (['draft', 'schedule', 'stop', 'discard'].includes(a)) { void save(a, b); return; }
    if (a === 'reload') { void reload(); return; }
    if (a === 'pause') { void pause(b); return; }
    if (a === 'up' || a === 'down') { moveOccasion(b.dataset.scene, a === 'up' ? -1 : 1); return; }
    if (a === 'setup') { void saveSetup(b); return; }
    if (a === 'setup-reset') { order = occasionOrder(); founded = data.settings.founded_on || ''; folds.setup = true; paintLibrary(); syncDirty(); sheet.querySelector('[data-amb-fold="setup"] summary')?.focus(); }
  }, { signal });
  sheet.addEventListener('focusin', (event) => {
    if (event.target.matches?.('[data-amb-field="title"], [data-amb-field="greeting"], [data-amb-field="subtitle"]')) lastText = event.target;
  }, { signal });
  sheet.addEventListener('toggle', (event) => {
    const fold = event.target.closest?.('[data-amb-fold]');
    if (fold) folds[fold.dataset.ambFold] = fold.open;
  }, { signal, capture: true });
  sheet.addEventListener('keydown', (event) => {
    if (!live()) return;
    if (event.key === 'Escape' && activate.open && event.target.closest?.('.amb-actions')) {
      event.preventDefault();
      activate.open = false;
      sheet.querySelector('.amb-activate').hidden = true;
      sheet.querySelector('[data-amb="activate"]')?.focus();
      return;
    }
    // The library: arrows move between scenes.
    const item = event.target.closest?.('.amb-scene');
    const delta = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (item && delta) {
      const all = [...sheet.querySelectorAll('.amb-scene')], next = all[all.indexOf(item) + delta];
      if (next) { event.preventDefault(); next.focus(); }
    }
  }, { signal });
  const crossed = () => {
    if (!live() || !data) return;
    setView(studio().dataset.view);
    if (desktop.matches && selected && !sheet.querySelector('.amb-detail')) paintDetail({ play: false });
  };
  desktop.addEventListener('change', crossed, { signal });
  sheet.addEventListener('close', () => {
    lifecycle.abort();
    clearTimeout(explainTimer);
    dropCard();
    for (const t of thumbs) t.destroy();
    thumbs = [];
  }, { once: true, signal });

  show(shellHTML());
  void start();
}
