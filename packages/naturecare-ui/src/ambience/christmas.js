// الميلاد — «نجمة الشباك»: a pine branch rises into place along the bottom edge, a folded paper star opens above it with
// a small turn, then its heart lights once and rests at a soft glow beside «ميلاد مجيد».
import { ink } from './core.js';

const f = (n) => n.toFixed(2);

/** A point and its direction on a cubic curve. */
const onCurve = ([p0, p1, p2, p3], t) => {
  const u = 1 - t;
  const at = (i) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i];
  const dir = (i) => 3 * u * u * (p1[i] - p0[i]) + 6 * u * t * (p2[i] - p1[i]) + 3 * t * t * (p3[i] - p2[i]);
  const dx = dir(0), dy = dir(1), n = Math.hypot(dx, dy);
  return [at(0), at(1), dx / n, dy / n];
};
/** Short needles along a twig, leaning toward its tip, on both sides; shorter near the tip, never two alike. */
const needles = (curve, count, from, spread, len, seed) => {
  let d = '';
  for (let i = 0; i < count; i++) {
    const t = from + ((1 - from) * i) / (count - 1);
    const [x, y, dx, dy] = onCurve(curve, t);
    for (const side of [-1, 1]) {
      const jitter = Math.sin((i * 2 + side + seed) * 12.9898) * 0.5; // the same on every render
      const l = len * (1 - 0.4 * t) * (1 + jitter * 0.3);
      const a = (side * (spread + jitter * 14) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      d += `M${f(x)} ${f(y)}l${f((dx * c - dy * s) * l)} ${f((dx * s + dy * c) * l)}`;
    }
  }
  return d;
};
const curvePath = ([a, b, c, d]) => `M${a[0]} ${a[1]}C${b[0]} ${b[1]} ${c[0]} ${c[1]} ${d[0]} ${d[1]}`;

// Fewer, longer needles, so the branch reads as a conifer's silhouette on every theme: the under-needles in pine, the
// top ones in the light conifer green, over a pale bark twig.
const STEM = [[3, 100.5], [14, 95.6], [31, 92.9], [49.5, 90.6]];
const TWIG = [[24.5, 93.8], [27.5, 91.6], [31, 89.6], [35.5, 88.4]];
const branch = (twig) =>
  `<path d="${needles(twig, 7, 0.12, 62, 4.8, 3)}${needles(STEM, 18, 0.1, 62, 6.2, 1)}" stroke="${ink.pine}" stroke-width="0.9" stroke-linecap="round"/>` +
  `<path d="${curvePath(STEM)}${curvePath(twig)}" stroke="${ink.stoneShade}" stroke-width="1.1" stroke-linecap="round" fill="none"/>` +
  `<path d="${needles(twig, 7, 0.18, 36, 4.4, 7)}${needles(STEM, 18, 0.13, 36, 5.5, 5)}" stroke="${ink.pineLight}" stroke-width="0.9" stroke-linecap="round"/>`;

// The paper star: each point folded along its ridge, one half lit and the other in shade, edged in thin gold.
const S = [32, 70.4];
const OUTER = 11.6, INNER = 5.35;
const vertex = (r, k) => {
  const a = ((-90 + k * 36) * Math.PI) / 180;
  return [S[0] + r * Math.cos(a), S[1] + r * Math.sin(a)];
};
const star = () => {
  let lit = '', shade = '', ridges = '', outline = '';
  for (let i = 0; i < 5; i++) {
    const tip = vertex(OUTER, 2 * i), before = vertex(INNER, 2 * i - 1), after = vertex(INNER, 2 * i + 1);
    const c = `${S[0]} ${S[1]}`;
    shade += `M${c}L${f(before[0])} ${f(before[1])}L${f(tip[0])} ${f(tip[1])}Z`;
    lit += `M${c}L${f(tip[0])} ${f(tip[1])}L${f(after[0])} ${f(after[1])}Z`;
    ridges += `M${c}L${f(tip[0])} ${f(tip[1])}`;
    outline += `${i === 0 ? 'M' : 'L'}${f(tip[0])} ${f(tip[1])}L${f(after[0])} ${f(after[1])}`;
  }
  return `<path d="${lit}" fill="${ink.paper}"/><path d="${shade}" fill="${ink.paperShade}"/>` +
    `<path d="${ridges}" stroke="${ink.gold}" stroke-width="0.5" stroke-linecap="round"/>` +
    `<path d="${outline}Z" stroke="${ink.gold}" stroke-width="0.6" stroke-linejoin="round" fill="none"/>`;
};
const light = (id, r, stops) =>
  `<defs><radialGradient id="${id}" cx="${S[0]}" cy="${S[1]}" r="${r}" gradientUnits="userSpaceOnUse">` +
  stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('') +
  `</radialGradient></defs><circle cx="${S[0]}" cy="${S[1]}" r="${r}" fill="url(#${id})"/>`;

export const christmas = {
  parts: [
    {
      id: 'branch',
      origin: [6, 99],
      svg: branch(TWIG),
      ty: [[0, 10], [0.26, 0, 'out']],
      rotate: [[0, 5], [0.28, 0, 'out']],
      opacity: [[0, 0], [0.1, 1, 'out']],
    },
    {
      id: 'halo',
      glow: true,
      svg: light('nc-amb-christmas-halo', 18, [[0, ink.goldLight, 0.34], [0.5, ink.amber, 0.12], [1, ink.amber, 0]]),
      opacity: [[0.52, 0], [0.64, 1, 'out'], [0.84, 0.7, 'inOut']],
    },
    {
      id: 'star',
      origin: S,
      ty: [[0.22, -3], [0.5, 0, 'out']],
      sx: [[0.22, 0.04], [0.5, 1, 'inOut']],
      rotate: [[0.22, -22], [0.54, 0, 'out']],
      opacity: [[0.22, 0], [0.28, 1, 'out']],
      parts: [
        { id: 'paper', svg: star() },
        {
          id: 'heart',
          glow: true,
          svg: light('nc-amb-christmas-heart', 7, [[0, ink.ivory, 0.95], [0.35, ink.goldLight, 0.7], [1, ink.amber, 0]]),
          scale: [[0.52, 0.5], [0.62, 1.15, 'out'], [0.84, 0.9, 'inOut']],
          opacity: [[0.52, 0], [0.62, 1, 'out'], [0.84, 0.55, 'inOut']],
          origin: S,
        },
      ],
    },
  ],
};
