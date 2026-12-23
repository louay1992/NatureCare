/**
 * Plays an entrance that hides its content while it runs, and always lands on the readable content: when the animation
 * reports its end (whole or cut short), or after `within` ms when it never does. Lands once. Returns the clean-up for a
 * message that leaves first: it stops the animation and lands nothing.
 */
export function landFade(play: (ended: () => void) => () => void, land: () => void, within: number) {
  let over = false;
  const finish = () => {
    if (over) return;
    over = true;
    clearTimeout(limit);
    land();
  };
  const limit = setTimeout(finish, within);
  const stop = play(finish);
  return () => { over = true; clearTimeout(limit); stop(); };
}

/** How long after its own time an entrance that never reported is taken as over. */
export const LANDING_GRACE = 180;

/** The same promise for an entrance written by hand on a value of its own (one that replays, or shares its value with an
 *  exit): plays `run`, whose whole time is `ms` (delay included), and always lands. Returns the effect's clean-up. */
export function landRun(run: { start: (ended?: () => void) => void; stop: () => void }, land: () => void, ms: number) {
  return landFade((ended) => { run.start(() => ended()); return () => run.stop(); }, land, ms + LANDING_GRACE);
}
