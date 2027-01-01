// One of her orders (docs/customer-app-plan.ar.md §4.4 and §5.1, phase 4). The first screen answers «أين طلبي الآن؟»
// and «ماذا بعد؟»: the server's sentence for the stage, the delivery window told as confirmed or proposed (Damascus
// time; «لم يُحدّد وقت الوصول بعد» when there is none, never an invented hour), her captain once one is assigned, and
// the one action of the state at the bottom, within thumb reach. Below: the steps so far (the newest stressed), what is
// in the order (the receipt, with its QR code, once delivered or returned), where it goes, and help, always last.
// While it is on its way it is read again every 30 s and on every return to the page; a newer state replaces the
// shown one in place (nothing moves above it, focus stays), a screen reader hears one sentence, and the stage's mark
// settles once. Reduced motion: the words fade, nothing scales.
import { visibleImage } from "../v3/imageLoading";
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Linking, Platform, ScrollView, View, findNodeHandle, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CalendarCheck, CalendarClock, CircleCheck, Clock, Gift, Headset, LogIn, MapPin, MessageSquareText, Phone, PhoneCall, RotateCcw, SearchX, ShoppingBag, Undo2, UserRound,
  WifiOff } from "lucide-react-native";
import { MeaningBadge } from "@naturecare/ui/src/Badge";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";
import { StateGlyph } from "@naturecare/ui/src/StateGlyph";
import { StatePanel } from "@naturecare/ui/src/StatePanel";
import { Timeline } from "@naturecare/ui/src/Timeline";
import { meaningColors, useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { sessionUser } from "../account";
import { rememberOrder } from "../orderChat";
import { Art } from "./OrderArt";
import { OrderProgress, OrderTag } from "./OrderProgress";
import { testOrders } from "../config";
import { arDigits, damascusDate, damascusMoment, money } from "../format";
import { appointmentWords, availableOffer, availableWords, deliveryWords, moneyRows, nextWords, NO_APPOINTMENT, NO_COURIER_PHONE, orderLink, receiptLines,
  RETURN_POLICY, returnsBadge, stageLook, timelineSteps, type AvailableRequest, type OrderDetail } from "../orders";
import { AvailableSheet } from "../AvailableSheet";
import { OrderQr, PageHeader, StageIconGlyph, StaleLine, StatusLine, tabular } from "../orderParts";
import type { OrderState } from "../useOrders";
import { Column, Picture, Press, PrimaryButton, T, rtlRow } from "../ui";

const PAGE_MAX = 1080;
const WIDE = 900;

export type OrderProps = {
  state: OrderState; retry: () => void; back: () => void; signIn: () => void; openOrders: () => void; shop: () => void; shopName: string | null;
  /** «أعد الطلب»: this order at today's prices, before anything is created. */
  reorder: () => void;
  chatCode?: string; openChat?: () => void;
};

export function OrderScreen({ state, retry, back, signIn, openOrders, shop, shopName, reorder, openChat, chatCode }: OrderProps) {
  const theme = useUITheme();
  if (state.phase === "loading") return <OrderSkeleton slow={state.slow} back={back} />;
  const frame = (child: React.ReactNode) => (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }} testID="order">
      <Column style={{ maxWidth: 640, gap: 16 }}>
        <PageHeader title="طلبك" back={back} backLabel="رجوع إلى طلباتي" testID="order" />
        {child}
      </Column>
    </ScrollView>
  );
  if (state.phase === "signedOut") return frame(
    <StatePanel testID="order-signed-out" icon={<LogIn size={28} color={theme.brand} />} title="ادخل لترى هذا الطلب"
      body="الطلب محفوظ في حساب صاحبه. ادخل برقم موبايلك، ونفتحه لك هنا."
      action={<PrimaryButton label="الدخول برقم الموبايل" onPress={signIn} testID="order-sign-in" />} />,
  );
  if (state.phase === "notFound") return frame(
    <StatePanel testID="order-not-found" icon={<SearchX size={28} color={theme.brand} />} title="هذا الطلب غير موجود"
      body="تحقّق من الرابط كما وصلك. طلباتك كلها في «طلباتي»."
      action={<PrimaryButton tone="soft" label="طلباتي" onPress={openOrders} testID="order-not-found-orders" />} />,
  );
  if (state.phase === "failed") return frame(
    // Wifi-off says the connection, and only the connection: a refusal or a server fault is the kit's problem glyph.
    <StatePanel testID="order-failed" tone="problem" icon={state.kind === "offline"
      ? <View testID="order-failed-offline"><WifiOff size={28} color={theme.danger} /></View>
      : <View testID="order-failed-problem"><StateGlyph meaning="problem" size={30} /></View>}
      title={state.kind === "offline" ? "لا اتصال بالإنترنت" : "تعذّر فتح الطلب"} body={state.message}
      action={<PrimaryButton label="حاول مجدداً" onPress={retry} testID="order-retry" />} />,
  );
  return <OrderBody order={state.order} stale={state.stale} news={state.news?.text ?? null} retry={retry} back={back} shop={shop} shopName={shopName}
    reorder={reorder} openChat={openChat} chatCode={chatCode} />;
}

function OrderBody({ order, stale, news, retry, back, shop, shopName, reorder, openChat, chatCode }: {
  order: OrderDetail; stale: string | null; news: string | null; retry: () => void; back: () => void; shop: () => void; shopName: string | null;
  reorder: () => void; chatCode?: string; openChat?: () => void;
}) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const [bar, setBar] = useState(96);
  const no = arDigits(String(order.order_no));
  const final = order.tab !== "active";
  const receipt = order.stage === "delivered" || order.stage === "returned" || order.returns !== "none";
  const link = Platform.OS === "web" && typeof window !== "undefined" ? orderLink(window.location.origin, order.id) : null;

  // «أنا متاح الآن» after a missed attempt. Her request shows as sent at once, for this revision of the order, until the
  // read that follows brings it from the server (a newer attempt is a newer revision, which offers the button again).
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState<{ revision: number; request: AvailableRequest } | null>(null);
  const request = order.available ?? (sent && sent.revision === order.revision ? sent.request : null);
  const shown = { ...order, available: request };
  const offer = availableOffer(shown);
  const [justSent, setJustSent] = useState(false);

  // The one action of the state, and always one that does something: call her captain while the order is on its way
  // and his number has come; until then, help with this order (the help card, brought into view and focused); once it
  // is over, the same order again at today's prices («أعد الطلب»), with her store a quieter way beside it.
  const reduced = useReduceMotion();
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const content = useRef<React.ComponentRef<typeof View>>(null);
  const helpRef = useRef<React.ComponentRef<typeof View>>(null);
  const phone = !final ? order.courier?.phone ?? null : null;
  const showHelp = () => {
    const node = helpRef.current;
    if (!node) return;
    if (Platform.OS === "web") {
      const el = node as unknown as HTMLElement;
      el.scrollIntoView?.({ block: "center", behavior: reduced ? "auto" : "smooth" });
      el.setAttribute?.("tabindex", "-1");
      el.focus?.({ preventScroll: true });
      return;
    }
    if (content.current) node.measureLayout(content.current, (_x: number, y: number) => scroller.current?.scrollTo({ y: Math.max(0, y - 16), animated: !reduced }));
    const handle = findNodeHandle(node);
    if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
  };
  const primary = offer === "ask"
    ? { label: "أنا متاح الآن", onPress: () => setAsking(true), icon: <PhoneCall size={20} color={theme.onBrand} />, testID: "order-available",
        hint: `يخبر ${order.courier?.name ? `الكابتن ${order.courier.name}` : "الكابتن"} أنك متاح للرد` }
    : final
    ? { label: "أعد الطلب", onPress: reorder, icon: <RotateCcw size={20} color={theme.onBrand} />, testID: "order-reorder",
        hint: "يعرض هذا الطلب بأسعار اليوم وما تغيّر فيه، قبل أن يُسجَّل أي طلب" }
    : phone
      ? { label: `اتصل بالكابتن ${order.courier!.name}`, onPress: () => void Linking.openURL(`tel:${phone}`), icon: <Phone size={20} color={theme.onBrand} />,
          testID: "order-call", hint: `يتصل بالرقم ${phone}` }
      : { label: "المساعدة في هذا الطلب", onPress: showHelp, icon: <Headset size={20} color={theme.onBrand} />, testID: "order-help-action",
          hint: "ينتقل إلى طريقة التواصل بخصوص هذا الطلب" };

  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const ask = openChat && chatCode && shopName && shopName === order.seller.name && Platform.OS === "web" ? async () => {
    const user = await sessionUser().catch(() => null);
    if (!mounted.current) return;
    if (user) rememberOrder(chatCode, user, order);
    openChat();
  } : undefined;
  const where = <Hero order={shown} justSent={justSent} ask={ask} />;
  const steps = <Steps order={order} />;
  const items = <Items order={order} receipt={receipt} link={link} no={no} />;
  const place = <Place order={order} />;
  const help = <View ref={helpRef}><Help order={order} no={no} /></View>;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroller} contentContainerStyle={{ paddingBottom: bar + 16 }} testID="order">
        <View ref={content}>
        <Column style={{ maxWidth: wide ? PAGE_MAX : 640, gap: 16 }}>
          <PageHeader title={`طلب رقم ${no}`} subtitle={`${damascusDate(order.created_at)}${order.seller.name ? `، ${order.seller.name}` : ""}`} back={back}
            backLabel="رجوع إلى طلباتي" testID="order">
            {testOrders() && <View style={{ backgroundColor: theme.goldSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }} testID="order-test">
              <T size={12} bold color={theme.goldInk}>طلب تجريبي</T>
            </View>}
          </PageHeader>
          {wide ? (
            <View style={[rtlRow, { gap: 20, alignItems: "flex-start" }]}>
              <View style={{ flex: 5, gap: 16, minWidth: 0 }}>{where}{steps}</View>
              <View style={{ flex: 6, gap: 16, minWidth: 0 }}>{items}{place}{help}</View>
            </View>
          ) : <>{where}{steps}{items}{place}{help}</>}
        </Column>
        </View>
      </ScrollView>
      <StatusLine text={news} testID="order-status" />
      <View onLayout={(e) => setBar(e.nativeEvent.layout.height)} style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: theme.surface,
        borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 12, paddingBottom: 12 + insets.bottom }}>
        <Column style={{ maxWidth: 640, gap: 8 }}>
          {/* Offline, said beside the action and not above the order: nothing she reads moves when it comes or goes. */}
          {stale && <StaleLine at={stale} retry={retry} compact testID="order-stale" />}
          {final ? (
            <View style={[rtlRow, { gap: 8 }]}>
              <View style={{ flex: 1 }}><PrimaryButton label={primary.label} onPress={primary.onPress} icon={primary.icon} testID={primary.testID} hint={primary.hint} /></View>
              <Press label={shopName ? `تسوّق من ${shopName}` : "تسوّق من جديد"} onPress={shop} testID="order-shop"
                style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: theme.brandSoft, alignItems: "center" }}>
                <ShoppingBag size={20} color={theme.brand} />
              </Press>
            </View>
          ) : <PrimaryButton label={primary.label} onPress={primary.onPress} icon={primary.icon} testID={primary.testID} hint={primary.hint} />}
        </Column>
      </View>
      <AvailableSheet open={asking} close={() => setAsking(false)} order={order} done={(answer) => {
        if (answer.status === "ok") {
          setSent({ revision: order.revision, request: { requested_at: answer.requested_at, suits: answer.suits } });
          setJustSent(true);
        }
        // Told: the sheet closes. The order moved on, or is not hers: the sheet keeps its message, and the order is read again.
        if (answer.status === "ok") setAsking(false);
        retry();
      }} />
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

/** «أين طلبي الآن؟»: the stage in the server's words beside its mark, the window, her captain, and what comes next.
 *  A stage that changes while she reads settles once: its mark pops from 0.86 (duration.pop, ease.pop) and the words
 *  fade in (duration.enter, ease.out). The first showing is still. Reduced motion: the words fade, the mark does not move. */
function Hero({ order, justSent, ask }: { order: OrderDetail; justSent: boolean; ask?: () => void }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const tone = meaningColors(theme, stageLook(order.stage).tone);
  const [words] = useState(() => new Animated.Value(1));
  const [mark] = useState(() => new Animated.Value(1));
  const seen = useRef(order.stage);
  useEffect(() => {
    if (seen.current === order.stage) return;
    seen.current = order.stage;
    words.setValue(0);
    const fade = Animated.timing(words, { toValue: 1, duration: reduced ? duration.feedback : duration.enter, easing: ease.out, useNativeDriver: native });
    // The stage must be read whatever becomes of its animation: landRun shows it even when the end is never reported.
    if (reduced) return landRun(fade, () => words.setValue(1), duration.feedback);
    mark.setValue(0.86);
    const run = Animated.parallel([fade, Animated.timing(mark, { toValue: 1, duration: duration.pop, easing: ease.pop, useNativeDriver: native })]);
    return landRun(run, () => { words.setValue(1); mark.setValue(1); }, Math.max(duration.enter, duration.pop));
  }, [order.stage, reduced, words, mark]);
  const slot = order.tab === "active" ? appointmentWords(order.appointment) : null;
  const badge = returnsBadge(order);
  return (
    <Card testID="order-hero">
      {Platform.OS === "web" ? <div dir="rtl" className="v3 nc-order-detail">
        <div className="ord-top"><OrderTag order={order} /><small>{damascusDate(order.created_at)}</small></div>
        <OrderProgress key={order.stage} order={order} />
        <div className="ord-note" data-testid="order-stage"><Art name="info" size={19} /><span>{order.stage_label}</span></div>
      </div> : <View style={[rtlRow, { gap: 12, alignItems: "flex-start" }]}>
        <Animated.View importantForAccessibility="no-hide-descendants" aria-hidden
          style={{ width: 52, height: 52, borderRadius: theme.radius.md, backgroundColor: tone.fill, alignItems: "center", justifyContent: "center", transform: [{ scale: mark }] }}>
          <StageIconGlyph stage={order.stage} size={26} />
        </Animated.View>
        <Animated.View style={{ flex: 1, minWidth: 0, gap: 2, opacity: words, minHeight: 56 }}>
          <T size={13} color={theme.inkSoft}>أين طلبك الآن</T>
          <T size={20} bold color={tone.ink} testID="order-stage" accessibilityRole="header">{order.stage_label}</T>
        </Animated.View>
      </View>}
      {badge && <MeaningBadge label={badge} meaning="info" icon testID="order-returns" />}
      {order.tab === "active" && (
        <View style={{ gap: 4, backgroundColor: slot?.confirmed ? theme.brandSoft : slot ? theme.warningSoft : theme.surfaceAlt, borderRadius: theme.radius.md, padding: 12 }}
          testID="order-window" accessible accessibilityLabel={slot ? `${slot.title}: ${slot.when}` : NO_APPOINTMENT}>
          <View style={[rtlRow, { gap: 8 }]}>
            {slot?.confirmed ? <CalendarCheck size={18} color={theme.brand} /> : slot ? <CalendarClock size={18} color={theme.warning} /> : <Clock size={18} color={theme.inkSoft} />}
            <T size={14} bold color={slot?.confirmed ? theme.brand : slot ? theme.warning : theme.ink} style={{ flex: 1 }}>{slot ? slot.title : NO_APPOINTMENT}</T>
          </View>
          {slot && <T size={15} style={tabular} testID="order-window-when">{slot.when}</T>}
          {slot && <T size={12} color={theme.inkSoft}>بتوقيت دمشق</T>}
        </View>
      )}
      {order.courier && (
        <View style={[rtlRow, { gap: 10, alignItems: "center" }]} testID="order-courier">
          {order.tab === "active" && order.courier.phone
            ? <Press onPress={() => void Linking.openURL(`tel:${order.courier!.phone}`)} label={`اتصل بالكابتن ${order.courier.name}`} hint={`يتصل بالرقم ${order.courier.phone}`}
                testID="order-courier-call" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: theme.brandSoft, alignItems: "center" }}>
                <Phone size={20} color={theme.brand} />
              </Press>
            : <View importantForAccessibility="no-hide-descendants" aria-hidden
                style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: theme.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
                <UserRound size={20} color={theme.inkSoft} />
              </View>}
          <View style={{ flex: 1, minWidth: 0 }} accessible
            accessibilityLabel={`كابتن التوصيل: ${order.courier.name}، ${order.courier.phone ? `رقمه ${order.courier.phone}` : NO_COURIER_PHONE}`}>
            <T size={12} color={theme.inkSoft}>كابتن التوصيل</T>
            <T size={15} bold>{order.courier.name}</T>
            <T size={13} color={theme.inkSoft} style={order.courier.phone ? tabular : undefined} testID="order-courier-phone">
              {order.courier.phone ?? NO_COURIER_PHONE}
            </T>
          </View>
        </View>
      )}
      {order.tab === "active" && !!order.public_note && (
        <View style={{ gap: 4, backgroundColor: theme.surfaceAlt, borderRadius: theme.radius.md, padding: 12 }} testID="order-public-note"
          accessible accessibilityLabel={`ملاحظة من الكابتن: ${order.public_note}`}>
          <View style={[rtlRow, { gap: 8 }]}>
            <MessageSquareText size={18} color={theme.brand} />
            <T size={13} bold color={theme.brand}>ملاحظة من الكابتن</T>
          </View>
          <T size={15}>{order.public_note}</T>
        </View>
      )}
      {order.tab === "active" && order.available && <Sent request={order.available} play={justSent} />}
      <View style={{ height: 1, backgroundColor: theme.line }} />
      <View style={{ gap: 2 }}>
        <T size={13} color={theme.inkSoft}>ماذا بعد</T>
        <T size={15} testID="order-next">{nextWords(order)}</T>
      </View>
      {ask && <div dir="rtl" className="v3 nc-order-detail">
        {order.stage === "placed" && <p data-testid="order-missed-info">نسيت قطعة؟ اسأل المتجر عن إمكانية إضافتها. المحادثة لا تغيّر طلبك تلقائياً.</p>}
        <button className="subtle wide" data-testid="order-chat" onClick={ask}><Art name="chat" />محادثة المتجر عن الطلب</button>
      </div>}
    </Card>
  );
}

/** Her «أنا متاح الآن» sent: said in place of the button, with the time that suits her. Right after she sends it, it
 *  settles in once (fades and rises 6 px, duration.enter, ease.out); read later, it is simply there. Reduced motion:
 *  it fades only. */
function Sent({ request, play }: { request: AvailableRequest; play: boolean }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [shown] = useState(() => new Animated.Value(play ? 0 : 1));
  useEffect(() => {
    if (!play) return;
    const run = Animated.timing(shown, { toValue: 1, duration: reduced ? duration.feedback : duration.enter, easing: ease.out, useNativeDriver: native });
    return landRun(run, () => shown.setValue(1), duration.enter);
  }, [play, reduced, shown]);
  const rise = shown.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 6, 0] });
  const words = availableWords(request);
  return (
    <Animated.View style={{ opacity: shown, transform: [{ translateY: rise }], gap: 4, backgroundColor: theme.brandSoft, borderRadius: theme.radius.md, padding: 12 }}
      testID="order-available-sent" accessible accessibilityLabel={`${words.title}. ${words.body}`} accessibilityLiveRegion={play ? "polite" : "none"}>
      <View style={[rtlRow, { gap: 8 }]}>
        <CircleCheck size={18} color={theme.brand} />
        <T size={14} bold color={theme.brand} style={{ flex: 1 }}>{words.title}</T>
      </View>
      <T size={14}>{words.body}</T>
    </Animated.View>
  );
}

/** The steps so far, oldest first down to the newest, which is stressed (and called «الآن» while on its way). A screen
 *  reader hears each step's stage before its time. */
function Steps({ order }: { order: OrderDetail }) {
  const steps = timelineSteps(order);
  const last = steps.length - 1;
  const active = order.tab === "active";
  return (
    <Card title="مراحل الطلب">
      <Timeline testID="order-timeline" label="مراحل الطلب" steps={steps.map((step, i) => {
        // A stage no event brought has no time of its own: it says it is where the order is now.
        const when = step.at ? damascusMoment(step.at) : "الحالة الآن";
        return {
          key: `${step.stage}-${step.at ?? "now"}`, label: when, value: step.label,
          state: i === last ? "current" : "done", tag: i === last && active ? "الآن" : undefined,
          spoken: [step.label, step.at ? when : null, i === last ? (active ? "الآن" : "آخر مرحلة") : "تمّ"].filter(Boolean).join("، "),
        };
      })} />
    </Card>
  );
}

/** What is in the order, and once it is delivered or came back, its receipt: each line with its picture, quantity and
 *  unit price; a free piece marked as a gift; the returned pieces on lines of their own; the amounts named one by one
 *  down to paid − returned = net; the return policy; and the QR code of the order's link beside its number. */
function Items({ order, receipt, link, no }: { order: OrderDetail; receipt: boolean; link: string | null; no: string }) {
  const theme = useUITheme();
  const { paid, returned } = receiptLines(order.lines);
  const rows = moneyRows(order);
  return (
    <Card title={receipt ? "الإيصال" : "ما في الطلب"} testID={receipt ? "order-receipt" : "order-items"}>
      {receipt && order.delivered_at && <T size={13} color={theme.inkSoft}>سُلِّم {damascusMoment(order.delivered_at)}، {order.payment.method_label ?? "الدفع عند الاستلام"}</T>}
      {Platform.OS === "web" ? <div dir="rtl" className="v3 nc-order-detail ord-sheet">
        {paid.map(line => <div key={line.key} className="ord-line" data-testid="receipt-line">
          <img ref={visibleImage} loading="lazy" decoding="async" width={50} height={53} alt="" src={line.image || "/v3/logo0.webp"} onError={e => { if (!e.currentTarget.src.endsWith("/v3/logo0.webp")) e.currentTarget.src = "/v3/logo0.webp"; }} />
          <span className="grow"><b>{line.name}</b><small>{arDigits(String(line.qty))} × {line.free ? "هدية" : money(line.unit)}</small></span>
          <strong className="money">{line.free ? "مجاناً" : money(line.total)}</strong>
        </div>)}
      </div> : <View style={{ gap: 12 }}>
        {paid.map((line) => (
          <View key={line.key} style={[rtlRow, { gap: 10, alignItems: "flex-start" }]} testID="receipt-line">
            <Picture uri={line.image ?? undefined} style={{ width: 52, height: 52, borderRadius: theme.radius.sm }} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T size={14} bold>{line.name}</T>
              <T size={13} color={theme.inkSoft} style={tabular}>{arDigits(String(line.qty))} × {line.free ? "مجاناً" : money(line.unit)}</T>
              {line.free && <View style={[rtlRow, { gap: 4 }]}><Gift size={14} color={theme.success} /><T size={12} bold color={theme.success}>هدية</T></View>}
            </View>
            <T size={14} bold style={tabular}>{line.free ? "مجاناً" : money(line.total)}</T>
          </View>
        ))}
      </View>}
      {returned.length > 0 && (
        <View style={{ gap: 10, backgroundColor: theme.infoSoft, borderRadius: theme.radius.md, padding: 12 }} testID="receipt-returned-lines">
          <View style={[rtlRow, { gap: 6 }]}><View style={{ transform: [{ scaleX: -1 }] }}><Undo2 size={16} color={theme.info} /></View><T size={14} bold color={theme.info}>القطع المُرجعة</T></View>
          {returned.map((line) => (
            <View key={line.key} style={{ gap: 2 }} testID="receipt-returned-line">
              <T size={13} bold>{line.name}</T>
              <View style={[rtlRow, { justifyContent: "space-between", gap: 10 }]}>
                <T size={13} color={theme.inkSoft} style={tabular}>{arDigits(String(line.qty))} × {line.free ? "مجاناً" : money(line.unit)}</T>
                <T size={13} bold color={theme.info} style={tabular}>− {money(-line.total)}</T>
              </View>
            </View>
          ))}
        </View>
      )}
      <View style={{ height: 1, backgroundColor: theme.line }} />
      {Platform.OS === "web" ? <div dir="rtl" className="v3 nc-order-detail ord-sheet">
        <div className="invoice">{rows.map(row => <div key={row.key} className={`split ${row.strong ? "bill" : row.minus ? "offer" : ""}`} data-testid={`receipt-${row.key}`}>
          <span>{row.label}</span><b className="money">{row.minus ? `− ${money(row.amount)}` : money(row.amount)}</b>
        </div>)}</div>
      </div> : <View style={{ gap: 8 }}>
        {rows.map((row) => (
          <View key={row.key} style={[rtlRow, { justifyContent: "space-between", gap: 12 }]} testID={`receipt-${row.key}`}
            accessible accessibilityLabel={`${row.label} ${row.minus ? "ناقص " : ""}${money(row.amount)}`}>
            <T size={row.strong ? 15 : 14} bold={row.strong} style={{ flex: 1 }}>{row.label}</T>
            <T size={row.strong ? 17 : 14} bold={row.strong} color={row.strong ? theme.brand : row.minus ? theme.success : theme.ink} style={tabular}>
              {row.minus ? `− ${money(row.amount)}` : money(row.amount)}
            </T>
          </View>
        ))}
      </View>}
      {receipt && <T size={12} color={theme.inkSoft} testID="receipt-policy">{RETURN_POLICY}</T>}
      {receipt && link && <>
        <View style={{ height: 1, backgroundColor: theme.line }} />
        <OrderQr link={link} orderNo={no} />
      </>}
    </Card>
  );
}

function Place({ order }: { order: OrderDetail }) {
  const theme = useUITheme();
  const where = deliveryWords(order.delivery);
  const contact = order.recipient.contact_phone && order.recipient.contact_phone !== order.recipient.phone ? order.recipient.contact_phone : null;
  return (
    <Card title="التسليم" icon={<MapPin size={18} color={theme.brand} />} testID="order-place">
      <View style={{ gap: 6 }}>
        <T size={14}><T size={14} bold>المستلم: </T>{order.recipient.name}، <T size={14} style={tabular}>{order.recipient.phone}</T></T>
        {contact && <T size={14}><T size={14} bold>رقم التواصل لهذا الطلب: </T><T size={14} style={tabular}>{contact}</T></T>}
        <T size={14}><T size={14} bold>{where.title}: </T>{where.body}</T>
        {!!order.payment.method_label && <T size={14}><T size={14} bold>الدفع: </T>{order.payment.method_label}</T>}
      </View>
    </Card>
  );
}

/** Help, in the same place on every order screen: the store that follows the order and how to reach it about it. */
function Help({ order, no }: { order: OrderDetail; no: string }) {
  const theme = useUITheme();
  const seller = order.seller.name ?? "مسوّقتك";
  return (
    <Card title="المساعدة" icon={<Headset size={18} color={theme.brand} />} testID="order-help">
      <T size={14}>يتابع طلبك <T size={14} bold>{seller}</T>.</T>
      <T size={13} color={theme.inkSoft}>لأي سؤال عن هذا الطلب تواصل مع {seller} واذكر رقم الطلب {no}.</T>
      {order.tab === "active" && !order.courier?.phone && <T size={13} color={theme.inkSoft} testID="order-help-courier">
        {order.courier ? `${NO_COURIER_PHONE} حين يصل يظهر هنا زر الاتصال بالكابتن.` : "حين يُعيَّن كابتن التوصيل يظهر اسمه ورقمه في أعلى هذه الشاشة."}
      </T>}
    </Card>
  );
}

function OrderSkeleton({ slow, back }: { slow: boolean; back: () => void }) {
  const theme = useUITheme();
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Column style={{ maxWidth: 640, gap: 16 }}>
        <PageHeader title="طلبك" back={back} backLabel="رجوع إلى طلباتي" testID="order" />
        <SkeletonRegion label="نحمّل طلبك" style={{ gap: 16 }} testID="order-loading">
          {slow && <T size={14} center color={theme.inkSoft} testID="order-slow">الاتصال بطيء. ما زلنا نفتح طلبك…</T>}
          <View style={{ backgroundColor: theme.surface, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.line, padding: 16, gap: 12, alignItems: "flex-end" }}>
            <View style={[rtlRow, { gap: 12 }]}>
              <SkeletonBlock height={52} width={52} radius={theme.radius.md} />
              <View style={{ gap: 6, alignItems: "flex-end" }}><SkeletonBlock height={12} width={90} /><SkeletonBlock height={20} width={200} /></View>
            </View>
            <SkeletonBlock height={64} radius={theme.radius.md} />
            <SkeletonBlock height={14} width="80%" />
          </View>
          <SkeletonBlock height={160} radius={theme.radius.lg} />
        </SkeletonRegion>
      </Column>
    </ScrollView>
  );
}
