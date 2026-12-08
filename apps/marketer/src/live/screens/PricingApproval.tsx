import React, { useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Calculator } from "lucide-react-native";
import { Banner, Button, Card, Chip, Field, Row, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { decidePricing } from "../account";
import { Photo, coverOf } from "../parts";
import { SuccessCheck } from "../../design/SuccessCheck";
import { lineFor, type Catalog } from "../model";
import { ProfitInput } from "../storefront/ProfitInput";
import { pricingProduct, type PricingRequest } from "../storefront/fulfilment";
import { rtlRow, Sheet } from "../storefront/controls";
import { productIndex } from "../storefront/options";

export function PricingNotice({ request, open }: { request: PricingRequest; open: () => void }) {
  const color = usePalette();
  return (
    <Card>
      <View style={styles.heading}>
        <Calculator color={color.brand} size={20} />
        <Txt kind="heading" style={styles.flex}>منتجات بانتظار تسعيرك</Txt>
      </View>
      <Txt kind="small" tone="soft" selectable>طلب {request.order_no} · {request.customer_name}</Txt>
      <Txt kind="small">{request.items.map((item) => `${item.name} × ${item.qty}`).join("، ")}</Txt>
      <Button title="مراجعة المنتجات المضافة" onPress={open} small />
    </Card>
  );
}

export function PricingApproval({ request, currentTotal, hidden, close, openOrder, onDecided, catalog }: {
  catalog?: Catalog; request: PricingRequest; currentTotal?: number; hidden: boolean; close: () => void; openOrder: () => void; onDecided: (id: string) => void;
}) {
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [remember, setRemember] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [decision, setDecision] = useState<{ status: string; total?: number }>();
  const running = useRef(false);
  const money = (amount: number) => hidden ? "••••" : formatMoney(amount);
  // A family's option is its own product: its picture, not its card's.
  const index = useMemo(() => productIndex(catalog ?? { products: [] }), [catalog]);
  const lines = useMemo(() => request.items.map((line) => {
    const product = pricingProduct(line);
    const value = inputs[product.id] ?? "";
    try {
      const entry = lineFor(product, String(line.qty), value);
      return { line, product, value, amount: entry.profit, problem: "" };
    } catch (problem) {
      return { line, product, value, amount: undefined, problem: (problem as Error).message };
    }
  }), [request, inputs]);
  const valid = lines.length > 0 && lines.every(({ amount }) => amount !== undefined);
  const addedTotal = lines.reduce((total, { line, amount }) => total + (line.price + (amount ?? 0)) * line.qty, 0);

  async function send(approve: boolean) {
    if (running.current || (approve && !valid)) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const profits = approve ? Object.fromEntries(lines.map(({ product, amount }) => [product.id, amount!])) : {};
      const result = await decidePricing(request.id, approve, profits, note.trim(), approve && remember);
      setDecision(result);
      onDecided(request.id);
    } catch (problem) {
      setError((problem as Error).message || "تعذّر تسجيل قرارك. أعيدي المحاولة أو حدّثي الطلب.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  // The decision stays above the keyboard while she types a profit: the error and both buttons sit in the sheet's footer
  // (as in the other sheets of the shop), and the scrolling body keeps only the products and the totals.
  const footer = decision ? <Button title="رجوع إلى الطلب" onPress={openOrder} /> : (
    <View style={styles.footer}>
      {!!error && <Banner tone="danger" message={error} animate={false} />}
      {rejecting ? <>
        <Button title="تأكيد الرفض" variant="danger" loading={busy} onPress={() => void send(false)} />
        <Button title="العودة للتسعير" variant="ghost" disabled={busy} onPress={() => { setRejecting(false); setError(""); }} />
      </> : <>
        <Button title="اعتماد الربح والإضافات" send disabled={!valid} loading={busy} onPress={() => void send(true)} />
        <Button title="رفض الإضافات" variant="ghost" disabled={busy} onPress={() => { setRejecting(true); setError(""); }} />
      </>}
    </View>
  );

  return (
    <Sheet title={`تسعير إضافات طلب ${request.order_no}`} onClose={close} busy={busy} footer={footer} focusKey={decision ? "decided" : rejecting ? "rejecting" : "pricing"}>
      {decision ? <View style={styles.result}>
        <SuccessCheck size={34} />
        <Txt kind="title" tone="success" accessibilityLiveRegion="polite">{decision.status === "approved" ? "اعتُمدت الإضافات" : "سُجّل رفض الإضافات"}</Txt>
        {decision.total != null && <Row label="إجمالي الطلب المعتمد" value={money(decision.total)} strong />}
      </View> : <>
        <Txt tone="soft">{request.customer_name}{request.captain ? ` · أضافها ${request.captain}` : ""}</Txt>
        {!!request.note && <Txt kind="small">{request.note}</Txt>}
        {rejecting ? <Field label="سبب الرفض (اختياري)" value={note} onChangeText={setNote} maxLength={500} multiline editable={!busy} /> : <>
          {lines.map(({ line, product, value, amount, problem }) => (
            <Card key={product.id}>
              <View style={styles.heading}>
                <View style={{ width: 54 }}><Photo label={line.name} uri={coverOf(index.get(product.id) ?? product)} height={54} /></View>
                <Txt kind="heading" style={styles.flex}>{line.name} × {line.qty}</Txt>
              </View>
              <Row label="سعر القطعة قبل ربحك" value={money(line.price)} />
              <ProfitInput product={product} value={value} problem={problem} amount={amount}
                onChange={(text) => setInputs((previous) => ({ ...previous, [product.id]: text }))} hideAmounts={hidden} />
              <Row label="سعر القطعة للزبون" value={amount !== undefined ? money(line.price + amount) : "—"} strong />
            </Card>
          ))}
          <Chip title="احفظي الربح لهذه المنتجات" active={remember} onPress={() => setRemember(!remember)} />
          {currentTotal != null && <Row label="إجمالي الطلب قبل الإضافة" value={money(currentTotal)} />}
          <Row label="قيمة الإضافات" value={valid ? money(addedTotal) : "—"} />
          <Row label="الزيادة في ربحك المتوقع" value={valid ? money(lines.reduce((sum, item) => sum + (item.amount ?? 0) * item.line.qty, 0)) : "—"} tone="success" />
          {currentTotal != null && <Row label="إجمالي الطلب بعد الإضافة" value={valid ? money(currentTotal + addedTotal) : "—"} strong />}
        </>}
      </>}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  heading: { ...rtlRow, gap: space.sm },
  result: { gap: space.md, paddingBottom: space.md },
  footer: { gap: space.sm },
});
