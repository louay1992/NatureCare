// Captain stock (hundreds of products): one screen for finding a product and seeing what is free to sell.
// Journey: entry (content-shaped rows) → search by name or code / scan a barcode / state filter / category → the list
// swaps → more pages → tap → detail sheet with the product's movements → restock → back.
// The server pages, searches and counts (captain_stock_page); offline, or on a server without it, the same screen
// reads the saved snapshot, read-only. Numbers belong to each product (store-wide totals add unlike products).
// NatureCare identity, RTL, card densities from the preferences; every motion has a still alternative.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Image, Platform, Pressable, ScrollView, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import * as Haptics from "expo-haptics";
import { Pull, Stagger, type Refresh } from "./motion";
import { Button, Icon, RollingNumber, Sheet, StatusBadge, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { SkeletonBlock } from "./Loading";
import { BarcodeScanner, type ScanOutcome } from "./BarcodeScanner";
import { api, NetworkError } from "../services/api";
import { when } from "../domain/operations34";
import {
  STOCK_PAGE, categoryKey, localStockPage, narrowRows, movementIcon, movementNote, movementReference, movementTitle, movementTone, signedQty,
  type MovementPage, type StockFilter, type StockFilters, type StockPage, type StockRow, type StockState,
} from "../domain/stock";
import type { Snapshot } from "../domain/types";
import { packDone, packPairs, pairRow, type PackAction, type PackState } from "../domain/packs";
import { landRun, useToast, type PackFlow } from "@naturecare/ui";
import { PackCard, PackSheet } from "./Packs";

const native = Platform.OS !== "web";
const NONE = "بدون تصنيف";
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");

// What the captain last chose survives a trip to another tab (design reference §6: filters are kept). The server
// check is remembered too, so an older server is asked once per account and app run.
const memory: { owner: string; category: string | null; grouped: boolean; collapsed: string[]; server: boolean | null } =
  { owner: "", category: null, grouped: false, collapsed: [], server: null };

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
    if (!motion) { v.setValue(1); return; }
    v.setValue(0);
    return landRun(Animated.timing(v, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: native }), () => v.setValue(1), 240);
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

function SearchBar({ value, onChange, onScan }: { value: string; onChange: (v: string) => void; onScan: () => void }) {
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
        paddingStart: 14,
        paddingEnd: 6,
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
        placeholder="ابحث بالاسم أو الباركود"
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
      <View style={{ width: 1, height: 26, backgroundColor: colors.border }} />
      <Tap accessibilityRole="button" accessibilityLabel="مسح باركود" testID="stock-scan" depth={0.92} onPress={onScan}
        style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
        <Icon name="scan" size={22} color={colors.action} />
      </Tap>
    </Animated.View>
  );
}

/** All / low / out (/ reserved) as one segmented control: the pill glides to the chosen state, each state has its colour dot and count. */
function StateTabs({ value, onChange, counts, reserved }: { value: StockFilter; onChange: (f: StockFilter) => void; counts: Record<StockFilter, number>; reserved: boolean }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [width, setWidth] = useState(0);
  const pos = useAnimatedValue(0);
  const items: { key: StockFilter; label: string; dot?: string }[] = [
    { key: "all", label: "الكل" },
    { key: "low", label: "منخفض", dot: colors.warning },
    { key: "out", label: "نفد", dot: colors.red },
    ...(reserved ? [{ key: "reserved" as const, label: "محجوز", dot: colors.accent }] : []),
  ];
  const index = Math.max(0, items.findIndex((i) => i.key === value));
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
          <Pressable key={i.key} accessibilityRole="radio" accessibilityLabel={`${i.label} ${counts[i.key]}`} accessibilityState={{ checked: on }} onPress={() => onChange(i.key)} style={[s.row, { flex: 1, minHeight: 46, justifyContent: "center", gap: items.length > 3 ? 5 : 7 }]}>
            {i.dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i.dot, opacity: counts[i.key] ? 1 : 0.35 }} /> : null}
            <Text numberOfLines={1} style={{ fontSize: 14, lineHeight: 22, fontWeight: "700", color: on ? colors.primary : colors.muted }}>{i.label}</Text>
            <Text style={{ fontSize: 13, lineHeight: 20, fontVariant: ["tabular-nums"], color: on ? colors.primary : colors.muted }}>{counts[i.key]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type Density = "comfortable" | "compact" | "dense";
const stateColor = (colors: ReturnType<typeof useTheme>["colors"], state: StockState) =>
  state === "out" ? colors.red : state === "low" ? colors.warning : colors.green;

const Row = memo(function Row({ item, low, levels, index, density, onOpen }: {
  item: StockRow;
  low: number;
  levels: boolean;
  index: number;
  density: Density;
  onOpen: (item: StockRow) => void;
}) {
  const { colors, s } = useTheme();
  const state = item.state;
  const c = stateColor(colors, state);
  const tile = density === "comfortable" ? 52 : density === "compact" ? 46 : 36;
  const name = item.name;
  return (
    <Stagger index={index} group="stock">
      <Tap
        accessibilityRole="button"
        accessibilityLabel={`${name}، متاح ${item.available}`}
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
              {levels && item.reserved > 0 ? (
                <View style={[s.row, { gap: 4, backgroundColor: colors.warningFill, borderRadius: 9, paddingHorizontal: 7 }]}>
                  <Text style={{ fontSize: 12, lineHeight: 20, color: colors.warning, fontWeight: "700" }}>محجوز {item.reserved}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {density !== "dense" ? <Fill ratio={item.available / Math.max(10, low * 3)} color={c} track={colors.soft} height={4} animate={index < 8} /> : null}
        </View>
        <View style={{ alignItems: "center", minWidth: 54, flexShrink: 0 }}>
          <RollingNumber value={item.available} format={(n) => String(n)} style={{ color: c, fontSize: 26, lineHeight: 32, fontWeight: "700", fontVariant: ["tabular-nums"] }} />
          <Text style={{ color: state === "ok" ? colors.muted : c, fontSize: 12, lineHeight: 18, fontWeight: state === "ok" ? "400" : "700" }}>{state === "out" ? "نفد" : state === "low" ? "منخفض" : levels ? "متاح" : "متوفر"}</Text>
        </View>
      </Tap>
    </Stagger>
  );
});

/** The rows that are coming, in the rows' own shape: picture tile, name and category, the bar and the number. */
function StockSkeleton({ count = 5, density, label = "جارٍ تحميل الجرد" }: { count?: number; density: Density; label?: string }) {
  const { s } = useTheme();
  const tile = density === "comfortable" ? 52 : density === "compact" ? 46 : 36;
  return (
    <View testID="stock-loading" accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} style={{ gap: 10 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[s.card, { flexDirection: "row-reverse", alignItems: "center", gap: 12, padding: density === "dense" ? 8 : 10, paddingEnd: 14 }]}>
          <SkeletonBlock width={tile} height={tile} radius={14} />
          <View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}>
            <SkeletonBlock width={i % 2 ? "58%" : "72%"} height={14} />
            {density !== "dense" ? <SkeletonBlock width="34%" height={11} /> : null}
            {density !== "dense" ? <SkeletonBlock width="100%" height={4} /> : null}
          </View>
          <View style={{ alignItems: "center", gap: 6, minWidth: 54 }}>
            <SkeletonBlock width={34} height={24} />
            <SkeletonBlock width={30} height={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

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

function Hint({ kind, onReset }: { kind: "none" | "match" | "low" | "out" | "reserved"; onReset?: () => void }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (motion) Animated.spring(v, { toValue: 1, useNativeDriver: native, speed: 12, bounciness: 10 }).start();
  }, [motion, v]);
  const good = kind === "low" || kind === "out" || kind === "reserved";
  const text = {
    none: ["لا يوجد جرد مسجّل", "عندما تستلم بضاعة تظهر هنا بكمياتها."],
    match: ["لا نتائج مطابقة", "جرّب اسماً أقصر أو امسح الفلاتر."],
    low: ["لا منتجات منخفضة", "كل منتجاتك فوق حدّ التنبيه."],
    out: ["لا منتجات نفدت", "كل منتج عندك متوفر."],
    reserved: ["لا شيء محجوز", "لا طلبات في التوصيل تحجز من مستودعك الآن."],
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

/** One strip under the controls: why the list is the saved one, and the way back to the live one. */
function SourceNotice({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const { colors, s } = useTheme();
  return (
    <View testID="stock-source-notice" accessibilityLiveRegion="polite"
      style={[s.row, { gap: 10, backgroundColor: colors.infoFill, borderRadius: 14, paddingVertical: 8, paddingStart: 12, paddingEnd: 8 }]}>
      <Icon name="inbox" size={18} color={colors.info} />
      <Text style={{ flex: 1, color: colors.info, fontSize: 13, lineHeight: 22 }}>{text}</Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" accessibilityLabel="إعادة الاتصال" hitSlop={8} onPress={onRetry} style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 6 }}>
          <Text style={{ color: colors.action, fontWeight: "700", fontSize: 13 }}>إعادة الاتصال</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ───────── Product movements ─────────
function MovementSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View testID="movements-loading" accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ تحميل حركة المنتج" accessibilityState={{ busy: true }} style={{ gap: 14 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12 }}>
          <SkeletonBlock width={38} height={38} radius={19} />
          <View style={{ flex: 1, gap: 7, alignItems: "flex-end" }}>
            <SkeletonBlock width={i % 2 ? "46%" : "60%"} height={13} />
            <SkeletonBlock width="38%" height={11} />
          </View>
          <SkeletonBlock width={42} height={20} />
        </View>
      ))}
    </View>
  );
}

function MovementRow({ m, index, group }: { m: MovementPage["rows"][number]; index: number; group: string }) {
  const { colors, s } = useTheme();
  const tone = movementTone(m);
  const ink = tone === "in" ? colors.green : tone === "out" ? colors.red : colors.muted;
  const fill = tone === "in" ? colors.successFill : tone === "out" ? colors.dangerFill : colors.soft;
  const ref = movementReference(m);
  const title = movementTitle(m);
  return (
    <Stagger index={index} group={group}>
      <View accessible accessibilityLabel={`${title}، ${signedQty(m.qty)}${ref ? "، " + ref : ""}، ${when(m.created_at)}`}
        style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: 12 }}>
        <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: fill, alignItems: "center", justifyContent: "center" }}>
          <Icon name={movementIcon(m)} size={18} color={ink} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
            <Text style={{ fontWeight: "700", fontSize: 15, lineHeight: 24 }}>{title}</Text>
            {ref ? (
              <View style={{ backgroundColor: colors.soft, borderRadius: 8, paddingHorizontal: 7 }}>
                <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 20, color: colors.primary, fontWeight: "700" }}>{ref}</Text>
              </View>
            ) : null}
          </View>
          <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 21 }}>
            {when(m.created_at)}{m.qty_before != null && m.qty_after != null ? `  ·  الرصيد ${m.qty_before} ← ${m.qty_after}` : ""}
          </Text>
          {movementNote(m) ? <Text numberOfLines={2} style={{ color: colors.muted, fontSize: 13, lineHeight: 21 }}>{movementNote(m)}</Text> : null}
        </View>
        <Text style={{ color: ink, fontWeight: "700", fontSize: 18, lineHeight: 30, fontVariant: ["tabular-nums"], writingDirection: "ltr" }}>{signedQty(m.qty)}</Text>
      </View>
    </Stagger>
  );
}

/** The product's movements in the captain's warehouse: newest first, 30 at a time, with the paper behind each. */
function Movements({ productId, live, readonly }: { productId: string; live: boolean; readonly: boolean }) {
  const { colors, s } = useTheme();
  const [state, setState] = useState<{ page?: MovementPage; rows: MovementPage["rows"]; loading: boolean; more: boolean; error: string; missing: boolean }>(
    { rows: [], loading: live, more: false, error: "", missing: false });
  const version = useRef(0);
  const load = useCallback(async (offset: number) => {
    const v = ++version.current;
    setState((x) => ({ ...x, loading: offset === 0, more: offset > 0, error: "" }));
    try {
      const page = await api.stockMovements(productId, offset);
      if (v !== version.current) return;
      if (!page) setState((x) => ({ ...x, loading: false, more: false, missing: true }));
      else setState((x) => ({ page, rows: offset ? [...x.rows, ...page.rows] : page.rows, loading: false, more: false, error: "", missing: false }));
    } catch (e) {
      if (v === version.current) setState((x) => ({ ...x, loading: false, more: false, error: message(e) }));
    }
  }, [productId]);
  useEffect(() => {
    if (live) void load(0);
    return () => { version.current++; };
  }, [live, load]);
  const total = state.page?.total ?? 0;
  const note = (icon: string, text: string, action?: React.ReactNode) => (
    <View style={[s.row, { gap: 10, backgroundColor: colors.soft, borderRadius: 14, padding: 12 }]}>
      <Icon name={icon} size={20} color={colors.muted} />
      <Text style={{ flex: 1, color: colors.muted, fontSize: 14 }}>{text}</Text>
      {action}
    </View>
  );
  return (
    <View testID="stock-movements" style={{ gap: 12 }}>
      <View style={[s.row, { gap: 8 }]}>
        <Icon name="swap" size={18} color={colors.primary} />
        <Text style={{ fontWeight: "700", fontSize: 16 }}>حركة المنتج</Text>
        {state.page ? <Text style={{ color: colors.muted, fontSize: 13, fontVariant: ["tabular-nums"] }}>{total}</Text> : null}
      </View>
      {!live ? note("inbox", readonly ? "اتصل بالإنترنت لعرض حركة هذا المنتج." : "سجل الحركة غير متاح بعد على الخادم.")
        : state.missing ? note("inbox", "سجل الحركة غير متاح بعد على الخادم.")
        : state.loading ? <MovementSkeleton />
        : state.error && !state.rows.length ? (
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 14 }}>{state.error}</Text>
            <Button label="إعادة المحاولة" icon="refresh" outline onPress={() => void load(0)} />
          </View>
        )
        : !state.rows.length ? note("box", "لا حركة مسجّلة لهذا المنتج في مستودعك بعد.")
        : (
          <View style={{ gap: 14 }}>
            {state.rows.map((m, i) => <MovementRow key={m.id} m={m} index={i} group={"movements:" + productId} />)}
            {state.more ? <MovementSkeleton count={2} /> : null}
            {state.error ? <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{state.error}</Text> : null}
            {!state.more && state.rows.length < total ? (
              <Button label={`عرض حركات أقدم (${total - state.rows.length})`} outline onPress={() => void load(state.rows.length)} />
            ) : null}
          </View>
        )}
    </View>
  );
}

function Detail({ item, low, levels, live, readonly, onClose, onRestock }: {
  item: StockRow;
  low: number;
  levels: boolean;
  live: boolean;
  readonly: boolean;
  onClose: () => void;
  onRestock?: () => void;
}) {
  const { colors, s } = useTheme();
  const { state, available: free, reserved: held, on_hand: onHand } = item;
  const c = stateColor(colors, state);
  const tiles: [string, number, string][] = levels
    ? [["المتاح", free, c], ["المحجوز", held, colors.warning], ["الموجود", onHand, colors.text]]
    : [["الموجود", onHand, colors.text]];
  return (
    <Sheet
      title={item.name}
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
            {item.image ? <Image source={{ uri: item.image }} style={{ width: 64, height: 64 }} resizeMode="cover" accessibilityIgnoresInvertColors /> : <Text style={{ color: c, fontWeight: "700", fontSize: 26 }}>{item.name.charAt(0)}</Text>}
          </View>
          <View style={{ flex: 1, gap: 6, alignItems: "flex-end" }}>
            {item.category ? <Text style={{ color: colors.muted }}>{item.category}</Text> : null}
            {item.barcode ? (
              <View style={[s.row, { gap: 6 }]}>
                <Icon name="scan" size={15} color={colors.muted} />
                <Text style={{ color: colors.muted, fontSize: 13, fontVariant: ["tabular-nums"] }}>{item.barcode}</Text>
              </View>
            ) : null}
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
        <View style={{ height: 1, backgroundColor: colors.border }} />
        <Movements productId={item.product_id} live={live} readonly={readonly} />
      </View>
    </Sheet>
  );
}

// ───────── Where the rows come from ─────────
type Source = "probe" | "server" | "local";
/** `key`: the filters the rows were read for; until a new filter's page arrives the rows are narrowed to it. */
type Loaded = { page: StockPage; rows: StockRow[]; key: string };

/**
 * The server when it can answer, the saved snapshot otherwise. Filters reload page one (the search waits for a pause
 * in typing); "more" appends the next page; the header's refresh reloads from page one.
 */
function useStock(data: Snapshot, readonly: boolean, filters: StockFilters, shown: number) {
  const low = Number(data.settings.low_stock || 3);
  const [source, setSource] = useState<Source>(readonly || memory.server === false ? "local" : "probe");
  const [loaded, setLoaded] = useState<Loaded>();
  const [busy, setBusy] = useState<"" | "first" | "more">("");
  // Counts the pages read from the server: what an action answered holds until the next one arrives.
  const [pages, setPages] = useState(0);
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState("");
  const version = useRef(0);
  const key = JSON.stringify(filters);
  const fetchPage = useCallback(async (offset: number) => {
    const v = ++version.current;
    setBusy(offset ? "more" : "first");
    setError("");
    try {
      const page = await api.stockPage(filters, offset);
      if (v !== version.current) return;
      if (!page) {
        memory.server = false;
        setSource("local");
        setLoaded(undefined);
      } else {
        memory.server = true;
        setSource("server");
        setFallback("");
        setLoaded((old) => ({ page, rows: offset && old ? [...old.rows, ...page.rows] : page.rows, key }));
        setPages((n) => n + 1);
      }
    } catch (e) {
      if (v !== version.current) return;
      // Without the server the captain keeps his saved stock to read; on a later page, the rows already shown stay.
      if (offset) setError(message(e));
      else if (e instanceof NetworkError || !loaded) {
        setSource("local");
        setLoaded(undefined);
        setFallback(message(e));
      } else setError(message(e));
    } finally {
      if (v === version.current) setBusy("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // Going offline switches to the saved list at once; coming back asks the server again.
  useEffect(() => {
    if (readonly) {
      version.current++;
      return;
    }
    if (memory.server === false) return;
    const t = setTimeout(() => void fetchPage(0), filters.search ? 320 : 0);
    return () => clearTimeout(t);
  }, [readonly, fetchPage, filters.search]);
  // The header's refresh (a new snapshot) reloads the first page too.
  const stamp = useRef(data.savedAt);
  useEffect(() => {
    if (stamp.current === data.savedAt) return;
    stamp.current = data.savedAt;
    if (!readonly && memory.server !== false) queueMicrotask(() => void fetchPage(0));
  }, [data.savedAt, readonly, fetchPage]);
  // Offline is the saved list whatever the server said before.
  const effective: Source = readonly ? "local" : source;
  const local = useMemo(() => (effective === "local" ? localStockPage(data.stock, low, filters, 0, shown) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effective, data.stock, low, key, shown]);
  const retry = () => { memory.server = null; setFallback(""); setSource("probe"); void fetchPage(0); };
  // After opening or assembling boxes: page one again, so every row shows the server's numbers.
  const reload = () => { if (effective === "server") void fetchPage(0); };
  if (local) {
    return {
      source: effective, page: local, rows: local.rows, low, levels: data.stock.some((i) => i.reserved !== undefined),
      loading: false, refreshing: false, more: false, error: "", fallback, readonly,
      loadMore: () => {}, retry, reload, stamp: pages, hasMore: local.total > local.rows.length,
    };
  }
  return {
    source: effective, page: loaded?.page, rows: !loaded ? [] : loaded.key === key ? loaded.rows : narrowRows(loaded.rows, filters),
    low: loaded?.page.low ?? low, levels: true,
    loading: !loaded, refreshing: !!loaded && (busy === "first" || loaded.key !== key), more: busy === "more", error, fallback, readonly,
    loadMore: () => { if (!busy && loaded) void fetchPage(loaded.rows.length); },
    retry, reload, stamp: pages, hasMore: !!loaded && loaded.page.total > loaded.rows.length,
  };
}

export function StockScreen({ data, header, refresh, readonly = false, initialFilter = "all", onRestock }: {
  data: Snapshot;
  header?: React.ReactNode;
  refresh?: Refresh;
  /** Offline: the saved list only, nothing asked of the server. */
  readonly?: boolean;
  /** Where the screen opens; the home stock alert opens it on what ran out or ran low. */
  initialFilter?: StockFilter;
  /** Takes the captain to the product invoices, where he adds what he received. */
  onRestock?: () => void;
}) {
  const { colors, s } = useTheme();
  const { prefs } = React.useContext(UiContext);
  const tick = useHaptic();
  if (memory.owner !== data.owner) Object.assign(memory, { owner: data.owner, category: null, grouped: false, collapsed: [], server: null });
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState<StockFilter>(initialFilter),
    [category, setCategory] = useState<string | null>(memory.category),
    [grouped, setGrouped] = useState(memory.grouped),
    [collapsed, setCollapsed] = useState<string[]>(memory.collapsed),
    [shown, setShown] = useState(STOCK_PAGE),
    [open, setOpen] = useState<StockRow | null>(null),
    [scanning, setScanning] = useState(false),
    // Boxes and sachets: the action sheet, the server's answer until the page is read again, the last action played.
    [packSheet, setPackSheet] = useState<{ pack: PackState; action: PackAction } | null>(null),
    [packAnswered, setPackAnswered] = useState<{ stamp: number; map: Record<string, PackState> }>({ stamp: -1, map: {} }),
    [packFlows, setPackFlows] = useState<Record<string, PackFlow>>({}),
    catScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const toast = useToast();
  const needle = q.trim();
  // A remembered category the current list does not have is ignored by the server and by the snapshot alike.
  const filters = useMemo<StockFilters>(() => ({ search: needle || undefined, category: category || undefined, state: filter, grouped: grouped && !category }),
    [needle, category, filter, grouped]);
  const stock = useStock(data, readonly, filters, shown);
  const page = stock.page;
  // A page read again carries the server's numbers: the answers kept since the action give way to it.
  const packAnswers = packAnswered.stamp === stock.stamp ? packAnswered.map : {};
  const packDoneFor = (before: PackState, action: PackAction) => (after: PackState, boxes: number) => {
    const key = before.sachet.id;
    setPackSheet(null);
    setPackAnswered((all) => ({ stamp: stock.stamp, map: { ...(all.stamp === stock.stamp ? all.map : {}), [key]: after } }));
    setPackFlows((all) => ({ ...all, [key]: { action, key: Date.now() } }));
    toast.show({ title: action === "open" ? "تم التفكيك" : "تم التجميع", message: packDone(after, action, boxes), meaning: "done" });
    stock.reload();
  };
  const categories = useMemo(() => {
    const list = page?.categories ?? [];
    return list.length > 1 || (list.length === 1 && list[0].name) ? list : [];
  }, [page?.categories]);
  const warehouseTotal = categories.length ? categories.reduce((n, c) => n + c.total, 0) : (page?.categories ?? []).reduce((n, c) => n + c.total, 0);
  // A remembered category the list no longer has (another account, another source) is ignored, not shown empty.
  const activeCategory = category && page && !page.categories.some((c) => categoryKey(c) === category) ? null : category;
  const useGroups = grouped && !activeCategory;
  const counts = page?.counts ?? { all: 0, low: 0, out: 0, reserved: 0 };
  const filtering = filter !== "all" || !!activeCategory || !!needle;
  const reset = () => {
    memory.category = null;
    setQ("");
    setFilter("all");
    setCategory(null);
    setShown(STOCK_PAGE);
  };
  const pick = (f: () => void) => {
    tick();
    f();
    setShown(STOCK_PAGE);
  };
  const toggleGroup = (name: string) => {
    const next = collapsed.includes(name) ? collapsed.filter((n) => n !== name) : [...collapsed, name];
    memory.collapsed = next;
    setCollapsed(next);
  };
  const onOpen = useCallback((i: StockRow) => setOpen(i), []);
  // A scanned or typed barcode opens the product it belongs to, or says why it is not here.
  const onCode = useCallback(async (code: string): Promise<ScanOutcome> => {
    const local = () => localStockPage(data.stock, stock.low, { barcode: code }, 0, 1);
    let found: StockPage | undefined;
    if (stock.source === "local") found = local();
    else {
      try { found = await api.stockPage({ barcode: code }, 0); }
      catch (e) { if (e instanceof NetworkError) found = local(); else throw e; }
      found ??= local();
    }
    const row = found.rows[0];
    if (row) {
      setScanning(false);
      setOpen(row);
      return { kind: "close" };
    }
    if (found.match) return { kind: "missing", title: `«${found.match.name}» ليس في مستودعك`, detail: "المنتج في الكتالوج، لكن لا كمية منه عندك." };
    return { kind: "missing", title: "لا منتج بهذا الباركود", detail: "تأكد من الرقم، أو اطلب من الإدارة تسجيل الباركود على المنتج." };
  }, [data.stock, stock.low, stock.source]);
  const density = prefs.cardDensity;
  const rows: React.ReactNode[] = [];
  let lastGroup: string | null = null;
  let n = 0;
  const groups = page?.groups ?? [];
  // A box and its sachets are one card, where the first of the two stood (docs/packs.ar.md).
  for (const item of packPairs(stock.rows)) {
    const i = item.kind === "row" ? item.row : (item.box ?? item.sachet)!;
    const g = i.category_id ?? "none";
    if (useGroups && g !== lastGroup) {
      lastGroup = g;
      const info = groups.find((x) => categoryKey(x) === g);
      rows.push(<GroupHeader key={"g:" + g} title={i.category || NONE} total={info?.total ?? 0} attention={info?.attention ?? 0} open={!collapsed.includes(g)} onToggle={() => toggleGroup(g)} />);
    }
    if (useGroups && collapsed.includes(g)) continue;
    if (item.kind === "row") {
      rows.push(<Row key={i.product_id} item={i} low={stock.low} levels={stock.levels} index={n++} density={density} onOpen={onOpen} />);
      continue;
    }
    const pack = packAnswers[item.key] ?? item.pack;
    rows.push(<PackCard key={"pack:" + item.key} pack={pack} index={n++} flow={packFlows[item.key]} readonly={readonly || stock.source !== "server"}
      onSide={(which) => { tick(); setOpen(packAnswers[item.key] ? pairRow(pack, which, stock.low) : item[which] ?? pairRow(pack, which, stock.low)); }}
      onAction={(action) => { tick(); setPackSheet({ pack, action }); }} />);
  }
  const chipStyle = (on: boolean) => [s.chip, { minHeight: 48, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: on ? colors.action : colors.card, borderColor: on ? colors.action : colors.border }];
  const total = page?.total ?? 0;
  const loadMore = () => {
    if (stock.source === "local") setShown(shown + STOCK_PAGE);
    else stock.loadMore();
  };
  return (
    <>
    <Pull refresh={refresh}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {header}
        <SearchBar value={q} onChange={(v) => pick(() => setQ(v))} onScan={() => { tick(); setScanning(true); }} />
        <StateTabs value={filter} onChange={(f) => pick(() => setFilter(f))} counts={counts} reserved={stock.levels} />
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
              const k = c ? categoryKey(c) : null;
              const on = activeCategory === k;
              const count = c ? c.total : warehouseTotal;
              const label = c ? c.name || NONE : "كل التصنيفات";
              return (
                <Tap key={k || "all"} accessibilityRole="radio" accessibilityLabel={`${label} ${count}`} accessibilityState={{ checked: on }} onPress={() => pick(() => { memory.category = k; setCategory(k); })} style={[...chipStyle(on), s.row, { gap: 6 }]}>
                  <Text style={{ color: on ? "#fff" : colors.text, fontSize: 14 }}>{label}</Text>
                  <Text style={{ color: on ? "#fff" : colors.muted, fontSize: 12, fontVariant: ["tabular-nums"] }}>{count}</Text>
                </Tap>
              );
            })}
          </ScrollView>
        ) : null}
        {stock.source === "local" && (readonly || stock.fallback) ? (
          <SourceNotice text={readonly ? "بلا اتصال: تعرض آخر جرد محفوظ للقراءة فقط." : "تعذّر الوصول إلى الخادم؛ تعرض آخر جرد محفوظ."} onRetry={readonly ? undefined : stock.retry} />
        ) : null}
        {stock.loading ? (
          <StockSkeleton density={density} />
        ) : stock.rows.length ? (
          <>
            <View style={[s.row, { justifyContent: "space-between", minHeight: 28 }]}>
              <Text testID="stock-count" style={{ color: colors.muted, fontSize: 13 }}>{total > stock.rows.length ? `عرض ${stock.rows.length} من ${total} منتج` : `${total} منتج`}</Text>
              {filtering ? (
                <Pressable accessibilityRole="button" accessibilityLabel="مسح الفلاتر" hitSlop={10} onPress={() => pick(reset)}>
                  <Text style={{ color: colors.action, fontSize: 13, fontWeight: "700" }}>مسح الفلاتر</Text>
                </Pressable>
              ) : null}
            </View>
            <SwapIn identity={`${filter}|${activeCategory}|${useGroups}`}>
              {/* While a new filter loads, the current rows stay readable and dim instead of flashing to a skeleton. */}
              <View style={{ gap: 10, opacity: stock.refreshing ? 0.55 : 1 }} accessibilityState={{ busy: stock.refreshing }}>{rows}</View>
            </SwapIn>
            {stock.more ? <StockSkeleton count={2} density={density} label="جارٍ تحميل المزيد" /> : null}
            {stock.error ? (
              <View style={[s.row, { gap: 8 }]}>
                <Text accessibilityRole="alert" style={{ flex: 1, color: colors.red, fontSize: 13 }}>{stock.error}</Text>
                <Button label="إعادة المحاولة" icon="refresh" outline onPress={loadMore} />
              </View>
            ) : null}
            {stock.hasMore && !stock.more && !stock.error ? <Button label={`عرض المزيد (${total - stock.rows.length})`} outline onPress={loadMore} /> : null}
          </>
        ) : stock.refreshing || stock.source === "probe" ? (
          <StockSkeleton count={3} density={density} />
        ) : (
          <Hint kind={!warehouseTotal ? "none" : needle || activeCategory ? "match" : filter === "all" ? "match" : filter} onReset={warehouseTotal && filtering ? reset : undefined} />
        )}
      </ScrollView>
    </Pull>
      {open ? <Detail item={open} low={stock.low} levels={stock.levels} live={stock.source === "server" && !readonly} readonly={readonly} onClose={() => setOpen(null)} onRestock={onRestock} /> : null}
      {packSheet ? <PackSheet pack={packSheet.pack} action={packSheet.action} onClose={() => setPackSheet(null)} onDone={packDoneFor(packSheet.pack, packSheet.action)} /> : null}
      {scanning ? (
        <BarcodeScanner title="البحث بالباركود" hint="امسح باركود المنتج لتفتح بطاقته وحركته." onCode={onCode} onClose={() => setScanning(false)} />
      ) : null}
    </>
  );
}
