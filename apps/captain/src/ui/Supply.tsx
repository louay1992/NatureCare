// «طلب من الشركة»: what his warehouse lacks, in two parts: what needs asking for (orders that wait first) and what is on its way already. He
// says how much; the request is recorded for the console under one id for one content, and shared as an Arabic PDF or a WhatsApp message.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Platform, Share, View } from "react-native";
import { randomUUID } from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Facts, Field, GoodsCount, GoodsRow, Ground, L, LeafButton, Note, PageScroll, PaperPage, Row, Rows, Segments, useLeaf, useToast, type GoodsBit, unbroken } from "@naturecare/ui";
import { api, NetworkError } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { readConsumption } from "../services/replenish";
import { countAr, kinds, kindsOf, pieces, piecesOf } from "../domain/goods";
import { when } from "../domain/operations34";
import { forecast } from "../domain/replenish";
import { normalizeBarcode } from "../domain/stock";
import { etaLabel, requestItems, requestStatus, suggestedPicks, supplyFileName, supplyHtml, supplyParts, supplyText, type SupplyReport, type SupplyRequestRecord, type SupplyRow } from "../domain/supply";
import type { ScanOutcome } from "./BarcodeScanner";
import { GoodsSkeleton, LinesSkeleton, NotLoaded, NotMore, pictureById, pictured, said } from "./goodsParts";
import { Win } from "./InnerPage";
import { GoodsPicker, type PickItem } from "./Picker";
import { Empty } from "./primitives";

const native = Platform.OS !== "web", MOST = 100000, LINES = 150;
const ORDERS_WAIT = { one: "طلب واحد ينتظره", two: "طلبان ينتظرانه", few: "طلبات تنتظره", many: "طلباً ينتظره" };
type Item = PickItem & { row: SupplyRow };
type Send = { is: "idle" | "saving" } | { is: "refused" | "unknown"; why: string };
// What he chose and has not sent waits for him while the app is open.
let kept = { of: "", picks: {} as Record<string, number>, note: "" };

export function SupplyScreen({ captain, warehouse, readonly, product, onBack, onTransfer }: { captain: string; warehouse?: string; readonly: boolean; /** Chosen before he came: from the product's own page. */ product?: string; onBack: () => void; onTransfer: (id?: string) => void }) {
  const c = useLeaf(), toast = useToast(), mine = captain + ":" + warehouse, was = kept.of === mine ? kept : { picks: {}, note: "" };
  const [report, setReport] = useState<SupplyReport | null>(null), [error, fail] = useState(""), [picks, setPicks] = useState<Record<string, number>>(was.picks), [note, setNote] = useState(was.note);
  const [window, show] = useState<"" | "how" | "review" | "history">(""), [record, setRecord] = useState<SupplyRequestRecord | null>(null), [op, set] = useState<Send>({ is: "idle" }), [shareError, setShareError] = useState("");
  const revision = useLiveRevision("stock", !readonly), [read, setRead] = useState(0), stale = !!report && revision !== read, asked = useRef(product), busy = useRef(false);
  // One id per content: a resend after a lost answer returns the first record; a changed request gets a new id.
  const requestId = useRef(randomUUID());
  useEffect(() => { kept = { of: mine, picks, note }; }, [mine, picks, note]);
  const load = useCallback(async () => {
    fail("");
    try {
      const next = await api.supplyReport(), known = new Set(next.rows.map((r) => r.product_id)), wanted = next.rows.find((r) => r.product_id === asked.current);
      setReport(next); setRead(revision);
      // What is no longer short leaves the request, and what he came for is in it.
      setPicks((all) => ({ ...(wanted ? suggestedPicks([wanted]) : null), ...Object.fromEntries(Object.entries(all).filter(([id]) => known.has(id))) }));
      asked.current = undefined;
    } catch (e) { fail(said(e)); }
  }, [revision]);
  const first = useRef(load);
  useEffect(() => { const timer = setTimeout(() => void first.current(), 0); return () => clearTimeout(timer); }, []);
  const rows = useMemo<Item[] | null>(() => report && report.rows.map((row) => ({ id: row.product_id, name: row.name, barcode: row.barcode, ...pictured(row.product_id), row })), [report]);
  const parts = useMemo(() => {
    if (!report || !rows) return null;
    const { needs, coming } = supplyParts(report.rows), item = (r: SupplyRow) => rows.find((x) => x.row === r)!;
    return { needs: needs.map(item), coming: coming.map(item) };
  }, [report, rows]);
  const items = requestItems(picks), total = items.reduce((n, x) => n + x.qty, 0), locked = readonly || op.is === "saving" || op.is === "unknown";
  const change = (next: Record<string, number>) => { setPicks(next); requestId.current = randomUUID(); if (op.is === "refused") set({ is: "idle" }); };
  const put = (item: { id: string }, n: number) => { const next = { ...picks }; if (n > 0) next[item.id] = Math.min(MOST, n); else delete next[item.id]; change(next); };
  const onCode = async (code: string): Promise<ScanOutcome> => {
    const found = report?.rows.filter((r) => r.barcode && normalizeBarcode(r.barcode) === code) ?? [];
    if (found.length !== 1) return { kind: "missing", title: "ليس ضمن ما ينقصك", detail: "يُطلب من هنا ما نفد أو قارب على النفاد في مستودعك." };
    const row = found[0], n = picks[row.product_id] || 0;
    if (n >= MOST || (!n && items.length >= LINES)) return { kind: "missing", title: "بلغت الحدّ الأقصى للطلب" };
    change({ ...picks, [row.product_id]: n + 1 });
    return { kind: "added", title: "أُضيف " + row.name, detail: `صار المطلوب ${pieces(n + 1)}. امسح التالي` };
  };
  const bits = ({ row }: Item): (GoodsBit | false)[] => [
    row.available > 0 ? `متاح ${row.available}` : { text: "لا متاح", tone: "bad" },
    row.short > 0 && { text: `ينقص ${row.short} لتغطية الطلبات${row.eta ? `، ${etaLabel(row.eta)}` : ""}`, tone: "warn", strong: true },
    row.pending_orders > 0 && row.short <= 0 && countAr(row.pending_orders, ORDERS_WAIT),
    row.incoming > 0 && { text: `${row.incoming} في الطريق`, icon: "truck" },
  ];
  async function sharePdf(r: SupplyRequestRecord) {
    setShareError("");
    const html = supplyHtml(r, { low: report?.low ?? 3 });
    try {
      if (!native) { await Print.printAsync({ html }); return; }
      const { uri } = await Print.printToFileAsync({ html, base64: false }), target = FileSystem.cacheDirectory + supplyFileName(r);
      await FileSystem.moveAsync({ from: uri, to: target }).catch(() => {});
      const file = (await FileSystem.getInfoAsync(target).catch(() => ({ exists: false }))).exists ? target : uri;
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file, { mimeType: "application/pdf", dialogTitle: `طلب توريد #${r.request_no}`, UTI: "com.adobe.pdf" });
      else throw Error("المشاركة غير متاحة على هذا الجهاز");
    } catch (e) { setShareError(e instanceof Error && e.message ? e.message : "تعذّر إنشاء الملف"); }
  }
  async function shareWhatsApp(r: SupplyRequestRecord) {
    setShareError("");
    const text = supplyText(r), url = "whatsapp://send?text=" + encodeURIComponent(text);
    try { if (native && (await Linking.canOpenURL(url))) await Linking.openURL(url); else await Share.share({ message: text }); }
    catch { setShareError("تعذّرت المشاركة. حاول مجدداً."); }
  }
  async function send() {
    if (busy.current || readonly || !items.length || items.length > LINES) return;
    busy.current = true; set({ is: "saving" });
    try {
      const r = await api.supplyRequest(requestId.current, items, note);
      requestId.current = randomUUID();
      setRecord(r); setPicks({}); setNote(""); set({ is: "idle" }); show("");
      if (native) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      void load();
      // The PDF follows at once on the phone: the share sheet opens with the file ready.
      if (native) void sharePdf(r);
    } catch (e) { set(e instanceof NetworkError ? { is: "unknown", why: "لا نعرف بعد هل وصل الطلب. أعد إرساله كما هو، ولن يتكرر." } : { is: "refused", why: said(e) }); }
    finally { busy.current = false; }
  }
  const history = report?.requests ?? [], needs = parts?.needs ?? [], untouched = needs.filter((x) => !picks[x.id]);
  const tools = history.length ? <LeafButton testID="supply-open-history" kind="text" size="small" label="طلباتي" name="طلباتي من الشركة" onPress={() => show("history")} /> : undefined;
  const title = "طلب من الشركة", sub = "طلب فقط، ولا يغيّر مخزونك";
  return (
    <>
      {report && !report.rows.length ? (
        <PaperPage title={title} sub={sub} tools={tools} testID="supply-screen"><PageScroll><Empty testID="supply-empty" icon="checkc" title="مستودعك مكتمل" detail="لا أصناف نفدت أو قاربت على النفاد، ولا طلبات تنتظر مخزوناً."><LeafButton kind="second" size="medium" label="ارجع إلى المخزون" onPress={onBack} /></Empty></PageScroll></PaperPage>
      ) : !report ? (
        <PaperPage title={title} sub={sub} testID="supply-screen"><PageScroll>{error ? <NotLoaded what="ما ينقصك" why={error} onRetry={() => void load()} /> : <GoodsSkeleton testID="supply-loading" count={7} label="جارٍ تحميل ما ينقصك" />}</PageScroll></PaperPage>
      ) : (
        <GoodsPicker<Item> testID="supply-screen" title={title} sub={sub} tools={tools} searchLabel="بحث في النواقص" noMatch="يُطلب من هنا ما نفد أو قارب على النفاد في مستودعك." items={rows} rowID={(id) => "supply-row-" + id}
          count={(id) => picks[id] ?? 0} onCount={(item, n) => { if (n > 0 && !picks[item.id] && items.length >= LINES) return; put(item, n); }} chosen={rows!.filter((x) => picks[x.id])} max={() => MOST} bits={bits} locked={locked}
          scan={readonly ? undefined : { title: "أضف إلى طلبك", onCode }}
          chips={[{ key: "urgent", label: "لطلبات تنتظر", has: (x) => x.row.urgent }, { key: "out", label: "نفد", has: (x) => x.row.state === "out" }, { key: "low", label: "قارب", has: (x) => x.row.state === "low" }]}
          onOpen={(x) => (x.row.transfer ? { label: `مناقلة في الطريق رقم ${x.row.transfer.transfer_no}، ${piecesOf(x.row.incoming)}`, go: () => onTransfer(x.row.transfer!.id) } : undefined)}
          groups={[
            { key: "needs", title: "ناقص، ويحتاج طلباً", items: needs, end: readonly ? undefined : <LeafButton testID="supply-how" kind="text" size="small" label="كيف حُسب؟" name="كيف حُسب المقترح؟" onPress={() => show("how")} />, after: untouched.length > 0 && !locked ? <LeafButton testID="supply-suggested" kind="second" icon="check" label={untouched.length === 1 ? "اختر الكمية المقترحة له" : `اختر الكميات المقترحة لـ${kindsOf(untouched.length)}`} onPress={() => change({ ...suggestedPicks(untouched.slice(0, LINES - items.length).map((x) => x.row)), ...picks })} /> : undefined },
            { key: "coming", title: "ناقص، وهو في الطريق", items: parts?.coming ?? [], end: <LeafButton kind="text" size="small" label="المناقلات" name="المناقلات الواردة" onPress={() => onTransfer()} /> },
          ]}
          before={<View style={{ gap: 10 }}>
            {readonly && <Note icon="info">تراجع ما ينقصك الآن، وترسل الطلب حين يعود الاتصال.</Note>}
            {stale && <Note tone="warn" icon="refresh" title="تغيّر المخزون منذ فتحت هذه الصفحة" action={<LeafButton size="small" kind="second" label="حدّث الأرقام" onPress={() => void load()} />} />}
            {!!error && <NotMore why={error} onRetry={() => void load()} />}
          </View>}
          foot={op.is === "unknown" ? <LeafButton icon="refresh" label="تحقّق من طلبك السابق أولاً" onPress={() => show("review")} /> : <LeafButton testID="supply-review" soft={!items.length} disabled={readonly || items.length > LINES} label={items.length > LINES ? "الحدّ 150 صنفاً في الطلب الواحد" : items.length ? `راجع الطلب: ${kinds(items.length)}، ${pieces(total)}` : "اختر ما تطلبه"} onPress={() => { if (!items.length) return toast.show({ title: "اختر ما تطلبه أولاً", message: "المس + بجانب الصنف، أو اختر الكميات المقترحة كلها.", meaning: "attention" }); set({ is: "idle" }); show("review"); }} />} />
      )}
      {window === "how" && report && <HowWindow captain={captain} warehouse={warehouse} onReport={(next) => { setReport(next); setRead(revision); }} onPick={(next) => { change(next); show(""); }} onClose={() => show("")} />}
      {window === "review" && rows && (
        <Win title="راجع طلبك من الشركة" detail={`${kinds(items.length)}، ${pieces(total)}`} closeDisabled={op.is === "saving"} onClose={() => show("")} footer={<>
          {(op.is === "refused" || op.is === "unknown") && <Note testID="supply-error" alert icon={op.is === "unknown" ? "hourglass" : "unavailable"} tone={op.is === "unknown" ? "warn" : "bad"} title={op.is === "unknown" ? "لم يصل جواب الخادم" : "لم يُرسل الطلب"}>{op.why}</Note>}
          <LeafButton testID="supply-send" icon="msg" busy={op.is === "saving"} disabled={!items.length || readonly} label={op.is === "unknown" ? "أعد الإرسال" : items.length ? `أرسل طلب ${piecesOf(total)}` : "اختر ما تطلبه"} onPress={() => void send()} />
        </>}>
          {stale && <Note tone="warn" icon="info">تغيّر المخزون منذ فتحت الصفحة. راجع الكميات قبل الإرسال.</Note>}
          <Ground testID="supply-selection">{rows.filter((x) => picks[x.id]).map((x) => <GoodsRow key={x.id} low title={x.name} image={pictureById(x.id, x.name)} bits={bits(x)} end={<GoodsCount name={x.name} value={picks[x.id]} max={MOST} disabled={locked} onChange={(n) => put(x, n)} />} />)}</Ground>
          <Field name="ملاحظة لمسؤول التوريد" label="ملاحظة" optional placeholder="مثلاً: أحتاجها قبل الخميس" multiline maxLength={500} editable={!locked} value={note} onChangeText={(text) => { setNote(text.slice(0, 500)); requestId.current = randomUUID(); }} />
        </Win>
      )}
      {window === "history" && (
        <Win title="طلباتي من الشركة" onClose={() => show("")}>
          <Rows testID="supply-history">{history.map((q) => { const done = q.status === "fulfilled", off = q.status === "cancelled"; return <Row key={q.id} icon={done ? "checkc" : off ? "xc" : "hourglass"} tone={done ? "good" : off ? "bad" : "info"} title={`الطلب ${q.request_no}، ${kinds(q.items)}`} note={[`${requestStatus[q.status]}، ${when(q.created_at)}`, q.urgent > 0 && `منه ${kinds(q.urgent)} لطلبات تنتظر`, q.admin_note].filter(Boolean).join("\n")} />; })}</Rows>
        </Win>
      )}
      {record && (
        <Win testID="supply-sent" title={`سُجّل طلب التوريد #${record.request_no}`} detail={`${requestStatus[record.status]}، ${when(record.created_at)}`} onClose={() => { setRecord(null); setShareError(""); }} footer={<>
          {!!shareError && <L accessibilityRole="alert" center color={c.red}>{shareError}</L>}
          <LeafButton testID="supply-share-pdf" icon="share" label="شارك ملف الطلب" name="مشاركة ملف PDF" onPress={() => void sharePdf(record)} />
          <LeafButton testID="supply-share-wa" kind="second" icon="wa" label="أرسله عبر واتساب" onPress={() => void shareWhatsApp(record)} />
          <LeafButton testID="supply-done" kind="text" label="ارجع إلى المخزون" onPress={onBack} />
        </>}>
          <Note icon="info">{`وصل الطلب إلى الإدارة. شارك ملفه مع مسؤول التوريد ليجهّز المناقلة.${record.urgent > 0 ? ` منها ${record.urgent} عاجلة لطلبات تنتظر.` : ""}`}</Note>
          <Ground>{record.items.map((x) => <GoodsRow key={x.product_id} title={x.name} block={{ image: pictureById(x.product_id, x.name), figure: x.qty, times: true, tone: x.urgent ? "low" : "ok" }} bits={[x.urgent && { text: "لطلبات تنتظر", tone: "warn" }]} />)}</Ground>
        </Win>
      )}
    </>
  );
}

/** Where the suggested numbers come from, for the days he wants covered: he may take them as they are. */
function HowWindow({ captain, warehouse, onReport, onPick, onClose }: { captain: string; warehouse?: string; onReport: (report: SupplyReport) => void; onPick: (picks: Record<string, number>) => void; onClose: () => void }) {
  const [days, setDays] = useState<"3" | "7">("3"), [read, set] = useState<{ report: SupplyReport; of: Awaited<ReturnType<typeof readConsumption>> }>(), [error, fail] = useState(""), [turn, again] = useState(0), tell = useRef(onReport);
  useEffect(() => { tell.current = onReport; });
  useEffect(() => {
    let live = true;
    (async () => {
      const report = await api.supplyReport(), of = await readConsumption(captain, warehouse, report.generated_at);
      if (live) { set({ report, of }); tell.current(report); }
    })().catch((e) => { if (live) fail(said(e)); });
    return () => { live = false; };
  }, [captain, warehouse, turn]);
  const lines = useMemo(() => { if (!read) return undefined; try { return forecast(read.report, read.of.moves, read.of.requests, days === "3" ? 3 : 7).filter((x) => x.qty > 0); } catch { return null; } }, [read, days]);
  const some = lines?.slice(0, LINES) ?? [];
  return (
    <Win testID="supply-how-window" title="كيف حُسب المقترح؟" onClose={onClose} footer={some.length ? <><LeafButton icon="check" disabled={some.some((x) => x.qty > MOST)} label={some.length === 1 ? "اختر هذه الكمية" : "اختر هذه الكميات"} onPress={() => onPick(Object.fromEntries(some.map((x) => [x.row.product_id, x.qty])))} /><LeafButton kind="text" label="إبقاء اختياري" onPress={onClose} /></> : <LeafButton kind="second" label="فهمت" onPress={onClose} />}>
      <L>ما بعته في 14 يوماً على قدر المدة التي تختارها، مع ما تنتظره طلباتك، ناقص المتاح عندك وما هو في الطريق إليك وما طلبته من قبل.</L>
      <Segments role="radio" label="أيام التغطية" value={days} onChange={setDays} items={[{ key: "3", label: "يكفي 3 أيام" }, { key: "7", label: "يكفي 7 أيام" }]} />
      {error ? <NotMore why={error} onRetry={() => { fail(""); again(turn + 1); }} /> : lines === undefined ? <LinesSkeleton count={3} label="نراجع ما بعته وما هو في الطريق" /> : lines === null ? <Note tone="bad" icon="unavailable">بيانات غير مكتملة. لم تُعدّل الكميات.</Note>
        : some.length ? <Facts items={some.map((x) => ({ label: unbroken(`${x.row.name}، بعت\u00a0${x.sold}`), value: `اطلب ${x.qty}`, words: true }))} /> : <Note icon="checkc" tone="good">لا نقص متوقع في هذه المدة. لم نغيّر اختيارك.</Note>}
    </Win>
  );
}
