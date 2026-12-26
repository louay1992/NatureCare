// Door delivery and Sham Cash at checkout and on the order (owner batch, 2 December 2026). The delivery choice with
// its fee confirmation, the home address fields, the payment choice, the order tags, and the prepaid card that shows
// the captain's Sham Cash code with copy, WhatsApp and share. Logic lives in ./checkoutOptions.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, Share, View } from "react-native";
import Animated, { FadeOutUp, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { Banknote, Check, Copy, House, MapPin, MessageCircle, RefreshCw, Share2, Smartphone, Truck } from "lucide-react-native";
import { shareText, textShareNotice } from "../share/shareText";
import { Landing, ChoiceCards, MeaningBadge, SkeletonBlock, StateGlyph } from "@naturecare/ui";
import { Banner, Button, Card, Field, Row, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { usePalette, useCorners } from "../../design/Theme";
import { formatDate, formatMoney } from "../../design/format";
import { Sheet, useSheetClose } from "./controls";
import { service } from "../api";
import { payments } from "../shamCash";
import { allowedMethods, doorProblems, isShipping, paymentGlow, paymentTags, prepaidMessage, shippingCollection, whatsappLink, type CheckoutChoice, type CheckoutOptions, type DoorAddress,
  type OrderPayment, type PaymentCode, type PaymentMethod } from "./checkoutOptions";

const SalePayment = React.lazy(() => import("./SalePayment").then(({ SalePayment: Component }) => ({ default: Component })));
const enter = { from: "below", ms: 240 } as const;
const leave = FadeOutUp.duration(160).reduceMotion(ReduceMotion.System);
const settle = LinearTransition.duration(220).reduceMotion(ReduceMotion.System);
/** An added amount in words («إضافة 1,500 ل.س»): a bare plus sign moves around the digits inside an Arabic line. */
export const plusMoney = (n: number) => "إضافة " + formatMoney(n);

/** «التوصيل إلى شارع عام» or «التوصيل لباب المنزل» (+fee, after a confirmation). */
export function DeliveryModeChoice({ options, choice, onChange }: { options: CheckoutOptions; choice: CheckoutChoice; onChange: (c: CheckoutChoice) => void }) {
  const color = usePalette();
  const [asking, setAsking] = useState(false);
  return <>
    <ChoiceCards label="طريقة التوصيل" value={choice.mode} testID="delivery-mode" onChange={(mode) => {
      if (mode === choice.mode) return;
      if (mode === "door") setAsking(true);
      else onChange({ ...choice, mode: "street" });
    }} options={[
      { key: "street", title: "التوصيل إلى شارع عام", detail: "يلتقي الكابتن الزبون في نقطة استلام على الشارع.", icon: <MapPin size={18} color={color.brand} /> },
      { key: "door", title: "التوصيل لباب المنزل", detail: "يصعد الكابتن إلى باب البيت بعنوان تفصيلي.", note: plusMoney(options.door_fee),
        icon: <House size={18} color={color.brand} />, disabled: !options.door_enabled, reason: options.door_enabled ? undefined : "غير متاح حالياً" },
    ]} />
    {asking && <DoorConfirm amount={options.door_fee} onClose={() => setAsking(false)} onConfirm={() => onChange({ ...choice, mode: "door" })} />}
  </>;
}

function DoorConfirm({ amount, onConfirm, onClose }: { amount: number; onConfirm: () => void; onClose: () => void }) {
  const fee = formatMoney(amount);
  return <Sheet title="التوصيل لباب المنزل" onClose={onClose} footer={<DoorConfirmActions fee={fee} onConfirm={onConfirm} />}>
    <View style={{ alignItems: "center", gap: space.sm }} accessibilityLiveRegion="polite">
      <StateGlyph meaning="attention" size={48} />
      <Txt style={{ textAlign: "center" }} testID="door-confirm-message">سيتم إضافة أجور توصيل إضافية بقيمة {fee} بسبب اختيارك التوصيل لباب المنزل، هل تريد المتابعة؟</Txt>
    </View>
    <Row label="أجور التوصيل لباب المنزل" value={plusMoney(amount)} strong tone="brand" />
    <Txt kind="caption" tone="soft">تُضاف إلى أجرة المنطقة وإلى المطلوب من الزبون، وتذهب للكابتن مع أجرته.</Txt>
  </Sheet>;
}
function DoorConfirmActions({ fee, onConfirm }: { fee: string; onConfirm: () => void }) {
  const close = useSheetClose();
  return <>
    <Button title={`متابعة وإضافة ${fee}`} onPress={() => { onConfirm(); close(); }} />
    <Button title="إبقاء التوصيل إلى الشارع" variant="ghost" onPress={close} />
  </>;
}

/** A shipping area (20261202200000) in place of the delivery choice and the street address: the shipping company carries
 * the order to its branch, the customer collects it there and pays the company in cash. */
export function ShippingNotice({ company, methods = ["cash"] }: { company?: string | null; methods?: PaymentMethod[] }) {
  const color = usePalette(), corners = useCorners();
  const name = company?.trim();
  const cash = methods.includes("cash"), prepaid = methods.includes("shamcash_prepaid");
  const pays = cash && prepaid ? "ويدفع نقداً للشركة أو بشام كاش مسبقاً" : prepaid ? "بعد أن يدفع بشام كاش مسبقاً" : "ويدفع المبلغ نقداً للشركة";
  const text = `تحمل شركة الشحن الطلب إلى فرعها، ويستلمه الزبون من هناك ${pays}. لا حاجة لعنوان في الشارع.`;
  return (
    <Animated.View exiting={leave} layout={settle}><Landing {...enter} testID="shipping-notice" accessible accessibilityLabel={`${name ? "شحن عبر " + name : "شحن"}. ${text}`} style={{ flexDirection: "row-reverse", gap: space.md, padding: space.md, borderRadius: corners.md, backgroundColor: color.brandSoft }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: color.surface }}>
        <Truck size={20} color={color.brand} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt style={{ fontFamily: "ArabicBold" }}>{name ? "شحن عبر " + name : "طلب شحن"}</Txt>
        <Txt kind="small" tone="soft">{text}</Txt>
      </View>
    </Landing></Animated.View>
  );
}

/** The home address, in short fields the captain can read at the door. */
export function DoorFields({ door, onChange, showErrors }: { door: DoorAddress; onChange: (d: DoorAddress) => void; showErrors: boolean }) {
  const problems = showErrors ? doorProblems(door) : {};
  const set = (k: keyof DoorAddress) => (v: string) => onChange({ ...door, [k]: v });
  return (
    <Animated.View exiting={leave} layout={settle}><Landing {...enter} style={{ gap: space.sm }} testID="door-fields">
      <Txt kind="heading">عنوان باب المنزل</Txt>
      <Field label="الحي والشارع" value={door.street} maxLength={200} onChangeText={set("street")} error={problems.street} />
      <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
        <View style={{ flex: 1 }}><Field label="البناء" value={door.building} maxLength={60} onChangeText={set("building")} error={problems.building} /></View>
        <View style={{ flex: 1 }}><Field label="الطابق" value={door.floor} maxLength={20} onChangeText={set("floor")} error={problems.floor} /></View>
        <View style={{ flex: 1 }}><Field label="الشقة (اختياري)" value={door.apartment} maxLength={20} onChangeText={set("apartment")} /></View>
      </View>
      <Field label="علامة مميزة (اختياري)" value={door.landmark} maxLength={200} onChangeText={set("landmark")} />
    </Landing></Animated.View>
  );
}

/** The methods the administration offers for this order. Delivery: cash, or Sham Cash on delivery or prepaid (prepaid
 * needs the area captain's Sham Cash account and a connection). Shipping: cash to the company with its collection fee,
 * or Sham Cash in advance to the administration's code. */
export function PaymentChoice({ options, choice, onChange, offline }: { options: CheckoutOptions; choice: CheckoutChoice; onChange: (c: CheckoutChoice) => void; offline: boolean }) {
  const color = usePalette();
  const methods = allowedMethods(options);
  const shipping = isShipping(options);
  const prepaidReason = options.prepaid_ready === false ? (shipping ? "غير متاح لطلبات الشحن الآن" : "غير متاح لهذه المنطقة الآن")
    : offline ? "يحتاج اتصالاً لعرض رمز الدفع" : undefined;
  if (shipping) return (
    <Animated.View layout={settle} style={{ gap: space.sm }}>
      <ChoiceCards<PaymentMethod> label="طريقة الدفع" value={choice.payment} testID="payment-method" onChange={(payment) => onChange({ ...choice, payment })} options={[
        ...(methods.includes("cash") ? [{ key: "cash" as const, title: "نقداً لشركة الشحن", detail: "يدفع الزبون الإجمالي للشركة عند استلام الطلب من فرعها.", testID: "ship-pay-cash",
          icon: <Banknote size={18} color={color.brand} />, glow: paymentGlow("cash") }] : []),
        ...(methods.includes("shamcash_prepaid") ? [{ key: "shamcash_prepaid" as const, title: "شام كاش مسبقاً", detail: "يحوّل الزبون المبلغ لحساب الإدارة قبل الشحن.", testID: "ship-pay-prepaid",
          icon: <Smartphone size={18} color={color.brand} />, disabled: !!prepaidReason, reason: prepaidReason,
          glow: prepaidReason ? undefined : paymentGlow("shamcash_prepaid") }] : []),
      ]} />
      {choice.payment === "shamcash_prepaid" && <Animated.View exiting={leave}><Landing {...enter}>
        <Banner tone="info" message="بعد إرسال الطلب يظهر رمز شام كاش الإدارة لترسليه للزبون عبر واتساب. تُشحن الطلبية بعد التحقّق من وصول الحوالة. إذا تغيّرت طريقة الدفع لاحقاً إلى نقداً لشركة الشحن تُضاف رسوم التحصيل على الطلب." />
      </Landing></Animated.View>}
    </Animated.View>
  );
  const shamMethods = methods.filter((m) => m !== "cash");
  const sham = choice.payment !== "cash";
  const onlyPrepaid = shamMethods.length === 1 && shamMethods[0] === "shamcash_prepaid";
  const shamReason = !shamMethods.length ? "غير متاح حالياً" : onlyPrepaid ? prepaidReason : undefined;
  const shamDetail = shamMethods.length === 2 ? "عند الاستلام أو دفع مسبق قبل التوصيل." : onlyPrepaid ? "دفع مسبق إلى الوجهة المحدّدة للطلب." : "يحوّل الزبون إلى المحفظة المعروضة عند وصول الطلب.";
  return (
    <Animated.View layout={settle} style={{ gap: space.sm }}>
      <ChoiceCards label="طريقة الدفع" value={sham ? "shamcash" : "cash"} testID="payment-method" onChange={(k) => {
        if (k === "cash") onChange({ ...choice, payment: "cash" });
        else if (!sham && shamMethods.length) onChange({ ...choice, payment: shamMethods[0] });
      }} options={[
        ...(methods.includes("cash") ? [{ key: "cash" as const, title: "نقداً عند الاستلام", detail: "يدفع الزبون المبلغ للكابتن عند التسليم.", icon: <Banknote size={18} color={color.brand} /> }] : []),
        { key: "shamcash" as const, title: shamMethods.length === 1 ? (onlyPrepaid ? "شام كاش مسبقاً" : "شام كاش عند الاستلام") : "شام كاش", detail: shamDetail,
          icon: <Smartphone size={18} color={color.brand} />, disabled: !!shamReason, reason: shamReason },
      ]} />
      {sham && shamMethods.length === 2 && <Animated.View exiting={leave}><Landing {...enter} style={{ gap: space.sm, paddingRight: space.lg }}>
        <ChoiceCards label="توقيت الدفع بشام كاش" value={choice.payment} testID="shamcash-timing" onChange={(payment) => onChange({ ...choice, payment })} options={[
          { key: "shamcash_cod", title: "عند الاستلام", detail: "يحوّل الزبون إلى المحفظة المعروضة عند وصول الطلب." },
          { key: "shamcash_prepaid", title: "دفع مسبق", detail: "ترسلين للزبون تعليمات الدفع بعد إرسال الطلب.",
            disabled: !!prepaidReason, reason: prepaidReason },
        ]} />
      </Landing></Animated.View>}
      {choice.payment === "shamcash_prepaid" && <Animated.View exiting={leave}><Landing {...enter}>
        <Banner tone="info" message="بعد إرسال الطلب يظهر رمز الدفع لترسليه للزبون عبر واتساب. لا يُحصّل الكابتن شيئاً عند الباب بعد تأكيد الدفع." />
      </Landing></Animated.View>}
    </Animated.View>
  );
}

/** Door delivery and payment tags for an order card or detail (nothing for a plain street, cash order). */
export function PaymentTags({ payment, closed = false }: { payment?: OrderPayment | null; closed?: boolean }) {
  const tags = paymentTags(payment, closed);
  if (!tags.length) return null;
  return <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.xs }}>
    {tags.map((t) => <MeaningBadge key={t.key} label={t.label} meaning={t.meaning} icon testID={"payment-tag-" + t.key} />)}
  </View>;
}

/** The delivery and payment rows of an order's amounts. */
export function PaymentRows({ payment, hide }: { payment?: OrderPayment | null; hide: (n: number) => string }) {
  if (!payment) return null;
  return <>
    {payment.delivery_mode === "door" && payment.area_fee != null && <Row label="أجرة المنطقة" value={hide(payment.area_fee)} tone="soft" />}
    {payment.delivery_mode === "door" && <Row label="توصيل لباب المنزل" value={hide(payment.door_fee) === "••••" ? "••••" : plusMoney(payment.door_fee)} tone="soft" />}
    {payment.fulfillment === "shipping" && <CollectionRow method={payment.method} fee={payment.collection_fee} money={hide} />}
    <Row label="طريقة الدفع" value={payment.method_label ?? ""} tone="soft" />
  </>;
}

/** A shipping order's collection fee: its amount and how the company counts it, or 0 and why for Sham Cash prepaid. */
export function CollectionRow({ method, fee, money, base }: { method?: PaymentMethod | null; fee?: number | null; money: (n: number) => string; base?: number }) {
  const line = shippingCollection(method, fee);
  if (!line) return null;
  return <View testID="collection-row" style={{ gap: 2 }}>
    <Row label="رسوم التحصيل" value={money(line.value)} tone={line.value ? "ink" : "success"} />
    <Txt kind="caption" tone="soft">{line.note}{line.value && base != null ? ` (${money(base)}).` : line.value ? "." : ""}</Txt>
  </View>;
}

/** The captain's Sham Cash code for a prepaid order, with copy, WhatsApp and share; then «تم الدفع». */
export function PrepaidCodeCard({ orderId, hideAmounts, refreshKey }: { orderId: string; hideAmounts: boolean; refreshKey?: string }) {
  const color = usePalette();
  const corners = useCorners();
  const [code, setCode] = useState<PaymentCode | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"warning" | "success">("warning");
  const [attempt, setAttempt] = useState(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    let live = true;
    service.paymentCode(orderId).then((c) => { if (live) { setCode(c); setError(""); } })
      .catch((e: Error) => { if (live) setError(e.message || "تعذّر تحميل رمز الدفع."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [orderId, refreshKey, attempt]);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const load = useCallback(() => { setLoading(true); setError(""); setAttempt((n) => n + 1); }, []);
  if (code && code.order_id !== orderId) return error
    ? <Banner tone="warning" message="تعذّر تحميل تفاصيل الدفع." action={{ title: "إعادة المحاولة", onPress: load }} />
    : <SkeletonBlock height={120} />;
  if (code?.tsa_managed) return <React.Suspense fallback={<SkeletonBlock height={120} />}>
    <SalePayment key={orderId} code={code} payments={payments} hidden={hideAmounts} refresh={load} />
  </React.Suspense>;
  const amount = code ? formatMoney(code.total) : "";
  const admin = code?.payee === "administration";
  const message = code?.code ? prepaidMessage(code, amount) : "";
  async function copy() {
    if (!code?.code) return;
    setNotice("");
    setNoticeTone("warning");
    try {
      const clip = Platform.OS === "web" && typeof navigator !== "undefined" ? navigator.clipboard : undefined;
      if (clip) await clip.writeText(code.code);
      else await Share.share({ message: code.code });
      setCopied(true); clearTimeout(copyTimer.current); copyTimer.current = setTimeout(() => setCopied(false), 1800);
    } catch { setNotice("تعذّر النسخ. اضغطي مطوّلاً على الرمز لتحديده."); }
  }
  async function whatsapp() {
    if (!code?.code) return;
    setNotice("");
    setNoticeTone("warning");
    const url = whatsappLink(code.customer_phone, message);
    try { await Linking.openURL(url); } catch { setNotice("تعذّر فتح واتساب. استعملي «مشاركة»."); }
  }
  return (
    <View testID="prepaid-card"><Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
        <Smartphone size={20} color={color.brand} />
        <Txt kind="heading" style={{ flex: 1 }}>دفع مسبق بشام كاش</Txt>
        {code && <MeaningBadge label={code.status === "paid" ? "تم الدفع" : "بانتظار الدفع"} meaning={code.status === "paid" ? "done" : "attention"} icon testID="prepaid-status" />}
      </View>
      {loading && !code && <View style={{ gap: space.sm }} accessibilityLabel="جارٍ تحميل رمز الدفع"><SkeletonBlock height={18} width="60%" /><SkeletonBlock height={56} /><SkeletonBlock height={44} /></View>}
      {!!error && <Banner tone="warning" message={error} action={{ title: "إعادة المحاولة", onPress: load }} />}
      {code?.status === "paid" && <Landing {...enter} style={{ alignItems: "center", gap: space.xs, paddingVertical: space.sm }}>
        <StateGlyph meaning="done" size={48} />
        <Txt kind="heading">{admin ? "أكّدت الإدارة استلام الدفع" : "أكّد الكابتن استلام الدفع"}</Txt>
        {!!code.paid_at && <Txt kind="caption" tone="soft">{formatDate(code.paid_at)} · {admin ? "لا يُحصّل شيء عند الاستلام" : "لا يُحصّل شيء عند الباب"}</Txt>}
      </Landing>}
      {code && code.status !== "paid" && !code.available && <Banner tone="info" message={["delivered", "cancelled", "returned"].includes(code.order_status)
        ? "الطلب مغلق؛ لم يعد رمز الدفع معروضاً." : admin ? "لم تضف الإدارة رمز شام كاش لطلبات الشحن بعد. تواصلي مع الإدارة أو اطلبي تغيير طريقة الدفع إلى النقد لشركة الشحن."
        : "لا يوجد حساب شام كاش لكابتن الطلب حالياً. تواصلي مع الإدارة أو اطلبي من الكابتن تغيير طريقة الدفع."} />}
      {code?.available && !!code.code && <Landing {...enter} style={{ gap: space.sm }}>
        <Row label="المطلوب تحويله" value={hideAmounts ? "••••" : amount} strong tone="brand" />
        <View style={{ borderRadius: corners.md, borderWidth: 1.5, borderStyle: "dashed", borderColor: color.brand, backgroundColor: color.brandSoft, padding: space.md, gap: 2 }}>
          <Txt kind="caption" tone="soft">{admin ? "رمز شام كاش للإدارة (طلبات الشحن)" : "رمز شام كاش لكابتن الطلب"}</Txt>
          <Txt selectable testID="prepaid-code" style={{ fontFamily: "ArabicBold", fontSize: 22, lineHeight: 34, textAlign: "center", writingDirection: "ltr", letterSpacing: 1 }}>{code.code}</Txt>
          {!!code.account_name && <Txt kind="small" tone="soft" style={{ textAlign: "center" }}>باسم {code.account_name}</Txt>}
        </View>
        <Button icon={MessageCircle} title="إرسال الرمز للزبون عبر واتساب" onPress={() => void whatsapp()} />
        <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
          <View style={{ flex: 1 }}><Button icon={copied ? Check : Copy} variant="secondary" title={copied ? "نُسخ الرمز" : "نسخ الرمز"} onPress={() => void copy()} /></View>
          <View style={{ flex: 1 }}><Button icon={Share2} variant="secondary" title="مشاركة" onPress={() => {
            setNotice("");
            void shareText(message).then((result) => {
              const text = textShareNotice(result);
              if (text) { setNoticeTone(result === "copied" ? "success" : "warning"); setNotice(text); }
            });
          }} /></View>
        </View>
        <Txt kind="caption" tone="soft">{admin ? "بعد التحويل تؤكد الإدارة الدفع، فتتحول الحالة إلى «تم الدفع» وتُشحن الطلبية."
          : "بعد التحويل يؤكد الكابتن الدفع، فتتحول الحالة إلى «تم الدفع» ويصلك إشعار."}</Txt>
      </Landing>}
      {!!notice && <Txt kind="small" tone={noticeTone} accessibilityLiveRegion="polite">{notice}</Txt>}
      {code && code.status !== "paid" && <Button icon={RefreshCw} variant="ghost" small title="تحديث حالة الدفع" loading={loading} onPress={load} />}
    </Card></View>
  );
}
