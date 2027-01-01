// The figures drawn inside the hero stage's panels (HeroStage.tsx): a ring that draws itself to a share, bars that
// grow from their foot, and a counter that rolls up to its figure. Each starts with the panel line it sits on
// (`useStageEntry`), so a panel arrives as one gesture: its title, then its figure drawing in. Shown again without a
// turn (a re-render, a figure that changes in place), they move from where they are, never from zero.
// Reduced motion: drawn at their value at once.
// Needs react-native-reanimated; imported from its own path (`@naturecare/ui/src/StageFigures`).
import React, { useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "./internal";
import Svg, { Path } from "react-native-svg";
import Animated, { Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useStageEntry } from "./HeroStage";
import { PumpCounter, type PumpCounterProps } from "./PumpCounter";
import { useUITheme } from "./theme";
import { withAlpha } from "./color";
import { EASE_OUT } from "./curves";
import { circlePath } from "./svgPath";

const NEVER = ReduceMotion.Never;
// Paths, not Circles: the ring mounts with its panel on every turn of the stage (svgPath.ts).
const Arc = Animated.createAnimatedComponent(Path);
const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);

/** A ring filled to `value` (0–1) clockwise from the top, its centre holding `children` (the percentage). */
export function StageRing({ value, size = 92, stroke = 8, color, track, order = 1, children, testID }: {
  value: number; size?: number; stroke?: number; color: string; track?: string; order?: number; children?: ReactNode; testID?: string;
}) {
  const theme = useUITheme();
  const entry = useStageEntry();
  const r = (size - stroke) / 2, length = 2 * Math.PI * r;
  const ring = circlePath(size / 2, size / 2, r);
  const share = useSharedValue(entry.animate ? 0 : clamp(value));
  useEffect(() => {
    const to = clamp(value);
    if (entry.reduced) { share.set(to); return; }
    share.set(withDelay(entry.delay(order), withTiming(to, { duration: 900, easing: EASE_OUT, reduceMotion: NEVER })));
    // The ring follows its value; the panel's arrival only sets the first delay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - share.get()) }));
  return (
    <View testID={testID} style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: "-90deg" }] }}>
        <Path d={ring} stroke={track ?? withAlpha(theme.onHero, 0.16)} strokeWidth={stroke} fill="none" />
        <Arc d={ring} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${length} ${length}`} animatedProps={props} />
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]}>{children}</View>
    </View>
  );
}

export type StageBar = { key: string; value: number; label: string; spoken: string };

/** Bars side by side, first on the right, growing from their foot one after another; a tap selects one. */
export function StageBars({ bars, selected, onSelect, color, idle, height = 54, order = 2, labelColor }: {
  bars: StageBar[]; selected: number; onSelect: (index: number) => void; color: string; idle: string; height?: number; order?: number; labelColor: string;
}) {
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  const theme = useUITheme();
  return (
    <View style={styles.bars}>
      {bars.map((bar, index) => (
        <Pressable key={bar.key} accessibilityRole="button" accessibilityLabel={bar.spoken} accessibilityState={{ selected: index === selected }}
          onPress={() => onSelect(index)} style={({ pressed }) => [styles.barSlot, pressed && { opacity: 0.7 }]}>
          <View style={{ height, justifyContent: "flex-end", alignItems: "center", width: "100%" }}>
            <Bar share={bar.value / max} height={height} color={index === selected ? color : idle} order={order} at={index} />
          </View>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.barLabel, { color: labelColor, fontFamily: index === selected ? theme.font.bold : theme.font.regular,
            fontWeight: index === selected && !theme.font.bold ? "700" : undefined }]}>{bar.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Bar({ share, height, color, order, at }: { share: number; height: number; color: string; order: number; at: number }) {
  const entry = useStageEntry();
  // The bar's height is set; only its scale moves, from the foot.
  const full = Math.max(5, Math.round(height * clamp(share)));
  const grow = useSharedValue(entry.animate ? 0.06 : 1);
  useEffect(() => {
    if (!entry.animate) { grow.set(1); return; }
    grow.set(withDelay(entry.delay(order) + (6 - at) * 30, withTiming(1, { duration: 520, easing: EASE_OUT, reduceMotion: NEVER })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const look = useAnimatedStyle(() => ({ transform: [{ translateY: (full * (1 - grow.get())) / 2 }, { scaleY: grow.get() }] }));
  return <Animated.View style={[styles.bar, { height: full, backgroundColor: color }, look]} />;
}

/** A counter that rolls up from zero as its line arrives (the kit's fuel-pump wheels), then follows its value. */
export function StageRoll({ value, order = 1, ...counter }: PumpCounterProps & { order?: number }) {
  const entry = useStageEntry();
  const [shown, setShown] = useState(entry.animate && !counter.hidden ? 0 : value);
  useEffect(() => {
    if (!entry.animate || counter.hidden) { setShown(value); return; }
    const timer = setTimeout(() => setShown(value), entry.delay(order) + 80);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, counter.hidden]);
  return <PumpCounter {...counter} value={shown} accessibilityLabel={counter.accessibilityLabel ?? undefined} />;
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  bars: { flexDirection: "row-reverse", alignItems: "flex-end", justifyContent: "space-between", gap: 4 },
  barSlot: { flex: 1, alignItems: "center", gap: 3, minHeight: 44, justifyContent: "flex-end" },
  bar: { width: "58%", maxWidth: 20, borderRadius: 999 },
  barLabel: { fontSize: 11, lineHeight: 16, textAlign: "center" },
});
