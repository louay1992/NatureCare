// «إغلاق الجولة»: the captain closes his own round when his day is done (owner, 29 December 2026). He sees at once what must be with
// him, how it was reached, the orders he delivered, his wages and the movements of the round; he counts his cash against it, and closes. Nobody
// reviews or confirms it, and closing moves no cash and no stock. The statements he closed stay in «كشوف الجولات».
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, type ScrollView } from "react-native";
import { DewButton, L, LeafButton, LeafPage, MoneyLead, Note, NumberLead, Row, Rows, Section, Squeeze, WordLink, useDew, useLeaf, useThumbRow } from "@naturecare/ui";
import { randomUUID } from "expo-crypto";
import { EntryReceipt } from "./EntryReceipt";
import { InnerPages } from "./InnerPages";
import { EyeTool, Failure, FigureLoading, LinesLoading, MoneyWindow, MovementRow, RunButton, useSay, moment, type Say } from "./MoneyKit";
import type { Refresh } from "./motion";
import { usePackHaptic } from "./usePackHaptic";
import { RoundStock } from "./RoundChecks";
import { RoundCount, useCountDraft } from "./RoundCount";
import { CountResult, GapReasons, RoundFigure, RoundLines, RoundList, stillRows, useRoundList, type RoundListKind } from "./RoundParts";
import { RoundHistory, RoundPast, type History } from "./RoundPast";
import { accountNotes } from "../services/accountNotes";
import { api, ConflictError, NetworkError } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { countAr, ORDERS } from "../domain/arabic";
import { beforeClosing, closedToday, comparison, countPayload, countProgress, countState, gapReasons, moneyWith, mustHave, nothingToClose, roundChange, roundPeriod, shamExpected, shamUnseen, stillInRound,
  type CountDraft, type GapReason } from "../domain/round-count";
import { money } from "../domain/model";
import { damascusDay, type CustodyRow, type Followup, type Round, type RoundSummary } from "../domain/operations34";
import type { Order, Stock, Withdrawal } from "../domain/types";

type Page = { at: "now" } | { at: "count"; /** The round it was opened for. */ of?: string } | { at: "rounds" } | { at: "past"; id: string; round?: Round; fresh?: boolean; from: "now" | "rounds" };
const keyOf = (v: Page) => (v.at === "past" ? "past:" + v.id : v.at);
/** The window as he left it for one of the pages it leads to (the movements, his payments, a transfer): it opens again as it was.
 *  The app holds it, and lets go of it when he opens the round anew. */
interface Left { owner: string; p: RoundSummary | null; read: RoundSummary | null; view: Page; first: Page["at"]; history: History | null; count: CountDraft | null; places: Map<string, number>; lists: Map<string, RoundListKind> }
export function roundLeft() {
  let left: Left | null = null;
  return { of: (owner: string) => (left?.owner === owner ? left : null), keep: (next: Left | null) => { left = next; } };
}

export type RoundStart = "now" | "count" | "past";
const CLOSED = "round-closed";
/** When his last round ended, as this phone knows it: undefined until it was read, null when it knows of none. «اليوم» offers the
 *  closing again only after a new delivery. */
export function useRoundClosed(owner: string | undefined) {
  const [closed, setClosed] = useState<{ owner: string; at: string | null } | null>(null);
  useEffect(() => {
    if (!owner) return;
    let active = true;
    void accountNotes.read<string>(owner, CLOSED).then((at) => {
      if (active) setClosed((now) => (now?.owner === owner ? now : { owner, at: typeof at === "string" ? at : null }));
    });
    return () => { active = false; };
  }, [owner]);
  const keep = useCallback((at: string) => {
    if (!owner) return;
    setClosed((now) => (now?.owner === owner && now.at === at ? now : { owner, at }));
    accountNotes.write(owner, CLOSED, at);
  }, [owner]);
  return { at: closed && closed.owner === owner ? closed.at : undefined, keep };
}

export function RoundCloseScreen({ owner, currency, hidden, onToggleHidden, readonly = false, orders = [], stock = [], followups = [], pickups = [], left, start = "now", refresh, backLabel, onBack, onOrder, covered, onLedger, onPayments, onPeer, onPickups, onClosed, onBusy }: {
  owner: string;
  currency: string;
  hidden: boolean;
  onToggleHidden: () => void;
  readonly?: boolean;
  orders?: Order[];
  stock?: Stock[];
  followups?: Followup[];
  /** The pickups he still has to pay: one paid and not recorded explains a difference. */
  pickups?: Withdrawal[];
  left?: ReturnType<typeof roundLeft>;
  /** Which of its pages he asked for. */
  start?: RoundStart;
  /** The app's own refresh, by its button above or by pulling the page: the statement is read again each time it is `done`. */
  refresh: Refresh & { done: number };
  backLabel?: string;
  onBack: () => void;
  /** Opens the order over this page, `covered` as long as it lies there; false when it could not be opened. */
  onOrder: (id: string) => Promise<boolean>;
  covered: boolean;
  onLedger: (q: { from?: string; to?: string; kind?: string | null }) => void;
  onPayments?: () => void;
  onPeer?: (kind: "cash" | "stock", id: string) => void;
  onPickups?: () => void;
  /** The end of the round he closed last. */
  onClosed?: (at: string) => void;
  /** The closing is on its way to the server: he stays here until the answer. */
  onBusy?: (busy: boolean) => void;
}) {
  const [was] = useState(() => left?.of(owner) ?? null);
  const [p, setP] = useState<RoundSummary | null>(was?.p ?? null), [error, setError] = useState(""), [notice, setNotice] = useState("");
  // The statement as he read it: what arrives after it is told, and closing waits until he has seen the new numbers.
  const [read, setRead] = useState<RoundSummary | null>(was?.read ?? null);
  // The page he asked for from outside is the first one here: its way back leaves the screen.
  const [first, setFirst] = useState<Page["at"]>(was?.first ?? (start === "count" ? "count" : start === "past" ? "rounds" : "now"));
  const [v, setView] = useState<Page>(was?.view ?? (first === "count" ? { at: "count" } : first === "rounds" ? { at: "rounds" } : { at: "now" }));
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<History | null>(was?.history ?? null);
  const [places] = useState(() => was?.places ?? new Map<string, number>()), [lists] = useState(() => was?.lists ?? new Map<string, RoundListKind>());
  // One number for one closing exactly as it was sent: the server answers a repeated one with the statement it made, and refuses
  // another count of a round that is closed already.
  const request = useRef({ id: randomUUID(), of: "" }), token = useRef(0), lost = useRef<string | null>(null);
  const haptic = usePackHaptic(), draft = useCountDraft(owner, p?.from, was?.count);
  const fresh = v.at === "past" && !!v.fresh;
  const live = !readonly && !fresh;
  const moneyMoves = useLiveRevision("money", live), deliveries = useLiveRevision("deliveries", live), payments = useLiveRevision("payments", live);

  const told = useRef(onClosed);
  useEffect(() => { told.current = onClosed; });
  /** The statement as it is now; null when it could not be read, undefined when a later reading took its place. */
  const load = useCallback(async () => {
    const mine = ++token.current;
    try {
      const next = await api.roundPreview();
      if (mine !== token.current) return undefined;
      setError("");
      // A round begins where the one before it ended.
      if (next.previous) told.current?.(next.from);
      setP(next);
      setRead((old) => (!old || (old.from !== next.from && closedToday(next)) ? next : old));
      // The count is bound to its round: one closed on his other phone takes its page with it.
      setView((at) => (at.at !== "count" ? at : !next.cash || (at.of && at.of !== next.from) ? { at: "now" } : at.of ? at : { at: "count", of: next.from }));
      // The answer of a closing was lost: this statement tells what became of it. A round that did close is told by the page itself.
      const from = lost.current;
      lost.current = null;
      if (from) setNotice(next.from === from ? "انقطع الاتصال، ولم تُغلق جولتك بعد. أغلقها الآن." : "");
      return next;
    } catch (e) {
      if (mine !== token.current) return undefined;
      setError((e as Error).message);
      return null;
    }
  }, []);
  // A reading that is still on its way says nothing any more.
  const drop = useCallback(() => { token.current++; }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active && !fresh) void load(); });
    return () => { active = false; drop(); };
  }, [load, drop, moneyMoves, deliveries, payments, fresh, readonly, refresh.done]);

  const go = (to: Page) => { setNotice(""); lists.clear(); if (to.at === "now") setFirst("now"); setView(to); };
  const depth = v.at === "now" || v.at === first ? 0 : v.at === "past" && v.from === "rounds" && first !== "rounds" ? 2 : 1;
  const back = () => { if (v.at === "past" && v.fresh) onBack(); else go(v.at === "past" ? { at: v.from } : { at: "now" }); };
  useEffect(() => { left?.keep({ owner, p, read, view: v, first, history, count: draft.count, places, lists }); });
  const working = (on: boolean) => { setBusy(on); onBusy?.(on); };

  const close = async (counted: boolean) => {
    if (!p) return;
    setNotice("");
    working(true);
    try {
      const count = counted && draft.count ? countPayload(p, draft.count) : null, of = JSON.stringify([p.from, p.last_seq, count]);
      if (request.current.of !== of) request.current = { id: randomUUID(), of };
      const round = await api.closeRound(request.current.id, p, count);
      draft.change(null);
      draft.flush();
      onClosed?.(round.period_to);
      setHistory(null);
      setP(null);
      setRead(null);
      places.clear();
      go({ at: "past", id: round.id, round, fresh: true, from: "now" });
    } catch (e) {
      if (e instanceof ConflictError && e.detail.code === "round_changed") {
        const now = await load();
        // Closed already, by an answer that never came or on his other phone: the page itself says so.
        setNotice(now && now.from !== p.from ? "" : "تغيّرت حركات جولتك أثناء الإغلاق، ولم تُغلق بعد. راجع الأرقام ثم أغلقها.");
      } else if (e instanceof NetworkError) {
        lost.current = p.from;
        if (await load() === null) setNotice("لم يصلنا الرد. أعد المحاولة، ولن تُغلق الجولة مرتين.");
      }
      else setNotice((e as Error).message);
      throw e;
    } finally { working(false); }
  };
  const retry = async () => {
    if (await load() === null) throw new Error("unread");
  };
  // The count he compared stands on the statement he returns to.
  const compare = (next: CountDraft) => { draft.change(next); haptic(p && comparison(p, next)?.gap ? "warning" : "success"); go({ at: "now" }); };
  const openOrder = (id: string) => void onOrder(id).then((opened) => { if (!opened) lists.clear(); });
  const ledger = (from: string, to: string) => onLedger({ from: damascusDay(from), to: damascusDay(to) });
  const say = useSay(currency, hidden), past = (id: string) => go({ at: "past", id, from: "now" }), history_ = () => go({ at: "rounds" });
  return (
    <InnerPages id={keyOf(v)} depth={depth} places={places} back={back} backLabel={v.at === "past" && v.fresh ? backLabel : v.at === "past" && v.from === "rounds" ? "رجوع إلى كشوف الجولات" : "رجوع إلى الجولة"}>
      {v.at === "rounds" ? <RoundHistory say={say} history={history} onHistory={setHistory} onOpen={(r) => go({ at: "past", id: r.id, round: r, from: "rounds" })} />
        : v.at === "past" ? (
          <RoundPast id={v.id} round={v.round} fresh={v.fresh} say={say} onToggleHidden={onToggleHidden} orders={orders} followups={followups} lists={lists} covered={covered} onOrder={openOrder} onLedger={ledger} onPeer={onPeer}
            foot={v.fresh ? <><LeafButton testID="round-finish" label="تم" icon="check" onPress={onBack} /><LeafButton testID="round-history-after" kind="text" label="كشوف الجولات" onPress={history_} /></> : <LeafButton kind="second" label="حسناً" onPress={back} />} />
        ) : p && draft.count ? (v.at === "count" && p.cash
          ? <RoundCount round={p} count={draft.count} hidden={hidden} onToggleHidden={onToggleHidden} onChange={draft.change} onCompare={compare} />
          : <OpenRound p={p} read={read ?? p} onRead={() => { setRead(p); setNotice(""); }} count={draft.count} onCount={draft.change} onCompare={compare} onCounting={() => go({ at: "count", of: p.from })} orders={orders} stock={stock} followups={followups} pickups={pickups}
              say={say} onToggleHidden={onToggleHidden} readonly={readonly} lists={lists} covered={covered} error={error} notice={notice} busy={busy} refresh={refresh} onRetry={retry} onClose={close}
              onHistory={history_} onPast={past} onOrder={openOrder} onLedger={ledger} onPayments={onPayments} onPeer={onPeer} onPickups={onPickups} />)
        : <LeafPage ground testID="round-opening" title={v.at === "count" ? "عدّ نقدك" : "إغلاق الجولة"} titleTestID="page-title" lead={error ? <MoneyLead word="لم يُفتح كشف جولتك" /> : <FigureLoading label="جارٍ إعداد كشف جولتك" />}>
            {error ? (
              <View style={{ gap: 12 }}>
                <Failure title="تعذّر فتح كشف جولتك" onRetry={retry}>{error}</Failure>
                <Rows><Row testID="round-history-open" icon="receipt" title="كشوف الجولات" note="ما أغلقته من قبل" onPress={history_} /></Rows>
              </View>
            ) : <LinesLoading testID="round-loading" label="جارٍ إعداد كشف جولتك" count={4} />}
          </LeafPage>}
    </InnerPages>
  );
}

function OpenRound({ p, read, onRead, count, onCount, onCompare, onCounting, orders, stock, followups, pickups, say, onToggleHidden, readonly, lists, covered, error, notice, busy, refresh, onRetry, onClose, onHistory, onPast, onOrder, onLedger, onPayments, onPeer, onPickups }: {
  p: RoundSummary; read: RoundSummary; onRead: () => void; count: CountDraft; onCount: (count: CountDraft) => void; onCompare: (count: CountDraft) => void; onCounting: () => void;
  orders: Order[]; stock: Stock[]; followups: Followup[]; pickups: Withdrawal[]; say: Say; onToggleHidden: () => void; readonly: boolean; lists: Map<string, RoundListKind>; covered: boolean;
  error: string; notice: string; busy: boolean; refresh: Refresh; onRetry: () => Promise<void>; onClose: (counted: boolean) => Promise<void>;
  onHistory: () => void; onPast: (id: string) => void; onOrder: (id: string) => void; onLedger: (from: string, to: string) => void;
  onPayments?: () => void; onPeer?: (kind: "cash" | "stock", id: string) => void; onPickups?: () => void;
}) {
  const c = useLeaf(), { m, bare, hidden } = say, { list, setList, leaveList } = useRoundList(lists, "now", covered), [entry, setEntry] = useState<number | null>(null);
  // The question belongs to the very numbers it was asked about: what arrives meanwhile is seen first, then he presses again.
  const [asking, setAsking] = useState<string | null>(null), page = useRef<React.ElementRef<typeof ScrollView>>(null), about = p.from + ":" + p.last_seq;
  const left = stillInRound(p, orders, followups), state = countState(p, count), result = state === "compared" ? comparison(p, count) : null;
  const change = roundChange(read, p), ask = beforeClosing(p, count, left.open), closed = closedToday(p), empty = nothingToClose(p);
  const reasons = result?.gap && !hidden ? gapReasons(p, result.gap, count, orders, pickups) : [], still = stillRows(p, left, m, closed);
  const top = () => page.current?.scrollTo({ y: 0, animated: true });
  const compareNow = (own: boolean) => { onCompare({ ...count, own, done: { at: new Date().toISOString(), expected: mustHave(p.cash!, own) } }); top(); };
  const reason = (go: NonNullable<GapReason["go"]>) => {
    if (go.to === "order") onOrder(go.id);
    else if (go.to === "round") onPast(go.id);
    else if (go.to === "peer") onPeer?.("cash", go.id);
    else if (go.to === "pickups") onPickups?.();
    else if (go.to === "payments") onPayments?.();
    else if (go.to === "own") compareNow(true);
    else onCounting();
  };
  const footNote = notice || (readonly ? "اتصل بالإنترنت لإغلاق الجولة. الأرقام من آخر تحديث." : error ? "الأرقام من آخر تحديث. " + error : "");
  const countable = !!p.cash && (p.cash.held > 0 || p.cash.own > 0 || state !== "none"), changed = !!change && !closed;
  const staying = (
    <View>
      <Section title={closed ? "ما زال معك" : "يبقى معك بعد الإغلاق"} />
      <Rows>
        {still.map((x) => <Row key={x.kind} testID={"round-" + x.kind} icon={x.icon} tone={x.tone} title={x.label} note={x.detail || undefined} onPress={() => setList(x.kind)} />)}
        {!still.length && <Row icon="checkc" title="لا أكياس ولا طلبات باقية معك" />}
        <RoundStock stock={stock} />
      </Rows>
    </View>
  );
  const windows = (
    <>
      {!!list && <RoundList kind={list} round={p} open={left.open} later={left.later} say={say} onOrder={onOrder} onPeer={onPeer} onPayments={onPayments} onClose={() => setList(null)} onLeave={leaveList} />}
      {entry !== null && <EntryReceipt seq={entry} say={say} onClose={() => setEntry(null)} onOrder={(id) => { setEntry(null); onOrder(id); }} onPeer={onPeer && ((id) => { setEntry(null); onPeer("cash", id); })} />}
      {asking === about && ask && !change && (
        <AskWindow ask={ask} p={p} count={count} open={left.open.length} say={say} busy={busy} notice={notice} onDismiss={() => setAsking(null)}
          onCount={() => { setAsking(null); if (ask === "counted" && !hidden) compareNow(count.own); else onCounting(); }}
          // Without an answer the page itself says what became of it.
          onClose={() => onClose(ask === "open").catch((e) => { if (e instanceof NetworkError) setAsking(null); throw e; })} />
      )}
    </>
  );
  if (closed) return <><ClosedToday p={p} say={say} refresh={refresh} tools={<EyeTool hidden={hidden} onPress={onToggleHidden} />} onPast={onPast} onHistory={onHistory}>{staying}</ClosedToday>{windows}</>;
  return (
    <>
      <LeafPage ground testID="round-screen" title="إغلاق الجولة" titleTestID="page-title" sub={roundPeriod(p.from, null)} tools={<EyeTool hidden={hidden} onPress={onToggleHidden} />} scrollRef={page} refresh={refresh}
        lead={<RoundFigure round={p} say={say} />}
        foot={<>
          {!!footNote && <L testID="round-notice" accessibilityRole="alert" size={14} weight={600} color={c.warn}>{footNote}</L>}
          {!footNote && !!result?.gap && <L size={14} weight={600} color={result.gap < 0 ? c.red : c.warn}>{result.gap < 0 ? "ينقصك" : "معك زيادة"} {m(Math.abs(result.gap))}. يُحفظ الفرق في كشفك، لك وحدك.</L>}
          {empty ? <L testID="round-nothing" center size={14} color={c.muted}>لا شيء في هذه الجولة بعد. أغلقها عندما تنهي طلبات يومك.</L>
            // Old numbers close nothing: the way out of them is one press.
            : error && !readonly ? <RunButton key="retry" testID="round-retry" icon="refresh" label="أعد المحاولة" onPress={onRetry} />
            : <LeafButton key="submit" testID="round-submit" icon="lock" label={busy ? "تُغلق جولتك…" : changed ? "راجع التغيير أولاً" : "إغلاق الجولة"} busy={busy} disabled={readonly} soft={changed} hint={changed ? "راجع الأرقام الجديدة، ثم أغلق جولتك" : undefined}
                onPress={() => { if (changed) { top(); return; } if (ask) { setAsking(about); return; } void onClose(true).catch(() => {}); }} />}
        </>}>
        <View style={{ gap: 12 }}>
          {changed && (
            <Note testID="round-change" icon="refresh" tone="warn" alert title={change.kind === "closed" ? `أُغلقت جولتك${change.no ? " رقم " + change.no : ""}` : change.kind === "sum" ? "تغيّرت أرقامك وأنت تراجع" : "وصلت حركة جديدة إلى جولتك"}
              action={<LeafButton testID="round-update" size="small" kind="second" icon="check" label="راجعت الأرقام الجديدة" onPress={onRead} />}>
              {change.kind === "closed" ? "هذه الجولة التي بعدها." : change.kind === "sum" ? `كان يجب أن يكون معك ${bare(change.was)}، والآن ${m(change.now)}.` : "المطلوب لم يتغيّر."}
            </Note>
          )}
          {countable && <CountPart p={p} count={count} state={state} say={say} reasons={reasons} onCount={onCounting} onLooked={() => onCount({ ...count, sham: money(shamExpected(p, count.own), "") })} onGo={reason} />}
          <RoundLines round={p} say={say} />
          <Rows>
            <Row testID="round-delivered" icon="checkc" title={p.delivered.length ? `سُلّم ${countAr(p.delivered.length, ORDERS)}` : "لم تُسلّم طلباً بعد"} onPress={p.delivered.length ? () => setList("delivered") : undefined} />
            {p.wages && <Row testID="round-wages" icon="wallet" title={`أجورك ${m(p.wages.total)}`} note="لك، وليست ضمن المطلوب" onPress={p.wages.total ? () => setList("wages") : undefined} />}
          </Rows>
          <View>
            <Section title="حركات الجولة" tight end={p.operations && !p.operations.length ? undefined : <WordLink testID="round-all-moves" label="كل الحركات" onPress={() => onLedger(p.from, p.to)} />} />
            {p.operations?.slice(0, 4).map((r) => <MovementRow key={r.seq} r={r as CustodyRow} say={say} brief={moment(r.at)} onPress={() => setEntry(r.seq)} />)}
            {p.operations && !p.operations.length && <L color={c.muted}>لا حركات في هذه الجولة بعد.</L>}
          </View>
          {staying}
          <Rows><Row testID="round-history-open" icon="receipt" title="كشوف الجولات" note={p.previous ? `آخرها رقم ${p.previous.round_no}، ${moment(p.previous.at)}` : "يُحفظ فيها كشف كل جولة تغلقها"} onPress={onHistory} /></Rows>
        </View>
      </LeafPage>
      {windows}
    </>
  );
}

/** «عدّ نقدك»: the way into the count, and its result once he compared it. */
function CountPart({ p, count, state, say, reasons, onCount, onLooked, onGo }: {
  p: RoundSummary; count: CountDraft; state: ReturnType<typeof countState>; say: Say; reasons: GapReason[]; onCount: () => void;
  /** The sum the records speak of is in his account: he looked. */
  onLooked: () => void; onGo: (go: NonNullable<GapReason["go"]>) => void;
}) {
  const c = useLeaf(), { m, hidden } = say, result = comparison(p, count), unseen = shamUnseen(p, count);
  if (state === "compared" && result) return (
    <View testID="round-count" style={{ gap: 12 }}>
      <Squeeze testID="round-count-again" accessibilityRole="button" accessibilityLabel={result.gap ? "راجع العدّ" : "نقدك كامل، راجع العدّ"} onPress={onCount}><CountResult count={result} say={say} /></Squeeze>
      {!result.gap && !unseen && <Note icon="checkc" tone="good" title="نقدك كامل">{`يُحفظ عدّك في كشفك، لك وحدك.${count.own ? " عُدّت أجورك معه." : ""}`}</Note>}
      {unseen > 0 && <Note testID="round-unseen" icon="wallet" tone="warn" title={`منها ${m(unseen)} في شام كاش`} action={<LeafButton testID="round-looked" size="small" kind="second" icon="check" label="موجودة في حسابي" onPress={onLooked} />}>هكذا في السجل. افتح حسابك وتأكد.</Note>}
      {!!result.gap && (hidden ? <L size={14} color={c.muted}>أظهر المبالغ لترى من أين قد يأتي الفرق.</L> : <GapReasons key={"why" + result.gap} reasons={reasons} onGo={onGo} />)}
    </View>
  );
  const { cash, target, rest } = countProgress(p, count), stale = state === "stale", started = state === "started", whole = started && rest <= 0;
  const title = stale ? "عددت نقدك قبل آخر حركة" : whole ? "قارن ما عددته" : started ? "أكمل عدّ نقدك" : !target && unseen ? "تأكد من حسابك" : "عدّ نقدك";
  const detail = stale ? `كان يجب أن تجد ${m(Math.max(count.done!.expected, 0))}، والآن ${m(Math.max(mustHave(p.cash!, count.own), 0))}` : whole ? `عددت ${m(cash)}، ولم تقارنه بالمطلوب بعد`
    : started ? `وصلت إلى ${m(cash)} من ${m(target)}` : target ? `يجب أن تجد ${m(target)}${count.own ? "" : "، دون أجورك"}`
    : unseen ? `يجب أن تجد ${m(unseen)} في شام كاش` : "لا نقد للإدارة معك. عدّ أجورك إن أردت";
  return <Rows><Row testID="round-count" icon="calc" tone={stale ? "warn" : undefined} title={title} note={detail} onPress={onCount} /></Rows>;
}

/** Closed today with nothing new since: the day is done. */
function ClosedToday({ p, say, refresh, tools, onPast, onHistory, children }: { p: RoundSummary; say: Say; refresh: Refresh; tools: React.ReactNode; onPast: (id: string) => void; onHistory: () => void; children: React.ReactNode }) {
  const hand = useThumbRow();
  const dew = useDew(), previous = p.previous!, now = moneyWith(p), gap = Number(previous.gap ?? 0);
  return (
    <LeafPage ground tone="done" testID="round-screen" title="" tools={tools} refresh={refresh}
      lead={
        <View testID="round-today">
          <NumberLead no={previous.round_no} title="أُغلقت جولتك" lines={[moment(previous.at), "لم تصل حركة جديدة بعدها"]} />
          {now.kind !== "none" && <RoundFigure round={p} say={say} />}
          {!!gap && <L weight={700} color={dew.gold}>أغلقتها {gap < 0 ? "بنقص" : "بزيادة"} {say.m(Math.abs(gap))}</L>}
        </View>}
      action={
        <View style={{ flexDirection: hand, gap: 12, paddingTop: 18 }}>
          <LeafButton testID="round-today-open" kind="ivory" icon="receipt" label="اعرض الكشف" onPress={() => (previous.id ? onPast(previous.id) : onHistory())} style={{ flex: 1 }} />
          <DewButton testID="round-history-open" icon="clock" size={62} label="كشوف الجولات" onPress={onHistory} />
        </View>}>{children}</LeafPage>
  );
}

/** One question before it closes for good. */
function AskWindow({ ask, p, count, open, say, busy, notice, onDismiss, onCount, onClose }: {
  ask: "none" | "started" | "counted" | "stale" | "open"; p: RoundSummary; count: CountDraft; open: number; say: Say; busy: boolean; notice: string; onDismiss: () => void; onCount: () => void; onClose: () => Promise<void>;
}) {
  const c = useLeaf(), { m, hidden } = say, haptic = usePackHaptic();
  // Closed: the question goes down while the statement arrives behind it.
  const leave = useRef<(() => void) | null>(null), [closed, setClosed] = useState(false);
  useEffect(() => { if (closed) leave.current?.(); }, [closed]);
  const { cash, target } = countProgress(p, count), sham = shamExpected(p, count.own);
  const kept = "يُحفظ عدّك في كشفك، لك وحدك، ولا يُضاف بعد الإغلاق.", onlySham = !target && sham > 0;
  // With his sums hidden the question asks the same without them.
  const said = (sums: string, then: string) => (hidden ? then : sums + " " + then);
  const words = {
    none: onlySham ? { title: "لم تتأكد من حسابك بعد", text: said(`يجب أن تجد ${m(sham)} في حسابك بشام كاش.`, kept), go: "تأكد الآن", close: "أغلق دون تأكد" }
      : { title: "لم تعدّ نقدك بعد", text: said(`يجب أن تجد ${m(target)} نقداً${sham > 0 ? ` و${m(sham)} في حسابك بشام كاش` : ""}.`, kept), go: "عدّ نقدي الآن", close: "أغلق دون عدّ" },
    started: { title: "لم تنهِ عدّ نقدك", text: said(`وصلت إلى ${m(cash)} من ${m(target)}.`, "أكمل العدّ ثم قارنه بالمطلوب."), go: "أكمل العدّ", close: "أغلق دون عدّ" },
    counted: { title: "لم تقارن ما عددته بعد", text: said(`عددت ${m(cash)} نقداً.`, "قارنه بالمطلوب قبل الإغلاق، وإلا فلن يُحفظ عدّك في الكشف."), go: "قارنه الآن", close: "أغلق دون حفظ العدّ" },
    stale: { title: "تغيّر المطلوب بعد عدّك", text: said(`كان ${m(Math.max(count.done?.expected ?? 0, 0))}، والآن ${m(Math.max(p.cash ? mustHave(p.cash, count.own) : 0, 0))}.`, "راجع عدّك ثم قارنه من جديد."), go: "راجع عدّي", close: "أغلق دون عدّ" },
    open: { title: "ما زالت في جولتك طلبات", text: "", go: "", close: "أغلق الجولة" },
  }[ask];
  return (
    <MoneyWindow testID="round-ask" title={words.title} closeLabel="رجوع إلى الكشف" onClose={onDismiss} closeRef={leave} closeDisabled={busy && !closed} footer={
      <View style={{ gap: 8 }}>
        {!!notice && <L accessibilityRole="alert" size={14} weight={600} color={c.warn}>{notice}</L>}
        {!!words.go && <LeafButton testID="round-ask-count" label={words.go} icon="calc" disabled={busy} onPress={onCount} />}
        <LeafButton testID="round-ask-close" kind={words.go ? "second" : "main"} icon={words.go ? undefined : "lock"} label={busy ? "تُغلق جولتك…" : words.close} busy={busy} onPress={() => void onClose().then(() => setClosed(true), () => haptic("warning"))} />
        {!words.go && <LeafButton kind="text" label="رجوع إلى الكشف" disabled={busy} onPress={onDismiss} />}
      </View>}>
      {!!words.text && <L>{words.text}</L>}
      {open > 0 && <L color={words.text ? c.muted : undefined} style={{ marginTop: words.text ? 8 : 0 }}>بقي معك {countAr(open, ORDERS)} دون تسليم. كل ما بقي ينتقل إلى جولتك التالية، ولا يضيع منه شيء.</L>}
    </MoneyWindow>
  );
}
