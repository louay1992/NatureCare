// The design writes a spring as two numbers: how long it takes to answer (seconds) and how much it swings past its place (1 not at all).
// Both animation systems want stiffness and damping: this is the same spring in their words. Pure, so that node reads it too.

/** For Animated.spring and for Reanimated's withSpring, of a body that weighs 1. */
export function spring(response: number, ratio = 1) {
  const w = (2 * Math.PI) / response;
  return { mass: 1, stiffness: w * w, damping: 2 * ratio * w };
}

/** The design's springs, by what moves. */
export const SPRING = {
  /** An order opening into its page. */
  open: [0.35, 1],
  /** The current order into its page, and a page in from the side. */
  page: [0.32, 1],
  /** A page or a window let go after a pull. */
  release: [0.34, 1],
  /** The light under the chosen part of a switch or of the tabs. */
  choice: [0.36, 1],
  /** The leaf in the bottom bar that follows the chosen tab. */
  lens: [0.38, 0.86],
  /** A finger has taken hold of it somewhere else than where it stands. */
  grip: [0.16, 1],
  /** A window rising, and leaving. */
  sheetIn: [0.38, 1],
  sheetOut: [0.3, 1],
  /** A part that unfolds, a line of a statement. */
  fold: [0.4, 1],
  /** One figure that changes, and the same while he taps quickly. */
  digit: [0.3, 1],
  digitQuick: [0.2, 1],
  /** A leaf of the flower that opens. */
  petal: [0.5, 0.72],
  /** The leaf of an order that falls into the flower. */
  fall: [0.54, 1],
  /** A bag that comes out of the flower he holds. */
  bag: [0.42, 0.78],
} as const satisfies Record<string, readonly [number, number]>;
export type SpringName = keyof typeof SPRING;

export const springOf = (name: SpringName) => spring(SPRING[name][0], SPRING[name][1]);
/** After this many milliseconds a spring certainly stands: for what has to land also when the phone loses the motion (landRun). */
export const standsAfter = (name: SpringName) => Math.ceil((SPRING[name][0] / SPRING[name][1]) * 1500);

/** The path of a spring that never swings past its place, as an easing: for what has to end at a known time. Its own duration is about 1.1 times
 *  the response the design gives the spring. */
const PULL = 6.6, REST = 1 - (1 + PULL) * Math.exp(-PULL);
export const settled = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : (1 - (1 + PULL * t) * Math.exp(-PULL * t)) / REST);
