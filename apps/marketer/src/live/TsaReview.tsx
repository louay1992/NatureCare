// Deploy-preview entry only. No account, vault, backend client, real wallet, or external sharing.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useFonts } from "expo-font";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AnimatedLogo, Landing } from "@naturecare/ui";
import { creditedAmount, paymentTitle, type TsaIntent } from "@naturecare/ui/src/shamCash";
import { finishBoot } from "./web/pwa";
import { ThemeProvider, usePalette } from "../design/Theme";
import { KitBridge } from "../design/KitBridge";
import { formatMoney } from "../design/format";
import { Banner, Button, Card, Chip, Row, Txt } from "../design/kit";
import { font, radius, space } from "../design/tokens";
import { BalanceCard, BalanceFace } from "./screens/wallet/BalanceCard";
import { CourierDeposit, type CourierService } from "./screens/wallet/CourierDeposit";
import { DepositForm } from "./screens/wallet/DepositForm";
import type { Rect } from "./screens/wallet/ComposerFrame";
import { SalePayment } from "./storefront/SalePayment";
import { orderPaymentMessage, type PaymentCode } from "./storefront/checkoutOptions";

const sale = new URLSearchParams(location.search).get("tsa-review") === "sale";
const wait = () => new Promise(resolve => setTimeout(resolve, 420));
const sample: PaymentCode = {
  order_id: "DEMO-SALE", order_no: 4082, order_status: "accepted", status: "awaiting", paid_at: null,
  total: 145000, customer_name: "زبون تجريبي", customer_phone: "", available: true, code: null,
  account_name: null, payee: "administration", tsa_managed: true,
};

function simulation() {
  let current: TsaIntent | null = null;
  let offline = false;
  let draft: unknown;
  let count = 0;
  return {
    storage: {
      async get<T>() { return draft as T | null; },
      async set(_key: string, input: unknown) { draft = input; },
      async remove() { draft = null; },
    },
    async create(input: { id: string; kind: "sale" | "deposit"; amount: number; order_id?: string }): Promise<TsaIntent> {
      await wait();
      if (current?.status === "pending") return current;
      current = {
        ...input, order_id: input.order_id ?? null, currency: "SYP", scope: null, status: "pending", forgot: false,
        created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 3_600_000).toISOString(),
        paid_at: null, tx: null, receipt: null, code: "DEMO-" + String(++count).padStart(14, "0"), wallet: "TEST-ONLY-NOT-A-WALLET-000000000",
      };
      return current;
    },
    async request(action: "get" | "sent" | "cancel" | "forgot") {
      await wait();
      if (!current) return null;
      if (offline) { offline = false; throw Error("offline"); }
      if (action === "sent") current = { ...current, verification: { stage: "waiting", next_seconds: 18 }, reported_at: current.reported_at ?? new Date().toISOString() };
      if (action === "cancel") current = { ...current, status: "cancelled" };
      if (action === "forgot") current = { ...current, forgot: true, status: "review" };
      return current;
    },
    extra(item: TsaIntent, update: (next: TsaIntent) => void) {
      function transition(status: "paid" | "review" | "expired", received = item.amount) {
        if (status === "paid" && (sale ? received !== item.amount : received > 50000)) status = "review";
        current = { ...item, status, tx: status === "paid" ? "000012345" : null,
          receipt: status !== "paid" ? null : sale ? { order_no: sample.order_no } : { entry_id: 104, requested_amount: item.amount, amount: received },
          paid_at: status === "paid" ? new Date().toISOString() : null };
        update(current);
      }
      return <View style={{ gap: space.sm }} testID="simulation">
        {sale && <Card>
          <Txt kind="small" tone="brand">معاينة رسالة الزبون · لن تُرسل</Txt>
          <Txt kind="small">{orderPaymentMessage(sample.order_no, formatMoney(item.amount), item.wallet, item.code)}</Txt>
        </Card>}
        <Txt kind="small" tone="brand" style={{ fontFamily: font.bold }}>محاكاة نتيجة التحقّق</Txt>
        <Button title="مطابقة" onPress={() => transition("paid")} />
        <Button title="محاكاة استلام 2,000 ل.س" testID="demo-receive-2000" variant="secondary" onPress={() => transition("paid", 2000)} />
        {!sale && <Button title="محاكاة استلام 5,000 ل.س" testID="demo-receive-5000" variant="secondary" onPress={() => transition("paid", 5000)} />}
        <Button title="تعارض" variant="secondary" onPress={() => transition("review")} />
        <Button title="انتهاء المهلة" variant="secondary" onPress={() => transition("expired")} />
        <Button title="انقطاع حتى التحديث التالي" variant="secondary" onPress={() => { offline = true; }} />
      </View>;
    },
  };
}

// Isolated in-memory dispatch shared by the two entry points. No server imports.
function mockCourier(credit: (n: number) => void): CourierService {
  type Order = Awaited<ReturnType<CourierService["save"]>>;
  let pending: Order | undefined;
  const areas = [{ id: "1", name: "المزّة", province: "دمشق" }, { id: "2", name: "قدسيا", province: "ريف دمشق" }];
  return {
    read: async () => ({ pending, cash: { enabled: true, min: 1000, max: 1000000, areas, contact: { name: "مسوّقة تجريبية", phone: "0900000000" }, last_area_id: "1" } }),
    async save(id, amount, area, name, phone, note) {
      const place = areas.find(a => a.id === area)!;
      pending = { id, amount, financial: true, status: "pending", reference: "NC-DEP-TEST", revision: (pending?.revision ?? 0) + 1,
        confirmed_amount: null, can: { cancel: true, submit: false }, cash: { area_id: area, area: place.name, province: place.province,
          contact_name: name, contact_phone: phone, note, captain_name: null, captain_phone: null, difference_reason: null, confirmed_at: null, decline_reason: null } };
      return pending;
    },
    async cancel() {
      const saved = pending!; pending = undefined;
      return { ...saved, status: "cancelled", can: { cancel: false, submit: false } };
    },
    async simulateReceipt() {
      if (!pending) throw Error();
      const saved = pending; pending = undefined;
      credit(saved.amount);
      return { ...saved, status: "confirmed", confirmed_amount: saved.amount, can: { cancel: false, submit: false } };
    },
  };
}

function Surface({ night, toggle }: { night: boolean; toggle: () => void }) {
  const t = usePalette();
  const [hidden, hide] = useState(false);
  const [client] = useState(simulation);
  const [open, show] = useState(false);
  const [origin, setOrigin] = useState<Rect | null>(null);
  const [deposit, setDeposit] = useState<TsaIntent>();
  const [existing, setExisting] = useState<TsaIntent>();
  const [balance, setBalance] = useState(9_999);
  const [courier, setCourier] = useState(false);
  const [dispatch] = useState(() => mockCourier(n => setBalance(v => v + n)));
  const credited = useRef(new Set<string>());
  const card = useRef<React.ComponentRef<typeof View>>(null);
  const container = useRef<React.ComponentRef<typeof View>>(null);
  const statement = { balance, held: 0, entries: [], withdrawals: [], settings: { enabled: false, min: 50000, note: "" } };
  const pending = deposit?.status === "pending" || deposit?.status === "review";
  const start = () => { setCourier(false); begin(); };
  const cash = () => { setCourier(true); begin(); };
  const begin = () => {
    setExisting(pending ? deposit : undefined);
    container.current?.measureInWindow((rx, ry, rw, rh) => card.current?.measureInWindow((x, y, w, h) => {
      setOrigin({ x: x - rx, y: y - ry, w, h, root: { w: rw, h: rh } });
      show(true);
    }));
  };
  return <SafeAreaView style={{ flex: 1, backgroundColor: t.ivory }}>
    <View style={{ alignSelf: "center", width: "100%", maxWidth: 480, flex: 1 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, padding: 10, backgroundColor: t.goldSoft }}>
        <AnimatedLogo size={42} label="NatureCare" />
        <Txt kind="small" style={{ flex: 1, color: t.goldInk, fontFamily: font.bold }}>تجربة معزولة · لا تحوّلي أموالاً</Txt>
        <Chip title={night ? "نهاري" : "ليلي"} active={night} onPress={toggle} />
      </View>
      <View ref={container} style={{ flex: 1 }}>
        <ScrollView aria-hidden={open} pointerEvents={open ? "none" : "auto"} contentContainerStyle={{ padding: 14, gap: 14 }}>
          <Landing from="left" style={{ flexDirection: "row-reverse", gap: 8, alignItems: "center" }}>
            <Txt kind="heading" style={{ flex: 1 }}>{sale ? "طلب بيع · 4082" : "محفظتي"}</Txt>
            <Chip title={hidden ? "إظهار المبالغ" : "إخفاء المبالغ"} active={hidden} onPress={() => hide(!hidden)} />
          </Landing>
          {sale ? <SalePayment code={sample} hidden={hidden} refresh={() => {}} payments={client} extra={client.extra} />
            : <>
              <BalanceCard ref={card} statement={statement} hidden={hidden} loading={false} pickups={false} active={false}
                pending={false} away={open} disabledReason="تجربة" open={() => {}} deposit={start} courier={cash} />
              <Card>
                <Txt kind="heading">محفظة استثماراتي</Txt>
                <Row label="الرصيد المتاح للاستثمار" value={hidden ? "••••" : formatMoney(0)} />
                <Txt kind="small">الإيداع من هنا يشحن الرصيد المالي نفسه.</Txt>
                <Button title="إيداع عبر مندوب توصيل" testID="invest-cash" onPress={cash} variant="secondary" />
                <Button title="إيداع عبر شام كاش" testID="invest-shamcash" onPress={start} variant="secondary" />
              </Card>
              {deposit && <Card>
                <Row label="إيداع عبر شام كاش" value={hidden ? "••••" : formatMoney(creditedAmount(deposit))} strong />
                <Txt kind="small" tone="brand">{paymentTitle(deposit)}</Txt>
                {pending && <Button title="متابعة الطلب" variant="secondary" onPress={start} />}
              </Card>}
              {!deposit && <Banner tone="info" message="اضغطي على علامة الجمع الذهبية بجوار الرصيد لبدء تجربة الإيداع." />}
            </>}
          <View style={{ backgroundColor: t.surfaceAlt, borderRadius: radius.md, padding: 12, gap: 4 }}>
            <Txt kind="small">كل البيانات مؤقتة. بعد نسخ الرمز وانتهاء العدّاد، اختاري نتيجة المطابقة التجريبية.</Txt>
            <Txt kind="caption" tone="soft">المحفظة والرمز للتدريب فقط. لا تشاركي أرقام حوالات حقيقية.</Txt>
          </View>
          <Pressable accessibilityRole="button" onPress={() => location.reload()} style={({ pressed }) => ({ minHeight: 48, justifyContent: "center", opacity: pressed ? 0.74 : 1 })}>
            <Txt tone="brand" style={{ textAlign: "center", fontFamily: font.bold }}>إعادة التجربة</Txt>
          </Pressable>
        </ScrollView>
        {open && courier && <CourierDeposit service={dispatch} owner="local-only" hidden={hidden}
          close={() => show(false)} changed={() => {}} />}
        {open && !courier && <DepositForm owner="local-only" balance={balance} origin={origin} existing={existing} hidden={hidden}
          payments={client} extra={client.extra} close={() => show(false)}
          front={<BalanceFace statement={statement} hidden={hidden} loading={false} ready={false} withCord />}
          onChange={next => {
            setDeposit(next);
            if (next.status === "paid" && !credited.current.has(next.id)) {
              credited.current.add(next.id);
              setBalance(v => Math.round((v + creditedAmount(next)) * 100) / 100);
            }
          }} />}
      </View>
    </View>
  </SafeAreaView>;
}

export default function TsaReview() {
  const [night, setNight] = useState(false);
  const [ready, error] = useFonts({
    Arabic: require("../../assets/fonts/Arabic-Regular.ttf"),
    ArabicBold: require("../../assets/fonts/Arabic-Bold.ttf"),
    Wordmark: require("../../assets/fonts/PlayfairDisplay-Bold.ttf"),
  });
  useEffect(() => { if (ready || error) finishBoot(); }, [ready, error]);
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ThemeProvider value={night ? "night" : "nature"}>
    <KitBridge><Surface night={night} toggle={() => setNight(v => !v)} /></KitBridge>
  </ThemeProvider></SafeAreaProvider></GestureHandlerRootView>;
}
