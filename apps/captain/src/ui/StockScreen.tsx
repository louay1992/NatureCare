// Captain stock (hundreds of products): one screen for finding a product and seeing what is free to sell.
// Journey: entry (staggered rows) → search / state filter / category → list swap → tap → detail sheet → restock → back.
// Numbers belong to each product (store-wide totals add unlike products). NatureCare identity, RTL, card densities
// from the preferences; every motion has a still alternative when motion is reduced.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Image, Platform, Pressable, ScrollView, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import * as Haptics from "expo-haptics";
import { Pull, Stagger, type Refresh } from "./motion";
import { Button, Icon, RollingNumber, Sheet, StatusBadge, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import type { Snapshot, Stock } from "../domain/types";

const native = Platform.OS !== "web";
const PAGE = 60;
const NONE = "بدون تصنيف";
type State = "ok" | "low" | "out";
type Filter = "all" | "low" | "out";

// What the captain last chose survives a trip to another tab (design reference §6: filters are kept).
const memory: { owner: string; category: string | null; grouped: boolean; collapsed: string[] } = { owner: "", category: null, grouped: false, collapsed: [] };

function useHaptic() {
  const { prefs } = React.useContext(UiContext);
  return useCallback(() => {
    if (prefs.haptics && native) void Haptics.selectionAsync().catch(() => {});
  }, [prefs.haptics]);
}

/** Press feedback (Motion UI 1): dips to `depth` while held and springs back. */
function Tap({ children, onPress, depth = 0.97, style, ...a11y }: {
  children: React.ReactNode;
  onPress: () => void;
  depth?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityRole?: "button" | "radio" | "switch";
  accessibilityLabel?: string;
  accessibilityState?: { checked?: boolean; selected?: boolean };
  testID?: string;
}) {
  const motion = useMotion();
  const v = useAnimatedValue(1);
  const to = (x: number) => {
    if (motion) Animated.spring(v, { toValue: x, useNativeDriver: native, speed: 40, bounciness: x === 1 ? 8 : 0 }).start();
  };
  return (
    <Pressable onPressIn={() => to(depth)} onPressOut={() => to(1)} onPress={onPress} {...a11y}>
      <Animated.View style={[{ transform: [{ scale: v }] }, style]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Fades and rises when the list's identity (state filter, category, grouping) changes; not on first mount. */
function SwapIn({ identity, children }: { identity: string; children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!motion) return;
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [identity, motion, v]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}

/** A bar that fills from the start edge (the right, in Arabic) once, when it appears. */
function Fill({ ratio, color, height, animate = true, track }: { ratio: number; color: string; height: number; animate?: boolean; track: string }) {
  const motion = useMotion();
  const run = motion && animate;
  const v = useAnimatedValue(run ? 0 : 1);
  useEffect(() => {
    if (!run) return;
    Animated.timing(v, { toValue: 1, duration: 520, delay: 80, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [run, v]);
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: "hidden", flexDirection: "row-reverse" }}>
      <Animated.View style={{ height, borderRadius: height / 2, backgroundColor: color, width: v.interpolate({ inputRange: [0, 1], outputRange: ["0%", pct + "%"] }) }} />
    </View>
  );
}

/** A number that rolls up from 0 when its sheet opens. */
function Count({ value, style }: { value: number; style: React.ComponentProps<typeof Text>["style"] }) {
  const motion = useMotion();
  const [v, setV] = useState(motion ? 0 : value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), 120);
    return () => clearTimeout(t);
  }, [value]);
  return <RollingNumber value={v} format={(n) => String(n)} style={style} />;
}

function SearchBar({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const focus = useAnimatedValue(0);
  const clear = useAnimatedValue(value ? 1 : 0);
  useEffect(() => {
    if (motion) Animated.spring(clear, { toValue: value ? 1 : 0, useNativeDriver: native, speed: 24, bounciness: 8 }).start();
    else clear.setValue(value ? 1 : 0);
  }, [value, motion, clear]);
  const to = (x: number) => Animated.timing(focus, { toValue: x, duration: motion ? 160 : 0, useNativeDriver: false }).start();
  return (
    <Animated.View
      style={{
        flexDirection: "row-reverse",
        alignItems: "center",
        gap: 10,
        minHeight: 52,
        paddingHorizontal: 14,
        borderRadius: 16,
        backgroundColor: colors.card,
        borderWidth: 1.5,
        borderColor: focus.interpolate({ inputRange: [0, 1], outputRange: [colors.field, colors.action] }),
      }}
    >
      <Icon name="search" size={20} color={colors.muted} />
      <View style={{ flex: 1, minWidth: 0 }}>
      <TextInput
        accessibilityLabel="بحث في الجرد"
        value={value}
        onChangeText={onChange}
        onFocus={() => to(1)}
        onBlur={() => to(0)}
        placeholder="ابحث باسم المنتج"
        placeholderTextColor={colors.muted}
        returnKeyType="search"
        style={[s.input, { minWidth: 0, width: "100%", minHeight: 46, borderWidth: 0, backgroundColor: "transparent", paddingHorizontal: 0, paddingVertical: 0 }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}
      />
      </View>
      <Animated.View style={{ opacity: clear, transform: [{ scale: clear }] }} pointerEvents={value ? "auto" : "none"}>
        <Pressable accessibilityRole="button" accessibilityLabel="مسح البحث" hitSlop={10} onPress={() => onChange("")} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
          <Icon name="x" size={16} color={colors.text} />
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

/** All / low / out as one segmented control: the pill glides to the chosen state, each state has its colour dot and count. */
function StateTabs({ value, onChange, counts }: { value: Filter; onChange: (f: Filter) => void; counts: Record<Filter, number> }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [width, setWidth] = useState(0);
  const pos = useAnimatedValue(0);
  const items: { key: Filter; label: string; dot?: string }[] = [
    { key: "all", label: "الكل" },
    { key: "low", label: "منخفض", dot: colors.warning },
    { key: "out", label: "نفد", dot: colors.red },
  ];
  const index = items.findIndex((i) => i.key === value);
  const slot = width / items.length;
  useEffect(() => {
    const to = slot * (items.length - 1 - index);
    if (motion) Animated.spring(pos, { toValue: to, damping: 24, stiffness: 240, useNativeDriver: native }).start();
    else pos.setValue(to);
  }, [slot, index, items.length, motion, pos]);
  return (
    <View accessibilityRole="radiogroup" onLayout={(e) => setWidth(e.nativeEvent.layout.width - 8)} style={{ flexDirection: "row-reverse", backgroundColor: colors.soft, borderRadius: 18, padding: 4 }}>
      {width > 0 && <Animated.View pointerEvents="none" style={{ position: "absolute", top: 4, bottom: 4, left: 4, width: slot, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, transform: [{ translateX: pos }] }} />}
      {items.map((i) => {
        const on = i.key === value;
        return (
          <Pressable key={i.key} accessibilityRole="radio" accessibilityLabel={`${i.label} ${counts[i.key]}`} accessibilityState={{ checked: on }} onPress={() => onChange(i.key)} style={[s.row, { flex: 1, minHeight: 46, justifyContent: "center", gap: 7 }]}>
            {i.dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i.dot, opacity: counts[i.key] ? 1 : 0.35 }} /> : null}
            <Text numberOfLines={1} style={{ fontSize: 14, lineHeight: 22, fontWeight: "700", color: on ? colors.primary : colors.muted }}>{i.label}</Text>
            <Text style={{ fontSize: 13, lineHeight: 20, fontVariant: ["tabular-nums"], color: on ? colors.primary : colors.muted }}>{counts[i.key]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const rank = { out: 0, low: 1, ok: 2 } as const;

const Row = memo(function Row({ item, state, free, held, low, levels, index, density, onOpen }: {
  item: Stock;
  state: State;
  free: number;
  held: number;
  low: number;
  levels: boolean;
  index: number;
  density: "comfortable" | "compact" | "dense";
  onOpen: (item: Stock) => void;
}) {
  const { colors, s } = useTheme();
  const c = state === "out" ? colors.red : state === "low" ? colors.warning : colors.green;
  const tile = density === "comfortable" ? 52 : density === "compact" ? 46 : 36;
  const name = item.products.name;
  return (
    <Stagger index={index} group="stock">
      <Tap
        accessibilityRole="button"
        accessibilityLabel={`${name}، متاح ${free}`}
        onPress={() => onOpen(item)}
        style={[s.card, { flexDirection: "row-reverse", alignItems: "center", gap: 12, padding: density === "dense" ? 8 : 10, paddingEnd: 14, overflow: "hidden" }]}
      >
        {state !== "ok" ? <View style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 4, backgroundColor: c }} /> : null}
        <View style={{ width: tile, height: tile, borderRadius: 14, overflow: "hidden", backgroundColor: c + "18", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          {item.image ? <Image source={{ uri: item.image }} style={{ width: tile, height: tile }} resizeMode="cover" accessibilityIgnoresInvertColors /> : <Text style={{ color: c, fontWeight: "700", fontSize: tile * 0.42 }}>{name.charAt(0)}</Text>}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
          <Text numberOfLines={density === "comfortable" ? 2 : 1} style={{ fontWeight: "700", fontSize: 16, lineHeight: 24 }}>{name}</Text>
          {density !== "dense" ? (
            <View style={[s.row, { gap: 8 }]}>
              {item.category ? <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13, lineHeight: 20, flexShrink: 1 }}>{item.category}</Text> : null}
              {levels && held > 0 ? (
                <View style={[s.row, { gap: 4, backgroundColor: colors.warningFill, borderRadius: 9, paddingHorizontal: 7 }]}>
                  <Text style={{ fontSize: 12, lineHeight: 20, color: colors.warning, fontWeight: "700" }}>محجوز {held}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {density !== "dense" ? <Fill ratio={free / Math.max(10, low * 3)} color={c} track={colors.soft} height={4} animate={index < 8} /> : null}
        </View>
        <View style={{ alignItems: "center", minWidth: 54, flexShrink: 0 }}>
          <RollingNumber value={free} format={(n) => String(n)} style={{ color: c, fontSize: 26, lineHeight: 32, fontWeight: "700", fontVariant: ["tabular-nums"] }} />
          <Text style={{ color: state === "ok" ? colors.muted : c, fontSize: 12, lineHeight: 18, fontWeight: state === "ok" ? "400" : "700" }}>{state === "out" ? "نفد" : state === "low" ? "منخفض" : levels ? "متاح" : "متوفر"}</Text>
        </View>
      </Tap>
    </Stagger>
  );
});

function GroupHeader({ title, total, attention, open, onToggle }: { title: string; total: number; attention: number; open: boolean; onToggle: () => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const turn = useAnimatedValue(open ? 0 : 1);
  useEffect(() => {
    if (motion) Animated.timing(turn, { toValue: open ? 0 : 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
    else turn.setValue(open ? 0 : 1);
  }, [open, motion, turn]);
  return (
    <Tap accessibilityRole="button" accessibilityLabel={`${title}، ${total} منتج، ${open ? "اضغط للطي" : "اضغط للفتح"}`} accessibilityState={{ checked: open }} depth={0.98} onPress={onToggle} style={[s.row, { gap: 10, paddingTop: 12, paddingBottom: 2, minHeight: 44 }]}>
      <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
        <Icon name="tag" size={15} color={colors.primary} />
      </View>
      <Text style={{ fontWeight: "700", fontSize: 16, flexShrink: 1 }} numberOfLines={1}>{title}</Text>
      <Text style={{ color: colors.muted, fontSize: 13, fontVariant: ["tabular-nums"] }}>{total}</Text>
      {attention ? <StatusBadge label={`${attention} يحتاج انتباه`} tone="warning" /> : null}
      <View style={{ flex: 1 }} />
      <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "90deg"] }) }] }}>
        <Icon name="chev" size={18} color={colors.muted} />
      </Animated.View>
    </Tap>
  );
}

function Hint({ kind, onReset }: { kind: "none" | "match" | "low" | "out"; onReset?: () => void }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (motion) Animated.spring(v, { toValue: 1, useNativeDriver: native, speed: 12, bounciness: 10 }).start();
  }, [motion, v]);
  const good = kind === "low" || kind === "out";
  const text = {
    none: ["لا يوجد جرد مسجّل", "عندما تستلم بضاعة تظهر هنا بكمياتها."],
    match: ["لا نتائج مطابقة", "جرّب اسماً أقصر أو امسح الفلاتر."],
    low: ["لا منتجات منخفضة", "كل منتجاتك فوق حدّ التنبيه."],
    out: ["لا منتجات نفدت", "كل منتج عندك متوفر."],
  }[kind];
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 36, paddingHorizontal: 24 }} accessibilityLiveRegion="polite">
      <Animated.View style={{ opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }], width: 84, height: 84, borderRadius: 42, backgroundColor: good ? colors.successFill : colors.soft, alignItems: "center", justifyContent: "center" }}>
        <Icon name={good ? "checkc" : kind === "match" ? "search" : "box"} size={38} color={good ? colors.green : colors.muted} />
      </Animated.View>
      <Text style={{ fontWeight: "700", fontSize: 17 }}>{text[0]}</Text>
      <Text style={{ color: colors.muted, textAlign: "center" }}>{text[1]}</Text>
      {onReset ? <Button label="مسح الفلاتر" icon="refresh" outline onPress={onReset} /> : null}
    </View>
  );
}

function Detail({ item, state, free, held, low, levels, onClose, onRestock }: {
  item: Stock;
  state: State;
  free: number;
  held: number;
  low: number;
  levels: boolean;
  onClose: () => void;
  onRestock?: () => void;
}) {
  const { colors, s } = useTheme();
  const c = state === "out" ? colors.red : state === "low" ? colors.warning : colors.green;
  const onHand = Math.max(0, Number(item.qty));
  const tiles: [string, number, string][] = levels
    ? [["المتاح", free, c], ["المحجوز", held, colors.warning], ["الموجود", onHand, colors.text]]
    : [["الموجود", onHand, colors.text]];
  return (
    <Sheet
      title={item.products.name}
      onClose={onClose}
      footer={
        onRestock && state !== "ok" ? (
          <Button label="إضافة فاتورة منتجات" icon="plus" accent onPress={() => { onClose(); onRestock(); }} />
        ) : undefined
      }
    >
      <View style={{ gap: 16 }}>
        <View style={[s.row, { gap: 12 }]}>
          <View style={{ width: 64, height: 64, borderRadius: 18, overflow: "hidden", backgroundColor: c + "18", alignItems: "center", justifyContent: "center" }}>
            {item.image ? <Image source={{ uri: item.image }} style={{ width: 64, height: 64 }} resizeMode="cover" accessibilityIgnoresInvertColors /> : <Text style={{ color: c, fontWeight: "700", fontSize: 26 }}>{item.products.name.charAt(0)}</Text>}
          </View>
          <View style={{ flex: 1, gap: 6, alignItems: "flex-end" }}>
            {item.category ? <Text style={{ color: colors.muted }}>{item.category}</Text> : null}
            <StatusBadge label={state === "out" ? "نفد" : state === "low" ? "منخفض" : "متوفر"} tone={state === "out" ? "danger" : state === "low" ? "warning" : "success"} />
          </View>
        </View>
        {levels && onHand > 0 ? (
          <View style={{ gap: 6 }}>
            <View style={{ height: 14, borderRadius: 7, backgroundColor: colors.soft, overflow: "hidden", flexDirection: "row-reverse" }}>
              <View style={{ flex: Math.max(free, 0.0001), backgroundColor: c }} />
              <View style={{ flex: Math.max(held, 0.0001), backgroundColor: colors.accent }} />
            </View>
          </View>
        ) : null}
        <View style={[s.row, { gap: 8 }]}>
          {tiles.map(([label, value, color]) => (
            <View key={label} style={{ flex: 1, backgroundColor: colors.soft, borderRadius: 16, paddingVertical: 12, alignItems: "center", gap: 2 }}>
              <Count value={value} style={{ fontSize: 28, lineHeight: 34, fontWeight: "700", color, fontVariant: ["tabular-nums"] }} />
              <Text style={{ color: colors.muted, fontSize: 13 }}>{label}</Text>
            </View>
          ))}
        </View>
        <Text style={{ color: colors.muted, textAlign: "center" }}>{levels ? `الموجود ${onHand} = المتاح ${free} + المحجوز ${held}` : `الموجود ${onHand}`}</Text>
        {state === "low" ? <Text style={{ color: colors.warning, textAlign: "center", fontWeight: "700" }}>يُعدّ المنتج منخفضاً عند {low} قطع أو أقل</Text> : null}
        {state === "out" ? <Text style={{ color: colors.red, textAlign: "center", fontWeight: "700" }}>لا متاح للبيع حالياً</Text> : null}
      </View>
    </Sheet>
  );
}

export function StockScreen({ data, header, refresh, initialFilter = "all", onRestock }: {
  data: Snapshot;
  header?: React.ReactNode;
  refresh?: Refresh;
  /** Where the screen opens; the home stock alert opens it on what ran out or ran low. */
  initialFilter?: Filter;
  /** Takes the captain to the product invoices, where he adds what he received. */
  onRestock?: () => void;
}) {
  const { colors, s } = useTheme();
  const { prefs } = React.useContext(UiContext);
  const tick = useHaptic();
  if (memory.owner !== data.owner) Object.assign(memory, { owner: data.owner, category: null, grouped: false, collapsed: [] });
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState<Filter>(initialFilter),
    [category, setCategory] = useState<string | null>(memory.category),
    [grouped, setGrouped] = useState(memory.grouped),
    [collapsed, setCollapsed] = useState<string[]>(memory.collapsed),
    [shown, setShown] = useState(PAGE),
    [open, setOpen] = useState<Stock | null>(null),
    catScroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    low = Number(data.settings.low_stock || 3);
  const reserved = (i: Stock) => Math.max(0, Number(i.reserved || 0)),
    free = (i: Stock) => Math.max(0, Number(i.qty) - reserved(i)),
    state = (i: Stock): State => (free(i) <= 0 ? "out" : free(i) <= low ? "low" : "ok"),
    levels = data.stock.some((i) => i.reserved !== undefined),
    cat = (i: Stock) => i.category || NONE;
  const categories = useMemo(() => {
    const names = [...new Set(data.stock.map((i) => i.category || NONE))].sort((a, b) => (a === NONE ? 1 : b === NONE ? -1 : a.localeCompare(b, "ar")));
    return names.length > 1 || (names.length === 1 && names[0] !== NONE) ? names : [];
  }, [data.stock]);
  const activeCategory = category && categories.includes(category) ? category : null;
  const needle = q.trim();
  const inCategory = data.stock.filter((i) => !activeCategory || cat(i) === activeCategory);
  const counts: Record<Filter, number> = {
    all: inCategory.length,
    low: inCategory.filter((i) => state(i) === "low").length,
    out: inCategory.filter((i) => state(i) === "out").length,
  };
  const list = inCategory
    .filter((i) => (filter === "all" || state(i) === filter) && i.products.name.includes(needle))
    .sort((a, b) => (grouped && !activeCategory ? cat(a).localeCompare(cat(b), "ar") : 0) || rank[state(a)] - rank[state(b)] || a.products.name.localeCompare(b.products.name, "ar"));
  const useGroups = grouped && !activeCategory;
  const visible = list.slice(0, shown);
  const filtering = filter !== "all" || !!activeCategory || !!needle;
  const reset = () => {
    memory.category = null;
    setQ("");
    setFilter("all");
    setCategory(null);
    setShown(PAGE);
  };
  const pick = (f: () => void) => {
    tick();
    f();
    setShown(PAGE);
  };
  const toggleGroup = (name: string) => {
    const next = collapsed.includes(name) ? collapsed.filter((n) => n !== name) : [...collapsed, name];
    memory.collapsed = next;
    setCollapsed(next);
  };
  const onOpen = useCallback((i: Stock) => setOpen(i), []);
  const density = prefs.cardDensity;
  const rows: React.ReactNode[] = [];
  let lastGroup = "";
  let n = 0;
  for (const i of visible) {
    const g = cat(i);
    if (useGroups && g !== lastGroup) {
      lastGroup = g;
      const inGroup = list.filter((x) => cat(x) === g);
      rows.push(<GroupHeader key={"g:" + g} title={g} total={inGroup.length} attention={inGroup.filter((x) => state(x) !== "ok").length} open={!collapsed.includes(g)} onToggle={() => toggleGroup(g)} />);
    }
    if (useGroups && collapsed.includes(g)) continue;
    rows.push(<Row key={i.product_id || i.products.name} item={i} state={state(i)} free={free(i)} held={reserved(i)} low={low} levels={levels} index={n++} density={density} onOpen={onOpen} />);
  }
  const chipStyle = (on: boolean) => [s.chip, { minHeight: 48, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: on ? colors.action : colors.card, borderColor: on ? colors.action : colors.border }];
  const openState = open ? state(open) : "ok";
  return (
    <>
    <Pull refresh={refresh}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {header}
        <SearchBar value={q} onChange={(v) => pick(() => setQ(v))} />
        <StateTabs value={filter} onChange={(f) => pick(() => setFilter(f))} counts={counts} />
        {categories.length ? (
          // One line that scrolls sideways: the list stays on the first screen however many categories exist.
          // The layout is mirrored by hand (row-reverse), so the scroll starts at the right edge, where Arabic starts.
          <ScrollView ref={catScroll} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={() => catScroll.current?.scrollToEnd({ animated: false })} testID="stock-categories" contentContainerStyle={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}>
            {!activeCategory ? (
              <Tap accessibilityRole="switch" accessibilityLabel="عرض المنتجات حسب التصنيف" accessibilityState={{ checked: grouped }} onPress={() => pick(() => { memory.grouped = !grouped; setGrouped(!grouped); })} style={[...chipStyle(grouped), s.row, { gap: 6, borderColor: colors.action }]}>
                <Icon name="tag" size={16} color={grouped ? "#fff" : colors.action} />
                <Text style={{ color: grouped ? "#fff" : colors.action, fontSize: 14, fontWeight: "700" }}>حسب التصنيف</Text>
              </Tap>
            ) : null}
            {[null, ...categories].map((c) => {
              const on = activeCategory === c;
              const count = c ? data.stock.filter((i) => cat(i) === c).length : data.stock.length;
              return (
                <Tap key={c || "all"} accessibilityRole="radio" accessibilityLabel={`${c || "كل التصنيفات"} ${count}`} accessibilityState={{ checked: on }} onPress={() => pick(() => { memory.category = c; setCategory(c); })} style={[...chipStyle(on), s.row, { gap: 6 }]}>
                  <Text style={{ color: on ? "#fff" : colors.text, fontSize: 14 }}>{c || "كل التصنيفات"}</Text>
                  <Text style={{ color: on ? "#fff" : colors.muted, fontSize: 12, fontVariant: ["tabular-nums"] }}>{count}</Text>
                </Tap>
              );
            })}
          </ScrollView>
        ) : null}
        {list.length ? (
          <>
            <View style={[s.row, { justifyContent: "space-between", minHeight: 28 }]}>
              <Text style={{ color: colors.muted, fontSize: 13 }}>{list.length > visible.length ? `عرض ${visible.length} من ${list.length} منتج` : `${list.length} منتج`}</Text>
              {filtering ? (
                <Pressable accessibilityRole="button" accessibilityLabel="مسح الفلاتر" hitSlop={10} onPress={() => pick(reset)}>
                  <Text style={{ color: colors.action, fontSize: 13, fontWeight: "700" }}>مسح الفلاتر</Text>
                </Pressable>
              ) : null}
            </View>
            <SwapIn identity={`${filter}|${activeCategory}|${useGroups}`}>
              <View style={{ gap: 10 }}>{rows}</View>
            </SwapIn>
            {list.length > visible.length ? <Button label={`عرض المزيد (${list.length - visible.length})`} outline onPress={() => setShown(shown + PAGE)} /> : null}
          </>
        ) : (
          <Hint kind={!data.stock.length ? "none" : needle || activeCategory ? "match" : filter === "low" ? "low" : filter === "out" ? "out" : "match"} onReset={data.stock.length && filtering ? reset : undefined} />
        )}
      </ScrollView>
    </Pull>
      {open ? <Detail item={open} state={openState} free={free(open)} held={reserved(open)} low={low} levels={levels} onClose={() => setOpen(null)} onRestock={onRestock} /> : null}
    </>
  );
}
