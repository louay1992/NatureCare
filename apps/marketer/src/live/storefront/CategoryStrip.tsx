import React, { memo, useCallback, useMemo } from "react";
import { LiveBrandMark } from "../BrandLogo";
import { LayoutGrid } from "lucide-react-native";
import { usePalette, useJasmine } from "../../design/Theme";
import { StyleSheet, View } from "react-native";
import { CategoryCircles } from "@naturecare/ui";
import { productsCount } from "../invest/labels";
import { CategoryArt } from "./CategoryArt";
import { RtlRail } from "./RtlRail";
import type { CategoryCircle } from "./productsHome";

export const CategoryStrip = memo(function CategoryStrip({ items, selected, choose, width, size, gutter, here, selling }: {
  selling?: boolean;
  items: CategoryCircle[]; selected: string; choose: (id: string) => void; width: number; size: number; gutter: number; here: boolean;
}) {
  const c=usePalette(), jasmine=useJasmine();
  const choices = useMemo(()=>selling ? [{id:"",name:"الكل",count:items.reduce((n,item)=>n+item.count,0),image:undefined},...items.filter(item=>item.id)] : items,[items,selling]);
  const circles = useMemo(() => choices.map(item => ({
    key: item.id, label: selling ? concise(item.name) : item.name, testID: "category-" + item.id,
    art: item.id ? <CategoryArt name={item.name} image={item.image} /> : jasmine ? <CategoryArt name="الكل" all /> :
      <View style={[StyleSheet.absoluteFill,{alignItems:"center",justifyContent:"center",backgroundColor:selling?c.brandSoft:c.brand}]}>
        {selling?<LiveBrandMark fallback={require("../../../assets/collection/sprout.webp")} size={size-7}/>:<LayoutGrid size={21} color={c.onBrand} />}
      </View>,
    accessibilityLabel: item.name + "، " + productsCount(item.count),
  })), [choices,c,selling,size,jasmine]);
  const onSelect = useCallback((id: string) => choose(id === selected ? "" : id), [choose, selected]);
  const index = choices.findIndex(item => item.id === selected);
  const slot = selling ? Math.max(size+14,width>=850 ? 86 : Math.min(104,width*.194)) : Math.max(size + 16, Math.floor((width - gutter) / Math.max(1, Math.floor((width - gutter) / (size + 16) - 0.5) + 0.5)));
  const reveal = index < 0 ? undefined : { end: gutter + index * slot, width: slot };
  if (!items.length) return null;
  return <RtlRail testID="category-strip" keyboardShouldPersistTaps="handled" reveal={reveal}
    contentContainerStyle={{ paddingHorizontal: selling?Math.max(0,gutter):gutter, flexGrow: 1 }} style={{ marginTop: 3 }}>
    <CategoryCircles testID="category-circles" label="التصنيفات" items={circles} selected={selected} size={size}
      itemWidth={slot} singleLine={selling} glow={here && !selling ? "pulse" : "still"} onSelect={onSelect} style={{ paddingVertical: selling ? (size<45?0:width>=850?8.5:width>=640?12:width>=420?9:width<375?6.5:6) : 4 }} />
  </RtlRail>;
});

// Leave arbitrary admin labels intact. Only abbreviate known names in the
// narrow rail, while the full name is announced and used for searching.
const shortLabels = new Map([
  ["العناية بالبشرة","البشرة"],["العناية بصحة الفم والأسنان","الأسنان"],["العناية بالفم والأسنان","الأسنان"],["الوقاية من الشمس","الشمس"],
  ["تنظيف البشرة وتقشيرها","التنظيف"],["سيرومات البشرة","سيرومات"],
  ["كريمات الوجه ومحيط العين","كريمات"],["العناية بالشعر","الشعر"],
  ["العناية بالجسم","الجسم"],["العناية بالمناطق الخاصة","العناية الخاصة"],
]);
const concise=(label:string)=>shortLabels.get(label) ?? label;
