import React, { memo, useCallback, useMemo } from "react";
import { LayoutGrid } from "lucide-react-native";
import { usePalette } from "../../design/Theme";
import { StyleSheet, View } from "react-native";
import { CategoryCircles } from "@naturecare/ui";
import { productsCount } from "../invest/labels";
import { CategoryArt } from "./CategoryArt";
import { RtlRail } from "./RtlRail";
import type { CategoryCircle } from "./productsHome";

export const CategoryStrip = memo(function CategoryStrip({ items, selected, choose, width, size, gutter, here }: {
  items: CategoryCircle[]; selected: string; choose: (id: string) => void; width: number; size: number; gutter: number; here: boolean;
}) {
  const c=usePalette();
  const circles = useMemo(() => items.map(item => ({
    key: item.id, label: item.name, testID: "category-" + item.id,
    art: item.id ? <CategoryArt name={item.name} image={item.image} /> :
      <View style={[StyleSheet.absoluteFill,{alignItems:"center",justifyContent:"center",backgroundColor:c.brand}]}>
        <LayoutGrid size={21} color={c.onBrand} />
      </View>,
    accessibilityLabel: item.name + "، " + productsCount(item.count),
  })), [items,c]);
  const onSelect = useCallback((id: string) => choose(id === selected ? "" : id), [choose, selected]);
  const index = items.findIndex(item => item.id === selected);
  const slot = Math.max(size + 16, Math.floor((width - gutter) / Math.max(1, Math.floor((width - gutter) / (size + 16) - 0.5) + 0.5)));
  const reveal = index < 0 ? undefined : { end: gutter + index * slot, width: slot };
  if (!items.length) return null;
  return <RtlRail testID="category-strip" keyboardShouldPersistTaps="handled" reveal={reveal}
    contentContainerStyle={{ paddingHorizontal: gutter, flexGrow: 1 }} style={{ marginTop: 3 }}>
    <CategoryCircles testID="category-circles" label="التصنيفات" items={circles} selected={selected} size={size}
      itemWidth={slot} glow={here ? "pulse" : "still"} onSelect={onSelect} style={{ paddingVertical: 4 }} />
  </RtlRail>;
});
