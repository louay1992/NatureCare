import React from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { PriceEquation } from "@naturecare/ui/src/PriceEquation";
import { formatAmount, formatMoney, keepUnit } from "../../design/format";
import { useReducedMotionSetting } from "../../design/motion";
import { usePalette, useTextScale } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { cents } from "../model";
import { Line } from "./parts";

const labels = { base: "سعر الإدارة", profit: "ربح الإشراف", customer: "سعر المسوّقة", customerNote: "للقطعة" };

// Reuse the product editor's equation without turning a reviewed price into another editable field.
// Use the actual rounded unit from the server at review time, including fractional administration costs.
export function PricingEquation({ base, unit }: { base: number; unit: number }) {
  const palette = usePalette();
  const scale = useTextScale();
  const { width, fontScale } = useWindowDimensions();
  const reduced = useReducedMotionSetting();
  const profit = cents(unit - base);
  const label = `سعر الإدارة ${formatMoney(base)} زائد ربح الإشراف ${formatMoney(profit)} يساوي سعر المسوّقة ${formatMoney(unit)} للقطعة`;
  if (Math.max(formatAmount(base).length, formatAmount(profit).length, formatAmount(unit).length) > 7 ||
      width / (scale * fontScale) < 330) {
    return <View style={{ gap: space.xs }} accessible accessibilityLabel={label}>
      <Line label={labels.base} value={keepUnit(formatMoney(base))} />
      <Line label={"+ " + labels.profit} value={keepUnit(formatMoney(profit))} />
      <Line label={"= " + labels.customer} value={keepUnit(formatMoney(unit))} strong tone="success" />
    </View>;
  }
  return <PriceEquation labels={labels} accessibilityLabel={label} base={base} customer={unit} still={reduced}
    profit={({ size, sink }) => <Text accessible={false} numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false}
      style={{ fontSize: size, fontFamily: font.bold, color: palette.ink, textAlign: "center",
        fontVariant: ["tabular-nums"], writingDirection: "ltr", transform: [{ translateY: sink }] }}>{formatAmount(profit)}</Text>} />;
}
