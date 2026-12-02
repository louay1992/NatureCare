// The gold dot on a section tile that holds changes not applied yet, one implementation for both apps' preferences.
// Motion: it arrives with opacity 0 → 1 and scale 0.9 → 1 (180ms, ease out, no overshoot) and leaves with opacity → 0
// and scale → 0.9 (140ms, ease out). Reduced motion: opacity only, 150ms.
import React, { useEffect, useRef } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export function PendingDot({ on, style, testID }: { on: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const show = useRef(new Animated.Value(on ? 1 : 0)).current;
  const size = useRef(new Animated.Value(on ? 1 : 0.9)).current;
  useEffect(() => {
    const ms = reduced ? 150 : on ? 180 : 140;
    const runs = [Animated.timing(show, { toValue: on ? 1 : 0, duration: ms, easing: ease.out, useNativeDriver: native })];
    if (reduced) size.setValue(1);
    else runs.push(Animated.timing(size, { toValue: on ? 1 : 0.9, duration: ms, easing: ease.out, useNativeDriver: native }));
    const anim = Animated.parallel(runs);
    anim.start();
    return () => anim.stop();
  }, [on, reduced, show, size]);
  return (
    <Animated.View pointerEvents="none" testID={on ? testID : undefined} aria-hidden
      style={[{ position: "absolute", top: 5, left: 7, width: 9, height: 9, borderRadius: 5, backgroundColor: theme.gold, borderWidth: 1.5, borderColor: theme.surface,
        opacity: show, transform: [{ scale: size }] }, style]} />
  );
}
