import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { motionDuration, timing, useReducedMotionSetting } from "./motion";
import { Image } from "expo-image";
import { usePalette } from "./Theme";

// The NatureCare Marketer logo (gold bag, green flower and leaf), shown as designed in the header and on
// sign-in. assets/marketer-mark.png is a 256 px copy of assets/marketer-icon.png, which is the launcher icon.
// uri is a logo set from the console (src/live/BrandLogo.tsx); the bundled mark shows while it loads and
// whenever it cannot be loaded.
const mark = require("../../assets/marketer-mark.png");

export function BrandMark({ size = 46, label, uri, animated = false, fallback = mark }: { fallback?: number; size?: number; label?: string; uri?: string; animated?: boolean }) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const [failed, setFailed] = useState<string>();
  const reveal = useSharedValue(animated && !reduced ? 0 : 1);
  useEffect(() => {
    cancelAnimation(reveal);
    if (!animated || reduced) { reveal.set(1); return; }
    reveal.set(0);
    reveal.set(timing(1, motionDuration.brand));
    return () => cancelAnimation(reveal);
  }, [animated, reduced, reveal]);
  const entry = useAnimatedStyle(() => ({ opacity: reveal.get(), transform: [{ translateY: (1 - reveal.get()) * 7 }, { scale: 0.92 + reveal.get() * 0.08 }] }));
  const halo = useAnimatedStyle(() => ({ opacity: 0.34 * (1 - reveal.get()), transform: [{ scale: 1 + reveal.get() * 0.18 }] }));
  const remote = !!uri && uri !== failed;
  return (
    <View style={{ width: size, height: size }}>
    {animated && !reduced && <Animated.View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { borderRadius: size * 0.24, borderColor: color.gold, borderWidth: 2 }, halo]} />}
    <Animated.View style={entry}><Image source={remote ? { uri } : fallback} placeholder={fallback} placeholderContentFit="cover" contentFit="cover"
      cachePolicy="memory-disk" transition={remote && !reduced ? motionDuration.feedback : 0} onError={() => uri && setFailed(uri)}
      accessible={!!label} accessibilityLabel={label}
      style={{ width: size, height: size, borderRadius: size * 0.24 }} /></Animated.View>
    </View>
  );
}
