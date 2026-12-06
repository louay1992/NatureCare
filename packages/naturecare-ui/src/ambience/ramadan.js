// رمضان — «فانوس الشباك»: a copper lantern hanging from the arm of a small mashrabiya window drops in, swings once and
// settles, then casts a star of light on the card beside «رمضان كريم». Light by day, amber in the Damascus evening.
// The window keeps to the strip beside the end edge and the arm runs under the rank pill's row (core.js: the envelope).
import { ink, starPath } from './core.js';

/** The lantern is drawn hanging from its hook at (30, 61). */
const HOOK = [30, 61];
const GLOW = [30, 79];
const halo = (id, color, r, strength) =>
  `<defs><radialGradient id="${id}" cx="${GLOW[0]}" cy="${GLOW[1]}" r="${r}" gradientUnits="userSpaceOnUse">` +
  `<stop offset="0" stop-color="${color}" stop-opacity="${strength}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>` +
  `<circle cx="${GLOW[0]}" cy="${GLOW[1]}" r="${r}" fill="url(#${id})"/>`;

const panels = (color) =>
  `<rect x="27.4" y="71.6" width="5.2" height="15" rx="2.4" fill="${color}"/>` +
  `<rect x="23.3" y="72.8" width="3.2" height="12.6" rx="1.5" fill="${color}" fill-opacity="0.8"/>` +
  `<rect x="33.5" y="72.8" width="3.2" height="12.6" rx="1.5" fill="${color}" fill-opacity="0.8"/>` +
  `<path d="${starPath(30, 78, 1.9, 0.8, 5)}" fill="${ink.copperDeep}"/>`;

// The mashrabiya: a fragment of turned-wood lattice in a solid frame, its diagonal bars meeting at small turned beads.
const WIN = { x: 0.6, y: 46.6, w: 9.4, h: 9.9 };
const lattice = (() => {
  const { x, y, w, h } = WIN, step = 3.3, f = (n) => n.toFixed(2);
  const ks = [];
  for (let k = -h + 1.1; k < w; k += step) ks.push(k);
  // Bars at 45° both ways across the opening (clipped to it), and a turned bead where two bars cross inside it.
  const bars = ks.map((k) => `M${f(x + k)} ${y}l${h} ${h}M${f(x + k + h)} ${y}l${-h} ${h}`).join('');
  let beads = '';
  for (const a of ks) for (const b of ks) {
    const bx = x + (a + b + h) / 2, by = y + (b + h - a) / 2;
    if (bx > x + 1 && bx < x + w - 1 && by > y + 1 && by < y + h - 1) beads += `<circle cx="${f(bx)}" cy="${f(by)}" r="0.6" fill="${ink.gold}"/>`;
  }
  return `<defs><clipPath id="nc-amb-ramadan-window"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath></defs>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.8" fill="${ink.wood}" fill-opacity="0.85"/>` +
    `<g clip-path="url(#nc-amb-ramadan-window)"><path d="${bars}" stroke="${ink.goldDeep}" stroke-width="0.6" stroke-linecap="round" fill="none"/></g>` +
    beads +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.8" stroke="${ink.copper}" stroke-width="0.7" fill="none"/>`;
})();

const STAR = [46.6, 78];
/** The cast star: an opaque path whose soft edge is the radial light under it. */
const starLight = (id, color) =>
  `<defs><radialGradient id="${id}" cx="${STAR[0]}" cy="${STAR[1]}" r="9" gradientUnits="userSpaceOnUse">` +
  `<stop offset="0" stop-color="${color}" stop-opacity="0.34"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>` +
  `<circle cx="${STAR[0]}" cy="${STAR[1]}" r="9" fill="url(#${id})"/>` +
  `<path d="${starPath(STAR[0], STAR[1], 6.8, 2.9, 8)}" fill="${color}"/>`;

export const ramadan = {
  parts: [
    {
      id: 'mashrabiya',
      svg:
        lattice +
        `<path d="M0 56.5h29.5a1.5 1.5 0 0 1 0 3H0z" fill="${ink.wood}"/>` +
        `<path d="M0 57.2h28.6" stroke="${ink.copper}" stroke-width="0.6" stroke-opacity="0.55" stroke-linecap="round" fill="none"/>` +
        `<path d="M30 59.5v1.8" stroke="${ink.copper}" stroke-width="1"/>`,
      tx: [[0, -8], [0.2, 0, 'out']],
      opacity: [[0, 0], [0.14, 1, 'out']],
    },
    {
      id: 'lantern',
      origin: HOOK,
      ty: [[0, -9], [0.24, 0, 'out']],
      opacity: [[0, 0], [0.08, 1, 'out']],
      rotate: [[0.18, 14], [0.36, -8, 'inOut'], [0.53, 4.5, 'inOut'], [0.7, -2, 'inOut'], [0.86, 0, 'inOut']],
      parts: [
        { id: 'halo-day', when: 'day', glow: true, svg: halo('nc-amb-ramadan-halo-day', ink.goldLight, 15, 0.55), opacity: [[0.3, 0], [0.7, 0.8, 'out']] },
        { id: 'halo-evening', when: 'evening', glow: true, svg: halo('nc-amb-ramadan-halo-evening', ink.amber, 17, 0.8), opacity: [[0.3, 0], [0.7, 1, 'out']] },
        {
          id: 'body',
          svg:
            `<path d="M30 61v3.5" stroke="${ink.copper}" stroke-width="0.9" stroke-dasharray="1.4 1"/>` +
            `<circle cx="30" cy="64" r="1.1" stroke="${ink.copper}" stroke-width="0.8"/>` +
            `<path d="M24.5 67.5Q30 61.8 35.5 67.5Z" fill="${ink.copper}"/>` +
            `<path d="M23.5 67.5H36.5L38.5 72.5V86L36 90H24L21.5 86V72.5Z" fill="${ink.copperDeep}" stroke="${ink.copper}" stroke-width="0.8"/>` +
            `<path d="M25 90H35L33 93H27Z" fill="${ink.copper}"/>` +
            `<circle cx="30" cy="94.6" r="1.1" fill="${ink.copper}"/>`,
        },
        { id: 'panels-day', when: 'day', glow: true, svg: panels(ink.goldLight) },
        { id: 'panels-evening', when: 'evening', glow: true, svg: panels(ink.amber) },
      ],
    },
    {
      // Gold light by day, the lantern's amber in the evening; one motion for both.
      id: 'star',
      glow: true,
      origin: STAR,
      rotate: [[0.4, -20], [0.78, 0, 'out']],
      scale: [[0.4, 0.3], [0.6, 1.12, 'out'], [0.78, 1, 'inOut']],
      opacity: [[0.4, 0], [0.58, 0.95, 'out'], [0.84, 0.8, 'inOut']],
      parts: [
        { id: 'star-day', when: 'day', svg: starLight('nc-amb-ramadan-star-day', ink.goldLight) },
        { id: 'star-evening', when: 'evening', svg: starLight('nc-amb-ramadan-star-evening', ink.amber) },
      ],
    },
  ],
};
