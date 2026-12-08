import React, { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence } from "react-native-reanimated";
import { timing, useReducedMotionSetting } from "./motion";
import { usePalette } from "./Theme";

// The actual cart change drives the mark, including deletion and undo. It never changes the cart. On the catalogue's
// brand bar it is drawn in the bar's ink, and `beat` (when given) plays the bounce instead of the count: the count
// changes at once, the bounce waits for the flying thumbnail to land.
export function CartMark({ count, icon, pressed = false, ink, glow, beat }: { count: number; icon: "basket" | "bag" | "box"; pressed?: boolean;
  ink?: string; glow?: string; beat?: number }) {
  const color = usePalette();
  const stroke = ink ?? color.brand;
  const previous = useRef(beat ?? count);
  const counted = useRef(count);
  const bounce = useSharedValue(0);
  const shine = useSharedValue(0);
  const direction = useSharedValue(1);
  const reduced = useReducedMotionSetting();
  const trigger = beat ?? count;
  useEffect(() => {
    if (previous.current === trigger) return;
    direction.set(beat != null || count >= counted.current ? 1 : -1);
    previous.current = trigger;
    counted.current = count;
    if (reduced) return;
    bounce.set(withSequence(ReduceMotion.System, timing(1, 130), timing(-0.3, 130), timing(0, 210)));
    shine.set(withSequence(ReduceMotion.System, timing(1, 130), timing(0, 380)));
  // The count is read for the direction only: the trigger decides.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger, bounce, shine, direction, reduced, beat]);
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: -3 * bounce.get() }, { rotate: `${bounce.get() * direction.get() * 12}deg` }, { scale: 1 + bounce.get() * 0.12 }] }));
  const halo = useAnimatedStyle(() => ({ opacity: shine.get(), transform: [{ scale: 0.6 + shine.get() * 0.6 }] }));
  const paths = icon === "bag" ? ["M8 14h24l2 20H6z", "M14 15V10a6 6 0 0112 0v5"]
    : icon === "box" ? ["M5 12l15-7 15 7-15 8z", "M5 12v17l15 7 15-7V12M20 20v16M12 9l15 7"]
      : ["M5 15h30l-4 18H9z", "M11 15l7-10M29 15L22 5M15 21v7M25 21v7"];
  return <View pointerEvents="none" accessible={false} style={styles.frame}>
    <Animated.View style={[StyleSheet.absoluteFill, halo]}><Svg width={30} height={30} viewBox="0 0 40 40"><Circle cx={20} cy={20} r={18} fill={glow ?? color.brandSoft} stroke={stroke} strokeWidth={1} /></Svg></Animated.View>
    <Animated.View style={[body, pressed && { opacity: 0.65 }]}><Svg width={28} height={28} viewBox="0 0 40 40" fill="none">
      {paths.map((d) => <Path key={d} d={d} stroke={stroke} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />)}
      <Path d="M17 24l3 3 5-6" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" opacity={count ? 1 : 0} />
    </Svg></Animated.View>
  </View>;
}
const styles = StyleSheet.create({ frame: { width: 30, height: 30, alignItems: "center", justifyContent: "center" } });
