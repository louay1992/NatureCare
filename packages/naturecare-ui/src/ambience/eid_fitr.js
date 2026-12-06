// عيد الفطر — «عيدِك ياسمين»: a slender branch grows from the corner, its leaves open as it passes, then three Damascene
// jasmine blooms open one after another along it, beside «فطر سعيد», on the edge where Ramadan's lantern faded.
import { ink } from './core.js';

const f = (n) => n.toFixed(2);
// The scene is drawn on its own grid and set 0.94 about the branch's root (3, 101), so it settles under the chips and
// the rank pill and clear of the title (core.js: the envelope).
const K = 0.94;
const m = (x, y) => [+(3 + (x - 3) * K).toFixed(2), +(101 + (y - 101) * K).toFixed(2)];
const path = (points) => points.map(([cmd, ...xy]) => cmd + xy.reduce((out, v, i) => (i % 2 ? out : [...out, m(v, xy[i + 1]).join(' ')]), []).join(' ')).join('');
/** A point of a shape drawn along +x from (cx, cy), turned by deg. */
const turned = (cx, cy, deg) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return (x, y) => `${f(cx + x * c - y * s)} ${f(cy + x * s + y * c)}`;
};

/** One petal: oval, a little pointed, its base at the bloom's heart. */
const petal = (cx, cy, len, wid, deg) => {
  const pt = turned(cx, cy, deg);
  return `M${pt(0, 0)}C${pt(len * 0.32, wid)} ${pt(len * 0.8, wid * 0.82)} ${pt(len, 0)}` +
    `C${pt(len * 0.8, -wid * 0.82)} ${pt(len * 0.32, -wid)} ${pt(0, 0)}Z`;
};
/** The shaded side of a petal, so the five read as a slight pinwheel. */
const petalShade = (cx, cy, len, wid, deg) => {
  const pt = turned(cx, cy, deg);
  return `M${pt(0, 0)}C${pt(len * 0.32, wid)} ${pt(len * 0.8, wid * 0.82)} ${pt(len, 0)}` +
    `C${pt(len * 0.72, wid * 0.3)} ${pt(len * 0.3, wid * 0.28)} ${pt(0, 0)}Z`;
};
const bloom = (cx, cy, len, turn) => {
  const sizes = [1, 0.94, 1.02, 0.96, 0.99];
  let petals = '', shades = '';
  for (let i = 0; i < 5; i++) {
    const deg = turn + i * 72, l = len * sizes[i];
    petals += `<path d="${petal(cx, cy, l, l * 0.38, deg)}" fill="${ink.jasmine}"/>`;
    shades += `<path d="${petalShade(cx, cy, l, l * 0.38, deg)}" fill="${ink.woolShade}" fill-opacity="0.45"/>`;
  }
  return petals + shades +
    `<circle cx="${cx}" cy="${cy}" r="${f(len * 0.2)}" fill="${ink.pollen}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${f(len * 0.08)}" fill="${ink.goldDeep}"/>`;
};
/** A small jasmine leaf from its stalk, pointing deg. */
const leaf = (x, y, len, deg) => {
  const pt = turned(x, y, deg), w = len * 0.3;
  return `<path d="M${pt(0, 0)}C${pt(len * 0.28, w)} ${pt(len * 0.7, w * 0.85)} ${pt(len, 0)}C${pt(len * 0.7, -w * 0.85)} ${pt(len * 0.28, -w)} ${pt(0, 0)}Z" fill="${ink.leaf}"/>` +
    `<path d="M${pt(0, 0)}C${pt(len * 0.28, w)} ${pt(len * 0.7, w * 0.85)} ${pt(len, 0)}C${pt(len * 0.6, w * 0.1)} ${pt(len * 0.3, w * 0.1)} ${pt(0, 0)}Z" fill="${ink.leafDeep}" fill-opacity="0.55"/>`;
};
/** A closed bud, its tip blushed as Damascene jasmine buds are. */
const bud = (x, y, len, deg) => {
  const pt = turned(x, y, deg), w = len * 0.24;
  return `<path d="M${pt(0, 0)}C${pt(len * 0.1, w * 1.4)} ${pt(len * 0.7, w * 1.2)} ${pt(len, 0)}C${pt(len * 0.7, -w * 1.2)} ${pt(len * 0.1, -w * 1.4)} ${pt(0, 0)}Z" fill="${ink.jasmine}"/>` +
    `<path d="M${pt(len * 0.55, w * 1.05)}C${pt(len * 0.8, w * 0.8)} ${pt(len * 0.95, w * 0.3)} ${pt(len, 0)}C${pt(len * 0.95, -w * 0.3)} ${pt(len * 0.8, -w * 0.8)} ${pt(len * 0.55, -w * 1.05)}Z" fill="${ink.petal}" fill-opacity="0.9"/>`;
};
/** A leaf that opens from its stalk once the branch has grown past it. */
const leafPart = (id, [x, y], len, deg, at) => ({
  id, origin: [x, y], svg: leaf(x, y, len * K, deg),
  // A short pop, so the next leaf only opens as this one settles behind the growing tip.
  scale: [[at, 0], [at + 0.07, 1, 'back']],
  rotate: [[at, -24], [at + 0.08, 0, 'out']],
});
/** A bloom on its short stalk: the stalk grows, then the petals open with a small turn. */
const bloomPart = (id, [sx, sy], [cx, cy], len, turn, at) => ({
  id,
  parts: [
    { id: `${id}-stalk`, draw: { d: `M${sx} ${sy}L${cx} ${cy}`, stroke: ink.stem, width: 0.8, length: f(Math.hypot(cx - sx, cy - sy) + 0.5), track: [[at - 0.06, 0], [at + 0.02, 1, 'out']] } },
    {
      id: `${id}-flower`, origin: [cx, cy], svg: bloom(cx, cy, len * K, turn),
      scale: [[at, 0], [at + 0.16, 1, 'back']],
      rotate: [[at, -32], [at + 0.2, 0, 'out']],
    },
  ],
});

export const eid_fitr = {
  parts: [
    {
      id: 'branch',
      draw: {
        d: path([['M', 3, 101], ['C', 7, 93, 11, 88, 18, 84], ['C', 26, 79.5, 33, 77, 38, 71], ['C', 41, 67.5, 43, 65.5, 46, 63]]),
        stroke: ink.stem, width: 1.4, length: f(59.5 * K), track: [[0.02, 0], [0.38, 1, 'out']],
      },
    },
    leafPart('leaf-1', m(8.6, 91.4), 6.6, -150, 0.05),
    leafPart('leaf-2', m(21.4, 82), 6.2, -100, 0.1),
    leafPart('leaf-3', m(37.4, 72.2), 6, 32, 0.18),
    // The bud on its little stalk opens once the leaves behind the tip have settled, before the first bloom.
    {
      id: 'bud', origin: m(26.4, 79.4),
      svg: `<path d="M${m(26.4, 79.4).join(' ')}L${m(27.2, 75.4).join(' ')}" stroke="${ink.stem}" stroke-width="0.7" stroke-linecap="round"/>${bud(...m(27.2, 75.6), 4.4 * K, -78)}`,
      scale: [[0.26, 0], [0.38, 1, 'back']],
      rotate: [[0.26, 18], [0.4, 0, 'out']],
    },
    leafPart('leaf-4', m(41.8, 67), 5.6, -128, 0.24),
    bloomPart('bloom-1', m(13.2, 86.6), m(14.2, 75), 6.5, -78, 0.36),
    bloomPart('bloom-2', m(30, 78.4), m(33.4, 86.6), 7.6, -60, 0.5),
    bloomPart('bloom-3', m(46, 63), m(47.8, 60.4), 7.2, -84, 0.64),
  ],
};
