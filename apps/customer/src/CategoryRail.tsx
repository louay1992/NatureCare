// Stable customer-facing artwork, independent of which products are in stock.
import React, { useMemo } from "react";
import { Image, View } from "react-native";
import { artSlot, categoryLabel } from "./glass/categoryArt";
import { useUITheme } from "@naturecare/ui/src/theme";
import type { Catalog } from "./catalog";
import { leafRight } from "./identity";
import type { OpenStore } from "./model";
import { Rail } from "./scroll";
import { Chip, Press, T } from "./ui";

export type CategoryItem = { id: string; name: string; count: number; image?: string };
export function CategoryImage({ item, size }: { item: Pick<CategoryItem, "name" | "id">; size: number }) {
  const slot = artSlot(item);
  return <View style={{ width: size, height: size, direction: "ltr", overflow: "hidden", borderRadius: size / 4 }}>
    <Image source={require("../public/v3/categories5.webp")} accessible={false} resizeMode="stretch"
      style={{ position: "absolute", width: size * 4, height: size * 4, start: -(slot % 4) * size, top: -Math.floor(slot / 4) * size }} />
  </View>;
}
export function categoryItems(store: OpenStore, catalog: Catalog): CategoryItem[] {
  const rank = new Map(store.category_order.map((id, i) => [id, i]));
  const counts = new Map<string, number>();
  for (const { product } of catalog.entries) {
    if (product.category_id) counts.set(product.category_id, (counts.get(product.category_id) ?? 0) + 1);
  }
  return store.categories.map(c => ({ id: c.id, name: c.name, count: counts.get(c.id) ?? 0 }))
    .filter(c => c.count > 0)
    .sort((a,b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size));
}
export const useCategories = (store: OpenStore, catalog: Catalog) => useMemo(() => categoryItems(store, catalog), [store, catalog]);

const TILE = 64;
export const RAIL = TILE + 6 + 36 + 12;
export function CategoryRail({ items, open, all }: { items: CategoryItem[]; open: (id: string) => void; all: () => void }) {
  const theme = useUITheme();
  const tile = (key: string, label: string, art: React.ReactNode, onPress: () => void) => (
    <Press key={key} onPress={onPress} label={label} testID={`cat-${key}`} style={{ width: 76, alignItems: "center", gap: 6 }}>
      <View style={{ width: TILE, height: TILE, overflow: "hidden", backgroundColor: theme.surfaceAlt, alignItems: "center", justifyContent: "center", ...leafRight(22) }}>{art}</View>
      <T size={12} center numberOfLines={2} style={{ height: 36, lineHeight: 18 }}>{categoryLabel(label)}</T>
    </Press>
  );
  return (
    <View style={{ height: RAIL }}>
      <Rail label="الأقسام" gap={6} pad={10} testID="category-rail">
        {tile("all", "الكل", <CategoryImage item={{ id: "all", name: "الكل" }} size={TILE} />, all)}
        {items.map((c) => tile(c.id, c.name, <CategoryImage item={c} size={TILE} />, () => open(c.id)))}
      </Rail>
    </View>
  );
}

export function CategoryChips({ items, selected, choose }: { items: CategoryItem[]; selected?: string; choose: (id: string | undefined) => void }) {
  return (
    <View style={{ height: 48 }}>
      <Rail label="الأقسام" selected={`cat-${selected ?? "all"}`} testID="category-chips">
        <Chip label="الكل" selected={!selected} onPress={() => choose(undefined)} testID="cat-all" />
        {items.map((c) => <Chip key={c.id} label={c.name} selected={selected === c.id} onPress={() => choose(c.id)} testID={`cat-${c.id}`} />)}
      </Rail>
    </View>
  );
}
