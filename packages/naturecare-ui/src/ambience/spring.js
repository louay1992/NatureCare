// حلول الربيع — «نسمة من الشام»: a slender twig rises from the corner and opens two leaves, a breeze bends them one
// after the other, and a butterfly flutters down along a short curve, lands on the twig's tip and rests half open beside
// «أهلًا بالربيع». The greeting's «شاهدي الفراشة من جديد» replays this entrance, so the flight is its centre.
import { ink } from './core.js';

const f = (n) => n.toFixed(2);
/** A point of a shape drawn along +x from (cx, cy), turned by deg. */
const turned = (cx, cy, deg) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return (x, y) => `${f(cx + x * c - y * s)} ${f(cy + x * s + y * c)}`;
};
/** A point on a cubic curve. */
const onCurve = ([p0, p1, p2, p3], t) => {
  const u = 1 - t;
  const at = (i) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i];
  return [at(0), at(1)];
};
/** Keys on every frame the console samples (1/60 of the entrance), for motion computed from a curve. */
const sampled = (from, to, value) => {
  const keys = [];
  for (let k = Math.round(from * 60); k <= Math.round(to * 60); k++) keys.push([k / 60, Number(value(k / 60).toFixed(3))]);
  return keys;
};

// ---- the twig and its leaves ----
/** The twig's two curves, to place the leaves on it. */
const LOW = [[11.2, 101], [14.2, 93], [21.2, 87.5], [29.2, 82.5]];
const HIGH = [[29.2, 82.5], [35.7, 78.5], [41.2, 74.5], [45.7, 69.6]];
const TWIG = 'M11.2 101C14.2 93 21.2 87.5 29.2 82.5C35.7 78.5 41.2 74.5 45.7 69.6';

/** A leaf on its short stalk: the blade, its shaded half, the midrib and two pairs of veins, in the logo's fresh greens
 * (the new leaves of spring, beside the rank badge's own). */
const leaf = (x, y, len, deg) => {
  const pt = turned(x, y, deg), w = len * 0.31, s = 1.2;
  const blade = (side) => `M${pt(s, 0)}C${pt(s + len * 0.22, side * w)} ${pt(s + len * 0.7, side * w * 0.92)} ${pt(s + len, 0)}`;
  return `<path d="M${pt(0, 0)}L${pt(s, 0)}" stroke="${ink.stem}" stroke-width="0.7" stroke-linecap="round" fill="none"/>` +
    `<path d="${blade(1)}C${pt(s + len * 0.7, -w * 0.92)} ${pt(s + len * 0.22, -w)} ${pt(s, 0)}Z" fill="${ink.logoLight}"/>` +
    `<path d="${blade(1)}C${pt(s + len * 0.66, w * 0.1)} ${pt(s + len * 0.3, w * 0.1)} ${pt(s, 0)}Z" fill="${ink.logoLeaf}" fill-opacity="0.55"/>` +
    `<path d="M${pt(s, 0)}Q${pt(s + len * 0.5, -w * 0.06)} ${pt(s + len * 0.9, 0)}` +
    `M${pt(s + len * 0.3, 0)}L${pt(s + len * 0.48, -w * 0.55)}M${pt(s + len * 0.3, 0)}L${pt(s + len * 0.48, w * 0.55)}` +
    `M${pt(s + len * 0.56, 0)}L${pt(s + len * 0.72, -w * 0.45)}M${pt(s + len * 0.56, 0)}L${pt(s + len * 0.72, w * 0.45)}" ` +
    `stroke="${ink.logoDeep}" stroke-width="0.4" stroke-linecap="round" fill="none"/>`;
};
/** A leaf that opens once the twig has grown past it, then bends in the breeze and comes back (damped). */
const leafPart = (id, t, curve, len, deg, open, breeze) => {
  const [x, y] = onCurve(curve, t);
  return {
    id, origin: [x, y], svg: leaf(x, y, len, deg),
    scale: [[open, 0], [open + 0.1, 1, 'out']],
    // A light breeze, so the leaves stay quiet beside the butterfly's flight.
    rotate: [[open, -36], [open + 0.12, 0, 'out'], [breeze, 0], [breeze + 0.09, 8, 'inOut'], [breeze + 0.18, -3.6, 'inOut'],
      [breeze + 0.26, 1.4, 'inOut'], [breeze + 0.33, 0, 'inOut']],
  };
};

// ---- the butterfly, drawn at rest on the tip: body upright, wings open (K: its size) ----
const B = [45.7, 65.2];
const FEET = [45.7, 69.2];
const K = 1.2;
/** A point of the butterfly from its body's centre: side -1 the start wing, 1 the end wing. */
const bf = (side) => (x, y) => `${f(B[0] + side * x * K)} ${f(B[1] + y * K)}`;
const wing = (side) => {
  const pt = bf(side), px = (x) => f(B[0] + side * x * K), py = (y) => f(B[1] + y * K);
  return `<path d="M${pt(0.5, 0.4)}C${pt(2.6, 0.3)} ${pt(5.1, 1)} ${pt(5.2, 2.9)}C${pt(5.3, 4.8)} ${pt(3.3, 5.9)} ${pt(2, 5.2)}` +
    `C${pt(1, 4.6)} ${pt(0.6, 2.5)} ${pt(0.4, 1.2)}Z" fill="${ink.rose}" stroke="${ink.roseDeep}" stroke-width="0.5" stroke-linejoin="round"/>` +
    `<path d="M${pt(0.5, -0.6)}C${pt(2, -4.6)} ${pt(5.2, -6.1)} ${pt(6.9, -4.7)}C${pt(7.7, -3.5)} ${pt(6.7, -0.9)} ${pt(5, 0)}` +
    `C${pt(3.4, 0.6)} ${pt(1.4, 0.4)} ${pt(0.5, 0.2)}Z" fill="${ink.amber}" stroke="${ink.goldDeep}" stroke-width="0.5" stroke-linejoin="round"/>` +
    `<path d="M${pt(1.2, -0.4)}C${pt(2.6, -2.6)} ${pt(4.4, -3.8)} ${pt(6.2, -4.2)}" stroke="${ink.goldDeep}" stroke-width="0.35" stroke-linecap="round" stroke-opacity="0.6" fill="none"/>` +
    `<circle cx="${px(5.6)}" cy="${py(-3.5)}" r="0.65" fill="${ink.ivory}"/>` +
    `<circle cx="${px(6.2)}" cy="${py(-1.9)}" r="0.45" fill="${ink.ivory}"/>`;
};
const body = (() => {
  const l = bf(-1), r = bf(1);
  return `<path d="M${l(0.1, -3.9)}Q${l(1.2, -6)} ${l(1.9, -6.6)}M${r(0.1, -3.9)}Q${r(1.2, -6)} ${r(1.9, -6.6)}" ` +
    `stroke="${ink.goldDeep}" stroke-width="0.4" stroke-linecap="round" fill="none"/>` +
    `<circle cx="${f(B[0] - 1.9 * K)}" cy="${f(B[1] - 6.6 * K)}" r="0.5" fill="${ink.goldDeep}"/>` +
    `<circle cx="${f(B[0] + 1.9 * K)}" cy="${f(B[1] - 6.6 * K)}" r="0.5" fill="${ink.goldDeep}"/>` +
    `<ellipse cx="${B[0]}" cy="${f(B[1] + 0.2 * K)}" rx="${f(0.8 * K)}" ry="${f(3.4 * K)}" fill="${ink.hoof}"/>` +
    `<circle cx="${B[0]}" cy="${f(B[1] - 3.6 * K)}" r="${f(0.95 * K)}" fill="${ink.hoof}"/>`;
})();

// The flight: from above the card (right of the badge) along one curve that dips and climbs gently with the wingbeats,
// slowing to the landing. Sampled per frame so it reads as one smooth curve; the body leans into its travel.
const FLY = [0.2, 47 / 60];
const ROUTE = [[122, -2], [99, 3], [60, 38], B];
const flight = (p) => {
  const t = Math.min(1, Math.max(0, (p - FLY[0]) / (FLY[1] - FLY[0])));
  const s = 1 - Math.pow(1 - t, 2.4);
  const [x, y] = onCurve(ROUTE, s);
  return [x, y + 2.2 * Math.sin(2 * Math.PI * 3 * s) * Math.sin(Math.PI * s)];
};
const lean = (p) => {
  const [x0, y0] = flight(p - 0.004), [x1, y1] = flight(p + 0.004);
  const vx = (x1 - x0) / 0.008, vy = (y1 - y0) / 0.008;
  return (30 * vx) / (Math.hypot(vx, vy) + 40);
};
/** Fast wingbeats in flight (open 1, folded 0.3), a glide, a slower beat to brake, then half open at rest. */
const beats = (() => {
  const keys = [[0.2, 1]];
  const beat = (k, v) => keys.push([k / 60, v, 'inOut']);
  for (let k = 14; k <= 28; k += 2) beat(k, (k / 2) % 2 ? 0.3 : 1);
  beat(34, 0.95);
  for (let k = 36; k <= 42; k += 2) beat(k, (k / 2) % 2 ? 1 : 0.3);
  beat(45, 0.42); beat(48, 1); beat(51, 0.7);
  keys.push([54 / 60, 0.85, 'out']);
  return keys;
})();

export const spring = {
  parts: [
    {
      id: 'twig',
      origin: [11.2, 101],
      draw: { d: TWIG, stroke: ink.stem, width: 1.2, length: 48.5, track: [[0.02, 0], [0.26, 1, 'out']] },
      // The tip gives a little under the butterfly's landing.
      rotate: [[FLY[1], 0], [0.82, 1.2, 'out'], [0.86, -0.4, 'inOut'], [0.9, 0, 'inOut']],
      parts: [
        leafPart('leaf-low', 0.66, LOW, 9.6, -118, 0.09, 0.3),
        leafPart('leaf-high', 0.22, HIGH, 9, 30, 0.16, 0.35),
        {
          id: 'butterfly',
          origin: B,
          tx: sampled(FLY[0], FLY[1], (p) => flight(p)[0] - B[0]),
          ty: sampled(FLY[0], FLY[1], (p) => flight(p)[1] - B[1]),
          rotate: sampled(FLY[0], FLY[1], lean),
          opacity: [[0.2, 0], [0.25, 1, 'out']],
          parts: [
            {
              id: 'perch',
              origin: FEET,
              // Carried on by its landing, it tips toward the travel and rights itself.
              rotate: [[FLY[1], 0], [0.815, -5, 'out'], [0.85, 2, 'inOut'], [0.88, -0.6, 'inOut'], [0.9, 0, 'inOut']],
              parts: [
                { id: 'wings', origin: B, svg: wing(-1) + wing(1), sx: beats },
                { id: 'body', svg: body },
              ],
            },
          ],
        },
      ],
    },
  ],
};
