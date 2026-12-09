import React, { useEffect, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { motionDuration, timing, useReducedMotionSetting } from "./motion";

// One small entrance for a newly displayed state. Keep this on the section
// container, rather than replaying entrances for every virtualized row.
export function StateReveal({ stateKey, children, style }: {
  stateKey?: string | number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotionSetting();
  const progress = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    cancelAnimation(progress);
    progress.set(reduced ? 1 : 0);
    if (!reduced) progress.set(timing(1, motionDuration.reveal));
    return () => cancelAnimation(progress);
  }, [stateKey, progress, reduced]);
  const reveal = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: (1 - progress.get()) * 8 }],
  }));
  return <Animated.View pointerEvents="box-none" style={[style, reveal]}>{children}</Animated.View>;
}
