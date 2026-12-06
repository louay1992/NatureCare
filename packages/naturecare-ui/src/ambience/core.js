// «الأجواء الموسمية»: one description of every seasonal scene, played by two renderers so the console's preview is the
// card the marketer sees:
// - the marketer app (apps/marketer/src/live/plus/ambience/SceneArt.tsx): Reanimated layers on the UI thread;
// - the console (console-ambience-art.js): the same layers in the page, animated with the Web Animations API.
// Plain JavaScript (no build step for the console), typed by core.d.ts. Functions marked "worklet" run on the UI thread
// in the app and as ordinary functions in the browser.
//
// The grid: 128 × 100 units anchored at the card's bottom-left corner (its end edge in Arabic, beside the occasion's
// title). On the card one unit is one point. The card has two shapes (apps/marketer/src/live/plus/PlusHeader.tsx):
// - phone, 136 pt: the grid's top is at card y 36; the chips row ends at grid y 52 (from x 35 at 320 pt) and the title has
//   its own row at x ≥ 60, grid y 60–90;
// - wide, 98 pt (the title fits on the chips row): the grid's top is at card y −2, so the rank pill (x 16–98, up to 164
//   for a long tier) ends at grid y 48, and the title sits at x ≥ 60, grid y 60–90 again.
// So a scene settles in its envelope: y ≥ 56 (4 pt under the chips, 8 pt under the rank pill), or y ≥ 46 in the strip
// x < 14 beside the end edge; x ≤ 54 beside the title (y < 92), x ≤ 58 below it. Only the end edge may be touched, by art
// fixed to it (a wall arm) or bleeding off the corner (a branch, a pavement). While it moves a scene may leave the
// envelope, but no large shape passes behind the rank pill of either card (grid y < 50 under x 16–164); only a small
// figure in flight may cross it (the spring butterfly, from above the card). The contact sheet
// (scripts/ambience-contact-sheet.mjs) measures both from the drawn pixels.
//
// A scene is a list of parts. A part is one layer drawn on the whole grid (`svg`: static SVG markup), moved by tracks
// over the entrance p (0 → 1, ENTRANCE_MS): tx, ty (grid units), rotate (degrees), scale, sx, sy, opacity, about its
// `origin` (grid units). Transforms apply in the order translate → rotate → scale, like CSS. A track is a list of keys
// [p, value, ease?]; before the first key the value is the first value, after the last the last value; `ease` shapes
// the segment that ends at its key. At p = 1 every scene is settled: that frame is also what reduced motion shows.
// A part may also hold `draw` (one stroke drawn along its length), `text` (a figure such as the year) and child `parts`
// that move with it. `glow` marks light (softer on the night theme, and the first to fade when a scene hands over to
// the next); `when` shows a part only by day or only in the Damascus evening. Every part carries its `box` once
// withBoxes() has read it (index.js does): see partBox().

export const GRID_W = 128;
export const GRID_H = 100;
export const ENTRANCE_MS = 2600;
/** When a scene hands over to the next on the same edge (Ramadan → Eid al-Fitr): the old scene's exit. */
export const HANDOFF_MS = 900;
/** The night theme softens light by this much. */
export const NIGHT_GLOW = 0.85;

/** Warm inks that read on the dark hero band of every theme, around the NatureCare gold and ivory. */
export const ink = {
  gold: '#E2BC6E', goldLight: '#F6DCA2', goldDeep: '#A97A2C',
  copper: '#C9803F', copperDeep: '#7E4A20', amber: '#FFB54D',
  ivory: '#FFF8E8', cream: '#F3E6C8', wool: '#F6EEDC', woolShade: '#D9CBB0', hoof: '#5B4A3A',
  leaf: '#8FCB9B', leafDeep: '#4F9463', stem: '#6FA777', pine: '#5E9C6F', pineDeep: '#3F7A52',
  rose: '#E5778A', roseMid: '#F09AAA', roseDeep: '#B84B60', petal: '#F7C6CE',
  jasmine: '#FFFFFF', pollen: '#F3C64B',
  // The conifer of Christmas: its own family, never the broadleaf greens above.
  pineLight: '#7DBA8C',
  // The logo's own greens (the rank badge draws its flower with them, apps/marketer/src/live/rank/rankArt.ts IDENTITY):
  // for NatureCare's own occasions, beside the badge.
  logoLeaf: '#5AA51E', logoLight: '#A6DC4A', logoDeep: '#3F8F1C',
  /** A cast shadow: plain black at low opacity darkens every theme's band without shifting its hue. */
  shadow: '#000000',
  stone: '#E8D9BA', stoneShade: '#BFA77E', window: '#FFD27A', windowOff: '#5E5440', wood: '#7A4E2A',
  paper: '#FBF3E2', paperShade: '#E2D3B4', inkDark: '#20331F',
  // The flag of the Syrian Arab Republic (constitutional declaration of 13 March 2025): green, white and black horizontal
  // bands of equal height, three red five-pointed stars in the white band, proportions 2:3. Never mirrored.
  flagGreen: '#007A3D', flagWhite: '#FFFFFF', flagBlack: '#000000', flagRed: '#CE1126',
};

// ---- timelines ----
/** The shape of one segment of a track. */
export function ease(kind, t) {
  'worklet';
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  switch (kind) {
    case 'out': return 1 - Math.pow(1 - t, 3.4); // entering, settling (close to the app's EASE_OUT)
    case 'inOut': return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; // moving on screen
    case 'in': return t * t * t; // falling, leaving
    case 'back': { const s = 1.5, u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; } // a small overshoot (a bloom)
    default: return t;
  }
}

/** The value of a track at p. */
export function evaluate(track, p) {
  'worklet';
  const n = track.length;
  if (n === 0) return 0;
  if (p <= track[0][0]) return track[0][1];
  for (let i = 1; i < n; i++) {
    const k = track[i];
    if (p <= k[0]) {
      const a = track[i - 1];
      const span = k[0] - a[0];
      return a[1] + (k[1] - a[1]) * ease(k[2], span > 0 ? (p - a[0]) / span : 1);
    }
  }
  return track[n - 1][1];
}

/** The part's transform and opacity at p (missing tracks keep the rest value). */
export function frame(part, p) {
  'worklet';
  const v = (track, rest) => (track ? evaluate(track, p) : rest);
  const scale = v(part.scale, 1);
  return { tx: v(part.tx, 0), ty: v(part.ty, 0), rotate: v(part.rotate, 0), sx: scale * v(part.sx, 1), sy: scale * v(part.sy, 1), opacity: v(part.opacity, 1) };
}

/** The part's own opacity once settled (p = 1) times its parent's: what reduced motion and a settled visit show. */
export function restOpacity(part, parent = 1) {
  return parent * (part.opacity ? evaluate(part.opacity, 1) : 1);
}

/** Whether anything of the part shows once settled: it is shown at this time of day, its opacity and scale at p = 1
 * are not 0, and it draws something of its own (markup, a figure, a stroke that is drawn) or has a child that shows.
 * A settled visit (or reduced motion) need not mount a part for which this is false. */
export function settledVisible(part, evening = false, parent = 1) {
  if (part.when && (part.when === 'evening') !== !!evening) return false;
  const opacity = restOpacity(part, parent);
  if (!(opacity > 0)) return false;
  const f = frame(part, 1);
  if (f.sx === 0 || f.sy === 0) return false;
  if (part.svg || part.text || (part.draw && evaluate(part.draw.track, 1) > 0)) return true;
  return (part.parts || []).some((child) => settledVisible(child, evening, opacity));
}

/** The handover of a scene that leaves (q 0 → 1): its light fades first, then the rest. */
export function leaving(glow, q) {
  'worklet';
  return glow ? 1 - ease('out', Math.min(1, q / 0.45)) : 1 - ease('inOut', Math.max(0, Math.min(1, (q - 0.35) / 0.65)));
}

/** A figure in the art: the year of the occasion, the year before it, or the completed years. */
export function figure(value, ctx) {
  if (value === 'year') return ctx.year == null ? null : String(ctx.year);
  if (value === 'previousYear') return ctx.year == null ? null : String(ctx.year - 1);
  if (value === 'years') return ctx.years == null ? null : String(ctx.years);
  return null;
}

/** Points of a regular star, for drawing (a lantern's light, the paper star, the flag's stars). */
export function starPath(cx, cy, outer, inner, points, turn = -90) {
  const steps = points * 2;
  let d = '';
  for (let i = 0; i < steps; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = ((turn + (i * 360) / steps) * Math.PI) / 180;
    d += `${i === 0 ? 'M' : 'L'}${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  }
  return d + 'Z';
}

// ---- boxes: what a part draws, read from its description without a browser ----
// A renderer may size each part's layer to its box instead of the whole grid (the app does, to keep its bitmaps small).
// `box` is [x, y, w, h] in grid units, in the part's own space before its tracks move it: the union of its markup, its
// stroke (`draw`), its figure (`text`) and the boxes of its children, each widened by its stroke (a mitred corner by
// twice its width) and never by less than BOX_MARGIN. A draw also carries its own `draw.box`. A child's layer then sits
// in its parent's at (child.box[0] − box[0], child.box[1] − box[1]), and a part turns about (origin − box[0..1]).
// <defs> (gradients, clip paths) draw nothing of their own; a clip only ever takes from the box.
export const BOX_MARGIN = 2;
const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const nums = (text) => (text || '').match(NUMBER)?.map(Number) || [];
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
/** An SVG transform attribute as a matrix [a b c d e f]. */
function transformMatrix(text) {
  let m = [1, 0, 0, 1, 0, 0];
  for (const [, name, args] of (text || '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = nums(args);
    if (name === 'translate') m = mul(m, [1, 0, 0, 1, v[0] || 0, v[1] || 0]);
    else if (name === 'scale') m = mul(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    else if (name === 'matrix') m = mul(m, v);
    else if (name === 'rotate') {
      const a = ((v[0] || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), [x, y] = [v[1] || 0, v[2] || 0];
      m = mul(m, [1, 0, 0, 1, x, y]); m = mul(m, [c, s, -s, c, 0, 0]); m = mul(m, [1, 0, 0, 1, -x, -y]);
    }
  }
  return m;
}
/** Points along a path (every command, curves and arcs sampled finely), passed to `add`. */
function pathPoints(d, add) {
  const tokens = d.match(/[a-df-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0;
  const n = () => Number(tokens[i++]);
  const STEPS = 24;
  const cubic = (x1, y1, x2, y2, x3, y3) => {
    for (let k = 1; k <= STEPS; k++) {
      const t = k / STEPS, u = 1 - t;
      add(u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3);
    }
  };
  const arc = (rx, ry, phi, large, sweep, x2, y2) => {
    // The endpoint form to the centre form (SVG 1.1, appendix F.6.5), then sampled.
    rx = Math.abs(rx); ry = Math.abs(ry);
    if (!rx || !ry) { add(x2, y2); return; }
    const p = (phi * Math.PI) / 180, cp = Math.cos(p), sp = Math.sin(p);
    const dx = (x - x2) / 2, dy = (y - y2) / 2, x1 = cp * dx + sp * dy, y1 = -sp * dx + cp * dy;
    const l = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
    if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
    const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1, den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
    const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
    const ccx = (k * rx * y1) / ry, ccy = (-k * ry * x1) / rx;
    const ox = cp * ccx - sp * ccy + (x + x2) / 2, oy = sp * ccx + cp * ccy + (y + y2) / 2;
    const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const t0 = angle(1, 0, (x1 - ccx) / rx, (y1 - ccy) / ry);
    let dt = angle((x1 - ccx) / rx, (y1 - ccy) / ry, (-x1 - ccx) / rx, (-y1 - ccy) / ry);
    if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
    const steps = Math.max(8, Math.ceil((Math.abs(dt) * 48) / Math.PI));
    for (let s = 1; s <= steps; s++) {
      const t = t0 + (dt * s) / steps, ex = rx * Math.cos(t), ey = ry * Math.sin(t);
      add(cp * ex - sp * ey + ox, sp * ex + cp * ey + oy);
    }
  };
  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case 'M': x = ox + n(); y = oy + n(); sx = x; sy = y; add(x, y); cmd = rel ? 'l' : 'L'; cx = x; cy = y; break;
      case 'L': x = ox + n(); y = oy + n(); add(x, y); cx = x; cy = y; break;
      case 'H': x = ox + n(); add(x, y); cx = x; cy = y; break;
      case 'V': y = oy + n(); add(x, y); cx = x; cy = y; break;
      case 'C': { const a = ox + n(), b = oy + n(), c = ox + n(), e = oy + n(), f = ox + n(), g = oy + n(); cubic(a, b, c, e, f, g); cx = c; cy = e; x = f; y = g; break; }
      case 'S': { const a = 2 * x - cx, b = 2 * y - cy, c = ox + n(), e = oy + n(), f = ox + n(), g = oy + n(); cubic(a, b, c, e, f, g); cx = c; cy = e; x = f; y = g; break; }
      case 'Q': { const a = ox + n(), b = oy + n(), f = ox + n(), g = oy + n(); cubic(x + (2 / 3) * (a - x), y + (2 / 3) * (b - y), f + (2 / 3) * (a - f), g + (2 / 3) * (b - g), f, g); cx = a; cy = b; x = f; y = g; break; }
      case 'T': { const a = 2 * x - cx, b = 2 * y - cy, f = ox + n(), g = oy + n(); cubic(x + (2 / 3) * (a - x), y + (2 / 3) * (b - y), f + (2 / 3) * (a - f), g + (2 / 3) * (b - g), f, g); cx = a; cy = b; x = f; y = g; break; }
      case 'A': { const rx = n(), ry = n(), phi = n(), large = n(), sweep = n(), f = ox + n(), g = oy + n(); arc(rx, ry, phi, large, sweep, f, g); x = f; y = g; cx = x; cy = y; break; }
      case 'Z': x = sx; y = sy; add(x, y); cx = x; cy = y; break;
      default: i++;
    }
  }
}
const emptyBounds = () => [Infinity, Infinity, -Infinity, -Infinity];
const grow = (b, x0, y0, x1, y1) => { b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], y0); b[2] = Math.max(b[2], x1); b[3] = Math.max(b[3], y1); };
/** The reach of a stroke past its outline: half its width, or twice it at a mitred corner (miter limit 4). */
const strokeReach = (width, join) => (width > 0 ? (join === 'round' || join === 'bevel' ? width / 2 : width * 2) : 0);
/** Bounds [x0, y0, x1, y1] of static SVG markup, every shape widened by its stroke and by BOX_MARGIN at least. */
export function markupBounds(svg) {
  const b = emptyBounds();
  const stack = [{ m: [1, 0, 0, 1, 0, 0], stroke: null, width: 1, join: null }];
  let defs = 0;
  for (const [, close, tag, body, selfClose] of svg.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    if (tag === 'defs') { if (!selfClose) defs += close ? -1 : 1; continue; }
    if (defs > 0) continue;
    if (close) { if (tag === 'g') stack.pop(); continue; }
    const attr = (name) => body.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
    const top = stack[stack.length - 1];
    const own = attr('transform') ? mul(top.m, transformMatrix(attr('transform'))) : top.m;
    const stroke = attr('stroke') ?? top.stroke, width = attr('stroke-width') != null ? Number(attr('stroke-width')) : top.width;
    const join = attr('stroke-linejoin') ?? top.join;
    if (tag === 'g') { if (!selfClose) stack.push({ m: own, stroke, width, join }); continue; }
    const pts = [];
    const add = (x, y) => pts.push(x, y);
    const v = (name) => Number(attr(name) || 0);
    if (tag === 'path') pathPoints(attr('d') || '', add);
    else if (tag === 'rect') { const x = v('x'), y = v('y'), w = v('width'), h = v('height'); add(x, y); add(x + w, y); add(x, y + h); add(x + w, y + h); }
    else if (tag === 'circle' || tag === 'ellipse') {
      const rx = tag === 'circle' ? v('r') : v('rx'), ry = tag === 'circle' ? v('r') : v('ry');
      for (let k = 0; k < 64; k++) add(v('cx') + rx * Math.cos((k * Math.PI) / 32), v('cy') + ry * Math.sin((k * Math.PI) / 32));
    } else if (tag === 'line') { add(v('x1'), v('y1')); add(v('x2'), v('y2')); }
    else if (tag === 'polyline' || tag === 'polygon') { const p = nums(attr('points')); for (let k = 0; k + 1 < p.length; k += 2) add(p[k], p[k + 1]); }
    else continue;
    if (!pts.length) continue;
    // A stroke is widened in the shape's own units, so by its transform's largest scale.
    const scale = Math.max(Math.hypot(own[0], own[1]), Math.hypot(own[2], own[3]));
    const reach = Math.max(BOX_MARGIN, stroke && stroke !== 'none' ? strokeReach(width, join) * scale + 0.5 : 0);
    for (let k = 0; k < pts.length; k += 2) {
      const x = own[0] * pts[k] + own[2] * pts[k + 1] + own[4], y = own[1] * pts[k] + own[3] * pts[k + 1] + own[5];
      grow(b, x - reach, y - reach, x + reach, y + reach);
    }
  }
  return b;
}
const asBox = (b) => [+b[0].toFixed(2), +b[1].toFixed(2), +(b[2] - b[0]).toFixed(2), +(b[3] - b[1]).toFixed(2)];
/** The stroke of a draw: its path widened by its width (round caps and joins) and by BOX_MARGIN at least. */
export function drawBox(draw) {
  const b = emptyBounds(), reach = Math.max(BOX_MARGIN, strokeReach(draw.width, draw.join || 'miter') + 0.5);
  pathPoints(draw.d, (x, y) => grow(b, x - reach, y - reach, x + reach, y + reach));
  return asBox(b);
}
/** The part's box (see above), or null when it draws nothing at all. */
export function partBox(part) {
  const b = emptyBounds();
  if (part.svg) { const m = markupBounds(part.svg); grow(b, m[0], m[1], m[2], m[3]); }
  if (part.draw) { const [x, y, w, h] = part.draw.box || drawBox(part.draw); grow(b, x, y, x + w, y + h); }
  // A figure is drawn in a box of t.w × t.size × 1.25 from (t.x, t.y), its digits centred in it.
  if (part.text) { const t = part.text; grow(b, t.x - BOX_MARGIN, t.y - BOX_MARGIN, t.x + t.w + BOX_MARGIN, t.y + t.size * 1.25 + BOX_MARGIN); }
  for (const child of part.parts || []) { const c = child.box || partBox(child); if (c) grow(b, c[0], c[1], c[0] + c[2], c[1] + c[3]); }
  return Number.isFinite(b[0]) ? asBox(b) : null;
}
/** The scene with `box` on every part (and `draw.box` on every draw); the description itself is left as it is. */
export function withBoxes(scene) {
  const boxed = (part) => {
    const parts = part.parts?.map(boxed);
    const out = { ...part, ...(parts ? { parts } : null), ...(part.draw ? { draw: { ...part.draw, box: drawBox(part.draw) } } : null) };
    const box = partBox(out);
    return box ? { ...out, box } : out;
  };
  return { ...scene, parts: scene.parts.map(boxed) };
}

// ---- weather: one field of flakes or drops, the same on the phone and in the console ----
export const WEATHER_COUNTS = { snow: [0, 16, 28, 42], rain: [0, 20, 34, 50], ripples: [0, 3, 5, 7] };
/** The clock (seconds) of the still frame shown with reduced motion. */
export const STILL_AT = 7.3;
/** Rain falls toward the end edge (left), every drop at the same angle. */
export const RAIN_ANGLE = 12.4;
const SLANT = Math.tan((RAIN_ANGLE * Math.PI) / 180);

/** A seeded random sequence, so the layout is the same on every render and in both renderers. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Small round flakes: nearer (depth → 1) is larger, brighter and faster. */
export function snowFlakes(intensity) {
  const r = seeded(1207);
  return Array.from({ length: WEATHER_COUNTS.snow[intensity] || 0 }, () => {
    const depth = r();
    return { x: r(), size: 1.8 + depth * 2.8, speed: 9 + depth * 16 + r() * 4, phase: r(), amp: 2 + r() * 5, freq: 0.5 + r() * 0.7, depth };
  });
}

/** Thin slanted lines: nearer is longer, brighter and faster. */
export function rainDrops(intensity) {
  const r = seeded(2011);
  return Array.from({ length: WEATHER_COUNTS.rain[intensity] || 0 }, () => {
    const depth = r();
    return { x: r(), len: 7 + depth * 11, speed: 150 + depth * 170 + r() * 30, width: depth > 0.6 ? 1.5 : 1, depth, phase: r() };
  });
}

/** 1 outside the area behind her name (the start side, top), down to `floor` inside it, with a soft edge. */
export function quiet(x, y, w, h, floor) {
  'worklet';
  const ix = Math.min(1, Math.max(0, (x - w * 0.42) / (w * 0.12)));
  const iy = Math.min(1, Math.max(0, (h * 0.58 - y) / (h * 0.14)));
  return 1 - ix * iy * (1 - floor);
}

/** A flake at `clock` seconds on a card of w × h points: [x, y, opacity] of its centre. */
export function flakeAt(f, clock, w, h) {
  'worklet';
  const span = h + 12;
  const y = ((clock * f.speed + f.phase * span) % span) - 6;
  const x = f.x * w + Math.sin(clock * f.freq + f.phase * 6.283) * f.amp;
  return [x, y, (0.5 + f.depth * 0.45) * quiet(x, y, w, h, 0.18)];
}

/** A drop: [x, y, opacity] of its top-left corner before it is turned by RAIN_ANGLE. */
export function dropAt(d, clock, w, h) {
  'worklet';
  const span = h + d.len;
  const y = ((clock * d.speed + d.phase * span) % span) - d.len;
  const x = d.x * (w + h * SLANT) - (y + d.len) * SLANT;
  return [x, y, (0.32 + d.depth * 0.4) * quiet(x, y, w, h, 0.25)];
}

/** A short ripple at the bottom edge (14 × 4 points): [x, y, scaleX, scaleY, opacity]. */
export function rippleAt(i, clock, w, h) {
  'worklet';
  const period = 0.95 + (i % 3) * 0.17, phase = (i * 0.37) % 1;
  const cycle = clock / period + phase;
  const t = cycle - Math.floor(cycle);
  const n = Math.floor(cycle) * 12.9898 + i * 78.233;
  const x = (Math.abs(Math.sin(n) * 43758.5453) % 1) * (w - 24) + 6;
  return [x, h - 6, 0.35 + t * 0.9, 0.35 + t * 0.6, (1 - t) * 0.55 * Math.min(1, t * 8)];
}

/** The thin white trace of snow at both bottom corners, on a strip of w × 10 points. */
export function snowTrace(w) {
  return [
    { d: `M0 10 L0 3.5 C${w * 0.05} 2.2 ${w * 0.12} 5.4 ${w * 0.2} 10 Z`, opacity: 0.82 },
    { d: `M${w} 10 L${w} 4.2 C${w * 0.96} 2.8 ${w * 0.9} 5.8 ${w * 0.83} 10 Z`, opacity: 0.7 },
  ];
}
export const SNOW_COLOR = '#FFFFFF';
export const RAIN_COLOR = '#DCEBF5';
/** The calm, cool light of rain from above. */
export const RAIN_LIGHT = ['rgba(196,222,240,0.13)', 'rgba(196,222,240,0)'];

// ---- the card ----
/** Evening in Damascus (UTC+3 all year since 2022): from 17:00 to 05:00. Ramadan's lantern turns amber. */
export function eveningAt(ms) {
  const hour = (new Date(ms).getUTCHours() + 3) % 24;
  return hour >= 17 || hour < 5;
}
/** The occasion's title sits at the end (left) of the chips row, this far from the card's padding, so the art settles
 * beside it; with no room it wraps to its own line, still at the end. Weather has no title. */
export const TITLE_INSET = 44;
