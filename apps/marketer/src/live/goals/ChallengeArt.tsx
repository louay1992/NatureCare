// The hero of the payout scene (motion map row 19): the prize as a gold medallion carrying the NatureCare leaf, with
// the team as four small petals around it. It lands once when the window has opened (rise 10 → 0, scale 0.92 → 1 and
// fade, 420 ms, strong ease-out) and then rests: nothing loops. Reduced motion shows it at rest.
import React, { useEffect } from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Ellipse, G, Path } from "react-native-svg";
import type { CelebrationArtState } from "@naturecare/ui";
import { EASE_OUT, ReduceMotion } from "../../design/motion";
import { usePalette } from "../../design/Theme";

export function PrizeArt({ state }: { state: CelebrationArtState }) {
  const c = usePalette();
  const size = Math.min(state.heroHeight - 24, 164);
  const land = useSharedValue(state.reduced ? 1 : 0);
  useEffect(() => {
    if (state.entered) land.set(withTiming(1, { duration: 420, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [state.entered, land]);
  const style = useAnimatedStyle(() => ({ opacity: land.get(), transform: [{ translateY: (1 - land.get()) * 10 }, { scale: 0.92 + 0.08 * land.get() }] }));
  return (
    <View style={{ height: state.heroHeight, alignItems: "center", justifyContent: "center" }} accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
      <Animated.View style={style}>
        <Svg width={size} height={size} viewBox="0 0 160 160">
          {/* The team: four petals behind the medallion. */}
          {[45, 135, 225, 315].map((angle) => (
            <G key={angle} rotation={angle} origin="80, 80">
              <Ellipse cx={80} cy={22} rx={13} ry={22} fill={c.brandSoft} stroke={c.brand} strokeWidth={1.5} opacity={0.9} />
            </G>
          ))}
          <Circle cx={80} cy={80} r={48} fill={c.gold} />
          <Circle cx={80} cy={80} r={39} fill="none" stroke={c.goldInk} strokeWidth={1.5} opacity={0.45} />
          {/* The leaf of the NatureCare mark. */}
          <Path d="M80 108 C60 96 58 70 80 52 C102 70 100 96 80 108 Z" fill={c.brandDeep} />
          <Path d="M80 104 L80 66" stroke={c.gold} strokeWidth={2} strokeLinecap="round" />
          <Path d="M80 88 L70 78 M80 80 L90 71" stroke={c.gold} strokeWidth={1.6} strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}
