// «أعد الطلب» (docs/customer-app-plan.ar.md §5.1, phase 4; acceptance A25): one of her orders at today's prices, before
// anything is created. Each line then and now, its move told in words beside its icon (never colour alone); what cannot
// come and why, apart and never dropped quietly; where it goes (she may choose another area, priced again in place); the
// totals then and now; and two ways on: «تأكيد الطلب بأسعار اليوم» (the existing confirmation, with these lines and this
// very quote) and «تعديل السلة» (today's lines into her cart). Nothing is written until she confirms there.
// Motion: the lines rise in once, a short stagger from the reading edge (duration.enter, ease.out, 45 ms apart, the first
// six only); a new area dims what she reads (1 → 0.6, duration.feedback, ease.inOut) until its answer lands, and the
// total settles once (the kit's OfferPrice). Reduced motion: nothing rises; the dim is a 120 ms fade.
import React, { useEffect, useMemo, useState } from "react";
import { Animated, Platform, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowDown, ArrowUp, Ban, Equal, Gift, Info, LogIn, MapPin, CirclePause, SearchX, ShoppingBag, ShoppingCart, Store, WifiOff } from "lucide-react-native";
import { Landing } from "@naturecare/ui/src/Landing";
import { OfferPrice } from "@naturecare/ui/src/OfferPrice";
import { PlacePicker } from "@naturecare/ui/src/PlacePicker";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";
import { StateGlyph } from "@naturecare/ui/src/StateGlyph";
import { StatePanel } from "@naturecare/ui/src/StatePanel";
import { meaningColors, useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { readPlaces, type Places } from "../account";
import { arDigits, money, piecesText } from "../format";
import { PageHeader, tabular } from "../orderParts";
import { changeLook, differenceWords, headline, missingWords, piecesAt, placeNotes, totalRows, type ReorderAnswer, type ReorderArea,
  type ReorderLine, type ReorderOk } from "../reorder";
import type { Placed, ReorderState } from "../useReorder";
import { Column, Picture, PrimaryButton, T, rtlRow } from "../ui";
import { useRepeatSelection } from "../useRepeatSelection";
import { RepeatLine } from "./RepeatLine";
import { placeWords } from "./CheckoutScreen";

const WIDE = 900;
const RISE = 6;

export function ReorderScreen({ state, retry, chooseArea, back, signIn, openOrders, openOrder, shop, confirm, toCart, placed }: {
  state: ReorderState; retry: () => void; chooseArea: (area: string) => void; back: () => void; signIn: () => void;
  openOrders: () => void; openOrder: (id: string) => void; shop: (code: string | null) => void;
  confirm: (answer: ReorderOk) => void; toCart: (code: string, answer: ReorderOk) => void;
  /** The order this comparison already gave on this device (Back from «استلمنا طلبك»), said before a second one. */
  placed: Placed | null;
}) {
  const theme = useUITheme();
  const frame = (child: React.ReactNode, testID: string) => (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }} testID="reorder">
      <Column style={{ maxWidth: 640, gap: 16 }}>
        <PageHeader title="أعد الطلب" subtitle="بأسعار اليوم، قبل أن يُسجَّل أي طلب" back={back} backLabel="رجوع" testID="reorder" />
        <View testID={testID}>{child}</View>
      </Column>
    </ScrollView>
  );
  if (state.phase === "loading") return <ReorderSkeleton slow={state.slow} back={back} />;
  if (state.phase === "signedOut") return frame(
    <StatePanel icon={<LogIn size={28} color={theme.brand} />} title="ادخل لتعيد هذا الطلب" body="الطلب محفوظ في حساب صاحبه. ادخل برقم موبايلك، ونسعّره لك هنا."
      action={<PrimaryButton label="الدخول برقم الموبايل" onPress={signIn} testID="reorder-sign-in" />} />, "reorder-signed-out");
  if (state.phase === "failed") return frame(
    <StatePanel tone="problem" title={state.kind === "offline" ? "لا اتصال بالإنترنت" : "تعذّر تسعير الطلب"} body={state.message}
      // Wifi-off says the connection, and only the connection: anything else is the kit's problem glyph.
      icon={state.kind === "offline" ? <View testID="reorder-offline-icon"><WifiOff size={28} color={theme.danger} /></View>
        : <View testID="reorder-problem-icon"><StateGlyph meaning="problem" size={30} /></View>}
      action={<PrimaryButton label="حاول مجدداً" onPress={retry} testID="reorder-retry" />} />, "reorder-failed");
  const a = state.answer;
  switch (a.status) {
    case "not_found": return frame(
      <StatePanel icon={<SearchX size={28} color={theme.brand} />} title="هذا الطلب غير موجود" body="تحقّق من الرابط كما وصلك. طلباتك كلها في «طلباتي»."
        action={<PrimaryButton tone="soft" label="طلباتي" onPress={openOrders} testID="reorder-not-found-orders" />} />, "reorder-not-found");
    case "not_linked": return frame(
      <StatePanel icon={<Store size={28} color={theme.brand} />} title="حسابك لا يتابع معرضاً الآن"
        body="افتح رابط المعرض الذي تطلب منه، ثم أعد الطلب من «طلباتي»."
        action={<PrimaryButton tone="soft" label="طلباتي" onPress={openOrders} testID="reorder-not-linked-orders" />} />, "reorder-not-linked");
    case "paused": case "closed": return frame(
      <StatePanel tone="gold" icon={<CirclePause size={28} color={theme.goldInk} />}
        title={a.status === "paused" ? `${a.store.name ?? "المعرض"} متوقف مؤقتاً` : `${a.store.name ?? "المعرض"} لا يستقبل طلبات`}
        body="لا يستقبل طلبات جديدة الآن، فلم نسعّر طلبك. طلبك السابق باقٍ في «طلباتي»، وأعد المحاولة لاحقاً."
        action={<PrimaryButton tone="soft" label="رجوع إلى الطلب" onPress={back} testID="reorder-paused-back" />} />, `reorder-${a.status}`);
    case "intake_paused": return frame(
      <StatePanel tone="gold" icon={<CirclePause size={28} color={theme.goldInk} />} title="الطلبات الجديدة متوقفة مؤقتاً"
        body={`لا نستقبل طلبات جديدة${a.area.now ? ` في ${a.area.now.name}` : ""} الآن، فلم نسعّر طلبك. تتبّع طلباتك وتسليمها والإرجاع تعمل كالمعتاد، وأعد المحاولة لاحقاً.`}
        action={<PrimaryButton tone="soft" label="رجوع إلى الطلب" onPress={back} testID="reorder-intake-back" />} />, "reorder-intake-paused");
    case "nothing": return frame(<Nothing answer={a} shop={() => shop(a.store.code)} />, "reorder-nothing");
    case "area_unserved": return frame(
      <View style={{ gap: 16 }}>
        <StatePanel tone="gold" icon={<MapPin size={28} color={theme.goldInk} />} title={`لا يصل التوصيل إلى ${a.area.now?.name ?? "هذه المنطقة"} الآن`}
          body="اختر منطقة أخرى، ونسعّر طلبك لها." />
        <AreaCard code={a.store.code} area={a.area} chooseArea={chooseArea} pricing={state.pricing} />
        {!!state.error && <Note tone="problem" text={state.error} />}
      </View>, "reorder-area-unserved");
    case "needs_order_profit": return frame(
      <StatePanel tone="gold" icon={<Info size={28} color={theme.goldInk} />} title="يحتاج هذا الطلب تعديلاً قبل تأكيده"
        body={`عرض المعرض على هذه المنتجات يحتاج منتجات أكثر. افتح المعرض وعدّل السلة.${a.missing.length ? ` وبعضها غير متاح الآن: ${a.missing.map((l) => l.name ?? "منتج").join("، ")}.` : ""}`}
        action={<PrimaryButton tone="soft" label={a.store.name ? `تسوّق من ${a.store.name}` : "افتح المعرض"} onPress={() => shop(a.store.code)} testID="reorder-profit-shop" />} />,
      "reorder-needs-profit");
    default: return <Comparison key={a.store.code + "|" + a.area.now?.id} answer={a} pricing={state.pricing} error={state.error} back={back} chooseArea={chooseArea} confirm={confirm} toCart={toCart}
      placed={placed} openOrder={openOrder} />;
  }
}

function Comparison({ answer, pricing, error, back, chooseArea, confirm, toCart, placed, openOrder }: {
  answer: ReorderOk; pricing: boolean; error: string | null; back: () => void; chooseArea: (area: string) => void;
  confirm: (answer: ReorderOk) => void; toCart: (code: string, answer: ReorderOk) => void; placed: Placed | null; openOrder: (id: string) => void;
}) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const reduced = useReduceMotion();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const [bar, setBar] = useState(150);
  const [dim] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const run = Animated.timing(dim, { toValue: pricing ? 0.6 : 1, duration: reduced ? duration.press : duration.feedback, easing: ease.inOut, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [pricing, reduced, dim]);
  const lines = answer.lines.filter((l) => l.change !== "missing");
  const selection = useRepeatSelection(answer, pricing);
  const selected = selection.answer;
  const gifts = selected?.quote.lines.filter((l) => l.free) ?? [];
  const blocked = pricing || !!error || !selected?.request?.items?.length || !answer.store.code;
  const notes = placeNotes(answer);
  const no = arDigits(String(answer.order.order_no));
  const code = answer.store.code;
  const placedNo = placed ? arDigits(String(placed.order_no)) : null;
  const actions = (
    <View style={{ gap: 8 }}>
      {!!error && <Note tone="problem" text={error} />}
      {selection.changed && <View accessibilityLiveRegion="polite">
        <T size={14} color={selection.error ? theme.danger : theme.ink} center testID="repeat-summary">
          {selection.error || (selection.busy ? "نحدّث السعر والعروض…" : `${piecesText(selection.pieces)} · ${money(selected!.totals.now_total)} مع التوصيل`)}
        </T>
      </View>}
      {/* While a new area is priced the buttons wait, and say why. */}
      {pricing && <View style={[rtlRow, { gap: 8, justifyContent: "center" }]} accessibilityLiveRegion="polite" testID="reorder-pricing">
        <StateGlyph meaning="info" size={16} play={false} /><T size={13} color={theme.inkSoft}>نسعّر طلبك بأسعار اليوم للمنطقة التي اخترتها…</T>
      </View>}
      {placed && <PrimaryButton label={`افتح طلبك الجديد رقم ${placedNo}`} onPress={() => openOrder(placed.id)} testID="reorder-placed-open" />}
      <PrimaryButton label={placed ? "اطلبه مرة أخرى بأسعار اليوم" : "تأكيد الطلب بأسعار اليوم"} onPress={() => { if (selected) confirm(selected); }} disabled={blocked}
        tone={placed ? "soft" : "brand"} testID="reorder-confirm"
        hint={selected ? `يفتح تأكيد الطلب بإجمالي ${money(selected.totals.now_total)}، ولا يُسجَّل شيء قبل أن تؤكد هناك` : "بانتظار اختيار المنتجات وتسعيرها"} />
      {!!code && <PrimaryButton tone="soft" label={selection.changed ? "أضف المحدّد إلى السلة" : "تعديل السلة"} onPress={() => { if (selected) toCart(code, selected); }} disabled={blocked} testID="reorder-cart"
        icon={<ShoppingCart size={18} color={theme.brand} />} hint="يضع منتجات اليوم في سلتك لتعدّلها قبل الطلب" />}
    </View>
  );
  const done = placed && (
    <View style={[rtlRow, { gap: 10, alignItems: "flex-start", backgroundColor: theme.successSoft, borderRadius: theme.radius.lg, padding: 14 }]}
      accessibilityLiveRegion="polite" testID="reorder-placed">
      <StateGlyph meaning="done" size={22} play={false} />
      <T size={14} color={theme.success} style={{ flex: 1 }}>أكّدتَ إعادة هذا الطلب، وهو طلبك رقم {placedNo}. لا حاجة لتأكيده مرة ثانية.</T>
    </View>
  );
  const list = (
    <Card title="المنتجات" testID="reorder-lines">
      <T size={14} color={theme.inkSoft} testID="reorder-headline">{selection.changed ? "نراجع العروض والتوصيل حسب اختيارك. لن يُسجَّل طلب قبل أن تؤكد." : headline(answer)}</T>
      {selection.changed && <PrimaryButton tone="soft" label="استعادة الكميات المقترحة" onPress={selection.reset} testID="repeat-reset" />}
      {selection.error && selection.pieces > 0 && <PrimaryButton tone="soft" label="إعادة التسعير" onPress={selection.retry} testID="repeat-retry" />}
      <View style={{ gap: 14 }}>
        {lines.map((l, i) => <Rise key={`${l.product_id}:${l.option_id ?? ""}`} index={i}>{Platform.OS === "web" ? <RepeatLine line={l} plan={selection.line(l)} frozen={pricing || !answer.request?.items?.length} /> : <LineRow line={l} />}</Rise>)}
      </View>
      {gifts.length > 0 && <View style={{ gap: 6 }} testID="reorder-gifts">
        {gifts.map((g, i) => (
          <View key={`${g.product_id}-${i}`} style={[rtlRow, { gap: 6, alignItems: "flex-start" }]}>
            <Gift size={16} color={theme.success} />
            <T size={13} color={theme.success} style={{ flex: 1 }}>هدية بعروض اليوم: {g.name} × {arDigits(String(g.qty))}</T>
          </View>
        ))}
      </View>}
    </Card>
  );
  const missing = answer.missing.length > 0 && (
    <Card title="لن يدخل الطلب الجديد" testID="reorder-missing">
      <T size={13} color={theme.inkSoft}>هذه لم تُضف ولم تُستبدل بغيرها، ولا تدخل إجمالي اليوم.</T>
      <View style={{ gap: 14 }}>
        {answer.missing.map((l, i) => <Rise key={`${l.product_id}:${l.option_id ?? ""}`} index={lines.length + i}>{Platform.OS === "web" ? <RepeatLine line={l} plan={selection.line(l)} /> : <LineRow line={l} />}</Rise>)}
      </View>
    </Card>
  );
  const place = <AreaCard code={code} area={answer.area} chooseArea={chooseArea} pricing={pricing} notes={notes} />;
  const totals = selected ? <Totals answer={selected} changed={selection.changed} /> : null;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: wide ? 32 : bar + 16 }} testID="reorder">
        <Column style={{ maxWidth: wide ? 1080 : 640, gap: 16 }}>
          <PageHeader title="أعد الطلب" subtitle={`طلبك رقم ${no} بأسعار اليوم${answer.store.name ? `، من ${answer.store.name}` : ""}`} back={back}
            backLabel="رجوع إلى الطلب" testID="reorder" />
          {done}
          <Animated.View style={{ opacity: dim }} accessibilityState={{ busy: pricing }} aria-busy={pricing}>
            {wide ? (
              <View style={[rtlRow, { gap: 20, alignItems: "flex-start" }]}>
                <View style={{ flex: 6, gap: 16, minWidth: 0 }}>{list}{missing}</View>
                <View style={{ flex: 5, gap: 16, minWidth: 0 }}>{totals}{place}{actions}</View>
              </View>
            ) : <View style={{ gap: 16 }}>{list}{missing}{place}{totals}</View>}
          </Animated.View>
        </Column>
      </ScrollView>
      {/* The two ways on, within thumb reach on a phone; beside the totals on a wide screen. */}
      {!wide && <View onLayout={(e) => setBar(e.nativeEvent.layout.height)} style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: theme.surface,
        borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 12, paddingBottom: 12 + insets.bottom }}>
        <Column style={{ maxWidth: 640 }}>{actions}</Column>
      </View>}
    </View>
  );
}

/** One line then and now: its picture, name and pieces; then its price before and today, and the move in words. */
function LineRow({ line }: { line: ReorderLine }) {
  const theme = useUITheme();
  if (Platform.OS === "web") return <RepeatLine line={line} />;
  const look = changeLook(line);
  const gone = line.change === "missing";
  const moved = line.change === "up" || line.change === "down";
  const spoken = [line.name, piecesText(line.qty), `كان ${money(line.then_line_total)}`,
    gone ? missingWords(line) : `اليوم ${money(line.now_line_total ?? 0)}`, gone ? null : look.label].filter(Boolean).join("، ");
  return (
    <View style={[rtlRow, { gap: 10, alignItems: "flex-start" }]} testID={`reorder-line-${line.option_id ?? line.product_id}`} accessible accessibilityLabel={spoken}>
      <View style={{ opacity: gone ? 0.55 : 1 }}><Picture uri={line.image} style={{ width: 52, height: 52, borderRadius: theme.radius.sm }} /></View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <T size={14} bold color={gone ? theme.inkSoft : theme.ink}>{line.name ?? "منتج"}</T>
        <View style={[rtlRow, { gap: 6, flexWrap: "wrap" }]}>
          <T size={13} color={theme.inkSoft} style={[tabular, moved ? { textDecorationLine: "line-through" } : null]}>
            {gone || moved ? "كان " : ""}{piecesAt(line.qty, line.then_unit_price)}
          </T>
          {moved && <T size={13} bold style={tabular}>← اليوم {piecesAt(line.qty, line.now_unit_price ?? 0)}</T>}
        </View>
        <Change look={look} />
      </View>
      <View style={{ alignItems: "flex-end", gap: 2 }}>
        {gone ? <T size={13} color={theme.inkSoft}>—</T> : <T size={14} bold style={tabular}>{money(line.now_line_total ?? 0)}</T>}
        {moved && <T size={12} color={theme.inkSoft} style={[tabular, { textDecorationLine: "line-through" }]}>{money(line.then_line_total)}</T>}
      </View>
    </View>
  );
}

const CHANGE_ICONS = { up: ArrowUp, down: ArrowDown, same: Equal, missing: Ban } as const;

/** A move in its meaning's soft colour: the icon and the words together. */
function Change({ look }: { look: ReturnType<typeof changeLook> }) {
  const theme = useUITheme();
  const c = meaningColors(theme, look.meaning);
  const Icon = CHANGE_ICONS[look.icon];
  return (
    <View style={[rtlRow, { alignSelf: "flex-end", gap: 4, backgroundColor: c.fill, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }]}>
      <Icon size={14} color={c.ink} />
      <T size={12} bold color={c.ink}>{look.label}</T>
    </View>
  );
}

/** Where it goes: the area today (the order's, or the one she chose), and the picker to choose another, priced in place. */
function AreaCard({ code, area, chooseArea, pricing, notes = [] }: {
  code: string | null; area: ReorderArea; chooseArea: (area: string) => void;
  pricing: boolean; notes?: string[];
}) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const [places, setPlaces] = useState<Places | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!code) return;
    let alive = true;
    readPlaces(code).then((p) => { if (alive) { setPlaces(p); setFailed(false); } }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [code, attempt]);
  const now = area.now;
  return (
    <Card title="إلى أين يصل" icon={<MapPin size={18} color={theme.brand} />} testID="reorder-area">
      {/* The picker names the area itself; the words stand in until it is read, and say what it was once she changed it. */}
      {(!places || area.changed) && <T size={14} testID="reorder-area-now">
        {now ? `${now.name}، ${now.province}` : "لم تُحدَّد المنطقة"}{area.changed && area.then ? ` (كان ${area.then.name})` : ""}
      </T>}
      {places && <PlacePicker testID="reorder-place" province={now?.province_id ?? ""} area={now?.id ?? ""} labels={placeWords} bottomInset={insets.bottom}
        provinces={places.provinces.map((p) => ({ id: p.id, name: p.name }))}
        areas={places.provinces.flatMap((p) => p.areas.map((x) => ({ id: x.id, name: x.name, province_id: p.id })))}
        onChange={(_p, next) => { if (!pricing && next) chooseArea(next); }} />}
      {failed && !places && <View style={{ gap: 8 }} testID="reorder-area-failed">
        <Note tone="problem" text="تعذّر فتح قائمة المناطق، فلا يمكن تغيير المنطقة الآن. الأسعار أعلاه لهذه المنطقة." />
        <PrimaryButton tone="soft" label="حاول مجدداً" onPress={() => setAttempt((n) => n + 1)} testID="reorder-area-retry" />
      </View>}
      {notes.map((n) => <Note key={n} tone="info" text={n} />)}
    </Card>
  );
}

/** The totals then and now, side by side (each its own line on the narrowest phones), and the difference in words: a
 *  real drop in green, a rise in the warning ink, and a total that is lower only because a line is left out said so. */
function Totals({ answer, changed }: { answer: ReorderOk; changed: boolean }) {
  const theme = useUITheme();
  const { width } = useWindowDimensions();
  const narrow = width < 360;
  const rows = totalRows(answer.totals);
  const diff = changed ? { meaning: "info", text: "إجمالي اليوم يتبع اختيارك الحالي ويشمل العروض وأجرة التوصيل." } : differenceWords(answer);
  return (
    <Card title="المبلغ" testID="reorder-totals">
      {!narrow && <View style={[rtlRow, { gap: 8 }]} importantForAccessibility="no-hide-descendants" aria-hidden>
        <View style={{ flex: 1 }} />
        <T size={12} color={theme.inkSoft} center style={{ minWidth: 92 }}>طلبك السابق</T>
        <T size={12} bold color={theme.inkSoft} center style={{ minWidth: 104 }}>اليوم</T>
      </View>}
      {rows.map((r) => {
        const now = r.strong ? <OfferPrice amount={money(r.now)} size="regular" emphasize accessible={false} /> : <T size={14} center style={tabular}>{money(r.now)}</T>;
        return (
          <View key={r.key} testID={`reorder-total-${r.key}`} accessible accessibilityLabel={`${r.label}: في طلبك السابق ${money(r.then)}، واليوم ${money(r.now)}`}
            style={narrow ? { gap: 2 } : [rtlRow, { gap: 8, alignItems: "center" }]}>
            <T size={r.strong ? 15 : 14} bold={r.strong} style={narrow ? undefined : { flex: 1 }}>{r.label}</T>
            {narrow ? (
              <View style={[rtlRow, { justifyContent: "space-between", gap: 8, flexWrap: "wrap" }]}>
                <T size={13} color={theme.inkSoft} style={tabular}>كان {money(r.then)}</T>
                <View style={[rtlRow, { gap: 4 }]}><T size={13} color={theme.inkSoft}>اليوم</T>{now}</View>
              </View>
            ) : <>
              <T size={13} color={theme.inkSoft} center style={[tabular, { minWidth: 92, flexShrink: 0 }]}>{money(r.then)}</T>
              <View style={{ minWidth: 104, flexShrink: 0, alignItems: "center" }}>{now}</View>
            </>}
          </View>
        );
      })}
      <T size={13} bold color={diff.meaning === "done" ? theme.success : diff.meaning === "attention" ? theme.warning : theme.ink} testID="reorder-difference">
        {diff.text}
      </T>
      {answer.missing.length > 0 && <T size={12} color={theme.inkSoft}>إجمالي اليوم بلا المنتجات غير المتاحة، ومعه أجرة التوصيل والعروض كما هي اليوم.</T>}
    </Card>
  );
}

/** Nothing of the order can come now: what and why, and the way on to her store. */
function Nothing({ answer, shop }: { answer: Extract<ReorderAnswer, { status: "nothing" }>; shop: () => void }) {
  const theme = useUITheme();
  return (
    <View style={{ gap: 16 }}>
      <StatePanel tone="gold" icon={<ShoppingBag size={28} color={theme.goldInk} />} title="لا شيء من هذا الطلب متاح الآن"
        body={answer.missing.length ? "لم نسجّل طلباً، ولم نستبدل شيئاً بغيره. هذا ما تغيّر:" : "أعدتَ كل قطع هذا الطلب، فلا شيء منه نعيد طلبه. لم نسجّل طلباً."}
        action={<PrimaryButton label={answer.store.name ? `تسوّق من ${answer.store.name}` : "افتح المعرض"} onPress={shop} testID="reorder-nothing-shop" />} />
      {answer.missing.length > 0 && <Card testID="reorder-missing">
        <View style={{ gap: 14 }}>{answer.missing.map((l) => <LineRow key={`${l.product_id}:${l.option_id ?? ""}`} line={l} />)}</View>
      </Card>}
    </View>
  );
}

function Card({ title, icon, children, testID }: { title?: string; icon?: React.ReactNode; children: React.ReactNode; testID?: string }) {
  const theme = useUITheme();
  return (
    <View testID={testID} style={{ gap: 12, backgroundColor: theme.surface, borderRadius: theme.radius.lg, padding: 16, borderWidth: 1, borderColor: theme.line }}>
      {!!title && <View style={[rtlRow, { gap: 8 }]}>{icon}<T size={16} bold accessibilityRole="header">{title}</T></View>}
      {children}
    </View>
  );
}

function Note({ tone, text }: { tone: "info" | "problem"; text: string }) {
  const theme = useUITheme();
  const problem = tone === "problem";
  return (
    <View accessibilityLiveRegion="polite" style={[rtlRow, { gap: 8, alignItems: "flex-start", backgroundColor: problem ? theme.dangerSoft : theme.infoSoft,
      borderRadius: theme.radius.md, padding: 10 }]} testID={`reorder-note-${tone}`}>
      {problem ? <StateGlyph meaning="problem" size={18} play={false} /> : <Info size={16} color={theme.info} />}
      <T size={13} color={problem ? theme.danger : theme.info} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

/** A line rising into place once, a beat after the one before it (the first six only; the rest are simply there). */
function Rise({ index, children }: { index: number; children: React.ReactNode }) {
  return <Landing from={{ y: 8 }} ms={duration.enter} delay={index * duration.stagger} play={index < RISE}>{children}</Landing>;
}

/** The comparison's shape while it is priced: the lines with their pictures, then the totals. */
function ReorderSkeleton({ slow, back }: { slow: boolean; back: () => void }) {
  const theme = useUITheme();
  const rows = useMemo(() => [0, 1], []);
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }} testID="reorder">
      <Column style={{ maxWidth: 640, gap: 16 }}>
        <PageHeader title="أعد الطلب" subtitle="نسعّر طلبك بأسعار اليوم…" back={back} backLabel="رجوع إلى الطلب" testID="reorder" />
        <SkeletonRegion label="نسعّر طلبك بأسعار اليوم" style={{ gap: 16 }} testID="reorder-loading">
          {slow && <T size={14} center color={theme.inkSoft} testID="reorder-slow">الاتصال بطيء. ما زلنا نسعّر طلبك…</T>}
          <View style={{ backgroundColor: theme.surface, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.line, padding: 16, gap: 14, alignItems: "flex-end" }}>
            <SkeletonBlock height={14} width="85%" />
            {rows.map((i) => (
              <View key={i} style={[rtlRow, { gap: 10, alignSelf: "stretch" }]}>
                <SkeletonBlock height={52} width={52} radius={theme.radius.sm} />
                <View style={{ flex: 1, gap: 6, alignItems: "flex-end" }}><SkeletonBlock height={14} width="60%" /><SkeletonBlock height={12} width="80%" /><SkeletonBlock height={18} width={90} radius={9} /></View>
              </View>
            ))}
          </View>
          <SkeletonBlock height={140} radius={theme.radius.lg} />
        </SkeletonRegion>
      </Column>
    </ScrollView>
  );
}
