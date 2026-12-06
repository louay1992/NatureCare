// عيد الأم — «وردة لمن تحبّين»: a folded paper square lands, its four flaps open outward one after another to uncover the
// bud of a Damask rose folded inside, then the stem draws up to it, two leaves open, and the petals bloom round its heart.
import { ink, ease } from './core.js';

const f = (n) => +n.toFixed(2);

// ---- the folded paper: a square turned on its corner, its four corners folded to the middle, centred on the bloom ----
const C = [34, 66];
const HALF = 9.2; // half an edge of the folded square (its flaps are right triangles with their apex at C)
/** The four flaps, opening round the square from the right (Arabic order). Each is drawn level about the midpoint of
 * its outer edge, apex below, then turned into place; it opens by turning over that edge (sy 1 → -0.8) and fades. */
// They open in two pairs, the top pair first, so no more than one beat moves at a time with the rose's own.
const FLAPS = [
  { id: 'flap-top-right', turn: 45, at: 0.1 },
  { id: 'flap-top-left', turn: -45, at: 0.1 },
  { id: 'flap-bottom-left', turn: -135, at: 0.18 },
  { id: 'flap-bottom-right', turn: 135, at: 0.18 },
];
const OPEN = 0.12; // how long a flap takes to turn over its edge
const FOLDED = 1, LAID = -0.8;
/** When a turning flap is edge-on (sy crosses 0), so its face can give way to its back. */
const edgeOn = (from) => {
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const t = (lo + hi) / 2;
    if (FOLDED + (LAID - FOLDED) * ease('inOut', t) > 0) lo = t; else hi = t;
  }
  return f(from + lo * OPEN) + 0.0001;
};
const flap = ({ id, turn, at }) => {
  const a = (turn * Math.PI) / 180;
  // The edge midpoint sits HALF from C, against the flap's inward direction (the local +y it is turned to).
  const mx = f(C[0] + HALF * Math.sin(a)), my = f(C[1] - HALF * Math.cos(a));
  const tri = `M${f(mx - HALF)} ${my}L${f(mx + HALF)} ${my}L${mx} ${f(my + HALF)}Z`;
  const cross = edgeOn(at);
  return {
    id, origin: [mx, my],
    rotate: [[0, turn]],
    sy: [[at, FOLDED], [f(at + OPEN), LAID, 'inOut']],
    opacity: [[cross, 1], [f(at + OPEN + 0.04), 0, 'in']],
    parts: [
      {
        id: `${id}-face`,
        svg: `<path d="${tri}" fill="${ink.paper}" stroke="${ink.paperShade}" stroke-width="0.5" stroke-linejoin="round"/>` +
          `<path fill="none" d="M${f(mx - HALF + 1.6)} ${f(my + 0.7)}H${f(mx + HALF - 1.6)}" stroke="${ink.paperShade}" stroke-width="0.4" stroke-opacity="0.8"/>`,
        opacity: [[cross, 1], [cross + 0.002, 0]],
      },
      {
        id: `${id}-back`,
        svg: `<path d="${tri}" fill="${ink.paperShade}" stroke="${ink.paperShade}" stroke-width="0.5" stroke-linejoin="round"/>`,
        opacity: [[cross, 0], [cross + 0.002, 1]],
      },
    ],
  };
};

// ---- the rose, seen a little from above: a cup of outer petals, two wrapping petals, and the spiral of its heart ----
const turned = (cx, cy, deg) => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return (x, y) => `${f(cx + x * c - y * s)} ${f(cy + x * s + y * c)}`;
};
/** A rose leaf from its stalk, pointing deg: pointed, its far half in shade, with its midrib. */
const leaf = (x, y, len, deg) => {
  const pt = turned(x, y, deg), w = len * 0.36;
  return `<path d="M${pt(0, 0)}C${pt(len * 0.2, w)} ${pt(len * 0.62, w * 1.05)} ${pt(len, 0)}C${pt(len * 0.62, -w * 1.05)} ${pt(len * 0.2, -w)} ${pt(0, 0)}Z" fill="${ink.leaf}"/>` +
    `<path d="M${pt(0, 0)}C${pt(len * 0.2, w)} ${pt(len * 0.62, w * 1.05)} ${pt(len, 0)}C${pt(len * 0.6, w * 0.12)} ${pt(len * 0.3, w * 0.1)} ${pt(0, 0)}Z" fill="${ink.leafDeep}" fill-opacity="0.6"/>` +
    `<path fill="none" d="M${pt(len * 0.12, 0)}L${pt(len * 0.86, 0)}" stroke="${ink.leafDeep}" stroke-width="0.4" stroke-linecap="round"/>`;
};
const leafPart = (id, x, y, len, deg, at) => ({
  id, origin: [x, y], svg: leaf(x, y, len, deg),
  scale: [[at, 0], [at + 0.12, 1, 'back']],
  rotate: [[at, deg > -90 ? 26 : -26], [at + 0.14, 0, 'out']],
});

// The head is drawn about its base (34, 70.6) and set 8% larger on the stem's top (34, 76.5), so it settles under the
// chips and the rank pill (core.js: the envelope).
const HEAD = [34, 76.5];
const head = (svg) => `<g transform="translate(${HEAD[0]} ${HEAD[1]}) scale(1.08) translate(-34 -70.6)">${svg}</g>`;
const bloom = (id, origin, svg, at) => ({
  id, origin, svg: head(svg),
  scale: [[at, 0], [at + 0.15, 1, 'back']],
  rotate: [[at, -16], [at + 0.17, 0, 'out']],
});

const edge = `stroke="${ink.roseDeep}" stroke-width="0.5" stroke-opacity="0.75" stroke-linejoin="round"`;
const OUTER_BACK =
  `<path d="M24.6 61C23 55.6 25.6 51.6 29.8 52.4C31.6 52.8 33 53.8 34 55C35 53.8 36.4 52.8 38.2 52.4C42.4 51.6 45 55.6 43.4 61Z" fill="${ink.rose}" ${edge}/>` +
  `<path d="M26.4 60C25.6 56.6 27.2 54.2 30 54.6C31.8 54.9 33.2 56.2 34 57.4C34.8 56.2 36.2 54.9 38 54.6C40.8 54.2 42.4 56.6 41.6 60Z" fill="${ink.roseDeep}" fill-opacity="0.55"/>`;
const INNER =
  `<path d="M34 70.6C30.4 68.4 28.8 63.6 29.2 59.4C29.4 55.6 31.4 53.4 34 53.4C36.6 53.4 38.6 55.6 38.8 59.4C39.2 63.6 37.6 68.4 34 70.6Z" fill="${ink.roseDeep}"/>` +
  `<path fill="none" d="M34.3 57.2C35.5 57.3 36 58.3 35.4 59C34.6 59.9 32.9 59.6 32.6 58.4C32.2 56.9 33.6 55.6 35.3 55.8C37.2 56 38 57.8 37.4 59.6C36.8 61.4 34.8 62.2 33 61.8" stroke="${ink.rose}" stroke-width="0.6" stroke-linecap="round"/>`;
const MIDDLE =
  `<path d="M27.4 57.6C26.4 63.2 29.4 67.4 34.8 67.2C32.4 65.4 31 62.4 31.2 58.4C30.4 57.2 28.8 56.8 27.4 57.6Z" fill="${ink.roseMid}" ${edge}/>` +
  `<path d="M40.6 57.6C41.6 63.2 38.6 67.4 33.2 67.2C35.6 65.4 37 62.4 36.8 58.4C37.6 57.2 39.2 56.8 40.6 57.6Z" fill="${ink.roseMid}" ${edge}/>`;
// The two front petals overlap in the middle, each rim curling out at its outer corner.
const OUTER_FRONT =
  `<path d="M44.2 59.2C44 66.4 39.6 71 33.2 71C31.6 68.4 31.1 66.2 31.6 64.4C36.6 64.8 41.2 62.6 44.2 59.2Z" fill="${ink.rose}" ${edge}/>` +
  `<path d="M44.2 59.2C43.1 60.3 42.3 61.3 42 62.4C43.2 61.8 43.9 60.7 44.2 59.2Z" fill="${ink.roseMid}"/>` +
  `<path d="M23.8 59.2C24 66.4 28.4 71 34.8 71C36.4 68.4 36.9 66.2 36.4 64.4C31.4 64.8 26.8 62.6 23.8 59.2Z" fill="${ink.rose}" ${edge}/>` +
  `<path d="M23.8 59.2C24.9 60.3 25.7 61.3 26 62.4C24.8 61.8 24.1 60.7 23.8 59.2Z" fill="${ink.roseMid}"/>` +
  `<path d="M25.8 65.2C27.6 69 30.6 70.7 34 70.7C37.4 70.7 40.4 69 42.2 65.2C39.8 68.2 37.2 69.5 34 69.5C30.8 69.5 28.2 68.2 25.8 65.2Z" fill="${ink.roseDeep}" fill-opacity="0.35"/>`;
const SEPALS =
  `<path d="M34 70.2C31 70.6 28.4 72 26.8 74.4C29.8 74 32.4 72.8 34 71.4C35.6 72.8 38.2 74 41.2 74.4C39.6 72 37 70.6 34 70.2Z" fill="${ink.leafDeep}"/>`;

export const mothers_day = {
  parts: [
    {
      id: 'stem',
      draw: { d: 'M33 99.6C34.4 94.4 32.6 88.6 34 77', stroke: ink.stem, width: 1.3, length: 23, track: [[0.3, 0], [0.42, 1, 'out']] },
    },
    // One beat after another: the paper opens, the stem rises, the bud opens, both leaves, the sepals, the petals.
    leafPart('leaf-left', 33.5, 91, 9, -158, 0.45),
    leafPart('leaf-right', 33.3, 85.4, 8.2, -24, 0.45),
    { id: 'sepals', origin: HEAD, svg: head(SEPALS), scale: [[0.57, 0], [0.65, 1, 'back']] },
    bloom('outer-back', HEAD, OUTER_BACK, 0.66),
    // The bud rests under the paper, shown only once the landed paper covers it, so each opening flap uncovers it; once
    // the stem reaches it, it opens to full size about its own middle.
    {
      ...bloom('inner', HEAD, INNER, 0.37),
      origin: C,
      scale: [[0, 0.6], [0.37, 0.6], [0.49, 1, 'back']],
      rotate: [[0.37, -10], [0.49, 0, 'out']],
      opacity: [[0.1, 0], [0.12, 1]],
    },
    bloom('middle', HEAD, MIDDLE, 0.62),
    bloom('outer-front', HEAD, OUTER_FRONT, 0.66),
    {
      id: 'paper',
      origin: C,
      scale: [[0, 0.7], [0.12, 1, 'out']],
      rotate: [[0, -12], [0.14, 0, 'out']],
      opacity: [[0, 0], [0.08, 1, 'out']],
      parts: FLAPS.map(flap),
    },
  ],
};
