import { DECELERATION, isFlick, project } from "../../../../../packages/naturecare-ui/src/physics.ts";

const actionWidth = 74;
/** Slower than this (px per ms) a release is a finger at rest, not a throw. */
const STILL = 0.1;
/** A throw below this speed (px per ms) lands on the next tab centre ahead of the finger, never further. */
const FIRM = 1;
/** PanResponder keeps the last move's speed while the finger rests on the glass; a release this long (ms) after the last
 *  move is a finger that had stopped. */
const RESTED = 100;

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

/** The tab a release chooses from where the finger lifted (physical x) and how fast it moved along the bar (vx, px per
 *  ms, PanResponder's). The release is judged by where it is heading, as iOS judges a scroll: the projection with the
 *  commit rate (sheets, pagers; about 99 × vx px), kept on the bar. A throw (from 0.3 px/ms, physics.isFlick) lands on
 *  the next tab centre ahead of the finger the way it travels, as a pager turns to the next page however short the flick
 *  (dragged past the middle toward a tab and flicked on, that tab, not one past it); a firm one (from 1 px/ms) may go
 *  further and cross the bar. A slow drift is judged by its
 *  projection alone, so a drag that slows near a tab lands on it. The + gap keeps its cancel: lifted over it and drifting
 *  into it chooses nothing (she aimed at it); a throw out of it lands on the tab beside it that way, and a drift from a
 *  tab that would only reach the gap stops on the last tab before it. A finger at rest chooses exactly what
 *  navigationTarget chooses. */
export function projectedTab(width: number, x: number, vx: number) {
  const here = navigationTarget(width, x);
  const speed = Number.isFinite(vx) ? vx : 0;
  if (x < 0 || x > width || Math.abs(speed) < STILL) return here;
  const projected = navigationTarget(width, Math.min(width, Math.max(0, project(x, speed, DECELERATION.fast))));
  const firm = Math.abs(speed) >= FIRM;
  // Tabs count from the right (RTL): a throw to the right (vx > 0) goes toward tab 0. Beside the gap are tab 2 (its left)
  // and tab 1 (its right).
  if (here == null) {
    if (projected == null && !isFlick(speed)) return null;
    return firm && projected != null ? projected : speed > 0 ? 1 : 2;
  }
  let heading = projected ?? (speed > 0 ? 2 : 1);
  if (isFlick(speed)) {
    // A pager's turn: the next tab centre ahead of the finger the way it travels (the one she was heading for, past
    // the + if need be), or the end tab when the bar ends that way. A firm throw may go further, never less far.
    const next = aheadTab(width, x, speed) ?? here;
    return firm ? (speed > 0 ? Math.min(heading, next) : Math.max(heading, next)) : next;
  }
  if (firm) return heading;
  return Math.min(here + 1, Math.max(here - 1, heading));
}

/** The tab whose centre is the first one ahead of x the way the finger travels (vx > 0: to the right), or null at the
 *  bar's end. */
function aheadTab(width: number, x: number, vx: number) {
  let best: number | null = null;
  for (let tab = 0; tab < 4; tab++) {
    const centre = navigationCenter(width, tab);
    if (vx < 0 ? centre >= x : centre <= x) continue;
    if (best == null || Math.abs(centre - x) < Math.abs(navigationCenter(width, best) - x)) best = tab;
  }
  return best;
}

/** What a drag chooses when the finger lifts at physical x, and the centre the marker settles on. A release well off
 *  the bar (|dy| ≥ its height), heading into the + gap or outside the dock chooses nothing and settles on the current
 *  tab; vx (px per ms) judges it by where it is heading (projectedTab). `settle` is always a tab centre, the one the bar
 *  will show once the choice lands, so the marker never starts back toward the old tab before the selection retargets it. */
export function navigationRelease(width: number, height: number, current: number, x: number, dy: number, vx = 0) {
  const target = Math.abs(dy) < height ? projectedTab(width, x, vx) : null;
  return { target, settle: navigationCenter(width, target ?? current) };
}

/** The speed (px per ms) the release spring starts with: the finger's, when it points to where the marker settles, else
 *  none, so a throw outward at the end of the bar (or a release far off it) never pushes the marker past the bar. */
export function releaseVelocity(from: number, to: number, vx: number) {
  return Number.isFinite(vx) && (to - from) * vx > 0 ? vx : 0;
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
 *  bar's own retarget) clears it first or goes through it.
 *
 *  The release reads the finger's speed (vx, px per ms) only if it was still moving when it lifted: PanResponder keeps
 *  the last move's speed while a finger rests, so a release more than RESTED ms after the last move is no throw. It
 *  returns the speed the release spring starts with (releaseVelocity), so the marker carries the throw into its settle. */
export function markerDrag(catchMarker: () => number) {
  let origin = 0;
  let settling: number | null = null;
  let movedAt = 0;
  return {
    grant(at = Date.now()) {
      settling = null;
      movedAt = at;
      origin = catchMarker();
      return origin;
    },
    position(dx: number, width: number, at = Date.now()) {
      movedAt = at;
      return dragPosition(origin, dx, width);
    },
    release(width: number, height: number, current: number, dx: number, dy: number, vx = 0, at = Date.now()) {
      const from = dragPosition(origin, dx, width);
      const speed = at - movedAt <= RESTED ? vx : 0;
      const result = navigationRelease(width, height, current, from, dy, speed);
      settling = result.target != null && result.target !== current ? result.settle : null;
      // `end`: the marker settles on a tab at the bar's end. Its release spring stays critically damped and clamped there,
      // or a firm throw carried the round marker past the bar's edge before it came back.
      const end = result.settle === navigationCenter(width, 0) || result.settle === navigationCenter(width, 3);
      return { ...result, velocity: releaseVelocity(from, result.settle, speed), end };
    },
    settlingTo(center: number) {
      const already = settling === center;
      settling = null;
      return already;
    },
  };
}

/** Drops the one click a mouse sends after dragging the marker, and nothing else.
 *
 *  A mouse that drags the marker and lets go over the tab it started on still clicks that tab (the browser clicks what
 *  the press began and ended on, however far it moved), and the throw was undone by that tab's own press. A finger sends
 *  no click after a touch that moved, and the phones' Pressable is cancelled when the drag takes the touch, so only a
 *  mouse drag arms the guard, only for the tab where its press began, only once and only for `window` ms. Any new press
 *  (`pressIn`) disarms it first, so a real tap is never dropped, however soon after a drag and on whichever tab. */
export function dragClickGuard<T>(window = 300) {
  let began: T | null = null;
  let armed: { tab: T; at: number } | null = null;
  return {
    pressIn(tab: T) {
      began = tab;
      armed = null;
    },
    dragEnd(pointer: "mouse" | "touch", at = Date.now()) {
      armed = pointer === "mouse" && began != null ? { tab: began, at } : null;
      began = null;
    },
    allows(tab: T, at = Date.now()) {
      const dropped = armed != null && armed.tab === tab && at - armed.at <= window;
      armed = null;
      began = null;
      return !dropped;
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
