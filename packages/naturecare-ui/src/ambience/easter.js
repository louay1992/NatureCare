// عيد الفصح المجيد — «بيضة الفصح الملوّنة»: a painted egg lying on its side rolls a quarter turn along the edge and
// stands up, a coloured flower opening on its face as it turns, rocks once and rests between two tufts of grass beside
// «فصح مجيد».
import { evaluate, ink } from './core.js';

const f = (n) => n.toFixed(2);
// The egg, its flower and its shadow are drawn on their own grid and set K about the egg's foot (33, 98), so the egg
// weighs like the other scenes' main objects.
const K = 1.22;
const m = (x, y) => [+(33 + (x - 33) * K).toFixed(3), +(98 + (y - 98) * K).toFixed(3)];
const at = (x, y) => m(x, y).map(f).join(' ');

// The egg upright, its broad end down; it turns about O.
const O = m(33, 86.5);
const EGG = [
  [[33, 74.6], [38.3, 74.6], [41.6, 81.2], [41.6, 87.4]],
  [[41.6, 87.4], [41.6, 93.6], [37.9, 98], [33, 98]],
  [[33, 98], [28.1, 98], [24.4, 93.6], [24.4, 87.4]],
  [[24.4, 87.4], [24.4, 81.2], [27.7, 74.6], [33, 74.6]],
].map((curve) => curve.map(([x, y]) => m(x, y)));
const GROUND = 98;
const outline = `M${EGG[0][0].join(' ')}` + EGG.map(([, a, b, c]) => `C${a.join(' ')} ${b.join(' ')} ${c.join(' ')}`).join('') + 'Z';

// ---- the roll: the egg turns about O and rolls without slipping, so its lowest point always rests on the ground ----
const rim = EGG.flatMap(([p0, p1, p2, p3]) => Array.from({ length: 24 }, (_, i) => {
  const t = i / 24, u = 1 - t;
  return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k] - O[k]);
}));
/** How far below O the egg reaches when turned by deg. */
const reach = (deg) => {
  const a = (deg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
  return Math.max(...rim.map(([x, y]) => x * s + y * c));
};
/** The egg's middle (from O) and half its width when turned by deg, for its shadow. */
const span = (deg) => {
  const a = (deg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), xs = rim.map(([x, y]) => x * c - y * s);
  const lo = Math.min(...xs), hi = Math.max(...xs);
  return [(lo + hi) / 2, (hi - lo) / 2];
};
/** How far O has travelled along the ground when the egg is turned by deg (0 upright): the arc it has rolled. */
const rolled = (deg) => {
  const n = Math.max(1, Math.ceil(Math.abs(deg) / 1.5)), step = deg / n;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += reach(step * (i + 0.5));
  return (sum * step * Math.PI) / 180;
};
// Lying on its side, a quarter turn back; it rolls up past upright, rocks back and settles (damped).
const TURN = [[0.1, -90], [0.54, 5, 'inOut'], [0.65, -2.6, 'inOut'], [0.75, 1, 'inOut'], [0.84, 0, 'inOut']];
/** Keys on every frame the console samples (1/60 of the entrance), so the egg never slides or sinks between them. */
const sampled = (value) => {
  const keys = [];
  for (let k = 6; k <= 51; k++) keys.push([k / 60, Number(value(evaluate(TURN, k / 60)).toFixed(3))]);
  return keys;
};

// ---- the painted egg ----
/** The bands bow down toward the middle, around the shell (on the egg's own grid, before K). */
const bow = (x) => 1.3 * (1 - ((x - 33) / 12) ** 2);
const zigzag = (y, h, step) => {
  let d = '';
  for (let x = 21, up = false; x <= 45; x += step / 2, up = !up) d += `${d ? 'L' : 'M'}${at(x, (up ? y : y + h) + bow(x))}`;
  return d;
};
const dots = (y, gap, r) => Array.from({ length: 6 }, (_, i) => {
  const [x, cy] = m(33 + (i - 2.5) * gap, y + bow(33 + (i - 2.5) * gap));
  return `<circle cx="${f(x)}" cy="${f(cy)}" r="${f(r * K)}" fill="${ink.leaf}"/>`;
}).join('');
/** A band across the shell from y0 to y1, bowing like the others. */
const bandLine = (y) => `M${at(21, y)}Q${at(33, y + 2.6)} ${at(45, y)}`;
const SHELL = m(31.5, 83.5);
const egg =
  `<defs><radialGradient id="nc-amb-easter-shell" cx="${SHELL[0]}" cy="${SHELL[1]}" r="${f(14 * K)}" gradientUnits="userSpaceOnUse">` +
  `<stop offset="0" stop-color="${ink.ivory}"/><stop offset="0.55" stop-color="${ink.cream}"/><stop offset="1" stop-color="${ink.goldLight}"/></radialGradient>` +
  `<clipPath id="nc-amb-easter-clip"><path d="${outline}"/></clipPath></defs>` +
  `<path d="${outline}" fill="url(#nc-amb-easter-shell)"/>` +
  `<g clip-path="url(#nc-amb-easter-clip)">` +
  `<path d="${bandLine(77.6)}L${at(45, 80.4)}Q${at(33, 83)} ${at(21, 80.4)}Z" fill="${ink.rose}" fill-opacity="0.2"/>` +
  `<path d="${zigzag(77.9, 2.2, 3)}" stroke="${ink.rose}" stroke-width="1" stroke-linejoin="round" fill="none"/>` +
  `<path d="${bandLine(76.6)}${bandLine(81.4)}" stroke="${ink.roseDeep}" stroke-width="0.6" fill="none"/>` +
  `<path d="${bandLine(92.4)}${bandLine(96)}" stroke="${ink.leafDeep}" stroke-width="0.6" fill="none"/>` +
  dots(94.2, 3.1, 0.6) +
  `</g>` +
  `<path d="${outline}" stroke="${ink.goldDeep}" stroke-width="0.5" stroke-opacity="0.8" fill="none"/>`;

// The flower on its face: five petals, a centre of pollen, two leaves.
const FC = m(33, 86.4);
const petal = (deg, len, wid) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const pt = (x, y) => `${f(FC[0] + K * (x * c - y * s))} ${f(FC[1] + K * (x * s + y * c))}`;
  return `M${pt(0.6, 0)}C${pt(len * 0.35, wid)} ${pt(len * 0.95, wid * 0.95)} ${pt(len, 0)}C${pt(len * 0.95, -wid * 0.95)} ${pt(len * 0.35, -wid)} ${pt(0.6, 0)}Z`;
};
/** A small leaf from (x, y), pointing deg. */
const leaf = (x, y, len, deg) => {
  len *= K;
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), w = len * 0.34;
  const pt = (u, v) => `${f(x + u * c - v * s)} ${f(y + u * s + v * c)}`;
  return `M${pt(0, 0)}C${pt(len * 0.3, w)} ${pt(len * 0.75, w * 0.8)} ${pt(len, 0)}C${pt(len * 0.75, -w * 0.8)} ${pt(len * 0.3, -w)} ${pt(0, 0)}Z`;
};
const flower =
  `<path d="${leaf(FC[0] - 0.6 * K, FC[1] + 2 * K, 4.8, 152)}${leaf(FC[0] + 0.6 * K, FC[1] + 2 * K, 4.8, 28)}" fill="${ink.leaf}"/>` +
  `<path d="${[0, 72, 144, 216, 288].map((d) => petal(d - 90, 4.4, 1.9)).join('')}" fill="${ink.rose}"/>` +
  `<path d="${[0, 72, 144, 216, 288].map((d) => petal(d - 90, 3, 0.9)).join('')}" fill="${ink.petal}" fill-opacity="0.85"/>` +
  `<circle cx="${FC[0]}" cy="${FC[1]}" r="${f(1.35 * K)}" fill="${ink.pollen}"/>` +
  `<circle cx="${FC[0]}" cy="${FC[1]}" r="${f(0.5 * K)}" fill="${ink.goldDeep}"/>`;

/** A tuft of three blades growing from (x, GROUND). */
const tuft = (x, lean) =>
  `<path d="M${f(x - 1.4)} ${GROUND}Q${f(x - 2.2 + lean)} ${GROUND - 2.4} ${f(x - 3.2 + lean)} ${GROUND - 3.6}` +
  `M${x} ${GROUND}Q${f(x + lean * 0.4)} ${GROUND - 3.4} ${f(x + 0.6 + lean)} ${GROUND - 5.4}` +
  `M${f(x + 1.4)} ${GROUND}Q${f(x + 2 + lean)} ${GROUND - 2} ${f(x + 3 + lean)} ${GROUND - 3}" stroke="${ink.leaf}" stroke-width="0.8" stroke-linecap="round" fill="none"/>`;

export const easter = {
  parts: [
    // The grass the egg lay on springs up once it has rolled off.
    { id: 'tuft-start', origin: [19, GROUND], svg: tuft(19, -0.6), sy: [[0.32, 0], [0.44, 1, 'back']], opacity: [[0.32, 0], [0.36, 1]] },
    {
      id: 'shadow',
      origin: [O[0], GROUND],
      // Plain black at low opacity: a true darkening on every theme's band.
      svg: `<ellipse cx="${O[0]}" cy="${GROUND}" rx="${f(9.6 * K)}" ry="1.2" fill="${ink.shadow}" fill-opacity="0.32"/>`,
      tx: sampled((deg) => rolled(deg) + span(deg)[0]),
      sx: sampled((deg) => span(deg)[1] / span(0)[1]),
      opacity: [[0.02, 0], [0.12, 1, 'out']],
    },
    {
      id: 'egg',
      origin: O,
      svg: egg,
      rotate: sampled((deg) => deg),
      tx: sampled((deg) => rolled(deg)),
      ty: sampled((deg) => reach(0) - reach(deg)),
      opacity: [[0.02, 0], [0.12, 1, 'out']],
      parts: [
        {
          id: 'flower',
          origin: FC,
          svg: flower,
          opacity: [[0.3, 0], [0.52, 1, 'out']],
          scale: [[0.3, 0.6], [0.56, 1, 'back']],
        },
      ],
    },
    { id: 'tuft-end', origin: [47.6, GROUND], svg: tuft(47.6, 0.7), sy: [[0.52, 0], [0.64, 1, 'back']], opacity: [[0.52, 0], [0.56, 1]] },
  ],
};
