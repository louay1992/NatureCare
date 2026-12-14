import React from "react";
import { View } from "react-native";
import { Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { bandLabels, type BandRule } from "./pricing";

// A preset can change after a template is saved. Show its actual six rates,
// even when only the second band is in scope for the current plan.
export function PricingBandRates({ rule, hidden }: { rule: BandRule; hidden: boolean }) {
  const c = usePalette();
  const corners = useCorners();
  return (
    <View style={{ gap: space.xs }}>
      <Txt kind="caption" tone="soft">{hidden ? "نسب الربح حسب الشريحة" : "نسب الربح حسب سعر الإدارة بالليرة"}</Txt>
      <View style={{ borderRadius: corners.md, backgroundColor: c.surfaceAlt, overflow: "hidden" }}>
        {bandLabels.map((label, index) => {
          const price = hidden ? "الشريحة " + (index + 1) : label;
          const rate = Number.isFinite(rule.rates[index]) ? rule.rates[index] + "%" : "غير متاحة";
          const focused = rule.coreOnly && index === 1;
          return <View key={label} accessible accessibilityLabel={price + "، " + rate}
            style={[rtlRow, { justifyContent: "space-between", gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.xs,
              borderTopWidth: index ? 1 : 0, borderColor: c.line }, focused && { backgroundColor: c.brandSoft }]}>
            <Txt kind="caption" tone={focused ? "brand" : "ink"} style={{ flexShrink: 1 }}>{price}</Txt>
            <Txt kind="small" tone="brand" numeric style={{ fontFamily: font.bold }}>{rate}</Txt>
          </View>;
        })}
      </View>
    </View>
  );
}
