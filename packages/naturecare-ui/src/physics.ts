// The shared physics of a finger letting go, for both apps. Kept pure (no react-native import) so the apps' node tests
// read it, and so a worklet or a PanResponder handler can call the same numbers.
//
// Springs belong only where a finger lets go (a sheet, a carousel, a zoom, a weight on a rope, the bottom bar's marker).
// Everything that simply arrives keeps the timed motion tokens. When a finger does let go:
// - the release is judged by where it is heading (`project`), the way iOS decelerates a scroll, not where it stopped;
// - the grab never jumps: the drag's origin is taken from what is shown now (`grabOrigin`);
// - past a bound the content gives with Apple's rubber band (`rubberband`, `rubberClamp`) and springs back;
// - the spring that carries the release takes the finger's speed (`releaseSpring`), critically damped (no bounce) or
//   0.8 after a flick, so a throw lands with a little life and a slow drag settles calmly.
//
// Units: PanResponder reports vx/vy in px per ms; Reanimated's withSpring wants px per second, so releaseSpring returns
// its velocity multiplied by 1000. Projection works in px per ms. (sheet.ts's projectRelease is the same projection;
// it is not imported so this module stays loadable by node's type stripping, which needs file extensions.)

/** iOS's deceleration rates per ms: a page's scroll (normal) and a quick commit such as a sheet or a pager (fast). */
export const DECELERATION = { normal: 0.998, fast: 0.99 } as const;

/** Apple-style resistance past a bound: (1 − 1 / (|x|·c / d + 1)) · d, with the sign of the overshoot. Small pulls move
 *  about c times the finger, large ones approach but never reach one `dimension` (the view's size along the drag). */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  if (!Number.isFinite(overshoot) || !(dimension > 0) || overshoot === 0) return 0;
  const size = Math.abs(overshoot);
  return Math.sign(overshoot) * (1 - 1 / ((size * constant) / dimension + 1)) * dimension;
}

/** A value inside [min, max] unchanged; outside, the bound plus the rubber band of the excess. */
export function rubberClamp(value: number, min: number, max: number, dimension: number, constant = 0.55): number {
  if (value < min) return min + rubberband(value - min, dimension, constant);
  if (value > max) return max + rubberband(value - max, dimension, constant);
  return value;
}

/** Where a release is heading: position + velocity · rate / (1 − rate), velocity in px per ms (the sheets' projection). */
export function project(position: number, velocityPxPerMs: number, rate: number = DECELERATION.normal): number {
  if (!Number.isFinite(velocityPxPerMs)) return position;
  return position + (velocityPxPerMs * rate) / (1 - rate);
}

/** A release fast enough to count as a throw, in either direction (px per ms). */
export function isFlick(velocityPxPerMs: number, min = 0.3): boolean {
  return Number.isFinite(velocityPxPerMs) && Math.abs(velocityPxPerMs) >= min;
}

/** No jump on grab: the origin that makes origin + gestureDelta equal the value shown now (a moving value caught
 *  mid-flight, or a responder granted a few px after the finger started moving). */
export function grabOrigin(valueNow: number, gestureDelta: number): number {
  return valueNow - gestureDelta;
}

/** The release spring's own duration (ms) when the caller names none: long enough to read as a settle, short enough to
 *  stay out of the way. */
export const RELEASE_DURATION = 420;

/** The spring for a release, as plain numbers for Reanimated's withSpring: critically damped, or 0.8 after a flick (the
 *  caller may force either with `flick`), carrying the finger's speed in px per second. */
export function releaseSpring(velocityPxPerMs: number, opts: { duration?: number; flick?: boolean } = {}): { duration: number; dampingRatio: number; velocity: number } {
  const speed = Number.isFinite(velocityPxPerMs) ? velocityPxPerMs : 0;
  const flick = opts.flick ?? isFlick(speed);
  return { duration: opts.duration ?? RELEASE_DURATION, dampingRatio: flick ? 0.8 : 1, velocity: speed * 1000 };
}
