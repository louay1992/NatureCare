import { recentCustomerOrder } from "../storefront/activity";
import {PointCampaign} from "../storefront/PointCampaign";
import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, Share, useWindowDimensions, View } from "react-native";
import Animated, { FadeOutRight, LinearTransition, ReduceMotion, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Trash2 } from "lucide-react-native";
import { Banner, Button, Card, Chip, Empty, Field, Row, Txt } from "../../design/kit";
import { Receipt } from "../../design/Receipt";
import { radius, space, touch } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { formatDate, formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { checkoutCustomer, localPhone, type Catalog, type Item, type Order, type Place, type Product } from "../model";
import { Photo, Stepper, coverOf } from "../parts";
import { timing } from "../../design/motion";
import { fold } from "../storefront/catalogue";
import { ProfitInput } from "../storefront/ProfitInput";
import { purchasePreview } from "../storefront/pricing";
import type { Sales } from "../sales";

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
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.25;
  const [undo, setUndo] = useState<Item | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [undoError, setUndoError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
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
  if (sales.pending) return <PendingCard sales={sales} />;
  if (!sales.ready) return <Empty title="جارٍ استعادة السلة…" />;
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
      {lines.map(({ i, p, preview }) => (
        <Animated.View key={i.product_id} layout={LinearTransition.duration(220).reduceMotion(ReduceMotion.System)}
          exiting={FadeOutRight.duration(220).reduceMotion(ReduceMotion.System)}>
          <Card>
{p&&<PointCampaign product={p} qty={i.qty} compact/>}
          <View style={{ flexDirection: "row-reverse", gap: space.md }}>
            <View style={{ width: 72 }}>{p && <Photo uri={coverOf(p)} label={p.name} height={72} />}</View>
            <View style={{ flex: 1 }}>
              <Txt kind="heading">{p?.name || "منتج خارج الكتالوج"}</Txt>
              {p && <Txt tone="soft" kind="small">سعر القطعة {formatMoney(p.price)}</Txt>}
            </View>
            {/* A small icon (with undo) instead of a full-width red button under every product. */}
            <DeleteButton label={`إزالة ${p?.name || "المنتج"} من السلة`} remove={() => remove(i)} />
          </View>
          {p && (
            <>
              <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm, justifyContent: "space-between", alignItems: "center" }}>
                <Stepper label={p.name} value={i.qty} min={1} max={p.max_order_qty ?? 10000} onChange={(q) => sales.upsert({ ...i, qty: q })} />
                <Txt kind="heading" tone="brand">{preview?.total == null ? "—" : formatMoney(preview.total)}</Txt>
              </View>
              {!!preview?.problem && <Txt kind="small" tone="warning" accessibilityLiveRegion="polite">{preview.problem}</Txt>}
              {editing === i.product_id ? (
                <ProfitEdit item={i} product={p} remembered={profits[p.id]} hidden={hideAmounts}
                  close={() => setEditing(null)} onSave={sales.upsert} />
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel={`تعديل ربحك للقطعة، الحالي ${hideAmounts ? "مخفي" : formatMoney(i.profit)}`}
                  onPress={() => setEditing(i.product_id)} style={({ pressed }) => ({ flexDirection: "row-reverse", flexWrap: "wrap",
                    alignItems: "center", justifyContent: "space-between", gap: space.sm, minHeight: 48, opacity: pressed ? 0.7 : 1 })}>
                  <Txt kind="small" tone="soft">ربحك للقطعة <Txt kind="small" tone="success">{hide(i.profit)}</Txt></Txt>
                  <Txt kind="small" tone="brand" style={{ textDecorationLine: "underline" }}>تعديل</Txt>
                </Pressable>
              )}
            </>
          )}
          </Card>
        </Animated.View>
      ))}
      <Card>
        <Row label="قيمة المنتجات (تقدير)" value={total} />
        <Row label="ربحك المتوقع" value={needsReview || stale ? "—" : hide(profit)} tone="success" />
        <Txt kind="caption" tone="faint">أجرة التوصيل والإجمالي النهائي يحسبهما النظام في خطوة المراجعة.</Txt>
        <Button variant="ghost" title="إضافة منتج آخر" onPress={browse} />
      </Card>
    </ScrollView>
    {/* The next step stays in reach however many products are in the cart (same bar as the product page). */}
    <View style={{ flexDirection: stack ? "column" : "row-reverse", alignItems: stack ? "stretch" : "center", gap: space.md, padding: space.md, paddingHorizontal: space.lg,
      borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface }}>
      <View style={stack ? undefined : { flex: 1 }}>
        <Txt kind="caption" tone="soft">قيمة المنتجات</Txt>
        <Txt kind="heading" tone="brand">{total}</Txt>
      </View>
      <View style={stack ? undefined : { flex: 1.4 }}>
        <Button title="إتمام الطلب" disabled={!!stale || needsReview || editing != null || !lines.length} onPress={checkout} />
      </View>
    </View>
    </View>
  );
}

function ProfitEdit({ item, product, remembered, onSave, close, hidden }: {
  item: Item; product: Product; remembered?: number; onSave: (i: Item) => void; close: () => void; hidden: boolean;
}) {
  const [value, setValue] = useState(String(item.profit));
  const { line, problem, total } = purchasePreview(product, item.qty, value);
  return (
    <View style={{ gap: space.sm }}>
      <ProfitInput product={product} value={value} onChange={setValue} amount={line?.profit} problem={problem}
        remembered={remembered} hideAmounts={hidden} autoFocus />
      <Row label="إجمالي الزبون لهذا البند" value={total == null ? "—" : formatMoney(total)} />
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
        <Button small title="حفظ التعديل" disabled={!line} onPress={() => {
          if (!line) return;
          onSave(line);
          Keyboard.dismiss();
          close();
        }} />
        <Button small variant="ghost" title="إلغاء التعديل" onPress={() => { Keyboard.dismiss(); close(); }} />
      </View>
    </View>
  );
}

function PendingCard({ sales }: { sales: Sales }) {
  const p = sales.pending!;
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <Card tone="gold">
        <Txt kind="title">طلب بانتظار التأكيد</Txt>
        <Txt>{p.p_customer.name} · {p.p_customer.phone}</Txt>
        <Txt tone="soft">لم يصلنا تأكيد استلام هذا الطلب (ربما انقطع الاتصال). أعيدي التحقق: النظام يحتفظ برقم واحد لهذا الطلب ولن ينشئ نسخة ثانية.</Txt>
      </Card>
    </ScrollView>
  );
}

// ---- Checkout: customer -> place -> review/confirm ---------------------------------------------------------
function Pick({ title, values, current, onChange }: { title: string; values: Place[]; current: string; onChange: (id: string) => void }) {
  return (
    <View style={{ gap: space.sm }}>
      <Txt kind="small" tone="soft">{title}</Txt>
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
        {values.map((v) => <Chip key={v.id} title={v.name} active={current === v.id} onPress={() => onChange(v.id)} />)}
      </View>
      {!values.length && <Txt kind="small" tone="faint">لا تتوفر خيارات حالياً.</Txt>}
    </View>
  );
}

type KnownCustomer = { name: string; phone: string; address?: string | null };
export function CheckoutScreen({ sales, catalog, hideAmounts, busy, error, run, confirm, customers = [], orders = [], openOrder, confirmationId, backToOrders, refresh }: { sales: Sales; catalog: Catalog; hideAmounts: boolean; busy: boolean; error: string; run: (t: () => Promise<void>) => Promise<boolean>; confirm: () => Promise<void>; customers?: KnownCustomer[]; orders?: Order[]; openOrder?: (id: string) => void; confirmationId?: string; backToOrders?: () => void; refresh?: () => void }) {
  const color = usePalette();
  const [step, setStep] = useState(sales.pending ? 3 : sales.quote ? 3 : 1);
  const [showAllCustomers, setShowAllCustomers] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<string>();
  const [fieldError, setFieldError] = useState("");
  const [duplicateApproved, setDuplicateApproved] = useState("");
  const [shareError, setShareError] = useState("");
  const c = sales.customer;
  const set = (k: keyof typeof c, v: string) => sales.editCustomer({ ...c, [k]: v });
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
        void run(async () => { await sales.review(); setStep(3); });
      }
    } catch (e) { setFieldError((e as Error).message); }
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
      {step === 1 && (
        <Card style={{ gap: space.md }}>
          {/* Earlier customers from her own delivered orders: one tap fills the name, phone and address. */}
          {(() => {
            const name = fold(c.name);
            const phone = localPhone(c.phone);
            const matches = customers.filter((k) => (!name && !phone) ||
              (name && fold(k.name).includes(name)) || (phone && localPhone(k.phone).includes(phone)))
              .filter((k) => !(localPhone(k.phone) === phone && k.name === c.name.trim()));
            const known = showAllCustomers ? matches : matches.slice(0, 6);
            return known.length > 0 && (
              <View style={{ gap: space.sm }}>
                <Txt kind="small" tone="soft">زبائن سابقون</Txt>
                <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
                  {known.map((k) => <Chip key={k.phone} title={k.name} active={false}
                    onPress={() => { sales.editCustomer({ ...c, name: k.name, phone: localPhone(k.phone), address: c.address || k.address || "" }); setSelectedCustomer(k.phone); }} />)}
                </View>
                {matches.length > 6 && <Button small variant="ghost" title={showAllCustomers ? "عرض أقل من الزبائن" : `عرض بقية الزبائن (${matches.length - 6})`}
                  onPress={() => setShowAllCustomers(!showAllCustomers)} />}
              </View>
            );
          })()}
          {selectedCustomer && <Txt kind="small" tone="brand">رقم الزبون المختار {isolateLtr(formatPhone(c.phone))}</Txt>}
          <Field label="اسم الزبون" value={c.name} maxLength={120} onChangeText={(v) => { setSelectedCustomer(undefined); set("name", v); }} autoComplete="name" />
          <Field label="رقم موبايل الزبون" ltr value={c.phone} maxLength={24} keyboardType="phone-pad" onChangeText={(v) => { setSelectedCustomer(undefined); set("phone", v); }} autoComplete="tel" />
          <Button title="التالي" onPress={next} />
        </Card>
      )}
      {step === 2 && (
        <Card style={{ gap: space.md }}>
          <Pick title="المحافظة" values={catalog.provinces} current={sales.province} onChange={(id) => sales.setPlace(id, "")} />
          {!!sales.province && <Pick title="المنطقة" values={catalog.areas.filter((a) => a.province_id === sales.province)} current={sales.area} onChange={(id) => sales.setPlace(sales.province, id)} />}
          <Field label="العنوان التفصيلي" multiline maxLength={1000} value={c.address} onChangeText={(v) => set("address", v)} />
          <Field label="ملاحظة للكابتن (اختياري)" multiline maxLength={1000} value={c.note} onChangeText={(v) => set("note", v)} />
          <Button title="مراجعة السعر وأجرة التوصيل" loading={busy} onPress={next} />
          <Button variant="ghost" title="رجوع" onPress={() => setStep(1)} />
        </Card>
      )}
      {step === 3 && (
        <Card style={{ gap: space.sm }}>
          {sales.pending ? (
            <Banner tone="warning" message="هذا طلب سبق إرساله ولم يصلنا تأكيده. اضغطي للتحقق من نفس الإرسال، ولن يُنشأ طلب ثانٍ." />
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
          <Button send title={sales.pending ? "تأكيد الإرسال والتحقق" : "تأكيد وإرسال الطلب"} loading={busy} disabled={!sales.ready || !!duplicate || (!q && !sales.pending)} onPress={() => void confirm()} />
          {!sales.pending && <Button variant="ghost" title="تعديل البيانات" onPress={() => { sales.setQuote(null); setStep(2); }} />}
        </Card>
      )}
    </ScrollView>
  );
}
