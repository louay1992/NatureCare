import { FlashList } from "@shopify/flash-list";
import { listCell } from "../web/ListCell";
import { useJasmine } from "../../design/Theme";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { ArrowLeftRight, ChevronRight, ClipboardList, RefreshCw, ShieldCheck } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { Badge, Banner, Button, Card, Chip, Field, Row, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { useFeedback } from "../../design/Feedback";
import type { Catalog, Order } from "../model";
import { productIndex } from "../storefront/options";
import { Sheet } from "../storefront/controls";
import { ExchangeForm, Summary } from "./ExchangeForm";
import { Evidence, Proof } from "./Evidence";
import { Choice, Header, Reveal, useExchangeStyles } from "./ExchangeParts";
import { exchange, problem } from "./api";
import { actions, childItem, reasons, solutions, states, type Exchange } from "./model";

type Props = { owner: string; hidden: boolean; offline: boolean; order?: Order; catalog?: Catalog; balance?: number };

export function ExchangeHub({ order, catalog, owner, hidden, offline, balance }: Props) {
  const s = useExchangeStyles();
  const jasmine = useJasmine();
  const cursor = useRef(0);
  const pageInFlight = useRef(false);
  const [form, setForm] = useState<{ order: string; parent?: Exchange }>();
  const [selected, select] = useState<Exchange>();
  const [history, setHistory] = useState(false);
  const [records, setRecords] = useState<Exchange[]>([]);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const generation = useRef(0);
  const tick = useFeedback();
  const images = useMemo(() => {
    const photos = new Map<string, string | undefined>();
    if (catalog && form) for (const [id, product] of productIndex(catalog)) {
      const image = product.media?.find(m => m.kind === "image");
      photos.set(id, image?.thumb || image?.url);
    }
    return photos;
  }, [form, catalog]);
  async function load(offset = 0) {
    if (offset && pageInFlight.current) return;
    const generationAtRead = ++generation.current;
    pageInFlight.current = true;
    setLoading(true);
    setError("");
    try {
      const rows = await exchange("list", { order_id: order?.id, offset });
      if (generationAtRead !== generation.current) return;
      setRecords(previous => {
        const next = new Map((offset ? previous : []).map(c => [c.id, c]));
        for (const c of rows) next.set(c.id, c);
        return [...next.values()];
      });
      cursor.current = offset + rows.length;
      setMore(rows.length === 100);
    } catch (e) {
      if (generationAtRead === generation.current) setError(problem(e));
    } finally { if (generationAtRead === generation.current) { pageInFlight.current=false;setLoading(false); } }
  }
  const track = useCallback((result: Exchange) => {
    generation.current++;
    setLoading(false);
    setForm(undefined);
    setRecords(rows => [result, ...rows.filter(x => x.id !== result.id)]);
    select(result);
    tick();
  }, [tick]);
  function list() {
    select(undefined);
    setHistory(true);
    void load();
  }
  function close() {
    generation.current++;
    pageInFlight.current=false;
    cursor.current=0;
    setHistory(false);
    select(undefined);
    setForm(undefined);
    setRecords([]);
    setMore(false);
  }
  if (order && order.status !== "delivered") return null;
  const header = <View style={{gap:10,marginBottom:10}}>
        <Header title="متابعة التبديلات" description="راجعي قرارات الإدارة واستكملي المعلومات أو أكّدي التسوية." icon={ClipboardList} />
        {offline ? <Banner message="تحتاج المتابعة إلى اتصال بالإنترنت." /> :
          <Button variant="ghost" title="تحديث التبديلات" icon={RefreshCw} disabled={loading} onPress={() => void load()} />}
        {!!error && <Banner tone="danger" message={error} />}
        {!records.length && !loading && !error && <Txt tone="soft">لا توجد طلبات تبديل بعد. يمكنكِ رفع طلب من تفاصيل الطلب المسلّم.</Txt>}
  </View>;
  const record = (c: Exchange) => <Reveal key={c.id} style={s.well}>
          <Badge tone={c.status === "offered" || c.status === "info" ? "warning" : "neutral"} title={states[c.status]} />
          <Txt style={s.bold}>تبديل {c.request_no} · طلب {c.order_no}</Txt>
          <Txt>{c.product_name} × {c.qty}</Txt>
          <Txt kind="small" tone="soft">{c.customer_name} · {formatDate(c.updated_at || c.created_at)}</Txt>
          <Button title={"متابعة التبديل " + c.request_no} variant="secondary" onPress={() => select(c)} />
        </Reveal>;
  return <>
    {order ? <Reveal testID="exchange-panel"><Card>
      <View style={s.line}>
        <Txt kind="heading" accessibilityRole="header" style={s.grow}>التبديلات</Txt>
        <Button title="متابعة الطلبات" variant="ghost" icon={ClipboardList} disabled={offline} onPress={list} />
      </View>
      <Txt kind="small" tone="soft">{offline ? "يلزم الاتصال بالنظام لمراجعة الفاتورة." : "هل وصل المنتج تالفاً أو مختلفاً؟ قدّمي طلباً للإدارة لمراجعة الحالة."}</Txt>
      <Button title="رفع طلب تبديل" testID="exchange-create" icon={ArrowLeftRight} variant="secondary" disabled={offline}
        onPress={() => setForm({ order: order.id })} />
    </Card></Reveal> : <Chip title="التبديلات" active={history} testID="exchange-list" onPress={list} />}
    {form ? <ExchangeForm owner={owner} images={images} order={form.order} parent={form.parent} hidden={hidden} balance={balance}
      close={close} track={track} /> : selected ?
      <ExchangeReceipt key={selected.id + ":" + selected.revision} owner={owner} hidden={hidden} balance={balance} item={selected}
        records={records} close={close} list={list} update={track} follow={() => setForm({ order: selected.order_id, parent: selected })} /> :
      history && <Sheet expanded selfScrolling={jasmine} title={order ? "تبديلات الطلب " + order.order_no : "طلبات التبديل"} onClose={close}>
        {jasmine ? <FlashList data={records} CellRendererComponent={listCell} keyExtractor={row => row.id} renderItem={({item}) => <View style={{marginBottom:10}}>{record(item)}</View>}
          contentContainerStyle={{padding:14}} keyboardShouldPersistTaps="handled" onEndReachedThreshold={0.75}
          onEndReached={() => {if (more && !error && !loading && !offline) void load(cursor.current);}}
          ListHeaderComponent={header}
          ListFooterComponent={loading ? <ActivityIndicator accessibilityLabel="تحديث التبديلات" /> :
            error && more && !offline ? <Button title="إعادة المحاولة" onPress={() => void load(cursor.current)} /> : null} /> :
        <>{header}
        {records.map(record)}
        {loading ? <ActivityIndicator accessibilityLabel="تحديث التبديلات" /> :
          more && <Button title="المزيد" onPress={() => void load(records.length)} variant="ghost" />}</>}
      </Sheet>}
  </>;
}

function ExchangeReceipt({ owner, hidden, item: c, balance, records, close, list, update, follow }: {
  owner: string; hidden: boolean; item: Exchange; records: Exchange[]; balance?: number;
  close: () => void; list: () => void; update: (value: Exchange) => void; follow: () => void;
}) {
  const s = useExchangeStyles();
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [requests] = useState(() => ({ accept: randomUUID(), reply: randomUUID(), cancel: randomUUID() }));
  const [cancel, setCancel] = useState(false);
  const [contest, setContest] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [evidence, showEvidence] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  async function act(action: keyof typeof requests) {
    if (lock.current || busy) return;
    lock.current = true;
    setError("");
    setSending(true);
    try {
      const result = await exchange(action, { id: c.id, revision: c.revision, request_id: requests[action],
        ...(action !== "accept" && { note: note.trim() }), ...(action === "reply" && { photos }) });
      update(result);
    } catch (e) { setError(problem(e)); }
    finally { lock.current = false; setSending(false); }
  }
  const decision = c.status === "offered";
  const reply = c.status === "info" || contest;
  const next = childItem(c, records);
  const label = c.status === "assigned" ?
    c.leg === "giveback" ? "إعادة القطعة للزبون" : c.leg === "inspection" ? "استلام للفحص" : c.picked ? "تم الاستلام · بانتظار التسليم" : states.assigned :
    states[c.status];
  const reversed = ["cancelled", "rejected", "returning"].includes(c.status) || c.leg === "giveback";
  return <Sheet title={"تبديل رقم " + c.request_no} onClose={close} busy={sending || busy} expanded>
    <Reveal style={s.stack} pointerEvents={sending || busy ? "none" : "auto"}>
      <Header title={label} description={`طلب ${c.order_no} · ${c.customer_name} · ${c.shipping ? "شحن" : "توصيل"}`} icon={ShieldCheck} />
      {["review", "info"].includes(c.status) && c.due_at && <Row label="مهلة المراجعة" value={formatDate(c.due_at)} />}
      {c.picked && c.status === "review" && <Banner tone="info" message="استُلمت القطعة للفحص. سيصلك قرار الإدارة بعد المراجعة." />}
      <Row label="سبب التبديل" value={reasons[c.reason]} stacked />
      <Row label="البند الأصلي" value={c.product_name + " × " + c.qty} stacked />
      {!!c.actual_name && <Row label="المنتج المستلم" value={c.actual_name} stacked />}
      <Row label="الحل" value={c.leg === "giveback" ? "إعادة القطعة للزبون · " + (c.actual_name || "القطعة المستلمة") :
        c.replacement_name || solutions[c.solution]} stacked />
      {!!c.tracking && <Row label="رقم تتبّع الشحن" value={c.tracking} selectable />}
      {!!c.note && <Row label="ملاحظتك" value={c.note} stacked />}
      {!!c.lot && <Row label="رقم التشغيلة" value={c.lot} />}
      {!!c.photos?.length && <Button title={evidence ? "إخفاء الصور" : "عرض الصور المرفقة"} variant="ghost" onPress={() => showEvidence(!evidence)} />}
      {evidence && c.photos.map(path => <Proof key={path} path={path} />)}
      {!!c.quote && !reversed && <Summary quote={c.quote} hidden={hidden} fee={c.marketer_fee ?? 0} waiting={c.solution === "wait"}
        entry={c.reason === "entry"} estimated={c.status === "review" || c.status === "info"} balance={decision ? balance : undefined} />}
      <Txt kind="heading">سجلّ المتابعة</Txt>
      {(c.history || []).map((event, i) => <View key={i} style={s.well}>
        <Txt style={s.bold}>{actions[event.action] || "تحديث الطلب"}</Txt>
        {!!event.note && <Txt>{event.note}</Txt>}
        <Txt kind="small" tone="soft">{formatDate(event.at)}</Txt>
      </View>)}
      {decision && !cancel && !contest && (hidden || !c.quote ? <Banner message="أظهري المبالغ وحدّثي التبديل لمراجعة التسوية قبل الموافقة." /> :
        <>
          <Choice check active={confirm} onPress={() => setConfirm(v => !v)} title="أوافق على التسوية وحصّتي من أجرة التبديل"
            hint="يتغيّر رصيدك فقط عند اكتمال التنفيذ." />
          <Button title="تأكيد الموافقة" disabled={!confirm || busy} loading={sending} onPress={() => void act("accept")} />
        </>)}
      {decision && !cancel && <Button title={contest ? "العودة للعرض" : "طلب مراجعة العرض"} variant="secondary"
        onPress={() => { setNote(""); setContest(v => !v); setConfirm(false); }} />}
      {(cancel || reply) && <>
        <Field label={cancel ? "سبب الإلغاء *" : contest ? "ما المطلوب مراجعته؟ *" : "ردّك على الإدارة *"} value={note} onChangeText={setNote} maxLength={900} multiline />
        {!cancel && <Evidence owner={owner} request={requests.reply} required={false} photos={photos} change={setPhotos} setBusy={setBusy} />}
        <Button title={cancel ? "تأكيد الإلغاء" : contest ? "إعادة للمراجعة" : "إرسال الرد"} disabled={!note.trim() || busy} loading={sending}
          variant={cancel ? "danger" : "primary"} onPress={() => void act(cancel ? "cancel" : "reply")} />
      </>}
      {!!error && <Banner message={error} tone="danger" action={{ title: "تحديث الحالة", onPress: list }} />}
      {!c.picked && !contest && ["review", "info", "offered", "ready"].includes(c.status) &&
        <Button title={cancel ? "تراجع" : "إلغاء طلب التبديل"} variant="ghost" disabled={sending || busy}
          onPress={() => { setNote(""); setCancel(v => !v); setConfirm(false); }} />}
      {next && next.remaining > 0 && <Button title="مشكلة في القطعة البديلة" variant="secondary" onPress={follow} />}
      <Button title="كل التبديلات" icon={ChevronRight} variant="ghost" onPress={list} />
    </Reveal>
  </Sheet>;
}
