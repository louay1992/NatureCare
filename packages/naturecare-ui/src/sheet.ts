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
  /** Above the open position the sheet moves this share of the pull: it gives a little and comes back. */
  give: 0.2,
  /** The longest a sheet let go to close takes to leave (ms): a slow pull, or one that ended still. */
  exitSlowest: 260,
  /** And the shortest (ms): one frame, for a flick over the last sliver. */
  exitFastest: 16,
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

/** Where a drag puts the sheet. `grabbed` is the sheet's translateY when the finger took it (0 when it was open and at
 *  rest, wherever it was on its way back when caught mid-spring), and `dy` how far the finger has moved since (dp,
 *  down positive). `offset` is the sheet's position as the release is judged (it may be above 0), `translate` what is
 *  drawn: one to one below the open position, `give` of the pull above it. Counting from where it was caught, not from
 *  0, is what lets her catch a sheet springing back and carry on: from 0, a sheet caught at 150 dp and pulled 10 dp
 *  would jump up to 10. */
export function sheetDrag({ grabbed, dy }: { grabbed: number; dy: number }): { offset: number; translate: number } {
  const offset = grabbed + dy;
  return { offset, translate: offset >= 0 ? offset : offset * sheetRules.give };
}

/** How a sheet let go to close leaves its `height`: in `duration` ms along p(x) = start·x + (1 − start)·x², x and p
 *  from 0 to 1 over the rest of the way (height − offset). That curve starts at `start` × rest / duration, which is
 *  set to the finger's own `velocity` (dp per ms), and speeds up evenly from there, so the panel leaves the finger at
 *  the speed it was moving (no jump) and a hard flick goes sooner than a slow pull. Fast enough to cover the rest
 *  within exitSlowest, it simply carries on at her speed (start 1); slower, it takes exitSlowest and gathers speed.
 *  A release with no speed, or moving up, leaves from rest.
 *
 *  Not a spring toward the bottom edge: a spring's time to get there hardly depends on how fast it started (its period
 *  is set by its stiffness), so a flick and a slow pull would leave together, and it would add its own pull on top
 *  of hers at the first frame. Not a fixed easing either: its first-frame speed is fixed by the curve and the
 *  distance, not by her finger. Nothing catches a sheet once it is leaving, so this needs no spring's interruptibility. */
export function sheetExit({ offset, velocity, height }: { offset: number; velocity: number; height: number }): { duration: number; start: number } {
  const rest = height - Math.max(0, offset);
  if (!(rest > 0)) return { duration: 0, start: 1 };
  const speed = Number.isFinite(velocity) && velocity > 0 ? velocity : 0;
  if (!speed) return { duration: sheetRules.exitSlowest, start: 0 };
  const duration = Math.max(sheetRules.exitFastest, Math.min(sheetRules.exitSlowest, rest / speed));
  return { duration, start: Math.min(1, (speed * duration) / rest) };
}
