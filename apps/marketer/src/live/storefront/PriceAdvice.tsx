import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, View } from "react-native";
import { Button, Field, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import { rpc } from "../api";
import { digits, type Catalog, type Product } from "../model";
import { Sheet } from "./controls";
import { assess, equivalentSales, grades, policy, type Advice, type Evidence } from "./priceGuidance";

function session(catalog?: Catalog) {
  let pending: Promise<Evidence> | undefined;
  let stamp = 0;
  return {
    rules: policy(catalog),
    evidence() {
      if (!pending || Date.now() - stamp > 300000) {
        stamp = Date.now();
        pending = rpc<Evidence>("seller_price_evidence").catch(() => ({}));
      }
      return pending;
    },
  };
}
const Context = createContext(session());
export const usePriceRules = () => useContext(Context).rules;

export function AdviceProvider({ catalog, children }: { catalog: Catalog; children: React.ReactNode }) {
  const current = useMemo(() => session(catalog), [catalog]);
  return <Context.Provider value={current}>{children}</Context.Provider>;
}

export function useEvidence(enabled: boolean, basesOnly = false) {
  const current = useContext(Context);
  const [data, set] = useState<{ source: typeof current; evidence: Evidence }>();
  useEffect(() => {
    if (!enabled || current.rules.revision == null) return;
    let active = true;
    const request = basesOnly
      ? rpc<Evidence>("seller_price_evidence", { p_history: false }).catch(() => ({}))
      : current.evidence();
    void request.then(evidence => { if (active) set({ source: current, evidence }); });
    return () => { active = false; };
  }, [current, enabled, basesOnly]);
  return data?.source === current && enabled ? data.evidence : undefined;
}

export function Comparison({ info, apply }: { info: Advice; apply?: (amount: string) => void }) {
  const [sales, edit] = useState("");
  const count = equivalentSales(info.amount, info.proposed, Number(digits(sales)));
  const [simulate, toggle] = useState(false);
  return <View style={{ gap: space.xs }}>
    <Txt kind="small">سعركِ {formatMoney(info.total)} · ربحكِ {formatMoney(info.amount)}</Txt>
    <Txt kind="small" tone="success">المقترح {formatMoney(info.target)} · ربحكِ {formatMoney(info.proposed)}</Txt>
    <Txt kind="caption">يوفّر الزبون {formatMoney(info.gap)} على القطعة.</Txt>
    {apply && <Button title="اعتماد المقترح" small variant="secondary" testID="price-suggest" onPress={() => apply(String(info.proposed))} />}
    {info.proposed > 0 && <Button small variant="ghost" title={simulate ? "إخفاء المحاكي" : "كم قطعة تعوّض فرق الربح؟"}
      onPress={() => toggle(!simulate)} />}
    {simulate && <><Field label="عدد القطع بالسعر الحالي" value={sales} keyboardType="number-pad" maxLength={4} onChangeText={edit} />
      {count != null && <Txt kind="small">لتحقيق نفس الربح على الأقل بالسعر المقترح، يلزم بيع {count} قطعة. هذا حساب للمقارنة فقط.</Txt>}</>}
  </View>;
}

// A calculator inside the existing help panel. Only the explicit action
// below fills the profit field. Validation and saving still use the same line.
export function CustomerTarget({ base, max, apply }: { base: number; max: number; apply: (value: string) => void }) {
  const [text, edit] = useState("");
  const raw = digits(text.trim()).replaceAll("٬", ",");
  const total = /^(?:\d{1,10}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw) ? Number(raw.replaceAll(",", "")) : NaN;
  const profit = Math.round((total - base) * 100) / 100;
  const problem = !raw ? "" : !Number.isFinite(profit) || profit < 0 ? "أدخلي سعراً يغطّي سعر القطعة."
    : profit > max ? "هذا السعر يتجاوز السقف المتاح." : "";
  if (!(base > 0)) return null;
  return <View style={{ gap: space.xs }}>
    <Field label="حساب الربح من سعر الزبون" value={text} onChangeText={edit} suffix="ل.س" maxLength={16}
      error={problem || undefined} keyboardType="decimal-pad" />
    {!!raw && !problem && <Button small variant="secondary" title={"استخدام ربح " + formatMoney(profit)}
      onPress={() => { apply(String(profit)); edit(""); }} testID="price-use-target" />}
  </View>;
}

export function PriceAdvice({ product, base, amount, hidden, change }: {
  product: Product; base?: number; amount?: number | null; hidden: boolean; change: (value: string) => void;
}) {
  const rules = usePriceRules();
  const price = base ?? product.price;
  const info = assess(rules, { ...product, price }, amount);
  const data = useEvidence(!hidden && !!info && !!amount && !product.offer);
  if (!hidden && rules.bands.length && !(price > 0)) return <Txt tone="warning">راجعي سعر القطعة قبل حساب نسبة الربح.</Txt>;
  if (hidden || !info || !amount) return null;
  const range = data?.ranges?.[product.id];
  const high = info.grade !== "normal";
  return <View style={{ gap: space.xs }} testID={"price-guide-" + info.grade}>
    <Txt kind="small" tone={high ? info.grade === "high" ? "warning" : "danger" : "success"} accessibilityLiveRegion="polite">
      {grades[info.grade]} · إضافة {info.rate}٪{info.multiple ? ` · سعر الزبون يعادل ${info.multiple} أضعاف سعر القطعة` : ""}
    </Txt>
    {range && range[0] === price && <Txt kind="caption" tone="soft" testID="price-history">
      نصف أسعار البيع المسلّمة خلال ٩٠ يوماً بين {formatMoney(range[1])} و{formatMoney(range[3])}، والوسيط {formatMoney(range[2])} قبل التوصيل.
    </Txt>}
    {high && <Comparison info={info} apply={change} />}
  </View>;
}

// Confirm the exact displayed inputs only. Never replay an older callback
// after a quantity, SKU, rule or amount changes under the sheet.
export function usePriceCheck(token: string, hidden: boolean) {
  const rules = usePriceRules();
  const key = rules.revision + "|" + token;
  const [pending, set] = useState<{ key: string; info: Advice; count: number; accept: () => void }>();
  const locked = useRef(false);
  if (pending && pending.key !== key) set(undefined);
  function check(infos: (Advice | null)[], accept: () => void) {
    const alerts = infos.filter((v): v is Advice => v?.grade === "veryHigh");
    if (!alerts.length) return accept();
    Keyboard.dismiss(); locked.current = false;
    set({ key, info: alerts[0], count: alerts.length, accept });
  }
  const modal = pending && pending.key === key && <Sheet title="مراجعة السعر المرتفع" onClose={() => set(undefined)}>
    {pending.count > 1 || hidden ? <Txt>عدد الأسعار المرتفعة جداً {pending.count}. هل تريدين الاحتفاظ بها؟</Txt> : <>
      <Txt tone="warning">إضافة {pending.info.rate}٪{pending.info.multiple ? ` · الزبون يدفع ${pending.info.multiple} أضعاف سعر القطعة` : ""}</Txt>
      <Comparison info={pending.info} />
    </>}
    <Button title="العودة للتعديل" onPress={() => set(undefined)} />
    <Button title="الاحتفاظ بسعري" variant="secondary" testID="price-keep" onPress={() => {
      if (locked.current) return;
      locked.current = true; set(undefined); pending.accept();
    }} />
  </Sheet>;
  return { check, modal };
}
