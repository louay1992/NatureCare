// «إغلاق الجولة»: the captain closes his own round when his day is done (owner, 29 December 2026). He sees at once what must be with
// him, the orders he delivered, his wages and the movements of the round; he counts his cash against it, and closes. Nobody reviews
// or confirms it, and closing moves no cash and no stock. The statements he closed stay in «كشوف الجولات».
//
// Motion: the pages of the window swap forward and back in the direction of reading; the blocks rise in turn the first time only;
// a closed statement arrives with its stamp. Reduced motion: everything is simply there.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { GoalBar, Landing, ScreenSwap, SkeletonBlock, SkeletonCard, StateGlyph } from "@naturecare/ui";
import { randomUUID } from "expo-crypto";
import { EntryReceipt, FeedRow } from "./Finance";
import { FinanceWindow } from "./FinanceWindow";
import { Pull, type Refresh } from "./motion";
import { usePackHaptic } from "./Packs";
import { Button, Icon, Sheet, Text, useMotion, useTheme } from "./primitives";
import { RoundStock } from "./RoundChecks";
import { RoundCount, useCountDraft } from "./RoundCount";
import { Block, BlockTitle, CountResult, GapReasons, RoundLead, RoundLines, KeptScroll, RoundList, RoundRow, stillRows, useMoney, useRoundList, type Money, type RoundListKind } from "./RoundParts";
import { RoundHistory, RoundPast, type History } from "./RoundPast";
import { StateButton } from "./StateButton";
import { accountNotes } from "../services/accountNotes";
import { api, ConflictError, NetworkError } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { countAr, ORDERS } from "../domain/arabic";
import { beforeClosing, closedToday, comparison, countPayload, countProgress, countState, gapReasons, moneyWith, mustHave, nothingToClose, roundChange, roundPeriod, shamExpected, shamUnseen, stillInRound,
  type CountDraft, type GapReason } from "../domain/round-count";
import { money } from "../domain/model";
import { damascusDay, when, type CustodyRow, type Followup, type Round, type RoundSummary } from "../domain/operations34";
import type { Order, Stock, Withdrawal } from "../domain/types";

type Page = { at: "now" } | { at: "rounds" } | { at: "past"; id: string; round?: Round; fresh?: boolean; from: "now" | "rounds" };
const keyOf = (v: Page) => (v.at === "past" ? "past:" + v.id : v.at);
/** The window as he left it for one of the pages it leads to (the movements, his payments, a transfer): it opens again as it was.
 *  The app holds it, and lets go of it when he opens the round anew. */
interface Left { owner: string; p: RoundSummary | null; read: RoundSummary | null; view: Page; history: History | null; count: CountDraft | null; places: Map<string, number>; lists: Map<string, RoundListKind> }
export function roundLeft() {
  let left: Left | null = null;
  return { of: (owner: string) => (left?.owner === owner ? left : null), keep: (next: Left | null) => { left = next; } };
}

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

export function RoundCloseScreen({ owner, currency, hidden, onToggleHidden, readonly = false, orders = [], stock = [], followups = [], pickups = [], left, refresh, backLabel, onBack, onOrder, covered, onLedger, onPayments, onPeer, onPickups, onClosed, registerBack, onBusy }: {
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
  /** The phone's Back asks the window first: true when it stepped back inside it. */
  registerBack?: (back: (() => boolean) | null) => void;
  /** The closing is on its way to the server: he stays here until the answer. */
  onBusy?: (busy: boolean) => void;
}) {
  const { s } = useTheme();
  const [was] = useState(() => left?.of(owner) ?? null);
  const [p, setP] = useState<RoundSummary | null>(was?.p ?? null), [error, setError] = useState(""), [notice, setNotice] = useState("");
  // The statement as he read it: what arrives after it is told, and closing waits until he has seen the new numbers.
  const [read, setRead] = useState<RoundSummary | null>(was?.read ?? null);
  // `settled`: he was here before, so nothing rises again.
  const [view, setView] = useState<{ now: Page; move: "forward" | "back"; settled: boolean }>({ now: was?.view ?? { at: "now" }, move: "forward", settled: !!was });
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<History | null>(was?.history ?? null);
  const [places] = useState(() => was?.places ?? new Map<string, number>()), [lists] = useState(() => was?.lists ?? new Map<string, RoundListKind>());
  // One number for one closing exactly as it was sent: the server answers a repeated one with the statement it made, and refuses
  // another count of a round that is closed already.
  const request = useRef({ id: randomUUID(), of: "" }), token = useRef(0), lost = useRef<string | null>(null);
  const draft = useCountDraft(owner, p?.from, was?.count);
  const fresh = view.now.at === "past" && !!view.now.fresh;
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

  const go = (to: Page, move: "forward" | "back") => { setNotice(""); lists.clear(); setView({ now: to, move, settled: move === "back" }); };
  const back = () => {
    const v = view.now;
    if (v.at === "past" && !v.fresh) go({ at: v.from }, "back");
    else if (v.at === "rounds") go({ at: "now" }, "back");
    else return false;
    return true;
  };
  const latestBack = useRef<() => boolean>(() => false);
  useEffect(() => { latestBack.current = () => busy || back(); });
  // Once: the app keeps the function, and it always asks the window as it is.
  const register = useRef(registerBack);
  useEffect(() => { const tell = register.current; tell?.(() => latestBack.current()); return () => tell?.(null); }, []);
  useEffect(() => { left?.keep({ owner, p, read, view: view.now, history, count: draft.count, places, lists }); });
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
      go({ at: "past", id: round.id, round, fresh: true, from: "now" }, "forward");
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
  const openOrder = (id: string) => void onOrder(id).then((opened) => { if (!opened) lists.clear(); });
  const v = view.now, ledger = (from: string, to: string) => onLedger({ from: damascusDay(from), to: damascusDay(to) });
  return (
    <ScreenSwap screenKey={keyOf(v)} kind={view.move} initial={false}>
      {v.at === "rounds" ? (
        <FinanceWindow inline title="كشوف الجولات" backLabel={backLabel} onBack={onBack} inner={{ label: "رجوع إلى الجولة", onPress: () => void back() }}>
          <RoundHistory currency={currency} hidden={hidden} history={history} onHistory={setHistory} places={places}
            onOpen={(r) => go({ at: "past", id: r.id, round: r, from: "rounds" }, "forward")} />
        </FinanceWindow>
      ) : v.at === "past" ? (
        <FinanceWindow inline title={v.fresh ? "أُغلقت جولتك" : "كشف الجولة"} backLabel={backLabel} onBack={onBack}
          inner={v.fresh ? undefined : { label: v.from === "rounds" ? "رجوع إلى كشوف الجولات" : "رجوع إلى الجولة", onPress: () => void back() }}>
          <RoundPast id={v.id} round={v.round} fresh={v.fresh} play={!view.settled} currency={currency} hidden={hidden} onToggleHidden={onToggleHidden}
            orders={orders} followups={followups} places={places} lists={lists} covered={covered} onOrder={openOrder} onLedger={ledger} onPeer={onPeer} />
          {v.fresh && (
            <View style={[s.sheetFooter, s.row, { gap: 8, flexWrap: "wrap" }]}>
              <Button testID="round-finish" label="تم" icon="check" onPress={onBack} style={{ flexGrow: 1, flexBasis: 110 }} />
              <Button testID="round-history-after" outline label="كشوف الجولات" onPress={() => go({ at: "rounds" }, "forward")} style={{ flexGrow: 1, flexBasis: 156 }} />
            </View>
          )}
        </FinanceWindow>
      ) : (
        <FinanceWindow inline title="إغلاق الجولة" backLabel={backLabel} onBack={onBack} busy={busy}>
          {p && draft.count ? (
            <OpenRound p={p} read={read ?? p} onRead={() => { setRead(p); setNotice(""); }} count={draft.count} onCount={draft.change} orders={orders} stock={stock} followups={followups} pickups={pickups}
              hidden={hidden} currency={currency} onToggleHidden={onToggleHidden} readonly={readonly} settled={view.settled} places={places} lists={lists} covered={covered}
              error={error} notice={notice} busy={busy} refresh={refresh} onRetry={retry} onClose={close}
              onHistory={() => go({ at: "rounds" }, "forward")} onPast={(id) => go({ at: "past", id, from: "now" }, "forward")}
              onOrder={openOrder} onLedger={ledger} onPayments={onPayments} onPeer={onPeer} onPickups={onPickups} />
          ) : error ? (
            <View style={s.content}>
              <View accessibilityRole="alert" style={[s.card, { gap: 10, alignItems: "center", paddingVertical: 22 }]}>
                <StateGlyph meaning="problem" size={44} />
                <Text style={{ fontWeight: "700", textAlign: "center" }}>تعذّر فتح كشف جولتك</Text>
                <Text style={[s.muted, { textAlign: "center" }]}>{error}</Text>
                <StateButton outline label="إعادة المحاولة" icon="refresh" savingLabel="جارٍ الفتح…" onPress={retry} />
              </View>
              <View style={[s.card, { paddingVertical: 2 }]}><RoundRow first icon="receipt" label="كشوف الجولات" detail="ما أغلقته من قبل" onPress={() => go({ at: "rounds" }, "forward")} /></View>
            </View>
          ) : <RoundLoading />}
        </FinanceWindow>
      )}
    </ScreenSwap>
  );
}

/** The shape of the statement while it is read. */
function RoundLoading() {
  const { s } = useTheme();
  return (
    <View testID="round-loading" accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ إعداد كشف جولتك" accessibilityState={{ busy: true }} style={s.content}>
      <SkeletonBlock width="100%" height={212} radius={20} />
      <SkeletonCard lines={1} />
      <SkeletonCard lines={3} amount />
    </View>
  );
}

function OpenRound({ p, read, onRead, count, onCount, orders, stock, followups, pickups, hidden, currency, onToggleHidden, readonly, settled, places, lists, covered, error, notice, busy, refresh, onRetry, onClose, onHistory, onPast, onOrder, onLedger, onPayments, onPeer, onPickups }: {
  p: RoundSummary; read: RoundSummary; onRead: () => void; count: CountDraft; onCount: (count: CountDraft) => void;
  orders: Order[]; stock: Stock[]; followups: Followup[]; pickups: Withdrawal[];
  hidden: boolean; currency: string; onToggleHidden: () => void; readonly: boolean;
  /** He came back to it: its blocks do not rise again. */
  settled: boolean;
  places: Map<string, number>;
  lists: Map<string, RoundListKind>;
  covered: boolean;
  error: string; notice: string; busy: boolean; refresh: Refresh; onRetry: () => Promise<void>; onClose: (counted: boolean) => Promise<void>;
  onHistory: () => void; onPast: (id: string) => void; onOrder: (id: string) => void; onLedger: (from: string, to: string) => void;
  onPayments?: () => void; onPeer?: (kind: "cash" | "stock", id: string) => void; onPickups?: () => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion(), haptic = usePackHaptic();
  const m = useMoney(hidden, currency), bare = useMoney(hidden, "");
  const { list, setList, leaveList } = useRoundList(lists, "now", covered), [entry, setEntry] = useState<number | null>(null);
  // Bound to the round it was opened for: one closed on his other phone takes its count window with it. The question belongs to the
  // very numbers it was asked about: what arrives meanwhile is seen first, then he presses again.
  const [counting, setCounting] = useState<string | null>(null), [asking, setAsking] = useState<string | null>(null);
  const page = useRef<React.ComponentRef<typeof ScrollView>>(null), about = p.from + ":" + p.last_seq;
  const card = useRef({ y: 0, height: 0 }), port = useRef(0), reveal = useRef(0);

  const left = stillInRound(p, orders, followups), state = countState(p, count), result = state === "compared" ? comparison(p, count) : null;
  const change = roundChange(read, p), ask = beforeClosing(p, count, left.open), closed = closedToday(p), empty = nothingToClose(p);
  const reasons = result?.gap && !hidden ? gapReasons(p, result.gap, count, orders, pickups) : [];
  const still = stillRows(p, left, m, closed);
  // The result of the count is brought into view whole, and the page stays where it was when it already is. The card and the footer
  // take their new heights a moment later: they ask again.
  const showCount = () => requestAnimationFrame(() => {
    const { y, height } = card.current, over = y + height + 10 - port.current;
    page.current?.scrollTo({ y: over > 0 ? Math.min(y - 8, over) : 0, animated: motion });
  });
  const seat = () => { if (Date.now() < reveal.current) showCount(); };
  const compare = (next: CountDraft) => {
    onCount(next);
    reveal.current = Date.now() + 900;
    haptic(comparison(p, next)?.gap ? "warning" : "success");
    showCount();
  };
  const compareNow = (own: boolean) => compare({ ...count, own, done: { at: new Date().toISOString(), expected: mustHave(p.cash!, own) } });
  const reason = (go: NonNullable<GapReason["go"]>) => {
    if (go.to === "order") onOrder(go.id);
    else if (go.to === "round") onPast(go.id);
    else if (go.to === "peer") onPeer?.("cash", go.id);
    else if (go.to === "pickups") onPickups?.();
    else if (go.to === "payments") onPayments?.();
    else if (go.to === "own") compareNow(true);
    else setCounting(p.from);
  };
  const footNote = notice || (readonly ? "اتصل بالإنترنت لإغلاق الجولة. الأرقام من آخر تحديث." : error ? "الأرقام من آخر تحديث. " + error : change && !closed ? "راجع الأرقام الجديدة أولاً، ثم أغلق جولتك." : "");
  const countable = !!p.cash && (p.cash.held > 0 || p.cash.own > 0 || state !== "none");
  const play = !settled;
  return (
    <>
      {change && !closed && (
        <Landing from="above" ms={240} style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
          <View accessibilityRole="alert" style={[s.row, { gap: 8, flexWrap: "wrap", backgroundColor: colors.warningFill, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 12 }]}>
            <Text testID="round-change" style={{ flexGrow: 1, flexBasis: 170, fontWeight: "700", fontSize: 14, color: colors.warning, fontVariant: ["tabular-nums"] }}>
              {change.kind === "closed" ? `أُغلقت جولتك${change.no ? " رقم " + change.no : ""}، وهذه الجولة التي بعدها` : change.kind === "sum" ? `كان يجب أن يكون معك ${bare(change.was)}، والآن ${bare(change.now)}` : "وصلت حركة جديدة إلى جولتك"}
            </Text>
            <Pressable testID="round-update" accessibilityRole="button" onPress={onRead} hitSlop={4}
              style={({ pressed }) => [s.row, { minHeight: 44, gap: 6, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.paper, opacity: pressed ? 0.7 : 1 }]}>
              <Icon name="check" size={16} color={colors.primary} />
              <Text style={{ fontWeight: "700", fontSize: 14, color: colors.primary }}>رأيت الجديد</Text>
            </Pressable>
          </View>
        </Landing>
      )}
      <View style={{ flex: 1 }} onLayout={(e) => { port.current = e.nativeEvent.layout.height; seat(); }}>
        <Pull refresh={refresh}>
          <KeptScroll testID="round-screen" page={page} places={places} place="now">
            <Block order={0} play={play}>
              {closed ? <ClosedToday p={p} m={m} onPast={onPast} onHistory={onHistory} />
                : <RoundLead round={p} period={roundPeriod(p.from, null)} currency={currency} hidden={hidden} onToggleHidden={onToggleHidden} onDelivered={() => setList("delivered")} onWages={() => setList("wages")} />}
            </Block>
            {!closed && countable && (
              <Block order={1} play={play} onLayout={(e) => { card.current = e.nativeEvent.layout; seat(); }}>
                <CountCard p={p} count={count} state={state} m={m} hidden={hidden} reasons={reasons} onCount={() => setCounting(p.from)} onLooked={() => onCount({ ...count, sham: money(shamExpected(p, count.own), "") })} onGo={reason} />
              </Block>
            )}
            {!closed && (
              <Block order={2} play={play}>
                <BlockTitle title="كيف حُسب المبلغ" />
                <RoundLines round={p} hidden={hidden} currency={currency} />
                {!!p.wages?.total && <Text style={[s.muted, { fontSize: 13, paddingHorizontal: 6, paddingTop: 6 }]}>أجورك {m(p.wages.total)} لك، وليست ضمن المطلوب.</Text>}
              </Block>
            )}
            {!closed && (
              <Block order={3} play={play}>
                <BlockTitle title="حركات الجولة" action={p.operations && !p.operations.length ? undefined : "سجل الحركات"} onAction={() => onLedger(p.from, p.to)} testID="round-all-moves" />
                {!!p.operations?.length && <View style={[s.card, { padding: 0, gap: 0, overflow: "hidden" }]}>{p.operations.slice(0, 4).map((r) => <FeedRow key={r.seq} r={r as CustodyRow} m={m} onPress={() => setEntry(r.seq)} />)}</View>}
                {p.operations && !p.operations.length && <Text style={[s.muted, { paddingHorizontal: 4 }]}>لا حركات في هذه الجولة بعد.</Text>}
              </Block>
            )}
            <Block order={4} play={play}>
              <BlockTitle title={closed ? "ما زال معك" : "يبقى معك بعد الإغلاق"} />
              <View style={[s.card, { paddingVertical: 2, gap: 0 }]}>
                {still.map((x, i) => <RoundRow key={x.kind} first={!i} testID={"round-" + x.kind} icon={x.icon} label={x.label} detail={x.detail} value={String(x.n)} onPress={() => setList(x.kind)} />)}
                {!still.length && <View style={[s.row, { gap: 10, minHeight: 52 }]}><StateGlyph meaning="done" size={24} play={play} /><Text style={{ flex: 1, fontSize: 15 }}>لا طلبات ولا طرود باقية معك</Text></View>}
                <RoundStock stock={stock} />
              </View>
            </Block>
            {!closed && (
              <Block order={5} play={play}>
                <View style={[s.card, { paddingVertical: 2, gap: 0 }]}>
                  <RoundRow first testID="round-history-open" icon="receipt" label="كشوف الجولات" detail={p.previous ? `آخرها رقم ${p.previous.round_no}، ${when(p.previous.at)}` : "يُحفظ فيها كشف كل جولة تغلقها"} onPress={onHistory} />
                </View>
              </Block>
            )}
          </KeptScroll>
        </Pull>
      </View>
      {!closed && (
        <View style={[s.sheetFooter, { backgroundColor: colors.bg, gap: 8 }]}>
          {!!footNote && <Text testID="round-notice" accessibilityRole="alert" style={{ color: colors.warning, fontWeight: "700", fontSize: 14 }}>{footNote}</Text>}
          {!footNote && !!result?.gap && <Text style={{ fontSize: 14, color: result.gap < 0 ? colors.red : colors.warning, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{result.gap < 0 ? "ينقصك" : "معك زيادة"} {m(Math.abs(result.gap))}. يُحفظ الفرق في كشفك، لك وحدك.</Text>}
          {empty ? <Text testID="round-nothing" style={[s.muted, { textAlign: "center", minHeight: 40 }]}>لا شيء في هذه الجولة بعد. أغلقها عندما تنهي طلبات يومك.</Text>
            // Old numbers close nothing: the way out of them is one press.
            : error && !readonly ? <StateButton key="retry" testID="round-retry" icon="refresh" label="إعادة المحاولة" savingLabel="جارٍ التحديث…" doneLabel="حُدّثت" onPress={onRetry} />
            : <StateButton key="submit" testID="round-submit" icon="lock" label="إغلاق الجولة" savingLabel="جارٍ الإغلاق…" doneLabel="أُغلقت"
                disabled={readonly || !!change || busy} before={() => { if (!ask) return true; setAsking(about); return false; }} onPress={() => onClose(true)} />}
        </View>
      )}
      {!!list && <RoundList kind={list} round={p} open={left.open} later={left.later} hidden={hidden} currency={currency} onOrder={onOrder} onPeer={onPeer} onPayments={onPayments} onClose={() => setList(null)} onLeave={leaveList} />}
      {entry !== null && <EntryReceipt seq={entry} currency={currency} m={m} onClose={() => setEntry(null)} onOrder={(id) => { setEntry(null); onOrder(id); }} onPeer={onPeer && ((id) => { setEntry(null); onPeer("cash", id); })} />}
      {asking === about && ask && !change && (
        <AskSheet ask={ask} p={p} count={count} open={left.open.length} m={m} hidden={hidden} busy={busy} notice={notice} onDismiss={() => setAsking(null)}
          onCount={() => { setAsking(null); if (ask === "counted" && !hidden) compareNow(count.own); else setCounting(p.from); }}
          // Without an answer the page itself says what became of it.
          onClose={() => onClose(ask === "open").catch((e) => { if (e instanceof NetworkError) setAsking(null); throw e; })} />
      )}
      {counting === p.from && p.cash && <RoundCount round={p} count={count} hidden={hidden} onToggleHidden={onToggleHidden} onChange={onCount} onCompare={compare} onClose={() => setCounting(null)} />}
    </>
  );
}

/** «عدّ نقدك»: the way into the count, and its result once he compared it. */
function CountCard({ p, count, state, m, hidden, reasons, onCount, onLooked, onGo }: {
  p: RoundSummary; count: CountDraft; state: ReturnType<typeof countState>; m: Money; hidden: boolean; reasons: GapReason[]; onCount: () => void;
  /** The sum the records speak of is in his account: he looked. */
  onLooked: () => void; onGo: (go: NonNullable<GapReason["go"]>) => void;
}) {
  const { colors, s } = useTheme();
  const c = comparison(p, count), unseen = shamUnseen(p, count);
  if (state === "compared" && c) return (
    <View testID="round-count" style={[s.card, { gap: 8 }]}>
      <View style={[s.row, { minHeight: 40 }]}>
        <Text accessibilityRole="header" style={{ flex: 1, fontSize: 16, fontWeight: "700" }}>{c.gap || unseen ? "عدّ النقد" : "نقدك كامل"}</Text>
        <Pressable testID="round-count-again" accessibilityRole="button" onPress={onCount} hitSlop={6} style={({ pressed }) => [s.row, { gap: 5, minHeight: 40, opacity: pressed ? 0.6 : 1 }]}>
          <Icon name="calc" size={16} color={colors.primary} /><Text style={{ fontWeight: "700", fontSize: 14, color: colors.primary }}>راجع العدّ</Text>
        </Pressable>
      </View>
      <CountResult key={`${c.total}:${c.expected}`} count={c} hidden={hidden} />
      {unseen > 0 && (
        <View testID="round-unseen" style={[s.row, { gap: 8, flexWrap: "wrap", borderRadius: 13, backgroundColor: colors.warningFill, paddingVertical: 6, paddingHorizontal: 11 }]}>
          <Text style={{ flexGrow: 1, flexBasis: 150, fontSize: 14, color: colors.warning, fontVariant: ["tabular-nums"] }}>منها {m(unseen)} في شام كاش حسب السجل. تأكد من حسابك.</Text>
          <Pressable testID="round-looked" accessibilityRole="button" onPress={onLooked} style={({ pressed }) => [s.row, { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.paper, opacity: pressed ? 0.7 : 1 }]}>
            <Text style={{ fontWeight: "700", fontSize: 14, color: colors.primary }}>موجودة في حسابي</Text>
          </Pressable>
        </View>
      )}
      {count.own && <Text style={[s.muted, { fontSize: 13 }]}>عُدّت أجورك معه.</Text>}
      {!!c.gap && (hidden ? <Text style={[s.muted, { fontSize: 13 }]}>أظهر المبالغ لترى من أين قد يأتي الفرق.</Text> : <GapReasons key={"why" + c.gap} reasons={reasons} onGo={onGo} />)}
    </View>
  );
  const { cash, target, rest } = countProgress(p, count), stale = state === "stale", started = state === "started", whole = started && rest <= 0;
  const title = stale ? "راجع عدّ نقدك" : whole ? "قارن ما عددته" : started ? "أكمل عدّ نقدك" : !target && unseen ? "تأكد من حسابك" : "عدّ نقدك";
  const detail = stale ? `كان يجب أن تجد ${m(Math.max(count.done!.expected, 0))}، والآن ${m(Math.max(mustHave(p.cash!, count.own), 0))}` : whole ? `عددت ${m(cash)}، ولم تقارنه بالمطلوب بعد`
    : started ? `وصلت إلى ${m(cash)} من ${m(target)}` : target ? `يجب أن تجد ${m(target)}${count.own ? "" : "، دون أجورك"}`
    : unseen ? `يجب أن تجد ${m(unseen)} في شام كاش` : "لا نقد للإدارة معك. عدّ أجورك إن أردت";
  return (
    <Pressable testID="round-count" accessibilityRole="button" onPress={onCount} accessibilityLabel={`${title}، ${detail}`}
      style={({ pressed }) => [s.card, { gap: 10, paddingVertical: 12, borderColor: stale ? colors.warning : colors.border, opacity: pressed ? 0.75 : 1 }]}>
      <View style={[s.row, { gap: 12 }]}>
        <View style={{ width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: stale ? colors.warningFill : colors.action }}><Icon name="calc" size={23} color={stale ? colors.warning : "#fff"} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontWeight: "700", fontSize: 17 }}>{title}</Text>
          <Text style={[s.muted, { fontSize: 14, color: stale ? colors.warning : colors.muted, fontVariant: ["tabular-nums"] }]}>{detail}</Text>
        </View>
        <Icon name="leftArrow" size={16} color={colors.muted} />
      </View>
      {started && target > 0 && <GoalBar label="ما عددته من المطلوب" confirmed={Math.min(cash / target, 1)} marks={[]} height={6} />}
    </Pressable>
  );
}

/** Closed today with nothing new since: the day is done. */
function ClosedToday({ p, m, onPast, onHistory }: { p: RoundSummary; m: Money; onPast: (id: string) => void; onHistory: () => void }) {
  const { colors, s } = useTheme();
  const previous = p.previous!, now = moneyWith(p), gap = Number(previous.gap ?? 0);
  return (
    <View testID="round-today" style={[s.card, { alignItems: "center", gap: 6, paddingVertical: 24, paddingHorizontal: 18 }]}>
      <StateGlyph meaning="done" size={60} />
      <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: "700", textAlign: "center", marginTop: 4 }}>أغلقت جولتك رقم {previous.round_no}</Text>
      <Text style={[s.muted, { textAlign: "center" }]}>{when(previous.at)}. لم تصل حركة جديدة بعدها.</Text>
      {now.kind !== "none" && <Text style={{ textAlign: "center", fontWeight: "700", fontVariant: ["tabular-nums"] }}>{now.kind === "held" ? "يجب أن يكون معك" : "لك عند الإدارة"} {m(now.value)}</Text>}
      {!!gap && <Text style={{ textAlign: "center", fontSize: 14, color: gap < 0 ? colors.red : colors.warning, fontVariant: ["tabular-nums"] }}>أغلقتها {gap < 0 ? "بنقص" : "بزيادة"} {m(Math.abs(gap))}</Text>}
      <View style={{ alignSelf: "stretch", gap: 8, marginTop: 12 }}>
        <Button testID="round-today-open" label="اعرض الكشف" icon="receipt" onPress={() => (previous.id ? onPast(previous.id) : onHistory())} />
        <Button testID="round-history-open" outline label="كشوف الجولات" onPress={onHistory} />
      </View>
    </View>
  );
}

/** One question before it closes for good. */
function AskSheet({ ask, p, count, open, m, hidden, busy, notice, onDismiss, onCount, onClose }: {
  ask: "none" | "started" | "counted" | "stale" | "open"; p: RoundSummary; count: CountDraft; open: number; m: Money; hidden: boolean; busy: boolean; notice: string; onDismiss: () => void; onCount: () => void; onClose: () => Promise<void>;
}) {
  const { colors, s } = useTheme();
  const haptic = usePackHaptic();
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
    <Modal visible transparent onRequestClose={() => { if (!busy) onDismiss(); }}>
      <Sheet edge testID="round-ask" title={words.title} closeLabel="رجوع إلى الكشف" onClose={onDismiss} closeRef={leave} closeDisabled={busy && !closed} footer={
        <View style={{ gap: 8 }}>
          {!!notice && <Text accessibilityRole="alert" style={{ color: colors.warning, fontWeight: "700", fontSize: 14 }}>{notice}</Text>}
          {!!words.go && <Button testID="round-ask-count" label={words.go} icon="calc" disabled={busy} onPress={onCount} />}
          <Button testID="round-ask-close" outline={!!words.go} icon={words.go ? undefined : "lock"} label={busy ? "جارٍ الإغلاق…" : words.close} busy={busy} onPress={() => void onClose().then(() => setClosed(true), () => haptic("warning"))} />
          {!words.go && <Button outline label="رجوع إلى الكشف" disabled={busy} onPress={onDismiss} />}
        </View>}>
        {!!words.text && <Text>{words.text}</Text>}
        {open > 0 && <Text style={words.text ? s.muted : undefined}>بقي معك {countAr(open, ORDERS)} دون تسليم. كل ما بقي ينتقل إلى جولتك التالية، ولا يضيع منه شيء.</Text>}
      </Sheet>
    </Modal>
  );
}
