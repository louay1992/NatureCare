import React, { useEffect, useState } from "react";
import { Search } from "lucide-react-native";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useJasmine } from "../../design/Theme";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { Choice, Figure, Reveal, useExchangeStyles } from "./ExchangeParts";
import { exchange, problem } from "./api";
import { estimate, moneyInput, type Candidate, type Draft, type Item } from "./model";

export type ProductPhotos = Map<string, string | undefined>;

export function customerChange(difference: number) {
  return difference > 0 ? "يدفع الزبون" : difference < 0 ? "يُعاد للزبون" : "دون فرق على الزبون";
}

// An item chosen here always has an explicit product id, even when two sizes have the same name.
export function Picker({ order, item, qty, hidden, images, select, actual = false, agreed }: {
  order: string; item: Item; qty: number; hidden: boolean; images: ProductPhotos; select: (candidate: Candidate) => void;
  actual?: boolean; agreed?: string;
}) {
  const s = useExchangeStyles();
  const jasmine = useJasmine();
  const [text, setText] = useState("");
  const [offset, setOffset] = useState(0);
  const [store, setStore] = useState<Candidate[]>([]);
  const [more, setMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [preserve, setPreserve] = useState(false);
  const [free, setFree] = useState(false);
  const [local, setLocal] = useState(false);
  const [closest, setClosest] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void exchange("products", { order_id: order, q: text.trim(), offset, all: actual }, controller.signal).then(rows => {
        if (!controller.signal.aborted) {
          setStore(previous => offset ? [...new Map([...previous,...rows].map(candidate => [candidate.id,candidate])).values()] : rows);
          setMore(rows.length === 40);
          setLoading(false);
        }
      }).catch(err => {
        if (!controller.signal.aborted) { setError(problem(err)); setLoading(false); }
      });
    }, text ? 280 : 0);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [order, actual, offset, text, retry]);
  const ordinary = !actual && agreed === undefined;
  const shown = store.filter(c => {
    if (c.id === item.product_id) return false;
    if (actual) return true;
    if (local && c.available < qty) return false;
    const approx = estimate(item, qty, c);
    return !ordinary || ((!preserve || !approx.deduction) && (!free || approx.difference <= 0));
  });
  if (closest && ordinary) shown.sort((a, b) => Math.abs(estimate(item, qty, a).difference) - Math.abs(estimate(item, qty, b).difference));
  function next() {
    if (loading || error || !more) return;
    setLoading(true);
    setOffset(offset+40);
  }
  return <Reveal style={s.section}>
    <Field label={actual ? "ما الذي وصل فعلاً؟" : "البحث عن منتج"} value={text} icon={Search}
      placeholder="اسم المنتج أو رمزه" onChangeText={v => { setStore([]); setLoading(true); setOffset(0); setError(""); setText(v); }} />
    {!actual && <View style={s.line}>
      {ordinary && !hidden && <>
        <Chip title="يحافظ على ربحي" active={preserve} onPress={() => setPreserve(!preserve)} />
        <Chip title="دون دفعة إضافية" active={free} onPress={() => setFree(!free)} />
        <Chip title="أقل فرق أولاً" active={closest} onPress={() => setClosest(!closest)} />
      </>}
      <Chip title="المتوفر في المنطقة" active={local} onPress={() => setLocal(!local)} />
    </View>}
    {ordinary && <Txt kind="caption" tone="soft">التقديرات للكمية المختارة، وفق ربحك السابق وسقف البديل. السعر المؤكد في المراجعة.</Txt>}
    <Alternatives jasmine={jasmine} next={next} offset={offset} loading={loading} key={text}>
    {shown.map(c => {
      const { difference, deduction, profit } = estimate(item, qty, c);
      const availability = c.available >= qty ? "متوفر" : "بانتظار التوفر";
      return <Choice key={c.id} active={false} title={c.name} photo={images.get(c.id)} onPress={() => select(c)}
        hint={actual ? undefined : hidden ? availability : availability + " · سعر القطعة لكِ " + formatMoney(c.price)}>
        {ordinary && !hidden && <>
          <Txt kind="small" tone={deduction ? "warning" : "success"}>{deduction ? "ينخفض ربحك بمقدار " + formatMoney(deduction) : "ربحك محفوظ"} · {formatMoney(profit * qty)}</Txt>
          <Txt kind="small">{customerChange(difference)}{difference ? " " + formatMoney(Math.abs(difference)) : ""}</Txt>
        </>}
      </Choice>;
    })}
    </Alternatives>
    {loading ? <ActivityIndicator accessibilityLabel="جارٍ البحث" /> : error ?
      <Banner message={error} tone="danger" action={{ title: "أعيدي المحاولة", onPress: () => { setLoading(true); setError(""); setRetry(n => n + 1); } }} /> :
      <>
        {!shown.length && (!jasmine || !more) && <Txt tone="soft">{more ? "لا يوجد تطابق ضمن هذه النتائج. حمّلي المزيد أو غيّري البحث." : "لا توجد نتائج. غيّري البحث أو التصفية."}</Txt>}
        {!jasmine && more && <Button title="تحميل المزيد" variant="secondary" onPress={() => { setLoading(true); setOffset(n => n + 40); }} />}
      </>}
  </Reveal>;
}

export function Margin({ d, item, candidate, change, hidden }: {
  d: Draft; item: Item; candidate: Candidate; change: (patch: Partial<Draft>) => void; hidden: boolean;
}) {
  const s = useExchangeStyles();
  const { profit: limit, even } = estimate(item, d.qty, candidate);
  const profit = moneyInput(d.profit);
  const [editing, setEditing] = useState(profit !== limit && (even == null || profit !== even));
  const valid = profit != null && profit <= limit;
  const total = valid ? Math.round((candidate.price + profit) * d.qty * 100) / 100 : 0;
  const diff = Math.round((total - item.paid * d.qty) * 100) / 100;
  if (hidden) return <Txt tone="soft">الأرقام مخفية. أظهري المبالغ لمراجعة الربح والتسوية.</Txt>;
  return <Reveal style={s.well}>
    <Txt style={s.bold}>ربحك من القطعة البديلة</Txt>
    <Txt kind="small">الربح السابق {formatMoney(item.profit)} · سقف البديل {formatMoney(candidate.cap)}</Txt>
    {limit < item.profit && <Txt tone="warning" kind="small">سقف البديل أقل من ربحك السابق. راجعي أثر الخصم قبل الإرسال.</Txt>}
    <Choice title={limit < item.profit ? "أعلى ربح متاح" : "احتفظ بربحي"} active={!editing && profit === limit} hint={formatMoney(limit)}
      onPress={() => { setEditing(false); change({ profit: String(limit) }); }} />
    {limit > 0 && <Choice title="خفّض من ربحي" active={editing} onPress={() => setEditing(true)} />}
    {editing && <Field label="ربحك الجديد للقطعة" keyboardType="decimal-pad" ltr suffix="ل.س" value={d.profit} maxLength={18}
      onChangeText={v => change({ profit: v })} error={valid ? "" : "أدخلي مبلغاً بين صفر و" + formatMoney(limit)} />}
    {even != null && even !== limit && <Choice title="تبديل دون فرق على الزبون" active={!editing && profit === even}
      hint={"ربحك للقطعة " + formatMoney(even)} onPress={() => { setEditing(false); change({ profit: String(even) }); }} />}
    {candidate.price > item.paid && <Txt kind="small" tone="soft">حتى دون ربح، يدفع الزبون {formatMoney((candidate.price - item.paid) * d.qty)}.</Txt>}
    {valid && <View accessibilityLiveRegion="polite">
      <Figure title="سعر البديل لكِ" amount={candidate.price * d.qty} hidden={false} />
      <Figure title="ربحك الجديد" amount={profit * d.qty} hidden={false} />
      <Figure title="سعر الزبون" amount={total} hidden={false} />
      <Figure title={customerChange(diff)} amount={Math.abs(diff)} hidden={false} />
      <Figure title="الخصم المتوقع من رصيدك" charge={item.profit !== profit} amount={Math.round((item.profit - profit) * d.qty * 100) / 100} hidden={false} />
    </View>}
  </Reveal>;
}

// This picker sits inside a multi-step sheet. Give its results their own bounded scroll area.
// Check short/empty batches after local filters, even when the content height did not change.
function Alternatives({jasmine,next,offset,loading,children}: {
  jasmine: boolean; next: () => void; offset: number; loading: boolean; children: React.ReactNode;
}) {
  const [height,measure] = useState(0);
  useEffect(() => {
    if (jasmine && !loading && height <= 384) {
      const id = setTimeout(next,100);
      return () => clearTimeout(id);
    }
  },[jasmine,height,next,offset,loading]);
  if (!jasmine) return <>{children}</>;
  return <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{maxHeight:380}} contentContainerStyle={{gap:8}}
    scrollEventThrottle={64} onContentSizeChange={(_,h) => measure(h)}
    onScroll={({nativeEvent:e}) => {
      if (e.contentSize.height-e.contentOffset.y-e.layoutMeasurement.height < 240) next();
    }}>{children}</ScrollView>;
}
