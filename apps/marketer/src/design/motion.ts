import { useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { Easing, ReduceMotion, useReducedMotion, withTiming } from "react-native-reanimated";
import { DECELERATION, grabOrigin, isFlick, project, releaseSpring, rubberClamp, rubberband } from "@naturecare/ui/src/physics";
import { motion } from "./tokens";
// Every transition goes through here. ReduceMotion.System makes Reanimated skip the animation (it jumps to the
// end value) when the user turned animations off in the system settings.
export const ease = Easing.out(Easing.cubic);
// The two curves of the Reanimated motion (Emil Kowalski's set): a strong ease-out for anything entering or growing,
// and an ease-in-out for something that moves or changes while on screen. Import these rather than redefining them.
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
// The one overshoot, for a success pop (a bundle that becomes whole in the cart): the kit's ease.pop as a Reanimated
// curve, taken from the kit rather than retyped.
export { EASE_POP } from "@naturecare/ui/src/curves";
// Shared native compositions. These describe presentation, never server progress.
export const motionDuration = {
  press: 100,
  feedback: 180,
  reveal: motion.base,
  brand: motion.slow,
  waiting: 1600,
} as const;
export const timing = (to: number, ms: number = motion.base) =>
  withTiming(to, {
    duration: ms,
    easing: ease,
    reduceMotion: ReduceMotion.System,
  });
export { ReduceMotion };
// Where a finger lets go (a sheet, a carousel, a zoom, the rope's weight, the bottom bar's marker), the motion is a
// spring that carries the finger's speed; everything that simply arrives keeps `timing`. PanResponder's vx/vy are px per
// ms; pass them as they are: `x.set(withSpring(target, springRelease(gesture.vx)))`. Critically damped, 0.8 after a flick,
// and Reanimated jumps to the end under the system's reduced motion.
export function springRelease(velocityPxPerMs: number, opts?: { duration?: number; flick?: boolean }) {
  return { ...releaseSpring(velocityPxPerMs, opts), reduceMotion: ReduceMotion.System };
}
export { DECELERATION, grabOrigin, isFlick, project, rubberClamp, rubberband };
// The system's reduced-motion setting, followed live: Reanimated's own hook reads it once at start-up, so turning it on
// mid-session (Android «إزالة الرسوم المتحركة», iOS «تقليل الحركة», the browser's prefers-reduced-motion) would leave the
// endless weather and an entrance moving until the app restarts. One listener for the whole app.
let reducedNow: boolean | null = null;
const reducedListeners = new Set<() => void>();
let following = false;
const setReduced = (value: boolean) => {
  if (reducedNow === value) return;
  reducedNow = value;
  reducedListeners.forEach((listener) => listener());
};
function follow() {
  if (following) return;
  following = true;
  if (Platform.OS === "web") {
    const query = typeof window !== "undefined" ? window.matchMedia?.("(prefers-reduced-motion: reduce)") : undefined;
    if (!query) return;
    setReduced(query.matches);
    query.addEventListener?.("change", (e) => setReduced(e.matches));
    return;
  }
  AccessibilityInfo.isReduceMotionEnabled().then(setReduced, () => {});
  AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
}
const subscribeReduced = (listener: () => void) => {
  follow();
  reducedListeners.add(listener);
  return () => { reducedListeners.delete(listener); };
};

/** The system's reduced-motion setting, re-rendering when she changes it (on the web export too, where Reanimated's
 * own hook may miss it: a smooth scroll or an entrance would then still play). */
export function useReducedMotionSetting() {
  const atStart = useReducedMotion();
  const initial = atStart || (Platform.OS === "web" && typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  return useSyncExternalStore(subscribeReduced, () => reducedNow ?? initial, () => initial);
}
