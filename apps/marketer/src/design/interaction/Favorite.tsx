import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, StyleSheet } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useSharedValue,
  withTiming,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { useReducedMotionSetting } from "../motion";
import { useJasmine } from "../Theme";
type Props = { selected: boolean; children: ReactNode };
export function Favorite(props: Props) {
  return Platform.OS === "web" ? <>{props.children}</> : <NativeFavorite {...props} />;
}
function NativeFavorite({ selected, children }: Props) {
  const reduced = useReducedMotionSetting(),
    jasmine = useJasmine(),
    before = useRef(selected);
  const [show, setShow] = useState(false),
    p = useSharedValue(1);
  useEffect(() => {
    const changed = before.current !== selected;
    before.current = selected;
    if (!changed || reduced) {
      p.set(1);
      setShow(false);
      return;
    }
    setShow(selected);
    p.set(0);
    p.set(withTiming(1, { duration: selected ? 565 : 215, easing: Easing.linear }));
    const timer = setTimeout(() => setShow(false), 585);
    return () => clearTimeout(timer);
  }, [selected, reduced, p]);
  const pulse = useAnimatedStyle(() => ({
    transform: [
      {
        scale: selected ? interpolate(p.get(), [0, 0.27, 0.49, 0.69, 1], [0.89, 1.22, 0.984, 1, 1]) : 0.86 + 0.14 * p.get(),
      },
    ],
  }));
  const hue = jasmine ? "#d19738" : "#159774";
  const rim = useAnimatedStyle(() => ({
    opacity: Math.max(0, 0.95 - 1.4 * p.get()),
    transform: [{ scale: 0.55 + 1.55 * p.get() }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[pulse, { alignItems: "center", justifyContent: "center" }]}>
      {children}
      {show && (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, rim, { borderWidth: 1.5, borderColor: hue, borderRadius: 24 }]} />
          {Array.from({ length: 8 }, (_, i) => (
            <Petal key={i} p={p} i={i} color={[hue, "#a6c566", "#e8bd6b", "#207b4f"][i % 4]} />
          ))}
        </>
      )}
    </Animated.View>
  );
}
function Petal({ p, i, color }: { p: SharedValue<number>; i: number; color: string }) {
  const a = ((i * 45 - 16) * Math.PI) / 180,
    r = i % 2 ? 25 : 30;
  const style = useAnimatedStyle(() => {
    const time = Math.min(1, (p.get() * 565) / (460 + (i % 3) * 42)),
      times = [0, 0.26, 0.61, 1];
    const d = interpolate(time, times, [9, 20, r, r + 3]);
    return {
      opacity: interpolate(time, times, [0, 1, 0.94, 0]),
      transform: [
        { translateX: Math.cos(a) * d },
        { translateY: Math.sin(a) * d },
        { rotate: i * 45 + interpolate(time, times, [5, 50, 80, 117]) + "deg" },
        { scale: interpolate(time, times, [0.3, 1.06, 0.78, 0.3]) },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        style,
        {
          position: "absolute",
          backgroundColor: color,
          width: 5,
          height: 7,
          borderTopLeftRadius: 5,
          borderBottomRightRadius: 5,
        },
      ]}
    />
  );
}
