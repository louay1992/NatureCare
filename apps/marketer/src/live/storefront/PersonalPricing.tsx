import React from "react";
import { View } from "react-native";
import { BookMarked, Layers, Sparkles } from "lucide-react-native";
import { Button, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { ActionPressable } from "../../design/ActionPressable";
import { font, space, radius } from "../../design/tokens";
import { rtlRow } from "./controls";
import type { Mode } from "./personalPricePlan";

export const PricingGallery = React.lazy(() => import("./PersonalPricingSheet"));

const tools = [
  ["help", Sparkles, "ساعدني", "خطط جاهزة"],
  ["manual", Layers, "شرائح السعر", "حدّدي الأرباح"],
  ["templates", BookMarked, "قوالبي", "خطط محفوظة"],
] as const;

export function PersonalPricing({ start, audit, supervisor }: {
  start: (mode: Mode) => void; audit: boolean; supervisor: boolean;
}) {
  const c = usePalette();
  return <View style={{ backgroundColor: c.surface, paddingHorizontal: space.md, paddingBottom: space.md,
    borderBottomLeftRadius:radius.lg, borderBottomRightRadius:radius.lg }} testID="customer-pricing">
    <View style={[rtlRow, { flexWrap:"wrap", justifyContent:"space-between", minHeight:48 }]}>
      <Txt style={{ fontFamily: font.bold }}>تسعير زبائنكِ</Txt>
      {audit && <Button small variant="ghost" title="مراجعة أسعاري" testID="price-audit" onPress={() => start("audit")} />}
    </View>
    <View style={[rtlRow,{ gap:6, alignItems:"stretch" }]}>
      {tools.map(([mode,Icon,title,info]) => {
        const first = mode === "help";
        return <ActionPressable key={mode} testID={"customer-"+mode} accessibilityRole="button"
          accessibilityLabel={title+"، "+info} onPress={() => start(mode)}
          style={({ pressed }) => ({ opacity:pressed?0.7:1,flex:1,alignItems:"center",justifyContent:"center",
            borderRadius:radius.md,backgroundColor:first?c.brand:c.ivory,paddingVertical:10,paddingHorizontal:2,
            borderColor:first?c.brand:c.line,borderWidth:1,gap:2 })}>
          <Icon size={22} color={first?c.onBrand:c.brand} aria-hidden />
          <Txt kind="small" tone={first?"onBrand":"brand"} style={{ textAlign:"center",fontFamily:font.bold }}>{title}</Txt>
          <Txt kind="caption" tone={first?"onBrand":"soft"} style={{ textAlign:"center",fontSize:12 }}>{info}</Txt>
        </ActionPressable>;
      })}
    </View>
    {supervisor && <Txt kind="caption" tone="soft">لزبائنكِ فقط · تسعير المسوّقات ضمن فريقي</Txt>}
  </View>;
}
