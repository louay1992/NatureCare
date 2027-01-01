// A finger on a line taps it, holds it or moves it, and nobody knows which until it is done. Once it has moved it is neither a tap nor a hold
// any more, also when it comes back to where it was. And what a hold opens comes when the finger leaves, so that a captain who rests his
// finger on the list and then scrolls opens nothing. Pure, so that node reads it too.

/** As far as a finger that stands still trembles, in points. */
export const SLIP = 10;
/** How long after the finger has left a hold opens, in milliseconds: a list or a swipe that took the touch says so just after it. */
export const AFTER = 64;
export type Spot = { x: number; y: number };
export type Touch = ReturnType<typeof makeTouch>;

const clock = (run: () => void, ms: number) => { const id = setTimeout(run, ms); return () => clearTimeout(id); };

export function makeTouch(later: (run: () => void, ms: number) => () => void = clock) {
  let from: Spot | null = null, moved = false, held: (() => void) | null = null, stop: (() => void) | null = null;
  const cancel = () => { moved = true; held = null; stop?.(); stop = null; };
  return {
    down(at: Spot) { cancel(); from = at; moved = false; },
    /** Whether it still counts as standing where it came down. */
    move(at: Spot) { if (from && Math.hypot(at.x - from.x, at.y - from.y) > SLIP) cancel(); return !moved; },
    cancel,
    /** It has rested long enough: true when it stood still, and `open` waits for it to leave. */
    hold(open: () => void) { if (moved) return false; held = open; return true; },
    /** True when what it held opens now. */
    up() {
      const open = held;
      if (!open || moved) return false;
      cancel();
      stop = later(() => { stop = null; open(); }, AFTER);
      return true;
    },
    /** Whether a press that ends now is a tap. */
    tap: () => !moved && !held && !stop,
  };
}

/** How long a finger rests on a button before what it holds opens under it, in milliseconds. */
export const REST = 350;
/** As far as a thumb rolls on a large button while it rests there, in points. */
export const ROLL = 24;

/** A button that stands still (the flower of the bar): what it holds opens under the resting finger, without waiting for it to leave. */
export function makeRest(later: (run: () => void, ms: number) => () => void = clock) {
  let from: Spot | null = null, opened = false, stop: (() => void) | null = null;
  const cancel = () => { from = null; stop?.(); stop = null; };
  return {
    down(at: Spot, open: () => void) { cancel(); opened = false; from = at; stop = later(() => { stop = null; opened = true; open(); }, REST); },
    move(at: Spot) { if (from && !opened && Math.hypot(at.x - from.x, at.y - from.y) > ROLL) cancel(); },
    cancel,
    /** True when it had opened under this finger, so that the finger's leaving presses nothing. What is pressed later is a press again. */
    up() { const had = opened; cancel(); if (had) stop = later(() => { stop = null; opened = false; }, AFTER); return had; },
    /** Whether a press that ends now is a tap. */
    tap: () => !opened,
  };
}
