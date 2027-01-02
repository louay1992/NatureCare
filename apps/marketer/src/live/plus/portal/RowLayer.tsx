import { useLayoutEffect, useRef, type ReactNode } from "react";
import { View, StyleSheet } from "react-native";
import Animated, { Easing, useSharedValue, useAnimatedStyle, withTiming } from "react-native-reanimated";
import type { RowFlow } from "./rowFlow";

// Translate only the docked marks. The finger, a throw and the open fan work in
// screen coordinates. A moved scroll row is rejoined when the throw settles.
export function RowLayer({
  flow,
  free,
  reduced,
  children,
}: {
  flow?: RowFlow;
  free: boolean;
  reduced: boolean;
  children: ReactNode;
}) {
  const offset = flow?.offset,
    base = flow?.base ?? 0;
  const correction = useSharedValue(0),
    previous = useRef(false);
  useLayoutEffect(() => {
    const gap = offset && !reduced && previous.current && !free ? offset.get() - base : 0;
    previous.current = free;
    correction.set(gap);
    if (gap) correction.set(withTiming(0, { duration: 285, easing: Easing.bezier(0.22, 0.62, 0.18, 1) }));
  }, [free, offset, base, correction, reduced]);
  const follow = useAnimatedStyle(() => ({
    transform: [{ translateY: free || !offset ? 0 : base - offset.get() + correction.get() }],
  }));
  const top = free ? 0 : (flow?.above ?? 0),
    bottom = free ? 0 : (flow?.below ?? 0);
  return (
    // Native from birth: a flattened view that gains its clip later is created without its box-none on Android.
    <View
      collapsable={false}
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, { top, bottom, overflow: flow && !free ? "hidden" : "visible" }]}
    >
      <Animated.View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, { top: -top, bottom: -bottom }, follow]}
        onTouchStart={free ? undefined : flow?.engage}
      >
        {children}
      </Animated.View>
    </View>
  );
}
