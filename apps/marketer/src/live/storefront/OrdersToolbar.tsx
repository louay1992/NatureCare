// «طلباتي»: the compact top section (owner's request, 6 December 2026: the search, the filters, «العملاء» and «طلباتي من
// رصيدي» took a third of the screen). Two pieces:
//   - OrdersToolbar, fixed above the status rail: one row with the search field (its lens, the hint that fits, the ×) and
//     two round buttons, the filters (with the count of filters on) and «العملاء». It mirrors the catalogue's toolbar.
//   - OrdersSummary, at the top of the list (it scrolls away with it): one line with the sort, which opens the sheet,
//     and the way to «طلباتي من رصيدي». The count lives on the status chips; «آخر تحديث» closes the list (online).
//   - RailFilters: the active filters as chips that remove themselves (FilterChips), inside the status rail right after
//     the chosen status.
// Motion map: the lens answers the field's focus and the × erases (the animated icon style); the filters glyph tunes its
// sliders when filters change and the count pops (CountBadge); the sort pulses once when it changes (ValuePulse); the
// chips arrive (FilterChips). Presses dim to 74% and settle in 120ms. All of it stops with reduced motion.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { ArrowDownUp, ChevronLeft, Search, SlidersHorizontal, UsersRound, WalletCards, type LucideIcon } from "lucide-react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { CountBadge, FilterChips, type FilterChipItem } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { font, radius, space, touch } from "../../design/tokens";
import { themedStyles, usePalette, useTextScale } from "../../design/Theme";
import { ValuePulse } from "../../design/ValuePulse";
import { BrandIcon, useIconStyle } from "../../design/icons";
import { IconButton, SearchClear, rtlRow } from "./controls";
import { filtersLabel, ordersCount, searchPlaceholder, sortLabel } from "./orderToolbar";
import { orderSortLabels, type OrderSort } from "./orderHistory";

export function OrdersToolbar({ query, setQuery, active, choosing, applied, openFilters, openCustomers, visit }: {
  query: string;
  setQuery: (value: string) => void;
  /** How many filters are on (the sort is not one). */
  active: number;
  /** The filters sheet is open. */
  choosing: boolean;
  /** Counts the times filters were applied from the sheet (the filters glyph tunes once the sheet has gone). */
  applied: number;
  openFilters: () => void;
  openCustomers: () => void;
  /** The orders tab's visit, for the icons' entrance. */
  visit?: string;
}) {
  const color = usePalette();
  const styles = useStyles();
  const scale = useTextScale();
  const animated = useIconStyle() === "animated";
  const [focusCount, setFocusCount] = useState(0);
  const [width, setWidth] = useState(0);
  // The box shows the focus (a 2-point brand edge) instead of the field's own outline inside it.
  const [focused, setFocused] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <View style={styles.toolbar}>
      <Pressable accessible={false} onPress={() => input.current?.focus()} style={[styles.searchBox, focused && styles.searchFocused]}>
        <BrandIcon name="search" classic={{ draw: () => <Search size={20} color={color.inkSoft} /> }} size={20} color={color.inkSoft} focus={focusCount} visit={visit} />
        <TextInput ref={input} accessibilityLabel="بحث" placeholder={searchPlaceholder(width, scale)} value={query} onChangeText={setQuery} returnKeyType="search"
          onLayout={(event) => { const next = Math.round(event.nativeEvent.layout.width); setWidth((current) => (current === next ? current : next)); }}
          onFocus={() => { setFocused(true); if (animated) setFocusCount((count) => count + 1); }} onBlur={() => setFocused(false)} autoCorrect={false}
          placeholderTextColor={color.inkFaint} style={[styles.searchInput, { fontSize: Math.round(15 * scale) }]} maxLength={80} />
        {/* A fixed slot: the × appearing never changes the field's height. */}
        <View style={styles.clear}><SearchClear query={query} clear={() => setQuery("")} /></View>
      </Pressable>
      <View>
        <IconButton icon={SlidersHorizontal} label={filtersLabel(active)} selected={active > 0} onPress={openFilters}
          brand={{ name: "filters", size: 20, color: active > 0 ? color.brand : color.ink, halo: active > 0 ? color.brandSoft : color.surface, active, open: choosing, applied }} />
        <CountBadge count={active} testID="orders-filter-count" style={styles.badge} />
      </View>
      <IconButton icon={UsersRound} label="العملاء" onPress={openCustomers}
        brand={{ name: "customers", size: 20, color: color.ink, visit }} />
    </View>
  );
}

export function OrdersSummary({ sort, openSort, openWalletOrders, compact, offline }: {
  sort: OrderSort;
  openSort: () => void;
  openWalletOrders?: () => void;
  /** A narrow window (or the larger text): «من رصيدي» stands for «طلباتي من رصيدي», which it keeps as its name. */
  compact: boolean;
  /** «نسخة محفوظة على الهاتف · آخر تحديث …» while offline (the online «آخر تحديث» closes the list instead). */
  offline?: React.ReactNode;
}) {
  const color = usePalette();
  const styles = useStyles();
  return (
    <View style={styles.summary}>
      {/* One row: the sort (it opens the sheet) at the start in a quiet ink, the way to her own purchases at the end, the
          row's one brand link (a chevron, no fill) so it never reads as a filter. The counts live on the status chips above. */}
      <View style={styles.summaryRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={sortLabel(sort)} onPress={openSort} hitSlop={{ top: 2, bottom: 2 }}
          style={({ pressed }) => [styles.sort, pressed && styles.pressed]}>
          <SortTurn sort={sort}><ArrowDownUp size={15} color={color.brand} strokeWidth={2} /></SortTurn>
          <ValuePulse value={sort}>
            <Txt kind="small" tone="soft" style={styles.bold} numberOfLines={1}>{orderSortLabels[sort]}</Txt>
          </ValuePulse>
        </Pressable>
        {openWalletOrders && (
          <Pressable accessibilityRole="button" accessibilityLabel="طلباتي من رصيدي" onPress={openWalletOrders} hitSlop={{ top: 2, bottom: 2 }}
            style={({ pressed }) => [styles.wallet, pressed && styles.pressed]}>
            <WalletCards size={16} color={color.brand} strokeWidth={1.9} />
            <Txt kind="small" tone="brand" style={styles.bold} numberOfLines={1}>{compact ? "من رصيدي" : "طلباتي من رصيدي"}</Txt>
            <ChevronLeft size={16} color={color.brand} strokeWidth={2} />
          </Pressable>
        )}
      </View>
      {offline}
    </View>
  );
}

const settle = Easing.bezier(0.16, 1, 0.3, 1);

/** The sort glyph turns half a turn when the order changes (280ms, ease.out): the list was just re-sorted. Still with
 *  reduced motion. */
function SortTurn({ sort, children }: { sort: OrderSort; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const turn = useSharedValue(0);
  const shown = useRef(sort);
  useEffect(() => {
    if (shown.current === sort) return;
    shown.current = sort;
    if (reduced) return;
    turn.set(withTiming(turn.get() + 180, { duration: 280, easing: settle }));
  }, [sort, reduced, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** One status in the rail: its icon, its name and its count in a small pill. A status with no order recedes (soft ink,
 *  a bare digit beside its name, no pill) without leaving the rail. The name screen readers hear
 *  is unchanged: «تم التسليم (3)». */
export function StatusPill({ title, count, Icon, selected, onPress }: {
  title: string; count: number; Icon?: LucideIcon; selected: boolean; onPress: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const empty = count === 0 && !selected;
  const ink = selected ? color.onBrand : empty ? color.inkFaint : color.brand;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title} (${count})`} accessibilityState={{ selected }} onPress={onPress}
      style={({ pressed }) => [styles.status, selected && styles.statusSelected, pressed && styles.pressed]}>
      {Icon && <Icon size={15} color={ink} strokeWidth={selected ? 2.2 : 1.9} />}
      <Txt kind="small" style={[styles.statusTitle, { color: selected ? color.onBrand : empty ? color.inkSoft : color.brand }, selected && styles.bold]}
        numberOfLines={1}>{title}</Txt>
      <View style={[styles.count, selected ? styles.countSelected : empty ? styles.countEmpty : styles.countIdle]}>
        <Txt kind="caption" style={[styles.countText, { color: selected ? color.brand : empty ? color.inkFaint : color.brand }]}>{count}</Txt>
      </View>
    </Pressable>
  );
}

/** A hairline under the toolbar and the rail once the list slides beneath them (fades in 180ms; at once with reduced
 *  motion), so the fixed part reads as a bar only when it needs to. */
export function ScrollEdge({ raised }: { raised: boolean }) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const shown = useSharedValue(raised ? 1 : 0);
  useEffect(() => { shown.set(reduced ? (raised ? 1 : 0) : withTiming(raised ? 1 : 0, { duration: 180 })); }, [raised, reduced, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return <Animated.View pointerEvents="none" style={[styles.edge, style]} />;
}

/** Tells a screen reader how many orders a new search, filter or status leaves (the count is no longer a visible line
 *  of its own): once typing pauses, never on the first render. iOS hears an announcement; Android and the web read a
 *  polite live region that sighted users never see. */
export function ResultsAnnouncer({ count, view }: { count: number; view: string }) {
  const [said, setSaid] = useState("");
  const first = useRef(view);
  useEffect(() => {
    if (view === first.current) return;
    first.current = "";
    const timer = setTimeout(() => {
      const text = ordersCount(count);
      if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(text);
      else setSaid(text);
    }, 600);
    return () => clearTimeout(timer);
  }, [count, view]);
  if (Platform.OS === "ios") return null;
  return <Txt kind="caption" testID="orders-results-status" accessibilityLiveRegion="polite" aria-live="polite" style={hidden}>{said}</Txt>;
}

const hidden = { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" } as const;

/** The active filters inside the status rail, between dividers: after the chosen status, before the others. */
export function RailFilters({ chips, removeChip, clearChips }: { chips: FilterChipItem[]; removeChip: (key: string) => void; clearChips: () => void }) {
  const styles = useStyles();
  if (!chips.length) return null;
  return (
    <>
      <View style={styles.divider} />
      <FilterChips items={chips} onRemove={removeChip} onClearAll={clearChips} inline testID="orders-active-filters" />
      <View style={styles.divider} />
    </>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  toolbar: { ...rtlRow, gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.sm },
  searchBox: { ...rtlRow, flex: 1, minWidth: 0, height: touch, borderRadius: radius.md, borderColor: color.fieldLine, borderWidth: 1,
    backgroundColor: color.surface, paddingRight: space.md, gap: space.sm },
  // Focus: the edge thickens inward (padding gives back the extra point), so nothing in the row moves.
  searchFocused: { borderColor: color.brand, borderWidth: 2, paddingRight: space.md - 1 },
  searchInput: { minWidth: 0, minHeight: touch - 4, flex: 1, fontFamily: font.regular, color: color.ink, textAlign: "right",
    writingDirection: "rtl", paddingHorizontal: space.xs, paddingVertical: 0, outlineWidth: 0, outlineStyle: "solid" },
  // The count sits on the button's upper left corner (RTL: away from the field).
  badge: { top: 2, left: 0 },
  summary: { paddingTop: 2, paddingBottom: space.xs, gap: 2 },
  summaryRow: { ...rtlRow, justifyContent: "space-between", gap: space.sm, minHeight: touch - 4 },
  sort: { ...rtlRow, gap: 6, minHeight: touch - 4, flexShrink: 1, minWidth: 0 },
  wallet: { ...rtlRow, gap: 4, minHeight: touch - 4, flexShrink: 0, paddingRight: space.sm },
  divider: { width: 1, alignSelf: "stretch", marginVertical: space.sm, backgroundColor: color.lineStrong },
  clear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  status: { ...rtlRow, minHeight: touch, gap: 6, paddingRight: 14, paddingLeft: 8, borderRadius: radius.pill,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  statusSelected: { backgroundColor: color.brand, borderColor: color.brand },
  statusTitle: { flexShrink: 1 },
  count: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  countIdle: { backgroundColor: color.brandSoft },
  countSelected: { backgroundColor: color.surface },
  // No pill for zero: the digit hugs its name, so a quiet status takes no more room than it needs.
  countEmpty: { backgroundColor: "transparent", minWidth: 0, paddingHorizontal: 0, marginLeft: 6 },
  countText: { fontFamily: font.bold, fontVariant: ["tabular-nums"], lineHeight: 18 },
  edge: { position: "absolute", left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth * 2, backgroundColor: color.lineStrong },
  pressed: { opacity: 0.74, transform: [{ scale: 0.98 }] },
  bold: { fontFamily: font.bold },
}));
