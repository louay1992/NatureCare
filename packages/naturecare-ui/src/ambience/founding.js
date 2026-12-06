// ذكرى تأسيس NatureCare — «من بذرة لشجرة»: a seed on a mound of soil splits open, its stem rises and branches, then
// the crown fills out puff by puff into a small tree beside «معاً نكبر».
import { ink } from './core.js';

const f = (n) => n.toFixed(2);

const SEED = [34, 89.1];
/** The seed's base, sunk into the top of the mound: it swells, splits and turns about this point. */
const SEED_BASE = [34, 94.5];
const STEM = 'M34 93.4C34.3 88 33.2 83 33.7 78C34.1 74 34.9 70.5 34.6 66';
/** Each branch: its stroke, its length and when it is drawn. */
const BRANCHES = [
  { id: 'branch-start', d: 'M33.8 79C31.2 76.6 28 74.6 24.8 71.4', length: 12.8, at: 0.4 },
  { id: 'branch-end', d: 'M34.1 75C36.8 73.2 40 71 42.8 67.6', length: 12.5, at: 0.46 },
  { id: 'branch-top', d: 'M34.6 68.6C33.2 66.4 31.4 64.6 29.6 63.4', length: 8, at: 0.52 },
];
/** The crown, in the order it fills out: the branch tips first, then the top, then the heart over the stem. */
const PUFFS = [
  [23.9, 70.6, 5.4], [44.1, 66.8, 5.4], [28.8, 62.1, 6], [39.6, 59.4, 6.3], [33.8, 55.4, 5.4], [34.4, 66.4, 6.5],
];

const mound =
  `<path d="M16.5 100C20.5 95.4 27.4 93.3 34 93.3C40.6 93.3 47.5 95.4 51.5 100Z" fill="${ink.wood}"/>` +
  `<path d="M20 97.1C24 94.6 29 93.8 34 93.8C39 93.8 44 94.6 48 97.1" stroke="${ink.copper}" stroke-width="0.6" stroke-opacity="0.55" stroke-linecap="round" fill="none"/>` +
  `<circle cx="26" cy="97.6" r="0.55" fill="${ink.stoneShade}" fill-opacity="0.6"/><circle cx="41.5" cy="96.8" r="0.45" fill="${ink.stoneShade}" fill-opacity="0.6"/>` +
  `<circle cx="37.6" cy="98.4" r="0.4" fill="${ink.stoneShade}" fill-opacity="0.5"/>`;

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

/** A puff of leaves pops from its centre; the deep greens form the crown's shade and the light greens sit over them all. */
const puffPart = (id, [x, y], i, svg) => ({
  id, origin: [x, y], svg,
  scale: [[0.52 + i * 0.05, 0], [0.64 + i * 0.05, 1, 'back']],
});
const shade = ([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${ink.leafDeep}"/>`;
const light = ([x, y, r]) => `<circle cx="${f(x - r * 0.18)}" cy="${f(y - r * 0.22)}" r="${f(r * 0.76)}" fill="${ink.leaf}"/>`;

export const founding = {
  parts: [
    { id: 'mound', svg: mound, ty: [[0, 4], [0.14, 0, 'out']], opacity: [[0, 0], [0.1, 1, 'out']] },
    { id: 'stem', draw: { d: STEM, stroke: ink.stem, width: 1.6, length: 30, track: [[0.27, 0], [0.48, 1, 'out']] } },
    ...BRANCHES.map(({ id, d, length, at }) => ({ id, draw: { d, stroke: ink.stem, width: 1, length, track: [[at, 0], [at + 0.14, 1, 'out']] } })),
    {
      id: 'seed',
      origin: SEED_BASE,
      // It drops into the soil, swells, and splits; the stem only rises once the halves have parted.
      scale: [[0.05, 0], [0.15, 1, 'back'], [0.17, 1], [0.21, 1.1, 'inOut']],
      parts: [halfPart(-1), halfPart(1)],
    },
    ...PUFFS.map((p, i) => puffPart(`crown-shade-${i + 1}`, p, i, shade(p))),
    ...PUFFS.map((p, i) => puffPart(`crown-light-${i + 1}`, p, i, light(p))),
  ],
};
