// Web review only. Metro removes this module from every other build. No client, sign-in or persisted state.
import React, { useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { AnimatedLogo, Landing } from "@naturecare/ui";
import { creditedAmount, type TsaIntent } from "@naturecare/ui/src/shamCash";
import type { PaymentRequestRow } from "../domain/payment-requests";
import { requestRoom } from "../domain/payment-requests";
import { money } from "../domain/model";
import type { Order } from "../domain/types";
import { defaults } from "../domain/preferences";
import { Button, Card, Icon, Text, UiContext, useSystemReducedMotion, useTheme } from "../ui/primitives";
import { KitBridge } from "../ui/KitBridge";
import { fontFiles } from "../ui/fonts";
import { PaymentRequestsScreen, type RequestService } from "../ui/PaymentRequests";
import { ManagedPaymentSheet, type PaymentSimulation } from "../ui/ManagedPaymentSheet";
import { HoldToConfirm } from "../ui/DeliveryConfirm";
import { OrderPage } from "../ui/OrderPage";
import type { Stop, StopGo } from "../ui/stop";
import { confirmWords, gateOf } from "../domain/stop";
import { payName } from "../domain/order-page";

const iso = () => new Date().toISOString();
const noHistory = async () => [], noAccount = async () => null;
const unsupported = async (): Promise<never> => { throw Error("هذه التجربة مخصّصة لشام كاش فقط."); };
const customer: Order = {
  id: "demo-sale", order_no: 814, customer_name: "زبون تجريبي", customer_phone: "", captain_id: "demo",
  order_source: "marketer_app", status: "in_delivery", created_at: iso(), fulfillment_type: "delivery",
  total: 68500, items_total: 62000, delivery_fee: 6500, payment_method: "shamcash_cod",
  tsa_managed: true, payment_status: "due", delivery_mode: "door",
  order_items: [{ id: "1", qty: 2, unit_price: 31000, list_price: 31000, products: { name: "مجموعة العناية اليومية" } }],
};

function makeReview() {
  const items = new Map<string, TsaIntent>();
  let disconnected = false;
  const sale = () => Array.from(items.values()).reverse().find(item => item.kind === "sale");
  const account = () => {
    const rows: PaymentRequestRow[] = [];
    let delivery = 80000, shipping = 40000, pending_delivery = 0, pending_shipping = 0;
    for (const item of items.values()) {
      if (item.kind !== "captain") continue;
      const scope = item.scope ?? "delivery";
      const paid = item.status === "paid", held = item.status === "pending" || item.status === "review";
      if (scope === "shipping") {
        if (paid) shipping -= creditedAmount(item);
        if (held) pending_shipping += item.amount;
      } else {
        if (paid) delivery -= creditedAmount(item);
        if (held) pending_delivery += item.amount;
      }
      rows.unshift({ id: item.id, request_no: 100 + rows.length, kind: "transfer", method: "shamcash", amount: creditedAmount(item),
        scope, status: paid ? "approved" : held ? "pending" : "cancelled", tsa_managed: true,
        tsa_review: item.status === "review", created_at: item.created_at, label: "شام كاش", note: null });
    }
    return { tsa_primary: "TEST-CAPTAIN-PRIMARY", tsa_enabled: true, tsa_online: true, rows, balance: { delivery, shipping, total: delivery + shipping,
      pending: pending_delivery + pending_shipping, pending_delivery, pending_shipping } };
  };
  const save = (next: TsaIntent) => { items.set(next.id, next); return next; };
  const api: RequestService = {
    submitPaymentRequest: unsupported, cancelPaymentRequest: unsupported, paymentProofUrl: unsupported, uploadPaymentProof: unsupported,
    paymentRequests: async () => account(),
    async tsaPayment(action, input) {
      await new Promise(resolve => setTimeout(resolve, 320));
      if (disconnected) { disconnected = false; throw Error("تعذّر الاتصال التجريبي."); }
      const current = "id" in input ? items.get(input.id) : sale();
      if (action === "get") return current ?? null;
      if (action === "create" && "kind" in input) {
        if (current) return current;
        if (input.kind === "captain" && input.amount > requestRoom(account().balance, input.scope)) throw Error("المبلغ يتجاوز المتاح.");
        if (input.kind === "sale" && sale() && sale()?.status !== "cancelled") return sale()!;
        return save({
          id: input.id, kind: input.kind, order_id: input.kind === "sale" ? customer.id : null,
          scope: input.kind === "captain" ? input.scope : null, amount: input.amount, currency: "SYP",
          source: input.kind === "captain" ? input.source : null,
          code: input.kind === "captain" && input.source === "personal" ? "" : "TEST-" + (100 + items.size), wallet: "TEST-ONLY-NOT-A-WALLET", status: "pending",
          created_at: iso(), expires_at: new Date(Date.now() + 1800000).toISOString(),
          paid_at: null, tx: null, receipt: null, forgot: false,
        });
      }
      if (!current || current.status !== "pending" || current.forgot) return current ?? null;
      if (action === "sent") return save({ ...current, reported_at: current.reported_at ?? iso() });
      if (action === "cancel") return save({ ...current, status: "cancelled" });
      if (action === "forgot") return save({ ...current, forgot: true });
      return null;
    },
  };
  return {
    api, account, sale,
    arrive(item: TsaIntent, status: "paid" | "review", received = item.amount) {
      const current = items.get(item.id)!;
      if (current.status !== "pending") return current;
      const available = requestRoom(account().balance, item.scope ?? "delivery") + item.amount;
      if (item.kind === "sale" ? received !== item.amount : received > Math.min(available, 50000)) status = "review";
      return save({ ...current, status, paid_at: status === "paid" ? iso() : null,
        receipt: status === "paid" ? { demo: true, requested_amount: item.amount, amount: received } : null, tx: "TEST-RECEIPT" });
    },
    interrupt() { disconnected = true; },
  };
}
type Demo = ReturnType<typeof makeReview>;
type Page = "home" | "captain" | "door" | "sale";

/** The page of an order at the customer, on a made-up order: only its payment and its hand-over do anything here. */
function AtCustomer({ order, onClose, onPayment, onDelivered }: { order: Order; onClose: () => void; onPayment: () => void; onDelivered: () => void }) {
  const close = useRef<(() => void) | null>(null), [opened] = useState(Date.now), [face, onFace] = useState<Stop["face"]>("customer"), [hand, setHand] = useState({}), calm = { out: 0, short: 0, alike: false, away: false }, idle = () => {};
  const go = { close: onClose, closing: onClose, menu: idle, call: idle, whatsapp: idle, map: idle, code: idle, act: () => onFace("customer"), result: idle, postpone: idle, edit: idle, price: idle, plan: idle, give: idle, decide: idle, outcome: idle, reply: idle, publicNote: idle, ack: async () => {}, payment: onPayment,
    stock: idle, sources: idle, withdrawGive: idle, withdrawEdit: idle, ask: idle, share: idle, copy: idle, open: idle, read: async () => {}, fill: idle, settle: idle, takeOut: idle, check: idle } satisfies StopGo;
  const words = confirmWords(order, hand, money, false), known = {}, gate = gateOf(order, known, hand, calm);
  return <OrderPage closeRef={close} stop={{ order, face, onFace, known, gate, bagged: calm, bag: { order, items: [], out: [], have: 0, all: 0, held: 0, state: "none" }, names: (o) => o.customer_name, money: (n) => money(n), now: opened, readonly: false, busy: false, hide: false, onShow: idle, shown: false,
    hand, onHand: (patch) => setHand((was) => ({ ...was, ...patch })), sending: "", problem: "", history: noHistory, account: noAccount, picture: () => null, stock: () => undefined, strip: null, count: { done: 0, all: 1 }, nextLine: () => null, twins: [], mine: () => undefined, canPrice: false, sun: false, onSun: idle,
    hold: <HoldToConfirm testID="confirm-delivery-hold" prefs={{ ...defaults, deliveryHold: "tap" }} pending={false} pendingLabel="يُسجَّل التسليم" action={words.label} label={words.label} onConfirm={onDelivered} />, go }} />;
}

function Scenarios({ item, demo, update }: { item: TsaIntent; demo: Demo; update: (next: TsaIntent) => void }) {
  const { colors, s } = useTheme();
  const [disconnected, setDisconnected] = useState(false);
  if (item.status !== "pending") return null;
  return <View style={{ backgroundColor: colors.soft, borderRadius: 16, padding: 10, gap: 6 }}>
    <Text style={{ fontWeight: "700" }}>محاكاة نتيجة التحقّق</Text>
    <Text style={s.muted}>{disconnected ? "سيفشل التحديث التالي مرة واحدة. يبقى الطلب محفوظاً." : "اترك الطلب للانتظار، أو اختر نتيجة تجريبية."}</Text>
    <View style={[s.row, { flexWrap: "wrap", gap: 6 }]}>
      <Button style={{ flexGrow: 1 }} testID="demo-paid" label="مطابقة" onPress={() => update(demo.arrive(item, "paid"))} />
      {[2000, 5000, 90000].map(value => <Button key={value} style={{ flexGrow: 1 }} testID={"demo-receive-" + value}
        label={"محاكاة استلام " + money(value)} outline onPress={() => update(demo.arrive(item, "paid", value))} />)}
      <Button style={{ flexGrow: 1 }} testID="demo-review" label="تعارض" outline onPress={() => update(demo.arrive(item, "review"))} />
      <Button style={{ flexGrow: 1 }} testID="demo-offline" label="انقطاع" outline disabled={disconnected}
        onPress={() => { demo.interrupt(); setDisconnected(true); }} />
    </View>
  </View>;
}

function Review({ toggle }: { toggle: () => void }) {
  const { colors, s } = useTheme();
  const [page, go] = useState<Page>(() => {
    const intent = new URLSearchParams(location.search).get("tsa-review");
    return intent === "captain" ? "captain" : intent === "sale" ? "door" : "home";
  });
  const [demo, reset] = useState(makeReview);
  const [delivered, deliver] = useState(false);
  const [, refresh] = useState(0);
  const sale = demo.sale();
  const order: Order = { ...customer, payment_status: sale?.status === "paid" ? "paid" : "due", tsa_review: sale?.status === "review" };
  const simulation: PaymentSimulation = (item, update) => <Scenarios key={item.id} demo={demo} item={item} update={update} />;
  const home = () => go("home");
  const paid = order.payment_status === "paid";
  return <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 14 }}>
      <Landing from="below" style={{ maxWidth: 450, width: "100%", gap: 12 }}>
        <View style={[s.row, { gap: 10 }]}>
          <AnimatedLogo variant="done" size={58} label="NatureCare" />
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "700" }}>تجربة الكابتن</Text>
            <Text style={{ color: colors.warning }}>محاكاة محلية · لا ترسل أي مبلغ</Text>
          </View>
          <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel="تبديل المظهر" style={s.iconButton}>
            <Icon name="palette" size={20} color={colors.primary} />
          </Pressable>
        </View>
        <Card style={{ backgroundColor: colors.navy, gap: 8 }}>
          <Text style={{ color: "#fff" }}>العهدة التجريبية</Text>
          <Text testID="demo-balance" style={{ fontWeight: "700", color: "#fff", fontSize: 27 }}>{money(demo.account().balance.total)}</Text>
          <Text style={{ color: "#fff" }}>قيد التحقّق {money(demo.account().balance.pending)}</Text>
          <Button testID="demo-captain" icon="wallet" label="تسجيل دفعة للإدارة" onPress={() => go("captain")} />
        </Card>
        <Card style={{ gap: 10 }}>
          <Text style={{ fontWeight: "700", fontSize: 18 }}>طلب البيع #{order.order_no} · {money(order.total)}</Text>
          <Text>{payName(order)}</Text>
          {delivered ? <Text style={{ color: colors.green, fontWeight: "700" }}>تمّ التسليم التجريبي · تحصيل صفر</Text>
            : <Button testID="demo-sale" label={paid ? "مراجعة التسليم" : "أنا عند الزبون"} icon="truck" onPress={() => go("door")} />}
        </Card>
        <Text style={s.muted}>البيانات افتراضية وتُمسح عند تحديث الصفحة. يمكنك تجربة الدفع والانتظار والتعارض دون حساب أو اتصال بشام كاش.</Text>
        <Button label="بدء تجربة جديدة" icon="refresh" outline onPress={() => { reset(makeReview()); deliver(false); }} />
      </Landing>
    </ScrollView>
    {page === "captain" && <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]}>
      <PaymentRequestsScreen api={demo.api} simulation={simulation} hidden={false} readonly={false}
        currency="ل.س" onBack={home} backLabel="العودة للتجربة" onChanged={() => refresh(n => n + 1)} />
    </View>}
    {page !== "home" && page !== "captain" && <Modal visible transparent onRequestClose={home}>
      {page === "door" && <AtCustomer order={order} onClose={home} onPayment={() => go("sale")} onDelivered={() => { deliver(true); home(); }} />}
      {page === "sale" && <ManagedPaymentSheet source={{ order, onMethod: home }} hidden={false} readonly={false}
        onClose={home} onUpdated={() => refresh(n => n + 1)} request={demo.api.tsaPayment} simulation={simulation} />}
    </Modal>}
  </View>;
}

export default function TsaCaptain() {
  const [dark, setDark] = useState(false);
  const reduced = useSystemReducedMotion();
  const [fonts, failed] = useFonts(fontFiles);
  if (Platform.OS !== "web" || process.env.EXPO_PUBLIC_TSA_REVIEW !== "1" || (!fonts && !failed)) return null;
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider>
    <UiContext.Provider value={{ prefs: { ...defaults, theme: dark ? "night" : "cedar" }, motion: !reduced, blurTarget: null }}>
      <KitBridge><Review toggle={() => setDark(value => !value)} /></KitBridge>
    </UiContext.Provider>
  </SafeAreaProvider></GestureHandlerRootView>;
}
