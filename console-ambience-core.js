// «الأجواء الموسمية» (seasonal ambience on the NatureCare Plus membership card): the fifteen scenes, their default
// texts, and the decision the server makes (supabase/migrations/20261206150000_seasonal_ambience.sql,
// naturecare_private.ambience_decide), repeated here so the console can preview any instant and any draft without
// saving. tests/seasonal-ambience.test.cjs compares both on the same states and instants; change them together.
// The marketer app keeps its own copy of the texts (apps/marketer/src/live/plus/ambience/catalog.ts), checked against
// this one by tests/ambience-texts.test.cjs.
//
// Rules: Asia/Damascus wall time, start included and end excluded. The pause beats everything; then a timed manual
// activation (the latest first), a public occasion (by rank, then the latest start), the member's join anniversary
// (after each full year), the weather (by rank). One scene at a time.

export const ZONE = 'Asia/Damascus';

/** kind: weather | occasion | membership. rank: the default order (public occasions and weather, lower first). */
export const SCENES = [
 { id: 'snow', kind: 'weather', rank: 10, name: 'الثلج المتساقط', short: 'ثلج', motion: 'حبيبات بيضاء مستديرة تهبط بأحجام وسرعات متفاوتة مع انحراف خفيف، وأثر أبيض رقيق عند زاويتي الحافة السفلية.' },
 { id: 'rain', kind: 'weather', rank: 20, name: 'المطر الغزير', short: 'مطر', motion: 'خطوط رفيعة مائلة في اتجاه واحد، القريبة أطول وأسرع، وتموّجات قصيرة عند الحافة. صامت وهادئ الإضاءة.' },
 { id: 'ramadan', kind: 'occasion', rank: 40, name: 'رمضان', motif: 'فانوس الشباك', title: 'رمضان كريم', greeting: 'رمضان كريم، وكل عام وأنتِ بخير',
   motion: 'فانوس نحاسي يتدلّى من طرف مشربية، يتأرجح مرة ويلقي نجمة ضوء على الحافة ثم يهدأ. خفيف نهاراً وعنبري مساءً.' },
 { id: 'eid_fitr', kind: 'occasion', rank: 10, name: 'عيد الفطر', motif: 'عيدِك ياسمين', title: 'ينعاد عليكِ يا {الاسم}', untitled: 'فطر سعيد',
   greeting: 'ينعاد عليكِ يا {الاسم}، وكل عام وأنتِ بخير', ungreeted: 'فطر سعيد، وكل عام وأنتِ بخير', share: true,
   motion: 'ثلاث زهرات ياسمين دمشقي تتفتّح بالتتابع على غصن واحد.' },
 { id: 'eid_adha', kind: 'occasion', rank: 20, name: 'عيد الأضحى', motif: 'خروف العيد', title: 'أضحى مبارك', greeting: 'أضحى مبارك، وكل عام وأنتِ بخير', share: true,
   motion: 'خروف صغير بصوف عاجي يمشي خطوتين على الحافة السفلية، يلتفت ويحرك أذنه ويستقر.' },
 { id: 'liberation_day', kind: 'occasion', rank: 30, name: 'اليوم الوطني السوري', motif: 'عيد التحرير', title: 'اليوم الوطني السوري',
   subtitle: 'عيد التحرير · 8 كانون الأول', greeting: 'كل عام وسوريا وأهلها بخير', share: true,
   motion: 'شبابيك بيوت سورية تضاء واحداً بعد الآخر، وعند آخر شرفة ينسدل العلم السوري.' },
 { id: 'mawlid', kind: 'occasion', rank: 50, name: 'المولد النبوي الشريف', motif: 'نور المشربية', title: 'مولد نبوي مبارك', greeting: 'مولد نبوي مبارك، وكل عام وأنتِ بخير', share: true,
   motion: 'شعاع دافئ يمرّ خلف نقش هندسي فيتحرّك ظله على طرف البطاقة ثم يستقر الضوء.' },
 { id: 'christmas', kind: 'occasion', rank: 60, name: 'عيد الميلاد المجيد', motif: 'نجمة الشباك', title: 'ميلاد مجيد', greeting: 'ميلاد مجيد، وكل عام وأنتِ بخير', share: true,
   motion: 'طيّات نجمة ورقية تنفتح فوق غصن صنوبر، ثم يضيء مركزها مرة واحدة.' },
 { id: 'easter', kind: 'occasion', rank: 70, name: 'عيد الفصح المجيد', motif: 'بيضة الفصح الملوّنة', title: 'فصح مجيد', greeting: 'فصح مجيد، وكل عام وأنتِ بخير', share: true,
   motion: 'بيضة مزخرفة تتدحرج ربع دورة على الحافة فينكشف نقش زهرة ملوّنة، ثم تستقر.' },
 { id: 'hijri_new_year', kind: 'occasion', rank: 80, name: 'رأس السنة الهجرية', motif: 'هلال المحرّم', title: 'عام هجري مبارك', greeting: 'عام هجري مبارك، وكل عام وأنتِ بخير', share: true,
   motion: 'خط حبر ذهبي يرسم قوس الهلال بضربة واحدة، ثم تنكشف السنة الهجرية داخله.' },
 { id: 'new_year', kind: 'occasion', rank: 90, name: 'رأس السنة الميلادية', motif: 'صفحة جديدة', title: 'يا رب تكون سنة خير', greeting: 'يا رب تكون سنة خير، وكل عام وأنتِ بخير', share: true,
   motion: 'ورقة تقويم تنقلب إلى سنة المناسبة، وتترك طيّتها خطاً أخضر تحت الرقم.' },
 { id: 'mothers_day', kind: 'occasion', rank: 100, name: 'عيد الأم', motif: 'وردة لمن تحبّين', title: 'كل الحب في عيد الأم', greeting: 'كل الحب في عيد الأم', share: true, dedication: true,
   motion: 'طيّات ورقة تنفتح لتصير وردة جورية.' },
 { id: 'founding', kind: 'occasion', rank: 110, name: 'ذكرى تأسيس NatureCare', motif: 'من بذرة لشجرة', title: 'معاً نكبر', greeting: 'معاً نكبر. شكراً لأنكِ جزء من حكايتنا', share: true, story: true,
   motion: 'بذرة تنشق، يرتفع ساقها وتتفرّع منه شجرة صغيرة.' },
 { id: 'spring', kind: 'occasion', rank: 120, name: 'حلول الربيع', motif: 'نسمة من الشام', title: 'أهلًا بالربيع', greeting: 'أهلًا بالربيع، ربيع عامر بالخير', share: true, replay: 'شاهدي الفراشة من جديد',
   motion: 'ورقتان تنحنيان مع النسمة، وفراشة تدخل في مسار قصير وتحطّ على الغصن.' },
 { id: 'membership', kind: 'membership', rank: 0, name: 'ذكرى انضمام المسوّقة', motif: 'ختم السنة', share: true,
   motion: 'ختم يهبط على زاوية البطاقة ثم يرتفع ويترك عدد سنوات العضوية المكتملة. لصاحبة الحساب فقط.' },
];
export const sceneById = Object.fromEntries(SCENES.map((scene) => [scene.id, scene]));
export const LAYERS = { manual: 'تفعيل يدوي محدد المدة', occasion: 'مناسبة عامة', membership: 'ذكرى العضوية للحساب المستحق', weather: 'الطقس' };
export const INTENSITY = [[1, 'خفيف'], [2, 'متوسط'], [3, 'غزير']];

/** «صار لنا سنة سوا», then the Arabic count for the years. */
export function yearsPhrase(years) {
 const n = Math.max(1, Math.trunc(Number(years) || 1));
 if (n === 1) return 'صار لنا سنة سوا';
 if (n === 2) return 'صار لنا سنتين سوا';
 return `صار لنا ${n} ${n <= 10 ? 'سنين' : 'سنة'} سوا`;
}

/** The texts the card and the greeting show: the administration's text, otherwise the default; «{الاسم}» is her first
 * name, and without one the scene's text without a name. */
export function sceneTexts(id, config = {}, { firstName = '', years = null } = {}) {
 const scene = sceneById[id] || {};
 const name = String(firstName || '').trim();
 const fill = (text, fallback) => {
  if (!text) return '';
  if (!text.includes('{الاسم}')) return text;
  return name ? text.replaceAll('{الاسم}', name) : fallback || text.replace(/\s*يا\s*\{الاسم\}/g, '').replaceAll('{الاسم}', '').trim();
 };
 if (id === 'membership') {
  const phrase = yearsPhrase(years);
  return { title: fill(config.title, phrase) || phrase, subtitle: config.subtitle || '', greeting: fill(config.greeting, '') || phrase + '. شكراً لأنكِ معنا' };
 }
 return {
  title: fill(config.title || scene.title || '', scene.untitled),
  subtitle: config.subtitle ?? scene.subtitle ?? '',
  greeting: fill(config.greeting || scene.greeting || '', scene.ungreeted),
 };
}

// ---- Damascus wall time ----
const parts = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
 hour: '2-digit', minute: '2-digit', second: '2-digit' });
/** The wall time in Damascus of an instant: {y, m, d, hh, mm, ss}. */
export function localOf(instant) {
 const p = Object.fromEntries(parts.formatToParts(new Date(instant)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
 return { y: p.year, m: p.month, d: p.day, hh: p.hour % 24, mm: p.minute, ss: p.second };
}
const offset = (ms) => { const l = localOf(ms); return Date.UTC(l.y, l.m - 1, l.d, l.hh, l.mm, l.ss) - Math.floor(ms / 1000) * 1000; };
/** The instant of a Damascus wall time. */
export function instantOf(local) {
 const guess = Date.UTC(local.y, local.m - 1, local.d, local.hh || 0, local.mm || 0);
 return guess - offset(guess - offset(guess));
}
const pad = (n, w = 2) => String(n).padStart(w, '0');
export const parseLocal = (text) => {
 const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(text || ''));
 return m ? { y: +m[1], m: +m[2], d: +m[3], hh: +m[4], mm: +m[5] } : null;
};
export const formatLocal = (l) => `${pad(l.y, 4)}-${pad(l.m)}-${pad(l.d)}T${pad(l.hh || 0)}:${pad(l.mm || 0)}`;
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** Years added the way PostgreSQL adds them: 29 February becomes 28 February in a common year. */
const addYears = (l, n) => ({ ...l, y: l.y + n, d: Math.min(l.d, daysIn(l.y + n, l.m)) });
const addDays = (l, n) => { const t = new Date(Date.UTC(l.y, l.m - 1, l.d + n, l.hh || 0, l.mm || 0)); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), hh: t.getUTCHours(), mm: t.getUTCMinutes() }; };
const before = (a, b) => a.m < b.m || (a.m === b.m && a.d < b.d);
/** Completed years from one date to another (PostgreSQL's age()). */
const completed = (from, to) => to.y - from.y - (before(to, from) ? 1 : 0);
const dateOnly = (text) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text || '')); return m ? { y: +m[1], m: +m[2], d: +m[3], hh: 0, mm: 0 } : null; };

/** The state as the server's decision function takes it: an array of scenes with their kind and rank. */
export function serverState(state) {
 const list = Array.isArray(state.scenes) ? state.scenes : Object.entries(state.scenes || {}).map(([scene, value]) => ({ scene, ...value }));
 return {
  paused: !!state.paused,
  founded_on: state.founded_on || null,
  scenes: list.filter((s) => sceneById[s.scene]).map((s) => ({
   scene: s.scene, kind: sceneById[s.scene].kind, rank: Number.isFinite(Number(s.rank)) ? Number(s.rank) : sceneById[s.scene].rank,
   enabled: !!s.enabled, config: s.config || {}, manual_since: s.manual_since || null, manual_until: s.manual_until || null,
  })),
 };
}

const lessKey = (a, b) => { for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) return a[i] < b[i]; } return false; };
const empty = (reason, next) => ({ scene: null, layer: null, reason, cycle: null, until: null, next_check: next, year: null, years: null, label: null });

/** The scene that shows at `at` for `member` ({joined_at, first_name} or null), as the server decides it. */
export function decide(input, at, member = null) {
 const state = serverState(input);
 const now = new Date(at).getTime();
 if (state.paused) return empty('paused', null);
 const local = localOf(now), y = local.y;
 const founded = dateOnly(state.founded_on);
 const joined = member?.joined_at ? (() => { const l = localOf(Date.parse(member.joined_at)); return { y: l.y, m: l.m, d: l.d, hh: 0, mm: 0 }; })() : null;
 let best = null, bestKey = null, next = null;
 const boundary = (t) => { if (t > now && (next === null || t < next)) next = t; };
 const offer = (cand, key) => {
  if (!best || lessKey(key, bestKey) || (key.every((v, i) => v === bestKey[i]) && cand.scene < best.scene)) { best = cand; bestKey = key; }
 };
 for (const s of state.scenes) {
  const { scene, kind } = s, cfg = s.config || {};
  const ms = s.manual_since ? Date.parse(s.manual_since) : null, mu = s.manual_until ? Date.parse(s.manual_until) : null;
  if (ms !== null && mu !== null) {
   boundary(ms); boundary(mu);
   if (ms <= now && now < mu) {
    let years = null, year = null;
    if (scene === 'membership') years = joined ? completed(joined, local) : 0;
    else if (scene === 'founding' && founded) years = completed(founded, local);
    else if (scene === 'new_year') year = y + (local.m === 12 ? 1 : 0);
    if (scene !== 'membership' || years >= 1)
     offer({ scene, layer: 'manual', reason: 'manual', cycle: `${scene}@manual:${Math.floor(ms)}`, until: mu, year, years, label: null }, [0, -ms / 1000, 0]);
   }
  }
  if (!s.enabled) continue;
  let windows = Array.isArray(cfg.windows) ? cfg.windows : [];
  if (scene === 'membership') {
   if (!joined) continue;
   const days = Number(cfg.days) || 3;
   for (let k = y - 1; k <= y; k++) {
    const years = k - joined.y;
    if (years < 1) continue;
    const s1 = addYears(joined, years), e1 = addDays(s1, days);
    const st = instantOf(s1), en = instantOf(e1);
    boundary(st); boundary(en);
    if (st <= now && now < en) offer({ scene, layer: 'membership', reason: 'membership', cycle: `membership@${k}`, until: en, year: null, years, label: null }, [2, 0, -st / 1000]);
   }
   const ahead = y + 1 - joined.y;
   if (ahead >= 1) boundary(instantOf(addYears(joined, ahead)));
   continue;
  }
  if (kind === 'weather' && windows.length === 0) {
   offer({ scene, layer: 'weather', reason: 'weather', cycle: `${scene}@always`, until: null, year: null, years: null, label: null }, [3, s.rank, 0]);
   continue;
  }
  if (scene === 'founding' && windows.length === 0 && founded) windows = [{ start: formatLocal(founded), end: formatLocal(addDays(founded, 1)), yearly: true }];
  for (const w of windows) {
   const s0 = parseLocal(w.start), e0 = parseLocal(w.end);
   if (!s0 || !e0) continue;
   const offsets = w.yearly ? [y - 1 - s0.y, y - s0.y, y + 1 - s0.y] : [0];
   for (const off of offsets) {
    const s1 = addYears(s0, off), e1 = addYears(e0, off);
    const st = instantOf(s1), en = instantOf(e1);
    boundary(st); boundary(en);
    if (st <= now && now < en) {
     let year = null, years = null;
     if (scene === 'new_year') year = w.year ?? s1.y + (s1.m === 12 ? 1 : 0);
     else if (scene === 'hijri_new_year') year = w.year ?? null;
     else if (scene === 'founding' && founded) years = s1.y - founded.y;
     const layer = kind === 'weather' ? 'weather' : 'occasion';
     offer({ scene, layer, reason: layer, cycle: `${scene}@${formatLocal(s1)}`, until: en, year, years, label: w.label ?? null }, [kind === 'weather' ? 3 : 1, s.rank, -st / 1000]);
    }
   }
  }
 }
 if (!best) return empty('none', next === null ? null : new Date(next).toISOString());
 return { ...best, until: best.until === null ? null : new Date(best.until).toISOString(), next_check: next === null ? null : new Date(next).toISOString() };
}

/** Without one scene (stopped now): what would show in its place. */
export function without(input, scene) {
 const state = serverState(input);
 return { ...state, scenes: state.scenes.filter((s) => s.scene !== scene) };
}

/** The scene after this one: the first instant, from the next boundaries on, at which a different scene shows. */
export function upcoming(input, at, member = null, steps = 60) {
 let t = new Date(at).getTime(), current = decide(input, t, member);
 for (let i = 0; i < steps; i++) {
  if (!current.next_check) return null;
  t = Date.parse(current.next_check);
  const later = decide(input, t, member);
  if (later.scene && (later.scene !== current.scene || later.cycle !== current.cycle)) return { ...later, at: new Date(t).toISOString() };
  current = later;
 }
 return null;
}

/** The decision explained: who wins and why, what would show if it were stopped now, and what shows when it ends. */
export function explain(input, at, member = null) {
 const winner = decide(input, at, member);
 if (!winner.scene) return { winner, instead: null, after: null };
 const instead = decide(without(input, winner.scene), at, member);
 const after = winner.until ? { ...decide(input, Date.parse(winner.until), member), at: winner.until } : null;
 return { winner, instead, after };
}
