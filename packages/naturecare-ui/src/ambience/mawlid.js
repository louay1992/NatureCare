// المولد النبوي — «نور المشربية»: an eight-pointed rosette draws itself in gold, a warm beam passes behind it once so its
// shadow slides across the edge of the card, then the light settles behind the rosette beside «مولد نبوي مبارك».
import { ink, starPath } from './core.js';

const C = [30, 76];
const R = 18;
const f = (n) => n.toFixed(2);
const polar = (r, deg) => [C[0] + r * Math.cos((deg * Math.PI) / 180), C[1] + r * Math.sin((deg * Math.PI) / 180)];
const H = R * Math.SQRT1_2; // half the side of the upright square
const INNER = H / Math.cos(Math.PI / 8); // where the two squares cross
const RING = 9;

const DIAMOND = `M${C[0]} ${C[1] - R}L${C[0] + R} ${C[1]}L${C[0]} ${C[1] + R}L${C[0] - R} ${C[1]}Z`;
const SQUARE = `M${f(C[0] - H)} ${f(C[1] - H)}H${f(C[0] + H)}V${f(C[1] + H)}H${f(C[0] - H)}Z`;
const CIRCLE = `M${C[0]} ${C[1] - RING}A${RING} ${RING} 0 1 1 ${C[0]} ${C[1] + RING}A${RING} ${RING} 0 1 1 ${C[0]} ${C[1] - RING}`;

/** The rays from where the squares cross to the ring, the small star at the heart and the tiles in the notches. */
const inner = (color, tiles) => {
  let rays = '', tile = '';
  for (let k = 0; k < 8; k++) {
    const deg = 22.5 + k * 45;
    const [x1, y1] = polar(INNER, deg), [x2, y2] = polar(RING, deg);
    rays += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
    const point = k * 45; // a tile inside each point of the star
    const [a, b] = polar(13.2, point), [c, d] = polar(16.4, point);
    const [e, g] = polar(14.6, point - 4.6), [h, i] = polar(14.6, point + 4.6);
    tile += `M${f(a)} ${f(b)}L${f(e)} ${f(g)}L${f(c)} ${f(d)}L${f(h)} ${f(i)}Z`;
  }
  return `<path d="${rays}" stroke="${color}" stroke-width="0.55" stroke-linecap="round" fill="none"/>` +
    `<path d="${starPath(C[0], C[1], 5.4, 2.7, 8, -90)}" stroke="${color}" stroke-width="0.55" stroke-linejoin="round" fill="none"/>` +
    `<path d="${tile}" fill="${tiles}"/>`;
};
const lines = (color) =>
  `<path d="${DIAMOND}${SQUARE}" stroke="${color}" stroke-width="0.8" stroke-linejoin="round" fill="none"/>` +
  `<path d="${CIRCLE}" stroke="${color}" stroke-width="0.65" fill="none"/>` + inner(color, color);

export const mawlid = {
  parts: [
    {
      id: 'glow',
      glow: true,
      origin: C,
      svg:
        `<defs><radialGradient id="nc-amb-mawlid-glow" cx="${C[0]}" cy="${C[1]}" r="24" gradientUnits="userSpaceOnUse">` +
        `<stop offset="0" stop-color="${ink.goldLight}" stop-opacity="0.36"/><stop offset="0.5" stop-color="${ink.amber}" stop-opacity="0.14"/>` +
        `<stop offset="1" stop-color="${ink.amber}" stop-opacity="0"/></radialGradient></defs>` +
        `<circle cx="${C[0]}" cy="${C[1]}" r="24" fill="url(#nc-amb-mawlid-glow)"/>`,
      scale: [[0.62, 0.7], [0.88, 1, 'out']],
      opacity: [[0.62, 0], [0.88, 1, 'out']],
    },
    {
      // A soft shaft of light falling from the window at the top of the end edge: a long ellipse whose light fades on
      // every side, so neither its sides nor its ends ever show a hard line. It keeps moving whenever it shows, stays
      // under the rank pill of the wide card, and has faded before it reaches the title (x 60).
      id: 'beam',
      glow: true,
      svg:
        `<defs><radialGradient id="nc-amb-mawlid-beam" cx="0" cy="0" r="60" gradientUnits="userSpaceOnUse">` +
        `<stop offset="0" stop-color="${ink.goldLight}" stop-opacity="0.5"/><stop offset="0.45" stop-color="${ink.amber}" stop-opacity="0.26"/>` +
        `<stop offset="1" stop-color="${ink.amber}" stop-opacity="0"/></radialGradient></defs>` +
        `<g transform="translate(${C[0]} ${C[1] + 6}) rotate(-22) scale(0.2 0.8)"><circle r="60" fill="url(#nc-amb-mawlid-beam)"/></g>`,
      tx: [[0.34, -52], [0.72, 30, 'inOut']],
      opacity: [[0.4, 0], [0.48, 1, 'out'], [0.58, 1], [0.7, 0, 'inOut']],
    },
    {
      // Plain black at low opacity: a true darkening on every theme's band. It slides opposite the beam, far enough to
      // read as the rosette's own shadow.
      id: 'shadow',
      svg: lines(ink.shadow),
      ty: [[0, 1.8]],
      tx: [[0.38, 4], [0.7, -2.4, 'inOut'], [0.82, -1.4, 'out']],
      opacity: [[0.36, 0], [0.46, 0.34, 'out'], [0.82, 0.3, 'inOut']],
    },
    { id: 'diamond', draw: { d: DIAMOND, stroke: ink.gold, width: 0.8, length: 102.5, track: [[0.02, 0], [0.24, 1, 'out']] } },
    { id: 'square', draw: { d: SQUARE, stroke: ink.gold, width: 0.8, length: 102.5, track: [[0.1, 0], [0.32, 1, 'out']] } },
    { id: 'ring', draw: { d: CIRCLE, stroke: ink.gold, width: 0.65, length: 57, track: [[0.2, 0], [0.36, 1, 'out']] } },
    {
      id: 'heart',
      origin: C,
      svg: inner(ink.gold, ink.goldLight),
      scale: [[0.3, 0.6], [0.44, 1, 'out']],
      opacity: [[0.3, 0], [0.4, 1, 'out']],
    },
  ],
};
