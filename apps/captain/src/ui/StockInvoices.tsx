// «الفواتير»: goods that came into his warehouse on paper, his own invoices and the administration's. He chooses what arrived and how many; it
// is saved as he writes, sent only when he says so, and enters his stock when the administration approves it.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Facts, GoodsRow, Ground, L, LeafButton, LeafPage, LeafSay, Note, PageScroll, PaperPage, Row, Rows, Section, useLeaf, useToast } from "@naturecare/ui";
import { api, NetworkError } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { vault } from "../services/vault";
import { dayWord, kinds, pieces } from "../domain/goods";
import { inventoryDate, invoicePayload, selfInvoiceSource, type InvoiceDraft, type StockInvoice, type StockInvoiceDetails } from "../domain/inventory";
import type { CatalogProduct } from "../domain/types";
import type { ScanOutcome } from "./BarcodeScanner";
import { askedStock, GoodsSkeleton, LinesSkeleton, NotLoaded, NotMore, pictureById, rememberPictures, said, useDrawn } from "./goodsParts";
import { InnerPage, Win } from "./InnerPage";
import { invoiceWord } from "./invoiceWords";
import type { Refresh } from "./motion";
import { GoodsPicker, type PickItem } from "./Picker";
import { Empty } from "./primitives";

const nameOf = (x: Pick<StockInvoice, "invoice_no" | "reference">) => `الفاتورة ${x.invoice_no || x.reference}`;
const fromOf = (x: StockInvoice) => (x.submitted_by_admin ? "من الإدارة" : "أرسلتها أنت");
const blank = (): InvoiceDraft => ({ id: randomUUID(), reference: "", source: "", receivedOn: inventoryDate(), note: "", items: [] });
const sum = (draft: InvoiceDraft) => draft.items.reduce((n, x) => n + (Number(x.quantity) || 0), 0);
export const invoiceDraftKey = (owner: string, warehouse: string) => "private:" + owner + ":stock-invoice:" + warehouse;

export function StockInvoices({ owner, warehouse, readonly, strip, tools, refresh, stamp, onHand }: {
  owner: string; warehouse: string; readonly: boolean; strip: React.ReactNode; tools?: React.ReactNode; refresh?: Refresh; stamp?: number; /** What he has of each product now. */ onHand?: Record<string, number>;
}) {
  const c = useLeaf();
  const [asked] = useState(() => askedStock(owner) === "invoice" && !readonly), [list, setList] = useState<{ rows: StockInvoice[]; total: number }>(), [error, fail] = useState(""), [more, wait] = useState(false);
  const [draft, setDraft] = useState<InvoiceDraft | null>(null), [writing, write] = useState<InvoiceDraft | null>(null), [open, setOpen] = useState<StockInvoice | null>(null), [clash, setClash] = useState<InvoiceDraft | null>(null);
  const version = useRef(0), drawn = useDrawn(refresh), key = invoiceDraftKey(owner, warehouse);
  const load = useCallback(async (offset = 0) => {
    const at = ++version.current;
    wait(offset > 0); fail("");
    try {
      const page = await api.stockInvoices(offset);
      if (at === version.current) setList((was) => ({ rows: offset && was ? [...was.rows, ...page.rows.filter((x) => !was.rows.some((y) => y.id === x.id))] : page.rows, total: page.total }));
    } catch (e) { if (at === version.current) fail(said(e)); }
    finally { if (at === version.current) wait(false); }
  }, []);
  // Read again when the page is drawn down (a new snapshot) and when the server says that invoices changed.
  const fresh = `${stamp}:${useLiveRevision("invoices", !readonly)}`;
  useEffect(() => {
    if (readonly) return;
    const sequence = version, timer = setTimeout(() => void load(0), 0);
    return () => { clearTimeout(timer); sequence.current++; };
  }, [load, readonly, fresh]);
  // What he had written and not sent is the first line; «أدخل فاتورة وصلتك» goes on from it.
  useEffect(() => {
    let live = true;
    vault.get<InvoiceDraft>(key).then((x) => { if (!live) return; setDraft(x?.items.length ? x : null); if (asked) write(x ?? blank()); }).catch(() => { if (live && asked) write(blank()); });
    return () => { live = false; };
  }, [key, asked]);
  const start = () => write(draft ?? blank());
  // A refused one is sent again as a new invoice with the same lines, after he puts the numbers right.
  const again = (x: StockInvoiceDetails) => {
    const next: InvoiceDraft = { ...blank(), items: x.items.map((item) => ({ id: item.product_id, name: item.name, code: "", quantity: String(item.qty) })) };
    setOpen(null);
    if (draft) setClash(next); else write(next);
  };
  const line = (x: StockInvoice) => {
    const word = invoiceWord(x);
    return <Row key={x.id} testID={"invoice-row-" + x.id} icon={word.icon} tone={word.tone} title={nameOf(x)} label={`تفاصيل الفاتورة ${x.invoice_no || x.reference}، ${word.title}`} onPress={() => setOpen(x)}>
      <L size={13} weight={x.status === "rejected" ? 700 : 400} color={x.status === "rejected" ? c.red : c.muted} style={{ marginTop: 3, lineHeight: undefined }}>{x.status === "rejected" && !x.submitted_by_admin ? "مرفوضة، تستطيع تصحيحها" : word.title}</L>
      <L size={13} color={c.muted} style={{ lineHeight: undefined }}>{`${kinds(x.lines)}، ${fromOf(x)} ${dayWord(x.received_on)}`}</L>
    </Row>;
  };
  return (
    <>
      <PaperPage title="المخزون" titleTestID="page-title" testID="stock-invoice-screen" beside="strip" strip={strip} tools={tools} refresh={drawn}
        foot={<LeafButton testID="invoice-new" icon="plus" label="أدخل فاتورة وصلتك" name="إضافة فاتورة منتجات" disabled={readonly} onPress={start} />}>
        <PageScroll>
          {readonly ? <Empty icon="receipt" title="الفواتير تحتاج اتصالاً" detail="اتصل بالإنترنت لعرض الفواتير أو إرسالها." /> : <>
            {!!draft && <View style={{ paddingBottom: 10 }}><Rows><Row testID="invoice-draft" icon="edit" tone="warn" title="مسودة لم تُرسل" note={`${kinds(draft.items.length)}، ${pieces(sum(draft))}. أكملها من حيث وقفت`} onPress={start} /></Rows></View>}
            {!list && !error && <LinesSkeleton count={5} label="جارٍ تحميل الفواتير" />}
            {!list && !!error && <NotLoaded what="الفواتير" why={error} onRetry={() => void load()} />}
            {!!list && !!error && <NotMore why={error} onRetry={() => void load(0)} />}
            {!!list && !list.rows.length && <Empty icon="receipt" title="لا فواتير بعد" detail="حين تصلك بضاعة أدخلها هنا، فتدخل مخزونك بعد اعتماد الإدارة." />}
            {!!list?.rows.length && <Rows>{list.rows.map(line)}</Rows>}
            {!!list && list.rows.length < list.total && (more ? <LinesSkeleton count={2} label="جارٍ تحميل فواتير أقدم" /> : <LeafButton kind="text" label={`فواتير أقدم، ${list.total - list.rows.length}`} onPress={() => void load(list.rows.length)} />)}
          </>}
        </PageScroll>
      </PaperPage>
      {open && <InvoicePage key={open.id} row={open} readonly={readonly} onAgain={again} onClose={() => setOpen(null)} />}
      {writing && <InvoiceForm key={writing.id} initial={writing} warehouse={warehouse} draftKey={key} readonly={readonly} onHand={onHand} onClose={(left) => { write(null); setDraft(left.items.length ? left : null); }} onSent={() => { write(null); setDraft(null); void load(); }} />}
      {clash && draft && (
        <Win title="عندك فاتورة لم ترسلها" detail={`${kinds(draft.items.length)}، ${pieces(sum(draft))}`} onClose={() => setClash(null)} footer={<><LeafButton label="أكمل الفاتورة التي بدأتها" onPress={() => { setClash(null); write(draft); }} /><LeafButton kind="dangerQuiet" label="امسحها وابدأ من المرفوضة" onPress={() => { setClash(null); write(clash); }} /></>}>
          <Note icon="info">تُحفظ فاتورة واحدة لم تُرسل. إن بدأت غيرها مُسحت هذه.</Note>
        </Win>
      )}
    </>
  );
}

/** One invoice and what became of it. */
function InvoicePage({ row, readonly, onAgain, onClose }: { row: StockInvoice; readonly: boolean; onAgain: (x: StockInvoiceDetails) => void; onClose: () => void }) {
  const [invoice, set] = useState<StockInvoiceDetails>(), [error, fail] = useState(""), [turn, retry] = useState(0), x = invoice ?? row, away = useRef<(() => void) | null>(null);
  useEffect(() => {
    let live = true;
    api.stockInvoice(row.id).then((next) => { if (live) set(next); }).catch((e) => { if (live) fail(said(e)); });
    return () => { live = false; };
  }, [row.id, turn]);
  const total = invoice?.items.reduce((n, item) => n + item.qty, 0) ?? 0;
  const says = x.status === "approved" ? { word: total ? `دخلت ${pieces(total)} إلى مخزونك` : "دخلت مخزونك", sentence: "المخزون محدّث، ولا شيء مطلوب منك." }
    : x.status === "rejected" ? { word: "رفضتها الإدارة", sentence: x.submitted_by_admin ? "لم يتغيّر مخزونك." : "لم يتغيّر مخزونك. صحّح العدد وأرسلها من جديد." }
      : { word: "بانتظار اعتماد الإدارة", sentence: "لم تدخل القطع مخزونك بعد، ويصلك الخبر حين تُعتمد." };
  return (
    <InnerPage testID="invoice-page" light onClose={onClose} closeRef={away} label="رجوع إلى الفواتير">
      <LeafPage ground tone={x.status === "approved" ? "done" : x.status === "rejected" ? "stop" : "wait"} title={nameOf(x)} sub={`${fromOf(x)} ${dayWord(x.received_on)}`} lead={<LeafSay word={says.word} sentence={says.sentence} />}
        foot={x.status === "rejected" && !x.submitted_by_admin && invoice ? <LeafButton testID="invoice-again" icon="edit" disabled={readonly} label="صحّحها وأرسلها من جديد" onPress={() => onAgain(invoice)} /> : undefined}>
        <View>
          {!!x.decision_note && <Note icon="msg" tone={x.status === "rejected" ? "bad" : undefined} title={x.status === "rejected" ? "سبب الرفض" : "ملاحظة الإدارة"}>{x.decision_note}</Note>}
          {!!invoice?.note && <Note icon="note" title="ملاحظة" style={{ marginTop: 10 }}>{invoice.note}</Note>}
          {error ? <NotMore why={error} onRetry={() => { fail(""); retry(turn + 1); }} /> : !invoice ? <GoodsSkeleton count={Math.min(6, row.lines || 3)} label="جارٍ تحميل الفاتورة" /> : <>
            <Section title={kinds(invoice.items.length)} end={pieces(total)} />
            {invoice.items.map((item) => <GoodsRow key={item.product_id} title={item.name} block={{ image: pictureById(item.product_id, item.name), figure: item.qty, times: true }} />)}
            {(x.submitted_by_admin || (!!x.source && x.source !== selfInvoiceSource)) && <View style={{ marginTop: 16 }}><Facts items={[!!x.source && { label: "المصدر", value: x.source, words: true }, { label: "المستودع", value: x.warehouse_name, words: true }, { label: "رقمها عند المورد", value: x.reference, words: true }]} /></View>}
          </>}
        </View>
      </LeafPage>
    </InnerPage>
  );
}

const MOST = 2147483647, LINES = 200;
type Send = { is: "idle" | "saving" } | { is: "refused" | "unknown"; why: string };
function InvoiceForm({ initial, warehouse, draftKey, readonly, onHand, onClose, onSent }: { initial: InvoiceDraft; warehouse: string; draftKey: string; readonly: boolean; onHand?: Record<string, number>; onClose: (left: InvoiceDraft) => void; onSent: () => void }) {
  const toast = useToast(), [form, setForm] = useState(initial), [catalog, setCatalog] = useState<CatalogProduct[] | null>(null), [error, fail] = useState(""), [turn, retry] = useState(0), [review, showReview] = useState(false), [op, set] = useState<Send>({ is: "idle" });
  const busy = useRef(false), last = useRef(form), sent = useRef(false), kept = useRef(initial.items.length > 0), away = useRef<(() => void) | null>(null), saving = op.is === "saving", total = sum(form);
  useEffect(() => {
    let live = true;
    api.catalog().then((rows) => { if (!live) return; rememberPictures(rows); setCatalog(rows); }).catch((e) => { if (live) fail(said(e)); });
    return () => { live = false; };
  }, [turn]);
  // Kept as he writes: what he chose is there again however he left the page. An emptied one is forgotten.
  useEffect(() => {
    last.current = form;
    if (sent.current || (!form.items.length && !kept.current)) return;
    const timer = setTimeout(() => { if (sent.current) return; kept.current = form.items.length > 0; void (form.items.length ? vault.set(draftKey, form) : vault.remove(draftKey)).catch(() => {}); }, 250);
    return () => clearTimeout(timer);
  }, [form, draftKey]);
  const leave = () => { const left = last.current; if (!sent.current) void (left.items.length ? vault.set(draftKey, left) : kept.current ? vault.remove(draftKey) : Promise.resolve()).catch(() => {}); onClose(left); };
  const count = (id: string) => Number(form.items.find((x) => x.id === id)?.quantity || 0);
  const put = (p: PickItem, n: number) => {
    if (op.is === "refused") set({ is: "idle" });
    setForm((was) => {
      const has = was.items.some((x) => x.id === p.id);
      if (n < 1) return { ...was, items: was.items.filter((x) => x.id !== p.id) };
      if (!has) return was.items.length >= LINES ? was : { ...was, items: [...was.items, { id: p.id, name: p.name, code: p.code || "", image: p.image ?? null, category: p.category ?? null, quantity: String(n) }] };
      return { ...was, items: was.items.map((x) => (x.id === p.id ? { ...x, quantity: String(n) } : x)) };
    });
  };
  const add = (p: PickItem, n: number) => {
    if (n > 0 && !count(p.id) && form.items.length >= LINES) { toast.show({ title: "الفاتورة ممتلئة", message: "الحد 200 صنف في الفاتورة الواحدة.", meaning: "attention" }); return; }
    put(p, n);
  };
  // Each read adds one piece and the camera stays open for the next pack.
  const onCode = async (code: string): Promise<ScanOutcome> => {
    const p = catalog?.find((x) => x.barcode === code);
    if (!p) return { kind: "missing", title: "لا منتج بهذا الباركود", detail: "تأكد من الرقم، أو اختر المنتج من القائمة." };
    const now = Number(last.current.items.find((x) => x.id === p.id)?.quantity || 0);
    if (!now && last.current.items.length >= LINES) return { kind: "missing", title: "الفاتورة ممتلئة", detail: "الحد 200 صنف في الفاتورة الواحدة." };
    put(p, Math.min(MOST, now + 1));
    return { kind: "added", title: "أُضيف " + p.name, detail: `صار ${pieces(now + 1)}. امسح التالي` };
  };
  // The draft's id is the invoice's: sending it again after a lost answer gives the same invoice, never a second one.
  const send = async () => {
    if (busy.current || readonly) return;
    busy.current = true; set({ is: "saving" });
    try {
      const payload = invoicePayload(form, warehouse);
      await vault.set(draftKey, form);
      await api.submitStockInvoice(payload);
      sent.current = true;
      await vault.remove(draftKey).catch(() => {});
      toast.show({ title: "أُرسلت الفاتورة للاعتماد", message: "تدخل القطع مخزونك حين تعتمدها الإدارة.", meaning: "done" });
      onSent();
    } catch (e) {
      set(e instanceof NetworkError ? { is: "unknown", why: "الفاتورة محفوظة على جهازك. أعد إرسالها حين يعود الاتصال، ولن تتكرر." } : { is: "refused", why: said(e) });
    } finally { busy.current = false; }
  };
  return (
    <InnerPage testID="invoice-form" onClose={leave} closeRef={away} onBack={() => busy.current} label="رجوع إلى الفواتير">
      <GoodsPicker title="فاتورة وصلتك" sub="تُحفظ وأنت تكتب، ولا تُرسل إلا بأمرك" listID="invoice-gallery" items={catalog} error={error} onRetry={() => { fail(""); retry(turn + 1); }} loading="جارٍ تحميل المنتجات" locked={saving}
        count={count} onCount={add} chosen={form.items} max={() => MOST} bits={(x) => [onHand?.[x.id] ? `عندك ${onHand[x.id]}` : "ليس عندك منه"]} scan={{ title: "أضف إلى الفاتورة", onCode, testID: "invoice-scan" }}
        foot={<LeafButton testID="invoice-review" soft={!form.items.length} label={form.items.length ? `راجع الفاتورة: ${kinds(form.items.length)}، ${pieces(total)}` : "اختر ما وصلك"} onPress={() => { if (form.items.length) return showReview(true); toast.show({ title: "اختر ما وصلك أولاً", message: "المس + بجانب كل صنف وصلك، أو امسح رقمه.", meaning: "attention" }); }} />} />
      {review && (
        <Win title="راجع الفاتورة قبل إرسالها" detail={`${kinds(form.items.length)}، ${pieces(total)}`} closeDisabled={saving} onClose={() => { showReview(false); if (op.is !== "saving") set({ is: "idle" }); }} footer={<>
          {(op.is === "refused" || op.is === "unknown") && <Note testID="invoice-error" alert icon={op.is === "unknown" ? "hourglass" : "unavailable"} tone={op.is === "unknown" ? "warn" : "bad"} title={op.is === "unknown" ? "لم يصل جواب الخادم" : "لم تُرسل الفاتورة"}>{op.why}</Note>}
          <LeafButton testID="invoice-send" icon="check" busy={saving} disabled={readonly} label={op.is === "unknown" ? "أعد الإرسال" : `أرسل ${pieces(total)} للاعتماد`} name="إرسال للإدارة للمراجعة" onPress={() => void send()} />
        </>}>
          <Ground testID="invoice-lines">{form.items.map((x) => <GoodsRow key={x.id} title={x.name} block={{ image: pictureById(x.id, x.name), figure: Number(x.quantity) || 0, times: true }} />)}</Ground>
          <Note icon="info" title="لا يزيد مخزونك الآن">تدخل القطع مخزونك حين تعتمد الإدارة الفاتورة، ويصلك الخبر.</Note>
        </Win>
      )}
    </InnerPage>
  );
}
