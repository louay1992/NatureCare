// What letting go of a draggable sheet does, kept pure so it is tested without a device (it must not import
// react-native: motion.ts does, which is why node's tests cannot load it).
//
// A release is judged by where it would carry the sheet, not by where the finger stopped. Deciding on distance alone
// ignores a quick flick (she throws the sheet down 40 dp and it springs back as if she had not meant it), and a fixed
// distance OR a fixed speed as two separate tests ignores a reversal (dragged past the line, then pushed back up, it
// still closed). Projecting the release with its speed, the way iOS decelerates a scroll, folds both into one answer:
// a short fast flick down travels far and closes, a slow drag must really pass half the panel, and a drag that ends
// moving up lands above where the finger stopped and stays. Sheets with detents use the same projection to pick the
// nearest one, so every sheet in both apps lets go the same way.
//
// Offsets are the sheet's translateY in dp, 0 fully open and larger further down. Velocities are dp per ms, as
// PanResponder reports them (a spring wants dp per second: multiply by 1000 there).

export const sheetRules = {
  /** iOS's normal deceleration rate per ms (UIScrollView.DecelerationRate.normal): how far a release carries on. */
  deceleration: 0.998,
  /** A sheet with no detents closes once the release would carry it past this share of its height. */
  closeShare: 0.5,
} as const;

// Projections this close to the middle of two snaps count as a tie (floating point never lands exactly on it).
const TIE = 1e-6;

/** Where a release at `offset` moving at `velocity` (dp per ms) would come to rest under the deceleration: offset plus
 *  about 499 × velocity at iOS's rate. A speed that is not a number does not move it. */
export function projectRelease(offset: number, velocity: number, deceleration: number = sheetRules.deceleration): number {
  if (!Number.isFinite(velocity)) return offset;
  return offset + (velocity * deceleration) / (1 - deceleration);
}

/** The rest point a release goes to: the snap nearest its projection, clamped to the first and last snaps. On a tie the
 *  snap the motion is heading toward wins, and with no motion the more open one (smaller), so a sheet never moves down
 *  on its own. Snaps are translateY rest points in any order; with none, the sheet stays where it is. */
export function sheetSnap({ offset, velocity, snaps }: { offset: number; velocity: number; snaps: readonly number[] }): number {
  if (!snaps.length) return offset;
  const sorted = [...snaps].sort((a, b) => a - b);
  const target = Math.min(sorted[sorted.length - 1], Math.max(sorted[0], projectRelease(offset, velocity)));
  let best = sorted[0];
  for (const snap of sorted.slice(1)) {
    const gap = Math.abs(snap - target) - Math.abs(best - target);
    // Snaps run upward in value, so on a tie the later (lower on screen) one wins only when the motion is downward.
    if (gap < -TIE || (Math.abs(gap) <= TIE && velocity > 0)) best = snap;
  }
  return best;
}

/** What letting go of a sheet with no detents does: sheetSnap between open (0) and gone (its height), with the line
 *  between them at closeShare of the height (the midpoint, as sheetSnap's nearest snap, at 0.5), and the same tie rule.
 *  A sheet not measured yet (height not above 0) always stays, so it never closes by itself. */
export function sheetRelease({ offset, velocity, height }: { offset: number; velocity: number; height: number }): "close" | "stay" {
  if (!(height > 0)) return "stay";
  const past = Math.min(height, projectRelease(offset, velocity)) - height * sheetRules.closeShare;
  return past > TIE || (Math.abs(past) <= TIE && velocity > 0) ? "close" : "stay";
}
