import { WheelPrizeArt } from "./WheelPrizeArt";
import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { markRelief, NatureCareFlower, type CelebrationArtState } from "@naturecare/ui";
import { EASE_OUT, ReduceMotion } from "../../design/motion";
import { usePalette, useThemeName } from "../../design/Theme";
import { isDark } from "../../design/palettes";

const PETALS = Array.from({ length: 18 }, (_, i) => ({
  angle: (i * 137.5 - 90) * Math.PI / 180,
  distance: 54 + i % 4 * 17,
  rotation: i * 47,
}));

/** A single, short burst around the real brand mark; no looping and no moving layout bounds. */
export function WheelWinArt({ state, prize }: { state: CelebrationArtState; prize?: {kind:string;role?:string} }) {
  const c = usePalette();
  const dark = isDark(useThemeName());
  const progress = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(progress);
    if (state.reduced || !state.entered) { progress.set(state.reduced ? 1 : 0); return; }
    progress.set(withTiming(1, { duration: 1100, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
    return () => cancelAnimation(progress);
  }, [progress, state.entered, state.reduced]);
  const seal = useAnimatedStyle(() => ({ transform: [{ scale: state.reduced ? 1 : 0.9 + 0.1 * progress.get() }] }));
  return <View style={[s.stage, { height: state.heroHeight }]} accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
    {!state.reduced && PETALS.map((petal, i) => <Petal key={i} petal={petal} progress={progress} color={i % 2 ? c.gold : c.brand} />)}
    <Animated.View style={[s.seal, { backgroundColor: c.surface, borderColor: c.gold }, seal]}>
      {prize ? <WheelPrizeArt prize={prize} size={80}/> : <NatureCareFlower size={70} relief={markRelief(c.brand, dark).flower} shade={0.55} />}
    </Animated.View>
  </View>;
}

function Petal({ petal, progress, color }: { petal: typeof PETALS[number]; progress: ReturnType<typeof useSharedValue<number>>; color: string }) {
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return { opacity: p <= 0 ? 0 : Math.max(0, Math.min(1, (1 - p) * 2.8)), transform: [
      { translateX: Math.cos(petal.angle) * petal.distance * p },
      { translateY: Math.sin(petal.angle) * petal.distance * p + 42 * p * p },
      { rotate: `${petal.rotation + p * 120}deg` },
      { scale: 0.4 + p * 0.6 },
    ] };
  });
  return <Animated.View pointerEvents="none" style={[s.petal, { backgroundColor: color }, style]} />;
}

const s = StyleSheet.create({
  stage: { alignItems: "center", justifyContent: "center", width: 280 },
  seal: { width: 108, height: 108, borderRadius: 54, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  petal: { position: "absolute", width: 7, height: 12, borderRadius: 3 },
});
