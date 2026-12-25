// The categories as pictures on the home (one of the category's own products stands for it until it has a picture of its
// own), and as a row of chips over a list, where the one she is in is brought into view. Both start at the right edge.
import React, { useMemo } from "react";
import { Pressable, View } from "react-native";
import { LayoutGrid } from "lucide-react-native";
import { useUITheme } from "@naturecare/ui/src/theme";
import type { Catalog } from "./catalog";
import { leafRight } from "./identity";
import { pictureOf, type OpenStore } from "./model";
import { Photo, pictureAt } from "./Photo";
import { Rail } from "./scroll";
import { Chip, T } from "./ui";

export type CategoryItem = { id: string; name: string; count: number; image?: string };
/** Her order of categories, each with a picture: its own, or the first of its products' that no other category shows. */
export function categoryItems(store: OpenStore, catalog: Catalog): CategoryItem[] {
  const rank = new Map(store.category_order.map((id, i) => [id, i]));
  return store.categories.map((c, i) => ({ c, i })).sort((a, b) => (rank.get(a.c.id) ?? 1e6 + a.i) - (rank.get(b.c.id) ?? 1e6 + b.i)).map(({ c }) => {
    const mine = catalog.entries.filter((e) => e.product.category_id === c.id);
    const face = mine.find((e) => e.product.available && pictureOf(e.product)) ?? mine[0];
    return { id: c.id, name: c.name, count: mine.length, image: c.image_url ?? (face && pictureOf(face.product)) };
  }).filter((c) => c.count > 0);
}
export const useCategories = (store: OpenStore, catalog: Catalog) => useMemo(() => categoryItems(store, catalog), [store, catalog]);

const TILE = 64;
export const RAIL = TILE + 6 + 36 + 12;
export function CategoryRail({ items, open, all }: { items: CategoryItem[]; open: (id: string) => void; all: () => void }) {
  const theme = useUITheme();
  const tile = (key: string, label: string, art: React.ReactNode, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={`cat-${key}`} style={({ pressed }) => ({ width: 76, alignItems: "center", gap: 6, opacity: pressed ? 0.65 : 1 })}>
      <View style={{ width: TILE, height: TILE, overflow: "hidden", backgroundColor: theme.surfaceAlt, alignItems: "center", justifyContent: "center", ...leafRight(22) }}>{art}</View>
      <T size={12} center numberOfLines={2} style={{ height: 36, lineHeight: 18 }}>{label}</T>
    </Pressable>
  );
  return (
    <View style={{ height: RAIL }}>
      <Rail label="الأقسام" gap={6} pad={10} testID="category-rail">
        {tile("all", "الكل", <LayoutGrid size={24} color={theme.brand} />, all)}
        {items.map((c) => tile(c.id, c.name, <Photo uri={pictureAt(c.image, 160)} lazy style={{ width: TILE, height: TILE, backgroundColor: theme.surfaceAlt }} />, () => open(c.id)))}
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
