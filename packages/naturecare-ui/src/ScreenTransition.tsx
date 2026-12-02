// Screen and section entrances, chosen by destination (development plan §8, owner reference). In right-to-left,
// going forward enters from the left edge and going back from the right. Exits are shorter than entrances.
//   forward / back : slide with a slight fade (lists into details, details back to lists)
//   fade           : tab switches and replacements of equal rank
//   expand         : a card opening into its own screen (scale from 0.94)
//   rise           : sheets, results and receipts (from below)
//   pop            : small confirmations and empty/success states (overshoot)
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { duration, ease, native } from "./motion";
import { useReduceMotion } from "./theme";

export type TransitionKind = "forward" | "back" | "fade" | "expand" | "rise" | "pop";

export function ScreenTransition({ kind = "fade", transitionKey, children, style, fill = true, duration: length }: {
  kind?: TransitionKind; transitionKey?: string | number; children: ReactNode; style?: StyleProp<ViewStyle>;
  /** A quicker entrance for a part of a screen (a section switch) than for a whole screen. */
  duration?: number;
  /** Fill the parent (a screen). Off for a part of a scrolling page, which keeps the height of its content. */
  fill?: boolean;
}) {
  const reduced = useReduceMotion();
  const t = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { t.setValue(1); return; }
    t.setValue(0);
    const run = Animated.timing(t, { toValue: 1, duration: length ?? (kind === "pop" ? duration.enter : duration.screen), easing: kind === "pop" ? ease.pop : ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [transitionKey, kind, reduced, t, length]);
  const transform = kind === "forward" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] }) }]
    : kind === "back" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }]
    : kind === "expand" ? [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }]
    : kind === "rise" ? [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [32, 0] }) }]
    : kind === "pop" ? [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }]
    : [];
  return <Animated.View style={[fill && { flex: 1 }, { opacity: t, transform }, style]}>{children}</Animated.View>;
}
