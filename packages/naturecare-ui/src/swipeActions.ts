// Swipe actions on a list card, kept pure so they are tested without a device. Right to left: a finger moving left is a
// negative dx and reveals the action on the left edge ("forward", the way Arabic reads on); moving right reveals the
// action on the right edge ("back"). Every function is a worklet so the gesture runs it on the UI thread.

export type SwipeSides = { forward: boolean; back: boolean };
export type SwipeSide = "forward" | "back";

export const swipeRules = {
  /** The card travels with the finger up to this share of its width, then resists. */
  max: 0.42,
  /** The most it gives past that point, in dp. */
  stretch: 24,
  /** Letting go past this share of the width commits... */
  commit: 0.3,
  /** ...but never from less than this many dp, so a narrow card still needs a real pull. */
  minCommit: 96,
  /** A fling (px per ms) towards a side commits from this many dp. */
  flingFrom: 56,
  flingVelocity: 0.8,
  /** A side without an action gives no more than this. */
  deadStretch: 10,
};

// Rubber band: the further past the edge, the less it gives, approaching the stretch but never reaching it.
function give(over: number, stretch: number) {
  "worklet";
  return stretch * (1 - 1 / (1 + over / (stretch * 3)));
}

/** The card's translateX for a finger moved by dx. */
export function swipeOffset(dx: number, width: number, sides: SwipeSides): number {
  "worklet";
  const sign = dx < 0 ? -1 : 1;
  const allowed = dx < 0 ? sides.forward : sides.back;
  const d = Math.abs(dx);
  if (!allowed) return sign * give(d, swipeRules.deadStretch);
  const limit = width * swipeRules.max;
  return d <= limit ? dx : sign * (limit + give(d - limit, swipeRules.stretch));
}

/** The distance at which letting go commits. */
export function swipeThreshold(width: number): number {
  "worklet";
  return Math.max(swipeRules.minCommit, width * swipeRules.commit);
}

/** Which side's action a release commits, or null to spring home. vx is in px per ms. */
export function swipeRelease(offset: number, vx: number, width: number, sides: SwipeSides): SwipeSide | null {
  "worklet";
  const side: SwipeSide = offset < 0 ? "forward" : "back";
  if (offset === 0 || !(side === "forward" ? sides.forward : sides.back)) return null;
  const d = Math.abs(offset);
  const toward = side === "forward" ? -vx : vx;
  if (d >= swipeThreshold(width)) return toward < -swipeRules.flingVelocity ? null : side;
  if (d >= swipeRules.flingFrom && toward > swipeRules.flingVelocity) return side;
  return null;
}
