// رأس السنة الميلادية — «صفحة جديدة»: a small tear-off calendar rises into place, last year's page flips up over its
// header and away, uncovering the new year, then its fold leaves a green line drawn under the figure.
import { ink, ease } from './core.js';

// The calendar: a paper block (x 15–51, y 60–96) under a green header; each page hangs from a perforation at y 68.
const HINGE = [33, 68];
const PAGE = 'M15 68H51V93A3 3 0 0 1 48 96H18A3 3 0 0 1 15 93Z';
/** The paper of a page, a little warmer toward its foot (each layer keeps its own gradient). */
const paper = (id) =>
  `<defs><linearGradient id="nc-amb-new_year-${id}" x1="0" y1="68" x2="0" y2="96" gradientUnits="userSpaceOnUse">` +
  `<stop offset="0" stop-color="${ink.paper}"/><stop offset="1" stop-color="${ink.cream}"/></linearGradient></defs>`;
const perforation = `<path fill="none" d="M16.6 68.7H49.4" stroke="${ink.paperShade}" stroke-width="0.6" stroke-dasharray="0.7 0.9"/>`;
/** The days of the month, two rows of dots under the figure in a stone ink that holds on the paper: the page reads as a
 * calendar even without a year. */
const foot = `<path fill="none" d="${[90.3, 92.7].map((y) => Array.from({ length: 7 }, (_, i) => `M${21 + i * 4} ${y}h0`).join('')).join('')}" ` +
  `stroke="${ink.stoneShade}" stroke-width="1.3" stroke-linecap="round"/>`;
const ring = (x) =>
  `<circle cx="${x}" cy="63.3" r="1.1" fill="${ink.inkDark}"/>` +
  `<rect fill="none" x="${x - 1.1}" y="56.8" width="2.2" height="7.3" rx="1.1" stroke="${ink.gold}" stroke-width="0.9"/>`;
const YEAR = { x: 15, y: 73.9, w: 36, size: 9.6, color: ink.inkDark };

// Last year's page turns about the perforation in one motion, from lying flat (sy 1) to over the header (sy -0.42):
// its printed face shows until it is edge-on, then its blank back.
const FLIP = [0.2, 0.52];
const FLAT = 1, OVER = -0.42;
const edgeOn = (() => {
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const t = (lo + hi) / 2;
    if (FLAT + (OVER - FLAT) * ease('inOut', t) > 0) lo = t; else hi = t;
  }
  return +(FLIP[0] + lo * (FLIP[1] - FLIP[0])).toFixed(4);
})();
const face = (shown) => (shown ? [[edgeOn, 1], [edgeOn + 0.002, 0]] : [[edgeOn, 0], [edgeOn + 0.002, 1]]);

export const new_year = {
  parts: [
    {
      // Set 0.84 about the foot of the block, so its paper weighs no more than the other scenes' main objects.
      id: 'calendar',
      origin: [33, 97.6],
      scale: [[0, 0.84]],
      ty: [[0, 9], [0.2, 0, 'out']],
      opacity: [[0, 0], [0.1, 1, 'out']],
      parts: [
        {
          id: 'block',
          svg:
            paper('page') +
            `<path d="M15.8 61.6H51.8V95.6A3 3 0 0 1 48.8 97.6H18.8A3 3 0 0 1 15.8 95.6Z" fill="${ink.paperShade}" fill-opacity="0.55"/>` +
            `<rect x="15" y="60" width="36" height="36" rx="3" fill="url(#nc-amb-new_year-page)" stroke="${ink.paperShade}" stroke-width="0.8"/>` +
            `<path d="M15 68V63A3 3 0 0 1 18 60H48A3 3 0 0 1 51 63V68Z" fill="${ink.leafDeep}"/>` +
            `<path fill="none" d="M15.4 68H50.6" stroke="${ink.pineDeep}" stroke-width="0.6"/>` +
            perforation + foot + ring(24.5) + ring(41.5),
        },
        { id: 'year', text: { ...YEAR, value: 'year' } },
        {
          id: 'underline',
          draw: { d: 'M42.6 87.3C37.4 88 30.4 86.6 23.8 87.5', stroke: ink.leafDeep, width: 1.4, length: 19.5, track: [[0.56, 0], [0.76, 1, 'out']] },
        },
        {
          id: 'old-page',
          origin: HINGE,
          sy: [[FLIP[0], FLAT], [FLIP[1], OVER, 'inOut']],
          ty: [[0.46, 0], [0.6, -3.5, 'in']],
          // It fades as it lifts away, faster toward the end, so it reads as leaving rather than dissolving in place.
          opacity: [[0.5, 1], [0.6, 0, 'in']],
          parts: [
            {
              id: 'old-face',
              opacity: face(true),
              svg: paper('old') + `<path d="${PAGE}" fill="url(#nc-amb-new_year-old)" stroke="${ink.paperShade}" stroke-width="0.6"/>` + perforation + foot,
              parts: [
                { id: 'old-year', text: { ...YEAR, value: 'previousYear' } },
                { id: 'old-shade', svg: `<path d="${PAGE}" fill="${ink.inkDark}"/>`, opacity: [[FLIP[0], 0], [edgeOn, 0.32, 'in']] },
              ],
            },
            {
              id: 'old-back',
              opacity: face(false),
              svg: `<path d="${PAGE}" fill="${ink.paperShade}" stroke="${ink.paperShade}" stroke-width="0.6"/>`,
              parts: [{ id: 'old-back-shade', svg: `<path d="${PAGE}" fill="${ink.inkDark}"/>`, opacity: [[edgeOn, 0.3], [FLIP[1], 0.08, 'out']] }],
            },
          ],
        },
      ],
    },
  ],
};
