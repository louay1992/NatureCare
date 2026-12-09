import React, { useEffect, useRef, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { motionDuration, timing, useReducedMotionSetting } from "./motion";

// Render the correct value immediately. Only its presentation responds to a change;
// neither financial calculations nor screen-reader content wait for a count-up.
export function ValuePulse({ value, children, style }: {
  value: string | number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotionSetting();
  const progress = useSharedValue(1);
  const previous = useRef(value);
  useEffect(() => {
    if (reduced) { previous.current = value; cancelAnimation(progress); progress.set(1); return; }
    if (Object.is(previous.current, value)) return;
    previous.current = value;
    cancelAnimation(progress);
    progress.set(0);
    progress.set(timing(1, motionDuration.feedback));
    return () => cancelAnimation(progress);
  }, [value, progress, reduced]);
  const pulse = useAnimatedStyle(() => ({
    opacity: 0.74 + progress.get() * 0.26,
    transform: [{ scale: 0.985 + progress.get() * 0.015 }],
  }));
  return <Animated.View pointerEvents="box-none" style={[style, pulse]}>{children}</Animated.View>;
}
