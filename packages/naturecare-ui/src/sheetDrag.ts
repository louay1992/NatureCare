// Pulling a sheet by its handle, as pure rules, for every sheet of both apps that has a grab handle (the marketer's
// Sheet in storefront/controls.tsx, the place picker). Kept free of React Native so the apps' node tests read it.
//
// The release itself is judged by sheet.ts (where the release would carry the panel, at iOS's normal deceleration, past
// half of it) and a sheet let go to close leaves along sheet.ts's sheetExit curve, so every sheet lets go the same way.
// This module adds what the finger does before that:
// - below the open position the panel follows the finger one to one; above it, it gives with Apple's rubber band
//   (physics.ts) toward SHEET_GIVE and never further, so a pull up says "nothing more up here" without a wall;
// - a panel caught on its way back is taken from where it is drawn (grabbedOffset inverts the rubber band), so the
//   grab never jumps;
// - the way back starts at the panel's own speed: the finger's below the open position, the rubber band's share of it
//   above (pullSpeed);
// - the finger's speed on release comes from its last moments (fingerTrail, the same window as the Plus toss), not
//   from PanResponder's vx/vy, which is the last two moves only and is not updated on lift.
//
// Offsets are the panel's translateY in dp: 0 open, larger further down. Velocities are dp per ms (a Reanimated spring
// wants dp per second: multiply by 1000 there, as physics.ts's releaseSpring does).
import { rubberband } from "./physics.ts";
import { sheetExit, sheetRelease } from "./sheet.ts";
import { releaseVelocity, type PointerSample } from "./toss.ts";

/** How far (dp) a sheet can be pulled above its open position: the rubber band's reach. */
export const SHEET_GIVE = 56;
/** Apple's rubber band constant: a small pull above the open position moves the panel about this share of the finger. */
const BAND = 0.55;

/** A vertical move claims the handle only once it is clearly vertical and past the touch slop, so a tap on ✕ or the
 *  title, and a sideways swipe, stay theirs. */
export function claimsSheetDrag(dx: number, dy: number): boolean {
  return Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx);
}

/** Where a pull puts the panel. `grabbed` is the offset the finger took it at (grabbedOffset of what was drawn) and
 *  `dy` how far the finger has moved since (dp, down positive). `offset` is the position the release is judged by,
 *  `translate` what is drawn. */
export function sheetPull({ grabbed, dy }: { grabbed: number; dy: number }): { offset: number; translate: number } {
  const offset = grabbed + dy;
  return { offset, translate: offset >= 0 ? offset : rubberband(offset, SHEET_GIVE, BAND) };
}

/** The offset that draws the panel at `translate`: the inverse of sheetPull's rubber band, so a panel caught above the
 *  open position, on its way back, is grabbed where it is drawn. */
export function grabbedOffset(translate: number): number {
  if (!Number.isFinite(translate)) return 0;
  if (translate >= 0) return translate;
  const r = Math.min(-translate, SHEET_GIVE * 0.999);
  return -((r / (SHEET_GIVE - r)) * SHEET_GIVE) / BAND;
}

/** The panel's own speed at the release (dp per ms): the finger's below the open position; above it, the finger's times
 *  the rubber band's slope there, so the way back never starts faster than the panel was moving. */
export function pullSpeed(offset: number, velocity: number): number {
  if (!Number.isFinite(velocity)) return 0;
  if (offset >= 0) return velocity;
  const slope = BAND / Math.pow((Math.abs(offset) * BAND) / SHEET_GIVE + 1, 2);
  return velocity * slope;
}

/** What letting go of the handle does: dismiss when the release would carry the panel past half its height (sheet.ts),
 *  stay otherwise. A pull that ends above the open position, or moving up, never dismisses. */
export function sheetLetGo({ offset, velocity, height }: { offset: number; velocity: number; height: number }): "dismiss" | "stay" {
  if (offset <= 0 && !(velocity > 0)) return "stay";
  return sheetRelease({ offset: Math.max(0, offset), velocity, height }) === "close" ? "dismiss" : "stay";
}

/** The cubic-bezier control points of sheetExit's curve p(x) = start·x + (1 − start)·x², for an easing that takes a
 *  bezier (Reanimated's Easing.bezier, CSS): exactly that quadratic, raised to a cubic. */
export function exitBezier(start: number): [number, number, number, number] {
  const s = Math.min(1, Math.max(0, Number.isFinite(start) ? start : 0));
  return [1 / 3, s / 3, 2 / 3, (1 + s) / 3];
}

/** How a panel let go to close leaves `height` from `offset` at the finger's `velocity` (sheet.ts's sheetExit): its
 *  duration and the bezier that starts at her speed. */
export function sheetLeave({ offset, velocity, height }: { offset: number; velocity: number; height: number }): { duration: number; bezier: [number, number, number, number] } {
  const exit = sheetExit({ offset, velocity, height });
  return { duration: exit.duration, bezier: exitBezier(exit.start) };
}

/** The finger's recent positions, for its speed when it lets go (dp per ms on each axis). `t` in ms on any one clock. */
export function fingerTrail(limit = 16) {
  let samples: PointerSample[] = [];
  return {
    reset() { samples = []; },
    note(t: number, x: number, y: number) {
      samples.push({ t, x, y });
      if (samples.length > limit) samples.shift();
    },
    /** dp per ms; 0 when the finger had stopped before it let go. */
    velocity(now: number): { x: number; y: number } {
      const v = releaseVelocity(samples, now);
      return { x: v.x / 1000, y: v.y / 1000 };
    },
  };
}
export type FingerTrail = ReturnType<typeof fingerTrail>;
