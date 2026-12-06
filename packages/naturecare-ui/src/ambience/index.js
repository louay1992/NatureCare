// The art of the thirteen occasions (core.js describes the format). Weather (snow, rain) is drawn from the fields in
// core.js, not from parts.
import { ramadan } from './ramadan.js';
import { eid_fitr } from './eid_fitr.js';
import { eid_adha } from './eid_adha.js';
import { liberation_day } from './liberation_day.js';
import { mawlid } from './mawlid.js';
import { christmas } from './christmas.js';
import { easter } from './easter.js';
import { hijri_new_year } from './hijri_new_year.js';
import { new_year } from './new_year.js';
import { mothers_day } from './mothers_day.js';
import { founding } from './founding.js';
import { spring } from './spring.js';
import { membership } from './membership.js';

import { withBoxes } from './core.js';

export * from './core.js';
const SCENES = {
  ramadan, eid_fitr, eid_adha, liberation_day, mawlid, christmas, easter, hijri_new_year, new_year, mothers_day, founding, spring, membership,
};
/** Every scene with the box of each part and draw (core.js partBox), read on first use and kept. */
export const SCENE_ART = {};
for (const [id, scene] of Object.entries(SCENES)) {
  let boxed = null;
  Object.defineProperty(SCENE_ART, id, { enumerable: true, get: () => (boxed ??= withBoxes(scene)) });
}
/** Scenes whose settled art gives way to the next scene on the same edge when she saw it before the schedule moved. */
export const HANDOFF = { eid_fitr: 'ramadan' };
