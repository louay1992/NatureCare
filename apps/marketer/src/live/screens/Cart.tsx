import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Trash2 } from "lucide-react-native";
import { Banner, Button, Card, Chip, Empty, Field, Row, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { formatAmount, formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { checkoutCustomer, lineFor, type Catalog, type Item, type Place } from "../model";
import { Photo, Stepper, coverOf } from "../parts";
import { IconButton } from "../storefront/controls";
import type { Sales } from "../sales";

export function CartScreen({ sales, catalog, hideAmounts, browse, checkout }: { sales: Sales; catalog: Catalog; hideAmounts: boolean; browse: () => void; checkout: () => void }) {
  const color = usePalette();
  const [undo, setUndo] = useState<Item | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const lines = sales.cart.map((i) => ({ i, p: catalog.products.find((p) => p.id === i.product_id) }));
  const estimate = lines.reduce((a, { i, p }) => a + (p ? (p.price + i.profit) * i.qty : 0), 0);
  const profit = lines.reduce((a, { i }) => a + i.profit * i.qty, 0);
  const stale = lines.filter((l) => !l.p).length;
  if (sales.pending) return <PendingCard sales={sales} />;
  if (!lines.length && !undo)
    return <Empty title="سلّتك فارغة" body="اختاري منتجات من الكتالوج وحدّدي ربحك لكل قطعة." action={{ title: "تصفّح المنتجات", onPress: browse }} />;
  const remove = (i: Item) => { sales.remove(i.product_id); setUndo(i); clearTimeout(timer.current); timer.current = setTimeout(() => setUndo(null), 6000); };
  return (
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }} keyboardShouldPersistTaps="handled">
      {!!undo && (
        <Banner tone="info" message="أُزيل المنتج من السلة." action={{ title: "تراجع", onPress: () => { sales.upsert(undo); setUndo(null); clearTimeout(timer.current); } }} />
      )}
      {stale > 0 && <Banner tone="danger" message="بعض المنتجات لم تعد في الكتالوج. أزيليها قبل المتابعة." />}
      {lines.map(({ i, p }) => (
        <Card key={i.product_id}>
          <View style={{ flexDirection: "row-reverse", gap: space.md }}>
            <View style={{ width: 72 }}>{p && <Photo uri={coverOf(p)} label={p.name} height={72} />}</View>
            <View style={{ flex: 1 }}>
              <Txt kind="heading">{p?.name || "منتج خارج الكتالوج"}</Txt>
              {p && <Txt tone="soft" kind="small">{formatAmount(p.price)} + ربح {hide(i.profit)}</Txt>}
            </View>
            {/* A small icon (with undo) instead of a full-width red button under every product. */}
            <IconButton icon={Trash2} label={`إزالة ${p?.name || "المنتج"} من السلة`} onPress={() => remove(i)} />
          </View>
          {p && (
            <>
              <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
                <Stepper label={p.name} value={i.qty} min={1} max={p.max_order_qty ?? 10000} onChange={(q) => sales.upsert({ ...i, qty: q })} />
                <Txt kind="heading" tone="brand">{formatMoney((p.price + i.profit) * i.qty)}</Txt>
              </View>
              <ProfitEdit item={i} product={p} onSave={sales.upsert} hidden={hideAmounts} />
            </>
          )}
        </Card>
      ))}
      <Card>
        <Row label="قيمة المنتجات (تقدير)" value={formatMoney(estimate)} />
        <Row label="ربحك المتوقع" value={hide(profit)} tone="success" />
        <Txt kind="caption" tone="faint">أجرة التوصيل والإجمالي النهائي يحسبهما النظام في خطوة المراجعة.</Txt>
        <Button variant="ghost" title="إضافة منتج آخر" onPress={browse} />
      </Card>
    </ScrollView>
    {/* The next step stays in reach however many products are in the cart (same bar as the product page). */}
    <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.md, padding: space.md, paddingHorizontal: space.lg,
      borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface }}>
      <View style={{ flex: 1 }}>
        <Txt kind="caption" tone="soft">قيمة المنتجات</Txt>
        <Txt kind="heading" tone="brand" numberOfLines={1}>{formatMoney(estimate)}</Txt>
      </View>
      <View style={{ flex: 1.4 }}>
        <Button title="إتمام الطلب" disabled={!!stale || !lines.length} onPress={checkout} />
      </View>
    </View>
    </View>
  );
}

// A one-line summary that opens into the field: the cart card is half as tall when the profit is already set.
function ProfitEdit({ item, product, onSave, hidden }: { item: Item; product: Parameters<typeof lineFor>[0]; onSave: (i: Item) => void; hidden?: boolean }) {
  const [v, setV] = useState(String(item.profit));
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  if (!open && !err) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`تعديل ربحك للقطعة، الحالي ${hidden ? "مخفي" : formatMoney(item.profit)}`} onPress={() => setOpen(true)}
        style={({ pressed }) => ({ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", minHeight: 48, opacity: pressed ? 0.7 : 1 })}>
        <Txt kind="small" tone="soft">ربحك للقطعة <Txt kind="small" tone="success">{hidden ? "••••" : formatMoney(item.profit)}</Txt></Txt>
        <Txt kind="small" tone="brand" style={{ textDecorationLine: "underline" }}>تعديل</Txt>
      </Pressable>
    );
  }
  return (
    <Field label="ربحك للقطعة" ltr value={v} keyboardType="decimal-pad" error={err} autoFocus={open} onBlur={() => { if (!err) setOpen(false); }}
      onChangeText={(t) => { setV(t); try { onSave(lineFor(product, String(item.qty), t)); setErr(""); } catch (e) { setErr((e as Error).message); } }} />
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
export function CheckoutScreen({ sales, catalog, hideAmounts, busy, error, run, confirm, customers = [] }: { sales: Sales; catalog: Catalog; hideAmounts: boolean; busy: boolean; error: string; run: (t: () => Promise<void>) => Promise<boolean>; confirm: () => Promise<void>; customers?: KnownCustomer[] }) {
  const color = usePalette();
  const [step, setStep] = useState(sales.pending ? 3 : sales.quote ? 3 : 1);
  const [fieldError, setFieldError] = useState("");
  const c = sales.customer;
  const set = (k: keyof typeof c, v: string) => sales.editCustomer({ ...c, [k]: v });
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const q = sales.quote;
  const steps = ["الزبون", "العنوان", "المراجعة"];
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
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
        {steps.map((t, i) => (
          <View key={t} style={{ flex: 1, gap: 4 }}>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: step > i ? color.brand : color.line }} />
            <Txt kind="caption" tone={step === i + 1 ? "brand" : "faint"} style={{ textAlign: "center" }}>{i + 1}. {t}</Txt>
          </View>
        ))}
      </View>
      {!!(fieldError || error) && <Banner tone="danger" message={fieldError || error} />}
      {step === 1 && (
        <Card style={{ gap: space.md }}>
          {/* Earlier customers from her own delivered orders: one tap fills the name, phone and address. */}
          {(() => {
            const typed = c.name.trim() || c.phone.trim();
            const digitsTyped = c.phone.replace(/\D/g, "");
            const known = customers.filter((k) => !typed || k.name.includes(c.name.trim()) || (!!digitsTyped && k.phone.includes(digitsTyped)))
              .filter((k) => !(k.phone === c.phone.replace(/\D/g, "") && k.name === c.name.trim())).slice(0, 6);
            return known.length > 0 && (
              <View style={{ gap: space.sm }}>
                <Txt kind="small" tone="soft">زبائن سابقون</Txt>
                <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
                  {known.map((k) => <Chip key={k.phone} title={k.name} active={false}
                    onPress={() => sales.editCustomer({ ...c, name: k.name, phone: k.phone, address: c.address || k.address || "" })} />)}
                </View>
              </View>
            );
          })()}
          <Field label="اسم الزبون" value={c.name} maxLength={120} onChangeText={(v) => set("name", v)} autoComplete="name" />
          <Field label="رقم موبايل الزبون" ltr value={c.phone} maxLength={24} keyboardType="phone-pad" onChangeText={(v) => set("phone", v)} autoComplete="tel" />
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
          <Button send title={sales.pending ? "تأكيد الإرسال والتحقق" : "تأكيد وإرسال الطلب"} loading={busy} disabled={!sales.ready || (!q && !sales.pending)} onPress={() => void confirm()} />
          {!sales.pending && <Button variant="ghost" title="تعديل البيانات" onPress={() => { sales.setQuote(null); setStep(2); }} />}
        </Card>
      )}
    </ScrollView>
  );
}
