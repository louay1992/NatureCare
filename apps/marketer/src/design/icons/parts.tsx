// Building blocks of the animated icons. Each moving part is its own layer: an Svg on the shared 24-unit grid inside an
// Animated.View, so a part turns or lifts with a transform on the UI thread (Reanimated), with its own pivot
// (transformOrigin). Line drawing uses useAnimatedProps on strokeDashoffset. Both run the same on Android, iOS and the
// web export, and the icon's box never changes size: layout and touch areas stay fixed.
import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg from "react-native-svg";
import { useAccountFragments, useAccountDrawing } from "./JasmineAccountLayers";
import Animated, { cancelAnimation, ReduceMotion, withDelay, withRepeat, withSequence, withSpring, withTiming, Easing, type SharedValue } from "react-native-reanimated";
import { EASE_IN_OUT, EASE_OUT } from "../motion";
import { iconSprings } from "./tokens";

type AnimatedStyle = StyleProp<ViewStyle> | object;

/** The icon's fixed box. Decorative: the button around it carries the label. */
export function IconFrame({ size, children, testID, style }: { size: number; children: React.ReactNode; testID?: string; style?: StyleProp<ViewStyle> }) {
  return <View testID={testID} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden
    style={[{ width: size, height: size }, style]}>{useAccountFragments(children)}</View>;
}

/** One moving part, drawn on the whole 24-unit grid so every part lines up. `origin` is its pivot ("50% 13%"). */
export function Part({ size, style, origin, children }: { size: number; style?: AnimatedStyle; origin?: string; children: React.ReactNode }) {
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, origin ? { transformOrigin: origin } : null, style as StyleProp<ViewStyle>]}>
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">{useAccountDrawing(children)}</Svg>
  </Animated.View>;
}

// Timing helpers. Every one skips to its end value when the system asks for reduced motion (ReduceMotion.System); the
// icons also branch on useReducedMotionSetting() for the web export, where they set the end state directly.
/** Entering or settling: the strong ease-out. */
export const ease = (to: number, ms: number) => withTiming(to, { duration: ms, easing: EASE_OUT, reduceMotion: ReduceMotion.System });
/** A part moving on screen: the ease-in-out. */
export const glide = (to: number, ms: number) => withTiming(to, { duration: ms, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System });
/** Constant motion of a real, running operation (the only loops in the family). */
export const linear = (to: number, ms: number) => withTiming(to, { duration: ms, easing: Easing.linear, reduceMotion: ReduceMotion.System });
/** A low-bounce spring, only where the motion is physical (weight, a swing). */
export const weigh = (to: number, kind: keyof typeof iconSprings = "weight") => withSpring(to, { ...iconSprings[kind], reduceMotion: ReduceMotion.System });
// Reanimated types an animation as the value it animates (a number here).
export const sequence = (...steps: number[]): number => withSequence(ReduceMotion.System, ...steps);
export const later = (ms: number, animation: number): number => (ms > 0 ? withDelay(ms, animation, ReduceMotion.System) : animation);
export const forever = (animation: number): number => withRepeat(animation, -1, false, undefined, ReduceMotion.System);
/** Stops what a part was doing (a new event, the app going to the background, the icon leaving). */
export function halt(...values: SharedValue<number>[]) {
  values.forEach((value) => cancelAnimation(value));
}
