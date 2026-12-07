// «الأجواء الموسمية» in the console: the membership card of NatureCare Plus as the marketer sees it, with the seasonal
// scene drawn from the same description the app plays (packages/naturecare-ui/src/ambience). The preview is the card.
// - Occasions: each part is its own layer (an <svg> of the 128 × 100 grid inside a div pivoting on the part's origin),
//   nested for child parts, moved by the Web Animations API from frames sampled on the part's tracks (61 samples over
//   ENTRANCE_MS, linear in between). At p = 1 the scene is settled; reduced motion shows that frame at once.
// - The hand-over (Ramadan → Eid al-Fitr): the old scene settled, its light fading first, then the new entrance.
// - Weather (snow, rain): one canvas over the whole card, behind its content, from the shared fields of flakes and drops.
//   It runs only while the card is on screen and the page is visible; reduced motion draws the still frame.
// The scene files are authored separately: a missing file leaves its scene without art here, never the whole console.
import * as A from './packages/naturecare-ui/src/ambience/core.js';

const DIR = './packages/naturecare-ui/src/ambience/';
export const OCCASION_IDS = ['ramadan', 'eid_fitr', 'eid_adha', 'liberation_day', 'mawlid', 'christmas', 'easter', 'hijri_new_year',
  'new_year', 'mothers_day', 'founding', 'spring', 'membership'];
const SAMPLES = 61;
const TRACKS = ['tx', 'ty', 'rotate', 'scale', 'sx', 'sy', 'opacity'];
const svgNS = 'http://www.w3.org/2000/svg';

let loading = null;
/** The art of every occasion: from index.js, or file by file when one of them is not there yet. */
export function loadSceneArt() {
  loading ??= import(DIR + 'index.js').then(
    (m) => ({ art: m.SCENE_ART, handoff: m.HANDOFF, missing: [] }),
    async () => {
      const found = await Promise.all(OCCASION_IDS.map((id) => import(DIR + id + '.js').then((m) => [id, m[id] || null], () => [id, null])));
      return { art: Object.fromEntries(found.filter(([, art]) => art)), handoff: { eid_fitr: 'ramadan' }, missing: found.filter(([, art]) => !art).map(([id]) => id) };
    });
  return loading;
}

// ---- the layers of a scene ----
let instances = 0;
/** Gradient ids are made unique per drawing, so two cards of one scene on the page never share them. */
const scoped = (svg, k) => svg
  .replace(/\bid="([^"]+)"/g, (_, id) => `id="${id}-${k}"`)
  .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${id}-${k})`)
  .replace(/href="#([^"]+)"/g, (_, id) => `href="#${id}-${k}"`);
const moves = (part) => TRACKS.some((key) => part[key]?.length);
const transformOf = (f, u) => `translate(${(f.tx * u).toFixed(3)}px, ${(f.ty * u).toFixed(3)}px) rotate(${f.rotate.toFixed(3)}deg) scale(${f.sx.toFixed(4)}, ${f.sy.toFixed(4)})`;

/** Builds the part (and its children) as nested layers; returns its element and pushes every drawn part to `list`. */
function layer(part, ctx, k, list) {
  if (part.when && (part.when === 'evening') !== ctx.evening) return null;
  const { u } = ctx;
  const [ox, oy] = part.origin || [0, 0];
  const el = document.createElement('div');
  el.className = 'amb-part';
  el.dataset.part = part.id;
  el.style.cssText = `width:${A.GRID_W * u}px;height:${A.GRID_H * u}px;transform-origin:${ox * u}px ${oy * u}px`;
  let path = null;
  if (part.svg || part.draw) {
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', A.GRID_W * u);
    svg.setAttribute('height', A.GRID_H * u);
    svg.setAttribute('viewBox', `0 0 ${A.GRID_W} ${A.GRID_H}`);
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = part.svg ? scoped(part.svg, k) : '';
    if (part.draw) {
      const d = part.draw;
      path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', d.d);
      path.setAttribute('stroke', d.stroke);
      path.setAttribute('stroke-width', d.width);
      path.setAttribute('stroke-linecap', d.cap || 'round');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke-dasharray', `${d.length} ${d.length}`);
      if (d.opacity != null) path.setAttribute('opacity', d.opacity);
      svg.append(path);
    }
    el.append(svg);
  }
  if (part.text) {
    const t = part.text, value = A.figure(t.value, ctx);
    if (value) {
      const text = document.createElement('span');
      text.className = 'amb-figure';
      text.textContent = value;
      text.style.cssText = `left:${t.x * u}px;top:${t.y * u}px;width:${t.w * u}px;font-size:${t.size * u}px;line-height:${t.size * u * 1.25}px;color:${t.color}`;
      el.append(text);
    }
  }
  list.push({ el, part, path });
  for (const child of part.parts || []) {
    const node = layer(child, ctx, k, list);
    if (node) el.append(node);
  }
  return el;
}

const glowOf = (part, ctx) => (part.glow && ctx.night ? A.NIGHT_GLOW : 1);
/** One drawn part, still at p. */
function still(item, ctx, p, fade = 1) {
  const f = A.frame(item.part, p);
  item.el.style.transform = transformOf(f, ctx.u);
  item.el.style.opacity = String(f.opacity * glowOf(item.part, ctx) * fade);
  if (item.path) item.path.style.strokeDashoffset = String(item.part.draw.length * (1 - A.evaluate(item.part.draw.track, p)));
}
/** The entrance of one part as Web Animations: its transform and opacity, and the stroke it draws. */
function entrance(item, ctx, delay) {
  const out = [];
  const timing = { duration: A.ENTRANCE_MS, delay, fill: 'both', easing: 'linear' };
  if (moves(item.part)) {
    const frames = [];
    for (let i = 0; i < SAMPLES; i++) {
      const p = i / (SAMPLES - 1), f = A.frame(item.part, p);
      frames.push({ offset: p, transform: transformOf(f, ctx.u), opacity: f.opacity * glowOf(item.part, ctx) });
    }
    out.push(item.el.animate(frames, timing));
  }
  if (item.path) {
    // stroke-dashoffset cannot run on the compositor, so it runs on the main thread: only for the stretch where the
    // line is actually drawing (its first to last key), not for the whole entrance.
    const d = item.part.draw, frames = [];
    const keys = d.track.map((k) => k[0]);
    const from = Math.max(0, Math.min(...keys)), to = Math.min(1, Math.max(...keys));
    const span = Math.max(to - from, 0.001);
    for (let i = 0; i < SAMPLES; i++) {
      const p = from + span * (i / (SAMPLES - 1));
      frames.push({ offset: i / (SAMPLES - 1), strokeDashoffset: String(d.length * (1 - A.evaluate(d.track, p))) });
    }
    out.push(item.path.animate(frames, { ...timing, delay: delay + from * A.ENTRANCE_MS, duration: span * A.ENTRANCE_MS }));
  }
  return out;
}
/** The hand-over of a settled scene: its light fades first, then the rest. */
function leave(item, ctx) {
  const f = A.frame(item.part, 1), base = f.opacity * glowOf(item.part, ctx), frames = [];
  for (let i = 0; i < SAMPLES; i++) {
    const q = i / (SAMPLES - 1);
    frames.push({ offset: q, opacity: base * A.leaving(!!item.part.glow, q) });
  }
  return item.el.animate(frames, { duration: A.HANDOFF_MS, fill: 'both', easing: 'linear' });
}

/** Draws a scene's layers into `grid`; returns the drawn parts. */
function drawScene(grid, scene, ctx) {
  const list = [], k = ++instances;
  for (const part of scene?.parts || []) {
    const node = layer(part, ctx, k, list);
    if (node) grid.append(node);
  }
  return list;
}

// ---- weather ----
const DPR = () => Math.min(3, Math.max(1, window.devicePixelRatio || 1));
function paintWeather(ctx2d, w, h, kind, field, clock, alpha, intensity) {
  ctx2d.clearRect(0, 0, w, h);
  if (alpha <= 0) return;
  if (kind === 'rain') {
    const light = ctx2d.createLinearGradient(0, 0, 0, h);
    light.addColorStop(0, A.RAIN_LIGHT[0]);
    light.addColorStop(1, A.RAIN_LIGHT[1]);
    ctx2d.globalAlpha = alpha;
    ctx2d.fillStyle = light;
    ctx2d.fillRect(0, 0, w, h);
    ctx2d.fillStyle = A.RAIN_COLOR;
    const turn = (A.RAIN_ANGLE * Math.PI) / 180;
    for (const d of field) {
      const [x, y, o] = A.dropAt(d, clock, w, h);
      ctx2d.globalAlpha = o * alpha;
      ctx2d.save();
      ctx2d.translate(x + d.width / 2, y + d.len / 2);
      ctx2d.rotate(turn);
      ctx2d.beginPath();
      ctx2d.roundRect(-d.width / 2, -d.len / 2, d.width, d.len, d.width / 2);
      ctx2d.fill();
      ctx2d.restore();
    }
    ctx2d.strokeStyle = A.RAIN_COLOR;
    for (let i = 0; i < (A.WEATHER_COUNTS.ripples[intensity] || 0); i++) {
      const [x, y, sx, sy, o] = A.rippleAt(i, clock, w, h);
      if (o <= 0) continue;
      ctx2d.globalAlpha = o * alpha;
      ctx2d.save();
      ctx2d.translate(x + 7, y + 2);
      ctx2d.scale(sx, sy);
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.ellipse(0, 0, 6.5, 1.5, 0, 0, Math.PI * 2);
      ctx2d.stroke();
      ctx2d.restore();
    }
  } else {
    ctx2d.fillStyle = A.SNOW_COLOR;
    for (const f of field) {
      const [x, y, o] = A.flakeAt(f, clock, w, h);
      ctx2d.globalAlpha = o * alpha;
      ctx2d.beginPath();
      ctx2d.arc(x, y, f.size / 2, 0, Math.PI * 2);
      ctx2d.fill();
    }
    ctx2d.save();
    ctx2d.translate(0, h - 10);
    for (const trace of A.snowTrace(w)) {
      ctx2d.globalAlpha = trace.opacity * alpha;
      ctx2d.fill(new Path2D(trace.d));
    }
    ctx2d.restore();
  }
  ctx2d.globalAlpha = 1;
}
const fieldOf = (kind, intensity) => (kind === 'rain' ? A.rainDrops(intensity) : A.snowFlakes(intensity));
// The night theme softens the whole field, as the app does (weather.tsx).
const nightShade = () => 0.9;

/** The weather over a card: one clock in seconds, stopped off screen, in a hidden page, with reduced motion. */
function weatherLayer(canvas, box) {
  const ctx2d = canvas.getContext('2d');
  let kind = null, intensity = 2, night = false, reduced = false, field = [], clock = A.STILL_AT, fade = 0, w = 0, h = 0;
  let frame = 0, last = 0, onScreen = true, dead = false;
  const size = () => {
    // The layout size (a preview scaled to fit keeps its own points), at the screen's pixel density.
    const dpr = DPR();
    w = Math.max(1, box.offsetWidth); h = Math.max(1, box.offsetHeight);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const paint = () => paintWeather(ctx2d, w, h, kind, field, reduced ? A.STILL_AT : clock, (reduced ? 1 : fade) * (night ? nightShade(kind) : 1), intensity);
  const tick = (now) => {
    frame = 0;
    const dt = Math.min(64, last ? now - last : 16) / 1000;
    last = now; clock += dt; fade = Math.min(1, fade + dt / 0.7);
    paint();
    sync();
  };
  const running = () => !!kind && !reduced && onScreen && !document.hidden && !dead;
  function sync() {
    if (running()) { if (!frame) frame = requestAnimationFrame(tick); }
    else { if (frame) cancelAnimationFrame(frame); frame = 0; last = 0; }
  }
  const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; sync(); });
  seen.observe(box);
  const resized = new ResizeObserver(() => { if (!kind) return; size(); paint(); });
  resized.observe(box);
  const visibility = () => sync();
  document.addEventListener('visibilitychange', visibility);
  return {
    set(next) {
      const fresh = next.kind !== kind || next.intensity !== intensity;
      if (next.kind !== kind) { clock = A.STILL_AT; fade = 0; }
      kind = next.kind; intensity = next.intensity || 2; night = !!next.night; reduced = !!next.reduced;
      canvas.hidden = !kind;
      if (!kind) { sync(); return; }
      if (fresh) field = fieldOf(kind, intensity);
      size(); paint(); sync();
    },
    destroy() {
      dead = true; sync(); seen.disconnect(); resized.disconnect();
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}

// ---- the card ----
const CHEVRON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
const SPROUT = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/></svg>';
const LEAF = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z" fill="currentColor" opacity=".9"/><path d="M5 19 13 11" stroke="#0b3a20" stroke-width="1.4" stroke-linecap="round"/></svg>';
const DEFAULTS = { scene: null, kind: 'occasion', title: '', subtitle: '', name: 'سارة الأحمد', rank: 'سفيرة', theme: 'light', reduced: false,
  intensity: 2, year: null, years: null, at: Date.now(), handoffFrom: null, width: 343, art: null, autoplay: true };

/**
 * The membership card with a scene: mountSceneCard(host, options) → { update(options), play(), destroy(), el }.
 * options: scene, kind ('weather' | 'occasion' | 'membership'), title, subtitle, name, theme ('light' | 'night'), reduced,
 * intensity (1–3), year, years, at (the simulated instant, ms), handoffFrom (a scene id: its settled art hands over to
 * this scene's entrance; the title is this scene's throughout, as in the app), width (px), art (a scene description
 * instead of the shipped one, for tests).
 */
export function mountSceneCard(host, initial = {}) {
  let o = { ...DEFAULTS, ...initial }, library = null, items = [], leaving = [], anims = [], timers = [], playStart = 0, playToken = 0, dead = false;
  const el = document.createElement('div');
  el.className = 'amb-card';
  el.innerHTML = `<div class="amb-art" aria-hidden="true"><div class="amb-grid"></div><canvas class="amb-weather" hidden></canvas></div>
    <div class="amb-content">
      <div class="amb-identity"><b class="amb-name"></b><span class="amb-rank"><span class="amb-rank-disc">${LEAF}</span><span class="amb-rank-title"></span></span></div>
      <div class="amb-chips">
        <span class="amb-chip">${STAR}<span>1,250 نقطة</span></span>
        <span class="amb-chip">${SPROUT}<span>340 نقطة إنجاز</span></span>
        <span class="amb-tag" hidden><span class="amb-tag-text"><b></b><small></small></span>${CHEVRON}</span>
      </div>
    </div>`;
  host.append(el);
  const grid = el.querySelector('.amb-grid'), tag = el.querySelector('.amb-tag');
  // At the end of the chips row, TITLE_INSET from the padding so the art settles beside it (wraps, still at the end).
  tag.style.marginLeft = A.TITLE_INSET + 'px';
  tag.style.maxWidth = `calc(100% - ${A.TITLE_INSET}px)`;
  const weather = weatherLayer(el.querySelector('.amb-weather'), el);
  const isWeather = () => o.kind === 'weather';
  const ctx = () => ({ u: 1, evening: A.eveningAt(o.at), night: o.theme === 'night', year: o.year ?? null, years: o.years ?? null });
  const sceneArt = (id) => (o.art && id === o.scene ? o.art : library?.art?.[id]) || null;

  function paintText() {
    const { title, subtitle } = o;
    el.dataset.theme = o.theme;
    el.style.width = o.width + 'px';
    el.querySelector('.amb-name').textContent = o.name;
    el.querySelector('.amb-rank-title').textContent = o.rank;
    const shown = !isWeather() && !!o.scene && !!title;
    tag.hidden = !shown;
    tag.querySelector('b').textContent = title || '';
    const small = tag.querySelector('small');
    small.textContent = subtitle || '';
    small.hidden = !subtitle;
  }
  function clear() {
    for (const a of anims) a.cancel();
    for (const t of timers) clearTimeout(t);
    anims = []; timers = []; items = []; leaving = [];
    grid.replaceChildren();
  }
  /** The scene settled (p = 1), or from `elapsed` ms into its entrance (and its hand-over) when it is playing. */
  function build(elapsed = null) {
    clear();
    el.dataset.scene = o.scene || '';
    if (isWeather() || !o.scene) return;
    const c = ctx(), from = elapsed !== null && o.handoffFrom ? sceneArt(o.handoffFrom) : null, delay = from ? A.HANDOFF_MS : 0;
    if (from) {
      const old = document.createElement('div');
      old.className = 'amb-leaving';
      grid.append(old);
      leaving = drawScene(old, from, c);
      for (const item of leaving) { still(item, c, 1); anims.push(leave(item, c)); }
    }
    const now = document.createElement('div');
    now.className = 'amb-entering';
    grid.append(now);
    items = drawScene(now, sceneArt(o.scene), c);
    if (elapsed === null) { for (const item of items) still(item, c, 1); return; }
    for (const item of items) { still(item, c, 0); anims.push(...entrance(item, c, delay)); }
    for (const a of anims) a.currentTime = elapsed;
  }
  const total = () => A.ENTRANCE_MS + (o.handoffFrom && sceneArt(o.handoffFrom) ? A.HANDOFF_MS : 0);
  const playing = () => playStart && performance.now() - playStart < total();
  function play() {
    if (dead) return;
    paintText();
    if (o.reduced || isWeather()) { playStart = 0; build(); return; }
    // The scene's first frame is drawn in this task, but its motion starts after the next paint: opening a scene builds
    // the whole detail sheet in the same task, and an entrance started inside it would lose its first frames to it.
    const token = ++playToken;
    playStart = performance.now();
    build(0);
    for (const a of anims) a.pause();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (dead || token !== playToken) return;
      playStart = performance.now();
      for (const a of anims) a.play();
    }));
  }
  /** Rebuilt in place (a theme, an evening, a year): a playing entrance continues from where it was. */
  function rebuild() {
    if (!o.reduced && playing()) build(performance.now() - playStart);
    else { playStart = 0; build(); }
  }
  function paintWeatherLayer() {
    weather.set({ kind: isWeather() ? o.scene : null, intensity: Number(o.intensity) || 2, night: o.theme === 'night', reduced: o.reduced });
  }
  const artKey = () => [o.scene, o.kind, o.theme, A.eveningAt(o.at), o.year, o.years, o.handoffFrom, !!library, o.art ? 1 : 0].join('|');

  paintText();
  paintWeatherLayer();
  let key = artKey();
  const first = () => { if (o.autoplay) play(); else build(); };
  first();
  loadSceneArt().then((loaded) => {
    if (dead) return;
    library = loaded;
    key = artKey();
    first();
  });

  return {
    el,
    play,
    update(next) {
      if (dead) return;
      const before = o;
      o = { ...o, ...next };
      paintText();
      if (before.scene !== o.scene || before.kind !== o.kind || before.intensity !== o.intensity || before.theme !== o.theme || before.reduced !== o.reduced) paintWeatherLayer();
      const changed = artKey() !== key;
      key = artKey();
      // `autoplay` only decides the first showing; another scene or hand-over is always played.
      if (before.scene !== o.scene || before.handoffFrom !== o.handoffFrom) { play(); return; }
      if (o.reduced && !before.reduced) { playStart = 0; build(); return; }
      if (changed) rebuild();
    },
    destroy() {
      dead = true;
      clear();
      weather.destroy();
      el.remove();
    },
  };
}

// ---- a still thumbnail of a scene (the library) ----
/**
 * The settled art in a square crop of the card's corner (the art settles in x 2–58, y 46–99 of the grid), or a still
 * frame of the weather. Returns { destroy }.
 */
export function mountThumb(host, { scene, kind, theme = 'light', at = Date.now(), year = null, years = null, intensity = 2, size = 72 }) {
  const box = document.createElement('div');
  box.className = 'amb-thumb-art';
  box.dataset.theme = theme;
  host.replaceChildren(box);
  const night = theme === 'night';
  if (kind === 'weather') {
    const canvas = document.createElement('canvas'), dpr = DPR();
    canvas.width = Math.round(size * dpr); canvas.height = Math.round(size * dpr);
    canvas.style.width = size + 'px'; canvas.style.height = size + 'px';
    const c2 = canvas.getContext('2d');
    c2.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintWeather(c2, size, size, scene, fieldOf(scene, intensity), A.STILL_AT, night ? nightShade(scene) : 1, intensity);
    box.append(canvas);
    return { destroy() { box.remove(); } };
  }
  let dead = false;
  const u = size / 60;
  loadSceneArt().then((library) => {
    if (dead) return;
    const art = library.art[scene];
    if (!art) { box.classList.add('pending'); return; }
    const grid = document.createElement('div');
    grid.className = 'amb-grid';
    grid.style.cssText = `width:${A.GRID_W * u}px;height:${A.GRID_H * u}px;left:${-2 * u}px;bottom:${-1 * u}px`;
    box.append(grid);
    const c = { u, evening: A.eveningAt(at), night, year, years };
    for (const item of drawScene(grid, art, c)) still(item, c, 1);
  });
  return { destroy() { dead = true; box.remove(); } };
}
