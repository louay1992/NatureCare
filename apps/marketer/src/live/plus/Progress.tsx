// A progress bar for Plus (the next reward, the level, a challenge): the fill grows from the right in 360 ms ease-out
// when its value changes, and is announced as a progress bar with its label. Reduced motion shows it in place.
import React, { useEffect } from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { timing } from "../../design/motion";
import { usePalette } from "../../design/Theme";

export function Progress({ value, label, track, fill: fillColor, height = 8, testID }: { value: number; label: string; track?: string; fill?: string; height?: number; testID?: string }) {
  const c = usePalette();
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(timing(Math.max(0, Math.min(1, value)), 360));
  }, [p, value]);
  const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);
  const fill = useAnimatedStyle(() => ({ width: `${p.get() * 100}%` as `${number}%` }));
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={{ height, borderRadius: height / 2, overflow: "hidden", backgroundColor: track ?? c.line }}>
      <Animated.View style={[{ height, backgroundColor: fillColor ?? c.brand, alignSelf: "flex-end", borderRadius: height / 2 }, fill]} />
    </View>
  );
}
