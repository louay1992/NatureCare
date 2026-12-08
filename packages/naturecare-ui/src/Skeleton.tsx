// Loading placeholders shaped like the content that is coming (cards, rows, amounts), with a soft light sweep moving
// right to left. Reduced motion shows the same shapes without the sweep. Use the presets for lists and cards so every
// screen waits the same way instead of showing a bare spinner.
import React, { useEffect, useRef, useState } from "react";
import { Animated, View, type DimensionValue, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export function SkeletonBlock({ width = "100%", height = 14, radius, style }: { width?: DimensionValue; height?: number; radius?: number; style?: ViewStyle }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const sweep = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(0);
  useEffect(() => {
    if (reduced || !w) return;
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 1250, easing: ease.inOut, useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [reduced, w, sweep]);
  return (
    <View accessible={false} onLayout={e => setW(e.nativeEvent.layout.width)}
      style={[{ width, height, borderRadius: radius ?? Math.min(theme.radius.sm, height / 2), backgroundColor: theme.surfaceAlt, overflow: "hidden" }, style]}>
      {!reduced && w > 0 && (
        <Animated.View style={{ position: "absolute", top: 0, bottom: 0, width: w * 0.6,
          transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [w, -w * 0.6] }) }] }}>
          <LinearGradient colors={["transparent", "rgba(255,255,255,0.55)", "transparent"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1 }} />
        </Animated.View>
      )}
    </View>
  );
}

/** A card placeholder: title line, two detail lines and an amount, matching the apps' order and ledger cards. */
export function SkeletonCard({ lines = 2, amount = true }: { lines?: number; amount?: boolean }) {
  const theme = useUITheme();
  const pad = theme.density === "compact" ? 12 : 16;
  return (
    <View accessible accessibilityLabel="جارٍ التحميل" style={{ backgroundColor: theme.surface, borderRadius: theme.radius.md, borderCurve: "continuous", borderWidth: 1, borderColor: theme.line, padding: pad, gap: 10 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12 }}>
        <SkeletonBlock width={40} height={40} radius={theme.radius.sm} />
        <View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}>
          <SkeletonBlock width="62%" height={14} />
          <SkeletonBlock width="38%" height={12} />
        </View>
        {amount && <SkeletonBlock width={72} height={18} />}
      </View>
      {Array.from({ length: Math.max(0, lines - 1) }, (_, i) => <SkeletonBlock key={i} width={i % 2 ? "70%" : "88%"} height={12} style={{ alignSelf: "flex-end" }} />)}
    </View>
  );
}

/** A list of card placeholders; staggered so the list seems to arrive rather than flash. */
export function SkeletonList({ count = 4, lines = 2, amount = true }: { count?: number; lines?: number; amount?: boolean }) {
  return <View style={{ gap: 12 }}>{Array.from({ length: count }, (_, i) => <SkeletonCard key={i} lines={lines} amount={amount} />)}</View>;
}
