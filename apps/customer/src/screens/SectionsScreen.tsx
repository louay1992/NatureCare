// «الأقسام»: every category at once, each a whole row of a finger's height with one of its own pictures, so any of them is
// two taps from anywhere. Under them, the store's other ways in: the offers, what is ordered most, the brands.
import React from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { useUITheme } from "@naturecare/ui/src/theme";
import { catalogOf } from "../catalog";
import { useCategories } from "../CategoryRail";
import { arDigits, productsText } from "../format";
import { SEC_TITLES, sectionEntries } from "../home";
import { gap, leaf, leafRight, round } from "../identity";
import type { OpenStore } from "../model";
import { Photo, pictureAt } from "../Photo";
import type { StoreView } from "../route";
import { ScrollPage, type ScrollHandle } from "../scroll";
import { SearchRow } from "../StoreHeader";
import { Chip, Column, MARGIN, PAGE_MAX, T, rtlRow } from "../ui";

export function SectionsScreen({ store, open, restore, page }: { store: OpenStore; open: (view: StoreView) => void; restore: boolean; page?: React.Ref<ScrollHandle> }) {
  const theme = useUITheme();
  const { width: window } = useWindowDimensions();
  const catalog = catalogOf(store.products);
  const categories = useCategories(store, catalog);
  const columns = window < 340 ? 1 : window < 700 ? 2 : window < 1000 ? 3 : 4;
  const width = Math.floor((Math.min(window, PAGE_MAX) - MARGIN * 2 - gap.card * (columns - 1)) / columns);
  const ways = ["offers", "picks", "popular", "fresh"].map((sec) => ({ sec, count: sectionEntries(store, catalog, sec)?.entries.length ?? 0 })).filter((w) => w.count > 0);
  const tile = (key: string, name: string, count: number, image: string | undefined, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name}، ${productsText(count)}`} testID={`section-${key}`}
      style={({ pressed }) => [rtlRow, { width, height: 80, gap: 8, paddingRight: 8, paddingLeft: 8, backgroundColor: theme.surfaceAlt, opacity: pressed ? 0.7 : 1, ...leaf(round.picture) }]}>
      <Photo uri={pictureAt(image, 160)} style={{ width: 58, height: 64, ...leafRight(round.button) }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={13} bold numberOfLines={3} style={{ lineHeight: 18 }}>{name}</T>
        <T size={12} color={theme.inkSoft} style={{ lineHeight: 16 }}>{arDigits(String(count))}</T>
      </View>
    </Pressable>
  );
  return (
    <ScrollPage place={`${store.store.code}|sections`} restore={restore} sticky={1} testID="sections" handle={page}>
      <Column style={{ height: 52, justifyContent: "center" }}><T size={22} bold accessibilityRole="header">الأقسام</T></Column>
      <SearchRow value="" onChange={(q) => { if (q) open({ q }); }} />
      <Column style={{ paddingTop: 8, gap: 24 }}>
        <View style={[rtlRow, { flexWrap: "wrap", gap: gap.card }]}>
          {tile("all", SEC_TITLES.all, store.products.length, undefined, () => open({ sec: "all" }))}
          {categories.map((c) => tile(c.id, c.name, c.count, c.image, () => open({ cat: c.id })))}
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
