import React, { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import Animated, { ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence } from "react-native-reanimated";
import { timing } from "./motion";
import { usePalette } from "./Theme";

// The actual cart change drives the mark, including deletion and undo. It never changes the cart.
export function CartMark({ count, icon, pressed = false }: { count: number; icon: "basket" | "bag" | "box"; pressed?: boolean }) {
  const color = usePalette();
  const previous = useRef(count);
  const bounce = useSharedValue(0);
  const glow = useSharedValue(0);
  const direction = useSharedValue(1);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (previous.current === count) return;
    direction.set(count > previous.current ? 1 : -1);
    previous.current = count;
    if (reduced) return;
    bounce.set(withSequence(ReduceMotion.System, timing(1, 130), timing(-0.3, 130), timing(0, 210)));
    glow.set(withSequence(ReduceMotion.System, timing(1, 130), timing(0, 380)));
  }, [count, bounce, glow, direction, reduced]);
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: -3 * bounce.get() }, { rotate: `${bounce.get() * direction.get() * 12}deg` }, { scale: 1 + bounce.get() * 0.12 }] }));
  const shine = useAnimatedStyle(() => ({ opacity: glow.get(), transform: [{ scale: 0.6 + glow.get() * 0.6 }] }));
  const paths = icon === "bag" ? ["M8 14h24l2 20H6z", "M14 15V10a6 6 0 0112 0v5"]
    : icon === "box" ? ["M5 12l15-7 15 7-15 8z", "M5 12v17l15 7 15-7V12M20 20v16M12 9l15 7"]
      : ["M5 15h30l-4 18H9z", "M11 15l7-10M29 15L22 5M15 21v7M25 21v7"];
  return <View pointerEvents="none" accessible={false} style={styles.frame}>
    <Animated.View style={[StyleSheet.absoluteFill, shine]}><Svg width={30} height={30} viewBox="0 0 40 40"><Circle cx={20} cy={20} r={18} fill={color.brandSoft} stroke={color.brand} strokeWidth={1} /></Svg></Animated.View>
    <Animated.View style={[body, pressed && { opacity: 0.65 }]}><Svg width={28} height={28} viewBox="0 0 40 40" fill="none">
      {paths.map((d) => <Path key={d} d={d} stroke={color.brand} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />)}
      <Path d="M17 24l3 3 5-6" stroke={color.brand} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" opacity={count ? 1 : 0} />
    </Svg></Animated.View>
  </View>;
}
const styles = StyleSheet.create({ frame: { width: 30, height: 30, alignItems: "center", justifyContent: "center" } });
