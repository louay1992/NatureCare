// A product inside a conversation: its small picture, its name and option, and its price. In a sent message the price is
// the one of that moment, and today's stands beside it only when it changed («السعر وقت السؤال» / «السعر الآن»). Above
// the field, before it is sent, it carries a way to take it off.
import { ViewportImage as Image } from "../ImageWindow";
import React from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { T, rtlRow } from "../internal";
import { useUITheme } from "../theme";
import { priceWords, type ChatProduct } from "./thread";

export function ProductNote({ product, money, digits = (t) => t, open, remove, testID }: {
  product: ChatProduct; money: (n: number) => string; /** The app's own figures in a name. */ digits?: (text: string) => string;
  open?: () => void; remove?: () => void; testID?: string;
}) {
  const theme = useUITheme();
  const { then, now, note } = priceWords(product, money);
  const words = [product.name, product.option, now ? `السعر وقت السؤال ${then}، السعر الآن ${now}` : then, note].filter(Boolean).join("، ");
  const card = (
    <View style={[rtlRow, { gap: 10, padding: 8, borderRadius: theme.radius.md, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line }]}>
      <View style={{ width: 56, height: 56, borderRadius: theme.radius.sm, overflow: "hidden", backgroundColor: theme.surfaceAlt }}>
        {!!product.image && <Image source={{ uri: product.image }} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: "100%", height: "100%" }} />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14} bold numberOfLines={2} style={{ lineHeight: 20 }}>{digits(product.name)}</T>
        {!!product.option && <T size={13} color={theme.inkSoft} numberOfLines={1} style={{ lineHeight: 19 }}>{digits(product.option)}</T>}
        {now ? <>
          <T size={12} color={theme.inkSoft} style={{ lineHeight: 18 }}>السعر وقت السؤال {then}</T>
          <T size={13} bold color={theme.brand} style={{ lineHeight: 20 }}>السعر الآن {now}</T>
        </> : !!then && <T size={13} bold color={theme.brand} style={{ lineHeight: 20 }}>{then}</T>}
        {!!note && <T size={12} color={theme.warning} style={{ lineHeight: 18 }}>{note}</T>}
      </View>
      {!!remove && <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel={`أزل ${product.name} من الرسالة`} testID={testID && `${testID}-remove`}
        style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}><Cross color={theme.inkSoft} /></Pressable>}
    </View>
  );
  return open
    ? <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={words} accessibilityHint="يفتح صفحة المنتج" testID={testID} style={({ pressed }) => ({ width: 260, maxWidth: "100%", opacity: pressed ? 0.7 : 1 })}>{card}</Pressable>
    : <View accessible={!remove} accessibilityLabel={remove ? undefined : words} testID={testID} style={remove ? undefined : { width: 260, maxWidth: "100%" }}>{card}</View>;
}

export const Cross = ({ color, size = 18 }: { color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden><Path d="M6 6 L18 18 M18 6 L6 18" stroke={color} strokeWidth={2.2} strokeLinecap="round" fill="none" /></Svg>
);
/** The words a message answers, with whose they were. */
export function QuoteNote({ who, words, mine, open, remove, testID }: { who: string; words: string; /** Inside her own bubble (on the brand colour). */ mine?: boolean; open?: () => void; remove?: () => void; testID?: string }) {
  const theme = useUITheme();
  const ink = mine ? theme.onBrand : theme.ink;
  const inside = (
    <View style={[rtlRow, { gap: 8 }]}>
      <View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: mine ? theme.onBrand : theme.brand, opacity: mine ? 0.7 : 1 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={12} bold color={mine ? ink : theme.brand} style={{ lineHeight: 18 }}>{who}</T>
        <T size={13} color={mine ? ink : theme.inkSoft} numberOfLines={2} style={{ lineHeight: 19 }}>{words}</T>
      </View>
      {!!remove && <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel="ألغِ الرد" testID={testID && `${testID}-remove`}
        style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}><Cross color={theme.inkSoft} /></Pressable>}
    </View>
  );
  return open ? <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`رد على ${who}: ${words}`} accessibilityHint="يعرض الرسالة الأصلية" testID={testID} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>{inside}</Pressable>
    : <View testID={testID}>{inside}</View>;
}
