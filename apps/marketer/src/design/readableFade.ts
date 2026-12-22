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
