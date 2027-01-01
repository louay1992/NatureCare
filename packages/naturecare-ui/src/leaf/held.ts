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
