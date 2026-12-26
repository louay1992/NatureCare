// «الأقسام»: every category at once, each a whole row of a finger's height with one of its own pictures, so any of them is
// two taps from anywhere. Under them, the store's other ways in: the offers, what is ordered most, the brands.
import React from "react";
import { View, useWindowDimensions } from "react-native";
import { LayoutGrid } from "lucide-react-native";
import { useUITheme } from "@naturecare/ui/src/theme";
import { catalogOf } from "../catalog";
import { useCategories } from "../CategoryRail";
import { productsText } from "../format";
import { SEC_TITLES, sectionEntries } from "../home";
import { gap, leaf, round } from "../identity";
import type { OpenStore } from "../model";
import { Photo, pictureAt } from "../Photo";
import type { StoreView } from "../route";
import { ScrollPage, type ScrollHandle } from "../scroll";
import { SearchRow } from "../StoreHeader";
import { Chip, Column, MARGIN, PAGE_MAX, Press, T, rtlRow } from "../ui";

export function SectionsScreen({ store, open, restore, page }: { cart?: import("../useCart").CartApi; openCart?: () => void; area?: import("../area").AreaApi; openArea?: () => void; store: OpenStore; open: (view: StoreView) => void; restore: boolean; page?: React.Ref<ScrollHandle> }) {
  const theme = useUITheme();
  const { width: window } = useWindowDimensions();
  const catalog = catalogOf(store.products);
  const categories = useCategories(store, catalog);
  const columns = window < 340 ? 1 : window < 700 ? 2 : window < 1000 ? 3 : 4;
  const width = Math.floor((Math.min(window, PAGE_MAX) - MARGIN * 2 - gap.card * (columns - 1)) / columns);
  const ways = ["offers", "picks", "popular", "fresh"].map((sec) => ({ sec, count: sectionEntries(store, catalog, sec)?.entries.length ?? 0 })).filter((w) => w.count > 0);
  // The way to everything takes the whole first row when the categories would leave a hole at the end.
  const spare = columns > 1 && (categories.length + 1) % columns !== 0;
  const tile = (key: string, name: string, count: number, art: React.ReactNode, onPress: () => void, wide = false) => (
    <Press key={key} onPress={onPress} label={`${name}، ${productsText(count)}`} testID={`section-${key}`}
      style={{ width: wide ? width * columns + gap.card * (columns - 1) : width, height: wide ? 64 : 84, paddingHorizontal: 8, backgroundColor: theme.surfaceAlt, ...leaf(round.picture) }}>
      <View style={[rtlRow, { gap: 8 }]}>
        {art}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={14} bold numberOfLines={2} style={{ lineHeight: 20 }}>{name}</T>
          <T size={12} color={theme.inkSoft} numberOfLines={1} style={{ lineHeight: 18 }}>{productsText(count)}</T>
        </View>
      </View>
    </Press>
  );
  const picture = (image: string | undefined) => <Photo uri={pictureAt(image, 160)} style={{ width: 60, height: 60, ...leaf(round.button) }} />;
  const all = <View style={{ width: spare ? 48 : 60, height: spare ? 48 : 60, alignItems: "center", justifyContent: "center", backgroundColor: theme.brandSoft, ...leaf(round.button) }}><LayoutGrid size={24} color={theme.brand} /></View>;
  return (
    <ScrollPage place={`${store.store.code}|sections`} restore={restore} sticky={1} testID="sections" handle={page}>
      <Column style={{ height: 52, justifyContent: "center" }}><T size={22} bold accessibilityRole="header">الأقسام</T></Column>
      <SearchRow value="" onChange={(q) => { if (q) open({ q }); }} />
      <Column style={{ paddingTop: 8, gap: 24 }}>
        <View style={[rtlRow, { flexWrap: "wrap", gap: gap.card }]}>
          {tile("all", SEC_TITLES.all, store.products.length, all, () => open({ sec: "all" }), spare)}
          {categories.map((c) => tile(c.id, c.name, c.count, picture(c.image), () => open({ cat: c.id })))}
        </View>
        {ways.length > 0 && <View style={{ gap: 10 }}>
          <T size={18} bold accessibilityRole="header">تسوّق حسب</T>
          <View style={[rtlRow, { flexWrap: "wrap", gap: 8 }]}>{ways.map((w) => <Chip key={w.sec} label={SEC_TITLES[w.sec]} onPress={() => open({ sec: w.sec })} testID={`way-${w.sec}`} />)}</View>
        </View>}
        {catalog.brands.length > 2 && <View style={{ gap: 10 }}>
          <T size={18} bold accessibilityRole="header">العلامات</T>
          <View style={[rtlRow, { flexWrap: "wrap", gap: 8 }]}>{catalog.brands.slice(0, 24).map((b) => <Chip key={b.key} label={b.name} onPress={() => open({ brand: b.key })} testID={`way-brand-${b.key}`} />)}</View>
        </View>}
      </Column>
    </ScrollPage>
  );
}
