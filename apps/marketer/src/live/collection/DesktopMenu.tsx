import React, { useState } from "react";
import { Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { ArrowLeftRight, BadgePercent, Bell, BookMarked, ClipboardList, Gift, Heart, LayoutGrid,
  MousePointerClick, Settings, ShoppingBasket, Sparkles, Tag, type LucideIcon } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { useTextScale } from "../../design/Theme";
import { font } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { useCollectionPalette } from "./collectionPalette";

export type DesktopAction = "directory" | "all" | "favorites" | "deals" | "groups" | "alerts" | "compare" |
  "message" | "guide" | "tour" | "assistant" | "templates" | "prices" | "drafts" | "display";
export type DesktopMenuProps = {
  supervisor: boolean;
  hidden: boolean;
  counts?: Partial<Record<DesktopAction, number>>;
  actions: Partial<Record<DesktopAction, () => void>>;
  selected?: DesktopAction;
};

const sections: { title?: string; rows: [DesktopAction, string, LucideIcon][] }[] = [
  { rows: [
    ["directory", "دليل التصنيفات", LayoutGrid],
    ["all", "كل المنتجات", ShoppingBasket],
    ["favorites", "المفضّلة", Heart],
    ["deals", "العروض والباقات", BadgePercent],
    ["groups", "المجموعات وروتين العناية", Sparkles],
    ["alerts", "تنبيهات التوفّر", Bell],
    ["compare", "مقارنة منتجين", ArrowLeftRight],
    ["message", "طلب من رسالة", ClipboardList],
    ["guide", "دليل العروض", Gift],
    ["tour", "جولة في الجديد", MousePointerClick],
  ] },
  { title: "أسعار زبائني", rows: [
    ["assistant", "ساعدني بالتسعير", Sparkles],
    ["templates", "قوالبي", BookMarked],
    ["prices", "أسعاري", Tag],
  ] },
  { rows: [
    ["drafts", "مسودات الطلبات", ClipboardList],
    ["display", "تفضيلات العرض", Settings],
  ] },
];

// The catalogue scrolls independently of its desktop navigation. Only show
// destinations available to this role, and keep price tools out of hidden mode.
export function DesktopMenu({ supervisor, hidden, counts, actions, selected }: DesktopMenuProps) {
  const { width, height } = useWindowDimensions(), palette = useCollectionPalette(), scale = useTextScale();
  const [hovered, setHovered] = useState<DesktopAction>();
  const text = (size: number, bold = false) => ({
    color: palette.ink, fontFamily: bold ? font.bold : font.regular, fontSize: size * scale, lineHeight: size * scale * 1.5,
  });
  if (width < 990) return null;
  return <ScrollView testID="desktop-menu" accessibilityLabel="خيارات المنتجات" keyboardShouldPersistTaps="handled"
    style={{ flexGrow: 0, flexShrink: 0, alignSelf: "flex-start", width: width >= 1130 ? 232 : 218,
      maxHeight: height - 100, borderLeftWidth: 1, borderLeftColor: palette.line }}
    contentContainerStyle={{ paddingLeft: 18, paddingTop: 3, paddingBottom: 8 }}>
    <Txt accessibilityRole="header" style={text(25.6, true)}>المنتجات</Txt>
    <Txt style={{ ...text(12.32), color: palette.inkSoft, minHeight: 24, marginTop: 2, lineHeight: 24 * scale }}>
      {supervisor ? "المشرفة · البيع الشخصي" : "المسوّقة"}
    </Txt>
    {sections.map(({ title, rows }) => {
      if ((title && hidden) || !rows.some(([key]) => actions[key])) return null;
      return <View key={rows[0][0]} style={{ marginTop: 15, paddingTop: 9, borderTopWidth: 1, borderTopColor: palette.line }}>
        {!!title && <Txt accessibilityRole="header" style={{ ...text(15.52, true), marginVertical: 8 }}>{title}</Txt>}
        {rows.map(([key, label, Icon]) => {
          const onPress = actions[key];
          if (!onPress) return null;
          const count = counts?.[key], active = selected === key;
          const note = count || count === 0 && (key === "all" || key === "directory")
            ? key === "prices" ? count + " مثبّتة" : String(count) : "";
          return <Pressable key={key} testID={"desktop-" + key} accessibilityRole="button"
            accessibilityState={{ selected: active }} accessibilityLabel={note ? label + "، " + note : label}
            onHoverIn={() => setHovered(key)} onHoverOut={() => setHovered(undefined)}
            style={({ pressed }) => [{ ...rtlRow, minHeight: 45, paddingVertical: 5, gap: 8, borderRadius: 9 },
              (active || hovered === key || pressed) && { backgroundColor: palette.brandSoft }, pressed && { opacity: 0.62 }]}
            onPress={onPress}>
            <Icon size={21} color={palette.brand} strokeWidth={1.85} aria-hidden />
            <Txt style={{ ...text(14.24, active), flex: 1, color: active ? palette.brand : palette.ink }}>{label}</Txt>
            {!!note && <Txt style={{ ...text(11.84), color: palette.inkSoft, flexShrink: 1 }}>{note}</Txt>}
          </Pressable>;
        })}
      </View>;
    })}
  </ScrollView>;
}
