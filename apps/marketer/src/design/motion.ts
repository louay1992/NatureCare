import { Easing, ReduceMotion, withTiming } from "react-native-reanimated";
import { motion } from "./tokens";
// Every transition goes through here. ReduceMotion.System makes Reanimated skip the animation (it jumps to the
// end value) when the user turned animations off in the system settings.
export const ease = Easing.out(Easing.cubic);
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
