import React, { useState } from "react";
import { View } from "react-native";
import { BookMarked, Percent, Sparkles } from "lucide-react-native";
import { Button, Txt } from "../../design/kit";
import { font, space } from "../../design/tokens";
import type { Catalog } from "../model";
import type { SavedProfits } from "../account";
import { rtlRow } from "./controls";
import { Tool } from "./PricingTool";
import type { Mode } from "./personalPricePlan";

const Editor = React.lazy(() => import("./PersonalPricingSheet"));

export function PersonalPricing({ catalog, category, owner, supervisor, offline, onTeam, onSaved }: {
  catalog: Catalog; category: string; owner: string; supervisor: boolean; offline: boolean;
  onTeam?: () => void; onSaved: (saved: SavedProfits) => void;
}) {
  const [mode, start] = useState<Mode>();
  const scope = catalog.categories.find(c => c.id === category)?.name ?? "كل المنتجات";
  return <View style={{ gap: space.xs, paddingHorizontal: space.md }} testID="customer-pricing">
    <View style={[rtlRow, { flexWrap: "wrap", columnGap: space.sm, alignItems: "center", justifyContent: "space-between" }]}>
      <Txt kind="small" tone="brand" style={{ fontFamily: font.bold, flexShrink: 1 }}>تسعير زبائنكِ · {scope}</Txt>
      {catalog.price_guidance && <Button small variant="ghost" title="مراجعة أسعاري" testID="price-audit" onPress={() => start("audit")} />}
      {supervisor && <Txt kind="caption" tone="soft">أسعار مسوّقات الفريق تبقى كما هي</Txt>}
    </View>
    <View style={[rtlRow, { flexWrap: "wrap", gap: space.xs }]}>
      <Tool icon={Percent} testID="customer-quick" title="نسبة سريعة" tone="solid" label="نسبة سريعة لزبائنكِ" onPress={() => start("quick")} />
      <Tool icon={Sparkles} testID="customer-help" title="ساعدني" tone="gold" label="ساعدني بتسعير منتجات زبائني" onPress={() => start("help")} />
      <Tool icon={BookMarked} testID="customer-templates" title="قوالبي" label="قوالب تسعير زبائني" onPress={() => start("templates")} />
    </View>
    {mode && <React.Suspense fallback={<Txt kind="caption">جارٍ فتح التسعير…</Txt>}>
      <Editor {...{ mode, catalog, category, owner, supervisor, offline, onSaved }}
        onTeam={onTeam && (() => { start(undefined); onTeam(); })} onClose={() => start(undefined)} />
    </React.Suspense>}
  </View>;
}
