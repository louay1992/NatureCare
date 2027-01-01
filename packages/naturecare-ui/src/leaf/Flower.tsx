// The flower of the day: the logo's own 24 leaves, none redrawn. They stand closed in the morning, and every order he delivers opens some of
// them, from the heart outwards; when the round is done the whole flower is open. Its number is `lit` (0 to 24, bar.ts's litLeaves).
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, View, type StyleProp, type ViewStyle } from "react-native";
import { native } from "../motion";
import { useReduceMotion, useUITheme } from "../theme";
import { useLeaf } from "./colors";
import { LeafIcon } from "./text";
import { springOf } from "./spring";

const rest = () => new Animated.Value(1);

/** One lit leaf. It opens from the middle of the flower, along its own direction, and closes by fading. */
function Petal({ index, size, open, delay, landed }: { index: number; size: number; open: boolean; delay: number; /** It is there already: it fell into its place. */ landed: boolean }) {
  const { leafArt } = useUITheme(), reduced = useReduceMotion();
  const one = leafArt?.petals[index];
  const shown = useRef(open), at = useRef(new Animated.Value(open ? 1 : 0)).current, seen = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    if (shown.current === open) return;
    shown.current = open;
    if (reduced || (open && landed)) { at.setValue(open ? 1 : 0); seen.setValue(open ? 1 : 0); return; }
    if (!open) {
      const run = Animated.timing(seen, { toValue: 0, duration: 200, delay, useNativeDriver: native, isInteraction: false });
      run.start(({ finished }) => { if (finished) at.setValue(0); });
      return () => { run.stop(); seen.setValue(0); at.setValue(0); };
    }
    at.setValue(0);
    const run = Animated.sequence([Animated.delay(delay), Animated.parallel([
      Animated.spring(at, { toValue: 1, ...springOf("petal"), useNativeDriver: native, isInteraction: false }),
      Animated.timing(seen, { toValue: 1, duration: 150, easing: Easing.linear, useNativeDriver: native, isInteraction: false }),
    ])]);
    run.start();
    return () => { run.stop(); seen.setValue(1); at.setValue(1); };
  }, [open, delay, reduced, landed, at, seen]);
  if (!one) return null;
  const [x, y, w, h] = one.box, left = x * size, top = y * size, wide = w * size, high = h * size;
  // Its transform turns round the middle of the flower: there and back from its own middle.
  const dx = size / 2 - (left + wide / 2), dy = size / 2 - (top + high / 2);
  return (
    <Animated.Image source={one.image} fadeDuration={0} style={{ position: "absolute", left, top, width: wide, height: high, opacity: seen, transform: [
      { translateX: dx }, { translateY: dy },
      { scale: at.interpolate({ inputRange: [0, 1], outputRange: [0.32, 1] }) },
      { rotate: at.interpolate({ inputRange: [0, 1], outputRange: [index % 2 ? "14deg" : "-14deg", "0deg"] }) },
      { translateX: -dx }, { translateY: -dy },
    ] }} />
  );
}

export function DayFlower({ lit, size, pale, landed, style }: { lit: number; size: number; /** The petal that has just fallen into its place, by its number. */ landed?: number; /** On the leaf itself the closed ones are pale; on paper they stand in the shade. */ pale?: boolean; style?: StyleProp<ViewStyle> }) {
  const { leafArt } = useUITheme(), c = useLeaf(), reduced = useReduceMotion(), nod = useRef(rest()).current;
  const [was, setWas] = useState({ from: lit, to: lit });
  if (was.to !== lit) setWas({ from: was.to, to: lit });
  const { from } = was;
  useEffect(() => {
    if (from >= lit || reduced) return;
    // The flower nods once under the leaf that opens.
    const run = Animated.sequence([Animated.timing(nod, { toValue: 0.96, duration: 88, easing: Easing.bezier(0.3, 0, 0.6, 1), useNativeDriver: native, isInteraction: false }),
      Animated.timing(nod, { toValue: 1, duration: 352, easing: Easing.bezier(0.3, 1.7, 0.5, 1), useNativeDriver: native, isInteraction: false })]);
    run.start();
    return () => { run.stop(); nod.setValue(1); };
  }, [from, lit, reduced, nod]);
  if (!leafArt) return null;
  return (
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{ width: size, height: size, transform: [{ scale: nod }] }, style]}>
      {(!pale || lit < 24) && <Image source={pale ? leafArt.ghost : leafArt.closed} fadeDuration={0} style={{ position: "absolute", left: 0, top: 0, width: size, height: size }} />}
      {/* At night the closed leaves would sink into the bar. */}
      {c.dark && !pale && <Image source={leafArt.closed} fadeDuration={0} style={{ position: "absolute", left: 0, top: 0, width: size, height: size, opacity: 0.22, tintColor: "#FFFFFF" }} />}
      {leafArt.petals.map((_, i) => (i < Math.max(lit, from) ? <Petal key={i} index={i} size={size} open={i < lit} landed={i === landed} delay={i >= from ? (i - from) * 55 : (from - 1 - i) * 30} /> : null))}
    </Animated.View>
  );
}

/** An empty place: the pale flower with what belongs there in its heart. */
export function PaleFlower({ icon, size = 148, onLeaf, color }: { icon: string; size?: number; onLeaf?: boolean; color?: string }) {
  const { leafArt } = useUITheme(), c = useLeaf();
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {!!leafArt && <Image source={leafArt.ghost} fadeDuration={0} accessible={false} style={{ position: "absolute", left: 0, top: 0, width: size, height: size, opacity: c.dark && !onLeaf ? 0.32 : 1 }} />}
      {/* In a box of its own: a browser draws what is placed over what is not. */}
      <View><LeafIcon name={icon} size={Math.round(size * (onLeaf ? 0.27 : 0.24))} color={color ?? (c.dark && onLeaf ? c.onIvory : c.primary)} stroke={1.6} /></View>
    </View>
  );
}
