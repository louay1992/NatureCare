import { usePriceRules, usePriceCheck } from "../storefront/PriceAdvice";
import { assess } from "../storefront/priceGuidance";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, StyleSheet, View } from "react-native";
import { useWebKeyboard } from "@naturecare/ui";
import { Calculator } from "lucide-react-native";
import { Banner, Button, Card, Chip, Field, Row, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import { usePalette, useTextScale } from "../../design/Theme";
import { decidePricing } from "../account";
import { Photo, coverOf } from "../parts";
import { SuccessCheck } from "../../design/SuccessCheck";
import { lineFor, type Catalog } from "../model";
import { ProfitInput } from "../storefront/ProfitInput";
import { pricingProduct, type PricingRequest } from "../storefront/fulfilment";
import { rtlRow, Sheet } from "../storefront/controls";
import { productIndex } from "../storefront/options";
import { decisionPlacement, type DecisionPart } from "../storefront/checkoutSteps";

/** Whether the keyboard is up and how much room it leaves above its top: the browser's keyboard (react-native-web sends
 *  no Keyboard events of its own) or the phone's (iOS says before it moves, Android once it has). */
function useKeyboardAbove(): { keyboardOpen: boolean; roomAbove: number } {
  const web = useWebKeyboard();
  const [phone, setPhone] = useState({ keyboardOpen: false, roomAbove: 0 });
  useEffect(() => {
    if (Platform.OS === "web") return;
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (event) => setPhone({ keyboardOpen: true, roomAbove: event.endCoordinates.screenY }));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setPhone({ keyboardOpen: false, roomAbove: 0 }));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return Platform.OS === "web" ? { keyboardOpen: web.open, roomAbove: web.top } : phone;
}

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
  const rules = usePriceRules();
  const check = usePriceCheck(JSON.stringify([request.id, inputs, remember, note, rejecting]), hidden);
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

  // The decision stays above the keyboard while she types a profit or the reason (decisionPlacement). Keyboard down: the
  // error and both buttons sit in the sheet's footer, as in the other sheets of the shop. Keyboard up: the footer, which
  // never scrolls, keeps only the primary action, and the error and the way back follow the field in the body; with too
  // little room above the keyboard (320 px with the largest text) the primary action follows the field as well, so the
  // field she is typing in is never covered.
  const placement = decisionPlacement({ ...useKeyboardAbove(), textScale: useTextScale() });
  const parts: Record<DecisionPart, React.ReactNode> = {
    error: !!error && <Banner key="error" tone="danger" message={error} animate={false} />,
    primary: rejecting
      ? <Button key="primary" title="تأكيد الرفض" variant="danger" loading={busy} onPress={() => void send(false)} />
      : <Button key="primary" title="اعتماد الربح والإضافات" send disabled={!valid} loading={busy} onPress={() => check.check(lines.map(({ product, amount }) => assess(rules, product, amount)), () => void send(true))} />,
    secondary: rejecting
      ? <Button key="secondary" title="العودة للتسعير" variant="ghost" disabled={busy} onPress={() => { setRejecting(false); setError(""); }} />
      : <Button key="secondary" title="رفض الإضافات" variant="ghost" disabled={busy} onPress={() => { setRejecting(true); setError(""); }} />,
  };
  const footer = decision ? <Button title="رجوع إلى الطلب" onPress={openOrder} /> : placement.footer.length > 0 ? (
    <View style={styles.footer}>{placement.footer.map((part) => parts[part])}</View>
  ) : undefined;
  const after = placement.body.length > 0 && <View style={styles.footer}>{placement.body.map((part) => parts[part])}</View>;

  return (
    <Sheet title={`تسعير إضافات طلب ${request.order_no}`} onClose={close} busy={busy} footer={footer} focusKey={decision ? "decided" : rejecting ? "rejecting" : "pricing"}>
      {decision ? <View style={styles.result}>
        <SuccessCheck size={34} />
        <Txt kind="title" tone="success" accessibilityLiveRegion="polite">{decision.status === "approved" ? "اعتُمدت الإضافات" : "سُجّل رفض الإضافات"}</Txt>
        {decision.total != null && <Row label="إجمالي الطلب المعتمد" value={money(decision.total)} strong />}
      </View> : <>
        <Txt tone="soft">{request.customer_name}{request.captain ? ` · أضافها ${request.captain}` : ""}</Txt>
        {!!request.note && <Txt kind="small">{request.note}</Txt>}
        {rejecting ? <>
          {/* With too little room above the keyboard for a footer, the box is lower (it scrolls its text), so all of it
              shows under the title. */}
          <Field label="سبب الرفض (اختياري)" value={note} onChangeText={setNote} maxLength={500} multiline editable={!busy}
            {...(placement.footer.length === 0 ? { numberOfLines: 1, style: { minHeight: 60 } } : {})} />
          {after}
        </> : <>
          {lines.map(({ line, product, value, amount, problem }) => (
            <Card key={product.id}>
              <View style={styles.heading}>
                <View style={{ width: 54 }}><Photo label={line.name} product={index.get(product.id) ?? product} uri={coverOf(index.get(product.id) ?? product)} height={54} /></View>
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
          {after}
        </>}
      </>}
      {check.modal}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  heading: { ...rtlRow, gap: space.sm },
  result: { gap: space.md, paddingBottom: space.md },
  footer: { gap: space.sm },
});
