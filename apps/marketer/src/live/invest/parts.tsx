// Shared pieces of the investment screens: money as text, the page frame, pressable cards, figure tiles, the loading
// and failure states, the amount field and the receipt paper. Layout is right-to-left by hand, colours come from the
// active theme only, and every amount shown here is a server value passed in by its screen.
import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import Svg, { Path, Rect } from "react-native-svg";
import { ChevronLeft, CloudOff, RefreshCw, TriangleAlert, type LucideIcon } from "lucide-react-native";
import { BalanceShift, KeyboardRoom, RefreshControl, SkeletonBlock, StateGlyph, StatePanel } from "@naturecare/ui";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { BrandLoading } from "../../design/BrandLoading";
import { SuccessCheck } from "../../design/SuccessCheck";
import { formatAmount, formatDate, keepUnit } from "../../design/format";
import { timing, useReducedMotionSetting } from "../../design/motion";
import { themedStyles, useCorners, usePalette, useTextScale } from "../../design/Theme";
import { shadow, space, tabular, touch } from "../../design/tokens";
import { FlashList } from "@shopify/flash-list";
import { listCell } from "../web/ListCell";
import { useFeedback } from "../../design/Feedback";
import { Photo, safeUrl } from "../parts";
import { amountTyping, formatAmountText, rawAmountText } from "../screens/wallet/amountInput";
import { absentNote, lostReplyNote, oldDraftNote, uncheckableNote } from "./rules";
import { MASK } from "./view";
import { WebRefreshBar } from "../storefront/WebRefresh";

export const rtl = { flexDirection: "row-reverse", alignItems: "center" } as const;
export { tabular } from "../../design/tokens";
/** A figure kept on one line by shrinking it, on the phones only: react-native-web ignores adjustsFontSizeToFit and would
 *  cut the figure with an ellipsis, so on the web it wraps instead. */
export const shrinkToFit = Platform.OS === "web" ? {} : { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.75 } as const;

/** An amount with the server's currency label, figure and unit kept on one line; «••••» while amounts are hidden. */
export const money = (amount: number | null | undefined, currency: string, hidden = false) =>
  hidden ? MASK : amount == null || !Number.isFinite(Number(amount)) ? "—" : `${formatAmount(Number(amount))} ${currency}`;
/** For screen readers: «المبلغ مخفي» instead of the dots. */
export const spokenMoney = (amount: number | null | undefined, currency: string, hidden = false) => (hidden ? "المبلغ مخفي" : money(amount, currency));
export const when = (iso: string | null | undefined) => (iso ? formatDate(iso) : "—");
export { keepUnit };

/** A fixed type size, following the app's text-size setting like every `Txt` role does. */
export function useSize() {
  const scale = useTextScale();
  return (points: number) => Math.round(points * scale);
}

// ---- Page -------------------------------------------------------------------------------------------------------
/** A screen of the section: its scrolling content, an optional action bar at the foot, pull to refresh. */
/** What a gallery screen asks of its page: the part she sees, measured on the screen, and a scroll by an amount. */
export type PageScroller = { viewport: (done: (view: { top: number; height: number }) => void) => void; scrollBy: (dy: number) => void };

export function Page({ children, footer, refreshing = false, onRefresh, testID, scrollRef, contentStyle, scrollerRef }: {
  children: React.ReactNode; footer?: React.ReactNode; refreshing?: boolean; onRefresh?: () => void; testID?: string;
  scrollRef?: React.ComponentProps<typeof ScrollView>["ref"]; contentStyle?: StyleProp<ViewStyle>;
  /** Filled while the page is shown (a list bringing a row into view). Not with `scrollRef`. */
  scrollerRef?: React.RefObject<PageScroller | null>;
}) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const own = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const smooth = useRef(!reduced);
  useEffect(() => { smooth.current = !reduced; });
  useEffect(() => {
    if (!scrollerRef) return;
    scrollerRef.current = {
      viewport: (done) => {
        const page = own.current;
        if (!page) { done({ top: 0, height: 0 }); return; }
        page.measureInWindow((_x, y, _w, height) => done({ top: y, height }));
      },
      scrollBy: (dy) => own.current?.scrollTo({ y: Math.max(0, offset.current + dy), animated: smooth.current }),
    };
    return () => { scrollerRef.current = null; };
  }, [scrollerRef]);
  return (
    // The web: the footer rides on the on-screen keyboard and the focused field stays in view (KeyboardRoom).
    <KeyboardRoom reveal style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined} testID={testID}>
      <ScrollView ref={scrollerRef ? own : (scrollRef as React.Ref<React.ComponentRef<typeof ScrollView>>)} style={styles.flex} contentContainerStyle={[styles.page, contentStyle]} keyboardShouldPersistTaps="handled"
        onScroll={scrollerRef ? (e) => { offset.current = e.nativeEvent.contentOffset.y; } : undefined} scrollEventThrottle={scrollerRef ? 32 : undefined}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.brand} /> : undefined}>
        {onRefresh && <WebRefreshBar refreshing={refreshing} onRefresh={onRefresh} />}
        {children}
      </ScrollView>
      {!!footer && <View style={styles.footer}>{footer}</View>}
    </KeyboardRoom>
  );
}

/** A long list of the section (the statement, deposits, participations): the same frame as Page (pull to refresh, the
 *  web's refresh button, a foot bar that rides on the keyboard), but its rows are recycled (FlashList) instead of all
 *  drawn, and the next page is asked for as she nears the end. `more` stays under the rows as the visible fallback and
 *  the retry when a page fails. Each row brings its own top spacing. */
export function ListPage<T>({ data, renderItem, keyExtractor, getItemType, extraData, header, empty, more, footer, refreshing = false, onRefresh, onEndReached, testID }: {
  data: readonly T[]; renderItem: (item: T) => React.ReactElement | null; keyExtractor: (item: T) => string; getItemType?: (item: T) => string;
  /** What the rows read besides their item (the currency, hidden amounts): the rows are drawn again when it changes. */
  extraData?: unknown;
  header?: React.ReactNode; empty?: React.ReactElement | null; more?: React.ReactNode; footer?: React.ReactNode;
  refreshing?: boolean; onRefresh?: () => void; onEndReached?: () => void; testID?: string;
}) {
  const color = usePalette();
  const styles = useStyles();
  return (
    <KeyboardRoom reveal style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined} testID={testID}>
      <FlashList data={data} CellRendererComponent={listCell} keyExtractor={keyExtractor} getItemType={getItemType} extraData={extraData} renderItem={({ item }) => renderItem(item)}
        style={styles.flex} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={<View style={styles.listHead}>{onRefresh && <WebRefreshBar refreshing={refreshing} onRefresh={onRefresh} />}{header}</View>}
        ListEmptyComponent={empty} ListFooterComponent={more ? <View style={styles.listFoot}>{more}</View> : null}
        onEndReached={onEndReached} onEndReachedThreshold={0.6}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.brand} /> : undefined} />
      {!!footer && <View style={styles.footer}>{footer}</View>}
    </KeyboardRoom>
  );
}

export function SectionTitle({ title, note, action }: { title: string; note?: string; action?: React.ReactNode }) {
  return (
    <View style={[rtl, { gap: space.sm, alignItems: "flex-end" }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt kind="heading" accessibilityRole="header">{title}</Txt>
        {!!note && <Txt kind="caption" tone="soft">{note}</Txt>}
      </View>
      {action}
    </View>
  );
}

// ---- Press feedback: one family for every tappable card ------------------------------------------------------------
/** A card that answers the finger (0.97 on press-in, back on release) and commits on release. */
export function PressCard({ children, onPress, label, hint, disabled = false, style, testID, selected }: {
  children: React.ReactNode; onPress: () => void; label: string; hint?: string; disabled?: boolean; style?: StyleProp<ViewStyle>; testID?: string; selected?: boolean;
}) {
  const feedback = useFeedback();
  const styles = useStyles();
  const scale = useSharedValue(1);
  const press = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View style={press}>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled, selected }} disabled={disabled}
        onPressIn={() => scale.set(timing(0.97, 100))} onPressOut={() => scale.set(timing(1, 140))} pressRetentionOffset={12}
        onPress={() => { feedback(); onPress(); }} style={[styles.card, disabled && { opacity: 0.55 }, style]}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

/** A row that leads somewhere: an icon tile, a title with a line under it, an optional trailing node, the way forward. */
export function EntryRow({ icon: Icon, title, body, trailing, onPress, testID, disabled, hint }: {
  icon: LucideIcon; title: string; body?: string; trailing?: React.ReactNode; onPress: () => void; testID?: string; disabled?: boolean; hint?: string;
}) {
  const color = usePalette();
  const corners = useCorners();
  return (
    <PressCard onPress={onPress} label={[title, body].filter(Boolean).join("، ")} hint={hint} testID={testID} disabled={disabled}>
      <View style={[rtl, { gap: space.md }]}>
        <View style={{ width: 44, height: 44, borderRadius: corners.md, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" }}>
          <Icon size={22} color={color.brand} strokeWidth={1.8} aria-hidden />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Txt style={{ fontFamily: "ArabicBold" }}>{title}</Txt>
          {!!body && <Txt kind="caption" tone="soft">{body}</Txt>}
        </View>
        {trailing}
        <ChevronLeft size={20} color={color.inkFaint} aria-hidden />
      </View>
    </PressCard>
  );
}

// ---- Figures ----------------------------------------------------------------------------------------------------
/** One figure of the wallet's details: its own tile, its own label and what it is. Never drawn as cash to spend. */
export function FigureTile({ icon: Icon, label, value, note, tone = "plain", testID, spoken }: {
  icon: LucideIcon; label: string; value: string; note: string; tone?: "plain" | "gold" | "success"; testID?: string; spoken?: string;
}) {
  const size = useSize();
  const color = usePalette();
  const styles = useStyles();
  // Larger text: each tile takes the whole row, so the figure keeps its size and its line.
  const wide = useTextScale() > 1.05;
  const ink = tone === "gold" ? color.goldInk : tone === "success" ? color.success : color.brand;
  const soft = tone === "gold" ? color.goldSoft : tone === "success" ? color.successSoft : color.brandSoft;
  return (
    <View testID={testID} accessible accessibilityLabel={`${label}: ${spoken ?? value}. ${note}`} style={[styles.tile, wide && styles.tileWide]}>
      <View style={[rtl, { gap: space.sm }]}>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: soft, alignItems: "center", justifyContent: "center" }}>
          <Icon size={16} color={ink} strokeWidth={2} aria-hidden />
        </View>
        <Txt kind="small" tone="soft" style={{ flex: 1 }} numberOfLines={2}>{label}</Txt>
      </View>
      <Txt style={[{ fontFamily: "ArabicBold", fontSize: size(17), lineHeight: size(26) }, tabular]} {...shrinkToFit}>{value}</Txt>
      <Txt kind="caption" tone="faint">{note}</Txt>
    </View>
  );
}

/** A label and its value inside a card; the value keeps its line and wraps under the label when the screen is narrow.
 *  The value can be long-pressed and copied (an amount, an account name, a reference); the label never. */
export function Line({ label, value, strong = false, tone = "ink", ltr = false, testID, note, selectable = true }: {
  label: string; value: string; strong?: boolean; tone?: "ink" | "success" | "danger" | "gold" | "soft" | "warning"; ltr?: boolean; testID?: string; note?: string;
  /** Off only for a Line inside something pressable (a long press there must not select text on the web). */
  selectable?: boolean;
}) {
  const size = useSize();
  return (
    <View testID={testID} accessible accessibilityLabel={`${label}: ${value}${note ? "، " + note : ""}`} style={{ gap: 1 }}>
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", columnGap: space.md, rowGap: 0 }}>
        <Txt kind="small" tone="soft" style={{ flexShrink: 1 }}>{label}</Txt>
        <Txt selectable={selectable} tone={tone === "ink" ? "ink" : tone} style={[strong && { fontFamily: "ArabicBold", fontSize: size(18) }, tabular, { textAlign: "left", writingDirection: ltr ? "ltr" : "rtl", flexShrink: 1 }]}>{value}</Txt>
      </View>
      {!!note && <Txt kind="caption" tone="faint">{note}</Txt>}
    </View>
  );
}

/** A balance before and after an operation, as the server previewed it. What the balance cannot cover is said in
 * words (how much is missing), never drawn as a negative balance. */
export function Shift({ testID, label, before, after, currency, hidden, tone }: {
  testID?: string; label: string; before: number; after: number; currency: string; hidden: boolean; tone?: "plain" | "down" | "up";
}) {
  if (after < 0) return <Line testID={testID} label={label} tone="warning" value={hidden ? "لا يكفي" : `لا يكفي، ينقصكِ ${money(-after, currency)}`} note={`المتاح ${money(before, currency, hidden)}`} />;
  return <BalanceShift stacked testID={testID} label={label} before={money(before, currency, hidden)} after={money(after, currency, hidden)} tone={tone} />;
}

export function Divider({ dashed = false }: { dashed?: boolean }) {
  const color = usePalette();
  return <View style={{ borderTopWidth: 1, borderStyle: dashed ? "dashed" : "solid", borderColor: dashed ? color.lineStrong : color.line }} />;
}

/** A plain surface for grouped content (not pressable). */
export function Panel({ children, style, testID, tone = "plain" }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string; tone?: "plain" | "soft" | "gold" }) {
  const color = usePalette();
  const styles = useStyles();
  return <View testID={testID} style={[styles.panel, tone === "soft" && { backgroundColor: color.surfaceAlt, borderColor: color.surfaceAlt }, tone === "gold" && { backgroundColor: color.goldSoft, borderColor: color.goldSoft }, style]}>{children}</View>;
}

/** A calm line of terms or context with a small mark: never a warning colour, never a promise. */
export function TermLine({ text, tone = "neutral", testID }: { text: string; tone?: "neutral" | "gold"; testID?: string }) {
  const color = usePalette();
  return (
    <View testID={testID} style={{ flexDirection: "row-reverse", gap: space.sm, alignItems: "flex-start" }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 9, backgroundColor: tone === "gold" ? color.gold : color.lineStrong }} />
      <Txt kind="small" tone="soft" style={{ flex: 1 }}>{text}</Txt>
    </View>
  );
}

// ---- Product thumbnail ---------------------------------------------------------------------------------------------
/** The product's picture, or NatureCare's own box-and-leaf when it has none. */
export function Thumb({ uri, name, size = 64 }: { uri: string | null | undefined; name: string; size?: number }) {
  const color = usePalette();
  const corners = useCorners();
  if (safeUrl(uri)) return <View style={{ width: size, height: size }}><Photo uri={uri} label={`صورة ${name}`} height={size} fit="cover" /></View>;
  return (
    <View accessible={false} style={{ width: size, height: size, borderRadius: corners.md, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" }}>
      <ProductMark size={size * 0.6} />
    </View>
  );
}

/** NatureCare's box-and-leaf: a product without a picture (a thumbnail, a gallery card). */
export function ProductMark({ size }: { size: number }) {
  const color = usePalette();
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <Rect x={10} y={18} width={28} height={24} rx={5} fill={color.goldSoft} stroke={color.gold} strokeWidth={1.8} />
      <Path d="M10 26 H38" stroke={color.gold} strokeWidth={1.8} />
      <Path d="M24 18 C24 10 29 6 35 5 C35 12 31 17 24 18 Z" fill={color.brand} />
      <Path d="M24 18 C23 13 20 10 15 9 C15 14 19 17 24 18 Z" fill={color.success} opacity={0.85} />
    </Svg>
  );
}

// ---- Loading, failure, refresh -----------------------------------------------------------------------------------
/** Rows shaped like the list that is loading: an icon tile, two lines, an amount. */
export function RowsSkeleton({ count = 4, testID = "invest-skeleton" }: { count?: number; testID?: string }) {
  const styles = useStyles();
  return (
    <View testID={testID} accessible accessibilityLabel="جارٍ التحميل" accessibilityState={{ busy: true }} style={{ gap: space.md }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.panel, rtl, { gap: space.md }]}>
          <SkeletonBlock width={44} height={44} radius={12} />
          <View style={{ flex: 1, gap: 8 }}><SkeletonBlock width="62%" height={14} /><SkeletonBlock width="40%" height={11} /></View>
          <SkeletonBlock width={70} height={16} />
        </View>
      ))}
    </View>
  );
}
/** A detail screen while it loads: a heading block, then rows of label and value. */
export function DetailSkeleton({ rows = 5 }: { rows?: number }) {
  const styles = useStyles();
  return (
    <View testID="invest-skeleton" accessible accessibilityLabel="جارٍ التحميل" accessibilityState={{ busy: true }} style={{ gap: space.md }}>
      <View style={[styles.panel, { gap: 10, alignItems: "center" }]}><SkeletonBlock width={56} height={56} radius={28} /><SkeletonBlock width="50%" height={16} /><SkeletonBlock width="34%" height={12} /></View>
      <View style={[styles.panel, { gap: 14 }]}>
        {Array.from({ length: rows }, (_, i) => <View key={i} style={[rtl, { justifyContent: "space-between" }]}><SkeletonBlock width="34%" height={12} /><SkeletonBlock width="28%" height={14} /></View>)}
      </View>
    </View>
  );
}

/** The first read failed: what happened in plain words, and one way out. Offline has its own picture and words. */
export function LoadProblem({ message, connection, onRetry, busy = false, testID = "invest-problem" }: { message: string; connection: boolean; onRetry: () => void; busy?: boolean; testID?: string }) {
  const color = usePalette();
  return (
    <StatePanel testID={testID} tone={connection ? "neutral" : "problem"}
      icon={connection ? <CloudOff size={28} color={color.brand} strokeWidth={1.8} /> : <TriangleAlert size={28} color={color.danger} strokeWidth={1.8} />}
      title={connection ? "لا يوجد اتصال الآن" : "تعذّر التحميل"}
      body={connection ? "لم نتمكن من الوصول إلى الخادم. تحققي من الإنترنت ثم أعيدي المحاولة؛ لا يُعرض أي رقم غير مؤكد." : message}
      action={<Button small variant="secondary" icon={RefreshCw} title="إعادة المحاولة" loading={busy} onPress={onRetry} />} />
  );
}
/** A refresh failed while content is on screen: the content stays, marked as possibly not current. */
export function StaleNote({ message, onRetry }: { message?: string; onRetry: () => void }) {
  return <Banner tone="warning" message={`${message || "تعذّر التحديث."} المعروض آخر ما وصل، وقد لا يكون محدّثاً.`} action={{ title: "إعادة المحاولة", onPress: onRetry }} />;
}
/** General waiting with the NatureCare mark (a receipt opening, a pending operation being checked): no long entrance. */
export function Waiting({ label }: { label: string }) {
  return <View style={{ paddingVertical: space.xxl, alignItems: "center" }}><BrandLoading compact label={label} size={44} /></View>;
}

// ---- Amount field ------------------------------------------------------------------------------------------------
type InputNode = { setSelection?: (start: number, end: number) => void; setSelectionRange?: (start: number, end: number) => void };
/** The amount as she types it, grouped by thousands with the currency at the box's end; the form keeps the plain figure. */
export function AmountInput({ raw, onRaw, label, currency, error, hint, editable = true, onSubmit, inputRef, testID }: {
  raw: string; onRaw: (raw: string) => void; label: string; currency: string; error?: string; hint?: string; editable?: boolean; onSubmit?: () => void;
  inputRef?: React.RefObject<React.ComponentRef<typeof TextInput> | null>; testID?: string;
}) {
  const textScale = useTextScale();
  const own = useRef<React.ComponentRef<typeof TextInput>>(null);
  const ref = inputRef ?? own;
  const [shown, setShown] = useState(() => ({ text: formatAmountText(rawAmountText(raw)), caret: null as number | null }));
  if (rawAmountText(shown.text) !== rawAmountText(raw)) setShown({ text: formatAmountText(rawAmountText(raw)), caret: null });
  useEffect(() => {
    if (shown.caret == null) return;
    const node = ref.current as unknown as InputNode | null;
    if (node?.setSelection) node.setSelection(shown.caret, shown.caret);
    else node?.setSelectionRange?.(shown.caret, shown.caret);
  }, [shown, ref]);
  return <Field testID={testID} label={label} ltr suffix={currency} value={shown.text} keyboardType="decimal-pad" inputMode="decimal" inputRef={ref}
    onChangeText={(next) => { const typed = amountTyping(shown.text, next); setShown({ text: typed.text, caret: typed.caret }); onRaw(typed.raw); }}
    returnKeyType="done" submitBehavior="submit" onSubmitEditing={onSubmit} maxLength={20} editable={editable} placeholder="0"
    style={{ fontSize: Math.round(26 * textScale), fontWeight: "700", textAlign: "right" }} error={error} hint={hint} />;
}

/** The slide control's label: the full sentence where it fits, the short one on a narrow screen or at a larger text
 * size, where the long sentence would run under the control's hint arrows. */
export function useSlideLabel(full: string, short = "اسحبي للتأكيد") {
  const { width } = useWindowDimensions();
  const scale = useTextScale();
  return width < 380 || scale > 1.05 ? short : full;
}

// ---- Receipt -----------------------------------------------------------------------------------------------------
/**
 * The paper of a confirmed operation: its mark, title and reference, then its lines. `fresh` (the server has just
 * confirmed it in this visit) draws the check once while the screen rises; a receipt reopened from a list is simply
 * there, with a still mark. Nothing is celebrated twice, and the paper has no entrance of its own.
 */
export function ReceiptPaper({ fresh, title, reference, status, children, testID, mark = "done" }: {
  fresh: boolean; title: string; reference: string; status?: React.ReactNode; children: React.ReactNode; testID?: string; mark?: "done" | "attention" | "info";
}) {
  const size = useSize();
  const styles = useStyles();
  const body = (
    <>
      <View style={{ alignItems: "center", gap: space.xs }}>
        {fresh && mark === "done" ? <SuccessCheck size={44} /> : <StateGlyph meaning={mark} size={44} play={false} />}
        <Txt kind="heading" accessibilityRole="header" style={{ textAlign: "center" }}>{title}</Txt>
        <Txt selectable tone="brand" style={{ fontFamily: "ArabicBold", fontSize: size(18), writingDirection: "ltr", textAlign: "center", letterSpacing: 0.4 }} accessibilityLabel={`المرجع ${reference}`}>{reference}</Txt>
        {status}
      </View>
      <View style={styles.perforation} />
      {children}
    </>
  );
  // One entrance only: the screen's own rise carries the paper in, and the check draws itself once on a fresh receipt.
  return <View testID={testID} style={styles.paper}>{body}</View>;
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: space.lg, paddingBottom: space.xxl, gap: space.md },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, gap: space.sm, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  // Continuous corners (iOS's squircle, like the kit's cards); Android and the web draw them round as before.
  card: { backgroundColor: color.surface, borderRadius: corners.lg, borderCurve: "continuous", borderWidth: 1, borderColor: color.line, padding: space.lg, minHeight: touch, ...shadow.card },
  panel: { backgroundColor: color.surface, borderRadius: corners.lg, borderCurve: "continuous", borderWidth: 1, borderColor: color.line, padding: space.lg, gap: space.md },
  tile: { flexBasis: "47%", flexGrow: 1, minWidth: 140, backgroundColor: color.surface, borderRadius: corners.md, borderCurve: "continuous", borderWidth: 1, borderColor: color.line, padding: space.md, gap: 4 },
  tileWide: { flexBasis: "100%" },
  paper: { backgroundColor: color.surface, padding: space.xl, gap: space.md, borderWidth: 1, borderColor: color.lineStrong, borderRadius: corners.lg, borderCurve: "continuous", overflow: "hidden" },
  list: { padding: space.lg, paddingBottom: space.xxl },
  listHead: { gap: space.md },
  listFoot: { gap: space.md, paddingTop: space.md },
  perforation: { borderTopWidth: 1, borderStyle: "dashed", borderColor: color.lineStrong, marginVertical: space.xs },
}));

// ---- A write whose answer never arrived ---------------------------------------------------------------------------
export type PendingState = { busy: boolean; error: string; step: "check" | "ask" | null; absent: boolean; old: boolean };
/**
 * The pending operation, said plainly. First only a read-only check by its own number is offered (nothing is sent).
 * If the server has it, the screen shows its result; if not (or when no such read exists) she is asked explicitly
 * «نفّذيها الآن / لا أريدها»: an old money operation never leaves the phone again without that choice.
 */
export function PendingPanel({ title, children, state, onCheck, onRun, onDrop, testID = "invest-pending-write" }: {
  title: string; children: React.ReactNode; state: PendingState; onCheck: () => void; onRun: () => void; onDrop: () => void; testID?: string;
}) {
  const styles = useStyles();
  const asking = state.step === "ask";
  return (
    <View testID={testID} style={{ gap: space.md }}>
      <Banner tone={state.absent ? "info" : "warning"} animate={false} message={state.absent ? absentNote : asking ? uncheckableNote : lostReplyNote} />
      <View style={styles.panel}>
        <Txt kind="heading" accessibilityRole="header">{title}</Txt>
        {children}
        <Divider dashed />
        {state.old && <TermLine testID="invest-pending-old" text={oldDraftNote} />}
        <TermLine text={state.absent ? "إن اخترتِ «لا أريدها» فلن يُرسل شيء." : "إن اخترتِ «لا أريدها» وكانت العملية قد وصلت الخادم، فستظهر في سجلّكِ كما هي."} />
      </View>
      {!!state.error && <Banner tone="danger" message={state.error} />}
      {asking
        ? <Button title="نفّذيها الآن" loading={state.busy} onPress={onRun} />
        : <Button title="التحقق من العملية" loading={state.busy} onPress={onCheck} />}
      <Button variant="ghost" title="لا أريدها" disabled={state.busy} onPress={onDrop} />
    </View>
  );
}

// ---- Busy without a known length ------------------------------------------------------------------------------------
/** A thin bar at the foot of a row that is really busy (an upload in flight): a segment sweeping across, with no
 * percentage, because none is known. It exists only while the work runs; reduced motion draws it still. */
export function BusyBar() {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  return (
    <View pointerEvents="none" accessible={false} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: color.line, overflow: "hidden" }}>
      <Animated.View style={[{ position: "absolute", top: 0, bottom: 0, width: "40%", backgroundColor: color.brand },
        reduced ? { left: "30%", opacity: 0.6 } : { left: 0, ...sweep }]} />
    </View>
  );
}
const sweep = {
  animationName: { from: { transform: [{ translateX: "250%" }] }, to: { transform: [{ translateX: "-100%" }] } },
  animationDuration: 1400, animationIterationCount: "infinite", animationTimingFunction: "ease-in-out",
} as const;
