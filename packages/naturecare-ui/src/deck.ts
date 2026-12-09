// The rules of the swipe-cards deck (SwipeDeck.tsx), first built for the product page's pictures (owner's brief,
// 7 December 2026, after the «Swipe Cards» example of a reference reel): the front card follows the finger and leans,
// the card behind rises into the frame as the drag goes on, and past a threshold the front card is thrown out in the
// gesture's direction while the next one settles in the same frame. Pure, so they are tested without React Native
// (apps/marketer/tests/product-details.test.ts).
//
// Direction, as every gallery of both apps (gallery.ts): the rows read right to left, so a drag to the RIGHT moves
// forward. Here it throws the front card out to the right and brings the next picture; a drag to the LEFT brings the
// previous picture back in from the right, where the thrown cards went.

/** How far a thrown card travels, in frame widths: far enough to leave the frame with its lean. */
export const DECK_THROW = 1.35;
/** A release faster than this (dp per ms, as PanResponder's vx reports) is a flick. */
export const DECK_FLICK = 0.45;
/** A finger still for longer than this (ms) before it lifts is not flicking, whatever the last move's speed was. */
export const DECK_STILL = 100;
/** The release speed to judge: PanResponder keeps the last move's vx through a hold, so a nudge, a pause and a lift
 *  would read as a flick. A speed measured more than DECK_STILL before the lift counts as zero. Gesture Handler does the
 *  same (the full-screen viewer's drags read it on the UI thread, hence the worklet). */
export function releaseSpeed(vx: number, sinceMove: number): number {
  "worklet";
  return sinceMove > DECK_STILL ? 0 : vx;
}
/** The share of the frame's width a slow drag must cover to commit. */
export const DECK_COMMIT = 0.28;
/** The front card's lean at a full frame's drag, in degrees («ميل خفيف»). */
export const DECK_LEAN = 10;

/** Who takes a gesture once it has moved enough to tell: the deck on a horizontal drag, the page on anything else
 *  (a diagonal included), so the page's vertical scroll is never caught by the pictures. */
export function axisLock(dx: number, dy: number): "x" | "y" | null {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax < 10 && ay < 10) return null;
  return ax > ay * 1.3 ? "x" : "y";
}

function rubber(over: number, width: number) {
  "worklet";
  // Gives less and less, never more than a sixth of the frame.
  return (width / 6) * (1 - 1 / (1 + over / width * 1.4));
}

/** The front card's offset while the finger is down: one to one, resisting where nothing waits (past the last picture
 *  going forward, before the first going back). */
export function deckDrag(dx: number, width: number, index: number, count: number) {
  "worklet";
  if (dx > 0 && index >= count - 1) return rubber(dx, width);
  if (dx < 0 && index <= 0) return -rubber(-dx, width);
  return dx;
}

/** What the release does: throw the card and show the next, bring the previous back, or return the card. A flick is
 *  enough alone; a flick against the drag cancels it. */
export function deckRelease(dx: number, vx: number, width: number, index: number, count: number): "next" | "previous" | "stay" {
  const far = Math.abs(dx) >= width * DECK_COMMIT;
  const forward = dx > 0 ? vx > -DECK_FLICK && (far || vx >= DECK_FLICK) : vx >= DECK_FLICK;
  const back = dx < 0 ? vx < DECK_FLICK && (far || vx <= -DECK_FLICK) : vx <= -DECK_FLICK;
  if (dx >= 0 && forward && index < count - 1) return "next";
  if (dx <= 0 && back && index > 0) return "previous";
  return "stay";
}

/** The pose of a card `depth` places into the deck (0 = front) while the front card is `progress` (0–1) of the way
 *  out. The front card leans with the drag (the caller adds the offset); the cards behind rise toward the front:
 *  smaller, lower and a little faded at rest, full at the front. Reduced motion: flat, no scale, no lift. */
export function deckPose(depth: number, progress: number, reduced: boolean) {
  "worklet";
  const p = Math.max(0, Math.min(1, progress));
  if (reduced) return { rotate: 0, scale: 1, lift: 0, fade: depth <= 1 ? 1 : 0 };
  if (depth === 0) return { rotate: p * DECK_LEAN, scale: 1, lift: 0, fade: 1 };
  const at = Math.max(0, depth - p);
  return { rotate: 0, scale: 1 - at * 0.06, lift: at * 12, fade: Math.max(0, 1 - at * 0.35) };
}

/** A button or a dot: one picture at a time, never past either end. */
export function deckStep(index: number, step: number, count: number) {
  return Math.max(0, Math.min(count - 1, index + step));
}
