// The kit's two Reanimated curves (Emil Kowalski's set), in one place: a strong ease-out for anything entering or
// growing, and an ease-in-out for something that moves or changes while on screen. Worklet-safe (Reanimated's Easing),
// unlike motion.ts, which serves React Native's Animated. Import these rather than retyping the cubic-beziers.
import { Easing } from "react-native-reanimated";

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
