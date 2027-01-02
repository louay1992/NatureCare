// «الوارد»: what the company sent to his warehouse. The list says where each transfer stands; one still on its way opens on the counting of
// what arrived (he marks what came whole and says only what differs), one he finished opens on what it brought. Only sound pieces enter his
// stock; the receipt carries one id for one content, so the same receipt never counts twice.
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { View, type FlatList, type TextInput } from "react-native";
import { randomUUID } from "expo-crypto";
import { Bill, Facts, Field, GoodsBlock, GoodsCount, GoodsRow, Ground, Happenings, L, LeafButton, LeafPage, LeafSay, Mark, Note, PageScroll, PageTool, PaperPage, Progress, Road, Row, Rows, SearchField, Section, Squeeze, Strip, useLeaf, unbroken } from "@naturecare/ui";
import { api, NetworkError } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { countAr, foundIn, kinds, kindsIn, kindsOf, pieces, piecesOf } from "../domain/goods";
import { when } from "../domain/operations34";
import { lineOf, matchRest, receiptPayload, receiptSums, shiftReceipt, transferSays, transferStory, type ReceiptChange, type ReceiptDraft, type TransferDetails, type TransferItem, type TransferRow } from "../domain/transfers";
import { BarcodeScanner, type ScanOutcome } from "./BarcodeScanner";
import { HoldToConfirm } from "./DeliveryConfirm";
import { GoodsSkeleton, LinesSkeleton, NotLoaded, NotMore, PageRows, Part, pictureById, said, useDrawn, useTick } from "./goodsParts";
import { InnerPage, Win } from "./InnerPage";
import type { Refresh } from "./motion";
import { Empty, UiContext } from "./primitives";
import { knowIncoming } from "./useIncoming";

const nameOf = (t: { transfer_no: number }) => `المناقلة ${t.transfer_no}`;
export function StockTransfers({ owner, readonly, strip, tools, refresh, peers, onStockChanged, stamp, initialId }: {
  owner: string; readonly: boolean; strip: React.ReactNode; tools?: React.ReactNode; refresh?: Refresh;
  /** What moves between him and other captains has a page of its own. */ peers?: { waiting: number; open: () => void };
  onStockChanged: () => void; stamp?: number;
  /** Opens this transfer at once (a held order's «استلام المناقلة»). */ initialId?: string;
}) {
  const [list, setList] = useState<{ rows: TransferRow[]; total: number }>(), [busy, wait] = useState<"" | "first" | "more">(""), [error, fail] = useState(""), [open, setOpen] = useState<{ id: string; no?: number } | null>(initialId && !readonly ? { id: initialId } : null);
  const version = useRef(0), drawn = useDrawn(refresh);
  const load = useCallback(async (offset = 0) => {
    const at = ++version.current;
    wait(offset ? "more" : "first"); fail("");
    try {
      const page = await api.stockTransfers(offset);
      if (at !== version.current) return;
      if (!offset) knowIncoming(owner, page.rows);
      setList((was) => ({ rows: offset && was ? [...was.rows, ...page.rows.filter((x) => !was.rows.some((y) => y.id === x.id))] : page.rows, total: page.total }));
    } catch (e) { if (at === version.current) fail(said(e)); }
    finally { if (at === version.current) wait(""); }
  }, [owner]);
  // Read again when the page is drawn down (a new snapshot) and when the server says that transfers changed.
  const fresh = `${stamp}:${useLiveRevision("transfers", !readonly)}`;
  useEffect(() => {
    if (readonly) return;
    const sequence = version, timer = setTimeout(() => void load(0), 0);
    return () => { clearTimeout(timer); sequence.current++; };
  }, [load, readonly, fresh]);
  const rows = list?.rows ?? [], now = rows.filter((x) => x.remaining > 0 || x.differences > 0), past = rows.filter((x) => !(x.remaining > 0 || x.differences > 0));
  const line = (x: TransferRow) => {
    const waits = x.remaining > 0;
    return <Row key={x.id} testID={"transfer-row-" + x.id} icon={waits ? "truck" : x.differences ? "hourglass" : "checkc"} tone={waits ? "warn" : undefined} title={nameOf(x)} label={`تفاصيل مناقلة ${x.transfer_no}، ${transferSays(x)}`} note={[transferSays(x), x.source_name && `من ${x.source_name}`].filter(Boolean).join("\n")} onPress={() => setOpen({ id: x.id, no: x.transfer_no })} />;
  };
  return (
    <>
      <PaperPage title="المخزون" titleTestID="page-title" testID="stock-transfers-screen" beside="strip" strip={strip} tools={tools} refresh={drawn}>
        <PageScroll>
          {readonly ? <Empty icon="inbox" title="الوارد يحتاج اتصالاً" detail="اتصل بالإنترنت لعرض المناقلات وتأكيد الاستلام." /> : <>
            {!list && !error && <LinesSkeleton count={5} label="جارٍ تحميل المناقلات" />}
            {!list && !!error && <NotLoaded what="المناقلات الواردة" why={error} onRetry={() => void load()} />}
            {!!list && !rows.length && <Empty icon="truck" title="لا مناقلات واردة" detail="حين ترسل الشركة بضاعة إلى مستودعك تظهر هنا، وتستلمها بعد عدّها." />}
            {!!list && !!error && <NotMore why={error} onRetry={() => void load(0)} />}
            {now.length > 0 && <Part first title="من الشركة"><Rows>{now.map(line)}</Rows></Part>}
            {!!peers && <Part first={!now.length && !past.length} title="من الكباتن"><Rows><Row testID="stock-peers" icon="swap" tone={peers.waiting ? "warn" : undefined} title="المناقلات مع الكباتن" note={peers.waiting ? `${countAr(peers.waiting, { one: "عملية واحدة تنتظرك", two: "عمليتان تنتظرانك", few: "عمليات تنتظرك", many: "عملية تنتظرك" })}` : "ما أعطيته لزميل وما أعطاك"} onPress={peers.open} /></Rows></Part>}
            {past.length > 0 && <Part first={!now.length && !peers} title={now.length ? "استلمتها" : "من الشركة"}><Rows>{past.map(line)}</Rows></Part>}
            {!!list && rows.length < list.total && (busy === "more" ? <LinesSkeleton count={2} label="جارٍ تحميل مناقلات أقدم" /> : <LeafButton kind="text" label={`مناقلات أقدم، ${list.total - rows.length}`} onPress={() => void load(rows.length)} />)}
          </>}
        </PageScroll>
      </PaperPage>
      {open && <TransferPage key={open.id} id={open.id} no={open.no} readonly={readonly} onClose={() => setOpen(null)} onReceived={() => { void load(); onStockChanged(); }} />}
    </>
  );
}

type Step = "count" | "review" | "result";
/** One transfer. It reads itself, so what he counts is what the server holds now. */
function TransferPage({ id, no, readonly, onClose, onReceived }: { id: string; no?: number; readonly: boolean; onClose: () => void; onReceived: () => void }) {
  const [transfer, set] = useState<TransferDetails>(), [error, fail] = useState(""), [turn, again] = useState(0), [step, go] = useState<Step>("count"), [came, arrive] = useState<number | null>(null), [stale, setStale] = useState(false);
  const [draft, setDraft] = useState<ReceiptDraft>({}), [atOnce, takeAtOnce] = useState<string[]>([]), [note, setNote] = useState(""), [leaving, askLeave] = useState(false), [about, showAbout] = useState(false), busy = useRef(false), away = useRef<(() => void) | null>(null);
  useEffect(() => {
    let live = true;
    api.stockTransfer(id).then((x) => { if (!live) return; set(x); setStale(false); setDraft({}); takeAtOnce([]); if (!x.items.some((i) => i.remaining > 0)) go("result"); }).catch((e) => { if (live) fail(said(e)); });
    return () => { live = false; };
  }, [id, turn]);
  const title = transfer ? nameOf(transfer) : no ? nameOf({ transfer_no: no }) : "المناقلة", started = step !== "result" && (Object.values(draft).some((row) => Object.values(row).some(Number)) || !!note.trim());
  const back = () => {
    if (busy.current) return true;
    if (step === "review") { go("count"); return true; }
    if (started) { askLeave(true); return true; }
  };
  const saved = (next: TransferDetails | undefined, sound: number) => { arrive(sound); setNote(""); setDraft({}); takeAtOnce([]); go("result"); if (next) set(next); else { setStale(true); again(turn + 1); } onReceived(); };
  return (
    <InnerPage testID="transfer-page" light={!!transfer && step !== "count"} onClose={onClose} onBack={back} closeRef={away} label={step === "review" ? "ارجع إلى المطابقة" : "رجوع إلى الوارد"}>
      {!transfer ? (
        <PaperPage title={title}><PageScroll>{error ? <NotLoaded what="المناقلة" why={error} onRetry={() => { fail(""); again(turn + 1); }} /> : <GoodsSkeleton count={7} label="جارٍ تحميل المناقلة" />}</PageScroll></PaperPage>
      ) : step === "result" && stale ? (
        // Recorded; what is left of it is read again before anything is said about it.
        <LeafPage ground testID="transfer-result" tone="done" title={title} lead={<LeafSay word={came ? `دخلت ${piecesOf(came)} إلى مخزونك` : "سُجّل ما اختلف"} />}>
          {error ? <NotMore why={error} onRetry={() => { fail(""); again(turn + 1); }} label="اقرأ ما بقي منها" /> : <LinesSkeleton count={3} label="جارٍ قراءة ما بقي منها" />}
        </LeafPage>
      ) : step === "result" ? <Received transfer={transfer} came={came} readonly={readonly} onMore={() => { arrive(null); go("count"); }} onAbout={() => showAbout(true)} />
        : step === "review" ? <Review transfer={transfer} draft={draft} atOnce={atOnce} note={note} readonly={readonly} busyRef={busy} onNote={setNote} onDraft={setDraft} onBack={() => go("count")} onSaved={saved} />
          : <Counting transfer={transfer} draft={draft} atOnce={atOnce} readonly={readonly} onDraft={(next, ids) => { setDraft(next); if (ids) takeAtOnce(ids); }} onReview={() => go("review")} onAbout={() => showAbout(true)} />}
      {leaving && (
        <Win title="تجاهل ما سجّلته؟" onClose={() => askLeave(false)} footer={<><LeafButton label="أكمل المطابقة" onPress={() => askLeave(false)} /><LeafButton kind="dangerQuiet" label="اخرج وامسح ما سجّلته" onPress={() => { askLeave(false); away.current?.(); }} /></>}>
          <L>لم يُحفظ الاستلام بعد. الخروج الآن يمسح أعداد هذه الدفعة، وتبقى المناقلة في «الوارد».</L>
        </Win>
      )}
      {about && transfer && <AboutTransfer transfer={transfer} onClose={() => showAbout(false)} />}
    </InnerPage>
  );
}

const TABS = [["left", "الباقي"], ["gap", "فروق"], ["ok", "سليم"]] as const;
function Counting({ transfer, draft, atOnce, readonly, onDraft, onReview, onAbout }: { transfer: TransferDetails; draft: ReceiptDraft; /** The lines he took as whole in one press. */ atOnce: string[]; readonly: boolean; onDraft: (draft: ReceiptDraft, atOnce?: string[]) => void; onReview: () => void; onAbout: () => void }) {
  const c = useLeaf(), tick = useTick(), list = useRef<FlatList<TransferItem>>(null), [tab, setTab] = useState<(typeof TABS)[number][0]>("left"), [finding, find] = useState(false), [q, search] = useState(""), [scanning, scan] = useState(false), [all, askAll] = useState(false), [one, openOne] = useState<TransferItem | null>(null);
  const [undo, setUndo] = useState<{ says: string; draft: ReceiptDraft; atOnce: string[] } | null>(null);
  const items = useMemo(() => transfer.items.filter((x) => x.shipped > 0), [transfer.items]), sums = receiptSums(items, draft), says = (x: TransferItem) => lineOf(x, draft[x.product_id]);
  const parts = { left: items.filter((x) => x.remaining > 0 && !says(x).done), gap: items.filter((x) => { const line = says(x); return line.done && (line.differs || line.later > 0); }), ok: items.filter((x) => { const line = says(x); return x.remaining > 0 ? line.done && !line.differs && !line.later : !line.done; }) };
  const shown = finding ? items.filter((x, n) => foundIn(x.name, null, q) || String(n + 1) === q.trim()) : parts[tab], total = items.reduce((n, x) => n + x.remaining, 0);
  const put = (x: TransferItem, row: ReceiptDraft[string] | undefined) => { tick(); setUndo({ says: `${row ? "سجّلت" : "أعدته"}: ${x.name}`, draft, atOnce }); const next = { ...draft }; if (row) next[x.product_id] = row; else delete next[x.product_id]; onDraft(next, atOnce.filter((id) => id !== x.product_id)); };
  const match = (x: TransferItem) => put(x, says(x).done ? undefined : { received: String(x.remaining) });
  const onCode = async (code: string): Promise<ScanOutcome> => {
    const page = await api.stockPage({ barcode: code }, 0), id = page?.rows[0]?.product_id ?? page?.match?.id, name = page?.rows[0]?.name ?? page?.match?.name;
    const found = items.find((x) => x.product_id === id) ?? (name ? items.find((x) => x.name === name) : undefined);
    if (found) { scan(false); openOne(found); return { kind: "close" }; }
    return name ? { kind: "missing", title: `ليس في ${nameOf(transfer)}`, detail: `${name}. إن وصلك معها فأبلغ الإدارة.` } : { kind: "missing", title: "لا صنف بهذا الباركود", detail: "تأكد من الرقم، أو ابحث عن الصنف باسمه." };
  };
  const row = ({ item: x }: { item: TransferItem }) => {
    const line = says(x), whole = line.done && !line.differs && !line.later, before = x.remaining === 0;
    const bits = [line.damaged > 0 && { text: `تالف ${line.damaged}`, tone: "warn" as const, strong: true }, line.missing > 0 && { text: `ناقص ${line.missing}`, tone: "warn" as const, strong: true }, line.excess > 0 && { text: `زائد ${line.excess}`, tone: "warn" as const, strong: true }, line.done && line.later > 0 && `${pieces(line.later)} لم تصل بعد`, before && !line.done && "استلمته في دفعة سابقة", whole && (atOnce.includes(x.product_id) ? "طوبق مع الباقي دفعة واحدة" : "وصل كاملاً")].filter(Boolean) as React.ComponentProps<typeof GoodsRow>["bits"];
    return (
      <GoodsRow testID={"receive-edit-" + x.product_id} title={x.name} label={`تعديل ${x.name}`} hint="يسجّل التالف والناقص والزائد" onPress={() => openOne(x)} disabled={readonly} bits={bits}
        block={{ image: pictureById(x.product_id, x.name), figure: line.done ? line.good : before ? x.received : x.remaining, note: line.done && line.good !== x.remaining ? `من ${x.remaining}` : undefined, times: !line.done || line.good === x.remaining, tone: line.differs ? "low" : "ok" }}
        end={before ? undefined : (
          <Squeeze testID={"receive-match-" + x.product_id} accessibilityRole="checkbox" accessibilityState={{ checked: line.done, disabled: readonly }} aria-checked={line.done} accessibilityLabel={`${line.done ? "مسح كمية" : "مطابقة"} ${x.name}، ${piecesOf(x.remaining)}`} disabled={readonly} onPress={() => match(x)} face={[{ width: 56, height: 52, alignItems: "center", justifyContent: "center" }]}><Mark kind="check" on={line.done} /></Squeeze>
        )} />
    );
  };
  const head = (
    <View>
      {!finding && tab === "left" && sums.matched === 0 && !!parts.left.length && <L size={14} color={c.muted} style={{ paddingBottom: 4 }}>عُدّ كل صنف، وعلّم ما وصل كاملاً سليماً. ما اختلف المس اسمه.</L>}
      {!shown.length && <Empty icon={finding ? "search" : tab === "left" ? "checkc" : tab === "gap" ? "check" : "box"} title={finding ? "لا صنف مطابق" : tab === "left" ? "انتهيت من عدّ الأصناف" : tab === "gap" ? "لا فروق" : "لا صنف مطابق بعد"} detail={finding ? "جرّب كلمة واحدة من الاسم." : tab === "left" ? "راجع الاستلام ثم أكّده." : tab === "gap" ? "يظهر هنا كل صنف فيه تالف أو ناقص أو زائد، أو بقي منه في الطريق." : "علّم ما وصل كاملاً فيظهر هنا."} />}
    </View>
  );
  const changed = sums.good + sums.damaged + sums.missing + sums.excess > 0;
  return (
    <>
      <PaperPage title={nameOf(transfer)} sub={finding ? undefined : unbroken(`خرجت إليك ${when(transfer.dispatched_at)}`)} testID="transfer-receive"
        back={finding ? () => { find(false); search(""); } : undefined} backLabel={finding ? "أغلق البحث" : undefined}
        middle={finding ? <SearchField autoFocus value={q} onChange={search} label="البحث في المناقلة" placeholder="الصنف أو ترتيبه" /> : undefined}
        tools={finding ? undefined : [<PageTool key="find" icon="search" label="ابحث في المناقلة" onPress={() => find(true)} />, <PageTool key="scan" icon="scan" label="امسح صنفاً من المناقلة" disabled={readonly} onPress={() => scan(true)} />]}
        fixed={finding ? undefined : (
          <View style={{ gap: 10 }}>
            <View accessible accessibilityLiveRegion="polite" style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <L weight={700} style={{ flexShrink: 1 }}>{sums.matched ? `طابقت ${sums.matched} من ${kindsIn(sums.of)}` : `${kinds(sums.of)}، ${pieces(total)}`}</L><L size={14} color={c.muted}>{sums.matched ? (sums.left ? `بقيت ${pieces(sums.left)}` : "لم يبق شيء") : "علّم ما وصل"}</L>
            </View>
            <Progress value={sums.matched / Math.max(1, sums.of)} label={`طابقت ${sums.matched} من ${kindsIn(sums.of)}`} />
            <Strip inset={0} label="أصناف المناقلة" value={tab} onChange={setTab} items={TABS.map(([key, label]) => ({ key, label, count: parts[key].length || undefined }))} />
          </View>
        )}
        foot={(
          <>
            {!!undo && !readonly && <View accessibilityLiveRegion="polite" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}><L size={14} color={c.muted} numberOfLines={2} style={{ flex: 1 }}>{undo.says}</L><LeafButton kind="text" size="small" icon="undo" label="تراجع" onPress={() => { onDraft(undo.draft, undo.atOnce); setUndo(null); }} /></View>}
            {readonly && <Note icon="info">أعد الاتصال لتثبيت الاستلام.</Note>}
            <LeafButton testID="receive-review" icon={changed ? "check" : undefined} soft={!changed} disabled={readonly} label={!changed ? "طابق صنفاً واحداً على الأقل" : sums.good ? `راجع الاستلام: ${piecesOf(sums.good)} سليمة` : "راجع الاستلام"} onPress={() => { if (changed) onReview(); else { setTab("left"); list.current?.scrollToOffset({ offset: 0, animated: true }); } }} />
          </>
        )}>
        <PageRows<TransferItem> listRef={list} data={shown} keyExtractor={(x) => x.product_id} renderItem={row} extraData={draft} initialNumToRender={12} windowSize={9} ListHeaderComponent={head} ListFooterComponent={finding ? undefined : (
          <View style={{ paddingTop: 10 }}>
            {tab === "left" && parts.left.length > 1 && !readonly && <LeafButton testID="receive-all" kind="text" label="عددت الباقي كله دفعة واحدة" name={sums.matched ? "مطابقة الباقي" : "مطابقة الكل"} onPress={() => askAll(true)} />}
            <Rows><Row testID="transfer-about" icon="info" title="تفاصيل المناقلة" note={[`من ${transfer.source_name}`, transfer.shipping_reference && `مرجع الشحن ${transfer.shipping_reference}`].filter(Boolean).join("، ")} onPress={onAbout} /></Rows>
          </View>
        )} />
      </PaperPage>
      {scanning && <BarcodeScanner title="ابحث في المناقلة" onCode={onCode} onClose={() => scan(false)} />}
      {all && (
        <Win title="هل عددت الباقي بنفسك؟" detail={`${kinds(parts.left.length)}، ${pieces(parts.left.reduce((n, x) => n + x.remaining, 0))}`} onClose={() => askAll(false)} footer={<><LeafButton testID="receive-all-yes" icon="check" label="نعم، عددتها ووجدتها سليمة" onPress={() => { const next = matchRest(items, draft); onDraft(next.draft, [...atOnce, ...next.ids]); setUndo({ says: `طابقت ${kindsOf(next.ids.length)} دفعة واحدة`, draft, atOnce }); askAll(false); tick(); }} /><LeafButton kind="second" label="لا، أطابق صنفاً صنفاً" onPress={() => askAll(false)} /></>}>
          <L>ستُسجَّل كلها سليمة، وتذكر المراجعة أنك طابقتها دفعة واحدة. وتستطيع التراجع عن أي صنف منها.</L>
          <Ground>{parts.left.map((x) => <GoodsRow key={x.product_id} tight title={x.name} block={{ image: pictureById(x.product_id, x.name), figure: x.remaining, times: true }} />)}</Ground>
        </Win>
      )}
      {one && <LineWindow item={one} row={draft[one.product_id]} readonly={readonly} onClose={() => openOne(null)} onSave={(next) => { put(one, next); openOne(null); }} />}
    </>
  );
}

const CHANGES: [ReceiptChange, string, string][] = [["damaged", "تالفة", "وصلت ولا تصلح للبيع"], ["missing", "ناقصة", "مكتوبة ولم تجدها"], ["later", "لم تصل بعد", "تبقى في الطريق لدفعة لاحقة"], ["excess", "زائدة", "أكثر من المرسل"]];
function LineWindow({ item, row, readonly, onSave, onClose }: { item: TransferItem; row?: ReceiptDraft[string]; readonly: boolean; onSave: (row: ReceiptDraft[string]) => void; onClose: () => void }) {
  const c = useLeaf(), [mine, set] = useState<ReceiptDraft[string]>(() => row ?? (item.remaining ? { received: String(item.remaining) } : {})), line = lineOf(item, mine), left = item.remaining === 0, nothing = !line.done;
  return (
    <Win title={unbroken(item.name)} detail={left ? "استلمته في دفعة سابقة" : `المرسل إليك ${pieces(item.remaining)}`} onClose={onClose} footer={(
      <LeafButton testID="receive-line-save" icon="check" disabled={readonly || (nothing && !left)} label={nothing ? (left ? "لا شيء زائد" : "سجّل ما وصلك") : line.differs || line.later ? (line.good ? `سجّل ${piecesOf(line.good)} سليمة` : "سجّل ما اختلف") : `كلها سليمة: ${pieces(line.good)}`} onPress={() => onSave(mine)} />
    )}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14 }}>
        <GoodsBlock size="large" image={pictureById(item.product_id, item.name)} figure={line.good} note="سليمة" tone={line.differs ? "low" : "ok"} />
        <View accessibilityLiveRegion="polite" style={{ flex: 1, minWidth: 0 }}><L weight={700}>{left ? "سجّل ما زاد فقط" : line.differs || line.later ? `${pieces(line.good)} سليمة` : "وصلت كلها سليمة"}</L><L size={14} color={c.muted}>{line.later > 0 && line.done ? `${pieces(line.later)} تبقى في الطريق` : "سجّل هنا ما يختلف فقط"}</L></View>
      </View>
      <Ground style={{ gap: 14, paddingVertical: 14, paddingRight: 16, paddingLeft: 10 }}>
        {CHANGES.filter(([key]) => !left || key === "excess").map(([key, label, help]) => (
          <View key={key} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0 }}><L weight={700}>{label}</L><L size={13} color={c.muted}>{help}</L></View>
            <GoodsCount wide testID={`receive-${key}-${item.product_id}`} name={`${label} من ${item.name}`} value={line.done || key === "excess" ? line[key] : 0} disabled={readonly} max={key === "excess" ? 2147483647 : line[key] + line.good} onChange={(n) => set(shiftReceipt(item, mine, key, n))} />
          </View>
        ))}
      </Ground>
      {(line.damaged > 0 || line.missing > 0 || line.excess > 0) && <L size={14} color={c.muted}>تكتب السبب في المراجعة، قبل التأكيد.</L>}
    </Win>
  );
}

type Send = { is: "idle" | "saving" | "checking" } | { is: "refused" | "unknown"; why: string };
function Review({ transfer, draft, atOnce, note, readonly, busyRef, onNote, onDraft, onBack, onSaved }: {
  transfer: TransferDetails; draft: ReceiptDraft; atOnce: string[]; note: string; readonly: boolean; busyRef: React.RefObject<boolean>; onNote: (note: string) => void; onDraft: (draft: ReceiptDraft) => void; onBack: () => void; onSaved: (next: TransferDetails | undefined, sound: number) => void;
}) {
  const c = useLeaf(), { prefs } = useContext(UiContext), [op, set] = useState<Send>({ is: "idle" }), [missing, miss] = useState(false), [one, openOne] = useState<TransferItem | null>(null), last = useRef<{ json: string; id: string } | null>(null), field = useRef<React.ComponentRef<typeof TextInput>>(null);
  const items = transfer.items.filter((x) => x.shipped > 0), sums = receiptSums(items, draft), differs = items.filter((x) => lineOf(x, draft[x.product_id]).differs), locked = op.is === "saving" || op.is === "checking";
  const check = async () => {
    if (busyRef.current) return;
    busyRef.current = true; set({ is: "checking" });
    try {
      const now = await api.stockTransfer(transfer.id);
      busyRef.current = false;
      if (now.revision > transfer.revision) onSaved(now, sums.good);
      else set({ is: "refused", why: "لم يصل الاستلام إلى الخادم، ولم يتغيّر مخزونك. أكّده مرة أخرى." });
    } catch { busyRef.current = false; set({ is: "unknown", why: "لا نعرف بعد هل حُفظ الاستلام. لا يُحسب مرتين إن أعدته، لكن تحقّق أولاً." }); }
  };
  const submit = async () => {
    if (busyRef.current || readonly) return;
    let lost = false;
    busyRef.current = true; set({ is: "saving" });
    try {
      const payload = receiptPayload(transfer.items, draft, note), json = JSON.stringify(payload);
      if (last.current?.json !== json) last.current = { json, id: randomUUID() };
      await api.receiveStockTransfer(transfer.id, last.current.id, transfer.revision, payload);
      busyRef.current = false;
      onSaved(undefined, sums.good);
      return;
    } catch (e) { busyRef.current = false; if (e instanceof NetworkError) lost = true; else set({ is: "refused", why: said(e) }); }
    if (lost) await check();
  };
  const needsWhy = differs.length > 0 && !note.trim();
  return (
    <>
      <LeafPage ground testID="transfer-review" title={nameOf(transfer)} sub="راجع قبل أن تثبّت الاستلام"
        lead={<LeafSay top={<Road from={{ name: "الشركة", does: "أرسلت" }} to={{ name: "مخزونك", does: "تدخل" }} />} label="يدخل مخزونك عند التأكيد" figure={sums.good.toLocaleString("en-US")} unit="قطعة سليمة" />}
        foot={op.is === "unknown" ? <><LeafButton testID="receive-check" icon="refresh" label="تحقّق من النتيجة" onPress={() => void check()} /><LeafButton kind="text" label="ارجع إلى المطابقة" onPress={onBack} /></> : <>
          {readonly && <Note icon="info">أعد الاتصال لتثبيت الاستلام.</Note>}
          <HoldToConfirm prefs={prefs} pending={locked} disabled={readonly || needsWhy} onConfirm={() => void submit()} onWhy={needsWhy ? () => { miss(true); field.current?.focus(); } : undefined} action="تأكيد الاستلام" label={`أكّد استلام ${piecesOf(sums.good)} سليمة`} pendingLabel={op.is === "checking" ? "نتحقق من النتيجة" : "يُثبَّت الاستلام"} testID="transfer-receive-hold" />
          <LeafButton testID="receive-adjust" kind="text" label="ارجع إلى المطابقة" disabled={locked} onPress={onBack} />
        </>}>
        <View style={{ gap: 14 }}>
          {(op.is === "refused" || op.is === "unknown") && <Note testID="receive-error" alert icon={op.is === "unknown" ? "hourglass" : "unavailable"} tone={op.is === "unknown" ? "warn" : "bad"} title={op.is === "unknown" ? "لم يصل جواب الخادم" : "لم يُثبَّت الاستلام"}>{op.why}</Note>}
          <Bill facts={[
            { label: "المرسل إليك", value: pieces(sums.sent), words: true },
            sums.damaged > 0 && { label: "تالفة، لا تدخل مخزونك", value: String(sums.damaged), color: c.warn },
            sums.missing > 0 && { label: "ناقصة، لا تدخل مخزونك", value: String(sums.missing), color: c.warn },
            sums.left > 0 && { label: "لم تصل بعد، تبقى في الطريق", value: String(sums.left) },
            sums.excess > 0 && { label: "زائدة عن المرسل", value: String(sums.excess), color: c.warn },
            { label: "سليمة تدخل مخزونك", value: String(sums.good), total: true },
          ]} />
          {differs.length > 0 && (
            <View>
              <Section title="الفرق وسببه" />
              <Ground>{differs.map((x) => { const line = lineOf(x, draft[x.product_id]); return <GoodsRow key={x.product_id} title={x.name} label={`عدّل ${x.name}`} disabled={locked} onPress={() => openOne(x)} block={{ image: pictureById(x.product_id, x.name), figure: line.good, note: `من ${x.remaining}`, noted: true, tone: "low" }} bits={([line.damaged > 0 && { text: `تالف ${line.damaged}`, tone: "warn", strong: true }, line.missing > 0 && { text: `ناقص ${line.missing}`, tone: "warn", strong: true }, line.excess > 0 && { text: `زائد ${line.excess}`, tone: "warn", strong: true }] as React.ComponentProps<typeof GoodsRow>["bits"])} end={<L weight={700} color={c.primary}>عدّل</L>} />; })}</Ground>
            </View>
          )}
          <Field ref={field} testID="receive-note" name="سبب الفرق أو ملاحظة الاستلام" label={differs.length ? "ما سبب الفرق؟" : "ملاحظة"} optional={!differs.length} multiline maxLength={500} value={note} editable={!locked && op.is !== "unknown"} error={missing && needsWhy ? "اكتب السبب لتؤكد الاستلام: مثلاً «عبوة مكسورة»" : undefined} onChangeText={(text) => { onNote(text); if (op.is === "refused") set({ is: "idle" }); }} />
          {atOnce.length > 0 && <Note testID="receive-at-once" icon="info" tone="warn" title={`طابقت ${kindsOf(atOnce.length)} دفعة واحدة`}>إن لم تكن متأكداً فارجع وعدّها صنفاً صنفاً.</Note>}
          <L size={14} color={c.muted}>السليم وحده يدخل مخزونك. التالف والناقص يبقيان عند الإدارة حتى تسوّيهما.</L>
        </View>
      </LeafPage>
      {one && <LineWindow item={one} row={draft[one.product_id]} readonly={readonly} onClose={() => openOne(null)} onSave={(next) => { onDraft({ ...draft, [one.product_id]: next }); openOne(null); }} />}
    </>
  );
}

/** What it brought: right after he received it, or any time later. */
function Received({ transfer, came, readonly, onMore, onAbout }: { transfer: TransferDetails; came: number | null; readonly: boolean; onMore: () => void; onAbout: () => void }) {
  const [listed, showItems] = useState(false), items = transfer.items.filter((x) => x.shipped > 0), open = items.filter((x) => x.damaged || x.missing || x.excess), left = items.reduce((n, x) => n + x.remaining, 0), settle = open.reduce((n, x) => n + x.damaged + x.missing + x.excess, 0), total = items.reduce((n, x) => n + x.received, 0);
  const word = came != null ? (came ? `دخلت ${piecesOf(came)} إلى مخزونك` : "سُجّل ما اختلف") : settle ? `${pieces(settle)} عند الإدارة للتسوية` : left ? `بقيت ${pieces(left)} في الطريق` : "استلمتها كاملة";
  const last = transferStory(transfer.events).find((x) => x.action === "receive");
  return (
    <>
      <LeafPage ground testID="transfer-result" tone={settle ? "wait" : "done"} title={nameOf(transfer)}
        lead={<LeafSay word={word} sentence={came === total && last ? `ثُبّت الاستلام ${when(last.date).replace("، ", " ")}.` : `دخل مخزونك منها ${pieces(total)}${last ? `،\n${when(last.date).replace("، ", " ")}` : ""}.`} />}
        foot={left ? <LeafButton testID="transfer-receive-open" icon="check" disabled={readonly} label={`أكمل الاستلام: بقيت ${pieces(left)}`} onPress={onMore} /> : undefined}>
        <View>
          {open.map((x) => <GoodsRow key={x.product_id} title={x.name} block={{ image: pictureById(x.product_id, x.name), figure: x.damaged + x.missing + x.excess, tone: "low" }} bits={([x.damaged > 0 && { text: `تالف ${x.damaged}`, tone: "warn", strong: true }, x.missing > 0 && { text: `ناقص ${x.missing}`, tone: "warn", strong: true }, x.excess > 0 && { text: `زائد ${x.excess}`, tone: "warn", strong: true }, "القرار فيها للإدارة"] as React.ComponentProps<typeof GoodsRow>["bits"])} />)}
          <Section first={!open.length} title="ما استلمته" end={<LeafButton kind="text" size="small" label={`اعرض ${kindsOf(items.length)}`} onPress={() => showItems(true)} />} />
          <Story transfer={transfer} />
          <View style={{ marginTop: 8 }}><Rows><Row icon="info" title="تفاصيل المناقلة" note={transfer.shipping_reference ? `مرجع الشحن ${transfer.shipping_reference}` : `من ${transfer.source_name}`} onPress={onAbout} /></Rows></View>
        </View>
      </LeafPage>
      {listed && (
        <Win title="ما استلمته" detail={`${nameOf(transfer)}، ${pieces(total)}`} onClose={() => showItems(false)}>
          <View>{items.map((x) => <GoodsRow key={x.product_id} tight title={x.name} block={{ image: pictureById(x.product_id, x.name), figure: x.received, times: true, tone: x.damaged || x.missing || x.excess ? "low" : "ok" }}
            bits={[x.remaining > 0 && `في الطريق ${x.remaining}`, x.damaged > 0 && `تالف ${x.damaged}`, x.missing > 0 && `ناقص ${x.missing}`, x.excess > 0 && `زائد ${x.excess}`, x.returned > 0 && `معاد ${x.returned}`, x.written_off > 0 && `مشطوب ${x.written_off}`].filter(Boolean) as string[]} />)}</View>
        </Win>
      )}
    </>
  );
}
const Story = ({ transfer }: { transfer: TransferDetails }) => (
  <Happenings items={[...transferStory(transfer.events).map((x) => ({ key: String(x.revision), title: x.action === "receive" ? "إيصال استلام" : "تسوية فرق", note: `${when(x.date)}، ${x.actor}`, more: x.payload.note || undefined })),
    { key: "sent", title: `خرجت من ${transfer.source_name}`, note: `${when(transfer.dispatched_at)}، ${transfer.dispatched_by}` }]} />
);
function AboutTransfer({ transfer, onClose }: { transfer: TransferDetails; onClose: () => void }) {
  return (
    <Win title="تفاصيل المناقلة" detail={nameOf(transfer)} onClose={onClose}>
      <Facts items={[{ label: "من", value: transfer.source_name, words: true }, { label: "إلى", value: transfer.destination_name, words: true }, !!transfer.shipping_reference && { label: "مرجع الشحن", value: transfer.shipping_reference, words: true }]} />
      {!!transfer.note && <Note icon="note" title="ملاحظة المرسل">{transfer.note}</Note>}
      <Story transfer={transfer} />
    </Win>
  );
}
