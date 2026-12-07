const actionWidth = 74;

/** Physical tab centre for the RTL order, with the independent + action in the middle. */
export function navigationCenter(width: number, tab: number) {
  "worklet";
  const cell = Math.max(0, (width - actionWidth) / 4);
  const physical = 3 - tab;
  return cell * (physical + 0.5) + (physical >= 2 ? actionWidth : 0);
}

/** The + gap and positions outside the dock never select a destination. */
export function navigationTarget(width: number, x: number) {
  const cell = Math.max(0, (width - actionWidth) / 4);
  if (!cell || x < 0 || x > width) return null;
  const gapStart = cell * 2;
  if (x >= gapStart && x <= gapStart + actionWidth) return null;
  const physical = Math.min(3, Math.floor((x > gapStart ? x - actionWidth : x) / cell));
  return 3 - physical;
}

/** Where the marker sits while a finger drags it: 1:1 from where it was caught, kept on the bar. No easing here: during
 *  the drag the marker is the finger. PanResponder resets dx to 0 at the grant, so dx 0 is exactly the catch point and
 *  the touch slop before the drag begins never shows as a jump. */
export function dragPosition(origin: number, dx: number, width: number) {
  return Math.max(0, Math.min(width, origin + dx));
}

/** What a drag chooses when the finger lifts at physical x, and the centre the marker settles on. A release well off
 *  the bar (|dy| ≥ its height), over the + gap or outside the dock chooses nothing and settles on the current tab.
 *  `settle` is always a tab centre, the one the bar will show once the choice lands, so the marker never starts back
 *  toward the old tab before the selection retargets it. */
export function navigationRelease(width: number, height: number, current: number, x: number, dy: number) {
  const target = Math.abs(dy) < height ? navigationTarget(width, x) : null;
  return { target, settle: navigationCenter(width, target ?? current) };
}

/** One finger's drag of the bar's marker, from grant to release, kept on the JS side where PanResponder runs.
 *
 *  The origin is a plain variable, not a shared value. A shared value written from JS only queues the write to the UI
 *  thread and leaves its JS copy as it was, so the first move (the next touch event, a separate JS task) could read the
 *  previous drag's origin, or 0 on the bar's first drag, while the UI thread was still busy drawing the outline: the
 *  marker flashed to the old tab or the left edge for a frame, and a quick flick chose its tab from that stale origin.
 *  `catchMarker` already hands the origin back synchronously, so nothing needs to cross threads again.
 *
 *  `settlingTo` answers the bar's own retarget once a swipe's choice lands: the release has already sent the marker to
 *  that centre with its short settle, and a second, longer travel started from mid-settle gave the marker another burst
 *  of speed a frame after the finger lifted. It answers once, and a new grant forgets it, so it only ever skips a retarget
 *  to the exact centre the marker is already heading for: every other write to the marker (a drag, its termination, the
 *  bar's own retarget) clears it first or goes through it. */
export function markerDrag(catchMarker: () => number) {
  let origin = 0;
  let settling: number | null = null;
  return {
    grant() {
      settling = null;
      origin = catchMarker();
      return origin;
    },
    position(dx: number, width: number) {
      return dragPosition(origin, dx, width);
    },
    release(width: number, height: number, current: number, dx: number, dy: number) {
      const result = navigationRelease(width, height, current, dragPosition(origin, dx, width), dy);
      settling = result.target != null && result.target !== current ? result.settle : null;
      return result;
    },
    settlingTo(center: number) {
      const already = settling === center;
      settling = null;
      return already;
    },
  };
}

export function liquidOutline(width: number, height: number, center: number, depth: number) {
  "worklet";
  const top = 17;
  const half = Math.min(31, Math.max(20, (width - actionWidth) / 8 - 1));
  const x = Math.min(width - half, Math.max(half, center));
  const leftCorner = Math.min(22, Math.max(0, x - half));
  const rightCorner = Math.min(22, Math.max(0, width - x - half));
  return [
    `M ${leftCorner} ${top} H ${x - half}`,
    `C ${x - half * 0.52} ${top} ${x - half * 0.8} ${top + depth} ${x} ${top + depth}`,
    `C ${x + half * 0.8} ${top + depth} ${x + half * 0.52} ${top} ${x + half} ${top}`,
    `H ${width - rightCorner} Q ${width} ${top} ${width} ${top + rightCorner}`,
    `V ${height - 22} Q ${width} ${height} ${width - 22} ${height}`,
    `H 22 Q 0 ${height} 0 ${height - 22}`,
    `V ${top + leftCorner} Q 0 ${top} ${leftCorner} ${top} Z`,
  ].join(" ");
}
