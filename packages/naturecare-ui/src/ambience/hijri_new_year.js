// رأس السنة الهجرية — «هلال المحرّم»: one gold ink stroke draws the crescent in a single motion, a faint gold fills it,
// the Hijri year rises into its opening, then a small star beside its upper tip twinkles once and rests.
import { ink, starPath } from './core.js';

// The crescent: the outer circle (34, 74) r 19 less the inner circle (41, 70) r 15.5; they meet at its two tips.
const CRESCENT = 'M36.51 55.17A19 19 0 1 0 51.5 81.4A15.5 15.5 0 1 1 36.51 55.17';
const STAR = [46.6, 55.4];

export const hijri_new_year = {
  parts: [
    {
      id: 'moonlight',
      glow: true,
      svg:
        `<defs><radialGradient id="nc-amb-hijri_new_year-moonlight" cx="30" cy="77" r="24" gradientUnits="userSpaceOnUse">` +
        `<stop offset="0" stop-color="${ink.goldLight}" stop-opacity="0.2"/><stop offset="1" stop-color="${ink.goldLight}" stop-opacity="0"/></radialGradient></defs>` +
        `<circle cx="30" cy="77" r="24" fill="url(#nc-amb-hijri_new_year-moonlight)"/>`,
      opacity: [[0.4, 0], [0.62, 1, 'out']],
    },
    {
      id: 'fill',
      svg:
        `<defs><linearGradient id="nc-amb-hijri_new_year-fill" x1="18" y1="62" x2="44" y2="92" gradientUnits="userSpaceOnUse">` +
        `<stop offset="0" stop-color="${ink.goldLight}" stop-opacity="0.34"/><stop offset="1" stop-color="${ink.gold}" stop-opacity="0.16"/></linearGradient></defs>` +
        `<path d="${CRESCENT}Z" fill="url(#nc-amb-hijri_new_year-fill)"/>`,
      opacity: [[0.42, 0], [0.62, 1, 'out']],
    },
    {
      id: 'stroke',
      draw: { d: CRESCENT, stroke: ink.gold, width: 2, length: 141, track: [[0.04, 0], [0.48, 1, 'inOut']] },
    },
    {
      id: 'year',
      text: { x: 31, y: 65.6, w: 23, size: 8, color: ink.goldLight, value: 'year' },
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
            `<defs><radialGradient id="nc-amb-hijri_new_year-glint" cx="${STAR[0]}" cy="${STAR[1]}" r="5" gradientUnits="userSpaceOnUse">` +
            `<stop offset="0" stop-color="${ink.goldLight}" stop-opacity="0.55"/><stop offset="1" stop-color="${ink.goldLight}" stop-opacity="0"/></radialGradient></defs>` +
            `<circle cx="${STAR[0]}" cy="${STAR[1]}" r="5" fill="url(#nc-amb-hijri_new_year-glint)"/>`,
          opacity: [[0.76, 1], [0.9, 0.55, 'inOut']],
        },
        { id: 'star-shape', svg: `<path d="${starPath(STAR[0], STAR[1], 2.5, 1.05, 5)}" fill="${ink.goldLight}"/>` },
      ],
    },
  ],
};
