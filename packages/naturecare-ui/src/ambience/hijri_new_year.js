// رأس السنة الهجرية — «هلال المحرّم»: one gold ink stroke draws the crescent in a single motion, a faint gold fills it,
// the Hijri year rises into its opening, then a small star beside its upper tip twinkles once and rests.
import { ink, starPath } from './core.js';

// The crescent: the outer circle less the inner one, set off toward the title; they meet at its two tips. Its horns
// open toward «عام هجري مبارك» and embrace the year: the emblem form of the هلال, chosen on purpose over the young moon's
// mirror image (lit on its right) seen over Damascus, which would turn the year toward the card's rounded corner.
// The whole drawing is set 0.9 about its foot (34, 94), so it settles under the chips and the rank pill (core.js).
const K = 0.9, FOOT = [34, 94];
const at = (x, y) => [FOOT[0] + (x - FOOT[0]) * K, FOOT[1] + (y - FOOT[1]) * K];
const f = (n) => +n.toFixed(2);
const OUTER = { c: at(34, 74), r: 19 * K }, INNER = { c: at(41, 70), r: 15.5 * K };
const [TOP, BOTTOM] = (() => {
  const [x0, y0] = OUTER.c, [x1, y1] = INNER.c, dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  const a = (OUTER.r ** 2 - INNER.r ** 2 + d * d) / (2 * d), h = Math.sqrt(OUTER.r ** 2 - a * a);
  const mx = x0 + (a * dx) / d, my = y0 + (a * dy) / d;
  return [[f(mx + (h * dy) / d), f(my - (h * dx) / d)], [f(mx - (h * dy) / d), f(my + (h * dx) / d)]];
})();
const CRESCENT = `M${TOP[0]} ${TOP[1]}A${f(OUTER.r)} ${f(OUTER.r)} 0 1 0 ${BOTTOM[0]} ${BOTTOM[1]}A${f(INNER.r)} ${f(INNER.r)} 0 1 1 ${TOP[0]} ${TOP[1]}`;
const LENGTH = 141 * K;
// The star sits beside the upper tip, just under the envelope's top.
const STAR = [45.4, 59.6];
const LIGHT = at(30, 77).map(f);
const YEAR = (() => { const [x, y] = at(32, 66); return { x: f(x), y: f(y), w: f(23 * K), size: 7 }; })();

export const hijri_new_year = {
  parts: [
    {
      id: 'moonlight',
      glow: true,
      svg:
        `<defs><radialGradient id="nc-amb-hijri_new_year-moonlight" cx="${LIGHT[0]}" cy="${LIGHT[1]}" r="22" gradientUnits="userSpaceOnUse">` +
        `<stop offset="0" stop-color="${ink.goldLight}" stop-opacity="0.2"/><stop offset="1" stop-color="${ink.goldLight}" stop-opacity="0"/></radialGradient></defs>` +
        `<circle cx="${LIGHT[0]}" cy="${LIGHT[1]}" r="22" fill="url(#nc-amb-hijri_new_year-moonlight)"/>`,
      opacity: [[0.4, 0], [0.62, 1, 'out']],
    },
    {
      id: 'fill',
      svg:
        // A faint even wash of gold: the inside stays the band's own colour, only lighter.
        `<path d="${CRESCENT}Z" fill="${ink.goldLight}" fill-opacity="0.14"/>`,
      opacity: [[0.42, 0], [0.62, 1, 'out']],
    },
    {
      id: 'stroke',
      draw: { d: CRESCENT, stroke: ink.gold, width: 1.6, length: LENGTH, track: [[0.02, 0], [0.48, 1, 'inOut']] },
    },
    {
      id: 'year',
      text: { ...YEAR, color: ink.goldLight, value: 'year' },
      ty: [[0.54, 3], [0.76, 0, 'out']],
      opacity: [[0.54, 0], [0.72, 1, 'out']],
    },
    {
      id: 'star',
      origin: STAR,
      scale: [[0.72, 0.2], [0.8, 1.35, 'out'], [0.9, 1, 'inOut']],
      opacity: [[0.72, 0], [0.78, 1, 'out']],
      parts: [
        {
          id: 'star-glint',
          glow: true,
          svg:
            `<defs><radialGradient id="nc-amb-hijri_new_year-glint" cx="${STAR[0]}" cy="${STAR[1]}" r="4" gradientUnits="userSpaceOnUse">` +
            `<stop offset="0" stop-color="${ink.goldLight}" stop-opacity="0.55"/><stop offset="1" stop-color="${ink.goldLight}" stop-opacity="0"/></radialGradient></defs>` +
            `<circle cx="${STAR[0]}" cy="${STAR[1]}" r="4" fill="url(#nc-amb-hijri_new_year-glint)"/>`,
          opacity: [[0.76, 1], [0.9, 0.55, 'inOut']],
        },
        { id: 'star-shape', svg: `<path d="${starPath(STAR[0], STAR[1], 2.4, 1, 5)}" fill="${ink.goldLight}"/>` },
      ],
    },
  ],
};
