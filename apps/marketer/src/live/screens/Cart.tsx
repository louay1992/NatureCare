import { recentCustomerOrder } from "../storefront/activity";
import {PointCampaign} from "../storefront/PointCampaign";
import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, Share, Switch, useWindowDimensions, View } from "react-native";
import Animated, { FadeOutRight, LinearTransition, ReduceMotion, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { ArrowLeft, Package, Pencil, Plus, Trash2 } from "lucide-react-native";
import { Banner, Button, Card, Empty, Field, Row, Txt } from "../../design/kit";
import { Receipt } from "../../design/Receipt";
import { radius, space, touch } from "../../design/tokens";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { BrandLoading } from "../../design/BrandLoading";
import { ValuePulse } from "../../design/ValuePulse";
import { MotionIcon } from "../../design/MotionIcon";
import { Sheet } from "../storefront/controls";
import { formatDate, formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { checkoutCustomer, localPhone, type Catalog, type Item, type Order, type Product } from "../model";
import { Photo, Stepper, coverOf } from "../parts";
import { timing } from "../../design/motion";
import { SearchSelect } from "../storefront/SearchSelect";
import { ProfitInput } from "../storefront/ProfitInput";
import { purchasePreview } from "../storefront/pricing";
import type { Sales } from "../sales";
import { confirmOnDevice } from "../authProtection";
import { balanceEstimate, balanceNotice, balanceShort } from "../balance";
import { OffersCard } from "./PersonalOffers";
import { personalOrders, personalOrderState, type PersonalContext, type PersonalOrder } from "../personalOrders";
import { StateGlyph } from "@naturecare/ui";
import { OutboxCard, type OutboxActions } from "../storefront/OutboxPanel";
import type { OutboxEntry } from "../storefront/outboxModel";
import { AlternativesGallery, StockLineNote, StockReviewCard, useCartStock } from "../storefront/StockNotice";

function DeleteButton({ label, remove }: { label: string; remove: () => void }) {
  const color = usePalette();
  const angle = useSharedValue(0);
  const scale = useSharedValue(1);
  const visual = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }, { scale: scale.value }] }));
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    onPressIn={() => { angle.set(timing(-14, 90)); scale.set(timing(0.9, 90)); }}
    onPressOut={() => { angle.set(timing(0, 140)); scale.set(timing(1, 140)); }} onPress={remove}
    style={({ pressed }) => ({ width: touch, height: touch, borderRadius: radius.pill, backgroundColor: pressed ? color.dangerSoft : color.surface,
      alignItems: "center", justifyContent: "center" })}>
    <Animated.View style={visual}><Trash2 color={color.danger} size={20} strokeWidth={1.8} /></Animated.View>
  </Pressable>;
}

export function CartScreen({ sales, catalog, hideAmounts, profits, browse, checkout }: {
  sales: Sales; catalog: Catalog; hideAmounts: boolean; profits: Record<string, number>; browse: () => void; checkout: () => void;
}) {
  const color = usePalette();
  const corners = useCorners();
  const textScale = useTextScale();
  const { width, fontScale } = useWindowDimensions();
  const compactWidth = width < 360 || fontScale * textScale > 1.15;
  const [undo, setUndo] = useState<Item | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [undoError, setUndoError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Availability in the warehouse of the captain serving the chosen area (shown once an area is chosen).
  const stock = useCartStock(sales);
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const lines = sales.cart.map((i) => {
    const p = catalog.products.find((product) => product.id === i.product_id);
    return { i, p, preview: p ? purchasePreview(p, i.qty, String(i.profit)) : undefined };
  });
  const estimate = lines.reduce((a, { preview }) => a + (preview?.total ?? 0), 0);
  const profit = lines.reduce((a, { i }) => a + i.profit * i.qty, 0);
  const stale = lines.filter((l) => !l.p).length;
  const needsReview = lines.some(({ p, preview }) => p && !preview?.line);
  const total = stale || needsReview ? "—" : formatMoney(estimate);
  const longAmount = total.length > 20;
  const stack = compactWidth || longAmount;
  if (sales.pending) return <PendingCard sales={sales} resume={checkout} />;
  if (!sales.ready) return <BrandLoading label="جارٍ استعادة سلّتك…" />;
  if (!lines.length && !undo && !undoError)
    return <Empty title="سلّتك فارغة" body="اختاري منتجات من الكتالوج وحدّدي ربحك لكل قطعة." action={{ title: "تصفّح المنتجات", onPress: browse }} />;
  function remove(i: Item) {
    sales.remove(i.product_id);
    if (editing === i.product_id) setEditing(null);
    setUndoError("");
    setUndo(i);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setUndo(null), 6000);
  }
  function restore() {
    if (!undo) return;
    const product = catalog.products.find((p) => p.id === undo.product_id);
    const valid = product && purchasePreview(product, undo.qty, String(undo.profit)).line;
    if (valid && !sales.cart.some((item) => item.product_id === undo.product_id)) sales.upsert(valid);
    else setUndoError("تعذّر استرجاع البند. راجعي توفر المنتج وحدود الكمية والربح في الكتالوج.");
    setUndo(null);
    clearTimeout(timer.current);
  }
  return (
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }} keyboardShouldPersistTaps="handled">
      {!!undo && (
        <Banner tone="info" message="أُزيل المنتج من السلة." action={{ title: "تراجع", onPress: restore }} />
      )}
      {!!undoError && <Banner tone="warning" message={undoError} />}
      {stale > 0 && <Banner tone="danger" message="بعض المنتجات لم تعد في الكتالوج. أزيليها قبل المتابعة." />}
      {!!stock.swapped && <Banner tone="success" message={`استبدلتِ المنتج بـ${stock.swapped}.`} action={{ title: "حسناً", onPress: stock.clearSwapped }} />}
      {lines.map(({ i, p, preview }) => (
        <Animated.View key={i.product_id} layout={LinearTransition.duration(220).reduceMotion(ReduceMotion.System)}
          exiting={FadeOutRight.duration(220).reduceMotion(ReduceMotion.System)}>
          <Card style={{ padding: space.md, gap: space.sm }}>
{p&&<PointCampaign product={p} qty={i.qty} compact/>}
          <View style={{ flexDirection: "row-reverse", gap: space.md }}>
            <View style={{ width: touch }}>{p && (coverOf(p) ? <Photo uri={coverOf(p)} label={p.name} height={touch} /> : <View accessible accessibilityLabel="صورة المنتج غير متاحة" style={{ height: touch, borderRadius: corners.md, backgroundColor: color.surfaceAlt, alignItems: "center", justifyContent: "center" }}><Package size={24} color={color.brand} /></View>)}</View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt style={{ fontFamily: "ArabicBold" }}>{p?.name || "منتج خارج الكتالوج"}</Txt>
              {p && <Txt tone="soft" kind="small">سعر القطعة {formatMoney(p.price)}</Txt>}
            </View>
            {/* A small icon (with undo) instead of a full-width red button under every product. */}
            <DeleteButton label={`إزالة ${p?.name || "المنتج"} من السلة`} remove={() => remove(i)} />
          </View>
          {p && (
            <>
              <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm, justifyContent: "space-between", alignItems: "center" }}>
                <Stepper label={p.name} value={i.qty} min={1} max={p.max_order_qty ?? 10000} onChange={(q) => sales.upsert({ ...i, qty: q })} />
                <View style={{ alignItems: "flex-start" }}><ValuePulse value={preview?.total ?? "—"}><Txt kind="heading" tone="brand">{preview?.total == null ? "—" : formatMoney(preview.total)}</Txt></ValuePulse></View>
              </View>
              {!!preview?.problem && <Txt kind="small" tone="warning" accessibilityLiveRegion="polite">{preview.problem}</Txt>}
                <Pressable accessibilityRole="button" accessibilityLabel={`تعديل ربحك للقطعة، الحالي ${hideAmounts ? "مخفي" : formatMoney(i.profit)}`}
                  onPress={() => setEditing(i.product_id)} style={({ pressed }) => ({ flexDirection: "row-reverse", flexWrap: "wrap",
                    backgroundColor: color.surfaceAlt, borderRadius: corners.sm, paddingHorizontal: space.md,
                    alignItems: "center", justifyContent: "space-between", gap: space.sm, minHeight: touch, opacity: pressed ? 0.7 : 1 })}>
                  {({ pressed }) => <>
                  <Txt kind="small" tone="soft">ربحك للقطعة <Txt kind="small" tone="success">{hide(i.profit)}</Txt></Txt>
                  <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.xs }}><MotionIcon icon={Pencil} size={16} color={color.brand} pressed={pressed} /><Txt kind="small" tone="brand">تعديل</Txt></View>
                  </>}
                </Pressable>
              {stock.byProduct.get(i.product_id) && <StockLineNote item={{ ...stock.byProduct.get(i.product_id)!, name: p.name }} onReplace={() => stock.setReplacing(i)} />}
            </>
          )}
          </Card>
        </Animated.View>
      ))}
      <Card>
        <Row label="قيمة المنتجات (تقدير)" value={total} />
        <Row label="ربحك المتوقع" value={needsReview || stale ? "—" : hide(profit)} tone="success" />
        <Txt kind="caption" tone="faint">أجرة التوصيل والإجمالي النهائي يحسبهما النظام في خطوة المراجعة.</Txt>
        {!!sales.area && stock.check?.covered && <Txt kind="caption" tone="faint" testID="stock-area-note">التوفر محسوب لمستودع كابتن {catalog.areas.find((a) => a.id === sales.area)?.name || "المنطقة المختارة"}.</Txt>}
        <Button icon={Plus} variant="secondary" title="إضافة منتج آخر" onPress={browse} />
      </Card>
    </ScrollView>
    {/* The next step stays in reach however many products are in the cart (same bar as the product page). */}
    <View style={{ flexDirection: stack ? "column" : "row-reverse", alignItems: stack ? "stretch" : "center", gap: space.md, padding: space.md, paddingHorizontal: space.lg,
      borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface }}>
      <View style={stack ? { flexDirection: longAmount ? "column" : "row-reverse", gap: space.sm, alignItems: longAmount ? "stretch" : "center", justifyContent: "space-between" } : { flex: 1 }}>
        <Txt kind="caption" tone="soft" style={stack ? { flex: 1, minWidth: 0 } : undefined}>المنتجات قبل التوصيل</Txt>
        <Txt kind="heading" tone="brand" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flexShrink: 0, maxWidth: "100%" }}>{total}</Txt>
      </View>
      <View style={stack ? undefined : { flex: 1.4 }}>
        <Button icon={ArrowLeft} title="إتمام الطلب" disabled={!!stale || needsReview || editing != null || !lines.length} onPress={checkout} />
      </View>
    </View>
    {stock.replacing && <AlternativesGallery area={sales.area} line={stock.replacing} catalog={catalog} profits={profits} hideAmounts={hideAmounts}
      close={() => stock.setReplacing(null)} replaced={stock.replace} />}
    {lines.map(({ i, p }) => p && editing === i.product_id ? <ProfitEdit key={i.product_id} item={i} product={p} remembered={profits[p.id]} hidden={hideAmounts} close={() => setEditing(null)} onSave={sales.upsert} /> : null)}
    </View>
  );
}

function ProfitEdit({ item, product, remembered, onSave, close, hidden }: {
  item: Item; product: Product; remembered?: number; onSave: (i: Item) => void; close: () => void; hidden: boolean;
}) {
  const [value, setValue] = useState(String(item.profit));
  const { line, problem, total } = purchasePreview(product, item.qty, value);
  return (
    <Sheet title="تعديل ربحك" onClose={() => { Keyboard.dismiss(); close(); }} footer={
      <View style={{ gap: space.sm }}>
        <Button title="حفظ التعديل في السلة" disabled={!line} onPress={() => {
          if (!line) return;
          onSave(line); Keyboard.dismiss(); close();
        }} />
        <Button variant="ghost" title="إلغاء التعديل" onPress={() => { Keyboard.dismiss(); close(); }} />
      </View>
    }>
      <Txt kind="heading">{product.name}</Txt>
      <Txt kind="small" tone="soft">تعدّلين ربح هذا البند في سلّتك قبل إرسال الطلب.</Txt>
      <ProfitInput product={product} value={value} onChange={setValue} amount={line?.profit} problem={problem}
        remembered={remembered} hideAmounts={hidden} autoFocus />
      <Row label="إجمالي الزبون لهذا البند" value={total == null ? "—" : formatMoney(total)} />
    </Sheet>
  );
}

function PendingCard({ sales, resume }: { sales: Sales; resume: () => void }) {
  const p = sales.pending!;
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <Card tone="gold">
        <Txt kind="title">طلب بانتظار التأكيد</Txt>
        <Txt>{p.p_customer.name} · {p.p_customer.phone}</Txt>
        <Txt tone="soft">لم يصلنا تأكيد استلام هذا الطلب (ربما انقطع الاتصال). أعيدي التحقق: النظام يحتفظ برقم واحد لهذا الطلب ولن ينشئ نسخة ثانية.</Txt>
        <Button title="التحقق من إرسال الطلب" onPress={resume} />
      </Card>
    </ScrollView>
  );
}

// ---- Checkout: customer -> place -> review/confirm ---------------------------------------------------------
type KnownCustomer = { name: string; phone: string; address?: string | null };
export function CheckoutScreen({ sales, catalog, hideAmounts, busy, error, run, confirm, customers = [], orders = [], openOrder, confirmationId, confirmationWallet = false, openWalletOrders, walletLocked = false, autofill = false, backToOrders, refresh, queued, keepOffline, outboxActions, newOrder }: { sales: Sales; catalog: Catalog; hideAmounts: boolean; busy: boolean; error: string; run: (t: () => Promise<void>) => Promise<boolean>; confirm: () => Promise<void>; customers?: KnownCustomer[]; orders?: Order[]; openOrder?: (id: string) => void; confirmationId?: string; confirmationWallet?: boolean; openWalletOrders?: () => void; walletLocked?: boolean; autofill?: boolean; backToOrders?: () => void; refresh?: () => void;
  /** The order just kept on the phone without a connection, and how to keep one (see ../outbox.ts). */
  queued?: OutboxEntry; keepOffline?: () => Promise<void>; outboxActions?: OutboxActions; newOrder?: () => void }) {
  const color = usePalette();
  const [step, setStep] = useState(sales.pending ? 3 : sales.quote || sales.estimate || (sales.fromBalance && sales.balanceQuote && sales.balanceQuote.remaining >= 0) ? 3 : 1);
  const [selectedCustomer, setSelectedCustomer] = useState<string>();
  const [fieldError, setFieldError] = useState("");
  const [duplicateApproved, setDuplicateApproved] = useState("");
  const [shareError, setShareError] = useState("");
  const c = sales.customer;
  const wallet = sales.fromBalance || !!(sales.pending && "p_team" in sales.pending);
  // The balance and role prices are read once the checkout opens; the toggle appears only while the administration enables it.
  const [context, setContext] = useState<PersonalContext | null>(null);
  const [contextFailed, setContextFailed] = useState(false);
  const [walletOrders, setWalletOrders] = useState<PersonalOrder[]>();
  useEffect(() => {
    let live = true;
    personalOrders.context().then((value) => { if (live) { setContext(value); setContextFailed(false); } }).catch(() => { if (live) { setContext(null); setContextFailed(true); } });
    return () => { live = false; };
  }, [sales.fromBalance, confirmationId]);
  useEffect(() => {
    if (!confirmationId || !confirmationWallet) return;
    let live = true;
    personalOrders.list().then((value) => { if (live) setWalletOrders(value); }).catch(() => {});
    return () => { live = false; };
  }, [confirmationId, confirmationWallet]);
  const canPayFromBalance = !!context && context.enabled === true && context.role === "marketer";
  const estimate = context && sales.fromBalance ? balanceEstimate(context, sales.cart, sales.area) : null;
  async function toggleBalance(on: boolean) {
    setFieldError("");
    if (on && walletLocked && !(await confirmOnDevice("استخدام رصيدك المالي في الطلب"))) return;
    sales.setFromBalance(on);
    if (on && autofill && context) sales.editCustomer({ ...c, name: c.name || context.name, phone: c.phone || localPhone(context.phone) });
  }
  const set = (k: keyof typeof c, v: string) => { setFieldError(""); sales.editCustomer({ ...c, [k]: v }); };
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const q = sales.quote;
  const steps = ["الزبون", "العنوان", "المراجعة"];
  const previous = sales.pending ? undefined : recentCustomerOrder(orders, c.phone);
  const duplicate = previous && previous.id !== duplicateApproved ? previous : undefined;
  function next() {
    setFieldError("");
    try {
      if (step === 1) { checkoutCustomer({ ...c, address: c.address || "---" }); setStep(2); }
      else if (step === 2) {
        if (!sales.province || !sales.area) throw Error("اختاري المحافظة والمنطقة.");
        if (c.address.trim().length < 3) throw Error("اكتبي عنواناً تفصيلياً.");
        checkoutCustomer(c);
        void run(async () => { await sales.review(catalog); setStep(3); });
      }
    } catch (e) { setFieldError((e as Error).message); }
  }
  if (confirmationId && confirmationWallet) {
    const placed = walletOrders?.find((order) => order.id === confirmationId);
    return <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      {placed ? <Receipt title={`استلم النظام طلبك رقم ${placed.order_no}.`} number={placed.order_no} rows={[
        { label: "الزبون", value: placed.customer_name },
        { label: "خُصم من رصيدك", value: hide(placed.total), strong: true },
        { label: "أجرة التوصيل", value: hide(placed.delivery_fee) },
        ...((placed.discount ?? 0) + (placed.delivery_discount ?? 0) > 0 ? [{ label: "وفّرتِ بعرض الإدارة", value: hide((placed.discount ?? 0) + (placed.delivery_discount ?? 0)) }] : []),
        { label: "الحالة", value: personalOrderState(placed.state) },
        { label: "التاريخ", value: formatDate(placed.created_at) },
      ]} /> : <Banner tone="success" message="استلم النظام طلبك وحجز ثمنه من رصيدك. جارٍ تحميل رقمه وتفاصيله." />}
      <Button send completed title="أُرسل الطلب" onPress={() => {}} />
      {openWalletOrders && <Button title="سجل طلباتي من الرصيد" onPress={openWalletOrders} />}
      {backToOrders && <Button title="العودة إلى طلباتي" variant="ghost" onPress={backToOrders} />}
    </ScrollView>;
  }
  if (queued && outboxActions) {
    const sent = queued.state === "sent";
    return <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <View style={{ alignItems: "center", gap: space.sm, paddingTop: space.md }} accessibilityLiveRegion="polite">
        <StateGlyph key={queued.state} meaning={sent ? "done" : queued.state === "failed" ? "problem" : queued.state === "review" ? "attention" : "info"} size={52} />
        <Txt kind="title" style={{ textAlign: "center" }} accessibilityRole="header">{sent ? "أُرسل الطلب المحفوظ" : "حُفظ الطلب على هذا الهاتف"}</Txt>
        <Txt tone="soft" style={{ textAlign: "center" }}>{sent
          ? "عاد الاتصال واستلم النظام الطلب."
          : "يُرسل تلقائياً حين يعود الاتصال، بالمعرّف نفسه فلا يتكرر. إن تغيّر السعر نطلب موافقتك أولاً."}</Txt>
      </View>
      <OutboxCard entry={queued} hideAmounts={hideAmounts} actions={outboxActions} receipt />
      {newOrder && <Button title="طلب جديد" icon={Plus} onPress={newOrder} />}
      {backToOrders && <Button title="العودة إلى طلباتي" variant="ghost" onPress={backToOrders} />}
    </ScrollView>;
  }
  if (confirmationId) {
    const placed = orders.find((order) => order.id === confirmationId);
    return <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      {placed ? <Receipt title={`استلم النظام طلبك رقم ${placed.order_no}.`} number={placed.order_no} rows={[
        { label: "الزبون", value: placed.customer_name },
        { label: "المبلغ الإجمالي", value: hide(placed.total), strong: true },
        { label: "أجرة التوصيل", value: hide(placed.delivery_fee) },
        { label: "التاريخ", value: formatDate(placed.created_at) },
      ]}>
        <Button title="مشاركة تأكيد الطلب" variant="ghost" onPress={() => {
          setShareError("");
          void Share.share({ message: `NatureCare · طلب ${placed.order_no}\n${placed.customer_name}\n${hide(placed.total)}\n${formatDate(placed.created_at)}` })
            .catch(() => setShareError("تعذّرت المشاركة. حاولي مجدداً."));
        }} />
      </Receipt> : <Banner tone="success" message="استلم النظام طلبك. جارٍ تحميل رقمه وتفاصيله." />}
      {!!shareError && <Banner tone="warning" message={shareError} />}
      <Button send completed title="أُرسل الطلب" onPress={() => {}} />
      {placed && openOrder && <Button title="فتح تفاصيل الطلب" onPress={() => openOrder(confirmationId)} />}
      {!placed && refresh && <Button title="تحديث تفاصيل الطلب" variant="secondary" onPress={refresh} loading={busy} />}
      {backToOrders && <Button title="العودة إلى طلباتي" variant="ghost" onPress={backToOrders} />}
    </ScrollView>;
  }
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }} keyboardShouldPersistTaps="handled">
      <View accessible accessibilityRole="progressbar" accessibilityLabel={`إتمام الطلب، ${steps[step - 1]}`}
        accessibilityValue={{ min: 1, max: 3, now: step }} style={{ flexDirection: "row-reverse", gap: space.xs }}>
        {steps.map((t, i) => (
          <View key={t} style={{ flex: 1, gap: 4 }}>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: step > i ? color.brand : color.line }} />
            <Txt kind="caption" tone={step === i + 1 ? "brand" : "faint"} style={{ textAlign: "center" }}>{t}</Txt>
          </View>
        ))}
      </View>
      {!!(fieldError || error) && <Banner tone="danger" message={fieldError || error} />}
      {step === 3 && !wallet && !sales.pending && <StockReviewCard sales={sales} catalog={catalog} hideAmounts={hideAmounts} requote={() => void run(async () => { await sales.review(catalog); })} />}
      {step === 1 && (
        <Card style={{ gap: space.md }}>
          {(canPayFromBalance || sales.fromBalance) && <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: touch }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt style={{ fontFamily: "ArabicBold" }}>اطلب وادفع من رصيدي</Txt>
                <Txt kind="caption" tone="soft">بسعر الكلفة دون ربحك، ويُخصم من رصيدك المالي.</Txt>
              </View>
              <Switch accessibilityLabel="اطلب وادفع من رصيدي" value={sales.fromBalance} disabled={busy}
                onValueChange={(on) => void toggleBalance(on)} trackColor={{ true: color.brand, false: color.lineStrong }} />
            </View>
            {sales.fromBalance && <Banner tone="info" message={balanceNotice} />}
            {sales.fromBalance && !estimate && !contextFailed && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">جارٍ قراءة رصيدك…</Txt>}
            {sales.fromBalance && contextFailed && <Banner tone="warning" message="تعذّرت قراءة رصيدك الآن. تحققي من الاتصال ثم أعيدي المحاولة." />}
            {estimate && !estimate.short && <Row label="رصيدك المتاح" value={hide(estimate.available)} />}
            {estimate && !estimate.short && <Row label={estimate.fee == null ? "ثمن المنتجات (قبل التوصيل)" : "ثمن الطلب مع التوصيل"} value={hide(estimate.fee == null ? estimate.items - estimate.discount : estimate.total)} />}
            {estimate && <OffersCard offers={context?.offers} items={estimate.items} applied={estimate.applied} hidden={hideAmounts} />}
            {estimate?.short && <Banner tone="danger" message={balanceShort} />}
          </View>}
          {!!customers.length && <SearchSelect label="زبون سابق" placeholder="البحث بالاسم أو الرقم" value={selectedCustomer || ""}
            options={customers.map((customer) => ({ id: customer.phone, name: customer.name, detail: isolateLtr(formatPhone(customer.phone)), keywords: localPhone(customer.phone) }))}
            onChange={(phone) => { const customer = customers.find((item) => item.phone === phone); if (customer) {
              sales.editCustomer({ ...c, name: customer.name, phone: localPhone(customer.phone), address: c.address || customer.address || "" });
              setSelectedCustomer(phone); setFieldError("");
            } }} />}
          {selectedCustomer && <Txt kind="small" tone="brand">رقم الزبون المختار {isolateLtr(formatPhone(c.phone))}</Txt>}
          <Field error={fieldError && c.name.trim().length < 2 ? "اكتبي اسم الزبون" : undefined} label="اسم الزبون" value={c.name} maxLength={120} onChangeText={(v) => { setSelectedCustomer(undefined); set("name", v); }} autoComplete="name" />
          <Field error={fieldError && localPhone(c.phone).length !== 10 ? "راجعي رقم الموبايل" : undefined} label="رقم موبايل الزبون" ltr value={c.phone} maxLength={24} keyboardType="phone-pad" onChangeText={(v) => { setSelectedCustomer(undefined); set("phone", v); }} autoComplete="tel" />
          <Button title="التالي" disabled={sales.fromBalance && (!estimate || estimate.short)} onPress={next} />
        </Card>
      )}
      {step === 2 && (
        <Card style={{ gap: space.md }}>
          <SearchSelect label="المحافظة" options={catalog.provinces} value={sales.province} error={fieldError && !sales.province ? "اختاري المحافظة" : undefined} onChange={(id) => { setFieldError(""); sales.setPlace(id, ""); }} />
          {!!sales.province && <SearchSelect label="المنطقة" options={catalog.areas.filter((a) => a.province_id === sales.province)} value={sales.area} error={fieldError && !sales.area ? "اختاري المنطقة" : undefined} onChange={(id) => { setFieldError(""); sales.setPlace(sales.province, id); }} />}
          <Field error={fieldError && c.address.trim().length < 3 ? "اكتبي عنواناً تفصيلياً" : undefined} label="العنوان التفصيلي" multiline maxLength={1000} value={c.address} onChangeText={(v) => set("address", v)} />
          <Field label="ملاحظة للكابتن (اختياري)" multiline maxLength={1000} value={c.note} onChangeText={(v) => set("note", v)} />
          {estimate && <OffersCard offers={context?.offers} items={estimate.items} applied={estimate.applied} hidden={hideAmounts} />}
          {estimate?.short && <Banner tone="danger" message={balanceShort} />}
          <Button title="مراجعة السعر وأجرة التوصيل" loading={busy} disabled={!!estimate?.short} onPress={next} />
          <Button variant="ghost" title="رجوع" onPress={() => setStep(1)} />
        </Card>
      )}
      {step === 3 && (
        <Card style={{ gap: space.sm }}>
          {sales.pending ? (
            <Banner tone="warning" message="هذا طلب سبق إرساله ولم يصلنا تأكيده. اضغطي للتحقق من نفس الإرسال، ولن يُنشأ طلب ثانٍ." />
          ) : wallet ? (
            sales.balanceQuote && (
              <>
                <Txt kind="title">مراجعة الطلب</Txt>
                <Banner tone="info" message={balanceNotice} />
                <Txt>{c.name} · {isolateLtr(formatPhone(c.phone))}</Txt>
                <Txt tone="soft">{c.address}</Txt>
                {sales.balanceQuote.items.map((i, n) => <Row key={n} label={`${i.name} × ${i.qty}`} value={hide(i.unit_price * i.qty)} />)}
                <Row label="قيمة المنتجات (بسعر الكلفة)" value={hide(sales.balanceQuote.items_total)} />
                <Row label="أجرة التوصيل" value={hide(sales.balanceQuote.delivery_fee)} />
                {(sales.balanceQuote.offers_applied ?? []).filter((a) => Number(a.discount) > 0).map((a, n) => <Row key={n}
                  label={a.scope === "product" ? `عرض ${a.product_name ?? "المنتج"}` : `عرض الإدارة${a.label ? " · " + a.label : ""}`} value={hide(-Number(a.discount))} tone="success" />)}
                {!!sales.balanceQuote.delivery_discount && <Row label="توصيل مجاني (عرض الإدارة)" value={hide(-sales.balanceQuote.delivery_discount)} tone="success" />}
                <Row label="يُخصم من رصيدك" value={hide(sales.balanceQuote.total)} strong tone="brand" />
                <Row label="رصيدك المتاح" value={hide(sales.balanceQuote.available)} />
                <Row label="المتبقي بعد الطلب" value={hide(sales.balanceQuote.remaining)} />
                {sales.balanceQuote.remaining < 0 && <Banner tone="danger" message={balanceShort} />}
              </>
            )
          ) : sales.estimate && !q ? (
            <>
              <Txt kind="title">مراجعة الطلب دون اتصال</Txt>
              <Banner tone="warning" message="لا يوجد اتصال بالنظام. الأسعار تقديرية من النسخة المحفوظة على الهاتف، ويتحقق منها النظام عند الإرسال؛ إن تغيّرت نطلب موافقتك قبل الإرسال." />
              <Txt>{c.name} · {isolateLtr(formatPhone(c.phone))}</Txt>
              <Txt tone="soft">{[sales.estimate.place, c.address].filter(Boolean).join(" · ")}</Txt>
              {sales.estimate.lines.map((i, n) => <Row key={n} label={`${i.name} × ${i.qty}`} value={hide(i.unit_price * i.qty)} />)}
              <Row label="قيمة المنتجات" value={hide(sales.estimate.items_total)} />
              <Row label="أجرة التوصيل" value={sales.estimate.delivery_fee == null ? "تُحسب عند الإرسال" : hide(sales.estimate.delivery_fee)} />
              <Row label="ربحك المتوقع" value={hide(sales.estimate.profit)} tone="success" />
              <Row label="المطلوب من الزبون (تقديري)" value={sales.estimate.total == null ? "—" : hide(sales.estimate.total)} strong tone="brand" />
            </>
          ) : (
            q && (
              <>
                <Txt kind="title">مراجعة الطلب</Txt>
                <Txt>{c.name} · {isolateLtr(formatPhone(c.phone))}</Txt>
                <Txt tone="soft">{c.address}</Txt>
                {q.items.map((i, n) => <Row key={n} label={`${i.name} × ${i.qty}`} value={formatMoney(i.unit_price * i.qty)} />)}
                <Row label="قيمة المنتجات" value={formatMoney(q.items_total)} />
                <Row label="أجرة التوصيل" value={formatMoney(q.delivery_fee)} />
                <Row label="ربحك المتوقع" value={hide(q.items.reduce((a, i) => a + i.profit * i.qty, 0))} tone="success" />
                <Row label="المطلوب من الزبون" value={formatMoney(q.total)} strong tone="brand" />
              </>
            )
          )}
          {duplicate && <Card tone="gold">
            <Txt kind="heading">للزبون طلب سابق اليوم</Txt>
            <Txt>طلب {duplicate.order_no}</Txt>
            {openOrder && <Button title="عرض الطلب السابق" small variant="ghost" onPress={() => openOrder(duplicate.id)} />}
            <Button title="أريد إنشاء طلب ثانٍ" small variant="ghost" onPress={() => setDuplicateApproved(duplicate.id)} />
          </Card>}
          {sales.estimate && !q && !sales.pending && !wallet && keepOffline ? <>
            <Button send title="حفظ الطلب وإرساله عند الاتصال" loading={busy} disabled={!sales.ready || !!duplicate} onPress={() => void keepOffline()} />
            <Button variant="secondary" title="إعادة المحاولة بالاتصال الآن" disabled={busy} onPress={() => void run(async () => { await sales.review(catalog); })} />
          </> : <Button send title={sales.pending ? "تأكيد الإرسال والتحقق" : wallet ? "تأكيد والدفع من رصيدي" : "تأكيد وإرسال الطلب"} loading={busy}
            disabled={!sales.ready || !!duplicate || (wallet ? !sales.pending && (!sales.balanceQuote || sales.balanceQuote.remaining < 0) : !q && !sales.pending)} onPress={() => void confirm()} />}
          {!sales.pending && <Button variant="ghost" title="تعديل البيانات" onPress={() => { sales.setQuote(null); setStep(2); }} />}
        </Card>
      )}
    </ScrollView>
  );
}
