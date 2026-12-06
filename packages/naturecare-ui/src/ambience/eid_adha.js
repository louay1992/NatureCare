// عيد الأضحى — «خروف العيد»: a small ivory lamb walks in from the edge in two steps along the bottom of the card, stops,
// turns its head toward her, flicks an ear once and stands still beside «أضحى مبارك».
import { ink } from './core.js';

/** Wool as overlapping puffs: a shaded rim around the whole cloud, then the cloud itself. */
const wool = (puffs, rim) =>
  puffs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + rim}" fill="${ink.woolShade}"/>`).join('') +
  puffs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${ink.wool}"/>`).join('');

const BODY = [
  [19.6, 82.2, 2.2], [23.6, 84, 4.6], [28.6, 80, 5], [34.4, 79.8, 4.8], [38.8, 83, 4.2],
  [35, 87, 4.4], [28.4, 87.4, 4.6], [23, 87.2, 3.6], [31.4, 83.8, 5.8],
];

/** A leg from the hip, swinging about it; the far pair is drawn darker, behind the near pair. */
const leg = (id, x, far, swing) => ({
  id, origin: [x, 88.6], rotate: swing,
  svg:
    `<path d="M${x} 88.6V97.6" stroke="${far ? ink.hoof : ink.woolShade}" stroke-width="1.9" stroke-linecap="round"/>` +
    `<path d="M${x} 97V98.6" stroke="${ink.hoof}" stroke-width="2.1" stroke-linecap="round"${far ? ' stroke-opacity="0.85"' : ''}/>`,
});

// Two steps, each a distinct eased move: the body rises a little and lands, and the legs scissor about the hips.
const STEPS = [[0.04, 0.24], [0.29, 0.47]];
const stride = (a, b) => STEPS.flatMap(([s, e]) => [[s, 0], [(s + e) / 2, a, 'inOut'], [e, 0, 'inOut']]);
const FORWARD = stride(-22, 0), BACK = stride(16, 0);

const grass = (x, lean) =>
  `<path d="M${x} 100.4Q${x - 0.6} 97.8 ${x - 2 + lean} 95.6M${x + 0.4} 100.4Q${x + 0.6} 96.8 ${x + 1 + lean} 94.4M${x + 0.9} 100.4Q${x + 1.8} 98.2 ${x + 3.4 + lean} 96.6"` +
  ` stroke="${ink.leaf}" stroke-width="0.8" stroke-linecap="round" fill="none"/>`;

export const eid_adha = {
  parts: [
    {
      id: 'grass-far', origin: [53, 100], svg: grass(52, 0.4),
      scale: [[0, 0.2], [0.12, 1, 'out']], opacity: [[0, 0], [0.08, 0.9, 'out']],
    },
    {
      id: 'lamb',
      tx: [[0.04, -50], [0.24, -25, 'inOut'], [0.29, -25], [0.47, 0, 'inOut']],
      ty: STEPS.flatMap(([s, e]) => [[s, 0], [(s + e) / 2, -1.4, 'out'], [e, 0, 'in']]),
      parts: [
        leg('leg-back-far', 26.4, true, BACK),
        leg('leg-front-far', 37.6, true, FORWARD),
        leg('leg-back-near', 24, false, FORWARD),
        leg('leg-front-near', 35.2, false, BACK),
        { id: 'body', svg: wool(BODY, 0.6) },
        {
          id: 'head', origin: [40.4, 80.2],
          rotate: [[0.5, 0], [0.64, -10, 'inOut'], [0.72, -7, 'out']],
          sx: [[0.5, 1], [0.64, 0.82, 'inOut']],
          parts: [
            {
              id: 'ear', origin: [42.6, 79.5],
              rotate: [[0.68, 0], [0.72, 30, 'out'], [0.76, -10, 'inOut'], [0.8, 4, 'inOut'], [0.84, 0, 'inOut']],
              svg:
                `<path d="M42.8 78.6C41 78 38.4 78.6 36.6 80.6C38.6 81.8 41.2 81.4 42.8 80.4Z" fill="${ink.stoneShade}"/>` +
                `<path d="M41.8 79.2C40.6 78.9 39.2 79.3 38.2 80.4C39.6 80.9 40.9 80.7 41.9 80.1Z" fill="${ink.petal}" fill-opacity="0.75"/>`,
            },
            {
              id: 'face',
              svg:
                `<path d="M41 78C43.4 76.2 47.4 77.8 49.2 81.4C49.9 83 49 84.5 47.4 84.5C45 84.6 42.4 83.4 40.8 81.2Z" fill="${ink.cream}" stroke="${ink.woolShade}" stroke-width="0.5"/>` +
                wool([[41.6, 78, 1.9], [43.8, 77, 1.7]], 0.5) +
                `<circle cx="45.4" cy="80" r="0.7" fill="${ink.inkDark}"/>` +
                `<path d="M47.6 83.2Q48.4 83.5 48.9 82.9" stroke="${ink.hoof}" stroke-width="0.45" stroke-linecap="round" fill="none"/>`,
            },
            {
              id: 'far-eye',
              svg: `<circle cx="47.8" cy="80.2" r="0.6" fill="${ink.inkDark}"/>`,
              opacity: [[0.56, 0], [0.64, 1, 'out']],
            },
          ],
        },
      ],
    },
    {
      id: 'grass-near', origin: [21, 100], svg: grass(20, -0.3),
      scale: [[0.03, 0.2], [0.15, 1, 'out']], opacity: [[0.03, 0], [0.11, 1, 'out']],
    },
  ],
};
