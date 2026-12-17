// The cart's bar toward NatureCare's next customer threshold (server 20261217130000): how far the cart is, what it would
// get, and that the lines with an offer do not count. An estimate; the quote at checkout is the measure.
//
// Motion: the kit's GoalBar glides to a new value (360ms ease-out) as she changes the cart; reaching a threshold swaps the
// sentence and lights the check once (StateGlyph, drawn complete under reduced motion). Nothing loops.
import React from "react";
import { View } from "react-native";
import { GoalBar } from "@naturecare/ui/src/GoalBar";
import { StateGlyph } from "@naturecare/ui/src/StateGlyph";
import { meaningColors, useUITheme } from "@naturecare/ui/src/theme";
import { THRESHOLD_EXCLUDED, thresholdNextText, thresholdReachedText, type ThresholdProgress } from "./threshold";
import { T, rtlRow } from "./ui";

export function ThresholdBar({ progress }: { progress: ThresholdProgress }) {
  const theme = useUITheme();
  const { reached, next, counted, excluded } = progress;
  if (!reached && !next) return null;
  const done = meaningColors(theme, "done");
  return (
    <View testID="cart-threshold" style={{ gap: 6, padding: 12, borderRadius: theme.radius.md, backgroundColor: theme.surfaceAlt }}>
      {!!reached && (
        <View style={[rtlRow, { gap: 8, alignItems: "center" }]} testID="cart-threshold-reached">
          <StateGlyph meaning="done" size={18} play />
          <T size={13} bold color={done.ink} style={{ flex: 1 }}>{thresholdReachedText(reached)}</T>
        </View>
      )}
      {!!next && <>
        <T size={13} bold testID="cart-threshold-next">{thresholdNextText(next)}</T>
        <GoalBar confirmed={counted / next.threshold.min} marks={[]} height={8}
          label={thresholdNextText(next)} testID="cart-threshold-bar" />
      </>}
      {excluded > 0 && <T size={12} color={theme.inkSoft}>{THRESHOLD_EXCLUDED}</T>}
    </View>
  );
}
