// The motion of the living rank badge as poses: for one symbol, one scene and one part, where that part is at scene
// progress `p` (0..1). Every function is a worklet, so the badge computes its frames on the UI thread through
// useAnimatedStyle and React never renders per frame; the same functions run in Node for the tests.
//
// A pose is opacity `o`, translation `x`/`y` in units of the 48-unit drawing grid (rankArt.ts), scale `s`, rotation
// `r` in degrees about the part's own origin, and `d` (0..1) for a line that draws itself or a light that travels.
// Every scene ends exactly on the rest pose of every part, so a scene can be cut short at any frame (a touch) or skipped
// (reduced motion) and the badge is the same complete badge. Directional motion follows the Arabic reading order: it
// starts on the right and travels left; circular motion runs counter-clockwise (the mirror of a left-to-right design).
import type { RankSymbol } from "./rank.ts";
import type { SceneId } from "./scenes.ts";

export type Pose = { o: number; x: number; y: number; s: number; r: number; d: number };
export type TitlePose = { o: number; y: number; s: number; d: number };

export const PARTS = {
  twig: ["whole", "ring", "stem", "leafL", "leafR", "bud", "drop", "sprig"],
  flower: ["whole", "ring", "base", "glow", "p0", "p1", "p2", "p3", "p4", "center", "sparkA", "sparkB", "shine"],
  wreath: ["whole", "ring", "halfR", "halfL", "l0", "l1", "l2", "l3", "l4", "knot", "crest", "shine"],
  medal: ["whole", "ribbon", "rim", "segUR", "segLR", "segUL", "segLL", "logo", "glint", "rimLight", "shine"],
} as const satisfies Record<RankSymbol, readonly string[]>;
export type PartId = (typeof PARTS)[RankSymbol][number];

/** The parts that are always there: no scene starts from an empty disc. The ring and the symbol's core stay at rest
 * through every scene and only the motif moves; the motif starts from nothing, so a badge can wait on its core alone
 * before its scene (RankBadge) and the scene picks up from that frame. */
export const CORE = {
  twig: ["whole", "ring", "stem"],
  flower: ["whole", "ring", "base", "center"],
  wreath: ["whole", "ring", "halfR", "halfL", "knot"],
  medal: ["whole", "rim", "logo"],
} as const satisfies Record<RankSymbol, readonly string[]>;
export function isCore(symbol: RankSymbol, part: string): boolean {
  "worklet";
  if (part === "whole" || part === "ring") return true;
  if (symbol === "twig") return part === "stem";
  if (symbol === "flower") return part === "base" || part === "center";
  if (symbol === "wreath") return part === "halfR" || part === "halfL" || part === "knot";
  return part === "rim" || part === "logo";
}

export const REST: Pose = { o: 1, x: 0, y: 0, s: 1, r: 0, d: 1 };
const HIDDEN: Pose = { o: 0, x: 0, y: 0, s: 1, r: 0, d: 1 };
/** Lights, the drop and the glow only exist while something happens; every other part is there at rest. */
export function restOf(part: string): Pose {
  "worklet";
  return part === "drop" || part === "glow" || part === "sparkA" || part === "sparkB" || part === "shine" || part === "glint" || part === "rimLight" ? HIDDEN : REST;
}

// ---- curves (pure numbers, so the same code runs on the UI thread and in Node) ----
const clamp01 = (n: number) => {
  "worklet";
  return n < 0 ? 0 : n > 1 ? 1 : n;
};
/** Local progress of a segment [a, b] of the scene. */
const seg = (p: number, a: number, b: number) => {
  "worklet";
  return clamp01((p - a) / (b - a));
};
/** Strong ease-out for arrivals (cubic). */
const eo = (u: number) => {
  "worklet";
  const v = 1 - clamp01(u);
  return 1 - v * v * v;
};
/** Ease-in-out for things that move while on screen. */
const eio = (u: number) => {
  "worklet";
  const v = clamp01(u);
  return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
};
/** There and back once (0 → 1 → 0). */
const bell = (u: number) => {
  "worklet";
  return Math.sin(Math.PI * clamp01(u));
};
const mix = (a: number, b: number, u: number) => {
  "worklet";
  return a + (b - a) * u;
};
const P = (o = 1, x = 0, y = 0, s = 1, r = 0, d = 1): Pose => {
  "worklet";
  return { o, x, y, s, r, d };
};
/** Order of the five petals: from the top, counter-clockwise (p0 top, p4 upper left, … p1 upper right). */
const petalIndex = (part: string) => {
  "worklet";
  return part === "p0" ? 0 : part === "p4" ? 1 : part === "p3" ? 2 : part === "p2" ? 3 : part === "p1" ? 4 : -1;
};
const leafIndex = (part: string) => {
  "worklet";
  return part === "l0" ? 0 : part === "l1" ? 1 : part === "l2" ? 2 : part === "l3" ? 3 : part === "l4" ? 4 : -1;
};
/** The k-th beat of a five-part wave, in steps: the gaps shrink (1, 0.87, 0.73, 0.6), so a group opens like one
 * organic gesture rather than a metronome (the flower's; the wreath keeps an even beat on purpose). */
const wave = (k: number, step: number) => {
  "worklet";
  return step * (k <= 0 ? 0 : k === 1 ? 1 : k === 2 ? 1.87 : k === 3 ? 2.6 : 3.2);
};
/** A light that travels once: position in `d`, there-and-back opacity. Hidden outside its window. */
const travel = (p: number, a: number, b: number, peak = 0.9) => {
  "worklet";
  const u = seg(p, a, b);
  return P(peak * bell(u), 0, 0, 1, 0, u);
};

// ---- each rank's motion signature, told by tempo and easing (durations in scenes.ts) ----
// - بداية, the twig: light and quick (≈0.7 s), always upward, asymmetric (the right leaf leads), a gentle overshoot.
// - متألقة, the flower: always radial (from the heart and about it), soft (sine in and out), ≈0.9 s.
// - محترفة, the wreath: always symmetric, metronomic (one even beat), measured, never past rest.
// - سفيرة NatureCare, the medal: slow and weighty (a strong ease-out, ≈1.1 s), the emblem first, the light always runs
//   once round the rim.

/** The twig's gentle overshoot (a soft back-out: about 4% past, then home). */
const pop = (u: number) => {
  "worklet";
  const v = clamp01(u) - 1;
  return 1 + 2 * v * v * v + v * v;
};
/** The twig's flutter: from `amp` degrees through rest to a small swing past it, then home. */
const sway = (u: number, amp: number) => {
  "worklet";
  const v = clamp01(u);
  return amp * (1 - v) * (1 - v) * Math.cos(1.6 * Math.PI * v);
};
/** The flower's softness: sine in and out. */
const soft = (u: number) => {
  "worklet";
  return 0.5 - 0.5 * Math.cos(Math.PI * clamp01(u));
};
/** The wreath's measure: a plain quadratic ease-out, never past its mark. */
const even = (u: number) => {
  "worklet";
  const v = 1 - clamp01(u);
  return 1 - v * v;
};
/** The medal's weight: a strong (quintic) ease-out. */
const heavy = (u: number) => {
  "worklet";
  const v = 1 - clamp01(u);
  return 1 - v * v * v * v * v;
};
/** The light round the medal's rim: once, all the way round, counter-clockwise from `from` degrees. */
const circuit = (p: number, a: number, b: number, from = -30) => {
  "worklet";
  const u = seg(p, a, b);
  return P(0.95 * bell(u), 0, 0, 1, mix(from, from - 300, eio(u)), u);
};

// ---- بداية: growth, a twig with two leaves ----
function twigPose(scene: string, part: string, p: number): Pose {
  "worklet";
  if (scene === "firstLeaf") {
    // «أول ورقة»: the leaves grow out of the stem one after the other, the right one first, each lifting from a droop
    // with a gentle overshoot; the bud rises at the tip; the sprig draws itself under the name.
    if (part === "leafR") { const u = seg(p, 0.06, 0.48); return P(seg(p, 0.06, 0.16), 0, mix(2, 0, eo(u)), mix(0.4, 1, pop(u)), mix(18, 0, pop(u))); }
    if (part === "leafL") { const u = seg(p, 0.2, 0.62); return P(seg(p, 0.2, 0.3), 0, mix(2, 0, eo(u)), mix(0.4, 1, pop(u)), mix(-18, 0, pop(u))); }
    if (part === "bud") { const u = seg(p, 0.4, 0.72); return P(seg(p, 0.4, 0.5), 0, mix(3.5, 0, eo(u)), mix(0.5, 1, pop(u))); }
    if (part === "sprig") { const u = eo(seg(p, 0.55, 0.95)); return P(u, 0, 0, 1, 0, u); }
    return restOf(part);
  }
  if (scene === "dewDrop") {
    // «قطرة الندى»: the leaves lift from a droop, the right one first; a dew drop beads on it, catches the light and
    // rises away like morning vapour; the bud comes up last.
    if (part === "leafR") { const u = seg(p, 0.04, 0.44); return P(seg(p, 0.04, 0.12), 0, mix(1.5, 0, eo(u)), 1, mix(28, 0, pop(u))); }
    if (part === "leafL") { const u = seg(p, 0.16, 0.56); return P(seg(p, 0.16, 0.24), 0, mix(1.5, 0, eo(u)), 1, mix(-28, 0, pop(u))); }
    if (part === "drop") {
      const bead = eo(seg(p, 0.3, 0.5)), rise = eio(seg(p, 0.55, 0.95));
      return P(seg(p, 0.3, 0.38) * (1 - seg(p, 0.7, 0.95)), 0, mix(0, -5, rise), mix(0.3, 1, bead));
    }
    if (part === "bud") { const u = seg(p, 0.42, 0.72); return P(seg(p, 0.42, 0.5), 0, mix(3, 0, eo(u)), mix(0.6, 1, pop(u))); }
    if (part === "sprig") return P(eo(seg(p, 0.6, 0.95)));
    return restOf(part);
  }
  // «نسمة البداية»: a breath of air from below lifts both leaves up along the stem with a light flutter, the right one
  // a moment ahead; the bud flicks up last and a small botanical detail completes under the name.
  if (part === "leafR") { const u = seg(p, 0, 0.52); return P(seg(p, 0, 0.1), 0, mix(6, 0, eo(u)), 1, sway(u, 12)); }
  if (part === "leafL") { const u = seg(p, 0.08, 0.6); return P(seg(p, 0.08, 0.18), 0, mix(6, 0, eo(u)), 1, -sway(u, 9)); }
  if (part === "bud") { const u = seg(p, 0.38, 0.7); return P(seg(p, 0.38, 0.46), 0, mix(4, 0, eo(u)), mix(0.7, 1, pop(u))); }
  if (part === "sprig") { const u = eo(seg(p, 0.5, 0.92)); return P(seg(p, 0.5, 0.58), 0, 0, 1, 0, u); }
  return restOf(part);
}

// ---- متألقة: radiance, a NatureCare flower ----
function flowerPose(scene: string, part: string, p: number): Pose {
  "worklet";
  const k = petalIndex(part);
  if (scene === "bloom") {
    // «التفتح»: the petals open from the heart one after another, counter-clockwise from the top, then a thin light
    // passes along the badge edge.
    if (k >= 0) { const a = 0.04 + wave(k, 0.07), u = soft(seg(p, a, a + 0.42)); return P(seg(p, a, a + 0.12), 0, 0, mix(0.3, 1, u)); }
    if (part === "shine") return travel(p, 0.68, 1);
    return restOf(part);
  }
  if (scene === "orbit") {
    // «مدار البتلات»: the petals open together in one soft spiral, turning counter-clockwise about the heart as they
    // grow from it, and come to rest in their places.
    if (k >= 0) { const a = 0.04 + k * 0.03, u = soft(seg(p, a, a + 0.6)); return P(seg(p, a, a + 0.14), 0, 0, mix(0.45, 1, u), mix(72, 0, u)); }
    return restOf(part);
  }
  // «صحوة الزهرة»: the heart wakes with a calm glow that spreads, all the petals breathe open together from the inside
  // out, and two small lights blink once.
  if (part === "glow") return P(0.85 * soft(seg(p, 0, 0.45)) * (1 - soft(seg(p, 0.62, 1))), 0, 0, mix(0.6, 1.1, soft(seg(p, 0, 0.6))));
  if (k >= 0) { const u = soft(seg(p, 0.18, 0.68)); return P(seg(p, 0.18, 0.32), 0, 0, mix(0.55, 1, u)); }
  if (part === "sparkA") { const u = seg(p, 0.55, 0.8); return P(bell(u), 0, 0, mix(0.6, 1.05, u), 30 * u); }
  if (part === "sparkB") { const u = seg(p, 0.66, 0.92); return P(bell(u), 0, 0, mix(0.6, 1.05, u), -30 * u); }
  return restOf(part);
}

// ---- محترفة: mastery, a balanced wreath with one gold detail ----
function wreathPose(scene: string, part: string, p: number): Pose {
  "worklet";
  const k = leafIndex(part);
  if (scene === "complete") {
    // «الإكليل المكتمل»: the leaf pairs grow up both sides at once, from the knot to the top, one pair on each beat;
    // the small flower closes the wreath at its heart.
    if (k >= 0) { const a = 0.06 + k * 0.1, u = even(seg(p, a, a + 0.3)); return P(seg(p, a, a + 0.1), 0, 0, mix(0.35, 1, u)); }
    if (part === "crest") { const u = even(seg(p, 0.6, 0.86)); return P(seg(p, 0.6, 0.68), 0, 0, mix(0.6, 1, u)); }
    return restOf(part);
  }
  if (scene === "rhythm") {
    // «إيقاع الإتقان»: a measured count from the top down: the small flower first, then each leaf pair on a crisp, even
    // beat down to the gold knot, then one light passes over the wreath. The regularity is the message.
    if (part === "crest") { const u = even(seg(p, 0.02, 0.2)); return P(seg(p, 0.02, 0.1), 0, 0, mix(0.8, 1, u)); }
    if (k >= 0) { const a = 0.16 + (4 - k) * 0.12, u = even(seg(p, a, a + 0.14)); return P(seg(p, a, a + 0.06), 0, 0, mix(0.82, 1, u)); }
    if (part === "shine") return travel(p, 0.8, 1);
    return restOf(part);
  }
  // «الختم النباتي»: the small flower is pressed into the heart like a seal, and the whole wreath is impressed round it
  // at once, measured, without a bounce; a light passes over it.
  if (part === "crest") { const u = even(seg(p, 0, 0.3)); return P(seg(p, 0, 0.1), 0, 0, mix(1.35, 1, u)); }
  if (k >= 0) { const u = even(seg(p, 0.26, 0.6)); return P(seg(p, 0.26, 0.36), 0, 0, mix(0.7, 1, u)); }
  if (part === "shine") return travel(p, 0.66, 0.96);
  return restOf(part);
}

// ---- سفيرة NatureCare: standing, a botanical medal around the NatureCare emblem ----
/** The emblem's beat, which opens every medal scene: it is always whole (a core part) and never shrinks inside its
 * rim; it is only lifted and set down, nods, or rises towards her. */
function emblemPose(scene: string, p: number): Pose {
  "worklet";
  if (scene === "crowning") return P(1, 0, 0, p < 0.08 ? mix(1, 1.05, eio(seg(p, 0, 0.08))) : mix(1.05, 1, heavy(seg(p, 0.08, 0.38))));
  if (scene === "signature") return P(1, 0, 0, 1, p < 0.12 ? mix(0, -6, eio(seg(p, 0, 0.12))) : mix(-6, 0, heavy(seg(p, 0.12, 0.45))));
  return P(1, 0, 0, p < 0.18 ? mix(1, 1.07, eio(seg(p, 0, 0.18))) : mix(1.07, 1, heavy(seg(p, 0.18, 0.5))));
}
function medalPose(scene: string, part: string, p: number): Pose {
  "worklet";
  const right = part === "segUR" || part === "segLR", seg4 = right || part === "segUL" || part === "segLL", side = right ? 1 : -1;
  const upper = part === "segUR" || part === "segUL";
  if (scene === "crowning") {
    // «تتويج الإنجاز»: the emblem is lifted and set down with weight; the laurel rises from the knot on both sides
    // and closes round it like a crown being set, slowly; the ribbons fall into place; the light runs once round.
    if (seg4) { const a = upper ? 0.22 : 0.14, u = heavy(seg(p, a, a + 0.42)); return P(seg(p, a, a + 0.12), 0, 0, mix(0.92, 1, u), side * mix(26, 0, u)); }
    if (part === "ribbon") { const u = heavy(seg(p, 0.3, 0.6)); return P(seg(p, 0.3, 0.4), 0, mix(-3, 0, u)); }
    if (part === "rimLight") return circuit(p, 0.66, 0.98);
    return restOf(part);
  }
  if (scene === "signature") {
    // «توقيع السفيرة»: the emblem nods; the laurel is written round the medal in one stroke, from the lower right over
    // the top to the lower left (the way Arabic is written), segment by segment; the ribbons settle; the light closes
    // the circuit from where the stroke began.
    if (seg4) {
      const a = part === "segLR" ? 0.12 : part === "segUR" ? 0.22 : part === "segUL" ? 0.32 : 0.42, u = heavy(seg(p, a, a + 0.3));
      return P(seg(p, a, a + 0.1), 0, 0, mix(0.9, 1, u), mix(12, 0, u));
    }
    if (part === "ribbon") { const u = heavy(seg(p, 0.56, 0.82)); return P(u, 0, 0, mix(0.94, 1, u)); }
    if (part === "rimLight") return circuit(p, 0.68, 0.99, 40);
    return restOf(part);
  }
  // «الوسام المتفتح»: the emblem rises towards her; the laurel unfolds outwards from behind the rim, the lower leaves
  // first; the ribbons settle; one glint shines at the top and the light runs once round.
  if (seg4) { const a = upper ? 0.26 : 0.16, u = heavy(seg(p, a, a + 0.42)); return P(seg(p, a, a + 0.12), side * mix(-4, 0, u), 0, mix(0.85, 1, u)); }
  if (part === "ribbon") { const u = heavy(seg(p, 0.34, 0.64)); return P(seg(p, 0.34, 0.44), 0, 0, mix(0.9, 1, u)); }
  if (part === "glint") { const u = seg(p, 0.6, 0.82); return P(bell(u), 0, 0, mix(0.5, 1.1, u), 45 * u); }
  if (part === "rimLight") return circuit(p, 0.7, 0.99);
  return restOf(part);
}

/** The motif's first moment: whatever a scene does with a part, it rises from nothing over this much of the scene. */
const MOTIF_IN = 0.08;
/** Where `part` is at progress `p` of `scene`. p ≥ 1 is the rest pose. */
export function scenePose(symbol: RankSymbol, scene: SceneId, part: string, p: number): Pose {
  "worklet";
  if (p >= 1) return restOf(part);
  if (isCore(symbol, part)) return part === "logo" ? emblemPose(scene, p) : REST;
  const q = symbol === "twig" ? twigPose(scene, part, p) : symbol === "flower" ? flowerPose(scene, part, p)
    : symbol === "wreath" ? wreathPose(scene, part, p) : medalPose(scene, part, p);
  return p < MOTIF_IN ? { ...q, o: q.o * (p / MOTIF_IN) } : q;
}

/** The rank name: a whole word or phrase, faded in, or revealed with a mask that keeps the letters joined (`d`). */
export function titlePose(symbol: RankSymbol, scene: SceneId, p: number): TitlePose {
  "worklet";
  if (p >= 1) return { o: 1, y: 0, s: 1, d: 1 };
  let a = 0.45, b = 0.82, mask = false, scale = false;
  if (scene === "firstLeaf") { a = 0.42; b = 0.88; mask = true; }
  else if (scene === "dewDrop") { a = 0.45; b = 0.85; }
  else if (scene === "breeze") { a = 0.3; b = 0.7; }
  else if (scene === "bloom") { a = 0.38; b = 0.8; mask = true; }
  else if (scene === "orbit") { a = 0.45; b = 0.82; }
  else if (scene === "awaken") { a = 0.42; b = 0.8; }
  else if (scene === "complete") { a = 0.48; b = 0.9; mask = true; }
  else if (scene === "rhythm") { a = 0.38; b = 0.74; }
  else if (scene === "seal") { a = 0.3; b = 0.72; scale = true; }
  else if (scene === "crowning") { a = 0.42; b = 0.82; }
  else if (scene === "signature") { a = 0.5; b = 0.9; mask = true; }
  else if (scene === "unfolding") { a = 0.3; b = 0.66; }
  const u = eo(seg(p, a, b));
  if (mask) return { o: seg(p, a, a + 0.06), y: 0, s: 1, d: u };
  return { o: u, y: scale ? 0 : mix(4, 0, u), s: scale ? mix(0.96, 1, u) : 1, d: 1 };
}

/** A touch, `t` going 0 → 1 → 0: one leaf bows, the petals open a little, the wreath draws together, the medal tilts.
 * Returned as a change to apply on top of the scene pose (rotation added, scale multiplied). */
export function touchPose(symbol: RankSymbol, part: string, t: number): Pose {
  "worklet";
  if (t <= 0) return REST;
  if (symbol === "twig") return part === "leafR" ? P(1, 0, 0, 1, 18 * t) : REST;
  if (symbol === "flower") {
    if (petalIndex(part) >= 0) return P(1, 0, 0, 1 + 0.1 * t);
    return part === "center" ? P(1, 0, 0, 1 + 0.06 * t) : REST;
  }
  if (symbol === "wreath") return part === "halfR" ? P(1, 0, 0, 1, -4 * t) : part === "halfL" ? P(1, 0, 0, 1, 4 * t) : REST;
  return part === "whole" ? P(1, 0, 0, 1, -5 * t) : REST;
}

/** The light that runs along the edge after a touch (`u` 0 → 1). */
export function sweepPose(symbol: RankSymbol, part: string, u: number): Pose {
  "worklet";
  if (u <= 0 || u >= 1) return HIDDEN;
  if (part === "shine" && (symbol === "wreath" || symbol === "medal")) return P(0.85 * bell(u), 0, 0, 1, 0, u);
  if (part === "rimLight" && symbol === "medal") return P(0.9 * bell(u), 0, 0, 1, mix(-30, -200, eio(u)), u);
  return HIDDEN;
}

// ---- the real upgrade: the previous symbol becomes the new one ----
// twig → flower: the twig grows and its tip opens into the flower; flower → wreath: the flower draws in to become the
// wreath's centre while the leaves grow round it; wreath → medal: the wreath widens round a gold rim and the NatureCare
// emblem settles in it. A jump of more than one rank dissolves the old symbol and plays the new one's first scene.

/** The previous symbol, drawn at rest, as one group. */
export function upgradeFromPose(u: number, adjacent: boolean): Pose {
  "worklet";
  if (u >= 1) return HIDDEN;
  if (!adjacent) { const v = eo(seg(u, 0.08, 0.36)); return P(1 - v, 0, 0, mix(1, 0.9, v)); }
  // The same group motion for each step; the target's parts carry what is specific to it.
  const v = eio(seg(u, 0.1, 0.46));
  return P(1 - seg(u, 0.3, 0.48), 0, 0, mix(1, 1.08, v));
}

export function upgradePose(symbol: RankSymbol, part: string, u: number, adjacent: boolean): Pose {
  "worklet";
  if (u >= 1) return restOf(part);
  if (!adjacent || symbol === "twig") {
    // Compressed first scene of the new rank, after the old symbol has gone. Its core is there from the scene's first
    // frame, so it fades in only as the old symbol dissolves.
    const first = symbol === "twig" ? "firstLeaf" : symbol === "flower" ? "bloom" : symbol === "wreath" ? "complete" : "crowning";
    const q = scenePose(symbol, first, part, seg(u, 0.25, 0.95));
    return { ...q, o: q.o * seg(u, 0.2, 0.34) };
  }
  if (symbol === "flower") {
    const k = petalIndex(part);
    if (part === "base") return P(eo(seg(u, 0.2, 0.45)));
    // The twig's bud arrives here and becomes the heart; the petals open from it.
    if (part === "center") { const v = eo(seg(u, 0.32, 0.46)); return P(seg(u, 0.32, 0.38), 0, 0, mix(0.55, 1, v)); }
    if (k >= 0) { const a = 0.4 + wave(k, 0.06), v = eo(seg(u, a, a + 0.28)); return P(seg(u, a, a + 0.07), 0, 0, mix(0.3, 1, v), mix(-24, 0, v)); }
    if (part === "ring") return P(eo(seg(u, 0.45, 0.75)));
    if (part === "shine") return travel(u, 0.78, 1);
    return restOf(part);
  }
  if (symbol === "wreath") {
    const k = leafIndex(part);
    if (part === "crest") return P(seg(u, 0.38, 0.5));
    if (part === "halfR" || part === "halfL") { const v = eo(seg(u, 0.25, 0.7)); return P(seg(u, 0.25, 0.32), 0, 0, 1, (part === "halfR" ? 1 : -1) * mix(10, 0, v)); }
    if (k >= 0) { const a = 0.3 + wave(k, 0.075), v = eo(seg(u, a, a + 0.3)); return P(seg(u, a, a + 0.1), 0, 0, mix(0.5, 1, v)); }
    if (part === "knot") return P(eo(seg(u, 0.7, 0.88)));
    if (part === "ring") return P(eo(seg(u, 0.55, 0.85)));
    if (part === "shine") return travel(u, 0.8, 1);
    return restOf(part);
  }
  if (symbol === "medal") {
    if (part === "segUR" || part === "segLR" || part === "segUL" || part === "segLL") { const v = eo(seg(u, 0.3, 0.55)); return P(seg(u, 0.3, 0.42), 0, 0, mix(0.94, 1, v)); }
    // The gold rim and the emblem arrive as one piece, so the rim's dark fill never shows without the emblem in it.
    if (part === "rim" || part === "logo") { const v = eo(seg(u, 0.35, 0.6)); return P(v, 0, 0, mix(0.9, 1, v)); }
    if (part === "ribbon") return P(eo(seg(u, 0.45, 0.65)));
    if (part === "rimLight") { const v = seg(u, 0.72, 1); return P(0.95 * bell(v), 0, 0, 1, mix(-30, -330, eio(v)), v); }
    if (part === "glint") return P(bell(seg(u, 0.86, 1)), 0, 0, mix(0.5, 1.1, seg(u, 0.86, 1)));
    return restOf(part);
  }
  return restOf(part);
}

/** The previous symbol, part by part, on its way out during one growth step (`to` is the new symbol):
 * - twig → flower: the leaves fold up against the stem like a closing bud, the bud slides down to where the flower's
 *   heart opens, the stem and the open ring give way to the flower's own;
 * - flower → wreath: the flower draws in (half its size) down to the wreath's centre, where the small crest takes over;
 *   its stem and leaves sink away;
 * - wreath → medal: the wreath widens to the medal's wreath (×1.27 about its centre) and hands over to it, the crest
 *   shrinks under the gold rim, the knot drops into the ribbons.
 * Every part is complete at u = 0 and gone by u = 0.6, before the new name has fully taken over. */
export function upgradeLeavePose(from: RankSymbol, to: RankSymbol, part: string, u: number): Pose {
  "worklet";
  const rest = restOf(part);
  if (u <= 0) return rest;
  if (rest.o === 0 || u >= 0.6) return HIDDEN;
  // The group itself and the wreath's leaves (children of their half) follow what holds them.
  if (part === "whole" || leafIndex(part) >= 0) return rest;
  if (from === "twig" && to === "flower") {
    if (part === "leafR") { const v = eio(seg(u, 0.06, 0.32)); return P(1 - seg(u, 0.2, 0.34), 0, 0, mix(1, 0.35, v), mix(0, -50, v)); }
    if (part === "leafL") { const v = eio(seg(u, 0.1, 0.36)); return P(1 - seg(u, 0.24, 0.38), 0, 0, mix(1, 0.35, v), mix(0, 54, v)); }
    // From the twig's tip (25.3, 13.6) to the flower's heart (24, 19).
    if (part === "bud") { const v = eio(seg(u, 0.12, 0.4)); return P(1 - seg(u, 0.34, 0.44), mix(0, -1.3, v), mix(0, 5.4, v), mix(1, 0.7, v), mix(0, 16, v)); }
    if (part === "stem") return P(1 - seg(u, 0.3, 0.5));
    if (part === "ring") return P(1 - seg(u, 0.38, 0.56), 0, 0, mix(1, 1.03, seg(u, 0.38, 0.56)));
    return P(1 - seg(u, 0.2, 0.4));
  }
  if (from === "flower" && to === "wreath") {
    // The flower draws in about its heart (24, 19) to the crest's place (24, 24.6) at half the size.
    const v = eio(seg(u, 0.08, 0.42));
    if (petalIndex(part) >= 0 || part === "center") return P(1 - seg(u, 0.38, 0.5), 0, mix(0, 5.6, v), mix(1, 0.5, v));
    if (part === "base") { const w = eio(seg(u, 0.06, 0.34)); return P(1 - seg(u, 0.12, 0.34), 0, mix(0, 4, w), mix(1, 0.85, w)); }
    if (part === "ring") return P(1 - seg(u, 0.4, 0.58));
    return P(1 - seg(u, 0.2, 0.4));
  }
  if (from === "wreath" && to === "medal") {
    // The halves turn about the knot (24, 39.6); scaling them about the wreath's centre (24, 25) instead needs the
    // centre to stay put: (1 - s) × (centre - knot) = (1 - s) × (0, -14.6).
    const v = eio(seg(u, 0.06, 0.4)), s = mix(1, 1.27, v);
    if (part === "halfR" || part === "halfL") return P(1 - seg(u, 0.34, 0.5), 0, (1 - s) * -14.6, s);
    if (part === "crest") { const w = eio(seg(u, 0.1, 0.4)); return P(1 - seg(u, 0.3, 0.44), 0, 0, mix(1, 0.7, w)); }
    if (part === "knot") { const w = eio(seg(u, 0.3, 0.55)); return P(1 - seg(u, 0.42, 0.56), 0, mix(0, 2.5, w), mix(1, 0.85, w)); }
    if (part === "ring") return P(1 - seg(u, 0.28, 0.46), 0, 0, mix(1, 1.04, seg(u, 0.28, 0.46)));
    return P(1 - seg(u, 0.2, 0.4));
  }
  // Not one growth step: the old symbol dissolves as a whole (upgradeFromPose), its parts stay at rest.
  return rest;
}

/** The old name gives way to the new one (out first, then in: two Arabic words never show over each other), and
 * «وصلتِ إلى …» shows while the new symbol completes. `cover`: how far the line under the badge (the caption, the
 * team) has given way to it; it is fully gone before any of «وصلتِ إلى …» shows and comes back only once that line has
 * gone. With reduced motion (`calm`) everything simply fades, in the same order. */
export function upgradeTitle(u: number, calm = false) {
  "worklet";
  if (u >= 1) return { before: 0, after: 1, line: 0, cover: 0 };
  if (calm) return { before: 1 - seg(u, 0, 0.05), after: seg(u, 0.05, 0.11), line: seg(u, 0.05, 0.11) * (1 - seg(u, 0.86, 0.92)),
    cover: seg(u, 0, 0.05) * (1 - seg(u, 0.93, 1)) };
  return { before: 1 - eo(seg(u, 0.42, 0.5)), after: eo(seg(u, 0.49, 0.62)), line: eo(seg(u, 0.5, 0.62)) * (1 - seg(u, 0.86, 0.94)),
    cover: eo(seg(u, 0.42, 0.5)) * (1 - seg(u, 0.94, 1)) };
}
