// The Reanimated curves used across the captain's motion (Emil Kowalski's set, as in the marketer app): a strong
// ease out for anything entering or leaving, an ease in-out for something that moves or resizes while on screen, and
// the kit's own ease out for layout animations that take a kit component in or out.
import { Easing } from "react-native-reanimated";

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
/** The kit's ease.out (packages/naturecare-ui/src/motion.ts: bezier(0.16, 1, 0.3, 1)) as a Reanimated curve, so a kit
 *  component that arrives on it (FreeLine) also leaves on it. Reanimated runs a layout animation's easing as a worklet,
 *  and the kit's core-Animated function is not one, so it cannot be passed in directly. */
export const KIT_EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
