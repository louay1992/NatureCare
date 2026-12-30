// The pieces of a captain's statement of his round, the same for the round that is open and for the ones he closed: the figure on the leaf, how it
// was reached, the result of his count, and the lists behind the numbers (the approved design, 29 December 2026).
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Ground, L, LeafButton, MoneyLead, OrderRow, Row, Rows, Section, StateWord, SumPanel, ThreeParts, useLeaf, type Fact, type NumberTone, type OrderLine } from "@naturecare/ui";
import { Empty } from "./primitives";
import { MoneyWindow, signed, type Say } from "./MoneyKit";
import { countAr, ORDERS, PIECES } from "../domain/arabic";
import { MOVES } from "../domain/money-view";
import { statusLook } from "../domain/model";
import { heldLines, moneyWith, ownMoney, pendingCount, shamExpected, stillInRound, wageLines, type GapReason } from "../domain/round-count";
import { clock, roundMoneyRows, windowLabel, type CashCount, type RoundLine, type RoundMethod, type RoundSummary, type RoundWages } from "../domain/operations34";
import type { Order } from "../domain/types";

/** The first thing he reads: what must be with him, or what must have been. */
export function RoundFigure({ round, past = false, say, top, children }: { round: Pick<RoundSummary, "cash" | "money" | "wages">; past?: boolean; say: Say; top?: React.ReactNode; children?: React.ReactNode }) {
  const now = moneyWith(round), sham = now.kind === "held" ? shamExpected(round, false) : 0;
  const label = now.kind === "owed" ? "لك عند الإدارة" : !round.cash ? "المطلوب للإدارة" : past ? "كان يجب أن يكون معك" : "يجب أن يكون معك";
  return (
    <MoneyLead testID="round-lead" amountTestID="round-must" top={top} label={now.kind === "none" ? undefined : label} value={now.value} word={now.kind === "none" ? "لا نقد للإدارة معك" : undefined} hidden={say.hidden} currency={say.currency}
      sentence={now.kind === "owed" ? "ولا يجب أن يكون معك نقد للإدارة" : sham > 0 ? `نقداً ${say.m(round.cash!.pocket)}، و${say.m(sham)} في شام كاش` : undefined}>{children}</MoneyLead>
  );
}

/** How the sum is made: from the beginning of the round to what he owes, and from there to what must be with him. */
export function RoundLines({ round, say, past = false }: { round: Pick<RoundSummary, "cash" | "money">; say: Say; past?: boolean }) {
  const held = round.cash ? heldLines(round.cash) : [], closing = Number(round.money.closing), was = past ? "كان " : "", owes = closing < 0 ? "لك عند الإدارة" : "المطلوب للإدارة";
  const text = (line: RoundLine) => (line.key === "opening" && line.value >= 0 ? say.bare(line.value) : signed(line.value, say.bare));
  const line = (x: RoundLine): Fact => ({ label: x.label, value: text(x), testID: "round-line-" + x.key });
  return (
    <SumPanel testID="round-money" items={[
      ...roundMoneyRows(round.money).map(line),
      held.length ? { label: past ? was + owes : closing < 0 ? "صار لك عند الإدارة" : "صار عليك للإدارة", value: say.bare(Math.abs(closing)), testID: "round-closing" } : { label: was + owes, value: say.m(Math.abs(closing)), total: true, testID: "round-closing" },
      ...held.map(line),
      held.length > 0 && { label: was + "يجب أن يكون معك", value: say.m(Math.max(Number(round.cash!.held), 0)), total: true, testID: "round-held" },
    ]} />
  );
}

/** What was expected, what he counted, and the difference, told by its word as well as its colour. */
export function CountResult({ count, say }: { count: Pick<CashCount, "expected" | "total" | "gap">; say: Say }) {
  const gap = Number(count.gap);
  return <ThreeParts testID="round-result" parts={[
    { label: "المتوقع", value: say.bare(Math.max(Number(count.expected), 0)), testID: "round-result-expected" }, { label: "عددت", value: say.bare(Number(count.total)), testID: "round-result-counted" },
    { label: !gap ? "الفرق" : gap < 0 ? "ينقصك" : "معك زيادة", value: !gap ? "مطابق" : say.bare(Math.abs(gap)), tone: !gap ? "good" : gap < 0 ? "bad" : "warn", testID: "round-result-gap" }]} />;
}

const reasonIcon = (go: GapReason["go"]) => !go ? "clock" : ({ order: "search", round: "clock", peer: "swap", pickups: "handcash", payments: "payoutleft", own: "wallet", count: "calc" } as const)[go.to];
/** Where the difference may come from: questions out of the round's own records, never a verdict. */
export function GapReasons({ reasons, onGo }: { reasons: GapReason[]; onGo: (go: NonNullable<GapReason["go"]>) => void }) {
  const c = useLeaf(), none: GapReason = { key: "none", title: "لا حركة واحدة تفسّر هذا الفرق", detail: "أعد عدّ الفئات الكبيرة أولاً، ثم راجع حركات الجولة", go: { to: "count" } };
  return (
    <View testID="round-reasons">
      <Section title="من أين الفرق؟" end="من سجل جولتك" />
      <Rows>{(reasons.length ? reasons : [none]).map((r, i) => <Row key={r.key} testID={"round-reason-" + r.key} icon={reasonIcon(r.go)} tone={!i && reasons.length ? "warn" : undefined} title={r.title} note={r.detail} onPress={r.go ? () => onGo(r.go!) : undefined} />)}</Rows>
      <L size={13} color={c.muted} style={{ marginTop: 8 }}>احتمالات للمراجعة، وليست حكماً.</L>
    </View>
  );
}

/** What stays with him: the orders and the parcels, each group by its count. `closed`: its round is over already. */
export function stillRows(p: RoundSummary, left: ReturnType<typeof stillInRound>, m: (n: number) => string, closed: boolean) {
  const away = p.cash ? p.cash.handed + p.cash.given : 0, returns = p.returns?.length ?? 0, later = (p.postponed?.length ?? 0) + left.later.length, wait = (p.pendingPayments?.length ?? 0) + (p.pendingPeer?.length ?? 0);
  return [
    { kind: "open" as const, icon: "motorcycle", tone: "warn" as const, label: `${countAr(left.open.length, ORDERS)} دون تسليم`, detail: closed ? "" : left.open.length === 1 ? "ينتقل إلى جولتك التالية" : "تنتقل إلى جولتك التالية", n: left.open.length },
    { kind: "returns" as const, icon: "undo", tone: "warn" as const, label: `${countAr(returns, BAGS)} إلى الإدارة`, detail: closed ? "" : "تبقى معك حتى تستلمها الإدارة", n: returns },
    { kind: "postponed" as const, icon: "calendar", tone: undefined, label: `${countAr(later, ORDERS)} للمتابعة أو التأجيل`, detail: "", n: later },
    { kind: "pending" as const, icon: "hourglass", tone: undefined, label: `${countAr(wait, MOVES)} بانتظار التأكيد`, detail: !closed && away > 0 ? `${m(away)} ليست ضمن ما يجب أن يكون معك` : "", n: wait },
  ].filter((x) => x.n);
}
const BAGS = { one: "كيس واحد تعيده", two: "كيسان تعيدهما", few: "أكياس تعيدها", many: "كيساً تعيده" };

// ───────── The lists behind the numbers ─────────
/** The list of the round he has open. One he left for a record of it opens again when he is back: `covered` while the record lies over
 *  the page, or with the page itself after another page. */
export function useRoundList(lists: Map<string, RoundListKind>, place: string, covered: boolean) {
  const [list, setList] = useState<RoundListKind | null>(() => lists.get(place) ?? null);
  useEffect(() => {
    if (covered) return;
    const was = lists.get(place);
    lists.delete(place);
    if (was) queueMicrotask(() => setList(was));
  }, [covered, lists, place]);
  const leaveList = () => { if (list) lists.set(place, list); setList(null); };
  return { list, setList, leaveList };
}
export type RoundListKind = "delivered" | "wages" | "open" | "postponed" | "returns" | "pending";
const listTitle: Record<RoundListKind, [string, string?]> = {
  delivered: ["ما سلّمته في الجولة"], wages: ["أجورك في الجولة", "لك وحدك، وليست مما عليك للإدارة"], open: ["لم تُسلَّم بعد", "تنتقل إلى جولتك التالية"], postponed: ["للمتابعة أو التأجيل"],
  returns: ["أكياس تعيدها", "تُثبَّت إعادتها عندما تستلمها الإدارة"], pending: ["تنتظر التأكيد"],
};
const methodText: Record<RoundMethod, string> = { cash: "نقداً", sham: "بشام كاش", admin: "دُفع للإدارة", wallet: "من الرصيد", shipping: "عبر شركة الشحن" };

export function RoundList({ kind, round, open = [], later = [], say, onOrder, onPeer, onPayments, onClose, onLeave }: {
  kind: RoundListKind; round: RoundSummary; open?: Order[]; later?: Order[]; say: Say;
  onOrder: (id: string) => void; onPeer?: (kind: "cash" | "stock", id: string) => void; onPayments?: () => void; onClose: () => void;
  /** He opens one of its rows: the way back finds the list open again. */
  onLeave: () => void;
}) {
  const { m, bare } = say, [title, detail] = listTitle[kind];
  const leave = (then: () => void) => () => { onLeave(); then(); };
  const row = (id: string, no: number, name: string, place: string, more: { amount?: string; tone?: NumberTone; lines?: OrderLine[] } = {}) =>
    <OrderRow key={id} testID={"round-item-" + id} no={no} name={name} place={place || undefined} {...more} label={[`الطلب ${no}`, name, place, more.amount].filter(Boolean).join("، ")} onPress={leave(() => onOrder(id))} />;
  const peers = round.pendingPeer ?? [], payments = round.pendingPayments ?? [];
  const empty = (kind === "delivered" ? round.delivered : kind === "open" ? open : kind === "postponed" ? [...round.postponed, ...later] : kind === "returns" ? round.returns
    : kind === "pending" ? [...peers, ...payments] : [1]).length === 0;
  return (
    <MoneyWindow testID={"round-list-" + kind} title={title} detail={detail} onClose={onClose} footer={<LeafButton kind="second" label="حسناً" onPress={onClose} />}>
      {empty && <Empty title="لا شيء هنا" detail="" />}
      {kind === "delivered" && !empty && (
        <View style={{ gap: 8 }}>
          {/* These two stand in the statement: the list adds up to them. */}
          <SumPanel items={[{ label: "دخل عهدتك منها", value: m(Number(round.money.collections)) }, round.wages && { label: "أجورك منها", value: m(Number(round.wages.orders)) }]} />
          <View>{round.delivered.map((x) => row(x.order_id, x.order_no, x.customer, [clock(x.at), x.method && methodText[x.method]].filter(Boolean).join("، "),
            { amount: Number(x.amount) < 0 ? signed(x.amount, bare) : bare(x.amount), tone: "done", lines: x.fee ? [{ icon: "wallet", tone: "quiet", text: `أجرتك ${m(x.fee)}` }] : undefined }))}</View>
        </View>
      )}
      {kind === "wages" && round.wages && <WageList wages={round.wages} own={ownMoney(round)} say={say} />}
      {kind === "open" && <View>{open.map((o) => row(o.id, o.order_no, o.customer_name, statusLook(o).label))}</View>}
      {kind === "postponed" && <View>
        {round.postponed.map((x) => row(x.order_id, x.order_no, x.customer, windowLabel(x.deliver_from, x.deliver_to), { tone: "wait", lines: [{ icon: x.confirmed ? "check" : "clock", tone: x.confirmed ? "quiet" : "warn", text: x.confirmed ? "موعد مؤكد" : "موعد مقترح" }] }))}
        {later.map((o) => row(o.id, o.order_no, o.customer_name, statusLook(o).label, { tone: "wait" }))}
      </View>}
      {kind === "returns" && !empty && <View>
        <L size={14}>خرجت معك ثم أُلغيت أو أُرجعت.</L>
        {round.returns.map((x) => row(x.order_id, x.order_no, x.customer, countAr(x.pieces, PIECES), { tone: "off", lines: [{ icon: "undo", tone: "bad", text: x.status === "returned" ? "مرتجع" : "ملغى" }] }))}</View>}
      {kind === "pending" && !empty && (
        <Rows>
          {payments.map((x) => <Row key={x.id} testID={"round-item-" + x.id} icon="hourglass" title={`${x.label} رقم ${x.request_no}`} note={`${clock(x.at)}، تؤكدها الإدارة. سدّدتها، فلا تعدّها مع نقدك`} end={bare(x.amount)} onPress={onPayments && leave(onPayments)} />)}
          {peers.map((x) => <Row key={x.id} testID={"round-item-" + x.id} icon="swap" title={`${x.direction === "in" ? "من" : "إلى"} ${x.party || "كابتن آخر"}`}
            note={[`${x.kind === "stock" ? "مناقلة بضاعة" : "تحويل نقد"} \u2068${x.reference}\u2069`, pendingCount(x)].filter(Boolean).join("، ")} end={x.kind === "cash" && x.amount != null ? bare(x.amount) : undefined}
            onPress={onPeer && leave(() => onPeer(x.kind === "stock" ? "stock" : "cash", x.id))} />)}
        </Rows>
      )}
    </MoneyWindow>
  );
}
function WageList({ wages, own, say: { m, bare } }: { wages: RoundWages; own: ReturnType<typeof ownMoney>; say: Say }) {
  const c = useLeaf(), small = (text: string, testID?: string) => <L key={text} testID={testID} size={14} color={c.muted} style={{ marginTop: 8 }}>{text}</L>;
  return (
    <View testID="round-wages-list">
      <SumPanel items={[...wageLines(wages).map((line) => ({ label: line.label, value: bare(line.value) })), { label: "مجموع أجورك", value: m(Number(wages.total)), total: true }]} />
      {wages.sham > 0 && small(`منها ${m(wages.sham)} وصلت إلى حسابك بشام كاش مع قيمة الطلبات.`)}
      {own.sales > 0 && small(`ولك معها ${m(own.sales)} ربح بيعك الخاص.`, "round-sales")}
      {own.before > 0 && small(`وكان لك عند الإدارة ${m(own.before)} في بداية الجولة.`)}
      {small(`${own.words} لك، وليست ضمن المطلوب للإدارة.`)}
    </View>
  );
}

/** «مطابق» · «نقص 5,000» · «دون عدّ»: how the count of a closed round ended. */
export const gapWords = (gap: number | null, say: Say) => gap === null ? "دون عدّ" : !gap ? "مطابق" : `${gap < 0 ? "نقص" : "زيادة"}${say.hidden ? "" : " " + say.bare(Math.abs(gap))}`;
export function GapWord({ gap, say }: { gap: number | null; say: Say }) {
  return <StateWord icon={gap === null ? "calc" : !gap ? "check" : "swap"} label={gapWords(gap, say)} tone={gap === null ? "plain" : !gap ? "good" : gap < 0 ? "bad" : "warn"} />;
}
/** What the administration wrote on a statement of before 29 December 2026. */
export function Written({ title, children }: { title: string; children: string }) {
  return <Ground style={{ paddingVertical: 14, paddingHorizontal: 18 }}><L weight={700}>{title}</L><L>{children}</L></Ground>;
}
