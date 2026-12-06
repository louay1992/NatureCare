// ذكرى انضمام المسوّقة — «ختم السنة»: a wooden stamp drops onto the card's corner, presses once and lifts away,
// leaving a gold seal of her completed years, tilted like a real stamp, whose two little stars catch last. Her own card
// only. The stamp comes down toward the card (it grows smaller as it nears it) rather than across it, so it never passes
// behind the rank pill, whose bottom is only 11 units above the stamp's handle on the wide card (core.js).
import { ink, starPath } from './core.js';

const f = (n) => n.toFixed(2);

// ---- the impression, drawn upright about C and tilted as a whole ----
const C = [32, 77];
const R = 16;
const TILT = -12;
/** An arc of the seal's rim, a touch uneven like real ink (degrees, 0 to the right, clockwise). */
const rim = (r, from, to, wobble) => {
  let d = '';
  for (let a = from, i = 0; a <= to + 0.01; a += (to - from) / Math.ceil((to - from) / 6), i++) {
    const t = (a * Math.PI) / 180, rr = r + wobble * (Math.sin(3 * t + 0.7) * 0.25 + Math.sin(5 * t + 2.1) * 0.14);
    d += `${i ? 'L' : 'M'}${f(C[0] + rr * Math.cos(t))} ${f(C[1] + rr * Math.sin(t))}`;
  }
  return d;
};
const seal =
  // The outer rim in three strokes with hairline breaks, each inked a little differently.
  `<path d="${rim(R, -82, 34, 0.8)}" stroke="${ink.goldLight}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>` +
  `<path d="${rim(R, 39, 156, 0.8)}" stroke="${ink.goldLight}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.82" fill="none"/>` +
  `<path d="${rim(R, 161, 274, 0.8)}" stroke="${ink.goldLight}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.94" fill="none"/>` +
  `<path d="${rim(R - 2.8, -60, 214, 0.6)}" stroke="${ink.goldLight}" stroke-width="0.6" stroke-linecap="round" stroke-opacity="0.7" fill="none"/>` +
  `<path d="${rim(R - 2.8, 222, 292, 0.6)}" stroke="${ink.goldLight}" stroke-width="0.6" stroke-linecap="round" stroke-opacity="0.55" fill="none"/>`;
/** The completed years, in the apps' bold Arabic face, whose digits' middle sits 0.58 em below the top of the line. */
const SIZE = 13;
const star = (side, at) => {
  const x = C[0] + side * 10.6, y = C[1];
  return {
    id: side < 0 ? 'star-start' : 'star-end',
    origin: [x, y],
    svg: `<path d="${starPath(x, y, 1.8, 0.76, 5)}" fill="${ink.goldLight}"/>`,
    scale: [[at, 0], [at + 0.12, 1, 'back']],
    rotate: [[at, -40], [at + 0.14, 0, 'out']],
  };
};

// ---- the stamp, drawn where it presses: a turned wooden handle, a copper block, the inked rubber ----
const FOOT = [32, 93.4];
const stamp =
  `<path d="M29.4 67.2C30.6 69.4 30.8 72.4 29.8 75.8H34.2C33.2 72.4 33.4 69.4 34.6 67.2Z" fill="${ink.wood}"/>` +
  `<circle cx="32" cy="63.4" r="4.6" fill="${ink.wood}"/>` +
  `<path d="M28.9 62.2A3.4 3.4 0 0 1 31.6 59.6" stroke="${ink.copper}" stroke-width="0.6" stroke-linecap="round" stroke-opacity="0.7" fill="none"/>` +
  `<rect x="27.4" y="75.4" width="9.2" height="3.8" rx="1" fill="${ink.copperDeep}"/>` +
  `<rect x="15" y="79" width="34" height="11.6" rx="2" fill="${ink.copper}"/>` +
  `<path d="M16.6 80.6H47.4" stroke="${ink.gold}" stroke-width="0.6" stroke-linecap="round" stroke-opacity="0.6" fill="none"/>` +
  `<rect x="15.8" y="90.4" width="32.4" height="3" rx="0.8" fill="${ink.copperDeep}"/>` +
  `<path d="M16.6 93.2H47.4" stroke="${ink.gold}" stroke-width="0.6" stroke-linecap="round" fill="none"/>`;

export const membership = {
  parts: [
    {
      id: 'impression',
      origin: C,
      svg: seal,
      text: { x: C[0] - 10, y: C[1] - SIZE * 0.58, w: 20, size: SIZE, color: ink.goldLight, value: 'years' },
      rotate: [[0, TILT]],
      // It shows as the stamp lifts off it, still a little spread, and settles.
      opacity: [[0.41, 0], [0.46, 1, 'out']],
      scale: [[0.41, 1.12], [0.64, 1, 'out']],
      parts: [star(-1, 0.6), star(1, 0.66)],
    },
    {
      // The press: one thin ring of light runs out from under the stamp and fades; the print itself shows as it lifts.
      id: 'press',
      glow: true,
      origin: C,
      svg: `<circle cx="${C[0]}" cy="${C[1]}" r="${R + 1}" stroke="${ink.goldLight}" stroke-width="0.8" fill="none"/>`,
      scale: [[0.24, 1], [0.44, 1.3, 'out']],
      opacity: [[0.24, 0], [0.26, 0.55, 'out'], [0.44, 0, 'out']],
    },
    {
      id: 'stamp',
      origin: [32, 86],
      // It drops toward the card, gathering speed, presses, then lifts off the print from rest and fades as it rises.
      scale: [[0, 1.2], [0.24, 1, 'in'], [0.4, 1], [0.62, 1.14, 'inOut']],
      ty: [[0, -2], [0.24, 0, 'in'], [0.4, 0], [0.62, -12, 'inOut']],
      rotate: [[0, 5], [0.24, 0, 'in'], [0.4, 0], [0.62, -7, 'inOut']],
      opacity: [[0.02, 0], [0.1, 1, 'out'], [0.44, 1], [0.56, 0, 'out']],
      parts: [
        {
          // The press squashes it a little on the print.
          id: 'stamp-body',
          origin: FOOT,
          svg: stamp,
          sy: [[0.24, 1], [0.27, 0.9, 'out'], [0.32, 1.02, 'inOut'], [0.36, 1, 'inOut']],
          sx: [[0.24, 1], [0.27, 1.05, 'out'], [0.32, 0.99, 'inOut'], [0.36, 1, 'inOut']],
        },
      ],
    },
  ],
};
