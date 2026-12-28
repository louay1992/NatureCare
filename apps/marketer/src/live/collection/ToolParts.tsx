import React, { useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, TextInput, View, useWindowDimensions, type TextInputProps, type TextStyle, type ViewStyle } from "react-native";
import { ChevronLeft, CircleCheck, Minus, Package, Plus, Search, type LucideIcon } from "lucide-react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { Txt } from "../../design/kit";
import { useTextScale } from "../../design/Theme";
import { font } from "../../design/tokens";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { useReducedMotionSetting } from "../../design/motion";
import { CatalogueImage } from "../imageCache/CatalogueImage";
import type { Product } from "../model";
import { rtlRow } from "../storefront/controls";
import { cardImage, fullImage } from "../storefront/productsHome";
import { useCollectionPalette } from "./collectionPalette";
import { messageSearch } from "./messageOrder";

type Children = {children: React.ReactNode};
export const row = { ...rtlRow, gap: 7 };
export const spread = { ...row, justifyContent: "space-between" } as const;

export function Label({ children, size = 14, color, bold, numeric, style, live }: Children & {
  size?: number; color?: string; bold?: boolean; numeric?: boolean; style?: TextStyle; live?: boolean;
}) {
  const scale = useTextScale(), c = useCollectionPalette();
  const px = scale * size;
  return <Txt numeric={numeric} accessibilityLiveRegion={live ? "polite" : undefined}
    style={[{ color: color ?? c.ink, fontFamily: bold ? font.bold : font.regular,
      fontSize: px, lineHeight: px * 1.53, flexShrink: 1 }, style]}>{children}</Txt>;
}

export function Act({ children, label, onPress, disabled, style, selected, testID }: Children & {
  label: string; onPress: () => void; disabled?: boolean; style?: ViewStyle; selected?: boolean; testID?: string;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }} testID={testID}
    disabled={disabled} onPress={onPress} hitSlop={2}
    style={({ pressed }) => [{ ...row, justifyContent: "center", minHeight: 44 }, style, { opacity: pressed ? 0.6 : disabled ? 0.55 : 1 }]}>
    {children}
  </Pressable>;
}

export function Action({ title, icon: Icon, onPress, disabled, detail, testID }: {
  title: string; icon: LucideIcon; onPress: () => void; disabled?: boolean; detail?: string; testID?: string;
}) {
  const c = useCollectionPalette(), color = disabled ? c.inkSoft : c.onBrand;
  return <Act testID={testID} label={title} onPress={onPress} disabled={disabled}
    style={{ backgroundColor: disabled ? c.brandSoft : c.brand, borderRadius: 13, minHeight: 46, paddingHorizontal: 10, paddingVertical: 8 }}>
    <Icon color={color} size={19} aria-hidden />
    <Label color={color} bold>{title}</Label>
    {!!detail && <Label color={color} size={13} style={{ borderRightWidth: 1, borderColor: color, paddingRight: 10 }}>{detail}</Label>}
  </Act>;
}

export function Reveal({ children, ms = 320, delay = 0, dx = 0, dy = 12, style }: Children & {
  ms?: number; delay?: number; dx?: number; dy?: number; style?: ViewStyle;
}) {
  const reduced = useReducedMotionSetting(), t = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    t.set(reduced ? 1 : withDelay(delay, withTiming(1, {
      duration: ms, easing: Easing.bezier(0.18, 0.84, 0.23, 1), reduceMotion: ReduceMotion.System,
    })));
  }, [delay, ms, reduced, t]);
  const animation = useAnimatedStyle(() => {
    const rem = 1 - t.get();
    return { opacity: 1 - rem * (dx ? 0.8 : 0.92), transform: [{ translateX: dx * rem },
      { translateY: dy * rem }, { scale: dx ? 1 - 0.06 * rem : 1 }] };
  });
  return <Animated.View style={[style, animation]}>{children}</Animated.View>;
}

export function Count({ qty, max, change, edit, direction = 1 }: { qty: number; max: number; direction?: number; change: (delta: number) => void; edit?: () => void }) {
  const c = useCollectionPalette(), small = useWindowDimensions().width <= 365;
  const n = Number.isSafeInteger(qty) ? String(qty) : "؟";
  const label = edit ? "الكمية" : "المطلوب";
  const count = <Reveal key={n} ms={235} dy={direction * 6}><Label bold numeric live color={c.brand}
    size={edit ? 16 : 18} style={{ textAlign: "center", minWidth: edit ? 42 : 28 }}>{n}</Label></Reveal>;
  return <View style={{ ...rtlRow, borderRadius: 15, backgroundColor: c.brandSoft }}>
    <Act label={"زيادة " + label} onPress={() => change(1)} disabled={qty >= max}
      style={{ width: small ? 39 : 44 }}><Plus size={17} color={c.brand} aria-hidden /></Act>
    {edit ? <Act label={"تعديل الكمية " + n} onPress={edit}>{count}</Act> : count}
    <Act label={"إنقاص " + label} onPress={() => change(-1)} disabled={qty <= 1}
      style={{ width: small ? 39 : 44 }}><Minus size={17} color={c.brand} aria-hidden /></Act>
  </View>;
}

export function Entry({ label, style, ...props }: TextInputProps & { label: string }) {
  const c = useCollectionPalette(), scale = useTextScale(), reveal = useContext(KeyboardFocus);
  const field = useRef<React.ComponentRef<typeof View>>(null);
  const [focus, setFocus] = useState(false);
  return <View ref={field}>
    <TextInput accessibilityLabel={label} autoCorrect={false} autoComplete="off" spellCheck={false} placeholderTextColor={c.inkFaint}
      onFocus={() => { setFocus(true); reveal(field); }} onBlur={() => setFocus(false)}
      {...props} style={[{ minHeight: 48, paddingVertical: 9, paddingHorizontal: 13, fontSize: Math.max(16, 16 * scale), fontFamily: font.regular,
        textAlign: "right", writingDirection: "rtl", backgroundColor: c.ivory, color: c.ink, borderRadius: 15, borderWidth: 1,
        borderColor: focus ? c.brand : c.fieldLine }, style]} />
  </View>;
}

export function Picture({ product, large = false }: { product: Product; large?: boolean }) {
  const c = useCollectionPalette();
  const [failed, setFailed] = useState<string[]>([]);
  const primary = large ? fullImage(product) : cardImage(product);
  const uri = primary && !failed.includes(primary) ? primary : large ? cardImage(product) : fullImage(product);
  return uri && !failed.includes(uri) ? <CatalogueImage resolution={large ? "detail" : "thumb"} source={uri}
    contentFit="contain" style={{ width: "100%", height: "100%" }} onError={() => setFailed(old => old.concat(uri))} />
    : <Package size={large ? 36 : 24} color={c.inkFaint} aria-hidden />;
}

export function ResultRow({ product, title, note, select, selected, warning, label }: {
  product?: Product; title: string; note: string; select: () => void; selected?: boolean; warning?: boolean; label?: string;
}) {
  const c = useCollectionPalette(), Icon = selected ? CircleCheck : ChevronLeft;
  return <Act label={label ?? title + "، " + note} onPress={select} selected={selected} style={{ minHeight: 56, gap: 10 }}>
    <View style={{ width: 52, height: 52, backgroundColor: product ? c.surface : c.goldSoft,
      borderRadius: 12, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      {product ? <Picture product={product} /> : <Search size={21} color={c.goldInk} aria-hidden />}
    </View>
    <View style={{ flex: 1 }}>
      <Label bold size={14.5}>{title}</Label>
      <Label size={13} color={warning ? c.goldInk : c.brand}>{note}</Label>
    </View>
    <Icon size={17} color={c.inkSoft} aria-hidden />
  </Act>;
}

export function Picker({ index, compare, selected, caption, initial = "", note, choose }: {
  index: Map<string, Product>; compare?: { skip: readonly string[]; category: string };
  selected?: string; caption?: string; initial?: string; note: (p: Product) => string; choose: (p: Product) => void;
}) {
  const [text, setText] = useState(initial), [same, setSame] = useState(!!compare), [limit, setLimit] = useState(10);
  const c = useCollectionPalette(), deferred = useDeferredValue(text);
  const search = useMemo(() => messageSearch(index), [index]);
  const results = useMemo(() => search(deferred).filter(p => !compare ||
    (!compare.skip.includes(p.id) && (!same || p.category_id === compare.category))), [search, deferred, compare, same]);
  return <View style={{ gap: 10 }}>
    {!!caption && <Label size={13} color={c.inkSoft}>«{caption}»</Label>}
    <Entry label={compare ? "ابحثي للمقارنة" : "ابحثي عن منتج"} placeholder={compare ? "اسم المنتج أو العلامة" : "اسم المنتج أو #رقمه"}
      value={text} onChangeText={value => { setSame(false); setText(value); setLimit(10); }} />
    {compare && <Act label="من نفس الصنف" selected={same} onPress={() => { setSame(!same); setLimit(10); }}
      style={{ alignSelf: "flex-end", borderRadius: 22, paddingHorizontal: 14, borderWidth: 1, borderColor: c.line,
        backgroundColor: same ? c.brand : c.surface }}><Label color={same ? c.onBrand : c.ink} size={13}>من نفس الصنف</Label></Act>}
    {text !== deferred ? <Label color={c.inkSoft}>جارٍ البحث…</Label> : results.length ? <>
      {!compare && <Label size={13} color={c.inkSoft}>{results.length} نتيجة · اختاري المنتج المطلوب</Label>}
      {results.slice(0, limit).map(p => <View key={p.id} style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 9 }}>
        <ResultRow product={p} title={p.name} note={note(p)} select={() => choose(p)} selected={selected === p.id} />
      </View>)}
      {results.length > limit && <Act label="المزيد" onPress={() => setLimit(limit + 20)}><Label color={c.brand} bold>المزيد</Label></Act>}
    </> : <Label color={c.inkSoft}>لا يوجد منتج مطابق. جرّبي اسماً آخر.</Label>}
  </View>;
}
