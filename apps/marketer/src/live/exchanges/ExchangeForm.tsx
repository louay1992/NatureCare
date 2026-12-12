import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, View } from "react-native";
import { ArrowLeftRight, CircleCheck, CircleHelp, ClipboardPenLine, FileSearch, Heart, PackageOpen, PencilLine, Search, ShieldAlert, Truck } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { Banner, Button, Field, Row, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { Stepper } from "../parts";
import { Sheet } from "../storefront/controls";
import { vault } from "../vault";
import { exchange, problem } from "./api";
import { Choice, Figure, Header, Reveal, useExchangeStyles } from "./ExchangeParts";
import { Evidence } from "./Evidence";
import { customerChange, Margin, Picker, type ProductPhotos } from "./ReplacementPicker";
import { childItem, estimate, needsProof, newDraft, previewData, proofProblem, reasons, reasonsFor, settlement,
  solutionProblem, solutions, submission, type Context, type Draft, type Exchange, type Quote } from "./model";

const stepNames = ["اختيار القطعة", "سبب التبديل", "المنتج البديل", "مراجعة الطلب"];
const icons = { defect: ShieldAlert, delivery_damage: PackageOpen, shipping_damage: Truck, wrong: ArrowLeftRight, entry: PencilLine, preference: Heart };

export function Summary({ quote: q, hidden, fee = 0, balance, waiting = false, estimated = false, entry = false }: {
  quote: Quote; hidden: boolean; fee?: number; balance?: number; waiting?: boolean; estimated?: boolean; entry?: boolean;
}) {
  const s = useExchangeStyles();
  if (waiting) return <Banner tone="info" message="تحدّد الإدارة الحل والمبالغ بعد المراجعة. لن يُخصم شيء عند الإرسال." />;
  const { delta, after } = settlement(q, fee);
  return <View style={s.well} accessibilityLiveRegion="polite">
    <Txt style={s.bold}>{estimated ? "تقديري حتى موافقة الإدارة" : "تفاصيل التسوية"}</Txt>
    <Figure title="ما دفعه الزبون عن القطع" amount={q.paid} hidden={hidden} />
    <Figure title="قيمة البديل للزبون" amount={q.total} hidden={hidden} />
    <Figure title={customerChange(q.customer_delta)} amount={Math.abs(q.customer_delta)} hidden={hidden} />
    <Figure title="ربحك السابق" amount={q.old_profit} hidden={hidden} />
    <Figure title="ربحك بعد التبديل" amount={q.old_profit + q.profit_delta} hidden={hidden} />
    {estimated && entry ? <Txt tone="warning" kind="small">تحدّد الإدارة حصّتك من أجرة التبديل. راجعي المبلغ عند وصول العرض.</Txt> :
      <Figure title="حصّتك من أجرة التبديل" amount={fee} charge={fee > 0} hidden={hidden} />}
    <Figure title="صافي ربحك" amount={after} charge={after < 0} hidden={hidden} />
    <Figure title={delta < 0 ? "يُخصم من رصيدك" : delta > 0 ? "يُضاف لرصيدك" : "لا تغيير في رصيدك"}
      amount={Math.abs(delta)} charge={delta < 0} hidden={hidden} />
    {balance != null && !hidden && delta !== 0 && <>
      <Figure title="الرصيد المتوقع بعد التنفيذ" amount={balance + delta} hidden={false} charge={balance + delta < 0} />
      {balance + delta < 0 && <Txt tone="danger">سينخفض رصيدك إلى ما دون الصفر عند التنفيذ.</Txt>}
    </>}
  </View>;
}

type FormProps = {
  owner: string; order: string; images: ProductPhotos; hidden: boolean; balance?: number; parent?: Exchange;
  close: () => void; track: (c: Exchange) => void;
};

export function ExchangeForm(props: FormProps) {
  const { owner, order, parent, close, track } = props;
  const [context, setContext] = useState<Context>();
  const [saved, setSaved] = useState<Draft>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const cacheKey = "exchange:v1:" + owner + ":" + order + ":" + (parent?.id ?? "original");
  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([exchange("context", { order_id: order }, controller.signal), vault.get<Draft>(cacheKey)]).then(([c, d]) => {
      if (controller.signal.aborted) return;
      const existing = d && c.cases.find(x => x.request_id === d.request_id);
      if (existing) { void vault.remove(cacheKey).catch(() => {}); track(existing); return; }
      if (d?.request_id) setSaved(d);
      setContext(c);
    }).catch(err => { if (!controller.signal.aborted) setError(problem(err)); });
    return () => controller.abort();
  }, [order, attempt, cacheKey, track]);
  if (!context) return <Sheet title="رفع طلب تبديل" onClose={close}>
    {error ? <Banner tone="danger" message={error} action={{ title: "إعادة المحاولة", onPress: () => { setError(""); retry(n => n + 1); } }} /> :
      <ActivityIndicator accessibilityLabel="تحميل الفاتورة" />}
  </Sheet>;
  return <Steps {...props} context={context} saved={saved} cacheKey={cacheKey} />;
}

function Steps({ order, context: c, owner, images, balance, hidden, saved, cacheKey, parent, close, track }: FormProps & {
  context: Context; saved?: Draft; cacheKey: string;
}) {
  const s = useExchangeStyles();
  const followUp = parent ? childItem(parent, c.cases) : undefined;
  const items = parent ? (followUp ? [followUp] : []) : c.items;
  const allowed = items.filter(i => i.remaining > 0);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(() => saved ?? newDraft(randomUUID(), allowed.length === 1 ? allowed[0].item_id : ""));
  const [quote, setQuote] = useState<Quote>();
  const [success, setSuccess] = useState<Exchange>();
  const [approved, approve] = useState(false);
  const [error, setError] = useState("");
  const [policy, showPolicy] = useState(false);
  const [savingProblem, setSavingProblem] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const locked = useRef(false);
  const writes = useRef(Promise.resolve());
  const item = allowed.find(i => i.item_id === draft.item_id);
  const blocked = busy || uploading;
  const write = (d: Draft | null) => {
    writes.current = writes.current.then(() => d ? vault.set(cacheKey, d) : vault.remove(cacheKey))
      .catch(() => { setSavingProblem(true); });
    return writes.current;
  };
  const change = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    setQuote(undefined);
    setError("");
    approve(false);
    void write(next);
  };
  const jump = (n: number) => { Keyboard.dismiss(); setStep(n); setError(""); approve(false); };
  const invalid = !item || draft.qty > item.remaining || draft.qty < 1 ? "اختاري قطعة متاحة وكمية مناسبة."
    : step > 0 && proofProblem(draft, c.shipping) || step > 1 && solutionProblem(draft, item) || "";
  async function next() {
    if (locked.current || uploading || invalid || !item) return;
    if (step < 2) { jump(step + 1); return; }
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      if (step === 2) {
        const q = await exchange("preview", previewData(order, parent?.id, draft));
        setQuote(q);
        jump(3);
      } else if (quote && approved) {
        await write(draft);
        let result: Exchange;
        try {
          result = await exchange("submit", submission(order, parent?.id, draft, quote));
        } catch (err) {
          // Lost response: reconcile this operation before offering a retry. Never generate a new id on retry.
          const existing = await exchange("list", { order_id: order }).then(rows => rows.find(x => x.request_id === draft.request_id)).catch(() => undefined);
          if (!existing) throw err;
          result = existing;
        }
        await write(null);
        setSuccess(result);
      }
    } catch (e) { setError(problem(e)); }
    finally { locked.current = false; setBusy(false); }
  }
  const noItems = !allowed.length;
  const back = () => {
    if (blocked || success || step === 0) return false;
    jump(step - 1);
    return true;
  };
  const selected = draft.reason;
  const ordinary = selected !== "entry";
  const chooseReason = (reason: NonNullable<Draft["reason"]>) => {
    if (reason === selected) return;
    change({ reason, solution: reason === "entry" || reason === "preference" ? "other" : "same",
      receivedAsRecorded: false, actual: undefined, lot: "", agreed: "", product: undefined, profit: "", photos: needsProof(reason) ? draft.photos : [] });
  };
  const footer = success ? <Button title="متابعة الطلب" onPress={() => track(success)} /> : noItems ? undefined :
    <View style={s.section}>
      {!!error && <Banner tone="danger" message={error} />}
      <View style={s.line}>
        <Button style={s.grow} loading={busy} disabled={blocked || !!invalid || (step === 3 && (!approved || !quote))}
          title={["تبديل هذا المنتج", "اختيار البديل", "مراجعة الطلب", "إرسال الطلب"][step]} onPress={() => void next()}
          send={step === 3} testID="exchange-next" />
        {step > 0 && <Button title="رجوع" variant="ghost" disabled={blocked} onPress={back} />}
      </View>
    </View>;
  return <Sheet onClose={close} title={success ? "تم إرسال طلبك" : "طلب تبديل"}
    busy={blocked} holdClose={via => via === "back" && back()} expanded focusKey={success ? "sent" : step} resetStepScroll footer={footer}>
    {success ? <Reveal style={s.stack}>
      <Header icon={CircleCheck} title={"تم إرسال طلب التبديل رقم " + success.request_no} description="بانتظار مراجعة الإدارة" />
      <Txt accessibilityRole="alert">ستراجع الإدارة طلبك للقبول أو الرفض وفق سياسة الاستبدال خلال مدة تصل إلى 5 أيام عمل.</Txt>
    </Reveal> : <Reveal key={step} style={s.stack} pointerEvents={blocked ? "none" : "auto"}>
      <Header step={step + 1} title={stepNames[step]} description={`الخطوة ${step + 1} من 4 · طلب ${c.order_no} · ${c.shipping ? "شحن" : "توصيل"}`} />
      {savingProblem && <Banner message="تعذّر حفظ المسوّدة على هذا الجهاز. أبقي النافذة مفتوحة." />}
      {!step && <>
        {parent && <Txt tone="brand">متابعة القطعة البديلة من التبديل رقم {parent.request_no}</Txt>}
        {saved && draft.request_id === saved.request_id && <Banner tone="info" message="استعدنا مسوّدتك على هذا الجهاز."
          action={{ title: "بدء طلب من جديد", onPress: () => { setDraft(newDraft(randomUUID(), allowed.length === 1 ? allowed[0].item_id : "")); void write(null); } }} />}
        <Txt>تتحقّق الإدارة من سبب التبديل قبل اتخاذ القرار. تستغرق مراجعة الطلب حتى 5 أيام عمل.</Txt>
        <Button variant="ghost" title={policy ? "إخفاء السياسة" : "سياسة التبديل والاسترجاع"} onPress={() => showPolicy(!policy)} />
        {policy && <Reveal style={s.well}>
          <Txt kind="small">تُراجع حالات العيب المصنعي أو التلف أو الخطأ بعد التحقّق. تتحمّل الشركة تكلفة التصحيح عند ثبوت خطئها. قد تتطلب المعالجة فحصاً أو مستندات إضافية.</Txt>
          <Txt kind="small">فتح العبوة أو بقاؤها مغلقة وعدم الإعجاب ليست أسباباً كافية وحدها. لا تقدّمي وعداً بالاستبدال أو الاسترجاع، ولا تُحيلي الشكوى للكابتن. اشرحي الاستخدام وفق مواصفات التطبيق فقط.</Txt>
        </Reveal>}
        {items.map(i => <Choice key={i.item_id} active={i.item_id === item?.item_id} disabled={!i.remaining} title={i.name}
          photo={images.get(i.product_id)} hint={`مسلّم ${i.qty} · مُعاد ${i.returned} · قيد المتابعة ${i.held} · متاح ${i.remaining}`}
          onPress={() => { if (i.item_id !== item?.item_id) change(newDraft(randomUUID(), i.item_id)); }}>
          {!hidden && <Txt kind="small" tone="soft">للقطعة · المدفوع {formatMoney(i.paid)} · ربحك {formatMoney(i.profit)}</Txt>}
        </Choice>)}
        {item && (item.remaining > 1 || draft.qty > item.remaining) && <View style={s.line}>
          <Txt style={s.flex}>كمية التبديل</Txt>
          <Stepper label="كمية التبديل" value={draft.qty} min={1} max={item.remaining} onChange={qty => change({ qty })} />
        </View>}
        {noItems && <Banner message="لا توجد قطع إضافية متاحة للتبديل. راجعي الطلبات السابقة أو تواصلي مع الإدارة." />}
        {c.cases.map(x => <Button key={x.id} variant="secondary" title={"متابعة التبديل " + x.request_no} onPress={() => track(x)} />)}
      </>}
      {item && step === 1 && <>
        <Txt style={s.bold}>{item.name} × {draft.qty}</Txt>
        {reasonsFor(c.shipping).map(reason => <Choice key={reason} title={reasons[reason]} icon={icons[reason]} active={selected === reason}
          hint={needsProof(reason) ? "صورة المنتج إلزامية" : "لا تتطلب صورة"} onPress={() => chooseReason(reason)} />)}
        {selected === "preference" && <Banner message="تغيير الرغبة وحده لا يكفي لقبول الطلب وفق سياسة الشركة." />}
        {selected === "wrong" && <>
          <Row label="المطلوب حسب الفاتورة" value={item.name} stacked />
          {draft.actual !== undefined ? <Banner tone="info" message={"الذي وصل فعلاً · " + (draft.actual?.name || "غير معروف")}
            action={{ title: "تغيير", onPress: () => change({ actual: undefined }) }} /> : <>
            <Choice active={false} icon={CircleHelp} title="غير معروف" onPress={() => change({ actual: null })} />
            <Picker actual order={order} item={item} qty={draft.qty} hidden={hidden} images={images} select={actual => change({ actual })} />
          </>}
        </>}
        {selected === "entry" && <>
          <Row label="المسجّل في الفاتورة" value={item.name + " × " + draft.qty} stacked />
          <Choice check active={!!draft.receivedAsRecorded} title="أؤكّد أن الزبون استلم المنتج المسجّل"
            hint="إذا اختلف المستلم عن الفاتورة اختاري «وصول منتج خاطئ»."
            onPress={() => change({ receivedAsRecorded: !draft.receivedAsRecorded })} />
        </>}
        {selected === "defect" && <Field label="رقم التشغيلة إن وجد" maxLength={64} value={draft.lot} onChangeText={lot => change({ lot })} />}
        <Field label="شرح سبب التبديل *" placeholder="ما الذي حصل مع الزبون؟" multiline maxLength={900} value={draft.note} onChangeText={note => change({ note })} />
        {selected && needsProof(selected) && <Evidence owner={owner} request={draft.request_id} photos={draft.photos}
          change={photos => change({ photos })} setBusy={setUploading} />}
      </>}
      {item && step === 2 && <>
        {ordinary && selected !== "preference" && <Choice active={draft.solution === "same"} icon={ArrowLeftRight}
          title={selected === "wrong" ? "إرسال المنتج الصحيح" : "استبدال بنفس المنتج"} hint={item.name + " · ربحك محفوظ دون فرق سعر"}
          onPress={() => change({ solution: "same" })} />}
        <Choice active={draft.solution === "other"} icon={Search} title={ordinary ? "اقتراح منتج مختلف" : "اختاري ما طلبه الزبون"}
          onPress={() => change({ solution: "other" })} />
        <Choice active={draft.solution === "wait"} icon={FileSearch} title="تحديد الحل مع الإدارة" hint="عند عدم توفّر البديل"
          onPress={() => change({ solution: "wait" })} />
        {draft.solution === "other" && <>
          {!ordinary && <Field label="السعر المتفق عليه لكامل الكمية *" keyboardType="decimal-pad" suffix="ل.س" maxLength={18} ltr value={draft.agreed}
            onChangeText={agreed => change({ agreed })} hint="أدخلي قيمة المنتجات وحدها دون أجرة التوصيل." />}
          {!draft.product ? <Picker order={order} item={item} qty={draft.qty} hidden={hidden} images={images} agreed={ordinary ? undefined : draft.agreed}
            select={product => change({ product, profit: String(estimate(item, draft.qty, product).profit) })} /> :
            <>
              <Banner tone="info" message={draft.product.name + " × " + draft.qty}
                action={{ title: "تغيير المنتج", onPress: () => change({ product: undefined }) }} />
              {ordinary && <Margin d={draft} item={item} candidate={draft.product} hidden={hidden} change={change} />}
            </>}
        </>}
      </>}
      {item && step === 3 && quote && <>
        <View style={s.line}>
          <View style={[s.well, s.comparison]}>
            <Txt kind="small" tone="soft">المنتج الأصلي</Txt>
            <Txt style={s.bold}>{item.name} × {draft.qty}</Txt>
          </View>
          <View style={[s.well, s.comparison]}>
            <Txt kind="small" tone="soft">{selected === "entry" && draft.solution === "other" ? "ما طلبه الزبون" : "الحل المقترح"}</Txt>
            <Txt style={s.bold}>{draft.solution === "other" ? draft.product?.name + " × " + draft.qty : solutions[draft.solution]}</Txt>
          </View>
        </View>
        {selected === "wrong" && <Row label="المستلم فعلاً" value={draft.actual?.name || "غير معروف"} stacked />}
        <Row label={selected ? reasons[selected] : "السبب"} value={draft.note} stacked />
        {selected && needsProof(selected) && <Row label="صور مرفقة" value={String(draft.photos.length)} />}
        {draft.solution !== "wait" && quote.available < draft.qty && <Banner message="الكمية المطلوبة غير متوفرة حالياً. قد يتأخر التنفيذ حتى تأمينها." />}
        <Summary quote={quote} hidden={hidden} estimated waiting={draft.solution === "wait"} entry={selected === "entry"} balance={balance} />
        {hidden && (quote.profit_delta !== 0 || quote.customer_delta !== 0) ? <Banner message="أظهري المبالغ أولاً لمراجعة أثر التبديل على رصيدك." /> :
          <Choice check active={approved} title={quote.profit_delta < 0 ? "أوافق على تخفيض الربح الظاهر وعلى سياسة التبديل" : "راجعت البيانات وأوافق على سياسة التبديل"}
            icon={ClipboardPenLine} hint="لا تُسجّل التسوية قبل تنفيذ التبديل." onPress={() => approve(!approved)} />}
      </>}
      {!noItems && !!invalid && <Txt kind="small" tone="warning" accessibilityLiveRegion="polite">{invalid}</Txt>}
    </Reveal>}
  </Sheet>;
}
