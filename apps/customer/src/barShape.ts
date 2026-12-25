// The bottom bar's geometry (docs/customer-identity.ar.md, «الشريط السفلي»): one white capsule whose upper edge dips under
// a round button and holds it. One number moves both, the x of the button's centre, so the hollow and the button can never
// part. Pure functions (worklets), measured by tests/bar-shape.test.ts. x runs from the left of the capsule, as layout does.

export const TABS_IN_BAR = 5;
/** Free on each side of the capsule, and under it when the phone has no bar of its own there. */
const SIDE = 12, FOOT = 12;
const WIDEST = 398, TALLEST = 60;

export type BarSize = {
  w: number; h: number;
  /** The button: its diameter, the height of its centre, and the row the other icons stand on. */
  d: number; cy: number; by: number;
  /** The tab cells' first x and their width. */
  pad: number; cell: number;
};
const between = (a: number, v: number, b: number) => { "worklet"; return Math.max(a, Math.min(b, v)); };

export function barSize(window: number): BarSize {
  const w = Math.max(264, Math.min(WIDEST, window - 2 * SIDE)), pad = w * 0.04, cell = (w - 2 * pad) / TABS_IN_BAR;
  const h = between(52, w * 0.154, TALLEST), d = between(34, cell * 0.6, 46), cy = d * 0.17;
  return { w, h, d, cy, by: cy + d * 0.43, pad, cell };
}

/** The first tab stands at the right. */
export const centresOf = (s: BarSize) => Array.from({ length: TABS_IN_BAR }, (_, i) => s.w - s.pad - s.cell * (i + 0.5));

/** Under the capsule: the phone's own bar, or a small margin. */
export const barFoot = (inset: number) => Math.max(FOOT, inset);
/** What a scrolling page leaves free at its end: the margin, the tallest capsule, what the button rises above it (a third of
 *  its diameter), and air. The one place this is counted. */
export const underBar = (inset: number) => barFoot(inset) + TALLEST + 16 + 16;

const smooth = (t: number) => { "worklet"; const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/** The free ring round the button, and the radius of the shoulder that leads the flat edge into it: wide along the bar,
 *  tighter where the first and last tab leave it only the capsule's own round end. */
const GAP = 3.5, SHOULDER = 0.52, SHOULDER_END = 0.22;

/** One side of the hollow, seen from the end of the capsule nearest to it (`room` is the button's distance from that end).
 *  Every piece is a true arc and each leaves the last on its tangent, so there is no corner anywhere: the shoulder's centre
 *  is where two offsets meet, `f` inside the capsule and `f` outside the ring round the button. */
export function shoulder(room: number, s: BarSize) {
  "worklet";
  const r = s.h / 2, n = s.d / 2 + GAP, wide = s.d * SHOULDER, tight = s.d * SHOULDER_END;
  const f = tight + (wide - tight) * smooth((room - s.pad - s.cell / 2) / (s.cell * 0.9));
  let cx = room - Math.sqrt((n + f) ** 2 - (f - s.cy) ** 2), cy = f;
  const flat = cx >= r;
  if (!flat) {
    // On the round end: the crossing of the two circles that is above the button's outer side.
    const dx = room - r, dy = s.cy - r, far = Math.sqrt(dx * dx + dy * dy), in1 = r - f;
    const a = (in1 * in1 - (n + f) ** 2 + far * far) / (2 * far), up = Math.sqrt(Math.max(0, in1 * in1 - a * a));
    cx = r + (a * dx + up * dy) / far; cy = r + (a * dy - up * dx) / far;
  }
  const out = r / (r - f), into = n / (n + f);
  return { f, n, flat, cx, cy,
    /** Where it leaves the capsule's edge, and where it meets the ring. */
    x1: flat ? cx : r + (cx - r) * out, y1: flat ? 0 : r + (cy - r) * out, x2: room + (cx - room) * into, y2: s.cy + (cy - s.cy) * into };
}

const at = (v: number) => { "worklet"; return Math.round(v * 100) / 100; };

/** The capsule's outline: a real hollow, so whatever is behind the bar is seen in it. */
export function barPath(x: number, s: BarSize) {
  "worklet";
  const { w, h } = s, r = h / 2, a = shoulder(x, s), b = shoulder(w - x, s);
  const arc = (radius: number, sweep: 0 | 1, px: number, py: number) => `A${at(radius)} ${at(radius)} 0 0 ${sweep} ${at(px)} ${at(py)}`;
  return `M0 ${at(r)}${a.flat ? `${arc(r, 1, r, 0)}H${at(a.x1)}` : arc(r, 1, a.x1, a.y1)}${arc(a.f, 1, a.x2, a.y2)}${arc(a.n, 0, w - b.x2, b.y2)}`
    + `${arc(b.f, 1, w - b.x1, b.y1)}${b.flat ? `H${at(w - r)}` : ""}${arc(r, 1, w, r)}${arc(r, 1, w - r, h)}H${at(r)}${arc(r, 1, 0, r)}Z`;
}

/** A dark icon on the row, by its distance from the button: gone before the ring would cut it, whole once it has passed. */
export const restSeen = (dist: number, d: number) => { "worklet"; return smooth((dist - d * 0.48) / (d * 0.36)); };
/** The light icon inside the button, for the tab chosen and the one just left only. It lives inside the button's own circle,
 *  so it is uncovered and covered by its edge; it is gone before the dark one is there. */
export const litSeen = (dist: number, d: number) => { "worklet"; return smooth((d * 0.48 - dist) / (d * 0.3)); };
/** How far an icon has risen from the row to the button's centre, in its own column. */
export const lifted = (dist: number, d: number) => { "worklet"; return 1 - smooth(dist / (d * 0.7)); };

/** One move of the button: from where it is, with the speed it has, to its place, arriving at rest. From rest it gathers
 *  speed at once without a jerk, is half way in a third of its time and spends the rest landing: the pace measured in the
 *  owner's reference film, without its swing past the tab. A tap in the middle bends the way instead of restarting it. */
export type Move = { from: number; to: number; /** Its speed at the start, over the whole move. */ v: number };
const EARLY = 1.6;
export const placeAt = (m: Move, t: number) => { "worklet"; const q = 1 - t, u = 1 - Math.pow(q, EARLY); return m.from + (m.to - m.from) * u * u * (3 - 2 * u) + m.v * t * q * q; };
export const speedAt = (m: Move, t: number) => { "worklet"; const q = 1 - t, u = 1 - Math.pow(q, EARLY); return (m.to - m.from) * 6 * u * (1 - u) * EARLY * Math.pow(q, EARLY - 1) + m.v * q * (1 - 3 * t); };
/** The next move from a move under way. The carried speed is held under what would carry the button past its place. */
export function turn(m: Move, t: number, to: number): Move {
  const from = placeAt(m, t), way = to - from, v = speedAt(m, t);
  return { from, to, v: v * way > 0 ? Math.sign(v) * Math.min(Math.abs(v), 1.5 * Math.abs(way)) : Math.sign(v) * Math.min(Math.abs(v), 90) };
}
/** A neighbour is reached in 280 ms, the far end in 316. */
export const moveTime = (way: number, s: BarSize) => 268 + 12 * Math.min(4, Math.abs(way) / s.cell);
