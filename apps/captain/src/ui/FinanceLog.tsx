// «حركات العهدة» (the approved design, 29 December 2026): what his custody was and what it became, then every movement that did it, under its day.
// A kind and a direction are chosen in one window; the search looks through a year. The balance beside each movement is always of the whole log.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Chip, L, LeafButton, LeafIcon, MoneyRow, Note, PageScroll, PageTool, PaperPage, Section, SearchField, WordLink, useLeaf } from "@naturecare/ui";
import { api } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { countAr } from "../domain/arabic";
import { MOVES, logQuery, type Span } from "../domain/money-view";
import { ledgerKindChoices, shiftDay, type CustodyLog, type CustodyRow } from "../domain/operations34";
import type { PaymentRequestRow } from "../domain/payment-requests";
import type { PeerTransfer } from "../domain/peer-transfers";
import { Empty } from "./primitives";
import { useInnerBack } from "./InnerPages";
import { EntryReceipt, kindWords } from "./EntryReceipt";
import { HowWindow } from "./FinanceWindows";
import { PeriodChips, usePeriod } from "./Period";
import { Failure, FigureLoading, LinesLoading, MoneyWindow, MovementDays, signed, useSay, moment, hour } from "./MoneyKit";

const PAGE = 50;
const directions = [["in", "ما زاد العهدة"], ["out", "ما أنقصها"]] as const;
type Direction = "in" | "out" | null;

function Filters({ kinds, kind, direction, desc, onKind, onDirection, onDesc, onClear, onClose, words }: {
  kinds: [string, string][]; kind: string | null; direction: Direction; desc: boolean; words: string; onKind: (k: string | null) => void; onDirection: (d: Direction) => void; onDesc: (d: boolean) => void; onClear: () => void; onClose: () => void;
}) {
  const chips = { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 } as const;
  return (
    <MoneyWindow testID="ledger-filters" title="أظهر أي حركات؟" onClose={onClose} footer={<><LeafButton testID="ledger-filters-done" label="اعرض الحركات" onPress={onClose} />{!!(kind || direction) && <LeafButton label="اعرض كل الأنواع" kind="text" size="small" onPress={onClear} />}</>}>
      <View accessibilityRole="radiogroup" accessibilityLabel="اتجاه الحركة" style={chips}>{directions.map(([key, label]) => <Chip key={key} role="radio" testID={"ledger-direction-" + key} label={label} on={direction === key} onPress={() => onDirection(direction === key ? null : key)} />)}</View>
      <Section title="النوع" end={words} />
      <View accessibilityRole="radiogroup" accessibilityLabel="نوع الحركة" style={chips}>{kinds.map(([key, label]) => <Chip key={key} role="radio" testID={"ledger-kind-" + key} label={label} on={kind === key} onPress={() => onKind(kind === key ? null : key)} />)}</View>
      <Section title="الترتيب" />
      <View accessibilityRole="radiogroup" accessibilityLabel="الترتيب" style={chips}><Chip role="radio" label="الأحدث أولاً" on={desc} onPress={() => onDesc(true)} /><Chip role="radio" label="الأقدم أولاً" on={!desc} onPress={() => onDesc(false)} /></View>
    </MoneyWindow>
  );
}

export function LedgerScreen({ currency, hidden, start, investDeposits = false, backLabel, onBack, onOrder, onPeer, onPayments }: {
  currency: string; hidden: boolean; start?: { from?: string; to?: string; kind?: string | null }; backLabel?: string; /** None where it lies beside his account: there is nothing to go back from. */ onBack?: () => void; onOrder?: (id: string) => void; onPeer?: (id: string) => void; onPayments?: () => void;
  /** The captain has wallet deposits (investment section): the kinds offer them. */ investDeposits?: boolean;
}) {
  const c = useLeaf(), say = useSay(currency, hidden), { m } = say;
  const period = usePeriod(start?.kind ? "month" : "today", start?.from ? { from: start.from, to: start.to || start.from } : undefined), { today } = period;
  const [kind, setKind] = useState<string | null>(start?.kind || null), [direction, setDirection] = useState<Direction>(null), [desc, setDesc] = useState(true);
  const [finding, find] = useState(false), [search, setSearch] = useState(""), query = finding ? logQuery(search) : "";
  const [log, setLog] = useState<CustodyLog | null>(null), [rows, setRows] = useState<CustodyRow[]>([]), [now, setNow] = useState<number | null>(null);
  const [loading, setLoading] = useState(true), [more, setMore] = useState(false), [error, setError] = useState(""), [open, setOpen] = useState<"filters" | "how" | null>(null), [receipt, setReceipt] = useState<number | null>(null);
  const [asked, setAsked] = useState<PaymentRequestRow[]>([]), [peers, setPeers] = useState<PeerTransfer[]>([]), read = useRef(0);
  const { from, to } = useMemo<Span>(() => (finding ? { from: shiftDay(today, -365), to: today } : period.span), [finding, today, period.span]);
  const asking = !finding || !!query, revision = useLiveRevision("money", !receipt && to >= today && rows.length <= PAGE);
  const load = useCallback(async (offset = 0) => {
    const n = ++read.current;
    if (!asking) { setLoading(false); setRows([]); setLog(null); return; }
    if (offset) setMore(true); else setLoading(true);
    setError("");
    try {
      const l = await api.custodyLog({ from, to, kind: finding ? null : kind, direction: finding ? null : direction, search: query, desc, offset, limit: PAGE });
      if (n !== read.current) return;
      setLog(l); setRows((old) => (offset ? [...old, ...l.rows] : l.rows));
      if (l.current) setNow(Number(l.closing));
    } catch (e) { if (n === read.current) setError((e as Error).message); } finally { if (n === read.current) { setLoading(false); setMore(false); } }
  }, [asking, from, to, finding, kind, direction, query, desc]);
  useEffect(() => {
    const t = setTimeout(() => void load(0), finding ? 280 : 0);
    return () => clearTimeout(t);
  }, [load, finding, revision]);
  // What he settled or handed over and nobody has answered yet: it has not left the custody.
  useEffect(() => {
    let alive = true;
    api.paymentRequests().then((x) => { if (alive) setAsked(x?.rows.filter((r) => r.status === "pending") ?? []); }).catch(() => {});
    api.peerPage({ kind: "cash", direction: "outgoing", status: "pending" }).then((x) => { if (alive) setPeers(x.rows || []); }).catch(() => {});
    return () => { alive = false; };
  }, [revision]);
  const leaveSearch = () => { find(false); setSearch(""); setLoading(true); setRows([]); setLog(null); };
  useInnerBack(finding ? leaveSearch : null);
  const kinds = ledgerKindChoices(investDeposits || kind === "invest_deposit"), filtered = !finding && !!(kind || direction), total = Number(log?.filtered.count ?? 0), rest = !!log && rows.length < total;
  const clear = () => { setKind(null); setDirection(null); };
  const up = Number(log?.day.in ?? 0), down = Number(log?.day.out ?? 0), said = !log ? "" : !up && !down ? "لا تغيّر في هذه الفترة." : `${up ? `زادت${hidden ? "" : " " + m(up)}` : "لم تزد"}، ${down ? `ونقصت${hidden ? "" : " " + m(down)}` : "ولم تنقص"}.`;
  const filterName = [kind && (kindWords[kind] ?? kinds.find(([k]) => k === kind)?.[1]), direction && directions.find(([k]) => k === direction)?.[1]].filter(Boolean).join("، ");
  return (
    <>
      <PaperPage testID="ledger-screen" title="حركات العهدة" titleTestID="page-title" sub={finding || now === null ? undefined : `عليك الآن ${m(now)}`} back={finding ? leaveSearch : onBack} backLabel={finding ? "أغلق البحث" : backLabel}
        middle={finding ? <SearchField autoFocus testID="ledger-search" label="بحث في الحركات" placeholder="رقم طلب أو حركة أو اسم" value={search} onChange={setSearch} /> : undefined}
        tools={finding ? undefined : [<PageTool key="find" testID="ledger-find" icon="search" label="ابحث في كل الأيام" onPress={() => find(true)} />, <PageTool key="filters" testID="ledger-filters-open" icon="sliders" label="نوع الحركة وترتيبها" count={filtered ? Number(!!kind) + Number(!!direction) : undefined} onPress={() => setOpen("filters")} />]}>
        <PageScroll onScroll={(event) => { const e = event.nativeEvent; if (rest && !more && !loading && e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y < 500) void load(rows.length); }}>
          {finding ? (!query && <L color={c.muted} style={{ marginTop: 8 }}>يبحث في حركات سنة كاملة، لا في الفترة التي كنت تعرضها وحدها.</L>) : (
            <>
              <PeriodChips value={period} />
              {!log ? (loading && <FigureLoading label="جارٍ تحميل الحركات" />) : (
                <Pressable testID="ledger-change" accessibilityRole="button" accessibilityLabel={`كانت ${m(log.opening)}، ${period.span.to === today ? "صارت" : "وانتهت إلى"} ${m(log.closing)}. ${said} كيف حُسب؟`} onPress={() => setOpen("how")} style={({ pressed }) => ({ paddingVertical: 12, opacity: pressed ? 0.7 : 1 })}>
                  <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
                    <View><L size={14} color={c.muted}>كانت</L><L testID="ledger-opening" size={19} weight={700}>{m(log.opening)}</L></View><LeafIcon name="leftArrow" size={18} color={c.field} /><View><L size={14} color={c.muted}>صارت</L><L testID="ledger-closing" size={19} weight={700}>{m(log.closing)}</L></View>
                  </View>
                  <L color={c.muted} style={{ marginTop: 2 }}>{said}{"  "}<L weight={700} color={c.primary}>كيف حُسب؟</L></L>
                </Pressable>
              )}
              {filtered && !!log && (
                <Note testID="ledger-active-filters" icon="sliders" tone="info" title={filterName} action={<WordLink testID="ledger-clear" label="اعرض كل الأنواع" name={`إزالة فلتر النوع: ${filterName}`} onPress={clear} />}>
                  {`المعروض ${total} من ${log.day.count}، ومجموعه ${Number(log.filtered.net) ? signed(log.filtered.net, m) : m(0)}. الرصيد بعد كل حركة محسوب من السجل كاملاً.`}
                </Note>
              )}
              {!filtered && to === today && asked.length + peers.length > 0 && (
                <View testID="ledger-waiting"><Section title="تنتظر الموافقة" end="لم تنقص من العهدة بعد" />
                  {asked.map((r) => <MoneyRow key={r.id} testID={"ledger-asked-" + r.request_no} title={`${r.label} رقم ${r.request_no}`} lines={[moment(r.created_at)]} amount={say.bare(r.amount)} onPress={onPayments} />)}
                  {peers.map((t) => <MoneyRow key={t.id} testID={"pending-" + t.id} title={`نقد لـ${t.receiver_name}`} lines={[`ينتظر استلامه منذ ${hour(t.created_at)}`]} amount={say.bare(Number(t.amount || 0))} onPress={onPeer && (() => onPeer(t.id))} />)}
                </View>
              )}
            </>
          )}
          {!!error && <View style={{ marginTop: 14 }}><Failure title={rows.length ? "لم تُحدَّث الحركات" : "تعذّر تحميل الحركات"} onRetry={() => load(0)}>{error}</Failure></View>}
          <View style={{ opacity: loading && rows.length ? 0.55 : 1, marginTop: finding ? 6 : 12 }}>
            {rows.length ? <MovementDays rows={rows} say={say} today={today} whole={!filtered && !finding && desc} partial={rest} onOpen={setReceipt} />
              : loading && asking ? <LinesLoading label="جارٍ تحميل الحركات" count={4} />
                : !error && !!log && (finding ? <Empty icon="search" title="لا حركة مطابقة" detail="جرّب رقم الطلب أو اسم صاحبته." /> : <Empty icon="receipt" title={filtered ? "لا حركات من هذا النوع في الفترة" : "لا حركات في هذه الفترة"} detail={`العهدة ${m(log.closing)} كما هي.`} />)}
          </View>
          {more && <LinesLoading label="جارٍ تحميل مزيد من الحركات" count={1} testID="ledger-more" />}
          {finding && !!log && total > 0 && <L center size={13} color={c.muted} style={{ marginTop: 12 }}>{countAr(total, MOVES)}</L>}
          {!finding && period.period === "today" && !loading && !error && <LeafButton testID="ledger-week" label="اعرض آخر 7 أيام" icon="calendar" kind="second" onPress={() => period.set("week")} style={{ marginTop: 16 }} />}
        </PageScroll>
      </PaperPage>
      {open === "filters" && <Filters kinds={kinds} kind={kind} direction={direction} desc={desc} words={period.words} onKind={setKind} onDirection={setDirection} onDesc={setDesc} onClear={clear} onClose={() => setOpen(null)} />}
      {open === "how" && <HowWindow say={say} start={period.span} onClose={() => setOpen(null)} waiting={asked.reduce((n, r) => n + Number(r.amount), 0)} reserved={peers.reduce((n, t) => n + Number(t.amount || 0), 0)}
        onLedger={(q) => { setDirection(null); setKind(q.kind ?? null); if (q.from !== from || q.to !== to) period.choose(q); }} />}
      {receipt !== null && <EntryReceipt seq={receipt} say={say} onClose={() => setReceipt(null)} onOrder={onOrder} onPeer={onPeer} />}
    </>
  );
}
