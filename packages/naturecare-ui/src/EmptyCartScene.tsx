// The empty cart's drawing (owner's brief, 7 December 2026, after the «Empty Cart» example of a reference reel): an
// original light cart in NatureCare's lines (the brand green, a gold rim) with the identity's leaf growing from its
// basket. On arrival (the cart opened empty, or its last line just removed) it rolls in a short way from the right,
// the way an Arabic page moves forward, its wheels turning with the distance, and settles on its two wheels with a soft
// dip, all within about half a second. The title and the button beside it are there from the first frame: the
// drawing never holds them back.
//
// Reduced motion: the still drawing. `play` changes replay the arrival (the last line removed while the scene shows).
// Reanimated, so imported from its own path (`@naturecare/ui/src/EmptyCartScene`).
import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, G, Line, Path } from "react-native-svg";
import { useReduceMotion, useUITheme } from "./theme";
import { EASE_OUT } from "./curves";

const W = 176, H = 120;
/** How far the cart rolls in, and the wheel's radius (its turn follows the distance: 2πr per turn). */
const ROLL = 46, WHEEL = 8;
const TURN = (ROLL / (2 * Math.PI * WHEEL)) * 360;
/** The wheels' centres in the drawing. */
const WHEELS = [{ x: 64, y: 92 }, { x: 112, y: 92 }];

/** `sway`: how far (dp of the drawing) a stage rolls the cart about its place; the wheels turn with it. `ground`: its own line. */
export function EmptyCartScene({ play = 0, reduced: reducedProp, size = 1, sway, ground = true }: { play?: number; reduced?: boolean; size?: number; sway?: SharedValue<number>; ground?: boolean }) {
  const theme = useUITheme();
  const kitReduced = useReduceMotion();
  const reduced = reducedProp ?? kitReduced;
  const x = useSharedValue(reduced ? 0 : ROLL);
  const dip = useSharedValue(0);
  const fade = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) { x.set(0); dip.set(0); fade.set(1); return; }
    x.set(ROLL); fade.set(0); dip.set(0);
    x.set(withTiming(0, { duration: 460, easing: EASE_OUT }));
    fade.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
    // Lands on its wheels: the body dips 2dp and comes back as the roll ends (≈ 520 ms in all).
    dip.set(withDelay(360, withSequence(withTiming(2.2, { duration: 80, easing: EASE_OUT }), withTiming(0, { duration: 120, easing: EASE_OUT }))));
  }, [play, reduced, x, dip, fade]);
  const cart = useAnimatedStyle(() => ({ opacity: fade.get(), transform: [{ translateX: (x.get() + (sway?.get() ?? 0)) * size }] }));
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: dip.get() * size }] }));
  // Rolling left, the wheels turn counter-clockwise by the distance still to go.
  const wheel = useAnimatedStyle(() => ({ transform: [{ rotate: `${((x.get() + (sway?.get() ?? 0)) / ROLL) * TURN}deg` }] }));
  const ink = theme.brand, rim = theme.gold, leaf = theme.success;
  const s = (n: number) => n * size;
  return (
    <View style={{ width: s(W), height: s(H), pointerEvents: "none" }} accessible={false} importantForAccessibility="no-hide-descendants">
      {/* The ground, with the identity's small leaf at its end: it stays put while the cart arrives. */}
      {ground && <Svg width={s(W)} height={s(H)} viewBox={`0 0 ${W} ${H}`} style={StyleSheet.absoluteFill}>
        <Line x1={22} y1={103} x2={154} y2={103} stroke={theme.line} strokeWidth={3} strokeLinecap="round" />
        <Path d="M22 103 C 16 96, 18 90, 26 88 C 27 95, 26 99, 22 103 Z" fill={leaf} opacity={0.55} />
      </Svg>}
      <Animated.View style={[StyleSheet.absoluteFill, cart]}>
        <Animated.View style={[StyleSheet.absoluteFill, body]}>
          <Svg width={s(W)} height={s(H)} viewBox={`0 0 ${W} ${H}`}>
            {/* The handle on the right: the cart is pushed toward the left, the way the page moves forward. */}
            <Path d="M150 22 L136 22 L128 34" stroke={ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            {/* The leaf growing from the basket (NatureCare's mark), behind the basket's front edge. */}
            <G>
              <Path d="M88 38 C 86 26, 92 16, 104 12 C 106 24, 100 34, 88 38 Z" fill={leaf} />
              <Path d="M88 38 C 92 30, 96 24, 102 16" stroke={theme.surface} strokeWidth={1.4} strokeLinecap="round" fill="none" opacity={0.8} />
              <Path d="M86 38 C 80 30, 70 28, 64 32 C 70 38, 78 40, 86 38 Z" fill={leaf} opacity={0.7} />
            </G>
            {/* The basket: a light frame with a gold rim and three soft ribs. */}
            <Path d="M128 34 L46 34 L54 74 L120 74 Z" stroke={ink} strokeWidth={4} strokeLinejoin="round" fill={theme.surface} />
            <Line x1={46} y1={34} x2={128} y2={34} stroke={rim} strokeWidth={4} strokeLinecap="round" />
            <Line x1={70} y1={38} x2={74} y2={70} stroke={ink} strokeWidth={2} strokeLinecap="round" opacity={0.35} />
            <Line x1={88} y1={38} x2={88} y2={70} stroke={ink} strokeWidth={2} strokeLinecap="round" opacity={0.35} />
            <Line x1={106} y1={38} x2={102} y2={70} stroke={ink} strokeWidth={2} strokeLinecap="round" opacity={0.35} />
            <Line x1={50} y1={54} x2={124} y2={54} stroke={ink} strokeWidth={2} strokeLinecap="round" opacity={0.35} />
            {/* The chassis down to the axle. */}
            <Path d="M120 74 L124 84 L56 84" stroke={ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Animated.View>
        {WHEELS.map((w) => (
          <Animated.View key={w.x} style={[styles.wheel, { left: s(w.x - WHEEL - 2), top: s(w.y - WHEEL - 2), width: s((WHEEL + 2) * 2), height: s((WHEEL + 2) * 2) }, wheel]}>
            <Svg width={s((WHEEL + 2) * 2)} height={s((WHEEL + 2) * 2)} viewBox={`0 0 ${(WHEEL + 2) * 2} ${(WHEEL + 2) * 2}`}>
              <Circle cx={WHEEL + 2} cy={WHEEL + 2} r={WHEEL} stroke={ink} strokeWidth={3.4} fill={theme.surface} />
              {/* One spoke and a gold hub, so the turn reads. */}
              <Line x1={WHEEL + 2} y1={4.5} x2={WHEEL + 2} y2={WHEEL + 2} stroke={ink} strokeWidth={2} strokeLinecap="round" />
              <Circle cx={WHEEL + 2} cy={WHEEL + 2} r={2.4} fill={rim} />
            </Svg>
          </Animated.View>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wheel: { position: "absolute" },
});
