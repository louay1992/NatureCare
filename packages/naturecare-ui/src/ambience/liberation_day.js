// عيد التحرير — «شبابيك الشام»: three old Damascene houses rise into place, their windows light one by one from the
// rightmost to the leftmost, the last the balcony door, then the Syrian flag unrolls downward from that balcony.
import { ink, starPath } from './core.js';

const f = (n) => +n.toFixed(2);
/** An arched opening: straight sides from `bottom` up to a round arch whose top is at `top`. */
const arch = (cx, w, top, bottom) => {
  const r = w / 2;
  return `M${f(cx - r)} ${bottom}V${f(top + r)}A${r} ${r} 0 0 1 ${f(cx + r)} ${f(top + r)}V${bottom}Z`;
};
/** A window: a dark pane in a thin stone frame; its lit pane is a part of its own, so it can light up. */
const pane = (cx, w, top, bottom, color) =>
  `<path d="${arch(cx, w, top, bottom)}" fill="${color}"/>` +
  `<path fill="none" d="M${cx} ${f(top + 0.6)}V${bottom}M${f(cx - w / 2)} ${f(top + w / 2 + 0.6)}H${f(cx + w / 2)}" stroke="${ink.wood}" stroke-width="0.45"/>`;
const frame = (cx, w, top, bottom) =>
  `<path d="${arch(cx, w + 1.2, top - 0.6, bottom + 0.6)}" fill="${ink.stoneShade}"/>` + pane(cx, w, top, bottom, ink.windowOff);
const lit = (id, [cx, w, top, bottom], at, halo) => ({
  id, glow: true,
  opacity: [[at, 0], [at + 0.07, 1, 'out']],
  svg: (halo
    ? `<defs><radialGradient id="nc-amb-liberation_day-${id}" cx="${cx}" cy="${f((top + bottom) / 2)}" r="${halo}" gradientUnits="userSpaceOnUse">` +
      `<stop offset="0" stop-color="${ink.amber}" stop-opacity="0.32"/><stop offset="1" stop-color="${ink.amber}" stop-opacity="0"/></radialGradient></defs>` +
      `<circle cx="${cx}" cy="${f((top + bottom) / 2)}" r="${halo}" fill="url(#nc-amb-liberation_day-${id})"/>`
    : '') + pane(cx, w, top, bottom, ink.window),
});
/** A house rising from the bottom edge, its windows in its parts. */
const rise = (at) => ({ ty: [[at, 9], [at + 0.18, 0, 'out']], opacity: [[at, 0], [at + 0.1, 1, 'out']] });
const ablaq = (x, w, ys) => ys.map((y) => `<rect x="${x}" y="${y}" width="${w}" height="1.1" fill="${ink.stoneShade}" fill-opacity="0.8"/>`).join('');
const door = (cx, w, top) =>
  `<path d="${arch(cx, w + 1.4, top - 0.7, 100)}" fill="${ink.stoneShade}"/>` +
  `<path d="${arch(cx, w, top, 100)}" fill="${ink.wood}"/>` +
  `<path fill="none" d="M${cx} ${f(top + 1.2)}V100" stroke="${ink.copperDeep}" stroke-width="0.45"/>` +
  `<circle cx="${f(cx + 1.1)}" cy="${f(top + w / 2 + 4.4)}" r="0.4" fill="${ink.gold}"/>`;
const house = (x, w, top, tone) =>
  `<rect x="${x}" y="${top}" width="${w}" height="${f(100 - top)}" fill="${ink.stone}"/>` +
  (tone ? `<rect x="${x}" y="${top}" width="${w}" height="${f(100 - top)}" fill="${ink.stoneShade}" fill-opacity="${tone}"/>` : '') +
  `<rect x="${f(x - 0.5)}" y="${f(top - 1.6)}" width="${f(w + 1)}" height="1.6" fill="${ink.stoneShade}"/>` +
  `<path fill="none" d="M${x} ${f(top + 0.5)}H${f(x + w)}" stroke="${ink.stoneShade}" stroke-width="0.5" stroke-opacity="0.7"/>`;

/** The middle house stands back between its neighbours: their shade falls on its sides. */
const recess = (x, w, top) =>
  `<rect x="${x}" y="${top}" width="1.1" height="${f(100 - top)}" fill="${ink.stoneShade}"/>` +
  `<rect x="${f(x + w - 0.7)}" y="${top}" width="0.7" height="${f(100 - top)}" fill="${ink.stoneShade}" fill-opacity="0.7"/>`;
/** A Damascene jasmine climbing beside the middle house's door. */
const jasmine =
  `<path fill="none" d="M34.4 100C34.8 96.4 33.4 93.6 34.2 90.4C34.7 88.6 34.1 86.8 33.2 85.6" stroke="${ink.stem}" stroke-width="0.5" stroke-linecap="round"/>` +
  `<path d="M34.3 95.6c-1.4-.2-2.2.5-2.4 1.3 1.2.3 2-.2 2.4-1.3zM34.4 91.2c1.3-.6 2.3-.2 2.6.6-1.1.5-2 .2-2.6-.6zM33.8 87.6c-1.2-.4-2.1.1-2.4.9 1.1.4 2 0 2.4-.9z" fill="${ink.leafDeep}"/>` +
  [[33.2, 85.4], [35.6, 89.4], [33, 93], [35.4, 97.2]].map(([x, y]) =>
    `<path d="${starPath(x, y, 0.95, 0.38, 5)}" fill="${ink.jasmine}"/><circle cx="${x}" cy="${y}" r="0.25" fill="${ink.pollen}"/>`).join('');

// The windows, by house, from the end edge; they light in Arabic reading order (right to left), the balcony door last.
// The street is drawn from x 3.5 and stands STREET units in from the card's corner, so its rounded corner never crops
// the leftmost house, its door or the flag; the right house's coping then ends at x 57.5, clear of the title.
const C_RIGHT = [46.8, 3.8, 70.2, 76.8], C_LEFT = [40.2, 3.8, 70.2, 76.8];
const B_RIGHT = [31.8, 3.8, 75, 81.4], B_LEFT = [25.4, 3.8, 75, 81.4];
const BALCONY_DOOR = [12.5, 5.4, 65.4, 75.4];
const STREET = 6;

// ---- the flag of the Syrian Arab Republic: green, white and black bands of equal height, three red five-pointed stars
// in the white band at a quarter, a half and three quarters of its width, 3:2. Never mirrored. ----
const FLAG = { x: 4.4, y: 76.6, w: 16.2, h: 10.8 };
const band = FLAG.h / 3;
const flagArt =
  `<rect x="${FLAG.x}" y="${FLAG.y}" width="${FLAG.w}" height="${band}" fill="${ink.flagGreen}"/>` +
  `<rect x="${FLAG.x}" y="${FLAG.y + band}" width="${FLAG.w}" height="${band}" fill="${ink.flagWhite}"/>` +
  `<rect x="${FLAG.x}" y="${FLAG.y + 2 * band}" width="${FLAG.w}" height="${band}" fill="${ink.flagBlack}"/>` +
  `<path d="${[0.25, 0.5, 0.75].map((k) => starPath(FLAG.x + FLAG.w * k, FLAG.y + 1.5 * band, 1.4, 0.535, 5)).join('')}" fill="${ink.flagRed}"/>`;

// It unrolls from its top edge: the cloth is laid in strips, each opening down from its own top once the roll has passed
// it, so the stars are never squashed; each strip reaches a little into the next, so the laid flag shows no seams.
const UNROLL = [0.56, 0.84];
const STRIPS = 6;
const strip = FLAG.h / STRIPS;
/** p at which the roll has travelled the fraction u of the flag ('out' over UNROLL). */
const pAt = (u) => UNROLL[0] + (UNROLL[1] - UNROLL[0]) * (1 - Math.pow(1 - u, 1 / 3.4));
const strips = Array.from({ length: STRIPS }, (_, i) => {
  const top = f(FLAG.y + i * strip);
  const sy = [0, 1, 2, 3, 4].map((k) => [+pAt((i + k / 4) / STRIPS).toFixed(4), k / 4]);
  return {
    id: `flag-${i}`,
    origin: [FLAG.x + FLAG.w / 2, top],
    sy,
    svg: `<defs><clipPath id="nc-amb-liberation_day-strip-${i}"><rect x="${FLAG.x}" y="${top}" width="${FLAG.w}" height="${f(strip + 0.35)}"/></clipPath></defs>` +
      `<g clip-path="url(#nc-amb-liberation_day-strip-${i})">${flagArt}</g>`,
  };
});
// The roll at the flag's lower edge travels down with it, showing the band about to unroll, and is gone once laid.
const rollBody = (color) =>
  `<rect x="${f(FLAG.x - 0.3)}" y="${f(FLAG.y - 0.8)}" width="${f(FLAG.w + 0.6)}" height="1.6" rx="0.8" fill="${color}"/>`;
const switchAt = [pAt(1 / 3), pAt(2 / 3)].map((p) => +p.toFixed(4));
const roll = {
  id: 'flag-roll',
  origin: [FLAG.x + FLAG.w / 2, FLAG.y],
  ty: [[UNROLL[0], 0], [UNROLL[1], FLAG.h, 'out']],
  sy: [[UNROLL[0], 1], [UNROLL[1], 0.7, 'out']],
  opacity: [[UNROLL[1] - 0.03, 1], [UNROLL[1] + 0.04, 0, 'out']],
  parts: [
    { id: 'roll-green', svg: rollBody(ink.flagGreen), opacity: [[switchAt[0], 1], [switchAt[0] + 0.002, 0]] },
    { id: 'roll-white', svg: rollBody(ink.flagWhite), opacity: [[switchAt[0], 0], [switchAt[0] + 0.002, 1], [switchAt[1], 1], [switchAt[1] + 0.002, 0]] },
    { id: 'roll-black', svg: rollBody(ink.flagBlack), opacity: [[switchAt[1], 0], [switchAt[1] + 0.002, 1]] },
    {
      id: 'roll-light',
      svg: `<path fill="none" d="M${f(FLAG.x + 0.4)} ${f(FLAG.y - 0.3)}H${f(FLAG.x + FLAG.w - 0.4)}" stroke="${ink.ivory}" stroke-width="0.35" stroke-opacity="0.45" stroke-linecap="round"/>`,
    },
  ],
};

// The wooden balcony of the leftmost house: a railing of thin balusters on a slab.
const balusters = Array.from({ length: 10 }, (_, i) => `M${f(5.3 + i * 1.6)} 72.3V75.4`).join('');
const balcony =
  `<path fill="none" d="${balusters}" stroke="${ink.wood}" stroke-width="0.55"/>` +
  `<rect x="4.2" y="71.5" width="16.6" height="0.8" rx="0.3" fill="${ink.wood}"/>` +
  `<rect x="3.6" y="75.4" width="17.8" height="1.2" rx="0.3" fill="${ink.wood}"/>`;

export const liberation_day = {
  parts: [
    {
      id: 'house-right',
      tx: [[0, STREET]],
      ...rise(0),
      svg: house(36, 15, 66, 0.2) + ablaq(36, 15, [82.4, 84.8]) + frame(...C_RIGHT) + frame(...C_LEFT) + door(43.5, 5, 89.4),
      parts: [lit('window-1', C_RIGHT, 0.28), lit('window-2', C_LEFT, 0.33)],
    },
    {
      id: 'house-middle',
      tx: [[0, STREET]],
      ...rise(0.05),
      svg: house(21, 15, 71, 0.45) + ablaq(21, 15, [86.4]) + recess(21, 15, 71) + frame(...B_RIGHT) + frame(...B_LEFT) + door(28.6, 4.6, 91) + jasmine,
      parts: [lit('window-3', B_RIGHT, 0.38), lit('window-4', B_LEFT, 0.43)],
    },
    {
      id: 'house-left',
      tx: [[0, STREET]],
      ...rise(0.1),
      svg: house(4, 17, 62) + ablaq(4, 17, [88.6]) + frame(...BALCONY_DOOR) + door(12.5, 5.2, 90.6),
      parts: [
        lit('balcony-door', BALCONY_DOOR, 0.5, 8),
        { id: 'balcony', svg: balcony },
        ...strips,
        roll,
      ],
    },
  ],
};
