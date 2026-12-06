// رمضان — «فانوس الشباك»: a copper lantern hanging from a mashrabiya arm drops in, swings once and settles, then casts a
// star of light on the card beside «رمضان كريم». Light by day, amber in the Damascus evening.
import { ink, starPath } from './core.js';

const halo = (id, color, r, strength) =>
  `<defs><radialGradient id="${id}" cx="30" cy="70" r="${r}" gradientUnits="userSpaceOnUse">` +
  `<stop offset="0" stop-color="${color}" stop-opacity="${strength}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>` +
  `<circle cx="30" cy="70" r="${r}" fill="url(#${id})"/>`;

const panels = (color) =>
  `<rect x="27.4" y="62.6" width="5.2" height="15" rx="2.4" fill="${color}"/>` +
  `<rect x="23.3" y="63.8" width="3.2" height="12.6" rx="1.5" fill="${color}" fill-opacity="0.8"/>` +
  `<rect x="33.5" y="63.8" width="3.2" height="12.6" rx="1.5" fill="${color}" fill-opacity="0.8"/>` +
  `<path d="${starPath(30, 69, 1.9, 0.8, 5)}" fill="${ink.copperDeep}"/>`;

export const ramadan = {
  parts: [
    {
      id: 'mashrabiya',
      svg:
        `<rect x="1" y="28" width="12" height="15" rx="1" fill="${ink.wood}" fill-opacity="0.45" stroke="${ink.wood}" stroke-width="0.8"/>` +
        `<path d="M1 32.5h12M1 37h12M1 41.5h12M4.5 28v15M8.5 28v15" stroke="${ink.goldDeep}" stroke-width="0.5" stroke-opacity="0.8"/>` +
        `<path d="M0 43h31.5a1.5 1.5 0 0 1 0 3H0z" fill="${ink.wood}"/>` +
        `<path d="M30 46v1.8" stroke="${ink.copper}" stroke-width="1"/>`,
      tx: [[0, -8], [0.2, 0, 'out']],
      opacity: [[0, 0], [0.14, 1, 'out']],
    },
    {
      id: 'lantern',
      origin: [30, 47.5],
      ty: [[0, -14], [0.24, 0, 'out']],
      opacity: [[0, 0], [0.08, 1]],
      rotate: [[0.18, 14], [0.36, -8, 'inOut'], [0.53, 4.5, 'inOut'], [0.7, -2, 'inOut'], [0.86, 0, 'inOut']],
      parts: [
        { id: 'halo-day', when: 'day', glow: true, svg: halo('nc-amb-ramadan-halo-day', ink.goldLight, 15, 0.55), opacity: [[0.3, 0], [0.7, 0.8, 'out']] },
        { id: 'halo-evening', when: 'evening', glow: true, svg: halo('nc-amb-ramadan-halo-evening', ink.amber, 18, 0.8), opacity: [[0.3, 0], [0.7, 1, 'out']] },
        {
          id: 'body',
          svg:
            `<path d="M30 47.5v8" stroke="${ink.copper}" stroke-width="0.9" stroke-dasharray="1.4 1"/>` +
            `<circle cx="30" cy="55" r="1.1" stroke="${ink.copper}" stroke-width="0.8"/>` +
            `<path d="M24.5 58.5Q30 52.8 35.5 58.5Z" fill="${ink.copper}"/>` +
            `<path d="M23.5 58.5H36.5L38.5 63.5V77L36 81H24L21.5 77V63.5Z" fill="${ink.copperDeep}" stroke="${ink.copper}" stroke-width="0.8"/>` +
            `<path d="M25 81H35L33 84H27Z" fill="${ink.copper}"/>` +
            `<circle cx="30" cy="85.6" r="1.1" fill="${ink.copper}"/>`,
        },
        { id: 'panels-day', when: 'day', glow: true, svg: panels(ink.goldLight) },
        { id: 'panels-evening', when: 'evening', glow: true, svg: panels(ink.amber) },
      ],
    },
    {
      id: 'star',
      glow: true,
      origin: [50, 69],
      svg:
        `<defs><radialGradient id="nc-amb-ramadan-star" cx="50" cy="69" r="11" gradientUnits="userSpaceOnUse">` +
        `<stop offset="0" stop-color="${ink.goldLight}" stop-opacity="0.38"/><stop offset="1" stop-color="${ink.goldLight}" stop-opacity="0"/></radialGradient></defs>` +
        `<circle cx="50" cy="69" r="11" fill="url(#nc-amb-ramadan-star)"/>` +
        `<path d="${starPath(50, 69, 8.5, 3.6, 8)}" fill="${ink.goldLight}" fill-opacity="0.9"/>`,
      rotate: [[0.4, -20], [0.78, 0, 'out']],
      scale: [[0.4, 0.3], [0.6, 1.12, 'out'], [0.78, 1, 'inOut']],
      opacity: [[0.4, 0], [0.58, 0.95, 'out'], [0.84, 0.6, 'inOut']],
    },
  ],
};
