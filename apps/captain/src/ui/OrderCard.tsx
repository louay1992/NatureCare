import { SavingCue } from "./OrderFeedback";
import { RoutePin } from "./RoutePin";
import { useTapGuard } from "./useTapGuard";
import { useAnimatedRef } from "react-native-reanimated";
import { ProductCheck } from "./OrderChecks";
import { CustomerReply } from "./CustomerReply";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { isShipping, shippingActionLabel, shippingAmounts, shippingOps, trackingLink } from "../domain/shipping";
import { ShippingBadge } from "./ShippingBadge";
import { isResting } from "./shippingBadgeCore";
import React, { useContext, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Platform,
  Pressable,
  View,
  Linking,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Text, Icon, useTheme, useMotion, UiContext, Motion, toneColors, useFit } from "./primitives";
import { lineOf } from "./face";
import { useAnimatedValue } from "./animation";
import { SwipeActions } from "@naturecare/ui/src/SwipeActions";
import { CustomerChannelMark, DuplicateMark, duplicateNumbers, ease, isCustomerChannel, isTrustedCustomer, TrustedMark } from "@naturecare/ui";
import { OfferLine } from "./OfferLine";
import { PackLine } from "./PackLine";
import { isFreeItem, orderOfferLine } from "../domain/offers";
import { sachetMark } from "../domain/packs";
import { LongPressMenu, MoreButton, type MenuAction } from "./motion";
import { WalletPaidNote } from "./WalletNote";
import { PaymentPills } from "./PaymentSheets";
import { PlanBadge } from "./OrderLens";
import { HoldStrip } from "./StockHold";
import type { StockHold } from "../domain/supply";
import { ReadyStrip, WaitStrip } from "./WaitSupply";
import type { OrderWaitLine } from "../domain/wait-supply";
import { canEditItems, canHandOff } from "../domain/operations";
import type { Order, PriceRequest, Status, Stock } from "../domain/types";
import {
  cashDue,
  date,
  money,
  primaryAction,
  orderActionAllowed,
  statusLook,
  whatsapp,
  mapLink,
  ascii,
  openStatuses,
  adminPayment,
  awaitingPayment,
  canOpenPayment,
  paymentAction,
  canChangePayment,
  collectLabel,
  doorLine,
  fulfillmentNote,
  cardAge,
  cardTimes,
} from "../domain/model";
import { changeSummary, customerAsked, isDue, relative, unseen, when as at, windowLabel, type Decision, type Followup, type RevisionAlert } from "../domain/operations34";
import { cleanAddress, destination as savedDestination, fullAddress } from "../domain/location";
import { countAr, PIECES } from "../domain/arabic";

/** What 3.4 adds to a card: follow-ups, the latest edit, a decision and the area names. */
export interface CardOps {
  call?: Followup;
  postpone?: Followup;
  revision?: RevisionAlert;
  decision?: Decision;
  area?: string | null;
  province?: string | null;
  now: number;
}
export type OpsAction = "call" | "postpone" | "resume" | "decision" | "revision" | "whatsapp" | "outcome";
/** The expand chevron turns with the card (down when closed, up when open), at once when motion is reduced. */
function Turn({ open, children }: { open: boolean; children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(open ? 1 : 0);
  useEffect(() => {
    if (motion) Animated.timing(v, { toValue: open ? 1 : 0, duration: 200, easing: ease.out, useNativeDriver: Platform.OS !== "web" }).start();
    else v.setValue(open ? 1 : 0);
  }, [open, motion, v]);
  return <Animated.View style={{ transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>{children}</Animated.View>;
}
/** A small pin with a 44 touch area when a location is saved; a muted marker (not a button) otherwise. */
function Pin({ saved, onPress }: { saved: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const bounce = useAnimatedValue(1);
  if (!saved) return <Icon name="pin" size={15} color={colors.muted} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="فتح الموقع المحفوظ في الخرائط"
      onPress={() => {
        if (motion) Animated.sequence([Animated.timing(bounce, { toValue: 0.82, duration: 80, useNativeDriver: Platform.OS !== "web" }),
          Animated.spring(bounce, { toValue: 1, speed: 24, bounciness: 14, useNativeDriver: Platform.OS !== "web" })]).start();
        onPress();
      }}
      hitSlop={10}
      style={({ pressed }) => ({ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? colors.pressed : colors.soft })}
    >
      <Animated.View style={{ transform: [{ scale: bounce }] }}>
        <Icon name="pin" size={15} color={colors.primary} />
      </Animated.View>
    </Pressable>
  );
}
export function OrderCard({
  order: o,
  express,
  customerReply,
  joined,lead=false,onDoor,onDial,showArea=false,
  stock,
  currency,
  business,
  country,
  captain,
  requests,
  changing,
  actionsDisabled,
  onAction,
  onDetail,
  onStatus,
  onError,
  onHandoff,
  onEdit,
  ops,
  onOps,
  onPlan,
  shippingCompany,
  shippingVisible = true,
  shippingDue,
  shippingMatch = false,
  shippingReminded = false,
  onReassign,
  onRemind,
  hold,
  onHold,
  wait,
  onWait,
  ready = false,
  onReady,
  onPayment,
  statusShown = true,
  inset = 0,
}: {
  order: Order;
  /** What stands around the card beyond the page's margins, as in the preview of the settings. */
  inset?: number;
  express?: "offered" | "rapid";
  customerReply?: OrderReply;
  joined?: "last" | "middle";
  showArea?:boolean;
  lead?:boolean;
  onDoor?:(order:Order)=>void;
  onDial?:(order:Order)=>void;
  stock?:Stock[];
  currency: string;
  business: string;
  country: string;
  captain: string;
  requests: PriceRequest[];
  changing: boolean;
  actionsDisabled: boolean;
  onAction: (o: Order, k: Status) => void;
  onDetail: (o: Order) => void;
  onStatus: (o: Order) => void;
  onError: (e: string) => void;
  onHandoff?: (o: Order) => void;
  onEdit?: (o: Order) => void;
  ops?: CardOps;
  onOps?: (kind: OpsAction, o: Order) => void;
  /** 3.7: opens the captain's private note and planned time of an order in delivery. */
  onPlan?: (o: Order) => void;
  /** Shipping orders: the company's name and tracking template (optional; the details just omit them). */
  shippingCompany?: { name?: string | null; tracking_url_template?: string | null } | null;
  /** Shipping orders: false while the card is off screen, so its glyph does not play. */
  shippingVisible?: boolean;
  /** Shipping orders: the server due state (captain_shipping_due) of this order; adds the due chip. */
  shippingDue?: { state: "pickup" | "return" } | null;
  /** Shipping orders: a parcel at the company can be swapped with this order (client hint, domain/shipping-match): adds a chip. */
  shippingMatch?: boolean;
  /** Shipping orders: the customer was reminded to collect today (a small marker). */
  shippingReminded?: boolean;
  /** Shipping orders: opens «استبدال المستلم» (card menu and the match chip). */
  onReassign?: (o: Order) => void;
  /** Shipping orders due for pickup: opens WhatsApp with the reminder message for this customer. */
  onRemind?: (o: Order) => void;
  /** The order waits for stock (server stock holds): the strip opens the supply and confirm actions. */
  hold?: StockHold;
  onHold?: (o: Order) => void;
  /** Confirmed «بانتظار التوفّر» (captain_wait_supply): the products and their routes; replaces the hold strip. */
  wait?: OrderWaitLine[];
  onWait?: (o: Order) => void;
  /** The products of a waiting order reached his warehouse: «تم تأكيد توفّر المنتجات» until he hides it. */
  ready?: boolean;
  onReady?: (o: Order) => void;
  /** Sham Cash (20261202150000): confirm a prepaid payment or change the payment method. */
  onPayment?: (kind: "confirm" | "method", o: Order) => void;
  /** False when the list is already filtered to this order's state: the card does not say «جديد» again. */
  statusShown?: boolean;
}) {
  const { colors, s } = useTheme();
  const route=useContext(RoutePin);
  const motion=useMotion();
  const protectedGroup=useAnimatedRef<View>();
  const {events,isTap,moved,hold:holdUntilRelease}=useTapGuard();
  const [images,setImages]=useState(false);
  const { prefs } = useContext(UiContext),
    [expanded, setExpanded] = useState(prefs.cards === "detailed"),
    [copied, setCopied] = useState(false);
  const { width, fontScale } = useWindowDimensions(), fit = useFit();
  const wideText =
    width / (fontScale * (prefs.font === "large" ? 1.15 : 1)) < 310;
  const address = cleanAddress(o.customer_address) || doorLine(o.door_address);
  // A pin only when a location was saved (coordinates or a known maps link); text addresses are copied instead.
  const saved = savedDestination(o.map_url);
  const destination = saved ? (saved.kind === "coords" ? saved.url : saved.url) : o.map_url?.trim() || address ? mapLink(o) : null;
  const copyText = fullAddress(o, ops?.area, ops?.province);
  const dial = ascii(o.customer_phone || "").replace(/[^+0-9]/g, "");
  const pieces = o.order_items.reduce(
    (total, item) => total + Number(item.qty),
    0,
  );
  const isOpen = openStatuses.includes(o.status);
  const stopped = customerReply?.approval === "dispute" || customerReply?.approval === "unknown" || customerReply?.review;
  const waiting = stopped;
  const full = expanded,
    k = statusLook(o),
    proposedAction = primaryAction(o.status),
    action =
      // A resting shipping stage (delivered by the carrier, return received) offers no action at all.
      proposedAction && !(waiting && (proposedAction === "in_delivery" || proposedAction === "delivered")) && orderActionAllowed(o, proposedAction) && !(isShipping(o) && o.shipping_stage && isResting(o.shipping_stage))
        ? proposedAction
        : null,
    pending = requests.find(
      (r) => r.order_id === o.id && r.status === "pending",
    );
  const shipping = isShipping(o) && !!o.shipping_stage;
  const shippingMoves = isShipping(o) ? shippingOps(o).length : 0;
  const shippingLabel = isShipping(o) ? shippingActionLabel(o) ?? "تفاصيل الشحنة" : null;
  const trackUrl = isShipping(o) ? trackingLink(shippingCompany?.tracking_url_template, o.waybill_no) : null;
  const offer = express === "offered" && !shipping && action === "in_delivery";
  const actionLabel = changing
    ? "جارٍ الحفظ…"
    : offer ? "مراجعة العرض"
    : shippingLabel && action !== "assigned"
      ? shippingLabel
    : action === "in_delivery"
      ? o.status === "assigned"
        ? "ابدأ التوصيل"
        : "إعادة المحاولة"
      : action === "assigned"
        ? "استرجاع الطلب"
        : "تم التسليم";
  // A shipping order with no move left (stage resting or not in delivery) keeps a calm, outlined «details» button.
  const quiet = isShipping(o) && shippingMoves === 0 && !changing;
  const travelIcon = isShipping(o) ? "truck" : "motorcycle";
  const contactButtons = [
    {
      label: "اتصال",
      icon: "phone",
      url: dial ? "tel:" + dial : null,
      color: colors.primary,
    },
    {
      label: "واتساب",
      icon: "wa",
      url: dial
        ? whatsapp(o, captain, business, currency, country || "963")
        : null,
      color: colors.green,
    },
    // With a saved location the pin beside the address opens it: no second maps button.
    ...(saved ? [] : [{ label: "الخريطة", icon: "pin", url: destination, color: colors.primary }]),
  ];
  const link = (url: string) => {
    if (url.startsWith("tel:") && onDial && !isShipping(o) && isOpen) return onDial(o);
    void Linking.openURL(url).catch(() => onError("تعذّر فتح الرابط"));
  };
  // The saved destination: the maps app through geo:, then the web map when no app takes it.
  const openPin = () => {
    if (!saved) return;
    const fallback = saved.kind === "coords" ? saved.fallback : saved.url;
    void Linking.openURL(saved.url).catch(() => Linking.openURL(fallback).catch(() => onError("لا يوجد تطبيق خرائط؛ انسخ العنوان بدلاً من ذلك")));
  };
  const [amountCopied,setAmountCopied] = useState(false);
  useEffect(()=>{
    if (!amountCopied) return;
    const timeout=setTimeout(()=>setAmountCopied(false),1500);
    return ()=>clearTimeout(timeout);
  },[amountCopied]);
  const canCopyAmount=!prefs.hideBalance&&!stopped&&!awaitingPayment(o)&&o.payment_status!=="paid"&&(isShipping(o)||cashDue(o)>0);
  const copyAmount = () => {
    if (!canCopyAmount) return;
    void Clipboard.setStringAsync(String(isShipping(o)?Number(o.total):cashDue(o))).then(()=>{
      AccessibilityInfo.announceForAccessibility?.("تم نسخ المبلغ");
      setAmountCopied(true);
      if (prefs.haptics&&Platform.OS!=="web") void Haptics.selectionAsync().catch(()=>{});
    }).catch(()=>onError("تعذّر نسخ المبلغ"));
  };
  const amountActions=canCopyAmount?{onLongPress:()=>holdUntilRelease(copyAmount),delayLongPress:400,
    accessibilityHint:"اضغط مطولاً لنسخ المبلغ",
    accessibilityActions:[{name:"copy",label:"نسخ المبلغ"}],onAccessibilityAction:copyAmount}:{};
  const copyAddress = () => {
    if (!copyText) return onError("لا يوجد عنوان مسجّل للنسخ");
    void Clipboard.setStringAsync(copyText)
      .then(() => {
        AccessibilityInfo.announceForAccessibility?.("تم نسخ العنوان");
        if (prefs.haptics && Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => onError("تعذّر النسخ"));
  };
  const t = toneColors(colors, k.tone);
  const copy = (value: string, what: string) =>
    void Clipboard.setStringAsync(value)
      .then(() => AccessibilityInfo.announceForAccessibility?.("نُسخ " + what))
      .catch(() => onError("تعذّر النسخ"));
  // Density (3.3.0): comfortable ≈ 2 cards a screen, compact ≈ 3, dense ≈ 4 on a 360 phone.
  const density = prefs.cardDensity,
    dense = density === "dense",
    comfy = density === "comfortable";
  const hasReply = !!customerReply && !isShipping(o) && isOpen;
  const compactReply=hasReply&&!comfy;
  const previousTotal=unseen(ops?.revision)?ops?.revision?.changes.find(c=>c.field==="total")?.before:undefined;
  const changed=typeof previousTotal==="number"&&previousTotal!==Number(o.total);
  // The customer asked to be called («أنا متاح الآن»): her call says so, with the time that suits her.
  const asked=ops?.call?customerAsked(ops.call,ops.now):null;
  const dueCall=compactReply&&!stopped&&!ops?.postpone&&ops?.call&&isDue(ops.call,ops.now)&&dial
    ? asked ? "اتصل بالزبون" : "حان الاتصال · "+at(ops.call.due_at,ops.now).replace(/^اليوم، /,"") : undefined;
  const checkRevision=changed&&onOps&&!stopped;
  const atDoor=!!onDoor&&action==="delivered"&&!stopped&&!hold&&!wait?.length&&!ops?.postpone&&!unseen(ops?.revision);
  const pinAllowed=route&&!waiting&&!awaitingPayment(o)&&!!action&&!hold&&!wait?.length&&!ops?.postpone&&!unseen(ops?.revision)&&(o.status==="assigned"||o.status==="in_delivery");
  const leadDoor=lead&&atDoor;
  const shortcut=leadDoor?"عند الباب":stopped?"سبب الإيقاف":checkRevision?"مراجعة التعديل":dueCall||(action?actionLabel:"فتح الطلب");
  const nameSize = dense ? 16 : comfy ? 20 : 18,
    amountSize = dense ? 17 : comfy ? 20 : 18,
    btn = 48,
    room = width / (fontScale * (prefs.font === "large" ? 1.15 : 1)),
    // Reserve room for the full Arabic CTA and the optional flag label.
    // Contacts beyond this budget remain available from the overflow menu.
    contactsShown = dense || room < 356 ? 1 : room < 454 ? 2 : 3,
    // «الحالة» is said beside its flag wherever it fits, so the button is not a riddle (owner's review, 8 December 2026).
    statusLabel = !dense && room >= (comfy ? 380 : 400);
  const actionBusy = !!changing;
  const actionLocked = actionBusy || (!leadDoor && !!action && actionsDisabled && !checkRevision && !dueCall);
  const review = action === "delivered" && !leadDoor && !stopped && !checkRevision && !dueCall && !actionBusy;
  const shortcutText = actionBusy ? "جارٍ الحفظ…" : review ? (awaitingPayment(o) ? "تحقّق من الدفع" : "تأكيد التسليم") : shortcut;
  const prominent = (lead || review) && !stopped && !checkRevision;
  const shortcutInk = stopped ? colors.red : prominent ? "#fff" : checkRevision ? colors.warning : colors.primary;
  const displayAmount = isShipping(o) || adminPayment(o) ? Number(o.total) : cashDue(o);
  const totalText = money(displayAmount, "");
  const amountWithCurrency = money(displayAmount, currency);
  // Web has no adjustsFontSizeToFit. Use the whole line on small phones
  // rather than clipping the last digits or the currency on a long total.
  const stackedAmount = room < 296 || (amountWithCurrency.length > 14 && room < 384)
    || (amountWithCurrency.length > 12 && room < 348) || (amountWithCurrency.length > 18 && room < 456);
  // What the name and the amount share: the page's margins, the card's own, and its two edges are taken off.
  const line = Math.min(width, 760) - 24 - inset - 2 * (dense ? 12 : comfy ? 16 : 12) - 2;
  const showAddress = prefs.cardAddress,
    showNote = prefs.cardNote,
    showContacts = prefs.cardContacts,
    showItems = prefs.cardItems,
    note = fulfillmentNote(o)?.trim();
  // «منذ 14 د» within the hour, then the time today and the short date before (owner's review, 8 December 2026).
  const when = cardAge(o.created_at, ops?.now);
  // The card's other actions in one menu (long press or «⋯»), in sections, without what the card already shows
  // (owner's review, 8 December 2026: twelve rows, three of them the card's own buttons).
  const onCard = new Set(showContacts ? contactButtons.slice(0, shipping || compactReply ? 1 : contactsShown).map((b) => b.icon) : []);
  const G = { ship: "الشحنة", talk: "تواصل ونسخ", order: "الطلب", follow: "المتابعة" };
  const actions: MenuAction[] = [
    ...(atDoor?[{group:G.order,label:"عند الباب",icon:"home",onPress:()=>onDoor(o)}]:[]),
    ...(pinAllowed?[{group:G.order,label:route.id===o.id?"إلغاء التثبيت":"تثبيت كمحطة تالية",icon:"pin",onPress:()=>route.toggle(o)}]:[]),
    // Shipping: the same path as the card's main button (no second button on the card), then tracking and the waybill.
    ...(isShipping(o) && action && !actionsDisabled
      ? [{ group: G.ship, label: shippingActionLabel(o) ?? "تفاصيل الشحنة", icon: "truck", onPress: () => onAction(o, action) }] : []),
    ...(onRemind && isShipping(o) && shippingDue?.state === "pickup" && o.customer_phone && !actionsDisabled
      ? [{ group: G.ship, label: shippingReminded ? "ذكّر الزبون مجدداً" : "ذكّر الزبون بالاستلام", icon: "wa", onPress: () => onRemind(o) }] : []),
    ...(onReassign && isShipping(o) && shippingMoves && shippingOps(o).includes("reassign") && !actionsDisabled
      ? [{ group: G.ship, label: "استبدال المستلم", icon: "swap", onPress: () => onReassign(o) }] : []),
    ...(trackUrl ? [{ group: G.ship, label: "تتبّع الشحنة", icon: "pin", onPress: () => link(trackUrl) }] : []),
    ...(isShipping(o) && o.waybill_no ? [{ group: G.ship, label: "نسخ رقم البوليصة", icon: "copy", onPress: () => copy(o.waybill_no!, "رقم البوليصة") }] : []),
    ...contactButtons.filter((b) => b.url && !onCard.has(b.icon)).map((b) => ({ group: G.talk, label: b.label, icon: b.icon, onPress: () => link(b.url!) })),
    ...(o.customer_phone ? [{ group: G.talk, label: "نسخ رقم الزبون", icon: "phone", onPress: () => copy(o.customer_phone, "الرقم") }] : []),
    ...(copyText ? [{ group: G.talk, label: "نسخ العنوان", icon: "copy", onPress: copyAddress }] : []),
    ...(onOps && isOpen && !actionsDisabled && (o.status === "no_answer" || o.status === "closed")
      ? [{ group: G.talk, label: "رسالة واتساب للزبون", icon: "wa", onPress: () => onOps("whatsapp", o) }] : []),
    ...(compactReply ? [
      {group:G.order,label:full?"طي المنتجات":"توسيع الطلب",icon:"box",onPress:()=>setExpanded(!full)},
      ...(action&&!actionsDisabled?[{group:G.order,label:actionLabel,icon:travelIcon,onPress:()=>offer?onDetail(o):onAction(o,action)}]:[]),
      ...(saved?[{group:G.talk,label:"فتح الموقع المحفوظ في الخرائط",icon:"pin",onPress:openPin}]:[]),
    ]:[]),
    { group: G.order, label: "تفاصيل الطلب", icon: "eye", onPress: () => onDetail(o) },
    ...(wait?.length && onWait ? [{ group: G.order, label: "طرق توفير المنتجات", icon: "store", onPress: () => onWait(o) }] : []),
    ...(hold && onHold ? [{ group: G.order, label: "إجراء توفر المخزون", icon: "box", onPress: () => onHold(o) }] : []),
    ...(onEdit && canEditItems(o) && !actionsDisabled ? [{ group: G.order, label: "تعديل المنتجات", icon: "edit", onPress: () => onEdit(o) }] : []),
    ...(!stopped && onPayment && canOpenPayment(o) && !actionsDisabled ? [{ group: G.order, label: paymentAction(o), icon: adminPayment(o) ? "wallet" : "checkc", onPress: () => onPayment("confirm", o) }] : []),
    ...(!stopped && onPayment && canChangePayment(o) && !actionsDisabled ? [{ group: G.order, label: "تغيير طريقة الدفع", icon: "wallet", onPress: () => onPayment("method", o) }] : []),
    ...(ops?.revision && onOps ? [{ group: G.order, label: "سجل تعديلات الطلب", icon: "edit", onPress: () => onOps("revision", o) }] : []),
    ...(isOpen && !actionsDisabled ? [{ group: G.follow, label: "تغيير الحالة أو ملاحظة", icon: "flag", onPress: () => onStatus(o) }] : []),
    ...(onOps && isOpen && !actionsDisabled
      ? [
          ...((o.status === "no_answer" || o.status === "closed") ? [
            { group: G.follow, label: ops?.call ? "تعديل موعد الاتصال" : "ذكّرني أتصل", icon: "hourglass", onPress: () => onOps("call", o) },
          ] : []),
          ops?.postpone
            ? { group: G.follow, label: "تعديل التأجيل", icon: "calendar", onPress: () => onOps("postpone", o) }
            : { group: G.follow, label: "أجّل لوقت متفق عليه", icon: "calendar", onPress: () => onOps("postpone", o) },
          ...(ops?.postpone ? [{ group: G.follow, label: "استئناف الطلب الآن", icon: travelIcon, onPress: () => onOps("resume", o) }] : []),
          { group: G.follow, label: "بحاجة قرار من الإدارة", icon: "msg", onPress: () => onOps("decision", o) },
        ]
      : []),
    ...(onPlan && o.status === "in_delivery" && !actionsDisabled
      ? [{ group: G.follow, label: o.captain_note || o.captain_eta ? "تعديل ملاحظتي ووقتي" : "ملاحظتي ووقتي", icon: "hourglass", onPress: () => onPlan(o) }] : []),
    ...(onHandoff && canHandOff(o) && !actionsDisabled ? [{ group: G.follow, label: "إسناد لكابتن آخر", icon: "swap", onPress: () => onHandoff(o) }] : []),
  ];
  const badge = (
    <View style={[s.row, { backgroundColor: t.fill, borderRadius: 11, paddingHorizontal: 9, minHeight: 24, gap: 4, flexShrink: 0 }]}>
      <Icon name={k.icon} size={14} color={t.ink} />
      <Text style={[styles.badge, { color: t.ink }]}>{k.label}</Text>
    </View>
  );
  // Comfortable cards keep the labelled «المنتجات» chip; compact and dense a 44 chevron that turns.
  const expand = comfy ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={full ? "طي الطلب" : "توسيع الطلب"}
      accessibilityState={{ expanded: full }}
      onPress={() => setExpanded(!expanded)}
      hitSlop={6}
      style={({ pressed }) => [s.row, { minHeight: 36, paddingHorizontal: 10, borderRadius: 18, gap: 4, backgroundColor: pressed ? colors.pressed : colors.soft }]}
    >
      <Text style={{ fontSize: 13, color: colors.primary, fontWeight: "700" }}>{full ? "أقل" : "المنتجات"}</Text>
      <Turn open={full}>
        <Icon name="chev" size={14} color={colors.primary} />
      </Turn>
    </Pressable>
  ) : (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={full ? "طي الطلب" : "توسيع الطلب"}
      accessibilityState={{ expanded: full }}
      onPress={() => setExpanded(!expanded)}
      // One shape open or closed: only the chevron turns (owner's review, 8 December 2026).
      style={({ pressed }) => [{ width: 44, height: 44, marginVertical: -10, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: pressed ? colors.soft : "transparent" }]}
    >
      <Turn open={full}>
        <Icon name="chev" size={16} color={colors.primary} />
      </Turn>
    </Pressable>
  );
  const orderNumber = <Text testID={"card-number-"+o.id} accessibilityLabel={"الطلب رقم "+o.order_no}
    style={{fontWeight:"700",fontSize:dense?14:15,lineHeight:dense?21:24,letterSpacing:.15,
      paddingHorizontal:6,borderRadius:7,backgroundColor:colors.soft,color:colors.primary,
      fontVariant:["tabular-nums"],writingDirection:"ltr",flexShrink:0}}>{"\u2066#"+o.order_no+"\u2069"}</Text>;
  const atRisk = !!customerReply?.risk;
  const expressInk = atRisk ? colors.red : colors.warning;
  const expressLabel=express&&!isShipping(o)?<View testID={"card-express-"+o.id} style={[s.row,
    {gap:4,borderRadius:8,paddingHorizontal:7,backgroundColor:atRisk?colors.dangerFill:colors.warningFill,minHeight:24}]}>
    <Icon name={atRisk?"hourglass":"motorcycle"} size={15} color={expressInk}/>
    <Text accessibilityLabel={atRisk?"توصيل سريع، اقتربت المهلة":"توصيل سريع"}
      style={{fontSize:12.5,fontWeight:"700",color:expressInk}}>توصيل سريع</Text>
  </View>:null;
  return (
    <LongPressMenu holdConsumed={moved} title={`الطلب #${o.order_no} · ${o.customer_name}`} actions={actions}
      head={{
        name: o.customer_name,
        number: String(o.order_no),
        status: { label: k.label, ink: t.ink, fill: t.fill },
        amount: money((isShipping(o) || adminPayment(o)) ? Number(o.total) : cashDue(o), currency),
        amountLabel: isShipping(o) ? shippingAmounts(o).headline : collectLabel(o, isOpen),
        place: address,
      }}>
      {(openMenu) => {
        const labelled=!dense&&(!lead||room>=355);
        const toolWidth=labelled&&room>=370?54:48;
        const caption=(label:string)=>labelled?<Text maxFontSizeMultiplier={1.1} style={{fontWeight:"700",fontSize:12,color:colors.primary}}>{label}</Text>:null;
        const callButton=showContacts&&!!dial&&<Pressable accessibilityRole="button" accessibilityLabel="اتصال" onPress={e=>{if(isTap(e))link("tel:"+dial)}}
          style={({pressed})=>[styles.quick,{width:toolWidth,borderRadius:12,backgroundColor:pressed?colors.soft:undefined,transform:[{scale:motion && pressed ? .95 : 1}]}]}>{labelled?<Icon name="phone" size={18}/>:<View style={[styles.quickPhone,{backgroundColor:colors.successFill}]}><Icon name="phone" size={18} color={colors.green}/></View>}{caption("اتصال")}</Pressable>;
        const tools=compactReply?<View style={[s.row,{gap:0},dense&&{flex:1,justifyContent:"space-around"}]}>
          {callButton}
          {!!o.order_items.length&&<Pressable accessibilityRole="button" testID={"card-eye-"+o.id} accessibilityLabel={"صور منتجات الطلب "+o.order_no}
            onPress={e=>{if(isTap(e))setImages(true)}} style={({pressed})=>[styles.quick,{width:toolWidth,borderRadius:12,backgroundColor:pressed?colors.soft:undefined,transform:[{scale:motion && pressed ? .95 : 1}]}]}><Icon name="eye" size={19}/>{caption("الصور")}</Pressable>}

          {lead&&!dense&&destination&&<Pressable accessibilityRole="button" accessibilityLabel="الخريطة" onPress={e=>{if(isTap(e)){if(saved)openPin();else link(destination)}}} style={({pressed})=>[styles.quick,{width:toolWidth,borderRadius:12,backgroundColor:pressed?colors.soft:undefined,transform:[{scale:motion && pressed ? .95 : 1}]}]}><Icon name="pin" size={19}/>{caption("خريطة")}</Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel={"إجراءات الطلب "+o.order_no} onPress={e=>{if(isTap(e))openMenu()}}
            style={({pressed})=>[styles.quick,{width:toolWidth,borderRadius:12,backgroundColor:pressed?colors.soft:undefined,transform:[{scale:motion && pressed ? .95 : 1}]}]}><Icon name="more" size={20}/>{caption("المزيد")}</Pressable>
        </View>:null;
        return (
    // Physical right calls the customer. Physical left opens status. Both stay buttons on the
    // card and rows in its menu; the gesture only saves the reach.
    <SwipeActions
      protectedGroup={hasReply?protectedGroup:undefined}
      testID={"swipe-" + o.id}
      radius={joined?0:20}
      enabled={!changing && prefs.swipeOrder}
      haptics={prefs.haptics} quick={prefs.swipeFast} guardEdges={16}
      back={dial ? { label: "اتصال", icon: <Icon name="phone" size={22} color="#fff" />, color: colors.primary, onAction: () => link("tel:" + dial) } : undefined}
      forward={isOpen && !actionsDisabled ? { label: "تغيير الحالة", icon: <Icon name="flag" size={22} color="#fff" />, color: colors.navy, onAction: () => onStatus(o) } : undefined}
    >
    <View {...events} testID={"order-" + o.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, shadowColor: colors.shadow, paddingHorizontal: dense ? 8 : comfy ? 16 : 12, paddingVertical: dense ? 7 : comfy ? 16 : 10, gap: dense ? 3 : comfy ? 10 : 6 },compactReply&&{gap:0,borderRadius:19,paddingTop:dense?5:8,paddingHorizontal:dense?8:12,paddingBottom:dense?1:8,shadowOpacity:.045},joined&&{
      borderRadius:0,borderTopWidth:0,borderBottomWidth:joined==="last"?1:0,borderColor:colors.primary,elevation:0,shadowOpacity:0,
      borderBottomRightRadius:joined==="last"?16:0,borderBottomLeftRadius:joined==="last"?16:0,paddingHorizontal:width<360?8:dense?10:12,
    },route&&compactReply&&!dense&&{paddingHorizontal:10,paddingTop:7,paddingBottom:4,borderRadius:19},lead&&{borderColor:colors.primary,paddingHorizontal:11,paddingBottom:8,borderRadius:19},compactReply&&stopped&&{borderColor:colors.red}]}>
      {lead&&<View style={[s.row,{gap:5,justifyContent:"flex-start",paddingVertical:1}]}>
        <Icon name="motorcycle" size={16}/><Text style={{fontWeight:"700",fontSize:13,color:colors.primary}}>المحطة التالية</Text>
        <Text numberOfLines={1} style={{flex:1,fontSize:12,fontWeight:"700",color:colors.muted,textAlign:"left"}}>{route?.id===o.id?"مثبّت مؤقتاً":o.captain_eta?"الموعد "+at(o.captain_eta,ops?.now).replace(/^اليوم، /,""):route?.reason}</Text>
      </View>}
      {compactReply?
        <View style={[s.row,{gap:7,minHeight:48},stackedAmount&&{flexDirection:"column",alignItems:"stretch",gap:3}]}>
          <View style={{flex:stackedAmount?undefined:1,minWidth:0}}>
            <Pressable accessibilityRole="button" accessibilityLabel={"تفاصيل الطلب "+o.order_no} onLongPress={()=>holdUntilRelease(openMenu)} delayLongPress={400} onPress={e=>{if(isTap(e))onDetail(o)}}
              style={[s.row,{gap:5,flexWrap:"wrap",minHeight:showAddress?26:48}]}>
              {orderNumber}
              <Text testID={"card-name-"+o.id} style={{fontWeight:"700",fontSize:dense?15:17,flexShrink:1}}>{o.customer_name}</Text>
              {expressLabel}
              {statusShown&&<Text style={{fontSize:12,color:t.ink,backgroundColor:t.fill,fontWeight:"700",paddingHorizontal:7,paddingVertical:3,borderRadius:8}}>{k.label}</Text>}
              <TrustedMark variant="icon" trusted={isTrustedCustomer(o)} play={shippingVisible} testID={"trusted-"+o.id}/>
              <CustomerChannelMark variant="icon" customer={isCustomerChannel(o)} play={shippingVisible} testID={"channel-"+o.id}/>
            </Pressable>
            {showAddress&&<Pressable onPress={e=>{if(isTap(e))onDetail(o)}} onLongPress={()=>holdUntilRelease(copyAddress)} delayLongPress={400}
              accessibilityLabel={copyText||"العنوان غير مكتمل"} accessibilityHint="اضغط مطولاً لنسخ العنوان">
              <View style={[s.row,{gap:4,alignItems:"flex-start",paddingTop:1}]}>
              <View style={{paddingTop:4}}><Icon name={copied?"checkc":"pin"} size={14} color={copied?colors.green:colors.muted}/></View>
              <Text numberOfLines={dense?1:2} style={{flex:1,color:copied?colors.green:colors.muted,fontSize:dense?13:14}}>{copied?"تم نسخ العنوان":(showArea&&ops?.area&&!address?.includes(ops.area)?ops.area+" · ":"")+(address||"العنوان غير مكتمل")}</Text></View>
            </Pressable>}
          </View>
          <Pressable {...amountActions} testID={"card-amount-"+o.id} onPress={e=>{if(isTap(e))onDetail(o)}}
            accessibilityRole="button" accessibilityHint={canCopyAmount?"تفاصيل الطلب أو اضغط مطولاً لنسخ المبلغ":"تفاصيل الطلب"}
            style={[{maxWidth:"45%",alignItems:"flex-start",minHeight:48,justifyContent:"center"},
              stackedAmount&&{...s.row,maxWidth:"100%",flexWrap:"wrap",justifyContent:"space-between",minHeight:48}]}>
            <Text adjustsFontSizeToFit minimumFontScale={.74} numberOfLines={1} style={{fontWeight:"700",fontSize:fit(amountWithCurrency,stackedAmount?line:line*.45,width<360?16:19),
              color:stopped?colors.red:awaitingPayment(o)?colors.warning:colors.primary,fontVariant:["tabular-nums"]}}>
              {stopped?"موقوف":awaitingPayment(o)?"بانتظار الدفع":o.payment_status==="paid"||o.order_source==="personal_wallet"?"مدفوع":prefs.hideBalance?"•••••":<>{totalText}{!!currency&&<Text style={{fontWeight:"700",fontSize:12.04}}>{"\u00a0"+currency}</Text>}</>}
            </Text>
            <Text style={{fontSize:12.5,color:colors.muted}}>{amountCopied?"تم نسخ المبلغ":(canCopyAmount&&!dense?"للتحصيل · ":"")+countAr(pieces,PIECES)}</Text>
          </Pressable>
        </View>:<>
      {/* Head: state, number · time · pieces, and the menu. Dense cards fold this into the name row. */}
      {!dense && (
        <View style={[s.row, { justifyContent: "space-between", gap: 6, minHeight: 28 }]}>
          {orderNumber}
          {!shipping && statusShown && badge}
          {expressLabel}
          <Text numberOfLines={1} style={[styles.caption, { color: colors.muted, flex: 1 }]}>
            {when}
          </Text>
          {!comfy && expand}
          <View style={{ marginVertical: -10, marginLeft: -8 }}>
            <MoreButton label={"إجراءات الطلب " + o.order_no} onPress={openMenu} />
          </View>
        </View>
      )}
      {/* Identity: the name opens the order; the amount sits beside it (one loud element each). */}
      <View style={[s.row, { gap: 8, minHeight: 44 }, stackedAmount && {flexDirection:"column",alignItems:"stretch",gap:0}]}>
        <Pressable accessibilityRole="button" accessibilityLabel={"تفاصيل الطلب " + o.order_no} onLongPress={()=>holdUntilRelease(openMenu)} delayLongPress={400} onPress={e=>{if(isTap(e))onDetail(o)}} style={{ flex: stackedAmount ? undefined : 1, minWidth: 0, minHeight: 44, paddingVertical: dense ? 2 : 6, paddingHorizontal: 6, justifyContent: "center" }}>
          {/* Never cut: the name is how the captain tells orders apart. */}
          <View style={[s.row, { gap: 4 }]}>
            <Text testID={"card-name-" + o.id} style={[styles.name, { fontSize: nameSize, lineHeight: lineOf(nameSize), flexShrink: 1 }]}>
              {o.customer_name}
            </Text>
            {/* Compact and dense cards keep «زبون دائم وموثوق» as the check beside the name, not a row of its own. */}
            {!comfy && <TrustedMark variant="icon" trusted={isTrustedCustomer(o)} play={shippingVisible} testID={"trusted-" + o.id} />}
            {/* «من تطبيق الزبون»: the same, as the bag beside the name. */}
            {!comfy && <CustomerChannelMark variant="icon" customer={isCustomerChannel(o)} play={shippingVisible} testID={"channel-" + o.id} />}
          </View>
          {dense && (
            <View style={[s.row,{gap:5,flexWrap:"wrap"}]}>
              {orderNumber}{expressLabel}
              <Text numberOfLines={1} style={[styles.caption, { color: colors.muted, fontSize: 12, lineHeight: 20, flexShrink:1 }]}>
                {when}{shipping || !statusShown ? "" : " · " + k.label}
              </Text>
            </View>
          )}
        </Pressable>
        <Pressable {...amountActions} style={[{ alignItems: "flex-start", flexShrink: 0, maxWidth: "46%", minHeight:44 },
          stackedAmount && {...s.row, maxWidth:"100%", flexWrap:"wrap", justifyContent:"space-between", paddingHorizontal:6}]}>
          <Text testID={"card-total-"+o.id} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.amount, { color: colors.text, fontSize: fit(amountWithCurrency, stackedAmount ? line - 12 : line * 0.46, amountSize), lineHeight: lineOf(amountSize) }]}>
            {amountWithCurrency}
          </Text>
          <Text numberOfLines={1} style={[styles.caption, { color: colors.muted }, !comfy && { fontSize: 11, lineHeight: 18 }]}>
            {amountCopied?"تم نسخ المبلغ":(isShipping(o) ? shippingAmounts(o).headline : collectLabel(o, isOpen))+" · "+countAr(pieces, PIECES)}
          </Text>
        </Pressable>
      </View>
      </>}
      {/* Another open order has this customer's phone and these products: the captain checks before going. */}
      <DuplicateMark orders={duplicateNumbers(o)} play={shippingVisible} testID={"duplicate-" + o.id} />
      {/* The customer received two or more other orders. */}
      {comfy && <TrustedMark trusted={isTrustedCustomer(o)} play={shippingVisible} testID={"trusted-" + o.id} />}
      {/* The customer confirmed this order herself from the NatureCare store (plan §5.5). */}
      {comfy && <CustomerChannelMark customer={isCustomerChannel(o)} play={shippingVisible} testID={"channel-" + o.id} />}
      <WalletPaidNote order={o} currency={currency} testID={"wallet-note-" + o.id} />
      {wait?.length && isOpen ? <WaitStrip testID={"wait-" + o.id} lines={wait} dense={dense} onPress={() => (onWait ? onWait(o) : onHold && hold ? onHold(o) : onDetail(o))} />
        : hold && isOpen ? <HoldStrip hold={hold} dense={dense} onPress={() => (onHold ? onHold(o) : onDetail(o))} />
        : ready && isOpen ? <ReadyStrip testID={"wait-ready-" + o.id} onDismiss={() => onReady?.(o)} /> : null}
      {/* Door delivery and the payment method; a prepaid order waiting for the money offers «تأكيد الدفع». */}
      <PaymentPills order={o} onConfirm={!stopped && onPayment && canOpenPayment(o) && !actionsDisabled ? () => onPayment("confirm", o) : undefined} />
      {/* 3.7: the captain's plan («المزة · ٤:١٥ م»), on one line; a tap edits it. */}
      {o.status === "in_delivery" && (o.captain_note || o.captain_eta) ? <PlanBadge order={o} now={ops?.now} onPress={onPlan ? () => onPlan(o) : undefined} /> : null}
      {shipping ? (
        <ShippingBadge
          testID={"shipping-" + o.id}
          stage={o.shipping_stage!}
          waybill={o.waybill_no}
          density={density}
          room={room}
          company={shippingCompany?.name}
          visible={shippingVisible}
          trackingUrl={trackUrl}
          onTrack={trackUrl ? () => link(trackUrl) : undefined}
          onCopy={(v) => copy(v, "رقم البوليصة")}
          contact={o.shipping_contact}
          due={shippingDue}
        />
      ) : null}
      {shipping && (shippingReminded || o.receipt_update_pending || (shippingMatch && onReassign)) ? (
        <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
          {shippingMatch && onReassign ? (
            <Pressable testID={"shipping-match-" + o.id} accessibilityRole="button" accessibilityLabel="شحنة مطابقة متاحة، اضغط لاستبدال المستلم" onPress={() => onReassign(o)} hitSlop={{ top: 6, bottom: 6 }}
              style={({ pressed }) => [s.row, { gap: 6, minHeight: 36, paddingHorizontal: 10, borderRadius: 18, backgroundColor: pressed ? colors.soft : colors.infoFill, borderWidth: 1, borderColor: colors.info }]}>
              <Icon name="swap" size={14} color={colors.info} />
              <Text style={{ fontSize: 12, lineHeight: 20, fontWeight: "700", color: colors.info }}>شحنة مطابقة متاحة</Text>
            </Pressable>
          ) : null}
          {o.receipt_update_pending ? (
            <View testID={"shipping-update-" + o.id} accessible accessibilityLabel="حدّث اسم المستلم عند الشركة وصوّر الإشعار المعدّل"
              style={[s.row, { gap: 6, minHeight: 36, paddingHorizontal: 10, borderRadius: 18, backgroundColor: colors.warningFill, borderWidth: 1, borderColor: colors.warning }]}>
              <Icon name="camera" size={14} color={colors.warning} />
              <Text style={{ fontSize: 12, lineHeight: 20, fontWeight: "700", color: colors.warning }}>حدّث إشعار الشحن</Text>
            </View>
          ) : null}
          {shippingReminded ? (
            <View testID={"shipping-reminded-" + o.id} accessible accessibilityLabel="ذُكّر الزبون اليوم" style={[s.row, { gap: 6, minHeight: 36, paddingHorizontal: 10, borderRadius: 18, backgroundColor: colors.successFill }]}>
              <Icon name="checkc" size={14} color={colors.green} />
              <Text style={{ fontSize: 12, lineHeight: 20, fontWeight: "700", color: colors.green }}>ذُكّر اليوم</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {/* 3.4: what needs attention on this order, in one compact row of pills (never a stack of bars). */}
      {ops && onOps && (() => {
        const pills: { key: string; icon: string; text: string; tone: "warning" | "info" | "danger" | "neutral"; kind: OpsAction; label: string }[] = [];
        if (unseen(ops.revision)) pills.push({ key: "rev", icon: "edit", text: compactReply&&changed?(prefs.hideBalance?"تغيّر المبلغ":"كان المطلوب "+money(previousTotal,currency)):changeSummary(ops.revision!.changes, currency, money), tone: "warning", kind: "revision", label: prefs.hideBalance?"مراجعة التعديل":"تعديل على الطلب " + changeSummary(ops.revision!.changes, currency, money) });
        if (ops.decision && ops.decision.status !== "open" && !ops.decision.seen) pills.push({ key: "dec", icon: "msg", text: "ردّت الإدارة — اعرض الرد", tone: "info", kind: "decision", label: "رد الإدارة على طلبك" });
        else if (ops.decision?.status === "open") pills.push({ key: "dec", icon: "msg", text: "بانتظار قرار الإدارة", tone: "neutral", kind: "decision", label: "طلبك بانتظار قرار الإدارة" });
        if (ops.postpone) {
          const p = ops.postpone, due = isDue(p, ops.now);
          pills.push({ key: "pp", icon: "hourglass", text: (due ? "تواصل الآن · " : "مؤجل · ") + windowLabel(p.deliver_from!, p.deliver_to, ops.now) + (p.confirmed ? " · مؤكد" : " · مقترح"),
            tone: due ? "danger" : "info", kind: due ? "outcome" : "postpone", label: "طلب مؤجل، التوصيل " + windowLabel(p.deliver_from!, p.deliver_to, ops.now) });
        } else if (ops.call && (!dueCall || checkRevision || asked)) {
          const due = isDue(ops.call, ops.now);
          if (asked) pills.push({ key: "call", icon: "phone", text: asked.text, tone: "danger", kind: "outcome", label: asked.label });
          else pills.push({ key: "call", icon: "hourglass", text: due ? "حان الاتصال · " + relative(ops.call.due_at, ops.now) : "متابعة " + at(ops.call.due_at, ops.now),
            tone: due ? "danger" : "neutral", kind: due ? "outcome" : "call", label: due ? "حان موعد الاتصال بالزبون" : "موعد الاتصال " + at(ops.call.due_at, ops.now) });
        }
        if (!pills.length) return null;
        return (
          <View style={[s.row, { flexWrap: "wrap", gap: 6 }]}>
            {pills.map((p) => {
              const amountRow = compactReply && changed && p.key==="rev";
              const c = p.tone === "neutral" ? { fill: colors.soft, ink: colors.muted } : toneColors(colors, p.tone);
              return (
                <Pressable
                  key={p.key}
                  testID={"ops-" + p.key + "-" + o.id}
                  accessibilityRole="button"
                  accessibilityLabel={p.label}
                  onPress={() => onOps(p.kind, o)}
                  hitSlop={{ top: 8, bottom: 8 }}
                  style={({ pressed }) => [s.row, { gap: 5, minHeight: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: c.fill, opacity: pressed ? 0.7 : 1, maxWidth: "100%" }, amountRow&&{borderRadius:9,width:"100%",paddingHorizontal:7,minHeight:29}]}
                >
                  <Icon name={p.icon} size={14} color={c.ink} />
                  <Text numberOfLines={amountRow?2:1} style={{ fontSize: 12.5, lineHeight: 21, fontWeight: "700", color: c.ink, flexShrink: 1 }}>{p.text}</Text>
                  {amountRow&&!prefs.hideBalance&&room>=365&&<Text style={{marginRight:"auto",fontSize:12,fontWeight:"700",color:c.ink}}>تغيّر المبلغ</Text>}
                </Pressable>
              );
            })}
          </View>
        );
      })()}
      {/* Dense: one line of where to go, with the expand and the menu at its end. */}
      {!compactReply && dense && (
        <View style={[s.row, { gap: 6, minHeight: 28 }]}>
          <Pin saved={!!saved} onPress={openPin} />
          <Pressable onLongPress={()=>holdUntilRelease(copyAddress)} delayLongPress={400} accessibilityRole="text" accessibilityLabel={copyText || "لا يوجد عنوان مسجّل"}
            accessibilityActions={copyText ? [{ name: "copy", label: "نسخ العنوان" }] : []} onAccessibilityAction={copyAddress} style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[styles.caption, { color: copied ? colors.green : colors.muted, fontSize: 13, lineHeight: 22 }]}>
              {copied ? "تم نسخ العنوان" : showAddress ? address || "لا يوجد عنوان مسجّل" : o.governorate || ""}
            </Text>
          </Pressable>
          {showNote && !!note && (
            <View accessible accessibilityLabel={"ملاحظة الطلب: " + note} style={[s.row, { gap: 4, backgroundColor: colors.warningFill, borderRadius: 10, paddingHorizontal: 6 }]}>
              <Icon name="note" size={13} color={colors.warning} />
              <Text style={{ fontSize: 11, lineHeight: 20, fontWeight: "700", color: colors.warning }}>ملاحظة</Text>
            </View>
          )}
          {expand}
          <View style={{ marginVertical: -10, marginLeft: -8 }}>
            <MoreButton label={"إجراءات الطلب " + o.order_no} onPress={openMenu} />
          </View>
        </View>
      )}
      {comfy && <View style={[s.row, { justifyContent: "flex-start" }]}>{expand}</View>}
      {/* Where to go and what the marketer asked; one line each except in the comfortable card. */}
      {!compactReply && !dense && (showAddress || (showNote && !!note)) && (
        // Comfortable cards show the full address as a way into the order; compact and dense show one line, and the
        // name or «⋯» opens the order.
        <Pressable disabled={!comfy} accessibilityRole={comfy ? "button" : undefined} accessibilityHint={comfy ? "يفتح تفاصيل الطلب كاملة" : undefined} onPress={e=>{if(isTap(e))onDetail(o)}} style={[styles.location, wideText && styles.largeTextLocation, !comfy && { paddingVertical: 0, gap: 2 }]}>
          {showAddress && (
            <View style={[s.row, styles.line]}>
              <Pin saved={!!saved} onPress={openPin} />
              <Pressable onLongPress={()=>holdUntilRelease(copyAddress)} delayLongPress={400} accessibilityLabel={copyText || "لا يوجد عنوان مسجّل"}
                accessibilityHint={copyText ? "اضغط مطولاً لنسخ العنوان" : undefined}
                accessibilityActions={copyText ? [{ name: "copy", label: "نسخ العنوان" }] : []} onAccessibilityAction={copyAddress} style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={comfy ? undefined : 1} style={[styles.address, { color: copied ? colors.green : colors.muted }, !comfy && { fontSize: 14, lineHeight: 24 }]}>
                  {copied ? "تم نسخ العنوان" : address || "لا يوجد عنوان مسجّل"}
                </Text>
              </Pressable>
            </View>
          )}
          {showNote && !!note && (
            <View style={[s.row, styles.line, { backgroundColor: colors.warningFill, borderRadius: comfy ? 12 : 8, padding: comfy ? 8 : 0, paddingHorizontal: comfy ? 8 : 6, alignItems: comfy ? "flex-start" : "center" }]}>
              <Icon name="note" size={15} color={colors.warning} />
              {/* Named «ملاحظة الطلب» everywhere the note appears (2.1.5); shown once, open or closed. */}
              <View style={comfy ? { flex: 1, minWidth: 0 } : [s.row, { flex: 1, minWidth: 0, gap: 6 }]}>
                <Text style={{ fontSize: 12, lineHeight: 20, fontWeight: "700", color: colors.warning }}>ملاحظة الطلب</Text>
                <Text numberOfLines={comfy ? undefined : 1} style={[styles.note, { color: colors.warning }]}>
                  {note}
                </Text>
              </View>
            </View>
          )}
        </Pressable>
      )}
      {compactReply && showNote && !!note && <View style={[s.row,{gap:6,marginTop:4,paddingHorizontal:7,paddingVertical:2,borderRadius:8,backgroundColor:colors.warningFill}]}>
        <Icon name="note" size={14} color={colors.warning}/>
        <Text style={{flex:1,color:colors.warning,fontSize:13}} numberOfLines={dense?1:2}>{note}</Text>
      </View>}
      {showItems && (
        <Text numberOfLines={comfy ? 3 : 1} style={[styles.caption, { color: colors.text, fontSize: 13, lineHeight: 22 }]}>
          {o.order_items.map((i) => `${i.qty}× ${i.products.name}${sachetMark(i.products)}${isFreeItem(i) ? " (هدية)" : ""}`).join("، ")}
        </Text>
      )}
      {leadDoor&&compactReply&&!dense&&dueCall&&<View style={[s.row,{gap:5,paddingVertical:2}]}>
        <Icon name="clock" size={14}/><Text style={{fontWeight:"700",fontSize:13,color:colors.primary}}>{dueCall.replace("اليوم، ","")}</Text>
      </View>}
      {hasReply&&<CustomerReply foldable={compactReply&&!dense} order={o.id} reply={customerReply} disabled={actionsDisabled} protect={protectedGroup}
        adjacent={dense?tools:null} due={!checkRevision?dueCall:undefined} amountChanged={changed&&(!compactReply||room<365)} info={{number:o.order_no,total:o.total,paid:o.payment_status==="paid",area:ops?.area,order:o,currency}}/>}
      {full && (
        <Motion identity={o.id + "expanded"} fill={false}>
          <View style={{ gap: 10 }}>
            {/* The order's times, each named: «أُنشئ 12:28 ص · بدأ التوصيل 12:40 ص». */}
            <View testID={"card-times-" + o.id} style={[s.row, { flexWrap: "wrap", gap: 6 }]}>
              {cardTimes(o, ops?.now).map((x, i) => (
                <View key={x.label} style={[s.row, { gap: 6 }]}>
                  {i > 0 && <View style={{ width: 14, height: 1, backgroundColor: colors.rule }} />}
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: i ? t.ink : colors.muted }} />
                  <Text style={{ fontSize: 12, lineHeight: 20, color: colors.muted }}>{x.label} <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text }}>{x.text}</Text></Text>
                </View>
              ))}
            </View>
            <View style={{ backgroundColor: colors.paper, borderRadius: 14, paddingHorizontal: 12 }}>
              {o.order_items.map((i) => (
                <View key={i.id} style={{ borderBottomWidth: 1, borderColor: colors.hair }}>
                  <View style={[s.row, { paddingVertical: 8 }]}>
                    <Text style={{ fontSize: 13, fontWeight: "700", backgroundColor: colors.soft, color: colors.primary, paddingHorizontal: 8, borderRadius: 8 }}>×{i.qty}</Text>
                    <Text style={{ fontSize: 13, flex: 1 }}>{i.products.name}</Text>
                    {/* A free piece says «هدية», not «0 ل.س». */}
                    <Text style={{ fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"], color: isFreeItem(i) ? colors.primary : undefined }}>{isFreeItem(i) ? "هدية" : money(Number(i.unit_price) * i.qty, currency)}</Text>
                  </View>
                  <PackLine item={i} />
                  <OfferLine item={i} currency={currency} order={o} />
                </View>
              ))}
              {/* A small receipt: labels on one side, amounts lined up on the other, the total last and loudest. */}
              <View testID={"card-receipt-" + o.id} style={{ paddingVertical: 10, gap: 2 }}>
                {(isShipping(o) ? (() => {
                  const a = shippingAmounts(o);
                  return [
                    ["المنتجات", money(a.products, currency)],
                    ["الشحن", money(a.shipping, currency)],
                    ...(a.collection != null && a.collection > 0 ? [["رسوم التحصيل", money(a.collection, currency)]] : []),
                  ];
                })() : [
                  ["المنتجات", money(o.items_total, currency)],
                  ["التوصيل", money(o.delivery_fee, currency)],
                  ...(Number(o.door_fee) > 0 ? [["منها لباب المنزل", money(o.door_fee, currency)]] : []),
                ]).map(([label, value]) => (
                  <View key={label} style={[s.row, { justifyContent: "space-between" }]}>
                    <Text style={{ fontSize: 13, color: colors.muted }}>{label}</Text>
                    <Text style={{ fontSize: 13, fontVariant: ["tabular-nums"], color: colors.text }}>{value}</Text>
                  </View>
                ))}
                {isShipping(o) && <Text style={[s.muted, { fontSize: 12 }]}>{shippingAmounts(o).method}</Text>}
                {!!orderOfferLine(o, currency) && <Text style={{ color: colors.green, fontSize: 13 }} testID={"card-order-offer-" + o.id}>{orderOfferLine(o, currency)}</Text>}
                {/* No room for both: the amount goes to a line of its own, whole. */}
                <View style={[s.row, { justifyContent: "space-between", flexWrap: "wrap", rowGap: 0, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.hair, paddingTop: 6, marginTop: 4 }]}>
                  <Text style={{ fontWeight: "700", fontSize: 15 }}>{isShipping(o) ? (shippingAmounts(o).prepaid ? "الإجمالي" : "على الزبون للشركة") : "المطلوب"}</Text>
                  <Text style={{ fontWeight: "700", fontSize: 20, lineHeight: 32, fontVariant: ["tabular-nums"] }}>{money(isShipping(o) ? shippingAmounts(o).total : adminPayment(o) ? o.total : cashDue(o), currency)}</Text>
                </View>
              </View>
            </View>
            {o.captain_note && o.status !== "delivered" && (
              <View style={s.notice}>
                <Text style={{ fontSize: 13, fontWeight: "700" }}>ملاحظتك · {date(o.captain_note_at || o.status_at)}</Text>
                <Text>{o.captain_note}</Text>
              </View>
            )}
            {pending && (
              <View style={s.notice}>
                <Text style={{ fontSize: 13 }}>
                  بانتظار موافقة الإداري على تعديل السعر: {money(pending.old_total, currency)} ← {money(pending.new_total, currency)}
                </Text>
              </View>
            )}
            {/* The way into the whole order, quiet: the name and «⋯» lead there too. */}
            <Pressable accessibilityRole="button" accessibilityLabel={"كل تفاصيل الطلب " + o.order_no} onPress={e=>{if(isTap(e))onDetail(o)}} hitSlop={6}
              style={({ pressed }) => [s.row, { alignSelf: "flex-start", minHeight: 44, gap: 4, paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 }]}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: colors.primary }}>كل التفاصيل</Text>
              <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={14} color={colors.primary} /></View>
            </Pressable>
          </View>
        </Motion>
      )}
      {/* Actions: the stage's main action, the state, and the contacts the captain keeps on his cards. */}
      {compactReply&&!dense&&<View style={[s.row,{gap:6,flexWrap:"wrap",justifyContent:"space-between"},prefs.hand==="left"&&{flexDirection:"row"}]}>
        <Pressable accessibilityRole="button" accessibilityLabel={shortcutText+" للطلب "+o.order_no}
          accessibilityState={{busy:actionBusy,disabled:actionLocked}} disabled={actionLocked}
          testID={"card-next-"+o.id} onPress={e=>{
            if(!isTap(e))return;
            if(leadDoor)return onDoor(o);
            if(stopped)return onDetail(o);
            if(checkRevision)return onOps("revision",o);
            if(dueCall)return link("tel:"+dial);
            return action&&!offer?onAction(o,action):onDetail(o);
          }} style={({pressed})=>[s.row,{minHeight:48,gap:6,flexGrow:1,flexBasis:room<308? "100%" : 94,
            backgroundColor:stopped?colors.dangerFill:prominent?colors.action:checkRevision?colors.warningFill:colors.soft,
            borderRadius:13,justifyContent:"center",paddingHorizontal:5,opacity:pressed||actionLocked ? .72 : 1,
            transform:[{scale:motion && pressed ? .975 : 1}]}]}>
          {actionBusy?<SavingCue color={shortcutInk}/>:<Icon name={leadDoor?"home":stopped?"lock":checkRevision?"edit":dueCall?"clock":review?"checkc":action?travelIcon:"box"} size={17} color={shortcutInk}/>}
          <Text style={{flexShrink:1,color:shortcutInk,fontSize:14,fontWeight:"700",textAlign:"center"}}>{shortcutText}</Text>
        </Pressable>
        {tools}
      </View>}
      {images&&<ProductCheck key={JSON.stringify([o.id,o.order_items.map(i=>[i.id,i.product_id,i.qty])])}
        order={o} stock={stock??[]} currency={currency} blocked={!!stopped} area={ops?.area??undefined}
        onExit={()=>setImages(false)} onReview={()=>{setImages(false);onDetail(o)}}/>}
      {!compactReply&&(action || isOpen || showContacts) && (
        // A shipping card keeps one row: the main button (full label, up to two lines) and the call button; WhatsApp, the map
        // and the state live in «⋯» (one primary action per card, like a status list's single action per row).
        <View style={[s.row, { gap: 6 }, { borderTopWidth: comfy ? StyleSheet.hairlineWidth : 0, borderColor: colors.border, paddingTop: comfy ? 10 : 2 }]}>
          {action && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={actionLabel}
              disabled={actionsDisabled}
              accessibilityState={{ disabled: actionsDisabled }}
              onPress={() => offer ? onDetail(o) : onAction(o, action)}
              style={({ pressed }) => [s.row, styles.action, { flex: 1, minWidth: 0 }, { minHeight: action === "assigned" ? Math.max(btn, 48) : btn, paddingHorizontal: 10, backgroundColor: quiet ? colors.paper : colors.action, borderWidth: quiet ? 1 : 0, borderColor: colors.border, opacity: actionsDisabled || pressed ? 0.65 : 1 }]}
            >
              <Icon name={action === "delivered" ? "checkc" : action === "assigned" ? "undo" : travelIcon} color={quiet ? colors.primary : "#fff"} size={18} />
              <Text
                style={[styles.actionText, { color: quiet ? colors.primary : "#fff", flexShrink: 1, textAlign: "center" }]}
              >{actionLabel}</Text>
            </Pressable>
          )}
          {isOpen && !shipping && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="تغيير حالة الطلب"
              accessibilityHint="يفتح الحالات وملاحظة الكابتن"
              onPress={() => onStatus(o)}
              style={({ pressed }) => [s.row, styles.action, statusLabel ? { flexGrow: action && !shipping ? 0 : 0, flexShrink: 0, paddingHorizontal: 12 } : { width: btn, paddingHorizontal: 0 }, { minHeight: btn, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.border, opacity: pressed ? 0.65 : 1 }]}
            >
              <Icon name="flag" color={colors.primary} size={18} />
              {statusLabel && (
                <Text numberOfLines={1} style={[styles.actionText, { color: colors.primary, flexShrink: 0 }]}>
                  الحالة
                </Text>
              )}
            </Pressable>
          )}
          {!action && <View style={{ flex: 1 }} />}
          {showContacts &&
            contactButtons
              // Dense cards and narrow screens keep fewer buttons; the rest stay in «⋯».
              .slice(0, shipping ? 1 : contactsShown)
              .map(({ label, icon, url }) => (
                <Pressable
                  key={icon}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  disabled={!url}
                  accessibilityState={{ disabled: !url }}
                  onPress={() => url && link(url)}
                  style={({ pressed }) => [styles.contact, { width: btn, height: btn, backgroundColor: colors.soft, opacity: !url ? 0.35 : pressed ? 0.65 : 1 }]}
                >
                  <Icon name={icon} color={colors.primary} size={20} />
                </Pressable>
              ))}
        </View>
      )}
    </View>
    </SwipeActions>
      );}}
    </LongPressMenu>
  );
}

const styles = StyleSheet.create({
  quick:{minHeight:48,alignItems:"center",justifyContent:"center"},
  quickPhone:{width:40,height:34,borderRadius:11,alignItems:"center",justifyContent:"center"},
  card: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    gap: 10,
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 16,
    elevation: 1,
  },
  badge: { fontSize: 12, lineHeight: 20, fontWeight: "700" },
  identity: { minHeight: 44, gap: 8, paddingVertical: 6 },
  // One loud element per card (Motion UI cards): the customer's name. Generous line height for Arabic glyphs.
  name: { fontSize: 20, lineHeight: 32, fontWeight: "700", paddingVertical: 2 },
  caption: { fontSize: 12, lineHeight: 20 },
  contact: { width: 48, height: 48, borderRadius: 14, justifyContent: "center", alignItems: "center" },
  // The letters reach past their line: the padding keeps that inside the touch target (owner fix 6b37617).
  location: { gap: 6, paddingHorizontal: 3, paddingVertical: 6 },
  largeTextLocation: { paddingHorizontal: 6, paddingVertical: 8 },
  line: { gap: 6 },
  address: { flex: 1, fontSize: 15, lineHeight: 25 },
  note: { flex: 1, fontSize: 13, lineHeight: 22 },
  amount: { fontSize: 20, lineHeight: 30, fontWeight: "700", fontVariant: ["tabular-nums"] },
  action: { minHeight: 48, paddingHorizontal: 16, justifyContent: "center", gap: 6, borderRadius: 24 },
  actionText: { fontSize: 15, lineHeight: 24, fontWeight: "700" },
});
