// Something on the page gives its place to another: the next customer after a delivery, another part of his day. The old one leaves first,
// quickly, and only then the new one comes up, so two texts never lie over each other and nothing jumps in the first frame.
import React, { useEffect, useRef, useState } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { ease, native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";

const OUT = 90, IN = 240;
export function InPlace({ id, children, rise = 10, style, testID }: { /** What stands here; the same one only redraws. */ id: string; children: React.ReactNode; rise?: number; style?: StyleProp<ViewStyle>; testID?: string }) {
  const reduced = useReduceMotion(), seen = useRef(new Animated.Value(1)).current, [shown, setShown] = useState(id), last = useRef(children);
  const live = shown === id;
  // What stood here is kept as it was drawn last, for the moment in which it leaves.
  const old = last.current;
  useEffect(() => { if (live) last.current = children; });
  useEffect(() => {
    if (live) return;
    return landRun(Animated.timing(seen, { toValue: 0, duration: reduced ? 60 : OUT, useNativeDriver: native }), () => setShown(id), OUT);
  }, [id, live, reduced, seen]);
  useEffect(() => {
    if (!live) return;
    const run = Animated.timing(seen, { toValue: 1, duration: reduced ? 110 : IN, easing: ease.out, useNativeDriver: native });
    return landRun(run, () => seen.setValue(1), IN);
  }, [live, reduced, seen]);
  return <Animated.View testID={testID} style={[{ opacity: seen, transform: reduced || !live ? undefined : [{ translateY: seen.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] }, style]}>{live ? children : old}</Animated.View>;
}
