import React, { useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, View, useWindowDimensions } from "react-native";
import { Check, CircleAlert, CircleCheck, ClipboardList, Pencil, ScanSearch, ShieldCheck, ShoppingBag, Trash2, Undo2 } from "lucide-react-native";
import { formatMoney } from "../../design/format";
import { digits, type Catalog, type Item, type Product, type ProductOption } from "../model";
import type { Sales } from "../sales";
import { useStableCallback } from "../stable";
import { useAvailabilityCheck, useAvailabilityPlace } from "../storefront/availabilityService";
import { Sheet } from "../storefront/controls";
import { giftAsks } from "../storefront/GiftAsk";
import { giftToAsk } from "../storefront/freeOffers";
import { offerQty } from "../storefront/offers";
import { usePriceCheck, usePriceRules } from "../storefront/PriceAdvice";
import { assess } from "../storefront/priceGuidance";
import { availability, type Labels, type Profits } from "./choices";
import { useCollectionPalette } from "./collectionPalette";
import { checkRow, confirmedAvailability, messageLines, messageSearch, prepareMessage, readMessage, type MessageRow } from "./messageOrder";
import { Act, Action, Count, Entry, Label, Picker, ResultRow, Reveal, row, spread } from "./ToolParts";

type Step = { kind: "compose" | "review" } | { kind: "pick" | "quantity" | "profit"; index: number };
type Props = {
  sales: Sales; profits: Profits; labels: Labels; index: Map<string, Product>; hidden: boolean; now: number;
  combos?: Catalog["combos"]; close: () => void; writable: boolean; commit: (before: Item[], after: Item[]) => boolean;
};
const pieces = (n: number) => n === 1 ? "قطعة" : n === 2 ? "قطعتين" : n + (n < 11 ? " قطع" : " قطعة");
const lines = (n: number) => n === 1 ? "سطر واحد" : n === 2 ? "سطران" : n + (n < 11 ? " أسطر" : " سطراً");
const stepTitle = { compose: "طلب من رسالة", review: "مراجعة الطلب", pick: "اختيار المنتج", quantity: "تعديل الكمية", profit: "ربح لهذا الطلب" };

export function MessageEditor({ sales, profits, index, labels, hidden, now, combos, close, writable, commit }: Props) {
  const c = useCollectionPalette(), { height } = useWindowDimensions();
  const match = useMemo(() => messageSearch(index), [index]);
  const [text, setText] = useState("");
  const [step, setStep] = useState<Step>({ kind: "compose" });
  const [rows, setRows] = useState<MessageRow[]>([]);
  const [edits, setEdits] = useState(() => new Map<string, number>());
  const [deleted, setDeleted] = useState<{ row: MessageRow; at: number }>();
  const [warning, setWarning] = useState("");
  const [reviewedCart, setReviewedCart] = useState(sales.cart);
  const committed = useRef(false), pending = useRef(false), mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [confirming, setConfirming] = useState(false);
  const draft = { index, labels, profits, cart: sales.cart, edits, hidden, now, combos };
  const proposal = prepareMessage(draft, rows);
  const { ready, changed, details, issues, units, total } = proposal;
  const reviewing = step.kind === "review";
  // Only ids and quantities from the reviewed catalogue can reach the
  // availability service. No text, addresses or contact data from the paste.
  const place = useAvailabilityPlace();
  const province = sales.province || place?.province_id || "";
  const area = sales.province ? sales.area : place?.area_id || "";
  const tooMany = proposal.lines.length > 100;
  const check = useAvailabilityCheck(province, area, reviewing && !tooMany ? changed : []);
  const checked = (p: Product) => availability(p, labels, check.check?.items.find(s => s.product_id === p.id));
  const blocked = changed.some(line => !!checked(index.get(line.product_id)!).problem);
  const rules = usePriceRules();
  const token = JSON.stringify([changed, total, hidden, province, area, writable, reviewing, tooMany, rules.revision,
    details.map(d => [d.fee, d.note, d.product?.name, d.product?.price])]);
  const price = usePriceCheck(token, hidden);
  function open(next: Step) {
    Keyboard.dismiss();
    setWarning("");
    setStep(next);
  }
  function review() { open({ kind: "review" }); }
  function compose() { open({ kind: "compose" }); }
  function replace(next: MessageRow[]) {
    setRows(next);
    setText(next.map(line => line.text).join("\n"));
    setWarning("");
  }
  function update(i: number, patch: Partial<MessageRow>) {
    replace(rows.map((line, at) => at === i ? { ...line, ...patch } : line));
  }
  const enabled = reviewing && ready && writable && !blocked && !check.failed && !check.loading && !confirming && !tooMany;
  const finish = useStableCallback((expected: string, submittedAt: number) => {
    if (!mounted.current || committed.current) return;
    if (sales.cart !== reviewedCart) {
      setReviewedCart(sales.cart);
      setWarning("تغيّرت السلّة. راجعي الكميات من جديد.");
      return;
    }
    const current = prepareMessage({ ...draft, now: submittedAt }, rows);
    if (!writable || token !== expected || !current.ready || current.total !== total ||
      JSON.stringify(current.changed) !== JSON.stringify(changed) ||
      current.details.some((d, i) => d.note !== details[i].note || d.fee !== details[i].fee)) {
      setWarning("تغيّر التوفّر أو السعر. راجعي المنتجات من جديد.");
      return;
    }
    committed.current = true;
    if (!commit(reviewedCart, current.lines)) {
      committed.current = false;
      setWarning("تعذّر تحديث السلّة. راجعي الطلب من جديد.");
      return;
    }
    for (const line of current.changed) {
      const before = sales.cart.find(item => item.product_id === line.product_id);
      if (giftToAsk(index.get(line.product_id)!, before, line)) giftAsks.check(before, line, "tap");
    }
  });
  async function confirm() {
    if (!mounted.current || committed.current || pending.current) return;
    pending.current = true;
    setConfirming(true);
    try {
      const latest = province ? await check.now() : null;
      if (!mounted.current) return;
      if (!confirmedAvailability(province, area, changed, check.check, latest)) {
        setWarning("راجعي التوفّر من جديد قبل الإضافة.");
        return;
      }
      finish(token, Date.now());
    } finally {
      pending.current = false;
      if (mounted.current) setConfirming(false);
    }
  }
  function add() {
    if (!enabled || committed.current || pending.current) return;
    price.check(changed.map(line => assess(rules, index.get(line.product_id)!, line.profit)), () => void confirm());
  }
  const footer = <View style={{ gap: 9 }}>
    {!!warning && <Label live color={c.warning}>{warning}</Label>}
    {!writable && <Label live color={c.warning}>{sales.storageError || (sales.ad || sales.fromBalance
      ? "راجعي السلّة الحالية قبل تجهيز طلب زبونة." : "أكملي التحقق من الطلب السابق أولاً.")}</Label>}
    {tooMany && <Label live color={c.warning}>الحدّ 100 منتج مختلف في الطلب مع منتجات السلّة.</Label>}
    {(check.loading || confirming) && <Label live color={c.inkSoft}>جارٍ التحقّق من التوفّر…</Label>}
    {check.failed && <Act label="إعادة التحقّق" onPress={check.retry}><Label color={c.warning}>تعذّر التحقّق من التوفّر. أعيدي المحاولة</Label></Act>}
    {enabled && !hidden && <View style={{ ...spread, flexWrap: "wrap" }}>
      <View>
        <Label>السلّة بعد الإضافة</Label>
        <Label size={13} color={c.inkSoft}>تقديري قبل التوصيل</Label>
      </View>
      <Label bold numeric size={17.6}>{total == null ? "راجعي السلّة" : formatMoney(total)}</Label>
    </View>}
    <Action title={enabled ? "إضافة " + pieces(units) + " إلى السلّة" : "إضافة إلى السلّة"} icon={ShoppingBag}
      onPress={add} disabled={!enabled} testID="message-add" />
  </View>;
  const count = messageLines(text).length;
  const current = "index" in step ? rows[step.index] : undefined;
  const selected = current?.id ? index.get(current.id) : undefined;
  const back = step.kind === "compose" ? undefined : reviewing ? compose : review;
  return <>
    <Sheet title={stepTitle[step.kind]} busy={confirming} collectionHeader={{ back }} focusKey={step.kind} resetStepScroll
      onClose={close} footer={reviewing && height > 500 && footer}>
      {step.kind === "compose" && <View testID="message-compose">
        <View style={{ ...row, gap: 12, paddingTop: 8, paddingBottom: 15 }}>
          <View style={{ backgroundColor: c.brandSoft, width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center" }}>
            <ClipboardList size={24} color={c.brand} aria-hidden />
          </View>
          <View style={{ flex: 1 }}>
            <Label bold size={17}>شو طلبت الزبونة؟</Label>
            <Label color={c.inkSoft} size={13}>اكتبي كل منتج بسطر، وحطّي الكمية قبله.</Label>
          </View>
        </View>
        <View style={spread}>
          <Label bold>رسالة الزبونة</Label>
          {text.length > 0 ? <Act label="مسح النص" onPress={() => { setText(""); setRows([]); setEdits(new Map()); setDeleted(undefined); }}>
            <Label bold color={c.brand} size={13}>مسح النص</Label></Act> :
            <Act label="تجربة مثال" disabled={!index.size} onPress={() => setText([...index.values()].slice(0, 3)
              .map((p, i) => (i === 0 && offerQty(p, now).max > 1 ? "٢ " : "١ ") + p.name).join("\n"))}>
              <Label bold color={c.brand} size={13}>تجربة مثال</Label></Act>}
        </View>
        <Entry label="رسالة الزبونة" testID="message-text" value={text} onChangeText={setText} multiline textAlignVertical="top"
          placeholder={"٢ تونر العسل\n١ زيت السعد"} style={{ paddingVertical: 13, height: Math.max(120, Math.min(144, height * 0.44)), lineHeight: 28.8 }} />
        <View style={{ ...row, alignItems: "flex-start", marginVertical: 12 }}>
          <ShieldCheck size={18} color={c.brand} aria-hidden />
          <Label size={13} color={c.inkSoft}>احذفي الاسم والرقم والعنوان قبل اللصق. المطابقة بتصير هون على جهازك.</Label>
        </View>
        <Action title="مراجعة المنتجات" detail={count ? lines(count) : ""} icon={ScanSearch} disabled={!count} onPress={() => {
          setRows(readMessage(text, match, rows));
          setDeleted(undefined); setReviewedCart(sales.cart); review();
        }} />
      </View>}
      {step.kind === "pick" && current && <Picker index={index} initial={current.query} caption={current.text} selected={current.id}
        choose={p => { update(step.index, { id: p.id }); review(); }} note={p => {
          const n = rows.reduce((acc, r, i) => acc + (i === step.index || r.id === p.id ? r.qty : 0), sales.cart.find(v => v.product_id === p.id)?.qty ?? 0);
          const info = checkRow(draft, p, n);
          return (info.problem || info.hint || "متاح") + (hidden || !info.line ? "" : " · " + formatMoney(p.price + info.line.profit));
        }} />}
      {(step.kind === "profit" || step.kind === "quantity") && current && <NumberEditor
        hidden={hidden} quantity={step.kind === "quantity"} line={current} product={selected} now={now}
        save={n => { if (step.kind === "quantity") update(step.index, { qty: n });
          else if (selected) setEdits(new Map(edits).set(selected.id, n)); review(); }} />}
      {reviewing && <View testID="message-review">
        <View style={spread}>
          <Label bold live>{issues ? "باقي " + lines(issues) + " للمراجعة" : "راجعي المنتجات والكميات"}</Label>
          <Act label="تعديل الرسالة" onPress={compose}><Pencil size={16} color={c.brand} aria-hidden /><Label bold color={c.brand} size={13}>الرسالة</Label></Act>
        </View>
        {rows.map((entry, i) => {
          const { product, previous, qty, problem, hint, ask, fee, note, limited } = details[i];
          const options = !product ? match(entry.query) : [];
          const group = options.length > 1 && options[0].family && options.every(p => p.family?.id === options[0].family?.id);
          const label = product?.name || (group ? options[0].family!.name : !options.length ? "ما لقينا مطابقة" :
            options.length === 1 ? "تأكّدي من المنتج" : "أكثر من احتمال");
          const stock = product && checked(product);
          const issue = problem || stock?.problem;
          const state = stock?.hint || (!check.check ? hint : "");
          const max = product ? offerQty(product, now).max : 10000;
          return <Reveal key={i} delay={Math.min(i, 4) * 55} style={{ borderTopWidth: 1, borderColor: c.line, paddingBottom: 10 }}>
            <View style={spread}>
              <Label size={12.5} color={c.inkSoft}>{entry.text}</Label>
              <Act label={"حذف السطر " + (i + 1)} style={{ width: 44, marginLeft: -7 }}
                onPress={() => { setDeleted({ row: entry, at: i }); replace(rows.filter((_, n) => n !== i)); }}>
                <Trash2 size={17} color={c.inkSoft} aria-hidden />
              </Act>
            </View>
            <ResultRow product={product ?? (group ? options[0] : undefined)} title={label} warning={!!issue}
              note={product ? "تغيير المنتج" : group ? "اختاري الخيار" : "اختاري من الكتالوج"}
              select={() => open({ kind: "pick", index: i })} />
            {group && <View style={{ ...row, flexWrap: "wrap", marginTop: 8 }}>
              {options.map(p => {
                const unavailable = !!availability(p, labels).problem;
                const name = (p as ProductOption).option_value + (unavailable ? " · غير متاح" : "");
                return <Act key={p.id} label={name} onPress={() => update(i, { id: p.id })} disabled={unavailable}
                  style={{ flexGrow: 1, borderWidth: 1, borderRadius: 13, borderColor: c.line, paddingHorizontal: 13 }}>
                  <Label bold color={c.brand}>{name}</Label>
                </Act>;
              })}
            </View>}
            {!!issue && (!!product || !Number.isSafeInteger(entry.qty) || entry.qty < 1) &&
              <View style={{ ...row, flexWrap: "wrap", marginTop: 8 }}>
                <CircleAlert color={c.goldInk} size={16} aria-hidden />
                <Label color={c.goldInk} size={13.5} style={{ flex: 1 }}>{issue}</Label>
                {ask && !hidden && <Act label="تحديد الربح" onPress={() => open({ kind: "profit", index: i })}>
                  <Label bold color={c.brand} size={13} style={{ textDecorationLine: "underline" }}>تحديد الربح</Label>
                </Act>}
              </View>}
            {!!state && !issue && <Label size={13} color={c.goldInk}>{state}</Label>}
            {limited && !hidden && <Label size={13} color={c.goldInk}>استُخدم سقف العرض لهذا الطلب. ربحك المحفوظ لم يتغيّر.</Label>}
            <View style={{ ...spread, marginTop: 7, flexWrap: "wrap" }}>
              <Count qty={entry.qty} max={max} edit={() => open({ kind: "quantity", index: i })}
                change={delta => update(i, { qty: Math.max(1, Math.floor(entry.qty) + delta) })} />
              {fee != null && !issue && !hidden && <Reveal key={String(entry.qty) + entry.id} ms={210} dy={4}>
                <Label bold numeric size={16.3}>{formatMoney(fee)}</Label>
              </Reveal>}
            </View>
            {!!note && !issue && <View style={{ ...row, marginTop: 7 }}>
              <CircleCheck size={16} color={c.brand} aria-hidden /><Label size={13} color={c.brand}>{note}</Label>
            </View>}
            {qty > entry.qty && !issue && <Label size={13} color={c.inkSoft} style={{ marginTop: 7 }}>
              {previous ? "بالسلّة " + previous.qty : "مكرّر بنفس الرسالة"} · بعد الإضافة {qty}{previous && !hidden ? " بنفس ربح السلّة" : ""}
            </Label>}
          </Reveal>;
        })}
        {!rows.length && <Label color={c.inkSoft}>ما بقي أي منتج. ارجعي للرسالة لتعدّليها.</Label>}
        {deleted && <Act label="تراجع عن الحذف" onPress={() => {
          const next = rows.slice(); next.splice(deleted.at, 0, deleted.row); replace(next); setDeleted(undefined);
        }}><Undo2 size={16} color={c.brand} aria-hidden /><Label bold color={c.brand}>تراجع عن الحذف</Label></Act>}
        {height <= 500 && footer}
      </View>}
    </Sheet>
    {price.modal}
  </>;
}

function NumberEditor({ line, product, quantity, hidden, now, save }: {
  line: MessageRow; product?: Product; quantity: boolean; hidden: boolean; now: number; save: (n: number) => void;
}) {
  const c = useCollectionPalette();
  const [input, setInput] = useState(quantity && Number.isSafeInteger(line.qty) ? String(line.qty) : "");
  const raw = digits(input.trim()), value = Number(raw);
  if (!quantity && (!product || hidden)) return <Label>أظهري المبالغ وراجعي المنتج أولاً.</Label>;
  const max = quantity ? product ? offerQty(product, now).max : 10000 : product!.max_profit;
  const valid = (quantity ? /^\d+$/.test(raw) : /^\d+(?:\.\d{1,2})?$/.test(raw)) && value >= (quantity ? 1 : 0) && value <= max;
  const keep = () => { if (valid) save(value); };
  return <View style={{ gap: 12 }}>
    <Label bold>{product?.name || line.text}</Label>
    <Label color={c.inkSoft}>{quantity ? `الحدّ بالطلب الواحد ${max} مع الكمية الموجودة بالسلّة.` :
      "سعر الشركة " + formatMoney(product!.price) + (product!.open_profit ? " · ربح مفتوح" : " · الربح المسموح حتى " + formatMoney(max))}</Label>
    <Label bold>{quantity ? "الكمية المطلوبة" : "ربح القطعة"}</Label>
    <Entry label={quantity ? "الكمية المطلوبة" : "ربح القطعة"} value={input} onChangeText={setInput}
      selectTextOnFocus autoFocus keyboardType={quantity ? "number-pad" : "decimal-pad"} onSubmitEditing={keep}
      style={{ textAlign: "center", writingDirection: "ltr" }} />
    {!valid ? <Label color={c.goldInk} live>{quantity ? `اختاري كمية من 1 إلى ${max}` : "اكتبي ربح القطعة ضمن الحد المسموح أو 0 للبيع بلا ربح."}</Label> :
      !quantity && <Label color={c.brand} live>للزبونة {formatMoney(product!.price + value)} · ما رح نغيّر سعرك المحفوظ.</Label>}
    <Action icon={Check} title={quantity ? "اعتماد الكمية" : "استخدام الربح لهذا الطلب"} disabled={!valid} onPress={keep} />
  </View>;
}
