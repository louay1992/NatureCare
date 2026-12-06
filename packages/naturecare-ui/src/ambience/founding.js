// ذكرى تأسيس NatureCare — «من بذرة لشجرة»: a seed on a mound of soil splits open, its stem rises and branches, the crown
// fills out cluster by cluster in the logo's greens, and the logo's own flower opens over it, beside «معاً نكبر».
import { ink } from './core.js';

const f = (n) => n.toFixed(2);

const SEED = [34, 89.1];
/** The seed's base, sunk into the top of the mound: it swells, splits and turns about this point. */
const SEED_BASE = [34, 94.5];
const STEM = 'M34 93.4C34.3 89.2 33.3 85.2 33.7 81.2C34 78 34.8 75.2 34.6 71.6';
/** Each branch: its stroke, its length and when it is drawn. */
const BRANCHES = [
  { id: 'branch-start', d: 'M33.8 83.6C31.6 81.6 28.8 79.8 26 77', length: 10.3, at: 0.39 },
  { id: 'branch-end', d: 'M34 80.2C36.4 78.6 39.2 76.8 41.8 73.8', length: 10.2, at: 0.45 },
  { id: 'branch-top', d: 'M34.6 74.2C33.4 72.4 31.8 70.8 30.2 69.8', length: 6.4, at: 0.51 },
];
// The crown: pointed leaves along each branch, alternating sides and ending in a leaf at its tip, in the logo's greens
// (the rank badge beside it draws its flower with them), each with its lit upper half and its midrib. Each branch's
// leaves open once it has grown, the top's last, and the logo's own flower opens at the top of the stem.
/** The curve of each leafy shoot (its last cubic), the points along it that carry a leaf and whether it ends in one. */
const SHOOTS = [
  { curve: [[33.8, 83.6], [31.6, 81.6], [28.8, 79.8], [26, 77]], leaves: [[0.42, 1, 5.6], [0.7, -1, 6.2], [1, 0, 6.8]] },
  { curve: [[34, 80.2], [36.4, 78.6], [39.2, 76.8], [41.8, 73.8]], leaves: [[0.42, -1, 5.6], [0.7, 1, 6.2], [1, 0, 6.8]] },
  { curve: [[34.6, 74.2], [33.4, 72.4], [31.8, 70.8], [30.2, 69.8]], leaves: [[0.5, 1, 5.4], [1, 0, 6.2]] },
  { curve: [[33.7, 81.2], [34, 78], [34.8, 75.2], [34.6, 71.6]], leaves: [[0.32, -1, 5.4], [0.62, 1, 6.4]] },
];
const FLOWER = [34.6, 66.4];

const mound =
  `<path d="M16.5 100C20.5 95.4 27.4 93.3 34 93.3C40.6 93.3 47.5 95.4 51.5 100Z" fill="${ink.wood}"/>` +
  `<path d="M20 97.1C24 94.6 29 93.8 34 93.8C39 93.8 44 94.6 48 97.1" stroke="${ink.copper}" stroke-width="0.7" stroke-opacity="0.6" stroke-linecap="round" fill="none"/>`;

/** One half of the seed (side -1 the start half, 1 the end half), split along its length, drawn 1.8 times its unit shape. */
const half = (side) => {
  const [x, y] = SEED, pt = (u, v) => `${f(x + side * u * 1.8)} ${f(y + v * 1.8)}`;
  return `<path d="M${pt(0, -3)}C${pt(1.5, -2.8)} ${pt(2.3, -1)} ${pt(2.2, 0.6)}C${pt(2.1, 2)} ${pt(1.2, 2.9)} ${pt(0, 3)}Z" ` +
    `fill="${side < 0 ? ink.goldDeep : ink.copper}" stroke="${ink.copperDeep}" stroke-width="0.55" stroke-linejoin="round"/>` +
    (side > 0 ? `<path d="M${pt(0.9, -1.8)}C${pt(1.5, -1)} ${pt(1.6, 0.2)} ${pt(1.4, 1.2)}" stroke="${ink.gold}" stroke-width="0.55" stroke-linecap="round" stroke-opacity="0.8" fill="none"/>` : '');
};
const halfPart = (side) => ({
  id: side < 0 ? 'seed-start' : 'seed-end',
  origin: SEED_BASE,
  svg: half(side),
  rotate: [[0.21, 0], [0.34, side * 42, 'out']],
  tx: [[0.21, 0], [0.34, side * 4.5, 'out']],
  opacity: [[0.25, 1], [0.38, 0, 'out']],
});

/** A point of a shape drawn along +x from (x, y), turned by deg. */
const turned = (x, y, deg) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return (u, v) => `${f(x + u * c - v * s)} ${f(y + u * s + v * c)}`;
};
/** A pointed leaf from (x, y): the blade, its lit upper half and its midrib; `back` leaves sit in the crown's shade. */
const leaf = (x, y, deg, len, back) => {
  const pt = turned(x, y, deg), w = len * 0.34;
  const edge = (side) => `M${pt(0, 0)}C${pt(len * 0.22, side * w)} ${pt(len * 0.66, side * w * 1.02)} ${pt(len, 0)}`;
  // The lit half is the one facing up (toward the light), whichever way the leaf points.
  const up = Math.sin(((deg + 90) * Math.PI) / 180) < 0 ? 1 : -1;
  return `<path d="${edge(1)}C${pt(len * 0.66, -w * 1.02)} ${pt(len * 0.22, -w)} ${pt(0, 0)}Z" fill="${back ? ink.logoDeep : ink.logoLeaf}"/>` +
    `<path d="${edge(up)}C${pt(len * 0.62, up * w * 0.1)} ${pt(len * 0.3, up * w * 0.08)} ${pt(0, 0)}Z" fill="${back ? ink.logoLeaf : ink.logoLight}"/>` +
    `<path d="M${pt(len * 0.1, 0)}Q${pt(len * 0.5, -up * w * 0.08)} ${pt(len * 0.86, 0)}" stroke="${ink.logoDeep}" stroke-width="0.45" stroke-linecap="round" fill="none"/>`;
};
/** A point and its direction (degrees) on a cubic curve. */
const onCurve = ([p0, p1, p2, p3], t) => {
  const u = 1 - t;
  const at = (i) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i];
  const dir = (i) => 3 * u * u * (p1[i] - p0[i]) + 6 * u * t * (p2[i] - p1[i]) + 3 * t * t * (p3[i] - p2[i]);
  return [at(0), at(1), (Math.atan2(dir(1), dir(0)) * 180) / Math.PI];
};
/** A shoot's leaves: those on its sides lean 48° out from it, the last one carries on along it; every other leaf is in
 * the shade, drawn first. */
const shoot = ({ curve, leaves }) => {
  const drawn = leaves.map(([t, side, len], i) => {
    const [x, y, deg] = onCurve(curve, t);
    return [i % 2 === 1, leaf(x, y, deg + side * 48, len * 1.2, i % 2 === 1)];
  });
  return drawn.filter(([back]) => back).map(([, svg]) => svg).join('') + drawn.filter(([back]) => !back).map(([, svg]) => svg).join('');
};
/** A shoot's leaves open together from its middle, with a small turn. */
const shootPart = (c, i) => {
  const [x, y] = onCurve(c.curve, 0.7), at = [0.5, 0.56, 0.62, 0.68][i];
  return {
    id: `crown-${i + 1}`, origin: [+x.toFixed(2), +y.toFixed(2)],
    svg: shoot(c),
    scale: [[at, 0], [at + 0.09, 1, 'back']],
    rotate: [[at, -12], [at + 0.1, 0, 'out']],
  };
};
/** The logo's flower: eight pointed leaves round a gold heart, edged in thin gold like the mark on the bag. */
const flower = (() => {
  const [x, y] = FLOWER;
  let petals = '';
  for (let k = 0; k < 8; k++) {
    const pt = turned(x, y, -90 + k * 45), len = 4.2, w = 1.7;
    petals += `<path d="M${pt(0, 0)}C${pt(len * 0.3, w)} ${pt(len * 0.75, w)} ${pt(len, 0)}C${pt(len * 0.75, -w)} ${pt(len * 0.3, -w)} ${pt(0, 0)}Z" ` +
      `fill="${k % 2 ? ink.logoLeaf : ink.logoLight}" stroke="${ink.gold}" stroke-width="0.4" stroke-linejoin="round"/>`;
  }
  return petals + `<circle cx="${x}" cy="${y}" r="1.3" fill="${ink.logoDeep}" stroke="${ink.gold}" stroke-width="0.5"/>`;
})();

export const founding = {
  parts: [
    { id: 'mound', svg: mound, ty: [[0, 4], [0.14, 0, 'out']], opacity: [[0, 0], [0.1, 1, 'out']] },
    { id: 'stem', draw: { d: STEM, stroke: ink.stoneShade, width: 1.7, length: 22, track: [[0.27, 0], [0.45, 1, 'out']] } },
    ...BRANCHES.map(({ id, d, length, at }) => ({ id, draw: { d, stroke: ink.stoneShade, width: 1.1, length, track: [[at, 0], [at + 0.11, 1, 'out']] } })),
    {
      id: 'seed',
      origin: SEED_BASE,
      // It drops into the soil, swells, and splits; the stem only rises once the halves have parted.
      scale: [[0.05, 0], [0.15, 1, 'back'], [0.17, 1], [0.21, 1.1, 'inOut']],
      parts: [halfPart(-1), halfPart(1)],
    },
    ...SHOOTS.map(shootPart),
    {
      id: 'flower', origin: FLOWER, svg: flower,
      scale: [[0.78, 0], [0.9, 1, 'back']],
      rotate: [[0.78, -40], [0.91, 0, 'out']],
    },
  ],
};
