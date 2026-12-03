// The four botanical symbols of the living rank badge as vector layers on a 48-unit grid. Pure data, no React: the
// badge renders it with react-native-svg (RankSymbol.tsx) and a Node script can render the same layers for review.
//
// Each layer is one moving part (poses.ts names them) with its own origin, so a leaf bows from where it joins the twig
// and a wreath half swings from the knot. Ornament grows step by step: an open ring round the twig, a ring with four
// points round the flower, a double ring and one gold knot round the wreath, a gold rim and ribbons for the medal,
// whose centre is the NatureCare emblem itself (the kit's AnimatedLogo, at rest, never redrawn).
import type { Palette, ThemeName } from "../../design/palettes.ts";
import type { RankSymbol } from "./rank.ts";

export type ColorRole =
  | "disc" | "ring" | "stem" | "leaf" | "leafDeep" | "leafLight" | "vein"
  | "petal" | "petalEdge" | "petalLight" | "center" | "glow" | "spark" | "water" | "waterLight"
  | "gold" | "goldDeep" | "ribbon" | "medalDisc" | "light";
export type Shape =
  | { kind: "path"; d: string; fill?: ColorRole; stroke?: ColorRole; width?: number; opacity?: number; dash?: string; dashOffset?: number }
  | { kind: "circle"; cx: number; cy: number; r: number; fill?: ColorRole; stroke?: ColorRole; width?: number; opacity?: number; dash?: string; dashOffset?: number }
  | { kind: "glow"; cx: number; cy: number; r: number; color: ColorRole };
export type Layer = {
  part: string;
  /** The point the part turns and scales about, in grid units. */
  origin: [number, number];
  shapes: Shape[];
  children?: Layer[];
  /** The left half of a symmetric pair: its pose is mirrored (x and rotation). */
  mirror?: boolean;
  /** The NatureCare emblem drawn by the kit (AnimatedLogo at rest): centre and size in grid units. */
  emblem?: { cx: number; cy: number; size: number };
};

// ---- geometry helpers ----
const r2 = (n: number) => Math.round(n * 100) / 100;
type Pt = [number, number];
const rot = ([x, y]: Pt, deg: number): Pt => {
  const a = (deg * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};
const at = (base: Pt, deg: number, pts: Pt[]) => pts.map((p) => { const q = rot(p, deg); return [r2(base[0] + q[0]), r2(base[1] + q[1])] as Pt; });

/** A leaf from its base (where it joins the stem) towards `deg`; `flip` turns the fuller side over. */
function leaf(base: Pt, len: number, width: number, deg: number, flip = false): string {
  const w = flip ? -width : width;
  const [b, c1, c2, tip, c3, c4] = at(base, deg, [[0, 0], [0.3 * len, -0.62 * w], [0.74 * len, -0.48 * w], [len, 0], [0.7 * len, 0.46 * w], [0.28 * len, 0.56 * w]]);
  return `M${b[0]} ${b[1]} C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${tip[0]} ${tip[1]} C${c3[0]} ${c3[1]} ${c4[0]} ${c4[1]} ${b[0]} ${b[1]} Z`;
}
function vein(base: Pt, len: number, width: number, deg: number, flip = false): string {
  const w = flip ? -width : width;
  const [b, c, e] = at(base, deg, [[0.08 * len, 0], [0.45 * len, -0.1 * w], [0.8 * len, -0.04 * w]]);
  return `M${b[0]} ${b[1]} Q${c[0]} ${c[1]} ${e[0]} ${e[1]}`;
}
/** A petal from the flower's centre outwards, pointing at `deg` (0 = up, clockwise). */
function petal(center: Pt, len: number, width: number, deg: number): string {
  const [s, c1, c2, tip, c3, c4] = at(center, deg, [[0, 0], [0.62 * width, -0.27 * len], [0.55 * width, -0.76 * len], [0, -len], [-0.55 * width, -0.76 * len], [-0.62 * width, -0.27 * len]]);
  return `M${s[0]} ${s[1]} C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${tip[0]} ${tip[1]} C${c3[0]} ${c3[1]} ${c4[0]} ${c4[1]} ${s[0]} ${s[1]} Z`;
}
function petalVein(center: Pt, len: number, deg: number): string {
  const [a, b] = at(center, deg, [[0, -0.3 * len], [0, -0.74 * len]]);
  return `M${a[0]} ${a[1]} L${b[0]} ${b[1]}`;
}
/** A four-point light. */
function star(cx: number, cy: number, size: number): string {
  const s = size, k = size * 0.26;
  return `M${r2(cx)} ${r2(cy - s)} L${r2(cx + k)} ${r2(cy - k)} L${r2(cx + s)} ${r2(cy)} L${r2(cx + k)} ${r2(cy + k)} L${r2(cx)} ${r2(cy + s)} L${r2(cx - k)} ${r2(cy + k)} L${r2(cx - s)} ${r2(cy)} L${r2(cx - k)} ${r2(cy - k)} Z`;
}
/** A point on a circle measured from the bottom (φ = 0) up the right side (`side` 1) or the left side (`side` -1). */
const onArc = (c: Pt, radius: number, phi: number, side = 1): Pt => {
  const a = (phi * Math.PI) / 180;
  return [r2(c[0] + side * radius * Math.sin(a)), r2(c[1] + radius * Math.cos(a))];
};
const arc = (c: Pt, radius: number, from: number, to: number, side = 1) => {
  const a = onArc(c, radius, from, side), b = onArc(c, radius, to, side);
  return `M${a[0]} ${a[1]} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} ${side > 0 ? 0 : 1} ${b[0]} ${b[1]}`;
};
/** One leaf pair of a wreath on its arc: the outer leaf leans out, the smaller inner one leans in. */
function wreathPair(c: Pt, radius: number, phi: number, len: number, width: number, side = 1): Shape[] {
  const outerBase = onArc(c, radius, phi, side), innerBase = onArc(c, radius, phi + 9, side);
  const face = (deg: number) => (side > 0 ? deg : 180 - deg);
  const outer = face(-phi + 24), inner = face(-phi - 34);
  return [
    { kind: "path", d: leaf(innerBase, len * 0.74, width * 0.8, inner, side > 0), fill: "leafDeep" },
    { kind: "path", d: leaf(outerBase, len, width, outer, side < 0), fill: "leaf" },
    { kind: "path", d: vein(outerBase, len, width, outer, side < 0), stroke: "vein", width: 0.5, opacity: 0.8 },
  ];
}

// ---- بداية: a twig with two leaves inside an open ring (the gap is where it grows from) ----
const TWIG_LEAF_R: Pt = [24.7, 25.4];
const TWIG_LEAF_L: Pt = [24.3, 31];
const twig: Layer[] = [
  { part: "ring", origin: [24, 24], shapes: [{ kind: "circle", cx: 24, cy: 24, r: 21, stroke: "ring", width: 0.9, dash: "116 16", dashOffset: 91 }] },
  { part: "stem", origin: [24, 41.2], shapes: [
    { kind: "path", d: "M19.4 41.7 Q24 40.1 28.6 41.7", stroke: "stem", width: 1, opacity: 0.5 },
    { kind: "path", d: "M24 41.2 C23.1 35 25.4 29.5 24.7 23.5 C24.3 19.8 24.6 16.4 25.3 13.4", stroke: "stem", width: 1.9 },
  ] },
  { part: "leafL", origin: TWIG_LEAF_L, shapes: [
    { kind: "path", d: leaf(TWIG_LEAF_L, 11, 5.4, -146, true), fill: "leafDeep" },
    { kind: "path", d: vein(TWIG_LEAF_L, 11, 5.4, -146, true), stroke: "vein", width: 0.6, opacity: 0.85 },
  ] },
  { part: "leafR", origin: TWIG_LEAF_R, shapes: [
    { kind: "path", d: leaf(TWIG_LEAF_R, 11.6, 5.6, -38), fill: "leaf" },
    { kind: "path", d: vein(TWIG_LEAF_R, 11.6, 5.6, -38), stroke: "vein", width: 0.6, opacity: 0.85 },
  ] },
  { part: "bud", origin: [25.3, 13.6], shapes: [{ kind: "path", d: leaf([25.3, 13.6], 5.4, 3.4, -74), fill: "leafLight" }] },
  { part: "drop", origin: [30.4, 19], shapes: [
    { kind: "path", d: "M30.4 15.2 C31.7 16.9 32.4 18 32.4 19.1 A2 2 0 1 1 28.4 19.1 C28.4 18 29.1 16.9 30.4 15.2 Z", fill: "water" },
    { kind: "circle", cx: 29.75, cy: 19.1, r: 0.5, fill: "waterLight" },
  ] },
];

// ---- متألقة: a five-petal flower on a short stem, a ring with four points ----
const FLOWER_C: Pt = [24, 19];
const petals = (center: Pt, len: number, width: number, edge: number, veinWidth: number) =>
  [0, 1, 2, 3, 4].map((i): Layer => ({ part: "p" + i, origin: center, shapes: [
    { kind: "path", d: petal(center, len, width, i * 72), fill: "petal", stroke: "petalEdge", width: edge },
    ...(veinWidth ? [{ kind: "path" as const, d: petalVein(center, len, i * 72), stroke: "petalLight" as const, width: veinWidth, opacity: 0.9 }] : []),
  ] }));
const flower: Layer[] = [
  { part: "ring", origin: [24, 24], shapes: [
    { kind: "circle", cx: 24, cy: 24, r: 21, stroke: "ring", width: 0.9 },
    ...[45, 135, 225, 315].map((deg): Shape => { const p = onArc([24, 24], 21, deg); return { kind: "circle", cx: p[0], cy: p[1], r: 1, fill: "petal" }; }),
  ] },
  { part: "base", origin: [24, 42], shapes: [
    { kind: "path", d: "M19.4 42.3 Q24 40.7 28.6 42.3", stroke: "stem", width: 1, opacity: 0.5 },
    { kind: "path", d: "M24 42 C24.5 37.5 23.5 33 24 26.5", stroke: "stem", width: 1.8 },
    { kind: "path", d: leaf([24.1, 36.4], 8.6, 4.4, -26), fill: "leaf" },
    { kind: "path", d: leaf([23.9, 39.2], 8, 4.2, -154, true), fill: "leafDeep" },
  ] },
  { part: "glow", origin: FLOWER_C, shapes: [{ kind: "glow", cx: FLOWER_C[0], cy: FLOWER_C[1], r: 13, color: "glow" }] },
  ...petals(FLOWER_C, 11.6, 7.4, 0.55, 0.8),
  { part: "center", origin: FLOWER_C, shapes: [
    { kind: "circle", cx: 24, cy: 19, r: 3.2, fill: "center" },
    { kind: "circle", cx: 23.1, cy: 18.1, r: 1.05, fill: "petalLight", opacity: 0.9 },
  ] },
  { part: "sparkA", origin: [36.6, 9.6], shapes: [{ kind: "path", d: star(36.6, 9.6, 3.2), fill: "spark" }] },
  { part: "sparkB", origin: [11.6, 13], shapes: [{ kind: "path", d: star(11.6, 13, 2.4), fill: "spark" }] },
];

// ---- محترفة: a laurel wreath with a small flower at its heart, a double ring and one gold knot ----
const WREATH_C: Pt = [24, 25];
const WREATH_PHI = [30, 58, 86, 114, 142];
const wreathHalf = (side: 1 | -1): Layer => ({ part: side > 0 ? "halfR" : "halfL", origin: [24, 39.6], mirror: side < 0,
  shapes: [{ kind: "path", d: arc(WREATH_C, 14.6, 8, 150, side), stroke: "stem", width: 1.1 }],
  children: WREATH_PHI.map((phi, k): Layer => ({ part: "l" + k, mirror: side < 0, origin: onArc(WREATH_C, 14.6, phi + 4, side),
    shapes: wreathPair(WREATH_C, 14.6, phi, 7.8, 3.8, side) })) });
const CREST_C: Pt = [24, 24.6];
const wreath: Layer[] = [
  { part: "ring", origin: [24, 24], shapes: [
    { kind: "circle", cx: 24, cy: 24, r: 21.4, stroke: "ring", width: 0.8 },
    { kind: "circle", cx: 24, cy: 24, r: 19.6, stroke: "ring", width: 0.45, opacity: 0.55 },
  ] },
  wreathHalf(1),
  wreathHalf(-1),
  { part: "crest", origin: CREST_C, shapes: [
    ...[0, 1, 2, 3, 4].map((i): Shape => ({ kind: "path", d: petal(CREST_C, 5.8, 3.9, i * 72), fill: "petal", stroke: "petalEdge", width: 0.4 })),
    { kind: "circle", cx: 24, cy: 24.6, r: 1.6, fill: "center" },
  ] },
  { part: "knot", origin: [24, 39.9], shapes: [
    { kind: "path", d: "M23.6 40.3 L22.1 43.4 M24.4 40.3 L25.9 43.4", stroke: "gold", width: 0.9 },
    { kind: "path", d: "M24 39.9 C25.6 38.3 27.7 38.7 27.3 40.4 C27 41.7 25.2 41.4 24 39.9 Z", fill: "gold" },
    { kind: "path", d: "M24 39.9 C22.4 38.3 20.3 38.7 20.7 40.4 C21 41.7 22.8 41.4 24 39.9 Z", fill: "gold" },
    { kind: "circle", cx: 24, cy: 39.95, r: 1.15, fill: "goldDeep" },
  ] },
];

// ---- سفيرة NatureCare: a medal, the NatureCare emblem inside a gold rim, a full wreath and two ribbons ----
const MEDAL_C: Pt = [24, 24.5];
const MEDAL_R = 18.6;
const segment = (part: string, from: number, to: number, phis: number[], side: 1 | -1): Layer => ({ part, origin: [24, 43], mirror: side < 0, shapes: [
  { kind: "path", d: arc(MEDAL_C, MEDAL_R, from, to, side), stroke: "stem", width: 1 },
  ...phis.flatMap((phi) => wreathPair(MEDAL_C, MEDAL_R, phi, 7, 3.5, side)),
] });
const LOWER = [26, 50, 74], UPPER = [98, 122, 146];
const RIM_C = 2 * Math.PI * 13.4;
const medal: Layer[] = [
  { part: "ribbon", origin: [24, 37], shapes: [
    { kind: "path", d: "M20.6 35.4 L17.4 45.6 L19.9 44.1 L21.9 46.2 L24 37 Z", fill: "ribbon", stroke: "gold", width: 0.5 },
    { kind: "path", d: "M27.4 35.4 L30.6 45.6 L28.1 44.1 L26.1 46.2 L24 37 Z", fill: "ribbon", stroke: "gold", width: 0.5 },
  ] },
  segment("segLR", 10, 88, LOWER, 1), segment("segUR", 86, 158, UPPER, 1),
  segment("segLL", 10, 88, LOWER, -1), segment("segUL", 86, 158, UPPER, -1),
  { part: "rim", origin: MEDAL_C, shapes: [
    { kind: "circle", cx: 24, cy: 24.5, r: 13.4, fill: "medalDisc", stroke: "gold", width: 1.7 },
    { kind: "circle", cx: 24, cy: 24.5, r: 11.75, stroke: "goldDeep", width: 0.5, opacity: 0.7 },
  ] },
  { part: "logo", origin: MEDAL_C, shapes: [], emblem: { cx: 24, cy: 24.5, size: 22 } },
  { part: "rimLight", origin: MEDAL_C, shapes: [{ kind: "circle", cx: 24, cy: 24.5, r: 13.4, stroke: "light", width: 1.9, dash: `10 ${r2(RIM_C - 10)}`, dashOffset: r2(RIM_C * 0.25) }] },
  { part: "glint", origin: [24, 8.3], shapes: [{ kind: "path", d: star(24, 8.3, 2.8), fill: "light" }] },
];

export const SYMBOL_ART: Record<RankSymbol, Layer[]> = { twig, flower, wreath, medal };

/** The little sprig drawn under «بداية»: 34 × 6 units, from the right edge (where Arabic starts). */
export const SPRIG = {
  width: 34, height: 6,
  shapes: [
    { kind: "path", d: "M33.4 3.4 Q20 5.6 4.5 3", stroke: "stem", width: 0.9 },
    { kind: "path", d: leaf([12.5, 4.1], 6.2, 3, -158, true), fill: "leaf" },
    { kind: "path", d: leaf([20.5, 4.6], 4.6, 2.4, -24), fill: "leafLight" },
  ] as Shape[],
};

// ---- colours: NatureCare's palette per theme, the logo's own greens and gold for the botanical parts ----
const IDENTITY = { leaf: "#5aa51e", leafDeep: "#3f8f1c", leafLight: "#a6dc4a", gold: "#d4aa5c", goldDeep: "#7a5516", cream: "#f7ecd3", forest: "#0a3a1f" };
export type RankTone = "hero" | "surface";
export type RankColors = Record<ColorRole, string> & { frameFill: string; frameBorder: string; text: string; subtitle: string; ornament: string; bubble: string; bubbleInk: string };

export const alpha = (hex: string, a: number) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

/** Petals take the theme's accent (gold in NatureCare, pink in «وردي وسماوي»); grey or graphite accents fall back to
 * the logo's gold, which never reads as a flower. */
function bloom(p: Palette, theme: ThemeName): [string, string] {
  if (theme === "cerulean" || theme === "aubergine") return [IDENTITY.gold, IDENTITY.cream];
  if (theme === "night") return [p.gold, p.goldInk];
  return [p.gold, p.goldSoft];
}

export function rankColors(p: Palette, theme: ThemeName, tone: RankTone, symbol: RankSymbol = "twig"): RankColors {
  const night = theme === "night";
  const hero = tone === "hero";
  const [petalColor, petalLight] = bloom(p, theme);
  // Medal gold: the theme's gold where it is a gold, the logo's gold elsewhere (pink, graphite and grey accents).
  const gold = night ? p.gold : theme === "moss" || theme === "violet" ? IDENTITY.gold : theme === "nature" ? p.gold : IDENTITY.gold;
  const base = hero ? p.onHero : p.brand;
  const ornament = symbol === "twig" ? alpha(base, hero ? 0.3 : 0.28) : symbol === "flower" ? alpha(petalColor, hero ? 0.75 : 0.85)
    : symbol === "wreath" ? alpha(gold, 0.8) : gold;
  return {
    disc: hero ? alpha(p.onHero, 0.1) : alpha(night ? p.brandSoft : p.brandSoft, night ? 0.9 : 0.75),
    ring: hero ? alpha(p.onHero, 0.42) : alpha(p.brand, night ? 0.5 : 0.38),
    stem: hero ? p.heroMuted : night ? p.brand : p.brand,
    leaf: hero || night ? "#7cc234" : IDENTITY.leaf,
    leafDeep: hero || night ? IDENTITY.leaf : IDENTITY.leafDeep,
    leafLight: IDENTITY.leafLight,
    vein: "rgba(255,255,255,0.72)",
    petal: petalColor,
    petalEdge: hero ? alpha("#08341d", 0.35) : alpha(night ? "#000000" : p.goldInk, night ? 0.35 : 0.42),
    petalLight,
    center: hero ? IDENTITY.goldDeep : night ? p.goldSoft : p.goldInk,
    glow: alpha(night || hero ? p.gold : petalLight, 0.9),
    spark: hero || night ? "#fffaf0" : gold,
    water: hero || night ? "#bfe3f2" : alpha(p.info, 0.8),
    waterLight: "#ffffff",
    gold,
    goldDeep: night ? "#9c7a36" : IDENTITY.goldDeep,
    ribbon: hero ? "#2f8a55" : night ? "#2f8a55" : p.success,
    medalDisc: IDENTITY.forest,
    light: "#ffffff",
    frameFill: hero ? alpha(p.onHero, 0.08) : night ? alpha(p.brandSoft, 0.55) : alpha(p.brandSoft, 0.45),
    frameBorder: ornament,
    text: hero ? p.onHero : p.ink,
    subtitle: hero ? p.heroMuted : p.inkSoft,
    ornament,
    bubble: hero ? gold : p.brand,
    bubbleInk: hero ? "#14301f" : p.onBrand,
  };
}
