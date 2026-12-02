// Vector geometry of a garden plant as a function of one number, `life` (see garden.ts: 0..BLOOM_AT grows the
// plant to a full bud, BLOOM_AT..1 opens the flower). Every function is a worklet, so the same code draws a static
// plant on the JS thread and animates the growing one on the UI thread through useAnimatedProps, with no React
// render per frame. Local units: the plant stands on (0, 0) and grows towards negative y; `Origin` maps them to the
// canvas.

export type Species = "daisy" | "blossom" | "tulip" | "crown";
export type LeafSpec = { h: number; side: 1 | -1; start: number; len: number; ang: number };
export type PlantForm = { height: number; curve: number; bend: number; species: Species; flower: number; leaves: LeafSpec[] };
export type Origin = { x: number; y: number; s: number };

const LEAVES: LeafSpec[] = [
  { h: 0.06, side: 1, start: 0.02, len: 8, ang: 72 },
  { h: 0.06, side: -1, start: 0.025, len: 8, ang: 72 },
  { h: 0.24, side: 1, start: 0.16, len: 28, ang: 60 },
  { h: 0.34, side: -1, start: 0.21, len: 30, ang: 56 },
  { h: 0.47, side: 1, start: 0.27, len: 27, ang: 52 },
  { h: 0.58, side: -1, start: 0.33, len: 24, ang: 48 },
  { h: 0.69, side: 1, start: 0.38, len: 19, ang: 44 },
  { h: 0.78, side: -1, start: 0.43, len: 15, ang: 40 },
];
const SPECIES: Species[] = ["daisy", "blossom", "tulip"];

/** A plant's form: deterministic per tier position, so the garden looks planted by hand yet never changes. */
export function plantForm(index: number, count: number): PlantForm {
  const top = count > 1 && index === count - 1;
  const flip = index % 2 === 0 ? 1 : -1;
  const heights = [0.72, 0.78, 0.75, 0.8, 0.76];
  return {
    height: (top ? 0.84 : heights[index % heights.length]) * 100,
    curve: flip * (4 + (index % 3)),
    bend: flip * -2,
    species: top ? "crown" : SPECIES[index % SPECIES.length],
    flower: top ? 1.9 : 1.65,
    leaves: LEAVES.map((leaf, i) => ({ ...leaf, side: (leaf.side * flip) as 1 | -1,
      len: leaf.len * [1, 0.9, 1.08, 0.95][(i + index) % 4], ang: leaf.ang + [0, 5, -4, 3][(i + index * 3) % 4] })),
  };
}

const clamp = (n: number) => {
  "worklet";
  return n < 0 ? 0 : n > 1 ? 1 : n;
};
const easeOut = (u: number) => {
  "worklet";
  return 1 - (1 - u) * (1 - u) * (1 - u);
};
const smooth = (u: number) => {
  "worklet";
  return u * u * (3 - 2 * u);
};
const r1 = (n: number) => {
  "worklet";
  return Math.round(n * 10) / 10;
};
const P = (o: Origin, x: number, y: number) => {
  "worklet";
  return `${r1(o.x + x * o.s)} ${r1(o.y + y * o.s)}`;
};

/** Stem height and its curve for a life and a lean (a sway or a droop, in local units). */
export type Stem = { H: number; tx: number; cx: number; cy: number };
/** Computed once per frame (a derived value) and handed to every shape below. */
export function stem(life: number, lean: number, form: PlantForm): Stem {
  "worklet";
  // The tip stays just above the newest leaf, so the stem never runs ahead as a bare stick.
  const H = life <= 0 ? 0 : form.height * Math.min(1, 0.06 * clamp(life / 0.02) + 1.8 * life);
  const k = H / 100;
  const tx = (form.bend + lean) * k;
  return { H, tx, cx: tx * 0.25 + form.curve * k, cy: -H * 0.55 };
}
function onStem(H: number, tx: number, cx: number, cy: number, h: number) {
  "worklet";
  const t = H > 0 ? clamp(h / H) : 0;
  const a = 2 * (1 - t) * t;
  return { x: a * cx + t * t * tx, y: a * cy - t * t * H, dx: 2 * (1 - t) * cx + 2 * t * (tx - cx), dy: 2 * (1 - t) * cy + 2 * t * (-H - cy) };
}

export function stemPath(s: Stem, o: Origin) {
  "worklet";
  if (s.H < 0.5) return `M${P(o, 0, 0)}`;
  return `M${P(o, 0, 0)} Q${P(o, s.cx, s.cy)} ${P(o, s.tx, -s.H)}`;
}
export const stemWidth = (life: number) => {
  "worklet";
  return 1.4 + 1.6 * smooth(clamp(life / 0.7));
};

/** Leaves on one side (1 or -1), each unfolding from its base on the stem; `veins` draws their midribs instead. */
export function leavesPath(life: number, s: Stem, form: PlantForm, o: Origin, side: 1 | -1, veins = false) {
  "worklet";
  let d = "";
  for (let i = 0; i < form.leaves.length; i++) {
    const leaf = form.leaves[i];
    if (leaf.side !== side) continue;
    const h = leaf.h * form.height;
    const u = s.H >= h ? easeOut(clamp((life - leaf.start) / 0.1)) : 0;
    if (u <= 0.01) continue;
    const b = onStem(s.H, s.tx, s.cx, s.cy, h);
    const L = leaf.len * u * (form.height / 100 + 0.1);
    // Folded against the stem at first, then opening out to its angle, tip bowing a little under its own weight.
    const theta = (side * (8 + (leaf.ang - 8) * u) * Math.PI) / 180 + Math.atan2(b.dx, -b.dy) * 0.6;
    const dx = Math.sin(theta), dy = -Math.cos(theta), nx = -dy, ny = dx;
    const tipX = b.x + dx * L, tipY = b.y + dy * L + L * 0.06 * u;
    const mx = b.x + dx * L * 0.5, my = b.y + dy * L * 0.5;
    const w = L * (leaf.len < 10 ? 0.42 : 0.34);
    if (veins) d += `M${P(o, b.x + dx * L * 0.12, b.y + dy * L * 0.12)} Q${P(o, mx + nx * w * 0.12, my + ny * w * 0.12)} ${P(o, b.x + dx * L * 0.82, b.y + dy * L * 0.82 + L * 0.05 * u)}`;
    else d += `M${P(o, b.x, b.y)} Q${P(o, mx + nx * w, my + ny * w)} ${P(o, tipX, tipY)} Q${P(o, mx - nx * w, my - ny * w)} ${P(o, b.x, b.y)}Z`;
  }
  return d || `M${P(o, 0, 0)}`;
}

/** The bud is drawn smaller than the flower it opens into. */
const BUD = 0.62;
const budSize = (life: number) => {
  "worklet";
  return smooth(clamp((life - 0.44) / 0.36));
};
const bloomOf = (life: number) => {
  "worklet";
  return smooth(clamp((life - 0.8) / 0.2));
};
export const bloomAmount = bloomOf;

/** The bud (green, with sepals); `inner` draws the petal colour showing through its tip as it swells. */
export function budPath(life: number, s: Stem, form: PlantForm, o: Origin, inner = false) {
  "worklet";
  const b = budSize(life);
  if (b <= 0.01) return `M${P(o, 0, 0)}`;
  const r = (2 + 4.6 * b) * form.flower * BUD, x = s.tx, y = -s.H;
  if (inner) {
    const w = r * 0.5;
    return `M${P(o, x, y - r * 1.1)} C${P(o, x + w, y - r * 1.2)} ${P(o, x + w * 0.6, y - r * 2)} ${P(o, x, y - r * 2.3)} C${P(o, x - w * 0.6, y - r * 2)} ${P(o, x - w, y - r * 1.2)} ${P(o, x, y - r * 1.1)}Z`;
  }
  const sep = r * 1.15;
  return `M${P(o, x, y + 0.5)} C${P(o, x + r * 1.1, y - r * 0.3)} ${P(o, x + r * 0.75, y - r * 1.75)} ${P(o, x, y - r * 2.3)} C${P(o, x - r * 0.75, y - r * 1.75)} ${P(o, x - r * 1.1, y - r * 0.3)} ${P(o, x, y + 0.5)}Z` +
    `M${P(o, x, y)} Q${P(o, x + sep * 0.9, y - sep * 0.05)} ${P(o, x + sep, y - sep * 0.75)} Q${P(o, x + sep * 0.3, y - sep * 0.4)} ${P(o, x, y)}Z` +
    `M${P(o, x, y)} Q${P(o, x - sep * 0.9, y - sep * 0.05)} ${P(o, x - sep, y - sep * 0.75)} Q${P(o, x - sep * 0.3, y - sep * 0.4)} ${P(o, x, y)}Z`;
}
export const budOpacity = (life: number) => {
  "worklet";
  return clamp((life - 0.44) / 0.04) * (1 - clamp(bloomOf(life) * 1.8));
};

/** Where the flower (or the swelling bud) sits, in canvas coordinates. */
export function flowerCenter(life: number, s: Stem, form: PlantForm, o: Origin) {
  "worklet";
  const r = (2 + 4.6 * Math.max(budSize(life), 0.4)) * form.flower * BUD;
  // The bud's middle while it swells, sliding to the flower's heart as it opens.
  const bud = -s.H - r * 1.15, heart = -s.H - (form.species === "tulip" ? 0 : 1.5 * form.flower);
  const y = bud + (heart - bud) * bloomOf(life);
  return { x: o.x + s.tx * o.s, y: o.y + y * o.s, r: r * o.s };
}

type Layer = { n: number; len: number; w: number; r0: number; turn: number; spread?: number[] };
function layerOf(species: Species, layer: 0 | 1): Layer | null {
  "worklet";
  if (species === "daisy") return layer === 0 ? { n: 14, len: 10, w: 2.5, r0: 2.6, turn: 0 } : { n: 14, len: 6.5, w: 2.1, r0: 2.2, turn: Math.PI / 14 };
  if (species === "blossom") return layer === 0 ? { n: 5, len: 10.5, w: 7.2, r0: 0.6, turn: 0 } : { n: 5, len: 6, w: 4.2, r0: 0.4, turn: Math.PI / 5 };
  if (species === "tulip") return layer === 0 ? { n: 2, len: 13, w: 4.2, r0: 0, turn: 0, spread: [-0.52, 0.52] } : { n: 1, len: 12.5, w: 4.6, r0: 0, turn: 0, spread: [0] };
  return layer === 0 ? { n: 14, len: 12.5, w: 3.1, r0: 3.4, turn: 0 } : { n: 14, len: 8, w: 2.6, r0: 3, turn: Math.PI / 14 };
}

/** Petals of one layer (0 behind, 1 in front), folded upward inside the bud and opening out with the bloom. */
export function petalsPath(life: number, s: Stem, form: PlantForm, o: Origin, layer: 0 | 1) {
  "worklet";
  const bl = bloomOf(life);
  const spec = layerOf(form.species, layer);
  if (!spec || bl <= 0.01) return `M${P(o, 0, 0)}`;
  const c = flowerCenter(life, s, form, o);
  const fx = (c.x - o.x) / o.s, fy = (c.y - o.y) / o.s;
  const open = easeOut(bl), k = form.flower;
  let d = "";
  for (let i = 0; i < spec.n; i++) {
    const final = spec.spread ? -Math.PI / 2 + spec.spread[i] : (2 * Math.PI * i) / spec.n + spec.turn - Math.PI / 2;
    let off = final + Math.PI / 2;
    off = Math.atan2(Math.sin(off), Math.cos(off));
    const closed = -Math.PI / 2 + off * 0.16;
    const a = closed + (final - closed) * open;
    const dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
    const len = spec.len * k * (0.5 + 0.5 * open), w = spec.w * k * (0.55 + 0.45 * open), r0 = spec.r0 * k * open;
    const bx = fx + dx * r0, by = fy + dy * r0;
    const tx = fx + dx * (r0 + len), ty = fy + dy * (r0 + len);
    const mx = fx + dx * (r0 + len * 0.55), my = fy + dy * (r0 + len * 0.55);
    if (form.species === "tulip")
      d += `M${P(o, bx, by + 2 * k)} C${P(o, mx + nx * w * 1.3, my + ny * w * 1.3 + 2 * k)} ${P(o, tx + nx * w * 0.6, ty + ny * w * 0.6)} ${P(o, tx, ty)} C${P(o, tx - nx * w * 0.6, ty - ny * w * 0.6)} ${P(o, mx - nx * w * 1.3, my - ny * w * 1.3 + 2 * k)} ${P(o, bx, by + 2 * k)}Z`;
    else d += `M${P(o, bx, by)} Q${P(o, mx + nx * w, my + ny * w)} ${P(o, tx, ty)} Q${P(o, mx - nx * w, my - ny * w)} ${P(o, bx, by)}Z`;
  }
  return d;
}
export const petalsOpacity = (life: number) => {
  "worklet";
  return clamp(bloomOf(life) * 3);
};
export const centerRadius = (life: number, form: PlantForm, o: Origin) => {
  "worklet";
  const r = form.species === "tulip" ? 0 : form.species === "crown" ? 4.4 : form.species === "blossom" ? 2.6 : 3.6;
  return r * form.flower * o.s * easeOut(bloomOf(life));
};
/** The seed in the soil: visible until the sprout has taken over. */
export const seedOpacity = (life: number) => {
  "worklet";
  return 1 - clamp((life - 0.04) / 0.08);
};

/** Eight grains of gold pollen as one path of small circles, `t` running 0..1 on linear time: they fly out on an
 * ease-out distance and fall under gravity computed on linear time, so the fall accelerates as it should. */
export const POLLEN = 8;
export function pollenPath(t: number, cx: number, cy: number, s: number) {
  "worklet";
  if (t <= 0 || t >= 1) return "M0 0";
  const e = 1 - (1 - t) * (1 - t);
  let d = "";
  for (let i = 0; i < POLLEN; i++) {
    const a = -Math.PI / 2 + (i / (POLLEN - 1) - 0.5) * 2.8 + ((i * 37) % 7) * 0.03;
    const reach = (22 + ((i * 7) % 11) * 1.9) * s;
    const r = (1.7 + (i % 3) * 0.55) * s * (1 - 0.4 * t);
    const x = cx + Math.cos(a) * reach * e, y = cy + Math.sin(a) * reach * e + 14 * t * t * s;
    d += `M${r1(x - r)} ${r1(y)}a${r1(r)} ${r1(r)} 0 1 0 ${r1(2 * r)} 0a${r1(r)} ${r1(r)} 0 1 0 ${r1(-2 * r)} 0`;
  }
  return d;
}
/** Pollen fades in once it has left the flower's heart, then out. */
export const pollenOpacity = (t: number) => {
  "worklet";
  return t <= 0.08 || t >= 1 ? 0 : t < 0.2 ? (t - 0.08) / 0.12 : 1 - (t - 0.2) / 0.8;
};
