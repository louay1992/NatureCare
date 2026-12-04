// How much of a fixed quantity is taken, and how much of that is hers (a campaign's shares): one bar filled from the
// right, her part in gold at its leading end, with the two counts written out beside it. The shares come from the
// server. In a list the bar simply stands at its value. With `animated` (a details screen) it grows once from empty
// when it appears (duration.screen) and, when the shares change, moves from where it stands to the new value; it never
// restarts from zero. Reduced motion: it stands at its value. No percentage is shown that the caller did not pass as text.
import React, { useEffect, useRef } from "react";
import { Animated, View } from "react-native";
import { T, rtlRow } from "./internal";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export function ShareBar({ share, mineShare = 0, leading, trailing, label, animated = false, testID }: {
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
  /** Grow in on arrival and glide between values (details screens). Lists leave it off. */
  animated?: boolean;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
  const taken = clamp(share), mine = Math.min(taken, clamp(mineShare));
  const moving = animated && !reduced;
  // Each fill is a full-width bar scaled from the right edge to its share: transform only, on the native driver.
  const takenScale = useRef(new Animated.Value(moving ? 0 : taken)).current;
  const mineScale = useRef(new Animated.Value(moving ? 0 : mine)).current;
  useEffect(() => {
    if (!moving) { takenScale.setValue(taken); mineScale.setValue(mine); return; }
    const run = Animated.parallel([
      Animated.timing(takenScale, { toValue: taken, duration: duration.screen, easing: ease.out, useNativeDriver: native }),
      Animated.timing(mineScale, { toValue: mine, duration: duration.screen, easing: ease.out, useNativeDriver: native }),
    ]);
    run.start();
    return () => run.stop();
  }, [taken, mine, moving, takenScale, mineScale]);
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(taken * 100) }} style={{ gap: 6 }}>
      <View style={{ height: 12, borderRadius: 6, backgroundColor: theme.surfaceAlt, overflow: "hidden" }}>
        <Animated.View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: theme.brand, transformOrigin: "right center", transform: [{ scaleX: takenScale }] }} />
        {mine > 0 && <Animated.View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: theme.gold, transformOrigin: "right center", transform: [{ scaleX: mineScale }] }} />}
      </View>
      <View style={[rtlRow, { justifyContent: "space-between", gap: 12, flexWrap: "wrap" }]}>
        <T size={12} color={theme.inkSoft}>{leading}</T>
        {!!trailing && <T size={12} color={theme.inkSoft}>{trailing}</T>}
      </View>
    </View>
  );
}
