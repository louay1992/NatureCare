// The peer's presence beside a chat title: a filled green dot while she is here, a faint one otherwise, a hollow one
// when the state is not known. A change pops the dot once (ease.pop over duration.pop); reduced motion swaps it at once.
import React, { useEffect, useRef, useState } from "react";
import { Animated } from "react-native";
import { duration, ease, native } from "../motion";
import { useReduceMotion, useUITheme } from "../theme";

export type PresenceState = "online" | "away" | "unknown";

export function PresenceDot({ state, size = 10, testID }: { state: PresenceState; size?: number; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    if (reduced) { scale.setValue(1); return undefined; }
    scale.setValue(0.6);
    const pop = Animated.timing(scale, { toValue: 1, duration: duration.pop, easing: ease.pop, useNativeDriver: native });
    pop.start();
    return () => pop.stop();
  }, [state, reduced, scale]);
  const fill = state === "online" ? theme.success : state === "away" ? theme.inkSoft : "transparent";
  return (
    <Animated.View aria-hidden testID={testID} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fill,
      opacity: state === "away" ? 0.55 : 1, borderWidth: state === "unknown" ? 1.5 : 0, borderColor: theme.inkSoft,
      transform: [{ scale }] }} />
  );
}
