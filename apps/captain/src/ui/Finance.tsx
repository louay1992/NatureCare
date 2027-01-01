// «حسابي» (the approved design, 29 December 2026): one figure on the leaf, what is left to settle, with the way to settle it; on the paper what
// asks something of him, what is his own and what belongs to his other account, the four things he does with cash, then the rest by name.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { DewButton, Keys, L, LeafButton, LeafPage, MoneyLead, Pocket, Pockets, Row, Rows, Section, WordLink, useDew } from "@naturecare/ui";
import { api } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { accountSeen, keepAccount, type AccountSeen } from "../domain/account-seen";
import { ORDERS, countAr, type CountForms } from "../domain/arabic";
import { accountFigures, periodRange, refusedNow } from "../domain/money-view";
import { damascusDay, shiftDay, type AccountOverview, type CustodyLog, type Round } from "../domain/operations34";
import type { PaymentRequestsPage } from "../domain/payment-requests";
import type { PeerTransfer } from "../domain/peer-transfers";
import type { PaymentBreakdown } from "../domain/types";
import { useHouseTools } from "./Shell";
import type { Refresh } from "./motion";
import { Empty } from "./primitives";
import { EntryReceipt } from "./EntryReceipt";
import { HowWindow, PaidWindow, WagesWindow } from "./FinanceWindows";
import { EyeTool, Failure, FigureLoading, LinesLoading, MovementRow, useBackOnline, useSay, useShown, moment, hour, type Say } from "./MoneyKit";

const PICKUPS: CountForms = { one: "طلب قبض", two: "طلبا قبض", few: "طلبات قبض", many: "طلب قبض" };
const DEPOSITS: CountForms = { one: "إيداع", two: "إيداعان", few: "إيداعات", many: "إيداعاً" };
type LedgerStart = { from?: string; to?: string; kind?: string | null };

/** Where the account leads. A way that this captain does not have is not given. */
export type AccountWays = {
  onPay: () => void; onExpense: () => void; onPayments: () => void; onCount: () => void; onRound: () => void; onRounds: () => void; onPickups: () => void; onIncentives: () => void; onGifts: () => void;
  onInvestDeposits?: () => void; onPeer?: () => void; onShippingAccounts?: () => void; onTelecom?: () => void; onSale?: () => void; onProfits?: () => void; onHub: () => void; onPreferences: () => void;
};

/** The rest of the page, by name. The two servers the app speaks to have the same ways. */
export function Ways({ ways, pickupsOpen, investOpen, records }: { ways: AccountWays; pickupsOpen: number; investOpen: number; records: React.ReactNode }) {
  return (
    <>
      <Section title="نقد بينك وبين المسوّقات" />
      <Rows testID="cash-tasks">
        <Row testID="quick-pickups" icon="payoutleft" tone={pickupsOpen ? "info" : "plain"} title={pickupsOpen ? countAr(pickupsOpen, PICKUPS) + (pickupsOpen === 2 ? " بانتظارك" : pickupsOpen === 1 ? " واحد بانتظارك" : " بانتظارك") : "لا طلب قبض بانتظارك"} note="تدفع أنت، وتنقص بها عهدتك" label={`طلبات القبض، ${pickupsOpen} بانتظارك. تدفع أنت وتنقص بها عهدتك`} onPress={ways.onPickups} />
        {!!ways.onInvestDeposits && <Row testID="quick-invest-deposits" icon="walletin" tone={investOpen ? "good" : "plain"} title={investOpen ? countAr(investOpen, DEPOSITS) + (investOpen === 1 ? " واحد بانتظارك" : " بانتظارك") : "لا إيداع بانتظارك"} note="إيداعات المحفظة: تستلم أنت، وتزيد بها عهدتك" label={`إيداعات المحفظة، ${investOpen} بانتظارك. تستلم أنت وتزيد بها عهدتك`} onPress={ways.onInvestDeposits} />}
      </Rows>
      {records}
      <Section title="خدمات وحوافز" />
      <Rows>
        <Row testID="quick-incentives" icon="star" title="حوافز التوصيل" note="نسبة التسليم وباقتك في الدورة" onPress={ways.onIncentives} />
        {!!ways.onTelecom && <Row testID="quick-telecom" icon="phone" title="خدمات الاتصالات" note="سيرياتيل وMTN: شحن، فاتورة، كاش" onPress={ways.onTelecom} />}
        <Row testID="quick-gifts" icon="gift" title="هدايا المسوّقات" note="تسليم هدايا دون تحصيل" onPress={ways.onGifts} />
        {!!ways.onSale && <Row icon="cart" title="بيع خاص" label="بيع خاص" note="طلب لصالحك من مخزونك" onPress={ways.onSale} />}
        {!!ways.onProfits && <Row icon="chart" title="أرباحي" onPress={ways.onProfits} />}
      </Rows>
      <Section title="التطبيق" />
      <Rows>
        <Row testID="open-hub" icon="grid" title="كل الأقسام" note="البحث في الأقسام والتحديثات والأمان" onPress={ways.onHub} />
        <Row testID="account-preferences" icon="sliders" title="الإعدادات" note="المظهر والتوصيل والتنبيهات" onPress={ways.onPreferences} />
      </Rows>
    </>
  );
}

/** What is left to settle, over the button that settles it. */
export function AccountLead({ figures, say, reserved = 0, ready, failed, onHow }: { figures: ReturnType<typeof accountFigures> | null; say: Say; reserved?: number; ready: boolean; failed: boolean; onHow?: () => void }) {
  const dew = useDew(), shown = useShown(say.hidden), hide = shown.hide, m = (n: number) => (hide ? "••••" : say.m(n));
  if (!figures || !ready) return failed ? <MoneyLead label="بقي أن تسدّد للإدارة" word="تعذّر الوصول" sentence="لم تصل أرقامك بعد. عهدتك لم تتغيّر." /> : <FigureLoading label="جارٍ تحميل المركز المالي" />;
  const { custody, waiting, owed, state } = figures;
  const strong = (text: string) => <L weight={700} color="#FFFFFF">{text}</L>;
  const said = state === "theirs" ? "ما صُرف لك أكبر مما حصّلته." : state === "clear" ? "سدّدت كل ما حصّلته."
    : waiting > 0 ? (hide ? "سدّدت جزءاً وينتظر الموافقة." : <>عليك {strong(say.bare(custody))}، منها {strong(say.bare(waiting))} تنتظر الموافقة.</>) : "من طلبات التوصيل التي سلّمتها.";
  const kept = reserved > 0 && <>{" "}{hide ? "وسلّمت جزءاً لكابتن ينتظر تأكيده." : <>ومنها {strong(say.bare(reserved))} سلّمتها لكابتن وتنتظر تأكيده.</>}</>;
  const spoken = `${state === "waits" || state === "owes" ? (waiting > 0 ? `عليك ${m(custody)}، منها ${m(waiting)} تنتظر الموافقة` : "من طلبات التوصيل التي سلّمتها") : state === "theirs" ? "ما صُرف لك أكبر مما حصّلته" : "سدّدت كل ما حصّلته"}${reserved > 0 ? `. ${m(reserved)} سلّمتها لكابتن وتنتظر تأكيده` : ""}`;
  return (
    <MoneyLead testID="custody-card" amountTestID="custody-amount" end={shown.eye()} hidden={hide} currency={say.currency}
      {...(state === "clear" ? { label: "عهدتك فارغة", word: "لا شيء عليك" } : state === "waits" ? { label: "بقي أن تسدّد للإدارة", word: "لا شيء" } : { label: state === "theirs" ? "لك عند الإدارة" : "بقي أن تسدّد للإدارة", value: Math.abs(owed) })}
      sentence={
        <Pressable testID="how-formed" disabled={!onHow} accessibilityRole={onHow ? "button" : "text"} accessibilityLabel={spoken + (onHow ? ". كيف حُسب؟" : "")} onPress={onHow} hitSlop={8} style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", opacity: pressed ? 0.75 : 1 })}>
          <L testID={reserved > 0 ? "custody-split" : undefined} color={dew.soft}>{said}{kept}{!!onHow && <>{"  "}<L weight={700} color={dew.gold}>كيف حُسب؟</L></>}</L>
        </Pressable>
      } />
  );
}

export function LeadActions({ owed, onPay, onLedger, name }: { owed: boolean; onPay: () => void; onLedger: () => void; name: string }) {
  return (
    <View testID="quick-actions" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingTop: 18 }}>
      <LeafButton testID="quick-payment-request" kind="ivory" icon="payoutleft" label="سدّد للإدارة" soft={!owed} hint={owed ? undefined : "لا مبلغ متاح للتسديد الآن"} onPress={onPay} style={{ flex: 1 }} />
      <DewButton testID="account-ledger" icon="receipt" label={name} size={62} onPress={onLedger} />
    </View>
  );
}

export function FinanceCenter({ owner, currency, hidden, readonly = false, refresh, pickupsOpen = 0, investOpen = 0, onToggleHidden, onLedger, onStatement, onOrder, onPeerTransfer, ...ways }: AccountWays & {
  /** Whose account it is: what the page last showed stays his alone. */ owner: string; currency: string; hidden: boolean; /** No connection: the strip over the page says so. */ readonly?: boolean; refresh?: Refresh; pickupsOpen?: number; investOpen?: number; onToggleHidden: () => void; onLedger: (q: LedgerStart) => void; onStatement: (kind?: "all" | "wages") => void;
  /** From a receipt: the order or the peer transfer the entry belongs to. */ onOrder?: (id: string) => void; onPeerTransfer?: (id: string) => void;
}) {
  const [today] = useState(() => damascusDay()), say = useSay(currency, hidden), { bell } = useHouseTools();
  const [was] = useState(() => accountSeen(owner, today));
  const [o, setO] = useState<AccountOverview | null>(was.o ?? null), [error, setError] = useState(""), [loading, setLoading] = useState(true);
  const [log, setLog] = useState<CustodyLog | null>(was.log ?? null), [logError, setLogError] = useState(false);
  const [asked, setAsked] = useState<PaymentRequestsPage | null>(was.asked ?? null), [pending, setPending] = useState<PeerTransfer[]>(was.pending ?? []), [round, setRound] = useState<Round | null>(was.round ?? null), [pay, setPay] = useState<PaymentBreakdown | null | undefined>(was.pay);
  const [open, setOpen] = useState<"how" | "wages" | "paid" | null>(null), [receipt, setReceipt] = useState<number | null>(null), read = useRef(0);
  const load = useCallback(async () => {
    const n = ++read.current, live = <T,>(set: (x: T) => void) => (x: T) => { if (n === read.current) set(x); };
    const keep = (part: AccountSeen) => keepAccount(owner, today, part);
    setLoading(true); setError(""); setLogError(false);
    // What only adds a line to the page is asked for beside the figure, and says nothing when an older server does not know it.
    api.paymentRequests().then(live((x) => { keep({ asked: x }); setAsked(x); })).catch(() => {});
    api.custodyLog({ from: shiftDay(today, -29), to: today, desc: true, limit: 3 }).then(live((x) => { keep({ log: x }); setLog(x); })).catch(live(() => setLogError(true)));
    api.peerPage({ kind: "cash", direction: "outgoing", status: "pending" }).then(live((x) => { const rows = x.rows || []; keep({ pending: rows }); setPending(rows); })).catch(() => {});
    api.rounds().then(live((x) => { const last = x?.[0] || null; keep({ round: last }); setRound(last); })).catch(() => {});
    api.paymentBreakdown(today, today).then(live((x) => { keep({ pay: x ?? null }); setPay(x ?? null); })).catch(() => {});
    try { live((x: AccountOverview) => { keep({ o: x }); setO(x); })(await api.accountOverview(today, today)); } catch (e) { live(setError)((e as Error).message); } finally { live(setLoading)(false); }
  }, [owner, today]);
  const revision = useLiveRevision("money");
  useEffect(() => {
    const sequence = read; let alive = true;
    queueMicrotask(() => { if (alive) void load(); });
    return () => { alive = false; sequence.current++; };
  }, [load, revision]);
  useBackOnline(readonly, !!error || logError, () => void load());

  const figures = o ? accountFigures(o, asked?.balance) : null, refused = asked ? refusedNow(asked.rows) : null, reserved = Number(o?.peer_reserved ?? 0);
  const wages = o ? Number(o.wages.delivery) + Number(o.wages.pickup) : 0, week = periodRange("week", { from: today, to: today }, today);
  const closed = round ? round.created_at || round.period_to : "", noPeer = !!o && Number(o.peer_available ?? o.balance) <= 0;
  const how = new Map<string, number>();
  for (const x of pay?.methods ?? []) if (x.orders > 0) { const word = x.method === "cash" ? "نقداً" : x.received_admin ? "إلى الإدارة" : "بشام كاش"; how.set(word, (how.get(word) ?? 0) + x.orders); }
  const paid = [...how].map(([word, n]) => `${countAr(n, ORDERS)} ${word}`).join("، ");
  return (
    <>
      <LeafPage testID="account-screen" title="حسابي" titleTestID="page-title" tone={!figures ? "" : figures.state === "clear" ? "done" : figures.state === "theirs" ? "free" : ""}
        sub={!o ? (error ? "لم تصل أرقامك بعد" : "جارٍ التحميل") : loading ? "جارٍ التحديث" : error ? "آخر أرقام محفوظة، " + moment(o.as_of) : "محدّث " + hour(o.as_of)}
        tools={[<EyeTool key="eye" hidden={hidden} onPress={onToggleHidden} />, bell]} refresh={refresh && { ...refresh, onRefresh: () => { refresh.onRefresh(); void load(); } }}
        lead={<AccountLead figures={figures} say={say} reserved={reserved} ready={!!o} failed={!!error} onHow={() => setOpen("how")} />}
        action={<LeadActions owed={!figures || figures.owed > 0} onPay={ways.onPay} onLedger={() => onLedger(week)} name="حركات العهدة" />}>
        <View style={{ gap: 12 }}>
          {!!error && !readonly && <Failure title={o ? "لم تُحدَّث الأرقام" : undefined} onRetry={load}>{o ? "تبقى آخر أرقام وصلت ظاهرة." : error}</Failure>}
          {!!refused && <Rows><Row testID={"refused-" + refused.request_no} icon="xc" tone="bad" title={`رفضت الإدارة ${refused.kind === "expense" ? "المصروف" : "الدفعة"} رقم ${refused.request_no}`} note={`${refused.reason ? refused.reason.replace(/[.\s]+$/, "") + ". " : ""}لم تتغيّر عهدتك`} onPress={ways.onPayments} /></Rows>}
          <Pockets>
            <Pocket half={figures?.shipping != null} mine testID="wages-card" title="لك أنت" value={wages} loading={!o && !error} word={!o && error ? "لم تصل بعد" : undefined} hidden={hidden} currency={currency} note={!o ? "أجور اليوم" : wages ? "أجور اليوم، وهي معك" : "لا أجور اليوم بعد"} label={`أجورك: ${o ? say.m(wages) : error ? "لم تصل بعد" : "جارٍ التحميل"}، أجور اليوم وهي معك`} hint="يفتح أجورك في أي فترة" onPress={() => setOpen("wages")} />
            {figures?.shipping != null && <Pocket half testID="custody-scope-shipping" title="للإدارة من الشحن" value={figures.shipping} hidden={hidden} currency={currency} note="حساب منفصل" label={`للإدارة من الشحن ${say.m(figures.shipping)}، حساب منفصل`} hint="يفتح الشحن والتسوية" onPress={ways.onShippingAccounts} />}
          </Pockets>
          <Keys label="أفعال على العهدة" items={[
            { icon: "edit", label: "سجّل مصروفاً", name: "سجّل مصروف عمل دفعته لغير الإدارة", testID: "quick-expense", onPress: ways.onExpense },
            { icon: "calc", label: "عدّ نقدك", testID: "quick-count", onPress: ways.onCount },
            !!ways.onPeer && { icon: "swap", label: "نقد لكابتن", name: noPeer ? "سلّم نقداً لكابتن، لا مبلغ متاح للتحويل الآن" : "سلّم نقداً لكابتن", testID: "finance-peer-transfer", disabled: noPeer, onPress: ways.onPeer },
            { icon: "receipt", label: "كشف حساب", testID: "shortcut-كشف حساب", onPress: () => onStatement("all") },
          ]} />
        </View>
        <Ways ways={ways} pickupsOpen={pickupsOpen} investOpen={investOpen} records={
          <>
            <Section title="آخر الحركات" end={<WordLink testID="ledger-all" label="كل الحركات" onPress={() => onLedger(week)} />} />
            {pending.map((t) => (
              <Row key={t.id} testID={"pending-" + t.id} icon="hourglass" title={`نقد لـ${t.receiver_name}`} note={`${say.m(Number(t.amount || 0))}، ينتظر استلامه منذ ${hour(t.created_at)}. لم تنقص عهدتك بعد`} onPress={() => (onPeerTransfer ? onPeerTransfer(t.id) : ways.onPeer?.())} />
            ))}
            {!log ? !logError && <LinesLoading label="جارٍ تحميل آخر الحركات" />
              : log.rows.length ? log.rows.slice(0, 3).map((r) => <MovementRow key={r.seq} r={r} say={say} testID={"feed-row-" + r.seq} brief={moment(r.at)} onPress={() => setReceipt(r.seq)} />)
                : <Empty testID="feed-empty" icon="receipt" title="لا حركات بعد" detail="تظهر هنا مع أول تحصيل." />}
            {logError && <Failure onRetry={load}>{log ? "تعذّر تحميل الحركات. تبقى آخر حركات وصلت ظاهرة." : "تعذّر تحميل الحركات."}</Failure>}
            <Section title="سجلاتك" />
            <Rows>
              {pay !== null && <Row testID="payment-breakdown" icon="wallet" title="كيف دفع زبائنك" note={paid ? "اليوم: " + paid : "نقداً أو بشام كاش أو إلى الإدارة"} onPress={() => setOpen("paid")} />}
              <Row testID="account-payment-requests" icon="cash" title="ما سدّدته للإدارة" note={figures?.waiting ? `${say.m(figures.waiting)} تنتظر الموافقة` : "التسديدات والمصاريف وقراراتها"} onPress={ways.onPayments} />
              <Row testID="close-round" icon="lock" title="إغلاق الجولة" note={closed && damascusDay(closed) === today ? `أغلقتها اليوم ${hour(closed)}` : "كشف جولتك وعدّ نقدك"} onPress={ways.onRound} />
              <Row testID="account-rounds" icon="clock" title="كشوف الجولات" note={round ? `آخرها رقم ${round.round_no}، ${moment(closed)}` : "كل كشف برقمه وتاريخه"} onPress={ways.onRounds} />
            </Rows>
          </>
        } />
      </LeafPage>
      {open === "how" && <HowWindow say={say} waiting={figures?.waiting} reserved={reserved} onLedger={onLedger} onClose={() => setOpen(null)} />}
      {open === "wages" && <WagesWindow say={say} onStatement={() => onStatement("wages")} onClose={() => setOpen(null)} />}
      {open === "paid" && <PaidWindow say={say} onLedger={onLedger} onClose={() => setOpen(null)} />}
      {receipt !== null && <EntryReceipt seq={receipt} say={say} onClose={() => setReceipt(null)} onOrder={onOrder} onPeer={onPeerTransfer} />}
    </>
  );
}
