// «رمية Plus»: the floating NatureCare Plus mark thrown by hand (owner, 6 December 2026: «يمكن للمستخدم مسكه ورميه فيرتمى
// و يقذف ويتخبط بجدران الشاشة و يسقط ارضا وترتمي كلمة plus بعيده عنه متأثرة بسرعة القذف فينهض ويغضب ويعود ويلتقط كلمة
// plus ويعود لموضعه الذي كان فيه»). Pure, no React and no React Native, so every rule is unit-tested
// (apps/marketer/tests/toss.test.ts) and the component only plays the plan it returns.
//
// The whole throw is planned at the moment she lets go, from where the flower and «PLUS» are and how fast her finger was
// moving, and played on the UI thread frame by frame:
//  1. Flight: the flower and the word fly apart as two bodies under gravity, each with its own weight. The flower spins
//     with the throw, hits the side walls, the top of the area and the floor (the navigation bar), squashes against each
//     one, bounces less every time and rolls to a stop. The word is lighter: it leaves faster than the flower (the harder
//     the throw, the farther it goes), tumbles, bounces off the walls and lands lying flat (upright or upside down), a
//     clear distance away.
//  2. Fallen: flattened on the floor, dazed, a few stars circling over it.
//  3. Up: a crouch, a spring to its feet (upright again), a shake.
//  4. Angry: it turns to the word, puffs up, flushes and stamps twice, trembling.
//  5. March: stamping hops to the word, leaning into the way.
//  6. Pick up: it reaches a leaf out, the word twitches when caught, and the leaf lifts it on an arc onto its head; the
//     anger melts away.
//  7. Home: calmer hops back, the word riding on its head, and a leap up when its place is above the floor, ending exactly
//     at its kept place (the throw never moves it).
//
// Coordinates are the area's (dp, y down), the logo centre for the flower and the word's centre for «PLUS»; angles in
// degrees, clockwise; times in ms from the release. Rows are flat number arrays so the UI thread reads them without
// copying objects: flower rows [t, x, y, r, sx, sy], word rows [t, x, y, r, free], cue rows [t, arm, anger, daze, vein,
// ground] (ground: the height the flower's shadow lies at).

export type TossPoint = { x: number; y: number };
export type TossWorld = { width: number; height: number };
export type TossEase = "out" | "inOut" | "rise" | "fall" | "settle" | "linear";

/** The physics and the story's timing. Design starting points, tuned against the recorded frames. */
export const TOSS = {
  /** A release at least this fast (dp/s) throws; slower keeps the drag's meaning (the flower stays where it is put). */
  minSpeed: 900,
  /** The fastest throw (dp/s): a flick faster than this flies as this. */
  maxSpeed: 3200,
  /** The finger's last moments that make its release velocity (ms), and how old the last move may be to count. */
  window: 90,
  stale: 70,
  gravity: 2600,
  /** Physics steps per second (fixed, so a plan is the same on every phone and every frame rate). */
  hz: 240,
  /** The floor sits this far above the area's bottom edge (the navigation bar), so the flower's shadow shows under it. */
  floorGap: 4,
  flower: {
    radius: 22, drag: 0.22, spinDrag: 0.5,
    /** Restitution off the side walls, the top and the floor; `slide` keeps that much of the speed along the floor. */
    side: 0.62, top: 0.5, floor: 0.42, slide: 0.82,
    /** Rolling resistance on the floor (dp/s²) and the spin a throw gives (deg/s per dp/s of sideways speed). */
    roll: 900, spin: 0.55, maxSpin: 1100,
    /** Bounces below this vertical speed (dp/s) stop: it is on the floor. */
    ground: 150,
  },
  word: {
    halfW: 21, halfH: 7, drag: 0.35, spinDrag: 0.9,
    side: 0.7, top: 0.6, floor: 0.3, slide: 0.72,
    /** How hard it skids along the floor (dp/s²) and how firmly it tips to lie flat. */
    skid: 700, tip: 420, tipDamp: 26,
    /** The word leaves `launch` times the throw's speed with a small pop upward (dp/s): it is lighter than the flower. */
    launch: 1.3, pop: 260, spin: 0.9, maxSpin: 1500,
    /** It never leaves faster than this (dp/s), so even the hardest throw is seen crossing the screen. */
    maxSpeed: 3800,
    ground: 120,
  },
  /** Flight may last this long (ms) before it is damped to a stop; nothing flies for ever. */
  maxFlight: 3200,
  /** How far apart (dp, centres) the flower and the word come to rest at the least. */
  apart: 72,
  /** How close the flower stops to pick the word up (dp, centres), its leaf reaching the rest of the way. */
  reach: 52,
  /** Recovery rows per second. */
  rowHz: 60,
} as const;

const DEG = 180 / Math.PI;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

// ---------------------------------------------------------------------------------------------------------- release

export type PointerSample = { t: number; x: number; y: number };

/** The finger's velocity as it lifts (dp/s), from its moves in the last `TOSS.window` ms: zero when it had stopped
 * before lifting (its last move older than `TOSS.stale`), so a drag that ends still never throws. Capped at maxSpeed. */
export function releaseVelocity(samples: readonly PointerSample[], now: number): TossPoint {
  if (samples.length < 2) return { x: 0, y: 0 };
  const last = samples[samples.length - 1];
  if (now - last.t > TOSS.stale) return { x: 0, y: 0 };
  let first = last;
  for (let i = samples.length - 2; i >= 0; i--) {
    if (last.t - samples[i].t > TOSS.window) break;
    first = samples[i];
  }
  const dt = (last.t - first.t) / 1000;
  if (dt <= 0) return { x: 0, y: 0 };
  let vx = (last.x - first.x) / dt, vy = (last.y - first.y) / dt;
  const speed = Math.hypot(vx, vy);
  if (speed > TOSS.maxSpeed) { vx *= TOSS.maxSpeed / speed; vy *= TOSS.maxSpeed / speed; }
  return { x: vx, y: vy };
}

/** Whether a release this fast is a throw. */
export const isThrow = (v: TossPoint) => Math.hypot(v.x, v.y) >= TOSS.minSpeed;

// ---------------------------------------------------------------------------------------------------------- easing

/** A CSS cubic-bezier, solved for x (Newton, then bisection). */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sx(t) - x;
      if (Math.abs(err) < 1e-6) return sy(t);
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 30; i++) {
      const v = sx(t);
      if (Math.abs(v - x) < 1e-6) break;
      if (v < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return sy(t);
  };
}

/** The app's curves (apps/marketer/src/design/motion.ts and the portal's scene curves), as plain functions. */
export const TOSS_EASE: Record<TossEase, (x: number) => number> = {
  out: bezier(0.23, 1, 0.32, 1),
  inOut: bezier(0.77, 0, 0.175, 1),
  settle: bezier(0.34, 1.4, 0.64, 1),
  rise: (x) => 1 - (1 - x) * (1 - x),
  fall: (x) => x * x,
  linear: (x) => x,
};

// ---------------------------------------------------------------------------------------------------------- tracks

type Key = { t: number; v: number; e: TossEase };

/** Keyframed channels with absolute times: each value eases from the key before it. */
class Tracks<N extends string> {
  keys = {} as Record<N, Key[]>;
  constructor(names: readonly N[], t: number, start: Record<N, number>) {
    for (const name of names) this.keys[name] = [{ t, v: start[name], e: "linear" }];
  }
  last(name: N) { const k = this.keys[name]; return k[k.length - 1]; }
  /** The value of `name` at `t`, eased toward it from the key before. Keys must come in time order. */
  /** Keys asked for before the key ahead of them (a choreography mistake: the tests require none). */
  clashes = 0;
  key(name: N, t: number, v: number, e: TossEase = "out") {
    const list = this.keys[name];
    if (t < list[list.length - 1].t - 0.01) this.clashes++;
    const at = Math.max(t, list[list.length - 1].t);
    list.push({ t: at, v, e });
  }
  /** Holds the current value until `t`. */
  hold(name: N, t: number) { this.key(name, t, this.last(name).v, "linear"); }
  at(name: N, t: number) {
    const list = this.keys[name];
    if (t <= list[0].t) return list[0].v;
    for (let i = 1; i < list.length; i++) {
      const b = list[i];
      if (t <= b.t) {
        const a = list[i - 1];
        const span = b.t - a.t;
        return span <= 0 ? b.v : a.v + (b.v - a.v) * TOSS_EASE[b.e]((t - a.t) / span);
      }
    }
    return list[list.length - 1].v;
  }
  end() { return Math.max(...(Object.keys(this.keys) as N[]).map((name) => this.last(name).t)); }
}

// ---------------------------------------------------------------------------------------------------------- flight

type Impact = { t: number; nx: number; ny: number; k: number };
type Flight = { rows: number[]; impacts: Impact[]; rest: { t: number; x: number; y: number; r: number } };

/** How hard an impact was, 0–1, from the speed into the surface. Gentler taps than 80 dp/s are not impacts. */
const strength = (vn: number) => (Math.abs(vn) < 80 ? 0 : clamp(Math.abs(vn) / 1600, 0, 1));

/** The floor's height for the flower's centre and the ground line (the word lies on it). */
export function groundOf(world: TossWorld) {
  const ground = world.height - TOSS.floorGap;
  return { ground, floor: ground - TOSS.flower.radius };
}

/** The flower's flight from the release until it rests on the floor. */
function flyFlower(x: number, y: number, vx: number, vy: number, r: number, world: TossWorld): Flight {
  const f = TOSS.flower, R = f.radius, dt = 1 / TOSS.hz, g = TOSS.gravity;
  const minX = R, maxX = Math.max(R, world.width - R), minY = R, maxY = groundOf(world).floor;
  x = clamp(x, minX, maxX); y = clamp(y, minY, maxY);
  let w = clamp(vx * f.spin, -f.maxSpin, f.maxSpin);
  let t = 0, grounded = y >= maxY - 0.01 && vy >= 0 && Math.abs(vy) < f.ground;
  if (grounded) vy = 0;
  const rows: number[] = [0, x, y, r];
  const impacts: Impact[] = [];
  const maxSteps = Math.ceil(((TOSS.maxFlight + 2500) / 1000) * TOSS.hz);
  for (let step = 0; step < maxSteps; step++) {
    const late = t * 1000 > TOSS.maxFlight;
    if (!grounded) vy += g * dt;
    const drag = 1 - (late ? 6 : f.drag) * dt;
    vx *= drag;
    if (!grounded) vy *= 1 - f.drag * dt;
    if (grounded) {
      const dv = (late ? f.roll * 4 : f.roll) * dt;
      vx = Math.abs(vx) <= dv ? 0 : vx - Math.sign(vx) * dv;
      // Rolls along the floor (spinning no faster than a throw spins it: past that it slides as it rolls).
      w = clamp((vx / R) * DEG, -f.maxSpin, f.maxSpin);
    } else w *= 1 - f.spinDrag * dt;
    let nx = x + vx * dt, ny = y + vy * dt;
    const nr = r + w * dt;
    const contacts: [number, number, number][] = [];
    if (nx < minX || nx > maxX) {
      const wall = nx < minX ? minX : maxX, side = nx < minX ? 1 : -1;
      const frac = clamp((wall - x) / (nx - x || 1), 0, 1);
      contacts.push([frac, wall, y + (ny - y) * frac]);
      impacts.push({ t: (t + frac * dt) * 1000, nx: side, ny: 0, k: strength(vx) });
      vx = -vx * f.side;
      vy *= 0.92;
      w = clamp(-w * 0.45 + side * (vy / R) * DEG * 0.35, -f.maxSpin, f.maxSpin);
      nx = wall + (wall - nx) * f.side;
    }
    if (ny < minY) {
      const frac = clamp((minY - y) / (ny - y || 1), 0, 1);
      contacts.push([frac, x + (nx - x) * frac, minY]);
      impacts.push({ t: (t + frac * dt) * 1000, nx: 0, ny: 1, k: strength(vy) });
      vy = -vy * f.top;
      vx *= 0.9;
      w = clamp(-w * 0.45 - (vx / R) * DEG * 0.35, -f.maxSpin, f.maxSpin);
      ny = minY + (minY - ny) * f.top;
    }
    if (ny > maxY) {
      if (!grounded) {
        const frac = clamp((maxY - y) / (ny - y || 1), 0, 1);
        contacts.push([frac, x + (nx - x) * frac, maxY]);
        impacts.push({ t: (t + frac * dt) * 1000, nx: 0, ny: -1, k: strength(vy) });
        vy = -vy * f.floor;
        vx *= f.slide;
        w = clamp(w * 0.5 + (vx / R) * DEG * 0.5, -f.maxSpin, f.maxSpin);
        ny = maxY - (ny - maxY) * f.floor;
        if (Math.abs(vy) < f.ground || late) { vy = 0; ny = maxY; grounded = true; }
      } else ny = maxY;
    }
    contacts.sort((a, b) => a[0] - b[0]);
    for (const [frac, cx, cy] of contacts) rows.push((t + frac * dt) * 1000, clamp(cx, minX, maxX), clamp(cy, minY, maxY), r + (nr - r) * frac);
    x = clamp(nx, minX, maxX); y = clamp(ny, minY, maxY); r = nr; t += dt;
    rows.push(t * 1000, x, y, r);
    if (grounded && vx === 0) break;
    if (t * 1000 > TOSS.maxFlight + 2000) { grounded = true; y = maxY; vx = 0; rows.push(t * 1000 + 1, x, y, r); break; }
  }
  return { rows, impacts, rest: { t: rows[rows.length - 4], x, y, r } };
}

/** The word's half extents when turned `r` degrees (its box rotated). */
function extents(r: number) {
  const a = r / DEG, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return { hx: c * TOSS.word.halfW + s * TOSS.word.halfH, hy: s * TOSS.word.halfW + c * TOSS.word.halfH };
}

/** The word's flight from the release until it lies flat on the floor. */
function flyWord(x: number, y: number, vx: number, vy: number, r: number, world: TossWorld): Flight {
  const f = TOSS.word, dt = 1 / TOSS.hz, g = TOSS.gravity, ground = groundOf(world).ground;
  let w = clamp(vx * f.spin + vy * 0.15, -f.maxSpin, f.maxSpin);
  let t = 0, grounded = false;
  // Seated over the flower's right, the word may hang a few dp past the area's edge as she lets go: it flies from inside,
  // and the overhang fades out over the first 90 ms, so its first frame is exactly where it was drawn.
  const e0 = extents(r);
  const ix = clamp(x, e0.hx, Math.max(e0.hx, world.width - e0.hx)), iy = clamp(y, e0.hy, ground - e0.hy);
  const ox = x - ix, oy = y - iy;
  x = ix; y = iy;
  const rows: number[] = [0, x + ox, y + oy, r];
  const fade = (ms: number) => (ms >= 90 ? 0 : (1 - ms / 90) ** 2);
  const impacts: Impact[] = [];
  const maxSteps = Math.ceil(((TOSS.maxFlight + 2500) / 1000) * TOSS.hz);
  for (let step = 0; step < maxSteps; step++) {
    const late = t * 1000 > TOSS.maxFlight;
    const flat = 180 * Math.round(r / 180);
    if (!grounded) {
      vy += g * dt;
      vx *= 1 - (late ? 6 : f.drag) * dt;
      vy *= 1 - f.drag * dt;
      w *= 1 - f.spinDrag * dt;
    } else {
      const dv = (late ? f.skid * 4 : f.skid) * dt;
      vx = Math.abs(vx) <= dv ? 0 : vx - Math.sign(vx) * dv;
      w += (-f.tip * (r - flat) - f.tipDamp * w) * dt;
    }
    let nx = x + vx * dt, ny = y + vy * dt;
    const nr = r + w * dt;
    const e = extents(nr);
    const contacts: [number, number, number][] = [];
    if (nx - e.hx < 0 || nx + e.hx > world.width) {
      const left = nx - e.hx < 0, wall = left ? e.hx : world.width - e.hx;
      if ((left && vx < 0) || (!left && vx > 0)) {
        const frac = clamp((wall - x) / (nx - x || 1), 0, 1);
        contacts.push([frac, wall, y + (ny - y) * frac]);
        impacts.push({ t: (t + frac * dt) * 1000, nx: left ? 1 : -1, ny: 0, k: strength(vx) });
        vx = -vx * f.side;
        w = -w * 0.6;
      }
      nx = clamp(wall, e.hx, Math.max(e.hx, world.width - e.hx));
    }
    if (ny - e.hy < 0) {
      if (vy < 0) {
        impacts.push({ t: t * 1000, nx: 0, ny: 1, k: strength(vy) });
        vy = -vy * f.top;
        w = -w * 0.6;
      }
      ny = e.hy;
    }
    if (ny + e.hy > ground) {
      if (!grounded && vy > 0) {
        const floorY = ground - e.hy;
        const frac = clamp((floorY - y) / (ny - y || 1), 0, 1);
        contacts.push([frac, x + (nx - x) * frac, floorY]);
        impacts.push({ t: (t + frac * dt) * 1000, nx: 0, ny: -1, k: strength(vy) });
        vy = -vy * f.floor;
        vx *= f.slide;
        w *= 0.6;
        if (Math.abs(vy) < f.ground || late) { vy = 0; grounded = true; }
      }
      ny = ground - e.hy;
    }
    if (grounded) { vy = 0; ny = ground - e.hy; }
    contacts.sort((a, b) => a[0] - b[0]);
    for (const [frac, cx, cy] of contacts) {
      // (Two contacts in one step, a wall and the floor: each is kept on the right side of the other.)
      const ms = (t + frac * dt) * 1000, cr = r + (nr - r) * frac, ce = extents(cr);
      rows.push(ms, clamp(cx, ce.hx, Math.max(ce.hx, world.width - ce.hx)) + ox * fade(ms), clamp(cy, ce.hy, ground - ce.hy) + oy * fade(ms), cr);
    }
    x = nx; y = ny; r = nr; t += dt;
    rows.push(t * 1000, x + ox * fade(t * 1000), y + oy * fade(t * 1000), r);
    if (grounded && vx === 0 && Math.abs(r - flat) < 0.6 && Math.abs(w) < 6) {
      r = flat; y = ground - extents(r).hy;
      rows.push(t * 1000 + 1, x, y, r);
      break;
    }
    if (t * 1000 > TOSS.maxFlight + 2000) {
      r = flat; y = ground - extents(r).hy; vx = 0;
      rows.push(t * 1000 + 1, x, y, r);
      break;
    }
  }
  return { rows, impacts, rest: { t: rows[rows.length - 4], x, y, r } };
}

/** The squash an impact leaves: a quick press into the surface, one small rebound, gone in about 250 ms. */
function squashAt(impacts: readonly Impact[], t: number) {
  let cx = 0, cy = 0, dx = 0, dy = 0;
  for (const hit of impacts) {
    const s = (t - hit.t) / 1000;
    if (s < 0 || s > 0.4 || hit.k <= 0) continue;
    const c = 0.28 * hit.k * 2 * (1 - Math.exp(-s / 0.012)) * Math.exp(-s / 0.075) * Math.cos((2 * Math.PI * s) / 0.19);
    // Pressed against a side wall or the top, it stays touching it (the floor is held by the component's base pin).
    if (hit.nx !== 0) { cx += c; if (c > 0) dx -= hit.nx * TOSS.flower.radius * c; }
    else { cy += c; if (hit.ny > 0 && c > 0) dy -= 2 * TOSS.flower.radius * c; }
  }
  return { sx: (1 - cx) * (1 + cy * 0.5), sy: (1 - cy) * (1 + cx * 0.5), dx, dy };
}

// ---------------------------------------------------------------------------------------------------------- the plan

export type TossStart = {
  world: TossWorld;
  /** The flower's centre and its drawn turn at the release. */
  flower: { x: number; y: number; r: number };
  /** «PLUS» where it is drawn at the release: centre, velocity (its spring's) and turn. */
  word: { x: number; y: number; vx: number; vy: number; r: number };
  /** The finger's release velocity (dp/s). */
  velocity: TossPoint;
  /** The kept place the flower comes home to. */
  home: TossPoint;
  /** «PLUS»'s seat round the head (degrees from straight up toward the right) and its distance from the flower's centre. */
  seat: number;
  wordRadius: number;
};

export type TossPlan = {
  flower: number[];
  word: number[];
  cues: number[];
  /** Moments for a light haptic (impacts, stamps, the catch, landings): [t, strong 0|1, …]. */
  beats: number[];
  /** The story's sounds, time-ordered: [t, index in TOSS_SOUNDS, strength 0–1, …] (owner, 9 December 2026). */
  sounds: number[];
  total: number;
  /** The flower's turn at the end: a whole number of leaves (45°), so it lands on the same picture. */
  upright: number;
  /** When the flower and the word come to rest, where, and when the word is back on its head. */
  restFlower: TossPoint & { t: number };
  restWord: TossPoint & { t: number; r: number };
  handoff: number;
  /** Moves planned to start before the one ahead of them ended (0: the choreography is well ordered). */
  clashes: number;
};

/** What `TossPlan.sounds` names, by index: the app plays them with its UI sounds (the kit's SoundId). */
export const TOSS_SOUNDS = ["toss_hit", "toss_word", "toss_fall", "toss_dizzy", "toss_rise", "toss_angry", "toss_walk", "toss_pickup", "toss_seat", "toss_home"] as const;
export type TossSound = (typeof TOSS_SOUNDS)[number];
export const SOUND_STRIDE = 3;
export const FLOWER_STRIDE = 6;
export const WORD_STRIDE = 5;
export const CUE_STRIDE = 6;

/** A plan's rows as typed arrays: the UI thread receives each one as a single block (react-native-worklets copies a
 * plain array number by number, about 10,000 calls for one throw). */
export type TossRows = { f: Float64Array; w: Float64Array; c: Float64Array; b: Float64Array; s: Float64Array; total: number };
export const NO_TOSS_ROWS: TossRows = { f: new Float64Array(0), w: new Float64Array(0), c: new Float64Array(0), b: new Float64Array(0), s: new Float64Array(0), total: 0 };
export function tossRows(plan: TossPlan): TossRows {
  return { f: Float64Array.from(plan.flower), w: Float64Array.from(plan.word), c: Float64Array.from(plan.cues), b: Float64Array.from(plan.beats), s: Float64Array.from(plan.sounds), total: plan.total };
}

/** When the first cue (the reaching leaf, the flush, the stars or the vein) starts to show, in ms after the release:
 * the overlays that draw them are mounted a little before, not at the release. */
export function cueStart(cues: ArrayLike<number>): number {
  for (let i = 0; i + CUE_STRIDE <= cues.length; i += CUE_STRIDE) {
    if (cues[i + 1] > 0.001 || cues[i + 2] > 0.001 || cues[i + 3] > 0.001 || cues[i + 4] > 0.001) return i === 0 ? cues[0] : cues[i - CUE_STRIDE];
  }
  return cues.length >= CUE_STRIDE ? cues[cues.length - CUE_STRIDE] : 0;
}

/** Where the word rests on a flower centred at (x, y): turned `seat` degrees about it, `radius` from its centre. */
function anchorOf(x: number, y: number, seat: number, radius: number): TossPoint {
  const a = seat / DEG;
  return { x: x + radius * Math.sin(a), y: y - radius * Math.cos(a) };
}

/** Plans a whole throw: the flight of both bodies, then the flower's way back with its word. */
export function planToss(start: TossStart): TossPlan {
  const { world } = start;
  const R = TOSS.flower.radius;
  const { floor } = groundOf(world);
  const v = start.velocity;
  const apart = Math.min(TOSS.apart, Math.max(0, (world.width - 2 * R) / 2));

  const flower = flyFlower(start.flower.x, start.flower.y, v.x, v.y, start.flower.r, world);
  // The word leaves faster than the flower (lighter), with a small pop upward and a share of its own spring's speed.
  // Among a few launches, the first one that lands it clear of the flower, else the one that lands it farthest.
  let word: Flight | null = null;
  let best = -1;
  for (const k of [TOSS.word.launch, 1.65, 1.05, 2, 0.8]) {
    let wx = v.x * k + start.word.vx * 0.25, wy = v.y * k - TOSS.word.pop + start.word.vy * 0.25;
    const speed = Math.hypot(wx, wy);
    if (speed > TOSS.word.maxSpeed) { wx *= TOSS.word.maxSpeed / speed; wy *= TOSS.word.maxSpeed / speed; }
    const flight = flyWord(start.word.x, start.word.y, wx, wy, start.word.r, world);
    const gap = Math.abs(flight.rest.x - flower.rest.x);
    if (gap > best) { best = gap; word = flight; }
    if (gap >= apart) break;
  }
  const w = word as Flight;
  // Still too close (a narrow screen, a corner): it skids along the floor to a clear distance, on the side with room.
  if (best < apart) {
    const half = extents(w.rest.r).hx;
    const lo = half, hi = Math.max(half, world.width - half);
    let side = Math.sign(w.rest.x - flower.rest.x) || (flower.rest.x < world.width / 2 ? 1 : -1);
    let to = flower.rest.x + side * apart;
    if (to < lo || to > hi) { side = -side; to = flower.rest.x + side * apart; }
    to = clamp(to, lo, hi);
    const t0 = w.rest.t, from = w.rest.x;
    for (let i = 1; i <= 24; i++) {
      const p = i / 24;
      const e = TOSS_EASE.out(p);
      const rock = w.rest.r + Math.sin(p * Math.PI) * 8 * side;
      w.rows.push(t0 + p * 380, from + (to - from) * e, groundOf(world).ground - extents(rock).hy, rock);
    }
    w.rest = { ...w.rest, t: t0 + 380, x: to };
  }

  const tf = flower.rest.t, tw = w.rest.t;
  const F = flower.rest.x, W = w.rest.x;
  const dir = Math.sign(W - F) || 1;
  const upright = 45 * Math.round(flower.rest.r / 45) || 0;
  const squashEnd = squashAt(flower.impacts, tf);

  const names = ["fx", "fy", "fr", "fsx", "fsy", "arm", "anger", "daze", "vein", "ground"] as const;
  const T = new Tracks(names, tf, { fx: F + squashEnd.dx, fy: floor, fr: flower.rest.r, fsx: squashEnd.sx, fsy: squashEnd.sy, arm: 0, anger: 0, daze: 0, vein: 0, ground: floor });
  const wordNames = ["wx", "wy", "wr", "free"] as const;
  const WT = new Tracks(wordNames, tw, { wx: W, wy: w.rest.y, wr: w.rest.r, free: 1 });
  const beats: number[] = [];
  const sounds: number[] = [];
  const sound = (at: number, id: TossSound, k = 1) => { sounds.push(at, TOSS_SOUNDS.indexOf(id), Math.max(0, Math.min(1, k))); };
  // Every knock of the flower and of the word is heard by its strength (its own tap gap of 110 ms; taps too light to
  // feel stay silent too).
  for (const [impacts, id] of [[flower.impacts, "toss_hit"], [w.impacts, "toss_word"]] as const) {
    let last = -1e9;
    for (const hit of [...impacts].sort((a, b) => a.t - b.t)) {
      if (hit.k < 0.2 || hit.t - last < 110) continue;
      sound(hit.t, id, hit.k);
      last = hit.t;
    }
  }
  // Impacts in flight: one light tap per hard one (a medium one for the first very hard hit), never closer than 110 ms.
  let lastBeat = -1e9, strong = false;
  for (const hit of [...flower.impacts].sort((a, b) => a.t - b.t)) {
    if (hit.k < 0.35 || hit.t - lastBeat < 110 || beats.length >= 12) continue;
    const hard: boolean = !strong && hit.k >= 0.75;
    strong = strong || hard;
    beats.push(hit.t, hard ? 1 : 0);
    lastBeat = hit.t;
  }

  // Every move has its own start and end: it holds its value until `t0`, then eases to `v` by `t1`.
  const M = (name: (typeof names)[number], t0: number, t1: number, v: number, e: TossEase = "out") => { T.hold(name, t0); T.key(name, t1, v, e); };
  const MW = (name: (typeof wordNames)[number], t0: number, t1: number, v: number, e: TossEase = "out") => { WT.hold(name, t0); WT.key(name, t1, v, e); };

  // 2. Fallen and dazed: flattened against the floor, a slow wobble, stars circling.
  let t = tf;
  const r0 = flower.rest.r;
  M("fsy", t, t + 140, 0.8, "settle"); M("fsx", t, t + 140, 1.12, "settle"); M("fx", t, t + 140, F);
  M("daze", t, t + 180, 1);
  sound(t, "toss_fall"); sound(t + 180, "toss_dizzy");
  M("fr", t, t + 250, r0 + 5, "inOut"); M("fr", t + 250, t + 450, r0 - 4, "inOut"); M("fr", t + 450, t + 650, r0 + 3, "inOut"); M("fr", t + 650, t + 820, r0, "inOut");
  const tg = Math.max(tf + 850, tw + 250);

  // 3. Up: a deeper crouch, a spring to its feet turning upright, a squash on landing and a shake.
  t = tg;
  M("fsy", t, t + 90, 0.74); M("fsx", t, t + 90, 1.16);
  M("daze", t, t + 120, 0);
  sound(t + 90, "toss_rise");
  M("fy", t + 90, t + 230, floor - 16, "rise"); M("fy", t + 230, t + 360, floor, "fall");
  M("fsy", t + 90, t + 230, 1.14); M("fsy", t + 230, t + 360, 1, "linear"); M("fsy", t + 360, t + 420, 0.88); M("fsy", t + 420, t + 540, 1, "settle");
  M("fsx", t + 90, t + 230, 0.9); M("fsx", t + 230, t + 360, 1, "linear"); M("fsx", t + 360, t + 420, 1.1); M("fsx", t + 420, t + 540, 1, "settle");
  M("fr", t + 90, t + 360, upright, "inOut");
  M("fr", t + 360, t + 430, upright + 8 * dir, "inOut"); M("fr", t + 430, t + 500, upright - 6 * dir, "inOut"); M("fr", t + 500, t + 570, upright + 3 * dir, "inOut");
  M("fr", t + 570, t + 640, upright, "settle");

  // 4. Angry: it turns to the word, puffs up and flushes, a vein pops, two stamps, a tremble, a lean to charge.
  const ta = tg + 660;
  t = ta;
  M("fr", t, t + 160, upright + 6 * dir, "inOut");
  M("fsy", t, t + 180, 1.1, "inOut"); M("fsx", t, t + 180, 0.95, "inOut");
  // The flush comes on in a beat, with the vein (a cross-fade from green to red shows olive on its way, so never slowly).
  M("anger", t, t + 80, 1);
  sound(t, "toss_angry");
  M("vein", t, t + 150, 1.2); M("vein", t + 150, t + 250, 1, "settle");
  for (const at of [t + 260, t + 520]) {
    M("fy", at - 80, at, floor - 9, "rise"); M("fy", at, at + 80, floor, "fall");
    M("fsy", at - 80, at, 1.08); M("fsy", at, at + 80, 0.84, "fall"); M("fsy", at + 80, at + 180, 1.04);
    M("fsx", at - 80, at, 0.96); M("fsx", at, at + 80, 1.14, "fall"); M("fsx", at + 80, at + 180, 0.98);
    beats.push(at + 80, 0);
    sound(at + 80, "toss_walk", 1);
  }
  const lean = upright + 6 * dir;
  [3, -3, 3, -3].forEach((jit, i) => M("fr", t + 600 + i * 40, t + 640 + i * 40, lean + jit, "linear"));
  M("fr", t + 760, t + 820, upright + 10 * dir, "inOut");
  M("fsy", t + 700, t + 820, 1, "inOut"); M("fsx", t + 700, t + 820, 1, "inOut");

  // 5. March: stamping hops to beside the word, leaning into the way.
  const tm = ta + 820;
  const S = clamp(W - dir * TOSS.reach, R, Math.max(R, world.width - R));
  const march = S - F;
  const steps = Math.abs(march) < 6 ? 0 : clamp(Math.round(Math.abs(march) / 30), 1, 12);
  const stepMs = steps > 8 ? 180 : 210;
  for (let i = 0; i < steps; i++) {
    const t0 = tm + i * stepMs, s = stepMs;
    M("fx", t0, t0 + s, F + (march * (i + 1)) / steps, "linear");
    M("fy", t0, t0 + s * 0.45, floor - 10, "rise"); M("fy", t0 + s * 0.45, t0 + s, floor, "fall");
    M("fsy", t0, t0 + s * 0.15, 1.06); M("fsy", t0 + s * 0.15, t0 + s * 0.85, 1, "inOut"); M("fsy", t0 + s * 0.85, t0 + s, 0.9, "fall");
    M("fsx", t0, t0 + s * 0.15, 0.95); M("fsx", t0 + s * 0.15, t0 + s * 0.85, 1, "inOut"); M("fsx", t0 + s * 0.85, t0 + s, 1.08, "fall");
    M("fr", t0, t0 + s * 0.5, upright + dir * (10 + (i % 2 ? 3 : -3)), "inOut");
    sound(t0 + s, "toss_walk", 0.85);
  }
  M("anger", tm, tm + steps * stepMs, 0.85, "linear");

  // 6. Pick up: it stops leaning toward the word, reaches a leaf out, the word twitches when caught, the leaf lifts it on
  //    an arc onto its head (the word turning upright to its seat) and draws back; the anger melts away.
  const tp = tm + steps * stepMs;
  M("fsy", tp, tp + 120, 1, "settle"); M("fsx", tp, tp + 120, 1, "settle");
  M("fr", tp, tp + 140, upright + 4 * dir, "inOut");
  M("arm", tp + 120, tp + 340, 1);
  beats.push(tp + 340, 0);
  sound(tp + 340, "toss_pickup");
  const wr0 = w.rest.r;
  // It twitches about the edge it lies on (lifted by as much as the turn needs, so no corner sinks into the floor).
  const ground = groundOf(world).ground;
  for (const [a, b, turn] of [[340, 400, 7], [400, 460, -5], [460, 520, 0]] as const) {
    MW("wr", tp + a, tp + b, wr0 + turn, "inOut");
    MW("wy", tp + a, tp + b, ground - extents(wr0 + turn).hy, "inOut");
  }
  const head = anchorOf(S, floor, start.seat, start.wordRadius);
  // Upright to its seat by the shorter way (an upside-down word turns over toward the flower).
  let seatTurn = start.seat + 360 * Math.round((wr0 - start.seat) / 360);
  if (Math.abs(wr0 - seatTurn) > 179) seatTurn = wr0 + (dir > 0 ? -180 : 180);
  const lift = 440, l0 = tp + 520, l1 = l0 + lift;
  MW("wx", l0, l1, head.x, "inOut");
  MW("wy", l0, l0 + lift * 0.5, Math.min(w.rest.y, head.y) - 22, "rise"); MW("wy", l0 + lift * 0.5, l1, head.y, "fall");
  MW("wr", l0, l1, seatTurn, "inOut");
  MW("free", l1, l1 + 1, 0, "linear");
  M("arm", l0 + lift * 0.7, l1 + 20, 0, "inOut");
  // Angry until it has the word back, then it melts in a beat as the word lands on its seat.
  M("anger", l1 - 60, l1 + 60, 0, "inOut");
  M("vein", l1 - 60, l1 + 40, 0);
  M("fsy", l1, l1 + 80, 0.92); M("fsy", l1 + 80, l1 + 240, 1, "settle");
  M("fsx", l1, l1 + 80, 1.06); M("fsx", l1 + 80, l1 + 240, 1, "settle");
  M("fr", l1, l1 + 140, upright, "settle");
  beats.push(l1, 0);
  sound(l1, "toss_seat");

  // 7. Home: calmer hops along the floor, the word riding on its head, then a hop or a leap up to the kept place.
  t = l1 + 240;
  const H = start.home;
  const high = H.y < floor - 30;
  const walkTo = high && Math.abs(H.x - S) > 60 ? H.x - Math.sign(H.x - S) * 60 : high ? S : H.x;
  const walk = walkTo - S;
  const homeSteps = Math.abs(walk) < 6 ? 0 : clamp(Math.round(Math.abs(walk) / 32), 1, 14);
  const homeMs = homeSteps > 9 ? 190 : 220;
  const back = Math.sign(H.x - S) || dir;
  for (let i = 0; i < homeSteps; i++) {
    const t0 = t + i * homeMs, s = homeMs;
    M("fx", t0, t0 + s, S + (walk * (i + 1)) / homeSteps, "linear");
    M("fy", t0, t0 + s * 0.45, floor - 7, "rise"); M("fy", t0 + s * 0.45, t0 + s, floor, "fall");
    M("fsy", t0, t0 + s * 0.15, 1.04); M("fsy", t0 + s * 0.15, t0 + s * 0.85, 1, "inOut"); M("fsy", t0 + s * 0.85, t0 + s, 0.93, "fall");
    M("fsx", t0, t0 + s * 0.15, 0.97); M("fsx", t0 + s * 0.15, t0 + s * 0.85, 1, "inOut"); M("fsx", t0 + s * 0.85, t0 + s, 1.05, "fall");
    M("fr", t0, t0 + s * 0.5, upright + back * 6, "inOut");
    sound(t0 + s, "toss_walk", 0.6);
  }
  t += homeSteps * homeMs;
  M("fr", t, t + 100, upright, "inOut");
  if (Math.abs(H.y - floor) > 1 || Math.abs(H.x - walkTo) > 1) {
    // A crouch, a jump on an arc that peaks a little above the place, a stretch going up and a squash landing.
    const peak = Math.min(H.y, floor) - (high ? 26 : 12);
    const up = Math.sqrt((2 * Math.max(4, floor - peak)) / TOSS.gravity) * 1000;
    const down = Math.sqrt((2 * Math.max(2, H.y - peak)) / TOSS.gravity) * 1000;
    M("fsy", t, t + 120, 0.84); M("fsx", t, t + 120, 1.12);
    const j = t + 120, land = j + up + down;
    M("fy", j, j + up, peak, "rise"); M("fy", j + up, land, H.y, "fall");
    M("fx", j, land, H.x, "linear");
    // Its shadow moves to the place's height with it, so it is right under the flower as it lands (and never jumps).
    M("ground", j, land, Math.min(H.y, floor), "inOut");
    M("fsy", j, j + 90, 1.12); M("fsy", j + 90, j + up, 1, "inOut"); M("fsy", j + up, land, 0.88, "fall");
    M("fsx", j, j + 90, 0.92); M("fsx", j + 90, j + up, 1, "inOut"); M("fsx", j + up, land, 1.08, "fall");
    M("fr", j, j + up * 0.6, upright + back * 5, "inOut"); M("fr", j + up * 0.6, land, upright, "inOut");
    t = land;
  }
  M("fsy", t, t + 240, 1, "settle"); M("fsx", t, t + 240, 1, "settle");
  M("fx", t, t + 1, H.x, "linear"); M("fy", t, t + 1, H.y, "linear");
  beats.push(t, 0);
  sound(t, "toss_home");
  const total = Math.ceil(Math.max(T.end(), WT.end(), t + 240));
  for (const name of names) T.key(name, total, name === "fx" ? H.x : name === "fy" || name === "ground" ? H.y : name === "fr" ? upright : name === "fsx" || name === "fsy" ? 1 : 0, "linear");

  // Rows: the flight as simulated (squash added for the flower), then the recovery sampled.
  const flowerRows: number[] = [];
  for (let i = 0; i < flower.rows.length; i += 4) {
    const rt = flower.rows[i];
    if (rt > tf) break;
    const s = squashAt(flower.impacts, rt);
    flowerRows.push(rt, flower.rows[i + 1] + s.dx, flower.rows[i + 2] + s.dy, flower.rows[i + 3], s.sx, s.sy);
  }
  const step = 1000 / TOSS.rowHz;
  for (let rt = tf + step; ; rt += step) {
    const at = Math.min(rt, total);
    flowerRows.push(at, T.at("fx", at), T.at("fy", at), T.at("fr", at), T.at("fsx", at), T.at("fsy", at));
    if (at >= total) break;
  }
  const wordRows: number[] = [];
  for (let i = 0; i < w.rows.length; i += 4) {
    const rt = w.rows[i];
    if (rt > tw) break;
    wordRows.push(rt, w.rows[i + 1], w.rows[i + 2], w.rows[i + 3], 1);
  }
  // The word's keys exactly at the handoff, so the frame it goes back on its spring it sits right on its seat.
  const wordTimes: number[] = [];
  for (let rt = tw + step; rt < total; rt += step) wordTimes.push(rt);
  wordTimes.push(l1, l1 + 1, total);
  wordTimes.sort((a, b) => a - b);
  for (const at of wordTimes) {
    if (at <= tw || (wordRows.length && at <= wordRows[wordRows.length - WORD_STRIDE])) continue;
    wordRows.push(at, WT.at("wx", at), WT.at("wy", at), WT.at("wr", at), WT.at("free", at) >= 0.999 ? 1 : 0);
  }
  const cueRows: number[] = [0, 0, 0, 0, 0, floor];
  for (let rt = tf; ; rt += step) {
    const at = Math.min(rt, total);
    cueRows.push(at, T.at("arm", at), T.at("anger", at), T.at("daze", at), T.at("vein", at), T.at("ground", at));
    if (at >= total) break;
  }
  const beatPairs: [number, number][] = [];
  for (let i = 0; i < beats.length; i += 2) beatPairs.push([beats[i], beats[i + 1]]);
  beatPairs.sort((a, b) => a[0] - b[0]);
  const soundRows: [number, number, number][] = [];
  for (let i = 0; i < sounds.length; i += SOUND_STRIDE) soundRows.push([sounds[i], sounds[i + 1], sounds[i + 2]]);
  soundRows.sort((a, b) => a[0] - b[0]);

  return {
    flower: flowerRows, word: wordRows, cues: cueRows, beats: beatPairs.flat(), sounds: soundRows.flat(), total,
    upright, restFlower: { t: tf, x: F, y: floor }, restWord: { t: tw, x: W, y: w.rest.y, r: w.rest.r }, handoff: l1,
    clashes: T.clashes + WT.clashes,
  };
}

// ---------------------------------------------------------------------------------------------------------- playback

/** Reads rows at time `t` (linear between rows) into `out` (stride - 1 values), starting the search at row `from`
 * (playback moves forward, so this is one or two steps a frame). Returns the row it found, for the next call. */
export function sampleRows(rows: ArrayLike<number>, stride: number, t: number, from: number, out: number[]): number {
  "worklet";
  const n = Math.floor(rows.length / stride);
  if (n === 0) return 0;
  let i = Math.min(Math.max(0, from), n - 1);
  while (i > 0 && rows[i * stride] > t) i--;
  while (i < n - 1 && rows[(i + 1) * stride] <= t) i++;
  const a = i * stride;
  if (i >= n - 1 || t <= rows[a]) {
    for (let c = 1; c < stride; c++) out[c - 1] = rows[a + c];
    return i;
  }
  const b = a + stride;
  const span = rows[b] - rows[a];
  const k = span > 0 ? (t - rows[a]) / span : 1;
  for (let c = 1; c < stride; c++) out[c - 1] = rows[a + c] + (rows[b + c] - rows[a + c]) * k;
  return i;
}
