// The empty cart as a small place rather than a blank page (owner, 25 December 2026: «كي لا تكون الصفحة بيضاء فارغة»): the
// light cart of EmptyCartScene on a soft hill of NatureCare's greens, a low gold sun behind it, and three of the logo's
// leaves coming down on the air. The cart rolls in, settles, then rocks a little on its wheels while the leaves pass.
//
// It is company, not a loop to sit through: after `ROUNDS` passes everything comes to rest, and a touch on the cart sends
// it round again. Reduced motion: the still picture, leaves lying where they would land. One clock drives it all, on the UI
// thread, moving only transform and opacity.
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useDerivedValue, useSharedValue, withDelay, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { EmptyCartScene } from "./EmptyCartScene";
import { GradientFill } from "./GradientFill";
import { useReduceMotion, useUITheme } from "./theme";

const HEIGHT = 208;
/** One pass of the leaves, and how many before the scene rests (30 s in all). */
const PASS = 6000, ROUNDS = 5;
/** Each leaf: where it starts and lands (from the middle), its size, its turn and the part of the pass it falls in. */
const LEAVES = [
  { x: 96, to: 62, size: 20, turn: 150, from: 0.04, end: 0.56, gold: false },
  { x: -30, to: -98, size: 16, turn: -210, from: 0.26, end: 0.8, gold: true },
  { x: 24, to: 112, size: 14, turn: 190, from: 0.44, end: 0.97, gold: false },
] as const;

export function EmptyCartStage({ label, testID }: { /** What a touch does, for a screen reader. */ label: string; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [play, setPlay] = useState(0);
  const clock = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(clock);
    clock.set(0);
    if (reduced) return;
    // After the cart's own arrival (half a second).
    clock.set(withDelay(520, withRepeat(withTiming(1, { duration: PASS, easing: Easing.linear }), ROUNDS, false)));
    return () => cancelAnimation(clock);
  }, [play, reduced, clock]);
  // A rock of 3 dp to each side, once out and once back in a pass; it starts and ends at rest.
  const sway = useDerivedValue(() => { const t = clock.get(); return Math.sin(t * Math.PI * 4) * 3 * Math.sin(t * Math.PI); });
  const hill = theme.brandSoft;
  return (
    <Pressable onPress={() => setPlay((n) => n + 1)} disabled={reduced} accessibilityRole={reduced ? "none" : "button"} accessibilityLabel={reduced ? undefined : label} testID={testID}
      style={({ pressed }) => ({ alignSelf: "stretch", height: HEIGHT, overflow: "hidden", alignItems: "center", justifyContent: "flex-end", opacity: pressed ? 0.88 : 1,
        borderRadius: theme.radius.lg, borderBottomLeftRadius: Math.round(theme.radius.lg / 3) })}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GradientFill colors={[theme.surfaceAlt, theme.surface]} end={{ x: 0, y: 1 }} />
        {/* In a layer of its own: a browser paints the gradient's positioned box over a plain sibling. */}
        <View style={StyleSheet.absoluteFill}><Svg width="100%" height="100%" viewBox="0 0 360 208" preserveAspectRatio="xMidYMax slice">
          <Circle cx={92} cy={82} r={46} fill={theme.goldSoft} />
          <Circle cx={92} cy={82} r={30} fill={theme.gold} opacity={0.22} />
          <Path d="M-60 176 C 20 118, 96 122, 168 152 C 244 182, 320 128, 420 146 V208 H-60 Z" fill={hill} opacity={0.62} />
          <Path d="M-60 184 C 60 158, 150 164, 214 172 C 290 181, 350 162, 420 170 V208 H-60 Z" fill={hill} />
          {/* A few blades of the same leaf at the cart's feet, each side. */}
          <Path d="M70 182 C 62 172, 63 163, 72 158 C 76 168, 76 176, 70 182 Z M80 184 C 78 174, 83 167, 92 166 C 92 176, 88 182, 80 184 Z M292 178 C 284 169, 285 160, 293 155 C 298 164, 298 172, 292 178 Z" fill={theme.success} opacity={0.5} />
        </Svg></View>
      </View>
      {LEAVES.map((leaf, i) => <Falling key={i} clock={clock} leaf={leaf} still={reduced} color={leaf.gold ? theme.gold : theme.success} />)}
      <View style={{ marginBottom: 6 }} pointerEvents="none"><EmptyCartScene play={play} reduced={reduced} size={1.12} sway={sway} ground={false} /></View>
    </Pressable>
  );
}

function Falling({ clock, leaf, still, color }: { clock: SharedValue<number>; leaf: (typeof LEAVES)[number]; still: boolean; color: string }) {
  const { x, to, size, turn, from, end } = leaf;
  const land = HEIGHT - 34;
  const style = useAnimatedStyle(() => {
    const t = still ? 1 : Math.min(1, Math.max(0, (clock.get() - from) / (end - from)));
    // Down at an even pace, side to side on the air, and gone as it touches the grass.
    const across = x + (to - x) * t + Math.sin(t * Math.PI * 3) * 12 * (1 - t);
    return { opacity: still ? 0.7 : Math.min(1, t * 8) * Math.min(1, (1 - t) * 7), transform: [{ translateX: across }, { translateY: -size + (land + size) * t }, { rotate: `${turn * t}deg` }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M4 20 C 2 9, 9 3, 21 3 C 21 15, 15 22, 4 20 Z" fill={color} />
        <Path d="M4 20 C 9 14, 13 10, 18 6" stroke="#ffffff" strokeOpacity={0.6} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
  );
}

