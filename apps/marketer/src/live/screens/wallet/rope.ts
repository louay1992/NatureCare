import { DECELERATION, isFlick, project } from "../../../../../../packages/naturecare-ui/src/physics.ts";

// The gold weight on the wallet's cord, as plain numbers: kept pure so the node tests read it, and the mapping is a
// worklet so the cord's animated styles call the same function on the UI thread.
//
// The `pull` shared value holds the finger's travel along the cord (px, down is positive). What is drawn is
// `pullFromTravel(travel)`: 1:1 from rest down to the catch, and Apple's rubber band beyond either bound, so pushing up
// gives a little more the further she pushes (never a hard stop) and pulling past the catch keeps going, ever harder.
// Because the stored value is the travel, a grab mid-swing or mid-recoil continues from it directly: no inverse of the
// band is needed and nothing jumps under the finger.

/** Pull that opens a new pickup. */
export const ROPE_CATCH = 112;
/** The rubber band's dimension above the rest: the weight never rises more than this. */
export const ROPE_UP = 24;
/** The rubber band's dimension past the catch: the weight never stretches more than this beyond it. */
export const ROPE_BEYOND = 120;
/** The most the finger turns the weight sideways, in degrees. */
export const ROPE_SWAY = 28;
/** Apple's rubber-band constant, the one the kit's `rubberband` defaults to. */
const BAND = 0.55;

/** The drawn pull for a travel. Inlined rubber band (physics.ts's `rubberband`), because a worklet can only call
 *  worklets. */
export function pullFromTravel(travel: number): number {
  "worklet";
  if (!Number.isFinite(travel)) return 0;
  if (travel < 0) return -(1 - 1 / ((-travel * BAND) / ROPE_UP + 1)) * ROPE_UP;
  if (travel <= ROPE_CATCH) return travel;
  const beyond = travel - ROPE_CATCH;
  return ROPE_CATCH + (1 - 1 / ((beyond * BAND) / ROPE_BEYOND + 1)) * ROPE_BEYOND;
}

export type RopeGrab = { travel: number; hand: number; dx: number; dy: number };

/** What the weight shows at the grant (its travel, and the angle it swings at now) and where the gesture stands then
 *  (0 on React Native and react-native-web, which reset it at the grant; anything else is not replayed). */
export function ropeGrab(at: RopeGrab): RopeGrab {
  return { ...at };
}

/** One move of the finger: the travel continues from the grab, the angle the finger adds is kept to ±28°, and the weight
 *  is armed at the catch (never while pickups are off). */
export function ropeMove(grab: RopeGrab, move: { dx: number; dy: number; rest: number; disabled: boolean }): { travel: number; hand: number; armed: boolean } {
  const travel = grab.travel + (move.dy - grab.dy);
  const length = Math.max(1, move.rest + Math.max(0, pullFromTravel(travel)));
  const sway = (Math.atan2(move.dx - grab.dx, length) * 180) / Math.PI;
  const hand = Math.max(-ROPE_SWAY, Math.min(ROPE_SWAY, grab.hand + sway));
  return { travel, hand, armed: !move.disabled && travel >= ROPE_CATCH };
}

/** Whether letting go opens the composer, judged by where the throw is heading with a sheet's quick deceleration
 *  (iOS's 0.99 per ms), not where the finger stopped:
 *  - under 45% of the catch, never (a tap's slip);
 *  - past the catch, it opens unless a real upward flick heads back short of it (the natural «never mind»);
 *  - short of it, only a throw that heads past it opens. */
export function ropeRelease({ travel, vy, disabled }: { travel: number; vy: number; disabled: boolean }): boolean {
  if (disabled || !(travel >= ROPE_CATCH * 0.45)) return false;
  const heading = project(travel, vy, DECELERATION.fast);
  if (travel >= ROPE_CATCH) return heading >= ROPE_CATCH || !isFlick(vy);
  return heading >= ROPE_CATCH;
}
