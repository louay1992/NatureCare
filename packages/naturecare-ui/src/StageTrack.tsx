// The states a funded quantity passes through, as one bar and its legend (pieces waiting for a sale, reserved for an
// order, waiting for settlement, settled). Each state keeps its own colour and its own count: nothing is added up and
// no percentage is invented. When the parent passes the counts it last showed (`from`), the bar starts there and moves
// to the server's counts once over 400 ms (development plan §8: a stepper fill), so a confirmed change is seen as a
// change; without `from`, and under reduced motion, it simply shows the counts.
// The segments are absolute and childless, so animating their edges re-lays-out nothing else.
import React, { useEffect, useMemo, useRef } from "react";
import { Animated, View } from "react-native";
import { T, rtlRow } from "./internal";
import { duration, ease } from "./motion";
import { useReduceMotion, useUITheme, type UITheme } from "./theme";

export type StageTone = "idle" | "info" | "gold" | "done";
export type StagePart = { key: string; label: string; count: number; tone: StageTone; hint?: string };
export type StageTrackProps = {
  parts: StagePart[];
  /** The counts shown the last time, in the same order: the bar moves from them once. */
  from?: number[] | null;
  /** The unit after each count for screen readers («قطعة»). */
  unit?: string;
  /** Bar only, with a one-line legend (list rows). */
  compact?: boolean;
  /** The key of the state to stress in the legend (what she waits for now). */
  current?: string | null;
  testID?: string;
};

const fills = (theme: UITheme): Record<StageTone, { bar: string; ink: string; soft: string }> => ({
  idle: { bar: theme.inkSoft, ink: theme.inkSoft, soft: theme.surfaceAlt },
  info: { bar: theme.info, ink: theme.info, soft: theme.infoSoft },
  gold: { bar: theme.gold, ink: theme.goldInk, soft: theme.goldSoft },
  done: { bar: theme.success, ink: theme.success, soft: theme.successSoft },
});

export function StageTrack({ parts, from, unit = "", compact = false, current, testID }: StageTrackProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const colours = fills(theme);
  const counts = parts.map((part) => Math.max(0, part.count));
  const total = counts.reduce((sum, n) => sum + n, 0);
  const key = counts.join(",");
  const startKey = from && from.length === counts.length ? from.join(",") : key;
  const moves = !reduced && startKey !== key;
  const t = useRef(new Animated.Value(moves ? 0 : 1)).current;
  // The edges of each segment (0..1 from the right), at the start and at the end.
  const edges = useMemo(() => {
    const cut = (list: number[]) => {
      const sum = list.reduce((a, b) => a + b, 0) || 1;
      let at = 0;
      return list.map((n) => { const startAt = at; at += n / sum; return [startAt, at] as const; });
    };
    return { to: cut(counts), start: cut(moves && from ? from.map((n) => Math.max(0, n)) : counts) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, startKey, moves]);
  useEffect(() => {
    if (!moves) { t.setValue(1); return; }
    t.setValue(0);
    const run = Animated.timing(t, { toValue: 1, duration: duration.screen, delay: duration.feedback, easing: ease.inOut, useNativeDriver: false });
    run.start();
    return () => run.stop();
  }, [moves, key, t]);
  const spoken = parts.map((part, i) => `${part.label}: ${counts[i]}${unit ? " " + unit : ""}`).join("، ");
  return (
    <View testID={testID} style={{ gap: compact ? 6 : 10 }}>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={spoken} accessibilityValue={{ min: 0, max: total || 1, now: counts[counts.length - 1] ?? 0 }}
        style={{ height: compact ? 8 : 12, borderRadius: 6, backgroundColor: theme.surfaceAlt, overflow: "hidden" }}>
        {total > 0 && parts.map((part, i) => {
          const [a0, b0] = edges.start[i], [a1, b1] = edges.to[i];
          const pct = (x: number) => `${Math.round(x * 10000) / 100}%`;
          return <Animated.View key={part.key} style={{ position: "absolute", top: 0, bottom: 0, backgroundColor: colours[part.tone].bar, opacity: part.tone === "idle" ? 0.35 : 1,
            right: t.interpolate({ inputRange: [0, 1], outputRange: [pct(a0), pct(a1)] }), width: t.interpolate({ inputRange: [0, 1], outputRange: [pct(b0 - a0), pct(b1 - a1)] }),
            borderLeftWidth: i < parts.length - 1 && counts[i] > 0 ? 2 : 0, borderColor: theme.surface }} />;
        })}
      </View>
      {compact ? (
        <View style={[rtlRow, { flexWrap: "wrap", columnGap: 12, rowGap: 2 }]} accessible={false} importantForAccessibility="no-hide-descendants">
          {parts.filter((_, i) => counts[i] > 0).map((part) => (
            <View key={part.key} style={[rtlRow, { gap: 5 }]}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colours[part.tone].bar, opacity: part.tone === "idle" ? 0.5 : 1 }} />
              <T size={12} color={theme.inkSoft}>{part.label} {part.count}</T>
            </View>
          ))}
        </View>
      ) : (
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
          {parts.map((part, i) => {
            const stressed = current === part.key;
            return (
              <View key={part.key} accessible accessibilityLabel={`${part.label}: ${counts[i]}${unit ? " " + unit : ""}${part.hint ? "، " + part.hint : ""}${stressed ? "، الحالة الحالية" : ""}`}
                style={{ flexBasis: "47%", flexGrow: 1, minWidth: 132, borderRadius: theme.radius.sm, borderWidth: stressed ? 1.5 : 1, borderColor: stressed ? colours[part.tone].bar : theme.line,
                  backgroundColor: counts[i] > 0 ? colours[part.tone].soft : theme.surface, paddingHorizontal: 10, paddingVertical: 8, gap: 2 }}>
                <View style={[rtlRow, { gap: 6 }]}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colours[part.tone].bar, opacity: part.tone === "idle" ? 0.5 : 1 }} />
                  <T size={12} color={theme.inkSoft} style={{ flex: 1 }} numberOfLines={2}>{part.label}</T>
                </View>
                <T size={20} bold color={counts[i] > 0 ? theme.ink : theme.inkSoft} style={{ fontVariant: ["tabular-nums"] }}>{counts[i]}</T>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}
