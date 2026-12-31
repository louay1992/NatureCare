// «المناقلات» with the other captains: goods, money of the custody and requests for goods in one list, told from his side. What waits for him
// stands first, then what stands with others, then what is over. Each operation is a page of its own, in from the side; the list stays under it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Chip, L, LeafButton, LeafIcon, PageScroll, PageTool, PaperPage, Row, Rows, SearchField, Segments, SkeletonBlock, Strip, useLeaf, useToast } from "@naturecare/ui";
import { api } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { money } from "../domain/model";
import { piecesOf } from "../domain/goods";
import { damascusDay } from "../domain/operations34";
import { filtersButtonLabel, peerPeriodOf, type PeerPeriodChoice } from "../domain/filter-chips";
import { peerPeriod, peerRepeatDraft, type PeerContext, type PeerDetails, type PeerFilters, type PeerKind, type PeerTransfer, type StockRequestDetails, type StockRequestRow } from "../domain/peer-transfers";
import { clearDeal, dealAsk, dealChips, dealKinds, dealSays, dealStates, dealTitle, draftSays, everyDeal, firstName, knownDeals, segmentFor, splitDeals, toName, waitsOnMe, type Deal, type DealFilters, type Segment, type Wanted } from "../domain/peers";
import { dealSaid } from "./dealParts";
import { ChipLine, LinesSkeleton, NotLoaded, NotMore, Part, Swap, useDrawn, useTick } from "./goodsParts";
import { InnerPage, Win } from "./InnerPage";
import { PeerComposer } from "./PeerCompose";
import { PeerDetail } from "./PeerDetail";
import { PeerStage } from "./PeerMotion";
import { RequestComposer, RequestPage } from "./PeerStockRequests";
import { Empty } from "./primitives";
import { usePeerDrafts } from "./usePeerDrafts";

type Lists = { transfers: PeerTransfer[]; requests: StockRequestRow[]; more: { transfers?: boolean; requests?: boolean }; /** The requests did not come, though the rest did. */ miss?: string };
const NONE: Lists = { transfers: [], requests: [], more: {} };
const fresh = <T extends { id: string }>(old: readonly T[], next: readonly T[]) => [...old, ...next.filter((x) => !old.some((y) => y.id === x.id))];
/** One part of the page: what is open is read whole (it is what he works on), what is over comes by pages. */
async function readPart(f: DealFilters, part: "open" | "log", search: string, from?: Lists): Promise<Lists> {
  const ask = dealAsk(f, part, search), pages = part === "open" ? 4 : 1;
  const all = async <T extends { id: string }>(read: ((offset: number) => Promise<{ rows: T[]; total: number }>) | undefined, had: T[]) => {
    let rows = had, more = false;
    for (let i = 0; read && i < pages; i++) { const next = await read(rows.length); rows = fresh(rows, next.rows); more = next.rows.length > 0 && rows.length < next.total; if (!more) break; }
    return { rows, more };
  };
  const [transfers, requests] = await Promise.allSettled([
    // `open` is a state only the page's own filter knows: what waits and what differs together.
    all(ask.transfers && (!from || from.more.transfers) ? (offset) => api.peerPage(ask.transfers as PeerFilters, offset) : undefined, from?.transfers ?? []),
    all(ask.requests && (!from || from.more.requests) ? (offset) => api.peerStockRequestPage(ask.requests, offset) : undefined, from?.requests ?? []),
  ]);
  if (transfers.status === "rejected") throw transfers.reason;
  const asked = requests.status === "fulfilled" ? requests.value : { rows: from?.requests ?? [], more: !!from?.more.requests };
  return { transfers: transfers.value.rows, requests: asked.rows, more: { transfers: transfers.value.more, requests: asked.more }, ...(requests.status === "rejected" ? { miss: dealSaid(requests.reason) } : {}) };
}

type Inside = { at: "new"; kind: PeerKind; product?: Wanted; correction?: PeerDetails } | { at: "ask"; product?: Wanted } | { at: "deal"; id: string; given?: PeerDetails } | { at: "request"; id: string; given?: StockRequestDetails };
const placeOf = (x: Inside) => (x.at === "new" ? `new:${x.kind}:${x.correction?.id ?? ""}` : x.at === "ask" ? "ask" : `${x.at}:${x.id}`);

export function PeerTransfers({ captainId, ownerId, readonly, hidden, initialKind, initialId, initialRequestId, start, company, onHand, onCompany, onBack, onChanged }: {
  captainId: string; ownerId: string; readonly: boolean; hidden: boolean; initialKind?: PeerKind; initialId?: string; initialRequestId?: string;
  /** Straight to a new operation, with the product he came from. */ start?: { way: "give" | "ask"; product?: Wanted }; /** The transfers of the company are a page beside this one, and how many of them are on their way. */ company?: number; /** What stands with him of each product. */ onHand?: Record<string, number>; onCompany?: () => void; onBack: () => void; onChanged: () => void;
}) {
  const toast = useToast(), drafts = usePeerDrafts(ownerId), { deal: saved, ask: asked, ready, keepDeal, keepAsk } = drafts, [today] = useState(() => damascusDay());
  // Opened on one operation the list under it hides nothing; opened from money or goods it starts on that kind, and says so.
  const [filters, setFilters] = useState<DealFilters>(() => ({ ...everyDeal, kind: initialId || initialRequestId || start ? "all" : initialKind ?? "all" }));
  const [picked, pick] = useState<Segment>(), [search, setSearch] = useState(""), [query, setQuery] = useState(""), [open, setOpen] = useState<Lists>(), [log, setLog] = useState<Lists>(), [reading, setReading] = useState<"" | "all" | "more">(""), [error, setError] = useState("");
  const [context, setContext] = useState<PeerContext>(), [window, show] = useState<"" | "new" | "filter">(""), [inside, setInside] = useState<Inside>(), [clash, setClash] = useState<{ then: () => void } | null>(null), [busy, setBusy] = useState(false);
  const reads = useRef(0), active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => { const timer = setTimeout(() => setQuery(search.trim()), 260); return () => clearTimeout(timer); }, [search]);

  const deals = useMemo(() => splitDeals(knownDeals((open ?? NONE).transfers, (open ?? NONE).requests, {})), [open]);
  const now: Segment = picked ?? (deals.me.length || !deals.sent.length ? "me" : "sent"), logging = now === "log";
  const load = useCallback(async () => {
    const read = ++reads.current;
    if (readonly) return;
    setReading("all"); setError("");
    try {
      const [nextOpen, nextLog] = await Promise.all([readPart(filters, "open", query), logging ? readPart(filters, "log", query) : undefined]);
      if (active.current && read === reads.current) { setOpen(nextOpen); setLog(nextLog); }
    } catch (e) { if (active.current && read === reads.current) setError(dealSaid(e)); }
    finally { if (active.current && read === reads.current) setReading(""); }
  }, [readonly, filters, query, logging]);
  const stamp = useLiveRevision("transfers", !readonly);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load, stamp]);
  async function older() {
    if (!log || reading) return;
    const read = ++reads.current;
    setReading("more"); setError("");
    try { const next = await readPart(filters, "log", query, log); if (active.current && read === reads.current) setLog(next); }
    catch (e) { if (active.current && read === reads.current) setError(dealSaid(e)); }
    finally { if (active.current && read === reads.current) setReading(""); }
  }
  // His colleagues and what he may move: for the windows, and to say whom a draft is for.
  const wants = !readonly && !context && (!!window || !!saved?.draft.receiverId || !!filters.captain_id);
  useEffect(() => {
    if (!wants) return;
    let live = true;
    api.peerContext("cash").then((x) => { if (live) setContext(x); }).catch(() => { /* The windows say what they can without it. */ });
    return () => { live = false; };
  }, [wants]);
  const people = useMemo(() => {
    const all = new Map<string, string>((context?.captains ?? []).map((x) => [x.id, x.name]));
    for (const x of [...(open?.transfers ?? []), ...(log?.transfers ?? [])]) { const [id, name] = x.is_sender ? [x.receiver_id, x.receiver_name] : [x.sender_id, x.sender_name]; if (!all.has(id)) all.set(id, name); }
    for (const x of [...(open?.requests ?? []), ...(log?.requests ?? [])]) { const [id, name] = x.me_role === "provider" ? [x.requester_id, x.requester_name] : [x.provider_id, x.provider_name]; if (!all.has(id)) all.set(id, name); }
    return Array.from(all, ([id, name]) => ({ id, name }));
  }, [context, open, log]);

  const begin = useCallback((kind: PeerKind, product?: Wanted) => {
    if (!ready || readonly) return;
    const go = () => setInside({ at: "new", kind, product });
    // One place keeps one draft: an operation of the other kind, or one sent without an answer, is settled first.
    if (saved && (saved.pending || saved.draft.kind !== kind)) setClash({ then: go }); else go();
  }, [ready, readonly, saved]);
  // Where he came to: one operation, one request, or a new one. Each only once, though the props stay.
  const came = useRef("");
  useEffect(() => {
    if (!ready) return;
    const at = initialId ? `deal:${initialId}` : initialRequestId ? `request:${initialRequestId}` : start ? `start:${start.way}:${start.product?.id ?? ""}` : "";
    if (!at || came.current === at) return;
    came.current = at;
    queueMicrotask(() => {
      if (!active.current) return;
      if (initialId) setInside({ at: "deal", id: initialId });
      else if (initialRequestId) setInside({ at: "request", id: initialRequestId });
      else if (start?.way === "ask") setInside({ at: "ask", product: start.product });
      else if (start) begin("stock", start.product);
    });
  }, [ready, initialId, initialRequestId, start, begin]);

  const changed = () => { void load(); onChanged(); }, m = (n: number, currency = "ل.س") => (hidden ? "••••" : money(n, currency));
  const chips = dealChips(filters, people, today), filter = (next: DealFilters) => { setFilters(next); pick((was) => segmentFor(next.status, was)); };
  const what = (d: Deal) => (d.kind === "cash" ? m(d.amount, d.currency) : piecesOf(d.units));
  const line = (d: Deal) => {
    const title = dealTitle(d, what(d)), note = dealSays(d, today);
    return <Row key={`${d.kind}:${d.id}`} testID={d.kind === "ask" ? `peer-stock-request-row-${d.id}` : `peer-row-${d.id}`} icon={d.kind === "cash" ? "handcash" : d.kind === "ask" ? "inbound" : "swap"} tone={waitsOnMe(d) ? "warn" : d.state === "wait" || d.state === "diff" ? "info" : d.state === "off" ? "bad" : undefined}
      title={title} note={note} label={`${title}، ${note}`} disabled={readonly} onPress={() => setInside(d.kind === "ask" ? { at: "request", id: d.id } : { at: "deal", id: d.id })} />;
  };
  const rows = logging ? knownDeals((log ?? NONE).transfers, (log ?? NONE).requests, (log ?? NONE).more) : now === "me" ? deals.me : deals.sent, part = logging ? log : open, narrowed = chips.length > 0 || !!query;
  const refresh = useDrawn(readonly ? undefined : { refreshing: reading === "all" && !!open, onRefresh: () => void load() });
  const drop = <T,>(keep: (value: T | null) => Promise<void>, was: T) => { void keep(null).then(() => toast.show({ title: "حُذفت المسودة", meaning: "done", action: { label: "تراجع", onPress: () => void keep(was).catch(() => {}) } })).catch((e) => toast.show({ title: "تعذّر حذف المسودة", message: dealSaid(e), meaning: "problem" })); };
  return (
    <>
      <PaperPage title="المناقلات" titleTestID="page-title" testID="peer-transfers-screen" back={onBack} refresh={refresh}
        tools={readonly ? undefined : <PageTool testID="peer-open-filters" icon="sliders" label={filtersButtonLabel(chips.length, "تصفية العمليات")} count={chips.length || undefined} onPress={() => show("filter")} />}
        strip={onCompany ? <Strip label="المناقلات" value="peers" onChange={(key) => { if (key === "company") onCompany(); }} items={[{ key: "company", label: "من الشركة", count: company || undefined }, { key: "peers", label: "مع الكباتن", count: deals.me.length || undefined }]} /> : undefined}
        foot={<LeafButton testID="peer-new" icon="plus" disabled={readonly || !ready} label="عملية جديدة مع كابتن" onPress={() => show("new")} />}>
        <PageScroll>
          {(!!saved || !!asked) && <View style={{ paddingBottom: 10 }}>
            {!!saved && <Draft testID="peer-resume-draft" sent={!!saved.pending} title={saved.draft.kind === "cash" ? "تحويل نقدي لم ترسله" : "مناقلة لم ترسلها"} note={draftSays(saved.draft, people.find((x) => x.id === saved.draft.receiverId)?.name, (n) => m(n, context?.currency))} onOpen={() => setInside({ at: "new", kind: saved.draft.kind })} onDrop={() => drop(keepDeal, saved)} />}
            {!!asked && <Draft testID="peer-resume-request" sent={!!asked.pending} title="طلب بضاعة لم ترسله" note={draftSays(asked.draft, asked.provider, String)} onOpen={() => setInside({ at: "ask" })} onDrop={() => drop(keepAsk, asked)} />}
          </View>}
          {readonly ? <Empty icon="unavailable" title="العمليات تحتاج اتصالاً" detail="لا يُؤكَّد استلام ولا يُرسل شيء دون اتصال. مسوداتك محفوظة على هذا الجهاز." /> : <>
            <Segments label="العمليات" value={now} onChange={(key) => pick(key)} items={[{ key: "me", label: "بانتظارك", count: deals.me.length || undefined, testID: "peer-part-me" }, { key: "sent", label: "عند غيرك", count: deals.sent.length || undefined, testID: "peer-part-sent" }, { key: "log", label: "انتهت", testID: "peer-part-log" }]} />
            {(logging || !!search) && <View style={{ paddingTop: 12 }}><SearchField value={search} onChange={setSearch} label="ابحث في العمليات" placeholder="رقم العملية أو اسم الكابتن" /></View>}
            {!!chips.length && <View style={{ paddingTop: 12 }}><ChipLine testID="peer-active-filters" label="ما تصفّي به القائمة">{chips.map((x) => <Chip key={x.key} on icon="x" label={x.label} name={`أزل التصفية: ${x.label}`} onPress={() => filter(clearDeal(filters, x.key))} />)}</ChipLine></View>}
            <Swap identity={now} style={{ paddingTop: 10 }}>
              {!part && (error ? <NotLoaded testID="peer-error" what="العمليات" why={error} onRetry={() => void load()} /> : <LinesSkeleton testID="peer-waiting" count={5} label="نحمّل عملياتك" />)}
              {!!part && !!error && <NotMore why={error} onRetry={() => void load()} />}
              {!!part && !!rows.length && <Rows testID="peer-rows" label={now === "me" ? "بانتظارك" : now === "sent" ? "عند غيرك" : "انتهت"}>{rows.map(line)}</Rows>}
              {!!part?.miss && <NotMore why={`تعذّر تحميل طلبات البضاعة. ${part.miss}`} onRetry={() => void load()} />}
              {!!part && !rows.length && !error && !part.miss && (narrowed ? <Empty icon="search" title="لا عمليات مطابقة"><LeafButton kind="second" size="small" label="أزل التصفية" onPress={() => { setSearch(""); setQuery(""); filter(everyDeal); }} /></Empty>
                : now === "me" ? <Empty icon="checkc" title="لا شيء ينتظرك" detail="ما يرسله إليك زملاؤك من نقد أو بضاعة يظهر هنا قبل أن يدخل حسابك." /> : <Empty icon="swap" title={now === "sent" ? "لا شيء بانتظار زملائك" : "لا عمليات منتهية بعد"} />)}
              {logging && !!log && (log.more.transfers || log.more.requests) && (reading === "more" ? <LinesSkeleton count={2} label="نحمّل عمليات أقدم" /> : <LeafButton testID="peer-older" kind="text" label="عمليات أقدم" onPress={() => void older()} />)}
            </Swap>
          </>}
        </PageScroll>
      </PaperPage>
      {window === "new" && <NewWindow context={context} hidden={hidden} onClose={() => show("")} onPick={(way) => { show(""); if (way === "ask") setInside({ at: "ask" }); else begin(way); }} />}
      {window === "filter" && <FilterWindow filters={filters} people={people} waiting={!context} today={today} onClose={() => show("")} onApply={(next) => { show(""); filter(next); }} />}
      {!!clash && !!saved && (
        <Win testID="peer-clash" title={saved.pending ? "إرسال لم تُعرف نتيجته" : "لديك مسودة لم ترسلها"} detail={draftSays(saved.draft, people.find((x) => x.id === saved.draft.receiverId)?.name, (n) => m(n, context?.currency))} onClose={() => setClash(null)} footer={<>
          <LeafButton testID="peer-clash-open" label={saved.pending ? "افتحه وتحقّق" : "أكمل المسودة"} onPress={() => { setClash(null); setInside({ at: "new", kind: saved.draft.kind }); }} />
          {!saved.pending && <LeafButton testID="peer-clash-drop" kind="dangerQuiet" label="احذفها وابدأ الجديدة" onPress={() => { const { then } = clash; void keepDeal(null).then(() => { if (active.current) { setClash(null); then(); } }).catch((e) => toast.show({ title: "تعذّر حذف المسودة", message: dealSaid(e), meaning: "problem" })); }} />}
        </>}><L>{saved.pending ? "تحقّق من نتيجته قبل أي إرسال جديد، حتى لا تُسجَّل العملية مرتين." : "تُحفظ مسودة واحدة لما تعطيه. أكملها، أو احذفها لتبدأ غيرها. لم يُحجز بها شيء."}</L></Win>
      )}
      {!!inside && (
        <InnerPage testID="peer-inner" label="رجوع إلى المناقلات" light={inside.at === "deal" || inside.at === "request"} onBack={() => busy || undefined} onClose={() => setInside(undefined)}>
          <PeerStage stageKey={placeOf(inside)} style={{ flex: 1 }} testID="peer-place">
            {inside.at === "new" ? <PeerComposer key={`${captainId}:${placeOf(inside)}`} owner={ownerId} kind={inside.kind} initial={inside.correction ? null : saved} product={inside.product} correction={inside.correction} hidden={hidden} readonly={readonly} persist={keepDeal} setBusy={setBusy}
              completed={(next) => { setInside({ at: "deal", id: next.id, given: next }); changed(); toast.show(inside.correction ? { title: "حُفظ التصحيح، وعادت إليه ليعدّ", meaning: "done" } : { title: `${next.kind === "cash" ? "حُجز" : "حُجزت"} ${toName(firstName(next.receiver_name))}`, message: "سجّل التسليم حين تعطيه بيدك", meaning: "done" }); }}
              reviewCurrent={(next) => { setInside({ at: "deal", id: next.id, given: next }); changed(); }} />
              : inside.at === "ask" ? <RequestComposer key={`${captainId}:ask`} owner={ownerId} initial={asked} product={inside.product} onHand={onHand} readonly={readonly} persist={keepAsk} setBusy={setBusy}
                completed={(next) => { setInside({ at: "request", id: next.id, given: next }); changed(); toast.show({ title: `وصل طلبك إلى ${firstName(next.provider_name)}`, meaning: "done" }); }} />
                : inside.at === "request" ? <RequestPage key={inside.id} id={inside.id} given={inside.given} readonly={readonly} setBusy={setBusy} onChanged={changed} onTransfer={(id) => setInside({ at: "deal", id })} />
                  : <PeerDetail key={inside.id} id={inside.id} given={inside.given} hidden={hidden} readonly={readonly} setBusy={setBusy} onChanged={changed}
                    // A correction waits in the draft's own place until its answer comes, so it never lands on an unsent draft.
                    onCorrect={(detail) => { const go = () => setInside({ at: "new", kind: detail.kind, correction: detail }); if (saved) setClash({ then: go }); else go(); }}
                    onRepeat={async (detail) => {
                      const go = async () => { await keepDeal({ schema: 1, owner: ownerId, draft: peerRepeatDraft(detail, randomUUID(), randomUUID()), repeat_source: detail.id }); if (active.current) setInside({ at: "new", kind: "stock" }); };
                      if (saved) setClash({ then: () => { void go().catch((e) => toast.show({ title: "تعذّر تجهيز المسودة", message: dealSaid(e), meaning: "problem" })); } }); else await go();
                    }} />}
          </PeerStage>
        </InnerPage>
      )}
    </>
  );
}

/** What he began and did not send. One sent without an answer is opened to be settled, never thrown away. */
function Draft({ testID, sent, title, note, onOpen, onDrop }: { testID: string; sent: boolean; title: string; note: string; onOpen: () => void; onDrop: () => void }) {
  const c = useLeaf();
  if (sent) return <Row testID={testID} icon="hourglass" tone="warn" title="إرسال لم تُعرف نتيجته" note="افتحه وتحقّق قبل أي إرسال جديد" onPress={onOpen} />;
  return (
    <View>
      <Row testID={testID} icon="edit" tone="warn" title={title} note={note} end={<View style={{ width: 44 }} />} chevron={false} onPress={onOpen} />
      <Pressable testID={testID + "-drop"} accessibilityRole="button" accessibilityLabel={`احذف: ${title}`} onPress={onDrop} style={({ pressed }) => ({ position: "absolute", left: -10, top: 0, bottom: 0, width: 50, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}><LeafIcon name="trash" size={20} color={c.muted} /></Pressable>
    </View>
  );
}

function NewWindow({ context, hidden, onPick, onClose }: { context?: PeerContext; hidden: boolean; onPick: (way: "stock" | "cash" | "ask") => void; onClose: () => void }) {
  return (
    <Win testID="peer-new-window" title="ماذا تريد مع زميلك؟" onClose={onClose}>
      <Rows>
        <Row testID="peer-new-stock" icon="swap" title="أعطيه منتجات" note="من المتاح عندك. تُحجز له حتى يعدّها" onPress={() => onPick("stock")} />
        <Row testID="peer-new-cash" icon="handcash" title="أعطيه من عهدتي النقدية" note={context && !hidden ? `المتاح للتحويل ${money(Number(context.cash.available), context.currency)}، دون أجرة` : "نقل عهدة، دون أجرة"} onPress={() => onPick("cash")} />
        <Row testID="peer-stock-request-new" icon="inbound" title="أطلب منه منتجات" note="يراجع المتاح عنده ثم يرسلها إليك" onPress={() => onPick("ask")} />
      </Rows>
    </Win>
  );
}

const PERIODS: [PeerPeriodChoice, string][] = [["all", "كل الوقت"], ["today", "اليوم"], ["week", "آخر 7 أيام"], ["month", "هذا الشهر"]];
function FilterWindow({ filters, people, waiting, today, onApply, onClose }: { filters: DealFilters; people: { id: string; name: string }[]; waiting: boolean; today: string; onApply: (next: DealFilters) => void; onClose: () => void }) {
  const [next, set] = useState(filters), tick = useTick(), change = (part: Partial<DealFilters>) => { tick(); set((old) => ({ ...old, ...part })); };
  // Dates applied on another day are none of the four; they stay as they are until he chooses.
  const period = peerPeriodOf(next, today), custom = period === "custom" ? dealChips({ ...everyDeal, from: next.from, to: next.to }, [], today)[0]?.label : undefined;
  const group = <K extends string>(label: string, items: [K, string][], on: K | undefined, choose: (key: K) => void) => (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>{items.map(([key, text]) => <Chip key={key} role="radio" label={text} on={on === key} onPress={() => choose(key)} />)}</View>
  );
  return (
    <Win testID="peer-filters" title="تصفية العمليات" onClose={onClose} footer={<>
      <LeafButton testID="peer-filters-apply" label="اعرض النتائج" onPress={() => onApply(next)} />
      <LeafButton kind="text" label="أزل التصفية" onPress={() => onApply(everyDeal)} />
    </>}>
      <View>
        <Part first title="النوع">{group("النوع", Object.entries(dealKinds) as [DealFilters["kind"], string][], next.kind, (kind) => change({ kind }))}</Part>
        <Part title="الحالة">{group("الحالة", Object.entries(dealStates) as [DealFilters["status"], string][], next.status, (status) => change({ status }))}</Part>
        <Part title="المدة">{group("المدة", [...PERIODS, ...(custom ? [["custom", custom] as [PeerPeriodChoice | "custom", string]] : [])] as [PeerPeriodChoice | "custom", string][], period, (key) => { if (key !== "custom") change({ from: undefined, to: undefined, ...peerPeriod(key, today) }); })}</Part>
        <Part title="الكابتن">{waiting && !people.length ? <SkeletonBlock width="70%" height={48} radius={18} /> : group("الكابتن", [["", "الكل"], ...people.map((x) => [x.id, x.name] as [string, string])], next.captain_id ?? "", (id) => change({ captain_id: id || undefined }))}</Part>
      </View>
    </Win>
  );
}
