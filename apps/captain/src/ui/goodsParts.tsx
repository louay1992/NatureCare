// What the captain's goods pages share: a product's picture, the shape of a list that is on its way, a list that did not come, the parts of
// «المخزون», and the window of the kinds.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, type FlatList, Platform, ScrollView, View, type FlatListProps, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import { ViewportList } from "@naturecare/ui/src/ImageWindow";
import { Drawn } from "./Drawn";
import * as Haptics from "expo-haptics";
import { GoodsKind, L, LeafButton, LeafIcon, PageScroll, PaperPage, Section, SkeletonBlock, Squeeze, Strip, landRun, leaf, useGutter, useKindWidth, useLeaf, usePageList, type PageRefresh, onFill, pictureOr } from "@naturecare/ui";
import { kinds } from "../domain/goods";
import { categoryKey, type StockCategory } from "../domain/stock";
import { useAnimatedValue } from "./animation";
import { familyPicture } from "./familyPicture";
import { Win } from "./InnerPage";
import type { Refresh } from "./motion";
import { Empty, UiContext, useMotion } from "./primitives";

export const NO_KIND = "بدون تصنيف";
export const pictureOf = (x: { image?: string | null; category?: string | null; name: string }): ImageSourcePropType => pictureOr(x.image, familyPicture([x.category, x.name].filter(Boolean).join(" ")));

type Pictured = { image?: string | null; category?: string | null };
const seen = new Map<string, Pictured>();
/** Lists that name a product without its picture (a transfer, an invoice, an operation) show the one another list has read. */
export const rememberPictures = (rows: readonly (Pictured & { product_id?: string; id?: string })[]) => { for (const x of rows) { const id = x.product_id ?? x.id; if (id && (x.image || x.category)) seen.set(id, { image: x.image, category: x.category }); } };
export const pictured = (id: string) => seen.get(id);
export const pictureById = (id: string, name: string) => pictureOf({ name, ...seen.get(id) });

/** A part of a page under its own title. */
export function Part({ children, testID, ...title }: React.ComponentProps<typeof Section> & { children: React.ReactNode }) {
  return <View testID={testID}><Section {...title} />{children}</View>;
}

/** The rows of goods before they come, in their own shape. */
export function GoodsSkeleton({ count = 7, tight, label = "جارٍ التحميل", testID }: { count?: number; tight?: boolean; label?: string; testID?: string }) {
  return (
    <View testID={testID} accessible accessibilityLabel={label} accessibilityState={{ busy: true }} aria-busy>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14, minHeight: tight ? 58 : 74 }}>
          <SkeletonBlock width={98} height={tight ? 44 : 54} radius={tight ? 16 : 19} style={{ borderBottomLeftRadius: 7 }} />
          <View style={{ flex: 1, alignItems: "flex-end", gap: 9 }}><SkeletonBlock width="72%" height={14} radius={8} /><SkeletonBlock width="44%" height={11} radius={6} /></View>
        </View>
      ))}
    </View>
  );
}
/** Lines of words on their way: movements, invoices, operations. */
export function LinesSkeleton({ count = 4, label = "جارٍ التحميل", testID }: { count?: number; label?: string; testID?: string }) {
  return (
    <View testID={testID} accessible accessibilityLabel={label} accessibilityState={{ busy: true }} aria-busy>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 13, minHeight: 64 }}>
          <SkeletonBlock width={48} height={42} radius={18} style={{ borderBottomLeftRadius: 7 }} />
          <View style={{ flex: 1, alignItems: "flex-end", gap: 9 }}><SkeletonBlock width="64%" height={14} radius={8} /><SkeletonBlock width="38%" height={11} radius={6} /></View>
        </View>
      ))}
    </View>
  );
}

/** What was asked for did not come. Nothing of his has changed, and he can ask again. */
export function NotLoaded({ what, why, onRetry, testID }: { what: string; why?: string; onRetry?: () => void; testID?: string }) {
  return (
    <View accessibilityRole="alert">
      <Empty testID={testID} icon="unavailable" title={`تعذّر تحميل ${what}`} detail={why || "الاتصال ضعيف الآن. لم يتغيّر شيء عندك."}>
        {!!onRetry && <LeafButton label="أعد المحاولة" name="إعادة المحاولة" icon="refresh" size="medium" onPress={onRetry} />}
      </Empty>
    </View>
  );
}
/** The same where a list already stands: one line under it. */
export function NotMore({ why, onRetry, label = "إعادة المحاولة" }: { why: string; onRetry: () => void; label?: string }) {
  const c = useLeaf();
  return <View style={{ alignItems: "center", gap: 6, paddingVertical: 10 }}><L accessibilityRole="alert" center size={14} color={c.red}>{why}</L><LeafButton kind="text" icon="refresh" label={label} onPress={onRetry} /></View>;
}

/** An account that is not tied to a warehouse has no goods to show, and only the administration can tie it. */
export function NoWarehouse({ supply }: { supply?: boolean }) {
  return (
    <PaperPage title={supply ? "طلب من الشركة" : "المخزون"} testID="no-warehouse">
      <PageScroll><Empty icon="box" title="حسابك غير مربوط بمستودع" detail="تربطه الإدارة، فيظهر هنا كل ما معك من بضاعة." /></PageScroll>
    </PaperPage>
  );
}

const NO_ASK = { owner: "", what: "" as "" | "find" | "scan" | "count" | "invoice" };
let ask = NO_ASK;
/** Another part of «المخزون» sends him to what stands on «معي»: its search, its scanner, his count; «invoice» opens a new one on «الفواتير». */
export const askStock = (owner: string, what: typeof NO_ASK.what) => { ask = { owner, what }; };
export const askedStock = (owner: string) => { const was = ask; ask = NO_ASK; return was.owner === owner ? was.what : ""; };

export type StockTab = "stock" | "stock-transfers" | "stock-invoices";
let stood: StockTab = "stock";
/** «معي · الوارد · الفواتير» on the leaf, under the page's name. The light goes on from the part he came from, though each part is a page. */
export function StockStrip({ value, incoming, onChange }: { value: StockTab; incoming?: number; onChange: (tab: StockTab) => void }) {
  const [shown, setShown] = useState(stood), side = useGutter();
  useEffect(() => {
    if (shown === value) { stood = value; return; }
    const next = setTimeout(() => { stood = value; setShown(value); }, 30);
    return () => clearTimeout(next);
  }, [value, shown]);
  return (
    <Strip onLeaf inset={side} label="أقسام المخزون" value={shown} onChange={onChange}
      items={[{ key: "stock", label: "معي" }, { key: "stock-transfers", label: "الوارد", count: incoming || undefined }, { key: "stock-invoices", label: "الفواتير" }]} />
  );
}

/** Which kind of goods: large pictures, three beside each other. */
export function KindTiles({ items, value, onPick, inside }: { items: (StockCategory & { note?: string })[]; value?: string | null; onPick: (key: string) => void; inside?: number }) {
  const { width } = useKindWidth(inside);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="التصنيفات" style={{ flexDirection: "row-reverse", flexWrap: "wrap", columnGap: 12, rowGap: 18 }}>
      {items.map((x) => {
        const key = categoryKey(x), name = x.name || NO_KIND;
        return <GoodsKind key={key} width={width} image={familyPicture(name)} title={name} note={x.note ?? kinds(x.total)} label={`${name} ${x.total}`} on={value === key} onPress={() => onPick(key)} />;
      })}
    </View>
  );
}
export function KindsWindow({ items, value, onPick, onClose }: { items: StockCategory[]; value?: string | null; onPick: (key: string | null) => void; onClose: () => void }) {
  return (
    <Win title="التصنيفات" onClose={onClose} footer={value ? <LeafButton kind="second" label="كل التصنيفات" onPress={() => onPick(null)} /> : undefined}>
      <View style={{ paddingTop: 4 }}><KindTiles items={items} value={value} onPick={onPick} /></View>
    </Win>
  );
}
/** The chip that opens the kinds and says which one the list is on. */
export function KindChip({ name, onPress }: { name?: string | null; onPress: () => void }) {
  const c = useLeaf(), on = !!name;
  return (
    <Squeeze testID="stock-kinds" accessibilityRole="button" accessibilityLabel={on ? `التصنيف: ${name}` : "كل التصنيفات"} accessibilityHint="يفتح نافذة التصنيفات" onPress={onPress}
      face={[{ flexDirection: "row-reverse", alignItems: "center", minHeight: 48, gap: 8, paddingRight: 16, paddingLeft: 12, backgroundColor: on ? c.action : c.wash }, leaf("chip")]}>
      <L weight={600} color={on ? onFill : c.text} numberOfLines={1}>{name || "كل التصنيفات"}</L><LeafIcon name="chev" size={18} color={on ? onFill : c.muted} />
    </Squeeze>
  );
}
/** Chips on one line that runs through the page's margin, from its right edge. */
export function ChipLine({ children, label, radios, testID }: { children: React.ReactNode; label?: string; radios?: boolean; testID?: string }) {
  const side = useGutter(), view = useRef(0), full = useRef(0), line = useRef<React.ElementRef<typeof ScrollView>>(null);
  const places = useRef(new Map<number, { x: number; width: number }>()), parts = React.Children.toArray(children), on = parts.findIndex((part) => React.isValidElement<{ on?: boolean }>(part) && !!part.props.on);
  // The one he chooses comes to the middle of the line, so that the next ones on both sides are in reach.
  useEffect(() => {
    const place = places.current.get(on), room = full.current - view.current;
    if (place && view.current && room > 0) line.current?.scrollTo({ x: Math.max(0, Math.min(room, place.x + place.width / 2 - view.current / 2)), animated: true });
  }, [on]);
  const start = () => { if (view.current && full.current > view.current) line.current?.scrollTo({ x: full.current - view.current, animated: false }); };
  return (
    <ScrollView ref={line} testID={testID} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole={radios ? "radiogroup" : undefined} accessibilityLabel={label}
      onLayout={(event) => { const first = !view.current; view.current = event.nativeEvent.layout.width; if (first) start(); }} onContentSizeChange={(width) => { const first = !full.current; full.current = width; if (first) start(); }}
      style={{ marginHorizontal: -side, flexGrow: 0 }} contentContainerStyle={{ flexGrow: 1, flexDirection: "row-reverse", gap: 8, paddingHorizontal: side }}>
      {parts.map((part, n) => <View key={React.isValidElement(part) ? part.key : n} onLayout={(event) => { const { x, width } = event.nativeEvent.layout; places.current.set(n, { x, width }); }}>{part}</View>)}
    </ScrollView>
  );
}
/** The lines of these lists draw no line between them. */
const NONE = { highlight: () => {}, unhighlight: () => {}, updateProps: () => {} };
/** A long list under a page's head. */
export function PageRows<T>({ contentContainerStyle, listRef, renderItem, ...props }: FlatListProps<T> & { listRef?: React.RefObject<FlatList<T> | null> }) {
  const { attach, contentContainerStyle: room, ...list } = usePageList();
  const both = useCallback((node: FlatList<T> | null) => { attach(node); if (listRef) listRef.current = node; }, [attach, listRef]);
  const draw = useCallback((item: T, index: number) => renderItem?.({ item, index, separators: NONE }) ?? null, [renderItem]);
  return <ViewportList ref={both} renderItem={({ item, index }) => <Drawn draw={draw} item={item} index={index} also={props.extraData} />} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} {...props} {...list} contentContainerStyle={[room, contentContainerStyle]} />;
}

const native = Platform.OS !== "web";
/** A small tick under the finger, when he wants them. */
export function useTick() {
  const { prefs } = React.useContext(UiContext);
  return useCallback(() => { if (prefs.haptics && native) void Haptics.selectionAsync().catch(() => {}); }, [prefs.haptics]);
}
/** What the head's own refresh is, for a page that is drawn down. */
export function useDrawn(refresh?: Refresh): PageRefresh | undefined {
  const onArmed = useTick();
  return refresh ? { ...refresh, onArmed } : undefined;
}
/** Why something failed, in his language: what is not written in it never reaches him. */
export const said = (e: unknown) => (e instanceof Error && /[\u0621-\u064a]/.test(e.message) ? e.message : "تعذّر الاتصال بالخادم. حاول مجدداً.");

/** What takes another's place on a page that stays (the next product, another part of a list): it comes in with a short rise. */
export function Swap({ identity, children, style }: { identity: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const motion = useMotion(), v = useAnimatedValue(1), first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!motion) { v.setValue(1); return; }
    v.setValue(0);
    return landRun(Animated.timing(v, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: native }), () => v.setValue(1), 240);
  }, [identity, motion, v]);
  return <Animated.View style={[{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }, style]}>{children}</Animated.View>;
}
