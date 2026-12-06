// «الأجواء الموسمية»: one description of every seasonal scene, played by two renderers so the console's preview is the
// card the marketer sees:
// - the marketer app (apps/marketer/src/live/plus/ambience/SceneArt.tsx): Reanimated layers on the UI thread;
// - the console (console-ambience-art.js): the same layers in the page, animated with the Web Animations API.
// Plain JavaScript (no build step for the console), typed by core.d.ts. Functions marked "worklet" run on the UI thread
// in the app and as ordinary functions in the browser.
//
// The grid: 128 × 100 units anchored at the card's bottom-left corner (its end edge in Arabic, beside the occasion's
// title). On the card one unit is one point. The rank badge sits above the grid's top half and the chips to its right,
// so a scene settles in x 2–58, y 46–99 and may use more of the grid only while it moves.
//
// A scene is a list of parts. A part is one layer drawn on the whole grid (`svg`: static SVG markup), moved by tracks
// over the entrance p (0 → 1, ENTRANCE_MS): tx, ty (grid units), rotate (degrees), scale, sx, sy, opacity, about its
// `origin` (grid units). Transforms apply in the order translate → rotate → scale, like CSS. A track is a list of keys
// [p, value, ease?]; before the first key the value is the first value, after the last the last value; `ease` shapes
// the segment that ends at its key. At p = 1 every scene is settled: that frame is also what reduced motion shows.
// A part may also hold `draw` (one stroke drawn along its length), `text` (a figure such as the year) and child `parts`
// that move with it. `glow` marks light (softer on the night theme, and the first to fade when a scene hands over to
// the next); `when` shows a part only by day or only in the Damascus evening.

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
