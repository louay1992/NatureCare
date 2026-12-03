// A progress bar for Plus (the next reward, the level, a challenge): the fill grows from the right in 360 ms ease-out
// when its value changes, and is announced as a progress bar with its label. Reduced motion shows it in place.
import React, { useEffect } from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { timing } from "../../design/motion";
import { usePalette } from "../../design/Theme";

export function Progress({ value, label, track, fill: fillColor, height = 8 }: { value: number; label: string; track?: string; fill?: string; height?: number }) {
  const c = usePalette();
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(timing(Math.max(0, Math.min(1, value)), 360));
  }, [p, value]);
  const fill = useAnimatedStyle(() => ({ width: `${p.get() * 100}%` as `${number}%` }));
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={{ height, borderRadius: height / 2, overflow: "hidden", backgroundColor: track ?? c.line }}>
      <Animated.View style={[{ height, backgroundColor: fillColor ?? c.brand, alignSelf: "flex-end", borderRadius: height / 2 }, fill]} />
    </View>
  );
}
