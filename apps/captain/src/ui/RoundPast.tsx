// «كشوف الجولات»: the statements of the rounds he closed, the newest first, and one of them whole. They are his own record: nobody
// confirms them (owner, 29 December 2026), and one of before that day shows only what it holds.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { DayFlower, Facts, L, LeafPage, MoneyLead, NumberLead, PageScroll, PaperPage, Row, Rows, Section, WordLink, useDew, useLeaf } from "@naturecare/ui";
import { EntryReceipt } from "./EntryReceipt";
import { EyeTool, Failure, FigureLoading, LinesLoading, MovementRow, RunButton, moment, type Say } from "./MoneyKit";
import { Empty, useMotion } from "./primitives";
import { CountResult, GapWord, RoundFigure, RoundLines, RoundList, Written, gapWords, stillRows, useRoundList, type RoundListKind } from "./RoundParts";
import { api } from "../services/api";
import { countAr, ORDERS } from "../domain/arabic";
import { money } from "../domain/model";
import { cashNotes, moneyWith, roundFacts, roundPeriod, stillInRound } from "../domain/round-count";
import { when, type CashCount, type CustodyRow, type Followup, type Round } from "../domain/operations34";
import type { Order } from "../domain/types";

const PAGE = 30;
export type History = { rows: Round[]; more: boolean };
/** The list is kept by the screen, so the way back from a statement finds it as it was; the newest page is read again quietly. */
export function RoundHistory({ say, history, onHistory, onOpen }: { say: Say; history: History | null; onHistory: (history: History) => void; onOpen: (round: Round) => void }) {
  const { m, bare, hidden } = say, [error, setError] = useState(""), alive = useRef(true), kept = useRef(history);
  useEffect(() => { kept.current = history; });
  const read = useCallback(async (offset: number) => {
    const next = await api.rounds(offset), old = kept.current;
    if (!alive.current) return;
    setError("");
    if (!offset && old && old.rows[0]?.id === next[0]?.id) return;
    // A round closed meanwhile moves the pages by one: no statement is listed twice.
    onHistory({ rows: offset && old ? [...old.rows, ...next.filter((r) => !old.rows.some((x) => x.id === r.id))] : next, more: next.length === PAGE });
  }, [onHistory]);
  const first = useCallback(async () => { try { await read(0); } catch (e) { if (alive.current) setError((e as Error).message); } }, [read]);
  useEffect(() => { alive.current = true; queueMicrotask(() => void first()); return () => { alive.current = false; }; }, [first]);
  const [older, setOlder] = useState(""), rows = history?.rows;
  return (
    <PaperPage testID="round-history" title="كشوف الجولات" titleTestID="page-title" sub={rows?.length ? "المبلغ هو ما كان يجب أن يكون معك عند الإغلاق" : undefined}>
      <PageScroll gap={10}>
        {!rows && !error && <LinesLoading count={4} label="جارٍ تحميل كشوف الجولات" />}
        {!rows && !!error && <Failure title="تعذّر تحميل الكشوف" onRetry={first}>{error}</Failure>}
        {rows?.length === 0 && <Empty icon="receipt" title="لا كشوف بعد" detail="يُحفظ هنا كشف كل جولة تغلقها." />}
        {!!rows?.length && (
          <Rows>{rows.map((r) => {
            const f = roundFacts(r), at = r.created_at || r.period_to, now = moneyWith(r.snapshot), owed = now.kind === "owed", done = f.delivered ? countAr(f.delivered, ORDERS) : "لا طلبات";
            return (
              <Row key={r.id} testID={"round-past-" + r.round_no} icon="receipt" title={`الكشف رقم ${r.round_no}`} note={`${moment(at)}\n${done}${f.wages === null ? "" : "، أجورك " + bare(f.wages)}`} end={owed ? "لك " + bare(now.value) : bare(now.value)} onPress={() => onOpen(r)}
                label={[`الكشف رقم ${r.round_no}`, when(at), done, hidden ? "" : (owed ? "لك " : "") + m(now.value), f.must === null ? "" : gapWords(f.gap, say)].filter(Boolean).join("، ")}>
                {/* Before the count was kept there is nothing to say about it. */}
                {f.must !== null && <GapWord gap={f.gap} say={say} />}
              </Row>
            );
          })}</Rows>
        )}
        {!!older && <Failure>{older}</Failure>}
        {!!history?.more && <RunButton testID="round-history-more" kind="second" label="كشوف أقدم" onPress={() => { setOlder(""); return read(history.rows.length).catch((e) => { setOlder((e as Error).message); }); }} />}
      </PageScroll>
    </PaperPage>
  );
}

/** A closed statement, whole: the list brings it light, so it is read by its number first. */
export function RoundPast({ id, round, ...rest }: { id: string; round?: Round } & Omit<Parameters<typeof RoundPaper>[0], "round">) {
  const [whole, setWhole] = useState<Round | null>(round?.snapshot.delivered ? round : null), [error, setError] = useState("");
  const alive = useRef(true);
  const load = useCallback(async () => {
    try { const next = await api.round(id); if (alive.current) { setError(""); setWhole(next); } } catch (e) { if (alive.current) setError((e as Error).message); }
  }, [id]);
  const missing = !whole;
  useEffect(() => { alive.current = true; if (missing) queueMicrotask(() => void load()); return () => { alive.current = false; }; }, [load, missing]);
  if (whole) return <RoundPaper round={whole} {...rest} />;
  return (
    <LeafPage ground title="" lead={<>{!!round && <NumberLead no={round.round_no} title="كشف الجولة" lines={[roundPeriod(round.period_from, round.period_to)]} />}{error ? !round && <MoneyLead word="لم يُفتح الكشف" /> : <FigureLoading label="جارٍ فتح الكشف" />}</>}>
      {error ? <Failure title="تعذّر فتح الكشف" onRetry={load}>{error}</Failure> : <LinesLoading label="جارٍ فتح الكشف" count={4} />}
    </LeafPage>
  );
}

/** How he counted: the notes, his account, and whether his own money was with it. */
function CountedNotes({ count, say: { bare, m, hidden } }: { count: CashCount; say: Say }) {
  const c = useLeaf(), notes = [...new Set([...cashNotes.map(String), ...Object.keys(count.notes ?? {})])].filter((note) => count.notes?.[note]).sort((a, b) => Number(b) - Number(a));
  return (
    <View>
      <Facts items={[
        ...notes.map((note) => ({ label: hidden ? "••••" : `\u2066${money(note, "").trim()} × ${money(count.notes![note], "").trim()}\u2069`, value: bare(Number(note) * count.notes![note]) })),
        !notes.length && { label: "نقداً", value: m(count.cash) },
        count.sham > 0 && { label: count.sham_seen === false ? "في شام كاش حسب السجل، دون تأكّد" : "في شام كاش", value: bare(count.sham) }]} />
      {count.own && <L size={13} color={c.muted}>عُدّت أجورك معه.</L>}
    </View>
  );
}

/** The day is done: every leaf of the flower opens when the statement arrives. */
function ClosedFlower() {
  const motion = useMotion(), [lit, setLit] = useState(motion ? 0 : 8);
  useEffect(() => { const t = setTimeout(() => setLit(8), 320); return () => clearTimeout(t); }, []);
  return <DayFlower lit={lit} size={40} pale />;
}

/** One closed statement. `fresh`: he closed it just now. */
function RoundPaper({ round, say, onToggleHidden, fresh = false, orders = [], followups = [], lists, covered, foot, onOrder, onLedger, onPeer }: {
  round: Round; say: Say; onToggleHidden: () => void; fresh?: boolean;
  /** What is with him now: told on the statement he closed just now, as it stood on the open page. */
  orders?: Order[]; followups?: Followup[];
  /** The list he left open on it. */
  lists: Map<string, RoundListKind>;
  /** An order he opened from here lies over the page. */
  covered: boolean;
  foot?: React.ReactNode;
  onOrder: (id: string) => void; onLedger: (from: string, to: string) => void; onPeer?: (kind: "cash" | "stock", id: string) => void;
}) {
  const c = useLeaf(), dew = useDew("done"), p = round.snapshot, count = round.cash_count;
  const { list, setList, leaveList } = useRoundList(lists, "past:" + round.id, covered), [entry, setEntry] = useState<number | null>(null);
  const left = fresh ? stillInRound(p, orders, followups) : { open: [], later: [] }, still = stillRows(p, left, say.m, true);
  return (
    <>
      <LeafPage ground tone="done" testID={fresh ? "round-done" : "round-paper"} title="" tools={<EyeTool hidden={say.hidden} onPress={onToggleHidden} />} foot={foot}
        lead={
          <RoundFigure round={p} past={!fresh} say={say} top={
            <NumberLead no={round.round_no} title={fresh ? "أُغلقت جولتك" : "كشف الجولة"} lines={[roundPeriod(round.period_from, round.period_to)]}
              end={fresh && <View testID="round-stamp" accessible accessibilityLabel="أُغلقت الجولة" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, marginTop: 6 }}><ClosedFlower /><L size={15} weight={700} color={dew.gold}>حُفظ كشفك</L></View>} />} />}>
        <View style={{ gap: 12 }}>
          {!!p.cash && (
            <View testID="round-paper-count">
              <Section title="عدّ النقد" first />
              {count ? <View style={{ gap: 8 }}><CountResult count={count} say={say} /><CountedNotes count={count} say={say} /></View> : <L color={c.muted}>أُغلقت هذه الجولة دون عدّ النقد.</L>}
            </View>
          )}
          <View><Section title="كيف حُسب المبلغ" first={!p.cash} /><RoundLines round={p} say={say} past={!fresh} /></View>
          <Rows>
            <Row testID="round-delivered" icon="checkc" title={p.delivered?.length ? `سُلّم ${countAr(p.delivered.length, ORDERS)}` : "لا طلبات مسلّمة"} onPress={p.delivered?.length ? () => setList("delivered") : undefined} />
            {p.wages && <Row testID="round-wages" icon="wallet" title={`أجورك ${say.m(p.wages.total)}`} note="لك، وليست ضمن المطلوب" onPress={p.wages.total ? () => setList("wages") : undefined} />}
          </Rows>
          {!!p.operations?.length && (
            <View>
              <Section title="حركات الجولة" tight end={<WordLink testID="round-all-moves" label="كل الحركات" onPress={() => onLedger(round.period_from, round.period_to)} />} />
              {p.operations.slice(0, 5).map((r) => <MovementRow key={r.seq} r={r as CustodyRow} say={say} brief={when(r.at)} onPress={() => setEntry(r.seq)} />)}
            </View>
          )}
          {!!still.length && (
            <View>
              <Section title={fresh ? "يبقى معك" : "كان معك عند الإغلاق"} />
              <Rows>{still.map((x) => <Row key={x.kind} testID={"round-" + x.kind} icon={x.icon} title={x.label} onPress={() => setList(x.kind)} />)}</Rows>
            </View>
          )}
          {!!round.admin_note && <Written title="ملاحظة الإدارة">{round.admin_note}</Written>}
        </View>
      </LeafPage>
      {!!list && <RoundList kind={list} round={p} open={left.open} later={left.later} say={say} onOrder={onOrder} onPeer={onPeer} onClose={() => setList(null)} onLeave={leaveList} />}
      {entry !== null && <EntryReceipt seq={entry} say={say} onClose={() => setEntry(null)} onOrder={(id) => { setEntry(null); onOrder(id); }} onPeer={onPeer && ((id) => { setEntry(null); onPeer("cash", id); })} />}
    </>
  );
}
