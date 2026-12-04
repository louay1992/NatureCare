// How much of a fixed quantity is taken, and how much of that is hers (a campaign's shares): one bar filled from the
// right, her part in gold at its leading end, with the two counts written out beside it. The shares come from the
// server; the bar grows to them once over 400 ms when it appears or when they change, and stands still under reduced
// motion. No percentage is shown that the caller did not pass as text.
import React, { useEffect, useRef } from "react";
import { Animated, View } from "react-native";
import { T, rtlRow } from "./internal";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export function ShareBar({ share, mineShare = 0, leading, trailing, label, testID }: {
  /** 0..1 of the whole that is taken. */
  share: number;
  /** 0..1 of the whole that is hers (inside `share`). */
  mineShare?: number;
  /** Text at the bar's start (right): what is taken. */
  leading: string;
  /** Text at the bar's end (left): what is left. */
  trailing?: string;
  /** Read by screen readers instead of the two texts. */
  label: string;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
  const taken = clamp(share), mine = Math.min(taken, clamp(mineShare));
  const t = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { t.setValue(1); return; }
    t.setValue(0);
    const run = Animated.timing(t, { toValue: 1, duration: duration.screen, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [taken, mine, reduced, t]);
  const pct = (n: number) => `${Math.round(n * 10000) / 100}%`;
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(taken * 100) }} style={{ gap: 6 }}>
      <View style={{ height: 12, borderRadius: 6, backgroundColor: theme.surfaceAlt, overflow: "hidden" }}>
        {/* The fills have their final width and grow from the right edge by transform only (no layout work per frame). */}
        <Animated.View style={{ position: "absolute", right: 0, top: 0, bottom: 0, borderRadius: 6, backgroundColor: theme.brand,
          width: pct(taken), transformOrigin: "right center", transform: [{ scaleX: t }] }} />
        {mine > 0 && <Animated.View style={{ position: "absolute", right: 0, top: 0, bottom: 0, borderRadius: 6, backgroundColor: theme.gold,
          width: pct(mine), transformOrigin: "right center", transform: [{ scaleX: t }] }} />}
      </View>
      <View style={[rtlRow, { justifyContent: "space-between", gap: 12, flexWrap: "wrap" }]}>
        <T size={12} color={theme.inkSoft}>{leading}</T>
        {!!trailing && <T size={12} color={theme.inkSoft}>{trailing}</T>}
      </View>
    </View>
  );
}
