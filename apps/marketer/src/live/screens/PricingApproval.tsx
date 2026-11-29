import React, { useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Calculator, CheckCircle2 } from "lucide-react-native";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Card, Chip, Field, Row, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { decidePricing } from "../account";
import { lineFor } from "../model";
import { ProfitInput } from "../storefront/ProfitInput";
import { pricingProduct, type PricingRequest } from "../storefront/fulfilment";
import { rtlRow, Sheet } from "../storefront/controls";

export function PricingNotice({ request, open }: { request: PricingRequest; open: () => void }) {
  const color = usePalette();
  return (
    <Card>
      <View style={styles.heading}>
        <Calculator color={color.brand} size={20} />
        <Txt kind="heading" style={styles.flex}>منتجات بانتظار تسعيرك</Txt>
      </View>
      <Txt kind="small" tone="soft">طلب {request.order_no} · {request.customer_name}</Txt>
      <Txt kind="small">{request.items.map((item) => `${item.name} × ${item.qty}`).join("، ")}</Txt>
      <Button title="مراجعة المنتجات المضافة" onPress={open} small />
    </Card>
  );
}

export function PricingApproval({ request, currentTotal, hidden, close, openOrder, onDecided }: {
  request: PricingRequest; currentTotal?: number; hidden: boolean; close: () => void; openOrder: () => void; onDecided: (id: string) => void;
}) {
  const color = usePalette();
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [remember, setRemember] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [decision, setDecision] = useState<{ status: string; total?: number }>();
  const running = useRef(false);
  const money = (amount: number) => hidden ? "••••" : formatMoney(amount);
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

  return (
    <Sheet title={`تسعير إضافات طلب ${request.order_no}`} onClose={close} busy={busy}>
      {decision ? <Animated.View entering={FadeInUp.duration(240).reduceMotion(ReduceMotion.System)} style={styles.result}>
        <CheckCircle2 color={color.success} size={34} />
        <Txt kind="title" tone="success" accessibilityLiveRegion="polite">{decision.status === "approved" ? "اعتُمدت الإضافات" : "سُجّل رفض الإضافات"}</Txt>
        {decision.total != null && <Row label="إجمالي الطلب المعتمد" value={money(decision.total)} strong />}
        <Button title="رجوع إلى الطلب" onPress={openOrder} />
      </Animated.View> : <>
        <Txt tone="soft">{request.customer_name}{request.captain ? ` · أضافها ${request.captain}` : ""}</Txt>
        {!!request.note && <Txt kind="small">{request.note}</Txt>}
        {rejecting ? <Field label="سبب الرفض (اختياري)" value={note} onChangeText={setNote} maxLength={500} multiline editable={!busy} /> : <>
          {lines.map(({ line, product, value, amount, problem }) => (
            <Card key={product.id}>
              <Txt kind="heading">{line.name} × {line.qty}</Txt>
              <Row label="سعر القطعة قبل ربحك" value={money(line.price)} />
              <ProfitInput product={product} value={value} problem={problem} amount={amount}
                onChange={(text) => setInputs((previous) => ({ ...previous, [product.id]: text }))} hideAmounts={hidden} />
              <Row label="سعر القطعة للزبون" value={amount !== undefined ? money(line.price + amount) : "—"} strong />
            </Card>
          ))}
          <Chip title="احفظي الربح لهذه المنتجات" active={remember} onPress={() => setRemember(!remember)} />
          <Row label="قيمة الإضافات" value={valid ? money(addedTotal) : "—"} />
          {currentTotal != null && <Row label="إجمالي الطلب بعد الإضافة" value={valid ? money(currentTotal + addedTotal) : "—"} strong />}
        </>}
        {!!error && <Banner tone="danger" message={error} />}
        {rejecting ? <>
          <Button title="تأكيد الرفض" variant="danger" loading={busy} onPress={() => void send(false)} />
          <Button title="العودة للتسعير" variant="ghost" disabled={busy} onPress={() => { setRejecting(false); setError(""); }} />
        </> : <>
          <Button title="اعتماد الربح والإضافات" send disabled={!valid} loading={busy} onPress={() => void send(true)} />
          <Button title="رفض الإضافات" variant="ghost" disabled={busy} onPress={() => { setRejecting(true); setError(""); }} />
        </>}
      </>}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  heading: { ...rtlRow, gap: space.sm },
  result: { gap: space.md, paddingBottom: space.md },
});
