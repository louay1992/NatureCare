import { Platform } from "react-native";
import { Easing, ReduceMotion, useReducedMotion, withTiming } from "react-native-reanimated";
import { motion } from "./tokens";
// Every transition goes through here. ReduceMotion.System makes Reanimated skip the animation (it jumps to the
// end value) when the user turned animations off in the system settings.
export const ease = Easing.out(Easing.cubic);
// The two curves of the Reanimated motion (Emil Kowalski's set): a strong ease-out for anything entering or growing,
// and an ease-in-out for something that moves or changes while on screen. Import these rather than redefining them.
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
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
/** The system's reduced-motion setting, read again from the browser on the web export, where Reanimated's own hook may
 * miss it (a smooth scroll or an entrance would then still play). */
export function useReducedMotionSetting() {
  const reduced = useReducedMotion();
  return reduced || (Platform.OS === "web" && typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}
