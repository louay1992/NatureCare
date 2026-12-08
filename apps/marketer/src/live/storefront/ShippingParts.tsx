// Shipping orders in the marketer app: the list line, the details block, the shipping notice (private photo,
// full-screen zoom, share, WhatsApp) and the outcome box. Words, merge and message live in shipping.ts (unit-tested).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { SafeAreaView } from "react-native-safe-area-context";
import { Download, ExternalLink, ImageOff, MessageCircle, RefreshCw, Send, Truck, X } from "lucide-react-native";
import Animated, { cancelAnimation, Easing, FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { ToastLayer } from "@naturecare/ui";
import { NightDim } from "../../design/NightDim";
import { StateReveal } from "../../design/StateReveal";
import { radius, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { service } from "../api";
import type { Order } from "../model";
import { StateBadge } from "../parts";
import { IconButton, rtlRow, Sheet } from "./controls";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Zoomable } from "./Gallery";
import { useReducedMotionSetting } from "../../design/motion";
import { whatsappLink } from "./contact";
import { useWebBack } from "../web/history";
import { isolateLtr } from "../../design/format";
import { canShareFiles, shareFilesNow } from "../share/webShare";
import { shareText, textShareNotice } from "../share/shareText";
import { ImageSaveSheet } from "../share/ImageSaveSheet";
import { usePendingShare } from "../share/preparedImage";
import { currentReceipt, isShippingOutcome, noticeUpdatingText, receiptExpired, receiptFileName, receiptProblemText, ReceiptError,
  shippingById, shippingMeaning, shippingMessage, shippingOutcomeText, shippingBadgeLabel, type ShippingNotice, type ShippingOrder, type SignedReceipt } from "./shipping";

/** Her shipping orders, fetched once with the list (revision = the list's refresh stamp). A failed refresh keeps the last result. */
export function useShippingOrders(revision: number) {
  const [map, setMap] = useState<Map<string, ShippingOrder>>(() => new Map());
  useEffect(() => {
    let active = true;
    service.marketerShippingOrders().then((rows) => { if (active) setMap(shippingById(rows)); }).catch(() => {});
    return () => { active = false; };
  }, [revision]);
  return map;
}

/** One compact line on the order card: the truck, the company and waybill, then the stage in plain words. */
export function ShippingLine({ shipping }: { shipping: ShippingOrder }) {
  const color = usePalette(), styles = useStyles();
  const outcome = isShippingOutcome(shipping);
  return <View style={styles.line} testID="shipping-line">
    <Truck size={15} color={color.brand} />
    <Txt kind="caption" tone="brand" style={styles.bold}>شحن</Txt>
    {!!shipping.company && <Txt kind="caption" tone="soft" numberOfLines={1} style={styles.shrink}>{shipping.company}</Txt>}
    {!!shipping.waybill_no && !outcome && <Txt kind="caption" tone="soft" style={styles.ltr}>{isolateLtr(shipping.waybill_no)}</Txt>}
  </View>;
}
export const ShippingBadge = ({ shipping }: { shipping: ShippingOrder }) =>
  <StateBadge label={shippingBadgeLabel(shipping)} meaning={shippingMeaning(shipping)} align="start" />;

/** Calm outcome shown in place of the amounts when the parcel came back unclaimed or moved to another order. */
export function ShippingOutcome({ shipping }: { shipping: ShippingOrder }) {
  const color = usePalette(), styles = useStyles();
  const text = shippingOutcomeText(shipping);
  if (!text) return null;
  return <Animated.View entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)} style={[styles.outcome, { backgroundColor: color.infoSoft }]}
    accessible accessibilityLabel={text} testID="shipping-outcome">
    <Truck size={17} color={color.info} />
    <Txt kind="small" tone="info" style={[styles.shrink, styles.bold]}>{text}</Txt>
  </Animated.View>;
}

// Reduced motion is followed live: turned on while the spinner turns or the placeholder pulses, they stop at rest.
function Spinner({ icon: Icon, color }: { icon: typeof RefreshCw; color: string }) {
  const reduced = useReducedMotionSetting();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (reduced) { turn.set(0); return; }
    turn.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.linear }), -1));
    return () => cancelAnimation(turn);
  }, [turn, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * -360}deg` }] }));
  return <Animated.View style={style}><Icon size={18} color={color} /></Animated.View>;
}
function Pulse({ height }: { height: number }) {
  const color = usePalette(), reduced = useReducedMotionSetting();
  const level = useSharedValue(1);
  useEffect(() => {
    if (reduced) { level.set(1); return; }
    level.set(withRepeat(withTiming(0.55, { duration: 800, easing: Easing.inOut(Easing.quad) }), -1, true));
    return () => cancelAnimation(level);
  }, [level, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: level.get() }));
  return <Animated.View accessible accessibilityLabel="جارٍ تحميل إشعار الشحن" style={[{ height, borderRadius: radius.md, backgroundColor: color.surfaceAlt }, style]} />;
}

type Load = { state: "loading" } | { state: "ready"; notice: ShippingNotice } | { state: "error"; offline: boolean } | { state: "none" };

/** The details block: company, waybill, tracking link, then the notice. */
export function ShippingBlock({ order, shipping, offline = false }: { order: Order; shipping: ShippingOrder; offline?: boolean }) {
  const color = usePalette(), styles = useStyles();
  const outcome = isShippingOutcome(shipping);
  const wants = !!shipping.waybill_no || shipping.has_notice || shipping.update_pending;
  const [load, setLoad] = useState<Load>(wants ? { state: "loading" } : { state: "none" });
  const [retry, setRetry] = useState(0);
  const key = `${shipping.has_notice}:${shipping.update_pending}:${shipping.waybill_no}:${shipping.stage}`;
  useEffect(() => {
    if (!wants) return;
    let active = true;
    service.marketerShippingNotice(order.id)
      .then((notice) => { if (active) setLoad(notice ? { state: "ready", notice } : { state: "none" }); })
      .catch((error) => { if (active) setLoad({ state: "error", offline: (error as { connection?: boolean }).connection === true }); });
    return () => { active = false; };
  }, [order.id, key, retry, wants]);
  const notice = wants && load.state === "ready" ? load.notice : null;
  const trackingUrl = notice?.tracking_url ?? null;
  const [linkFailed, setLinkFailed] = useState(false);
  return <Card>
    <View style={styles.head}>
      <Truck size={20} color={color.brand} />
      <Txt kind="heading" style={styles.shrink} accessibilityRole="header">الشحن</Txt>
      <ShippingBadge shipping={shipping} />
    </View>
    {outcome && <ShippingOutcome shipping={shipping} />}
    {!!shipping.company && <View style={styles.pair}><Txt tone="soft">الشركة</Txt><Txt style={[styles.shrink, styles.left]}>{shipping.company}</Txt></View>}
    {!!shipping.waybill_no && <View style={styles.pair}>
      <Txt tone="soft">رقم البوليصة</Txt>
      <Txt selectable style={[styles.shrink, styles.left, styles.ltr]} testID="shipping-waybill">{isolateLtr(shipping.waybill_no)}</Txt>
    </View>}
    {!!shipping.waybill_no && <Txt kind="caption" tone="faint">اضغطي مطولاً على الرقم ثم اختاري «نسخ».</Txt>}
    {!!trackingUrl && <Pressable accessibilityRole="link" accessibilityLabel="فتح رابط تتبّع الشحنة"
      onPress={() => { setLinkFailed(false); void Linking.openURL(trackingUrl).catch(() => setLinkFailed(true)); }}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}>
      <ExternalLink size={16} color={color.brand} /><Txt kind="small" tone="brand" style={styles.bold}>تتبّع الشحنة</Txt>
    </Pressable>}
    {linkFailed && !!trackingUrl && <Txt kind="caption" tone="soft" selectable>تعذّر فتح الرابط. انسخيه من هنا: {trackingUrl}</Txt>}
    {wants && load.state === "loading" && <Pulse height={96} />}
    {wants && load.state === "error" && <Banner tone="warning" message={load.offline || offline ? "إشعار الشحن يحتاج اتصالاً بالإنترنت." : "تعذّر تحميل إشعار الشحن."}
      action={{ title: "إعادة المحاولة", onPress: () => { setLoad({ state: "loading" }); setRetry((n) => n + 1); } }} />}
    {notice && <StateReveal stateKey={`${notice.update_pending}:${notice.receipts.length}`}>
      <NoticePanel key={currentReceipt(notice)?.id ?? "none"} order={order} shipping={shipping} notice={notice} />
    </StateReveal>}
    {!notice && (!wants || load.state === "none") && !outcome && shipping.stage && ["awaiting_confirmation", "awaiting_handoff"].includes(shipping.stage) &&
      <Txt kind="small" tone="soft">يصلك إشعار الشحن هنا عندما يسلّم المسؤول الشحنة للشركة.</Txt>}
  </Card>;
}

function NoticePanel({ order, shipping, notice }: { order: Order; shipping: ShippingOrder; notice: ShippingNotice }) {
  const color = usePalette(), styles = useStyles(), reduced = useReducedMotionSetting();
  const receipt = currentReceipt(notice);
  const signed = useRef<SignedReceipt | undefined>(undefined);
  const [url, setUrl] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [imageFailed, setImageFailed] = useState(false);
  const [viewer, setViewer] = useState<string>();
  const [shareOpen, setShareOpen] = useState(false);
  const receiptId = receipt?.id;
  const message = useMemo(() => shippingMessage({ name: order.customer_name, orderNo: order.order_no,
    company: notice.company ?? shipping.company, waybill: notice.waybill_no ?? shipping.waybill_no, trackingUrl: notice.tracking_url }),
    [order.customer_name, order.order_no, notice, shipping]);
  const ensure = useCallback(async (force = false) => {
    if (!receipt) throw new ReceiptError("missing");
    if (!force && signed.current && !receiptExpired(signed.current)) return signed.current.url;
    signed.current = await service.receiptUrl(receipt);
    setUrl(signed.current.url);
    return signed.current.url;
  }, [receipt]);
  useEffect(() => {
    if (!receiptId) return;
    let active = true;
    ensure(true).catch((error) => { if (active) setProblem(error instanceof ReceiptError ? error.message : receiptProblemText.network); });
    return () => { active = false; };
  }, [receiptId, ensure]);
  const [retries, setRetries] = useState(0);
  const reload = () => { setProblem(undefined); setImageFailed(false); setRetries((n) => n + 1);
    ensure(true).catch((error) => setProblem(error instanceof ReceiptError ? error.message : receiptProblemText.network)); };
  const whatsapp = whatsappLink(order.customer_phone, message);
  const [linkFailed, setLinkFailed] = useState(false);
  if (notice.update_pending || shipping.update_pending) return <View style={[styles.updating, { backgroundColor: color.infoSoft }]} accessible accessibilityLiveRegion="polite" testID="shipping-notice-updating">
    <Spinner icon={RefreshCw} color={color.info} />
    <View style={styles.shrink}><Txt kind="small" tone="info" style={styles.bold}>{noticeUpdatingText}</Txt>
      <Txt kind="caption" tone="soft">استلم مسؤول آخر الشحنة، وستظهر الصورة الجديدة هنا فور رفعها.</Txt></View>
  </View>;
  if (!receipt) return notice.stage && !isShippingOutcome(shipping) && notice.waybill_no ? <Txt kind="small" tone="soft">لم تُرفع صورة إشعار الشحن بعد.</Txt> : null;
  return <View style={styles.notice}>
    <Txt kind="small" style={styles.bold}>إشعار الشحن</Txt>
    <Pressable accessibilityRole="button" accessibilityLabel="تكبير صورة إشعار الشحن" disabled={!url || imageFailed}
      onPress={() => setViewer(url)} style={({ pressed }) => [styles.photo, pressed && { opacity: 0.85 }]}>
      {url && !imageFailed ? <Image key={retries} source={{ uri: url }} contentFit="cover" cachePolicy="none" transition={reduced ? 0 : 180}
        recyclingKey={receipt.id} accessibilityLabel="صورة إشعار الشحن" style={StyleSheet.absoluteFill}
        onError={() => { if (retries === 0) { setRetries(1); ensure(true).catch(() => setImageFailed(true)); } else setImageFailed(true); }} />
        : problem || imageFailed ? <View style={styles.photoState}><ImageOff size={26} color={color.inkFaint} /></View>
        : <Pulse height={styles.photo.height as number} />}
      {!!url && !imageFailed && <NightDim />}
    </Pressable>
    {(problem || imageFailed) && <Banner tone="warning" message={problem ?? receiptProblemText.network} action={{ title: "إعادة تحميل الصورة", onPress: reload }} />}
    <View style={styles.actions}>
      <Button title="شارك مع الزبون" small icon={Send} disabled={!url} onPress={() => setShareOpen(true)} style={styles.shrink} />
      {!!whatsapp && <IconButton icon={MessageCircle} label={`واتساب ${order.customer_name} برسالة الشحن`} disabled={!whatsapp}
        onPress={() => { setLinkFailed(false); void Linking.openURL(whatsapp).catch(() => setLinkFailed(true)); }} />}
    </View>
    {linkFailed && <Banner tone="warning" message="تعذّر فتح واتساب. استخدمي «شارك مع الزبون» بدلاً منه." />}
    {viewer && <ReceiptViewer ensure={ensure} initial={viewer} onClose={() => setViewer(undefined)} />}
    {shareOpen && <ShareSheet order={order} message={message} ensure={ensure} onClose={() => setShareOpen(false)} />}
  </View>;
}

function ReceiptViewer({ ensure, initial, onClose }: { ensure: (force?: boolean) => Promise<string>; initial: string; onClose: () => void }) {
  const styles = useStyles(), reduced = useReducedMotionSetting();
  const [url, setUrl] = useState(initial);
  useEffect(() => { void ensure().then(setUrl).catch(() => {}); }, [ensure]);
  // The browser's Back closes the receipt first, like Android's Back.
  useWebBack(true, onClose);
  return <Modal visible onRequestClose={onClose} animationType={reduced ? "none" : "fade"}>
    {/* A Modal is a window of its own: the picture's pinch and pan need their own gesture root. */}
    <GestureHandlerRootView style={styles.full}>
    <SafeAreaView style={styles.full} accessibilityViewIsModal>
      <StatusBar style="light" />
      <View style={styles.fullHeader}>
        <Txt kind="heading" tone="onHero" style={styles.shrink} numberOfLines={1}>إشعار الشحن</Txt>
        <IconButton dark icon={X} label="إغلاق صورة إشعار الشحن" onPress={onClose} />
      </View>
      <Zoomable url={url} label="صورة إشعار الشحن" />
    </SafeAreaView>
    {/* A toast fired while the receipt is open full screen shows above it, not behind its window. */}
    <ToastLayer />
    </GestureHandlerRootView>
  </Modal>;
}

/** Web: the receipt photo as a File, fetched when the sheet opens (a signed address on the storage host, which the CSP's
 *  connect-src allows), so «مشاركة الصورة» can open the browser's share sheet straight from the tap. */
function useReceiptFile(orderNo: number | undefined, ensure: (force?: boolean) => Promise<string>) {
  const [state, setState] = useState<{ attempt: number; phase: "ready" | "failed"; file?: globalThis.File } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    let active = true;
    (async () => {
      const response = await fetch(await ensure(attempt > 0));
      if (!response.ok) throw Error("receipt " + response.status);
      const blob = await response.blob();
      return new globalThis.File([blob], receiptFileName({ order_no: orderNo }), { type: blob.type.startsWith("image/") ? blob.type : "image/jpeg" });
    })().then((file) => { if (active) setState({ attempt, phase: "ready", file }); }, () => { if (active) setState({ attempt, phase: "failed" }); });
    return () => { active = false; };
  }, [attempt, ensure, orderNo]);
  // Until this attempt has answered, it is loading (a retry never shows the previous answer).
  const current = state?.attempt === attempt ? state : null;
  return { phase: current?.phase ?? "loading" as const, file: current?.file, retry: () => setAttempt((n) => n + 1) };
}

function ShareSheet({ order, message, ensure, onClose }: { order: Order; message: string; ensure: (force?: boolean) => Promise<string>; onClose: () => void }) {
  const styles = useStyles();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "success" | "danger"; text: string }>();
  const receipt = useReceiptFile(order.order_no, ensure);
  const [tapAgain, setTapAgain] = useState(false);
  const [save, setSave] = useState<{ file: globalThis.File; reason?: string } | null>(null);
  // Web: the browser's share sheet is open; the button is busy and further taps are ignored until it closes.
  const sharing = usePendingShare();
  const web = Platform.OS === "web";
  const filesShare = web && !!receipt.file && canShareFiles(navigator, [receipt.file]);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setStatus(undefined);
    try { await task(); } catch (error) {
      const cancelled = /cancel|dismiss/i.test((error as Error).message ?? "") || (error as Error).name === "AbortError";
      if (!cancelled) setStatus({ tone: "danger", text: error instanceof ReceiptError ? error.message : "تعذّرت المشاركة. أعيدي المحاولة." });
    } finally { setBusy(false); }
  }
  const sharePhoto = () => run(async () => {
    if (!(await Sharing.isAvailableAsync())) throw Error("المشاركة غير متاحة على هذا الجهاز.");
    const file = await File.downloadFileAsync(await ensure(), new File(Paths.cache, receiptFileName(order)), { idempotent: true });
    await Sharing.shareAsync(file.uri, { mimeType: "image/jpeg", dialogTitle: "مشاركة إشعار الشحن" });
    setStatus({ tone: "success", text: "فُتحت قائمة المشاركة. أرسلي الرسالة المرافقة أيضاً." });
  });
  // Web, inside the tap: the photo fetched when the sheet opened goes to the share sheet with the message; where the
  // browser cannot share pictures it opens to be saved (a long press on iPhone, a download elsewhere).
  const sharePhotoOnWeb = () => {
    const file = receipt.file;
    if (sharing.pending) return;
    if (!file) { if (receipt.phase === "failed") receipt.retry(); return; }
    setStatus(undefined);
    setTapAgain(false);
    if (!filesShare) { setSave({ file }); return; }
    void sharing.run(() => shareFilesNow(navigator, [file], { text: message }))?.then((result) => {
      if (result === "shared") setStatus({ tone: "success", text: "فُتحت قائمة المشاركة. أرسلي الرسالة المرافقة أيضاً." });
      else if (result === "blocked") setTapAgain(true);
      else if (result === "unsupported" || result === "failed") setSave({ file, reason: "تعذّر فتح المشاركة، فاحفظي الصورة وأرسليها مع الرسالة." });
    });
  };
  const shareMessage = () => {
    setStatus(undefined);
    // Called inside the tap (iOS Safari): the browser's share sheet, or the clipboard where there is none.
    void shareText(message).then((result) => {
      const notice = textShareNotice(result);
      if (notice) setStatus({ tone: result === "copied" ? "success" : "danger", text: notice });
    });
  };
  const photoTitle = !web ? "مشاركة الصورة" : sharing.pending ? "المشاركة مفتوحة" : tapAgain ? "اضغطي للمشاركة" : receipt.phase === "ready" && !filesShare ? "حفظ الصورة" : "مشاركة الصورة";
  return <Sheet title="مشاركة إشعار الشحن مع الزبون" busy={busy} onClose={onClose}>
    <Txt kind="small" tone="soft">الرسالة الجاهزة، يمكنك نسخها أو إرسالها كما هي:</Txt>
    <View style={styles.message}><Txt selectable testID="shipping-message">{message}</Txt></View>
    {web && receipt.phase === "failed" && <Banner tone="warning" message="تعذّر تجهيز صورة الإشعار للمشاركة." action={{ title: "إعادة المحاولة", onPress: receipt.retry }} />}
    {tapAgain && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite" testID="shipping-share-again">الصورة جاهزة. اضغطي الزر مرة أخرى لتفتح قائمة المشاركة.</Txt>}
    <Button title={photoTitle} icon={web && receipt.phase === "ready" && !filesShare ? Download : Send} accent={tapAgain && !sharing.pending}
      loading={busy || sharing.pending || (web && receipt.phase === "loading")}
      hint={sharing.pending ? "قائمة المشاركة مفتوحة" : web && receipt.phase === "loading" ? "نجهّز صورة الإشعار" : undefined}
      onPress={() => { if (web) sharePhotoOnWeb(); else void sharePhoto(); }} testID="shipping-share-photo" />
    <Button title="مشاركة الرسالة" variant="secondary" disabled={busy || sharing.pending} onPress={shareMessage} testID="shipping-share-text" />
    {status && <Banner tone={status.tone} message={status.text} />}
    {save && <ImageSaveSheet file={save.file} label={`إشعار شحن الطلب ${order.order_no ?? ""}`.trim()} message={message} reason={save.reason} onClose={() => setSave(null)} />}
  </Sheet>;
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  line: { ...rtlRow, gap: space.xs },
  shrink: { flexShrink: 1, minWidth: 0 }, bold: { fontFamily: "ArabicBold" }, left: { textAlign: "left" },
  ltr: { writingDirection: "ltr", textAlign: "left" },
  outcome: { ...rtlRow, gap: space.sm, padding: space.sm, borderRadius: corners.md },
  head: { ...rtlRow, gap: space.sm },
  pair: { ...rtlRow, justifyContent: "space-between", gap: space.md },
  link: { ...rtlRow, gap: space.xs, minHeight: touch, alignSelf: "flex-end" },
  notice: { gap: space.sm },
  photo: { height: 180, borderRadius: corners.md, overflow: "hidden", backgroundColor: color.surfaceAlt, alignItems: "center", justifyContent: "center" },
  photoState: { alignItems: "center", justifyContent: "center" },
  actions: { ...rtlRow, gap: space.sm },
  updating: { ...rtlRow, gap: space.sm, padding: space.md, borderRadius: corners.md },
  message: { padding: space.md, borderRadius: corners.md, backgroundColor: color.surfaceAlt },
  full: { flex: 1, backgroundColor: color.heroFrom },
  fullHeader: { ...rtlRow, gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
}));
