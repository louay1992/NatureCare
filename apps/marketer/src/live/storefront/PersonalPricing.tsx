import React, { useMemo } from "react";
import { View } from "react-native";
import { LockKeyhole, Pencil, Sparkles, Zap, Equal } from "lucide-react-native";
import { Button, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { font, space, radius } from "../../design/tokens";
import { rtlRow } from "./controls";
import { Tool } from "./PricingTool";
import type { Product } from "../model";
import { saleUnits, type Mode } from "./personalPricePlan";

export const PricingGallery = React.lazy(() => import("./PersonalPricingSheet"));

export function PersonalPricing({
  start,
  audit,
  supervisor,
  products,
  saved,
}: {
  start: (mode: Mode) => void;
  audit: boolean;
  supervisor: boolean;
  products: Product[];
  saved?: Record<string, number>;
}) {
  const c = usePalette();
  const counts = useMemo(() => {
    if (!saved) return;
    let priced = 0,
      waiting = 0;
    for (const p of saleUnits(products))
      if (saved[p.id] != null) priced++;
      else if (!p.offer && p.price > 0) waiting++;
    return { priced, waiting };
  }, [products, saved]);
  const row = [rtlRow, { gap: 6, flexWrap: "wrap" as const }];
  return (
    <View
      testID="customer-pricing"
      style={{
        backgroundColor: c.surface,
        paddingHorizontal: space.md,
        paddingBottom: 12,
        gap: 6,
        borderBottomLeftRadius: radius.lg,
        borderBottomRightRadius: radius.lg,
      }}
    >
      <View style={[row, { justifyContent: "space-between", minHeight: 44 }]}>
        <Txt style={{ fontFamily: font.bold }}>تسعير زبائنكِ</Txt>
        {audit && (
          <Button small variant="ghost" title="مراجعة أسعاري" testID="price-audit" onPress={() => start("audit")} />
        )}
      </View>
      {supervisor && (
        <Txt kind="small" tone="soft">
          لزبائنكِ الشخصيين فقط. تسعير المسوّقات من «فريقي».
        </Txt>
      )}
      <View style={row}>
        <Tool
          testID="customer-help"
          icon={Sparkles}
          title="ساعدني"
          label="ساعدني بالتسعير خطوة بخطوة"
          tone="solid"
          onPress={() => start("help")}
        />
        <Tool
          testID="customer-saved"
          icon={LockKeyhole}
          title={"الأرباح المحفوظة" + (counts ? " · " + counts.priced : "")}
          label="الأرباح المحفوظة"
          tone="gold"
          onPress={() => start("saved")}
        />
      </View>
      <View style={row}>
        <Tool testID="customer-quick" icon={Zap} label="تسعير سريع" title="تسعير سريع" onPress={() => start("quick")} />
        <Tool
          testID="customer-uniform"
          icon={Equal}
          label="سعر موحّد"
          title="سعر موحّد"
          onPress={() => start("uniform")}
        />
        <Tool testID="customer-manual" icon={Pencil} label="تسعير يدوي" title="يدوي" onPress={() => start("manual")} />
      </View>
      {!!counts?.waiting && (
        <View style={[row, { backgroundColor: c.ivory, borderRadius: radius.md, paddingHorizontal: 8 }]}>
          <Txt kind="small" style={{ flexGrow: 1 }}>
            بانتظار التسعير · {counts.waiting}
          </Txt>
          <Button title="آخر خطة" variant="ghost" testID="customer-last" small onPress={() => start("last")} />
          <Button title="اختيار خطة" variant="secondary" testID="customer-new" small onPress={() => start("new")} />
        </View>
      )}
    </View>
  );
}
