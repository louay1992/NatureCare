/*
 * NatureCare UI sounds: the one synthesiser behind the preview page (preview/marketer-sounds.html, which carries a copy
 * between its ENGINE markers) and the files the marketer app plays (scripts/sounds/render.cjs renders every sound and
 * variant to apps/marketer/assets/sounds and writes src/sound/soundAssets.ts). Plain browser script: it declares globals.
 * Two personalities: E is «زمرّد» (calm, wood and glass), X is «ذهب» (bright, plucks, brass and sparkle).
 * Every sound sits in D major pentatonic so sounds that follow each other agree.
 * Edit here, then run `node scripts/sounds/render.cjs` (it also refreshes the preview's copy).
 */
/* ============ Engine ============ */
const MAKEUP = 2.6;
/* Swipe ticks climb the D-major pentatonic; wizard steps climb D, E, F#, A. */
const PENTA = [86, 88, 90, 93, 95], STEP = [74, 76, 78, 81], OTP = [79, 81, 83, 86, 88, 90];
/* The OTP puzzle's slides climb two octaves of the pentatonic as it nears the picture. */
const SLIDE = [74, 76, 78, 81, 83, 86, 88, 90];
const N = n => 440 * Math.pow(2, (n - 69) / 12);
const impulseCache = new WeakMap();
function impulse(ctx, sec = 1.9, decay = 2.8) {
  if (impulseCache.has(ctx)) return impulseCache.get(ctx);
  const len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 * 2 - 1; };
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = rnd() * Math.pow(1 - i / len, decay); }
  impulseCache.set(ctx, b); return b;
}
function makeBus(ctx, volume) {
  const master = ctx.createGain(); master.gain.value = volume * MAKEUP;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = .003; comp.release.value = .2;
  master.connect(comp); comp.connect(ctx.destination);
  const dry = ctx.createGain(); dry.connect(master);
  const verb = ctx.createConvolver(); verb.buffer = impulse(ctx);
  const wetOut = ctx.createGain(); wetOut.gain.value = .9; verb.connect(wetOut); wetOut.connect(master);
  return { ctx, master, comp, dry, verb, seed: 11 };
}
function rand(b) { b.seed = (b.seed * 16807) % 2147483647; return b.seed / 2147483647; }
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function osc(b, type, f, t, dur) { const o = b.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + dur + .1); return o; }
function gainNode(b) { return b.ctx.createGain(); }
function send(b, node, wet, pan) {
  let n = node;
  if (pan) { const p = b.ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); n = p; }
  n.connect(b.dry);
  if (wet) { const s = gainNode(b); s.gain.value = wet; n.connect(s); s.connect(b.verb); }
}
function noiseSrc(b, t, dur) {
  const len = Math.floor(b.ctx.sampleRate * dur), buf = b.ctx.createBuffer(1, len, b.ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = rand(b) * 2 - 1;
  const s = b.ctx.createBufferSource(); s.buffer = buf; s.start(t); return s;
}
/* voices */
function bell(b, f, t, o = {}) {
  const { g = .2, d = 1.2, ratio = 3.5, index = 1.6, wet = .35, pan = 0 } = o;
  const c = osc(b, "sine", f, t, d), m = osc(b, "sine", f * ratio, t, d), mg = gainNode(b);
  mg.gain.setValueAtTime(f * index, t); mg.gain.exponentialRampToValueAtTime(1, t + d * .8);
  m.connect(mg); mg.connect(c.frequency);
  const v = gainNode(b); env(v, t, .004, g, d); c.connect(v); send(b, v, wet, pan);
}
function marimba(b, f, t, o = {}) {
  const { g = .25, d = .42, wet = .18, pan = 0 } = o;
  const a = osc(b, "sine", f, t, d), h = osc(b, "sine", f * 3.98, t, .08), h2 = osc(b, "sine", f * 9.9, t, .03);
  const va = gainNode(b), vh = gainNode(b), vh2 = gainNode(b);
  env(va, t, .002, g, d); env(vh, t, .001, g * .4, .06); env(vh2, t, .001, g * .12, .02);
  a.connect(va); h.connect(vh); h2.connect(vh2);
  const mix = gainNode(b); va.connect(mix); vh.connect(mix); vh2.connect(mix); send(b, mix, wet, pan);
}
function pluck(b, f, t, o = {}) {
  const { g = .18, d = .32, wet = .16, type = "triangle", cut = 5000, pan = 0 } = o;
  const s = osc(b, type, f, t, d), lp = b.ctx.createBiquadFilter(); lp.type = "lowpass";
  lp.frequency.setValueAtTime(cut, t); lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.2, 200), t + d);
  const v = gainNode(b); env(v, t, .003, g, d); s.connect(lp); lp.connect(v); send(b, v, wet, pan);
}
function click(b, t, o = {}) {
  const { g = .12, f = 3000, q = 1.4, d = .025, wet = 0 } = o;
  const s = noiseSrc(b, t, d + .02), bp = b.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = q;
  const v = gainNode(b); env(v, t, .001, g, d); s.connect(bp); bp.connect(v); send(b, v, wet);
}
function whoosh(b, t, o = {}) {
  const { d = .35, from = 400, to = 3000, g = .1, wet = .25, q = .9 } = o;
  const s = noiseSrc(b, t, d + .05), bp = b.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = q;
  bp.frequency.setValueAtTime(from, t); bp.frequency.exponentialRampToValueAtTime(to, t + d);
  const v = gainNode(b); v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(g, t + d * .7); v.gain.exponentialRampToValueAtTime(.0001, t + d);
  s.connect(bp); bp.connect(v); send(b, v, wet);
}
function thump(b, t, o = {}) {
  const { g = .4, from = 170, to = 48, d = .22 } = o;
  const s = osc(b, "sine", from, t, d); s.frequency.exponentialRampToValueAtTime(to, t + d);
  const v = gainNode(b); env(v, t, .003, g, d); s.connect(v); send(b, v, 0);
}
function sparkle(b, t, o = {}) {
  const { n = 6, g = .045, span = .35, wet = .55, lo = 2400, hi = 5600 } = o;
  for (let i = 0; i < n; i++) { const f = lo + rand(b) * (hi - lo); bell(b, f, t + rand(b) * span, { g: g * (.6 + rand(b) * .6), d: .35, ratio: 2.01, index: .6, wet }); }
}
function brass(b, f, t, o = {}) {
  const { g = .09, d = .55, wet = .25 } = o;
  const lp = b.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 1.2;
  lp.frequency.setValueAtTime(500, t); lp.frequency.exponentialRampToValueAtTime(3200, t + .06); lp.frequency.exponentialRampToValueAtTime(900, t + d);
  const v = gainNode(b); env(v, t, .02, g, d);
  [-7, 7].forEach(c => { const s = osc(b, "sawtooth", f, t, d + .03); s.detune.value = c; s.connect(lp); });
  lp.connect(v); send(b, v, wet);
}

function glide(b, t, o = {}) {
  const { from = 300, to = 800, d = .15, g = .06, wet = .1 } = o;
  const s = osc(b, "sine", from, t, d); s.frequency.exponentialRampToValueAtTime(to, t + d);
  const v = gainNode(b); env(v, t, .005, g, d); s.connect(v); send(b, v, wet);
}
function boing(b, t, o = {}) {
  const { f = 300, g = .08, d = .25, wet = .08 } = o;
  const s = osc(b, "sine", f, t, d); s.frequency.exponentialRampToValueAtTime(f * .6, t + d);
  const l = osc(b, "sine", 22, t, d), lg = gainNode(b); lg.gain.value = f * .08; l.connect(lg); lg.connect(s.frequency);
  const v = gainNode(b); env(v, t, .003, g, d); s.connect(v); send(b, v, wet);
}
function growl(b, t, o = {}) {
  const { f = 95, to = 105, d = .28, g = .05 } = o;
  const s = osc(b, "sawtooth", f, t, d); s.frequency.linearRampToValueAtTime(to, t + d);
  const lp = b.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 700;
  const v = gainNode(b); env(v, t, .03, g, d);
  const l = osc(b, "sine", 26, t, d), lg = gainNode(b); lg.gain.value = g * .5; l.connect(lg); lg.connect(v.gain);
  s.connect(lp); lp.connect(v); send(b, v, .05);
}

/* ============ Sound catalogue ============ */
const ICON = {
  tap: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>',
  toggle: '<rect x="3" y="8" width="18" height="8" rx="4"/><circle cx="16" cy="12" r="2.4"/>',
  tab: '<path d="M4 18h16M7 14v4M12 10v8M17 14v4"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>',
  otp: '<rect x="3" y="7" width="4" height="10" rx="1"/><rect x="10" y="7" width="4" height="10" rx="1"/><rect x="17" y="7" width="4" height="10" rx="1"/>',
  cart: '<path d="M4 5h2l2 10h10l2-7H7"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  remove: '<path d="M5 7h14M9 7V5h6v2M7 7l1 12h8l1-12"/>',
  share: '<circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="18" cy="18" r="2.4"/><path d="M8 11l8-4M8 13l8 4"/>',
  send: '<path d="M21 3 3 11l7 2 2 7z"/><path d="M10 13l11-10"/>',
  box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  coin: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/>',
  goal: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>',
  crown: '<path d="M4 17l-1-9 5 4 4-6 4 6 5-4-1 9z"/><path d="M4 20h16"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/><path d="M19 4v4M17 6h4"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  warn: '<path d="M12 4 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/>',
  cards: '<rect x="6" y="4" width="12" height="16" rx="2"/><path d="M3 7v10M21 7v10"/>',
  edge: '<path d="M4 4v16"/><path d="M20 12H9M13 8l-4 4 4 4"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  handshake: '<path d="M3 12l4-4 5 3 5-3 4 4-6 6-3-2-3 2z"/>',
  truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  note: '<path d="M5 4h10l4 4v12H5z"/><path d="M15 4v4h4M8 12h8M8 16h5"/>',
  x: '<circle cx="12" cy="12" r="8"/><path d="M9 9l6 6M15 9l-6 6"/>',
  back: '<path d="M9 7 4 12l5 5"/><path d="M4 12h11a5 5 0 0 1 0 10h-2"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  next: '<path d="M14 6l-6 6 6 6"/>',
  prev: '<path d="M10 6l6 6-6 6"/>',
  check: '<circle cx="12" cy="12" r="8"/><path d="M8 12l3 3 5-6"/>',
  asterisk: '<path d="M12 5v14M6 8.5l12 7M18 8.5l-12 7"/>',
  throw: '<path d="M4 18c4-1 8-5 10-10"/><path d="M10 7l4 1 1 4"/><circle cx="18" cy="5" r="2"/>',
  wall: '<path d="M20 3v18"/><circle cx="12" cy="12" r="4"/><path d="M3 9h3M3 15h3M7 5l2 2M7 19l2-2"/>',
  letters: '<path d="M4 18V6h4a3 3 0 0 1 0 6H4M14 6v12h6"/>',
  fall: '<circle cx="12" cy="7" r="3"/><path d="M12 12v4M5 20h14M8 17l-2 1M16 17l2 1"/>',
  stars: '<path d="M12 3l1.8 3.7 4 .6-2.9 2.8.7 4L12 12.2 8.4 14l.7-4L6.2 7.3l4-.6z"/><path d="M5 18h14"/>',
  rise: '<circle cx="12" cy="6" r="3"/><path d="M12 11v9M8 15l4-4 4 4"/>',
  angry: '<circle cx="12" cy="13" r="7"/><path d="M8 10l3 1.5M16 10l-3 1.5M9 17c1.5-1.5 4.5-1.5 6 0M18 3l-2 3M21 6l-3 1"/>',
  steps: '<path d="M7 20c-2 0-3-2-3-4s1-3 3-3 3 1 3 3-1 4-3 4zM17 11c-2 0-3-2-3-4s1-3 3-3 3 1 3 3-1 4-3 4z"/>',
  grab: '<path d="M4 15c4 0 6-3 9-3h4"/><path d="M17 9l3 3-3 3"/><path d="M4 9h5"/>',
  home: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z"/><path d="M9 9l6 6M15 9l-6 6"/>'
};

const SOUNDS = [
  { group: "لمسات يومية", id: "tap", icon: "tap", title: "لمسة زر", when: "الأزرار الأساسية: إضافة، متابعة، حفظ.", dur: .25,
    hap: "selection", vib: [8], len: "30ms",
    descE: "نقرة خشبية ناعمة مع لمعة قصيرة جدًا.", descX: "نقرة أوضح مع نغمة وترية مشرقة.",
    E(b, t) { click(b, t, { g: .14, f: 2200 }); marimba(b, N(91), t, { g: .09, d: .08, wet: .04 }); },
    X(b, t) { click(b, t, { g: .2, f: 3600, d: .018 }); pluck(b, N(88), t, { g: .15, d: .12, cut: 7000, wet: .06 }); } },
  { group: "لمسات يومية", id: "toggle", icon: "toggle", title: "مفتاح تشغيل وإيقاف", when: "التفضيلات والمرشحات: تشغيل يصعد، وإيقاف ينزل.", dur: .6,
    hap: "light", vib: [10, 40, 10], len: "120ms",
    descE: "نغمتا ماريمبا صاعدتان ثم نازلتان.", descX: "نغمتان وتريتان أسرع مع نقرة.",
    E(b, t) { marimba(b, N(79), t, { g: .14, d: .18 }); marimba(b, N(86), t + .07, { g: .14, d: .22 });
              marimba(b, N(86), t + .34, { g: .1, d: .15 }); marimba(b, N(79), t + .4, { g: .1, d: .18 }); },
    X(b, t) { click(b, t, { g: .1, f: 3200 }); pluck(b, N(81), t, { g: .14, d: .14 }); pluck(b, N(88), t + .05, { g: .14, d: .18 });
              click(b, t + .32, { g: .08, f: 2600 }); pluck(b, N(88), t + .32, { g: .11, d: .12 }); pluck(b, N(81), t + .37, { g: .11, d: .15 }); } },
  { group: "لمسات يومية", id: "tab", icon: "tab", title: "تبديل التبويب", when: "الشريط السفلي، مع حركة المؤشر الدائري.", dur: .35,
    hap: "selection", vib: [6], len: "90ms",
    descE: "طرقة زجاجية خفيفة.", descX: "نفَس هواء قصير ثم نغمة.",
    E(b, t) { click(b, t, { g: .08, f: 1800 }); marimba(b, N(84), t, { g: .12, d: .14, wet: .1 }); },
    X(b, t) { whoosh(b, t, { d: .08, from: 1800, to: 5200, g: .06, wet: .05 }); pluck(b, N(86), t + .05, { g: .12, d: .16 }); } },
  { group: "لمسات يومية", id: "refresh", icon: "refresh", title: "سحب للتحديث", when: "عند تجاوز حد السحب ثم عند اكتمال التحديث.", dur: .8,
    hap: "light → success", vib: [6, 280, 12], len: "0.4s",
    descE: "هبّة هواء خفيفة ثم طرقة اكتمال.", descX: "هبّة صاعدة ثم نغمتان مشرقتان.",
    E(b, t) { whoosh(b, t, { d: .3, from: 300, to: 1300, g: .05 }); marimba(b, N(88), t + .32, { g: .12, d: .25 }); },
    X(b, t) { whoosh(b, t, { d: .3, from: 300, to: 2600, g: .09 }); pluck(b, N(86), t + .3, { g: .13, d: .18 }); pluck(b, N(93), t + .36, { g: .12, d: .25 }); } },
  { group: "لمسات يومية", id: "otp", icon: "otp", title: "إدخال رمز التحقق", when: "طرقة مع كل خانة تتصاعد، ثم جرس النجاح بعد قبول الخادم.", dur: 1.6,
    hap: "selection × 4 → success", vib: [5, 115, 5, 115, 5, 115, 5, 180, 20], len: "1.2s",
    descE: "أربع طرقات صاعدة ثم جرس هادئ.", descX: "أربع نغمات صاعدة سريعة ثم وميض.",
    E(b, t) { [79, 81, 83, 86].forEach((n, i) => { click(b, t + i * .12, { g: .05, f: 2400 }); marimba(b, N(n), t + i * .12, { g: .08, d: .12 }); });
              bell(b, N(86), t + .6, { g: .1, d: 1, index: 1.2 }); bell(b, N(93), t + .66, { g: .07, d: 1, index: 1 }); },
    X(b, t) { [81, 83, 86, 88].forEach((n, i) => pluck(b, N(n), t + i * .1, { g: .12, d: .14 }));
              pluck(b, N(93), t + .48, { g: .14, d: .3 }); sparkle(b, t + .5, { n: 5, span: .25 }); } },

  { group: "السلة والطلب", id: "add", icon: "cart", title: "إضافة إلى السلة", when: "مع حركة تأكيد الإضافة (الأيقونة تتحول إلى علامة صح).", dur: 1,
    hap: "medium", vib: [14], len: "0.3s",
    descE: "نقرة ثم نغمتان صاعدتان ولمعة صغيرة.", descX: "ارتطام ناعم ثم ثلاث نغمات ورذاذ ذهبي.",
    E(b, t) { click(b, t, { g: .07, f: 1800 }); marimba(b, N(81), t, { g: .2 }); marimba(b, N(88), t + .08, { g: .2, d: .5 }); bell(b, N(100), t + .13, { g: .025, d: .5, ratio: 2, index: .5, wet: .5 }); },
    X(b, t) { thump(b, t, { g: .22, from: 230, to: 90, d: .12 }); [76, 81, 88].forEach((n, i) => pluck(b, N(n), t + i * .055, { g: .16, d: .25 })); sparkle(b, t + .12, { n: 5, span: .3 }); } },
  { group: "السلة والطلب", id: "remove", icon: "remove", title: "حذف من السلة", when: "بعد تأكيد الحذف، مع تطاير حروف الزر.", dur: .7,
    hap: "rigid", vib: [10, 30, 6], len: "0.3s",
    descE: "نغمتان نازلتان وهبّة خفيفة، دون إحساس بالخطأ.", descX: "هبّة نازلة واضحة ونغمتان.",
    E(b, t) { marimba(b, N(84), t, { g: .15, d: .2 }); marimba(b, N(77), t + .09, { g: .15, d: .3 }); whoosh(b, t + .02, { d: .2, from: 2500, to: 500, g: .04 }); },
    X(b, t) { whoosh(b, t, { d: .22, from: 3200, to: 300, g: .1 }); pluck(b, N(79), t, { g: .14, d: .15 }); pluck(b, N(72), t + .07, { g: .14, d: .25 }); thump(b, t + .07, { g: .12, d: .12 }); } },
  { group: "السلة والطلب", id: "share", icon: "share", title: "نسخ الرمز ومشاركة الرابط", when: "نسخ رمز الدعوة أو رابط المنتج أو الكتالوج.", dur: .9,
    hap: "light", vib: [8, 50, 8], len: "0.35s",
    descE: "هبّة قصيرة ثم جرس زجاجي واحد.", descX: "هبّة سريعة ونغمتان ولمعة.",
    E(b, t) { whoosh(b, t, { d: .18, from: 800, to: 3500, g: .05 }); bell(b, N(93), t + .14, { g: .08, d: .7, ratio: 2, index: 1 }); },
    X(b, t) { whoosh(b, t, { d: .18, from: 600, to: 5000, g: .1 }); pluck(b, N(88), t + .14, { g: .14, d: .2 }); pluck(b, N(95), t + .2, { g: .13, d: .3 }); sparkle(b, t + .2, { n: 3, span: .2 }); } },
  { group: "السلة والطلب", id: "send", icon: "send", title: "إرسال الطلب", when: "بعد قبول الخادم للطلب، مع انطلاق حركة الإرسال.", dur: 2,
    hap: "success", vib: [12, 60, 24], len: "1s",
    descE: "هبّة صاعدة ثم وتر أجراس دافئ ينفتح.", descX: "انطلاقة ثم تآلف صاعد سريع ونفخة نحاسية.",
    E(b, t) { whoosh(b, t, { d: .4, from: 400, to: 2600, g: .07 }); [74, 78, 81, 86].forEach((n, i) => bell(b, N(n), t + .32 + i * .035, { g: .085, d: 1.4, index: 1.2 })); },
    X(b, t) { whoosh(b, t, { d: .35, from: 300, to: 4500, g: .13 }); [74, 78, 81, 85, 86].forEach((n, i) => pluck(b, N(n), t + .25 + i * .06, { g: .14, d: .3 }));
              [62, 66, 69].forEach(n => brass(b, N(n), t + .55, { g: .06, d: .6 })); sparkle(b, t + .58, { n: 6, span: .4 }); } },
  { group: "حالات الطلب", id: "delivered", icon: "box", title: "تم التسليم", meaning: "done", when: "أكّد الكابتن تسليم الطلب للزبون.", dur: 1.6,
    hap: "success", vib: [10, 70, 10, 70, 18], len: "0.8s",
    descE: "ثلاث نغمات هادئة تختمها نغمة جرس.", descX: "أربع نغمات حيوية مع ارتطام خفيف ولمعة.",
    E(b, t) { [79, 83, 86].forEach((n, i) => marimba(b, N(n), t + i * .12, { g: .16, d: .4 })); bell(b, N(91), t + .36, { g: .07, d: 1.2, index: 1 }); },
    X(b, t) { thump(b, t, { g: .18, d: .14 }); [79, 83, 86, 91].forEach((n, i) => pluck(b, N(n), t + i * .08, { g: .15, d: .3 })); sparkle(b, t + .3, { n: 6, span: .35 }); } },

  { group: "المال والإنجاز", id: "commission", icon: "coin", title: "عمولة جديدة · العدّاد يرتفع", when: "عند إضافة العمولة للرصيد مع حركة BalanceShift للأرقام.", dur: 1.9,
    hap: "light × 6 → success", vib: [4, 50, 4, 50, 4, 50, 4, 50, 4, 120, 24], len: "1.4s",
    descE: "نقرات صاعدة تتبع الأرقام ثم جرسان ذهبيان.", descX: "تساقط عملات سريع ثم لمعة ونفخة احتفال.",
    E(b, t) { [81, 83, 86, 88, 90, 93].forEach((n, i) => { click(b, t + i * .055, { g: .035, f: 3200 }); marimba(b, N(n), t + i * .055, { g: .06, d: .1, wet: .1 }); });
              bell(b, N(86), t + .38, { g: .08, d: 1.4, index: 1 }); bell(b, N(98), t + .4, { g: .07, d: 1.4, ratio: 2, index: .8 }); },
    X(b, t) { thump(b, t, { g: .2, d: .12 });
              for (let i = 0; i < 8; i++) { const tt = t + i * .055; pluck(b, N(95) * (1 + (rand(b) - .5) * .01), tt, { g: .05, d: .05, cut: 9000, wet: .1 }); pluck(b, N(100), tt + .03, { g: .06, d: .12, cut: 9000, wet: .15 }); }
              sparkle(b, t + .46, { n: 9, span: .45 }); brass(b, N(74), t + .46, { g: .05, d: .45 }); brass(b, N(81), t + .46, { g: .05, d: .45 }); } },
  { group: "المال والإنجاز", id: "goal", icon: "goal", title: "الوصول إلى محطة في الهدف", when: "عند تحقق محطة في مسار الهدف، مع رسم الجزء الجديد من المسار.", dur: 2,
    hap: "success", vib: [10, 90, 10, 90, 10, 90, 30], len: "1.2s",
    descE: "الشعار الصوتي: ري، فا♯، لا، ري بأجراس.", descX: "الشعار نفسه بنفخ نحاسي وارتطام ولمعة.",
    E(b, t) { [74, 78, 81, 86].forEach((n, i) => bell(b, N(n), t + i * .14, { g: .11, d: 1.3, index: 1.5 })); },
    X(b, t) { [74, 78, 81, 86].forEach((n, i) => { pluck(b, N(n + 12), t + i * .1, { g: .1, d: .25 }); brass(b, N(n), t + i * .1, { g: .055, d: i === 3 ? .8 : .2 }); });
              thump(b, t + .3, { g: .2 }); sparkle(b, t + .32, { n: 8, span: .5 }); } },
  { group: "المال والإنجاز", id: "rank", icon: "crown", title: "ترقية اللقب", when: "مرة واحدة بعد ترقية مؤكدة («وصلتِ إلى محترفة»)، وقابلة للتخطي.", dur: 2.7,
    hap: "heavy → success", vib: [20, 60, 40, 120, 60], len: "2.2s",
    descE: "صعود هادئ ثم تآلف أجراس واسع ورذاذ ذهبي.", descX: "تسارع ثم ارتطام ونفخة نحاسية وتآلف صاعد.",
    E(b, t) { whoosh(b, t, { d: .6, from: 200, to: 3000, g: .06 }); thump(b, t + .55, { g: .18 });
              [62, 69, 74, 78, 81, 86].forEach((n, i) => bell(b, N(n), t + .55 + i * .04, { g: .065, d: 2.1, index: 1 })); sparkle(b, t + .6, { n: 10, span: 1, g: .035 }); },
    X(b, t) { for (let i = 0; i < 8; i++) click(b, t + .5 * (1 - Math.pow(1 - i / 8, 1.6)), { g: .05 + i * .012, f: 2000 + i * 250, d: .03 });
              thump(b, t + .55, { g: .26 }); [62, 66, 69, 74].forEach(n => brass(b, N(n), t + .55, { g: .05, d: 1 }));
              [86, 90, 93, 98].forEach((n, i) => pluck(b, N(n), t + .62 + i * .06, { g: .12, d: .35 })); sparkle(b, t + .6, { n: 14, span: 1.2 }); } },
  { group: "المال والإنجاز", id: "customer", icon: "person", title: "عميلة جديدة من رابطك", when: "عند تسجيل عميلة أو أول طلب عبر رابط المسوّقة.", dur: 1.4,
    hap: "light", vib: [10, 50, 14], len: "0.7s",
    descE: "جرسان دافئان كترحيب.", descX: "نغمتان وتريتان مع لمعة.",
    E(b, t) { bell(b, N(81), t, { g: .1, d: 1.1, index: 1 }); bell(b, N(86), t + .16, { g: .1, d: 1.2, index: 1 }); },
    X(b, t) { pluck(b, N(81), t, { g: .15, d: .25 }); pluck(b, N(86), t + .09, { g: .15, d: .3 }); pluck(b, N(93), t + .18, { g: .12, d: .4 }); sparkle(b, t + .2, { n: 5, span: .3 }); } },

  /* ---------- جرس الإشعارات ---------- */
  { group: "جرس الإشعارات", id: "bell_new", icon: "bell", title: "إشعار جديد غير مقروء", when: "يهتز الجرس، وتظهر الشارة بالعدد مع تلميح «لديكِ إشعار غير مقروء».", dur: 1.6,
    hap: "notification · نقرتان", vib: [18, 90, 14, 90, 26], len: "0.7s",
    descE: "ضربتا جرس تتأرجحان بين اليمين واليسار مثل لسان الجرس.", descX: "ثلاث ضربات متأرجحة أسرع مع لمعة ذهبية.",
    E(b, t) { click(b, t, { g: .04, f: 4200 }); bell(b, N(81), t, { g: .14, d: 1.3, index: 1.4, pan: -.35 });
              click(b, t + .17, { g: .03, f: 4200 }); bell(b, N(90), t + .17, { g: .12, d: 1.4, index: 1.4, pan: .35 }); },
    X(b, t) { [81, 90, 93].forEach((n, i) => { click(b, t + i * .12, { g: .05, f: 4600 }); bell(b, N(n), t + i * .12, { g: .1, d: 1.1, index: 1.6, pan: [-.45, .45, -.15][i] }); });
              sparkle(b, t + .3, { n: 4, span: .25 }); } },
  { group: "جرس الإشعارات", id: "bell_remind", icon: "bell", title: "تذكير بإشعار لم يُقرأ", when: "مرة واحدة إذا بقي الإشعار غير مقروء مدة تحددها الإدارة، أهدأ من الأول.", dur: 1.3,
    hap: "light", vib: [10], len: "0.4s",
    descE: "ضربة جرس واحدة خافتة.", descX: "ضربة جرس مع نغمة وترية خفيفة.",
    E(b, t) { bell(b, N(90), t, { g: .07, d: 1.1, index: .9, pan: .2 }); },
    X(b, t) { bell(b, N(90), t, { g: .08, d: 1, index: 1.1, pan: .2 }); pluck(b, N(90), t, { g: .06, d: .2 }); } },
  { group: "جرس الإشعارات", id: "bell_open", icon: "bell", title: "فتح الإشعارات وقراءتها", when: "عند فتح القائمة تختفي الشارة ويهدأ الجرس.", dur: .6,
    hap: "selection", vib: [6], len: "0.2s",
    descE: "طرقتان نازلتان كأن الجرس يستقر.", descX: "هبّة قصيرة ثم نغمتان نازلتان.",
    E(b, t) { marimba(b, N(88), t, { g: .1, d: .2 }); marimba(b, N(81), t + .07, { g: .08, d: .3 }); },
    X(b, t) { whoosh(b, t, { d: .15, from: 3000, to: 900, g: .05 }); pluck(b, N(86), t + .04, { g: .11, d: .15 }); pluck(b, N(81), t + .1, { g: .1, d: .25 }); } },

  /* ---------- التقليب اليدوي ---------- */
  { group: "التقليب اليدوي", id: "swipe_photo", icon: "photo", title: "تقليب صور المنتج", when: "مع كل صورة جديدة تستقر بيد المسوّقة. لا صوت في التقليب التلقائي.", dur: .3,
    hap: "selection", vib: [4], len: "40ms",
    descE: "طرقة خفيفة كورقة تنقلب، وتعلو نغمتها قليلًا مع كل صورة.", descX: "نقرة أوضح مع نغمة صغيرة تتصاعد مع كل صورة.",
    E(b, t, i = 0) { click(b, t, { g: .16, f: 1500, q: .9, d: .02 }); marimba(b, N(PENTA[i % 5]), t, { g: .1, d: .07, wet: .06 }); },
    X(b, t, i = 0) { click(b, t, { g: .18, f: 2600, d: .016 }); pluck(b, N(PENTA[i % 5]), t, { g: .14, d: .08, cut: 8000, wet: .05 }); } },
  { group: "التقليب اليدوي", id: "swipe_card", icon: "cards", title: "تقليب بطاقات الرئيسية", when: "العروض والهدف والمنتجات الجديدة في الرئيسية، عند السحب اليدوي فقط.", dur: .3,
    hap: "selection", vib: [5], len: "60ms",
    descE: "طرقة خشبية أعمق قليلًا من الصور.", descX: "نفَس صغير ثم نغمة وترية.",
    E(b, t, i = 0) { click(b, t, { g: .16, f: 1100, d: .022 }); marimba(b, N(PENTA[i % 5] - 12), t, { g: .12, d: .1, wet: .08 }); },
    X(b, t, i = 0) { whoosh(b, t, { d: .06, from: 1200, to: 2600, g: .04, wet: .03 }); pluck(b, N(PENTA[i % 5] - 12), t + .02, { g: .09, d: .12 }); } },
  { group: "التقليب اليدوي", id: "swipe_edge", icon: "edge", title: "الوصول إلى آخر صورة أو بطاقة", when: "عند محاولة التقليب بعد الأخيرة أو قبل الأولى، مع ارتداد خفيف.", dur: .3,
    hap: "rigid خفيف", vib: [10], len: "0.1s",
    descE: "ارتطام ناعم مكتوم.", descX: "ارتطام أوضح قليلًا.",
    E(b, t) { thump(b, t, { g: .1, from: 120, to: 70, d: .1 }); click(b, t, { g: .04, f: 700 }); },
    X(b, t) { thump(b, t, { g: .16, from: 140, to: 70, d: .1 }); click(b, t, { g: .06, f: 900 }); } },

  /* ---------- حالات الطلب ---------- */
  { group: "حالات الطلب", id: "st_new", icon: "clock", title: "بانتظار الإسناد", meaning: "info", when: "الطلب وصل إلى الإدارة وينتظر كابتنًا.", dur: 1.2,
    hap: "light", vib: [8], len: "0.5s",
    descE: "نغمتان مفتوحتان معلّقتان: انتظار هادئ.", descX: "نغمتان وتريتان مع هبّة قصيرة.",
    E(b, t) { bell(b, N(74), t, { g: .09, d: 1, index: 1 }); bell(b, N(81), t + .1, { g: .07, d: 1, index: 1 }); },
    X(b, t) { whoosh(b, t, { d: .15, from: 700, to: 1800, g: .04 }); pluck(b, N(74), t + .05, { g: .13, d: .25 }); pluck(b, N(81), t + .14, { g: .12, d: .35 }); } },
  { group: "حالات الطلب", id: "st_assigned", icon: "handshake", title: "أُسند للكابتن", meaning: "info", when: "اختارت الإدارة كابتنًا للطلب.", dur: 1.1,
    hap: "medium", vib: [10, 50, 10], len: "0.5s",
    descE: "نغمتان تلتقيان من الجانبين ثم جرس: مصافحة.", descX: "نغمتان من الجانبين وارتطام ونغمة عالية.",
    E(b, t) { marimba(b, N(76), t, { g: .15, d: .3, pan: -.45 }); marimba(b, N(81), t + .09, { g: .15, d: .35, pan: .45 }); bell(b, N(86), t + .2, { g: .06, d: .9, index: 1 }); },
    X(b, t) { pluck(b, N(76), t, { g: .14, d: .2, pan: -.5 }); pluck(b, N(81), t + .07, { g: .14, d: .22, pan: .5 }); thump(b, t + .14, { g: .14, d: .1 }); pluck(b, N(88), t + .15, { g: .13, d: .35 }); } },
  { group: "حالات الطلب", id: "st_in_delivery", icon: "truck", title: "قيد التوصيل", meaning: "info", when: "الكابتن في الطريق إلى الزبون.", dur: 1.2,
    hap: "light × 3", vib: [6, 90, 6, 90, 10], len: "0.6s",
    descE: "ثلاث نبضات صاعدة فوق هبّة متحركة: حركة إلى الأمام.", descX: "نبضات إيقاعية وتآلف صاعد وهبّة أقوى.",
    E(b, t) { whoosh(b, t, { d: .5, from: 500, to: 2000, g: .05 }); [74, 78, 81].forEach((n, i) => marimba(b, N(n), t + i * .13, { g: .13, d: .25, pan: -.3 + i * .3 })); },
    X(b, t) { whoosh(b, t, { d: .45, from: 400, to: 3200, g: .09 }); [74, 78, 81, 86].forEach((n, i) => { thump(b, t + i * .1, { g: .08, d: .07 }); pluck(b, N(n), t + i * .1, { g: .12, d: .2, pan: -.4 + i * .27 }); }); } },
  { group: "حالات الطلب", id: "st_no_answer", icon: "phone", title: "لم يردّ الزبون", meaning: "attention", when: "الكابتن اتصل ولم يُجب الزبون: يحتاج متابعة من المسوّقة.", dur: 1.1,
    hap: "warning", vib: [30, 80, 30], len: "0.8s",
    descE: "رنّتان مكتومتان تنتهيان دون حلّ: سؤال معلّق.", descX: "رنّتان أوضح بنغمة متسائلة.",
    E(b, t) { for (let k = 0; k < 2; k++) for (let j = 0; j < 4; j++) marimba(b, N(j % 2 ? 85 : 83), t + k * .38 + j * .05, { g: .06, d: .08, wet: .1 }); },
    X(b, t) { for (let k = 0; k < 2; k++) for (let j = 0; j < 4; j++) pluck(b, N(j % 2 ? 85 : 83), t + k * .36 + j * .045, { g: .07, d: .07, cut: 6000 }); pluck(b, N(86), t + .8, { g: .06, d: .2 }); } },
  { group: "حالات الطلب", id: "st_other", icon: "note", title: "ملاحظة من الكابتن", meaning: "info", when: "كتب الكابتن ملاحظة على الطلب.", dur: 1,
    hap: "light", vib: [8, 40, 8], len: "0.4s",
    descE: "حفيف ورقة ثم جرس صغير.", descX: "حفيف ونغمتان مشرقتان.",
    E(b, t) { whoosh(b, t, { d: .1, from: 1500, to: 3500, g: .03 }); bell(b, N(86), t + .08, { g: .08, d: .8, ratio: 2, index: .8 }); },
    X(b, t) { whoosh(b, t, { d: .1, from: 1500, to: 4500, g: .05 }); pluck(b, N(86), t + .07, { g: .12, d: .2 }); pluck(b, N(90), t + .13, { g: .11, d: .3 }); } },
  /* "delivered" lives in this group too (defined above). */
  { group: "حالات الطلب", id: "st_cancelled", icon: "x", title: "ملغي", meaning: "neutral", when: "أُلغي الطلب. هادئ ومحايد، ليس صوت خطأ.", dur: 1.1,
    hap: "light", vib: [12], len: "0.6s",
    descE: "ثلاث نغمات نازلة تخفت.", descX: "هبّة نازلة ونغمات تنزل.",
    E(b, t) { [77, 74, 70].forEach((n, i) => marimba(b, N(n), t + i * .13, { g: .12 - i * .02, d: .4 })); },
    X(b, t) { whoosh(b, t, { d: .3, from: 2500, to: 400, g: .06 }); [77, 74, 70].forEach((n, i) => pluck(b, N(n), t + i * .1, { g: .12, d: .3, cut: 3000 })); } },
  { group: "حالات الطلب", id: "st_returned", icon: "back", title: "مرتجع", meaning: "attention", when: "عاد الطلب دون تسليم.", dur: 1.1,
    hap: "medium", vib: [14, 60, 10], len: "0.6s",
    descE: "عكس «قيد التوصيل»: هبّة ونغمات تعود إلى الخلف.", descX: "ارتطام ثم نغمات نازلة تعود.",
    E(b, t) { whoosh(b, t, { d: .45, from: 2000, to: 500, g: .05 }); [81, 78, 74].forEach((n, i) => marimba(b, N(n), t + .08 + i * .13, { g: .12, d: .28, pan: .3 - i * .3 })); },
    X(b, t) { thump(b, t, { g: .14, d: .12 }); whoosh(b, t, { d: .4, from: 3000, to: 400, g: .08 }); [86, 81, 78, 74].forEach((n, i) => pluck(b, N(n), t + .06 + i * .09, { g: .12, d: .2, pan: .4 - i * .27 })); } },
  { group: "حالات الطلب", id: "st_closed", icon: "lock", title: "مغلق", meaning: "neutral", when: "أُغلق الطلب نهائيًا من الإدارة.", dur: .9,
    hap: "rigid", vib: [16], len: "0.4s",
    descE: "إغلاق باب ناعم ونغمة منخفضة.", descX: "إغلاق أوضح ونغمة وترية منخفضة.",
    E(b, t) { thump(b, t, { g: .18, from: 110, to: 55, d: .2 }); click(b, t, { g: .07, f: 600 }); marimba(b, N(62), t + .05, { g: .12, d: .5 }); },
    X(b, t) { thump(b, t, { g: .24, from: 120, to: 50, d: .2 }); click(b, t, { g: .09, f: 800 }); pluck(b, N(62), t + .04, { g: .14, d: .4, cut: 2000 }); } },

  /* ---------- خطوات إنشاء الطلب ---------- */
  { group: "خطوات إنشاء الطلب", id: "step_next", icon: "next", title: "الانتقال للخطوة التالية", when: "الزبون ← العنوان ← الدفع ← المراجعة. النغمة تعلو مع كل خطوة فتسمع التقدّم.", dur: .5,
    hap: "light", vib: [8], len: "0.25s",
    descE: "هبّة إلى الأمام ونغمتان تعلوان مع رقم الخطوة.", descX: "هبّة أسرع ونغمة وترية مع أوكتاف.",
    E(b, t, i = 0) { whoosh(b, t, { d: .16, from: 700, to: 2200, g: .04 }); marimba(b, N(STEP[i % 4]), t + .08, { g: .14, d: .3 }); marimba(b, N(STEP[i % 4] + 7), t + .13, { g: .07, d: .3 }); },
    X(b, t, i = 0) { whoosh(b, t, { d: .14, from: 600, to: 3800, g: .07 }); pluck(b, N(STEP[i % 4]), t + .07, { g: .14, d: .22 }); pluck(b, N(STEP[i % 4] + 12), t + .12, { g: .08, d: .25 }); } },
  { group: "خطوات إنشاء الطلب", id: "step_back", icon: "prev", title: "الرجوع لخطوة سابقة", when: "زر «رجوع» أو لمس خطوة مكتملة في المؤشر. البيانات تبقى كما هي.", dur: .5,
    hap: "selection", vib: [5], len: "0.2s",
    descE: "عكس التالي: هبّة إلى الخلف ونغمتان تنزلان.", descX: "هبّة نازلة ونغمتان وتريتان.",
    E(b, t, i = 0) { whoosh(b, t, { d: .16, from: 2200, to: 700, g: .035 }); marimba(b, N(STEP[i % 4] + 7), t + .06, { g: .09, d: .2 }); marimba(b, N(STEP[i % 4]), t + .12, { g: .1, d: .28 }); },
    X(b, t, i = 0) { whoosh(b, t, { d: .14, from: 3500, to: 700, g: .06 }); pluck(b, N(STEP[i % 4] + 12), t + .06, { g: .09, d: .15 }); pluck(b, N(STEP[i % 4]), t + .11, { g: .12, d: .22 }); } },
  { group: "خطوات إنشاء الطلب", id: "step_review", icon: "check", title: "الوصول إلى المراجعة", when: "كل البيانات مكتملة وجاهزة للإرسال؛ يمهّد لصوت «إرسال الطلب».", dur: 1,
    hap: "medium", vib: [10, 40, 14], len: "0.5s",
    descE: "تآلف جرسين يوحي بالاكتمال.", descX: "تآلف وتري صاعد ولمعة صغيرة.",
    E(b, t) { whoosh(b, t, { d: .16, from: 700, to: 2400, g: .04 }); [81, 86].forEach((n, i) => bell(b, N(n), t + .1 + i * .05, { g: .08, d: .9, index: 1 })); },
    X(b, t) { whoosh(b, t, { d: .14, from: 600, to: 4000, g: .07 }); [81, 85, 88].forEach((n, i) => pluck(b, N(n), t + .08 + i * .05, { g: .12, d: .3 })); sparkle(b, t + .2, { n: 3, span: .2 }); } },

  /* ---------- التحقق من الإدخال ---------- */
  { group: "التحقق من الإدخال", id: "inv_required", icon: "asterisk", title: "حقل إجباري فارغ", when: "عند «التالي» وفي النموذج حقول مطلوبة فارغة: صوت واحد فقط مهما كان عدد الحقول، والتركيز على أولها.", dur: .7,
    hap: "warning خفيف", vib: [16], len: "0.3s",
    descE: "نغمة منخفضة واحدة لطيفة: «انتبهي هنا».", descX: "نغمة مكتومة مع ارتطام صغير.",
    E(b, t) { click(b, t, { g: .05, f: 900 }); bell(b, N(69), t, { g: .09, d: .6, index: .5, wet: .12 }); },
    X(b, t) { thump(b, t, { g: .1, from: 130, to: 70, d: .1 }); pluck(b, N(69), t, { g: .15, d: .3, cut: 1800 }); } },
  { group: "التحقق من الإدخال", id: "inv_value", icon: "warn", title: "قيمة خاطئة", when: "صيغة غير صحيحة بعد مغادرة الحقل، مثل رقم هاتف ناقص، مع اهتزاز الحقل.", dur: .5,
    hap: "error خفيف", vib: [12, 40, 12], len: "0.25s",
    descE: "طرقتان منخفضتان قصيرتان: «لا، ليس هكذا».", descX: "طرقتان مكتومتان أوضح.",
    E(b, t) { marimba(b, N(62), t, { g: .15, d: .12, wet: .04 }); marimba(b, N(62), t + .09, { g: .11, d: .14, wet: .04 }); },
    X(b, t) { click(b, t, { g: .06, f: 1200 }); pluck(b, N(62), t, { g: .16, d: .1, cut: 1200 }); pluck(b, N(62), t + .085, { g: .13, d: .12, cut: 1100 }); } },
  { group: "التحقق من الإدخال", id: "inv_rejected", icon: "shield", title: "رفض من الخادم", when: "كود خصم غير صالح، كمية غير متوفرة، أو رفض الإرسال. أوضح من القيمة الخاطئة دون قسوة.", dur: .7,
    hap: "error", vib: [20, 40, 20], len: "0.3s",
    descE: "نغمتان منخفضتان متقاربتان تنزلان.", descX: "نغمتان مكتومتان مع ارتطام لطيف.",
    E(b, t) { marimba(b, N(69), t, { g: .2, d: .25, wet: .08 }); marimba(b, N(68), t + .13, { g: .2, d: .35, wet: .08 }); },
    X(b, t) { thump(b, t, { g: .15, from: 140, to: 60, d: .14 }); pluck(b, N(64), t, { g: .16, d: .2, cut: 1600 }); pluck(b, N(63), t + .12, { g: .16, d: .3, cut: 1400 }); } },
  { group: "التحقق من الإدخال", id: "inv_fixed", icon: "check", title: "تصحيح القيمة", when: "حين تصبح القيمة صحيحة بعد خطأ، أو يقبل الخادم الكود: يختفي التنبيه بلطف.", dur: .4,
    hap: "selection", vib: [6], len: "0.15s",
    descE: "طرقتان صاعدتان صغيرتان: «تمام».", descX: "نغمتان وتريتان صاعدتان.",
    E(b, t) { marimba(b, N(86), t, { g: .08, d: .12 }); marimba(b, N(90), t + .05, { g: .08, d: .2 }); },
    X(b, t) { pluck(b, N(86), t, { g: .1, d: .1 }); pluck(b, N(93), t + .045, { g: .1, d: .2 }); } }
,
  /* ---------- رمية Plus ---------- */
  { group: "رمية Plus", id: "toss_throw", icon: "throw", title: "الرمي", when: "لحظة إفلات الزهرة بسرعة. قوة الهبّة وارتفاعها يتبعان سرعة الرمية.", dur: .8,
    hap: "—", vib: [0], len: "0.3–0.45s",
    descE: "هبّة هواء تتبع السرعة ونغمة تنزلق إلى أعلى.", descX: "هبّة أقوى وانزلاق أعلى ونقرة مرحة.",
    E(b, t, i = 0) { const k = i || .7; whoosh(b, t, { d: .28 + .15 * k, from: 300, to: 1500 + 2500 * k, g: .05 + .08 * k }); glide(b, t, { from: N(69), to: N(81) + 300 * k, d: .18, g: .05 }); },
    X(b, t, i = 0) { const k = i || .7; whoosh(b, t, { d: .26 + .15 * k, from: 300, to: 2000 + 3500 * k, g: .08 + .1 * k }); glide(b, t, { from: N(72), to: N(86) + 400 * k, d: .16, g: .07 }); pluck(b, N(86), t + .05, { g: .06, d: .12 }); } },
  { group: "رمية Plus", id: "toss_hit", icon: "wall", title: "تخبّط الزهرة بالجدران", when: "مع كل ارتطام بجدار أو سقف أو أرض. الأقوى أعلى صوتًا، ولا يتكرر أسرع من 110ms.", dur: .45,
    hap: "قوي أول مرة ثم خفيف", vib: [30], len: "0.1–0.25s",
    descE: "ارتطام خشبي مكتوم تتغير نغمته قليلًا في كل مرة.", descX: "ارتطام مع «بوينغ» نابضي مرح.",
    E(b, t, i = 0) { const k = i || .7; thump(b, t, { g: .08 + .3 * k, from: 150 + 120 * k, to: 70, d: .12 }); click(b, t, { g: .03 + .08 * k, f: 700 + 600 * k, q: 1 });
                     marimba(b, N(62 + Math.round(rand(b) * 5)), t, { g: .04 + .08 * k, d: .12, wet: .05 }); },
    X(b, t, i = 0) { const k = i || .7; thump(b, t, { g: .08 + .3 * k, from: 160 + 120 * k, to: 70, d: .12 }); click(b, t, { g: .04 + .08 * k, f: 900 + 600 * k });
                     boing(b, t, { f: (240 + 160 * k) * (.92 + rand(b) * .16), g: .05 + .1 * k, d: .2 + .1 * k }); } },
  { group: "رمية Plus", id: "toss_word", icon: "letters", title: "تخبّط كلمة PLUS", when: "ارتطام الكلمة وحدها بعد انفصالها. أخفّ من الزهرة وأقرب إلى رنين الحروف.", dur: .4,
    hap: "—", vib: [0], len: "0.1–0.2s",
    descE: "رنّة معدنية صغيرة.", descX: "رنّتان متلاحقتان كأن الحروف تتخبط.",
    E(b, t, i = 0) { const k = i || .7; bell(b, 1700 + rand(b) * 500, t, { g: .07 + .12 * k, d: .25, ratio: 2.76, index: .9, wet: .15 }); click(b, t, { g: .02 + .05 * k, f: 4200 }); },
    X(b, t, i = 0) { const k = i || .7, f = 1800 + rand(b) * 500; bell(b, f, t, { g: .04 + .07 * k, d: .22, ratio: 2.76, index: 1, wet: .15 }); bell(b, f * 1.19, t + .035, { g: .03 + .06 * k, d: .2, ratio: 2.76, index: 1, wet: .15 }); click(b, t, { g: .03 + .05 * k, f: 4600 }); } },
  { group: "رمية Plus", id: "toss_fall", icon: "fall", title: "السقوط أرضًا", when: "حين تستقر الزهرة مسطّحة على الأرض بعد آخر ارتداد.", dur: .9,
    hap: "medium", vib: [24], len: "0.4s",
    descE: "ارتطام ثقيل ناعم ونفخة غبار ونغمة منخفضة.", descX: "ارتطام أثقل و«بوينغ» منخفض يهبط.",
    E(b, t) { thump(b, t, { g: .38, from: 140, to: 40, d: .3 }); whoosh(b, t + .01, { d: .25, from: 900, to: 250, g: .04, q: .6 }); marimba(b, N(57), t + .05, { g: .08, d: .4 }); },
    X(b, t) { thump(b, t, { g: .45, from: 150, to: 38, d: .3 }); click(b, t, { g: .12, f: 500 }); boing(b, t + .02, { f: 190, g: .08, d: .32 }); whoosh(b, t + .01, { d: .25, from: 900, to: 250, g: .05, q: .6 }); } },
  { group: "رمية Plus", id: "toss_dizzy", icon: "stars", title: "الدوار والنجوم", when: "النجوم الذهبية الثلاث تدور فوق الزهرة المسطّحة.", dur: 1.3,
    hap: "—", vib: [0], len: "0.85s",
    descE: "ثلاث نجوم تلمع وتدور من اليمين إلى اليسار.", descX: "النجوم نفسها بلمعان وتري أوضح.",
    E(b, t) { [93, 97, 100, 93, 97, 100].forEach((n, j) => bell(b, N(n), t + j * .14, { g: .035, d: .45, ratio: 2, index: .5, wet: .4, pan: Math.sin(j * 2.1) * .6 })); },
    X(b, t) { [93, 97, 100, 93, 97, 100].forEach((n, j) => { bell(b, N(n), t + j * .13, { g: .035, d: .4, ratio: 2, index: .6, wet: .4, pan: Math.sin(j * 2.1) * .6 }); pluck(b, N(n), t + j * .13, { g: .03, d: .08, cut: 9000, pan: Math.sin(j * 2.1) * .6 }); }); } },
  { group: "رمية Plus", id: "toss_rise", icon: "rise", title: "النهوض والنفضة", when: "انخفاض ثم قفزة صغيرة واعتدال، ثم نفضة.", dur: .7,
    hap: "light", vib: [10], len: "0.45s",
    descE: "نغمة تقفز إلى أعلى ثم هبوط خفيف ونفضة سريعة.", descX: "قفزة أوضح و«بوينغ» صغير ونفضة أطول.",
    E(b, t) { glide(b, t, { from: 250, to: 600, d: .12, g: .06 }); thump(b, t + .24, { g: .1, d: .08 }); for (let j = 0; j < 3; j++) click(b, t + .36 + j * .05, { g: .04, f: 2600, d: .02 }); },
    X(b, t) { glide(b, t, { from: 260, to: 760, d: .12, g: .08 }); boing(b, t + .24, { f: 320, g: .06, d: .14 }); for (let j = 0; j < 4; j++) click(b, t + .36 + j * .045, { g: .05, f: 2800, d: .02 }); } },
  { group: "رمية Plus", id: "toss_angry", icon: "angry", title: "الغضب وضربتا الأرض", when: "تنتفخ الزهرة وتحمرّ، ثم تضرب الأرض مرتين بفاصل 260ms.", dur: 1,
    hap: "ضربتان", vib: [0, 300, 40, 220, 40], len: "0.75s",
    descE: "همهمة غاضبة قصيرة ثم ضربتان مكتومتان.", descX: "همهمة تعلو ثم ضربتان أثقل.",
    E(b, t) { growl(b, t, { f: 95, to: 105, d: .28, g: .05 }); [.3, .56].forEach(o => { thump(b, t + o, { g: .28, from: 110, to: 40, d: .18 }); click(b, t + o, { g: .08, f: 350 }); }); },
    X(b, t) { growl(b, t, { f: 90, to: 125, d: .28, g: .07 }); [.3, .56].forEach(o => { thump(b, t + o, { g: .32, from: 120, to: 38, d: .2 }); click(b, t + o, { g: .1, f: 420 }); pluck(b, N(45), t + o, { g: .08, d: .15, cut: 600 }); }); } },
  { group: "رمية Plus", id: "toss_walk", icon: "steps", title: "الخطوات", when: "خطوة مع كل 30dp نحو الكلمة، ثم في طريق العودة إلى المكان.", dur: .9,
    hap: "—", vib: [0], len: "40ms لكل خطوة",
    descE: "خطوات خشبية صغيرة متناوبة.", descX: "خطوات وترية مرحة.",
    E(b, t, i = 0) { const n = i || 4; for (let j = 0; j < n; j++) { click(b, t + j * .2, { g: .09, f: j % 2 ? 1200 : 1500, d: .02 }); marimba(b, N(j % 2 ? 69 : 71), t + j * .2, { g: .07, d: .06, wet: .04 }); } },
    X(b, t, i = 0) { const n = i || 4; for (let j = 0; j < n; j++) { click(b, t + j * .2, { g: .08, f: j % 2 ? 1400 : 1800, d: .02 }); pluck(b, N(j % 2 ? 74 : 76), t + j * .2, { g: .1, d: .07 }); } } },
  { group: "رمية Plus", id: "toss_pickup", icon: "grab", title: "التقاط الكلمة", when: "تمدّ الزهرة ورقة حتى الكلمة، ترتعش الكلمة، ثم ترتفع بقوس إلى مقعدها.", dur: 1.1,
    hap: "light", vib: [0, 260, 10], len: "0.85s",
    descE: "نغمة تتمدّد، ثم إمساك ورعشة حروف، ثم هبّة صاعدة.", descX: "الشيء نفسه مع نغمات تصعد مع القوس.",
    E(b, t) { glide(b, t, { from: N(69), to: N(81), d: .25, g: .05 }); click(b, t + .26, { g: .06, f: 2000 }); [.3, .34, .38].forEach(o => click(b, t + o, { g: .02, f: 4200 })); whoosh(b, t + .42, { d: .44, from: 600, to: 2400, g: .05 }); },
    X(b, t) { glide(b, t, { from: N(71), to: N(86), d: .24, g: .07 }); click(b, t + .25, { g: .08, f: 2200 }); [.29, .33, .37].forEach(o => bell(b, 2100, t + o, { g: .02, d: .1, ratio: 2.76, index: .6 }));
              whoosh(b, t + .42, { d: .44, from: 600, to: 3200, g: .08 }); [81, 86, 90].forEach((n, j) => pluck(b, N(n), t + .45 + j * .14, { g: .09, d: .2 })); } },
  { group: "رمية Plus", id: "toss_seat", icon: "check", title: "جلوس الكلمة في مقعدها", when: "لحظة استقرار PLUS فوق الزهرة، ويزول الغضب معها.", dur: .8,
    hap: "light", vib: [12], len: "0.3s",
    descE: "نقرة ونغمتان صاعدتان: «رجعت لمكانها».", descX: "نغمتان مع لمعة صغيرة.",
    E(b, t) { click(b, t, { g: .06, f: 3000 }); marimba(b, N(86), t, { g: .1, d: .25 }); marimba(b, N(93), t + .06, { g: .08, d: .35 }); },
    X(b, t) { click(b, t, { g: .07, f: 3400 }); pluck(b, N(86), t, { g: .12, d: .2 }); pluck(b, N(93), t + .05, { g: .11, d: .3 }); sparkle(b, t + .08, { n: 3, span: .15 }); } },
  { group: "رمية Plus", id: "toss_home", icon: "home", title: "العودة إلى المكان", when: "النطّة الأخيرة والهبوط في المكان المحفوظ: نهاية القصة.", dur: 1.3,
    hap: "success", vib: [0, 300, 14, 50, 10], len: "0.7s",
    descE: "قفزة وهبوط ناعم ثم نغمتان من الشعار الصوتي.", descX: "قفزة وهبوط وثلاث نغمات ولمعة.",
    E(b, t) { glide(b, t, { from: 300, to: 700, d: .14, g: .05 }); thump(b, t + .3, { g: .12, d: .1 }); bell(b, N(74), t + .32, { g: .07, d: 1, index: 1.2 }); bell(b, N(81), t + .44, { g: .06, d: 1, index: 1.2 }); },
    X(b, t) { glide(b, t, { from: 320, to: 860, d: .14, g: .07 }); thump(b, t + .3, { g: .16, d: .1 }); [74, 78, 81].forEach((n, j) => pluck(b, N(n), t + .32 + j * .06, { g: .12, d: .3 })); sparkle(b, t + .45, { n: 4, span: .25 }); } },
  /* ---------- App-only splits of the preview's demo sounds (not shown as cards) ---------- */
  { group: "مخفي", hidden: true, id: "toggle_on", title: "تشغيل مفتاح", dur: .4, vib: [10], len: "0.12s",
    E(b, t) { marimba(b, N(79), t, { g: .14, d: .18 }); marimba(b, N(86), t + .07, { g: .14, d: .22 }); },
    X(b, t) { click(b, t, { g: .1, f: 3200 }); pluck(b, N(81), t, { g: .14, d: .14 }); pluck(b, N(88), t + .05, { g: .14, d: .18 }); } },
  { group: "مخفي", hidden: true, id: "toggle_off", title: "إيقاف مفتاح", dur: .4, vib: [10], len: "0.12s",
    E(b, t) { marimba(b, N(86), t, { g: .1, d: .15 }); marimba(b, N(79), t + .06, { g: .1, d: .18 }); },
    X(b, t) { click(b, t, { g: .08, f: 2600 }); pluck(b, N(88), t, { g: .11, d: .12 }); pluck(b, N(81), t + .05, { g: .11, d: .15 }); } },
  { group: "مخفي", hidden: true, id: "refresh_pull", title: "بدء التحديث", dur: .4, vib: [6], len: "0.3s",
    E(b, t) { whoosh(b, t, { d: .3, from: 300, to: 1300, g: .05 }); },
    X(b, t) { whoosh(b, t, { d: .3, from: 300, to: 2600, g: .09 }); } },
  { group: "مخفي", hidden: true, id: "refresh_done", title: "اكتمال التحديث", dur: .4, vib: [12], len: "0.25s",
    E(b, t) { marimba(b, N(88), t, { g: .12, d: .25 }); },
    X(b, t) { pluck(b, N(86), t, { g: .13, d: .18 }); pluck(b, N(93), t + .06, { g: .12, d: .25 }); } },
  { group: "مخفي", hidden: true, id: "otp_digit", title: "خانة رمز التحقق", dur: .25, vib: [5], len: "0.12s",
    E(b, t, i = 0) { click(b, t, { g: .05, f: 2400 }); marimba(b, N(OTP[i % 6]), t, { g: .08, d: .12 }); },
    X(b, t, i = 0) { pluck(b, N(OTP[i % 6] + 2), t, { g: .12, d: .14 }); } },
  { group: "مخفي", hidden: true, id: "otp_ok", title: "قبول رمز التحقق", dur: 1.1, vib: [20], len: "0.6s",
    E(b, t) { bell(b, N(86), t, { g: .1, d: 1, index: 1.2 }); bell(b, N(93), t + .06, { g: .07, d: 1, index: 1 }); },
    X(b, t) { pluck(b, N(93), t, { g: .14, d: .3 }); sparkle(b, t + .02, { n: 5, span: .25 }); } },
  /* The self-solving code field (OtpField): each tile turning over, each slide of the puzzle, the pieces closing into
   * one card, and the wrong code. The success itself is otp_ok. */
  { group: "مخفي", hidden: true, id: "otp_flip", title: "انقلاب خانة الرمز", dur: .2, vib: [4], len: "0.08s",
    E(b, t) { click(b, t, { g: .05, f: 1900, q: 1.1 }); marimba(b, N(86), t + .01, { g: .07, d: .08, wet: .1 }); },
    X(b, t) { click(b, t, { g: .05, f: 2600 }); pluck(b, N(90), t, { g: .08, d: .08 }); } },
  { group: "مخفي", hidden: true, id: "otp_slide", title: "انزلاق قطعة الأحجية", dur: .22, vib: [6], len: "0.1s",
    E(b, t, i = 0) { whoosh(b, t, { d: .09, from: 700, to: 1700, g: .012, wet: .05 }); marimba(b, N(SLIDE[i % 8]), t + .07, { g: .05, d: .1, wet: .1 }); },
    X(b, t, i = 0) { whoosh(b, t, { d: .08, from: 900, to: 2600, g: .018, wet: .04 }); pluck(b, N(SLIDE[i % 8] + 2), t + .06, { g: .08, d: .1 }); } },
  { group: "مخفي", hidden: true, id: "otp_merge", title: "التحام قطع الرمز", dur: .5, vib: [14], len: "0.2s",
    E(b, t) { thump(b, t, { g: .16, from: 120, to: 58, d: .16 }); marimba(b, N(74), t + .02, { g: .1, d: .3 }); marimba(b, N(81), t + .05, { g: .08, d: .32 }); },
    X(b, t) { thump(b, t, { g: .2, from: 150, to: 60, d: .15 }); pluck(b, N(74), t, { g: .11, d: .22 }); pluck(b, N(81), t + .03, { g: .1, d: .24 }); pluck(b, N(86), t + .06, { g: .09, d: .26 }); } },
  { group: "مخفي", hidden: true, id: "otp_fail", title: "رمز غير صحيح", dur: .7, vib: [20, 40, 20, 40, 20], len: "0.42s",
    E(b, t) { click(b, t, { g: .06, f: 900, q: 1 }); marimba(b, N(69), t, { g: .19, d: .2, wet: .08 }); marimba(b, N(66), t + .12, { g: .18, d: .22, wet: .08 }); marimba(b, N(62), t + .24, { g: .17, d: .34, wet: .1 }); },
    X(b, t) { thump(b, t, { g: .16, from: 150, to: 62, d: .14 }); pluck(b, N(64), t, { g: .15, d: .16, cut: 1600 }); pluck(b, N(61), t + .11, { g: .15, d: .18, cut: 1400 }); pluck(b, N(57), t + .22, { g: .15, d: .3, cut: 1200 }); } }
];

/* The variants the app plays, rendered one file each: an index (swipe ticks climbing, wizard steps, OTP digits) or an
 * intensity (throw speed, impact strength). A sound without an entry renders once with its default. */
const VARIANTS = {
  swipe_photo: [0, 1, 2, 3, 4], swipe_card: [0, 1, 2, 3, 4], step_next: [0, 1, 2, 3], step_back: [0, 1, 2, 3], otp_digit: [0, 1, 2, 3, 4, 5], otp_slide: [0, 1, 2, 3, 4, 5, 6, 7],
  toss_throw: [.35, .7, 1], toss_hit: [.2, .55, 1], toss_word: [.2, .55, 1], toss_walk: [1]
};
