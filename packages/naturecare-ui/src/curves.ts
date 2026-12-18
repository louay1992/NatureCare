// The kit's Reanimated curves: the twins of motion.ts's `ease.out`, `ease.inOut` and `ease.pop`, built from the same
// control points (`curve`), so a kit component on Reanimated moves on exactly the curves of one on core Animated.
// Worklet-safe (Reanimated's Easing), unlike motion.ts's functions. Import these rather than retyping the cubic-beziers.
// Until 18 December 2026 this file held a second family (0.23, 1, 0.32, 1 and 0.77, 0, 0.175, 1): the kit had two clocks.
import { Easing } from "react-native-reanimated";
import { curve } from "./motion";

/** ease.out: arrivals and exits, quick start, soft landing. */
export const EASE_OUT = Easing.bezier(...curve.out);
/** ease.inOut: something that moves or changes while on screen. */
export const EASE_IN_OUT = Easing.bezier(...curve.inOut);
/** ease.pop: a small overshoot for pops and badges. */
export const EASE_POP = Easing.bezier(...curve.pop);
