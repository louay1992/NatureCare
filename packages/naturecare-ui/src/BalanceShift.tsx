// A balance before and after an operation, on one line that reads right to left: the account, its figure now, an arrow
// in the reading direction, and the figure after (the heavier one). The texts come from the server's preview; when the
// preview changes (a new amount) the «after» figure settles in with a short fade so a new answer is seen as new.
// Narrow or large-text screens stack the figures under the label instead of squeezing them.
import React, { useEffect, useRef } from "react";
import { Animated, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { landRun } from "./readableFade";
import { T, rtlRow } from "./internal";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export type BalanceShiftTone = "plain" | "down" | "up";

export function BalanceShift({ label, before, after, tone = "plain", stacked = false, testID }: {
  label: string; before: string; after: string; tone?: BalanceShiftTone; stacked?: boolean; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const settle = useRef(new Animated.Value(1)).current;
  const last = useRef(after);
  useEffect(() => {
    if (last.current === after) return;
    last.current = after;
    if (reduced) return;
    settle.setValue(0.35);
    const run = Animated.timing(settle, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native });
    const land = () => settle.setValue(1), stop = landRun(run, land, duration.feedback);
    return () => { stop(); land(); };
  }, [after, reduced, settle]);
  const ink = tone === "up" ? theme.success : theme.ink;
  const figures = (
    <View style={[rtlRow, { gap: 8, flexShrink: 1, flexWrap: "wrap", justifyContent: "flex-start" }]}>
      <T size={14} color={theme.inkSoft} style={{ fontVariant: ["tabular-nums"] }}>{before}</T>
      <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
        <Path d="M19 12 H6 M11 7 L6 12 L11 17" stroke={theme.inkSoft} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
      <Animated.View style={{ opacity: settle }}>
        <T testID={testID ? testID + "-after" : undefined} size={16} bold color={ink} style={{ fontVariant: ["tabular-nums"] }}>{after}</T>
      </Animated.View>
    </View>
  );
  return (
    <View testID={testID} accessible accessibilityLabel={`${label}: قبل ${before}، بعد ${after}`}
      style={stacked ? { gap: 2 } : [rtlRow, { justifyContent: "space-between", gap: 12, flexWrap: "wrap" }]}>
      <T size={13} color={theme.inkSoft} style={stacked ? undefined : { flexShrink: 1 }}>{label}</T>
      {figures}
    </View>
  );
}
