// The end of his day on the round's page: what he still owes the administration, his count of the cash, and what stays with him. He closes the
// round himself on the page of its statement; nothing here waits for anybody.
import React, { useCallback, useEffect, useEffectEvent, useState } from "react";
import { View } from "react-native";
import { L, LeadAct, LeadMoney, LeafButton, Ground, Note, Row, Rows, Section, Squeeze, useDew, useLeaf, useLetters } from "@naturecare/ui";
import { countAr, ORDERS } from "../domain/arabic";
import { comparison, countState, moneyWith, mustHave, notesTotal, restoreCount, type CountDraft } from "../domain/round-count";
import { clock, damascusDay, dayLabel, type RoundSummary } from "../domain/operations34";
import type { Order } from "../domain/types";
import { figures } from "./OrderTag";
import { accountNotes } from "../services/accountNotes";
import { api } from "../services/api";
import { config } from "../services/config";

export const COUNT_DRAFT = "round-count";
export type ClosingState = { round?: RoundSummary; count: CountDraft | null; failed: boolean; reading: boolean; read: () => void };
/** The statement as the server has it now, read when he looks at the end of his day and again after each delivery. */
export function useClosing({ active, owner, mark, offline }: { active: boolean; owner?: string; /** Moves with everything that changes his money. */ mark: string; offline: boolean }): ClosingState {
  const [state, setState] = useState<{ owner?: string; round?: RoundSummary; count: CountDraft | null; failed: boolean; reading: boolean }>({ count: null, failed: false, reading: false });
  const read = useCallback(() => {
    if (!owner || offline || config.quickPreview) return () => {};
    let live = true;
    setState((was) => ({ ...(was.owner === owner ? was : { count: null }), owner, failed: false, reading: true }));
    void api.roundPreview().then(async (round) => {
      const count = restoreCount(await accountNotes.read(owner, COUNT_DRAFT).catch(() => null), round.from);
      if (live) setState({ owner, round, count, failed: false, reading: false });
    }).catch(() => { if (live) setState((was) => ({ ...was, failed: true, reading: false })); });
    return () => { live = false; };
  }, [owner, offline]);
  const start = useEffectEvent(() => read());
  useEffect(() => {
    if (!active) return;
    let stop = () => {};
    const soon = setTimeout(() => { stop = start(); }, 0);
    return () => { clearTimeout(soon); stop(); };
  }, [active, mark, owner, offline]);
  const mine = state.owner === owner;
  return { round: mine ? state.round : undefined, count: mine ? state.count : null, failed: state.failed, reading: state.reading, read: () => void read() };
}
/** «من 9:10 ص حتى الآن». */
export const sinceLine = (round: RoundSummary | undefined, closedAt: string | null | undefined, now: number) => {
  const from = round?.from ?? closedAt;
  return from ? `من ${damascusDay(Date.parse(from)) === damascusDay(now) ? clock(from) : `${dayLabel(from, now)} ${clock(from)}`} حتى الآن` : "حتى الآن";
};

function Soft({ children }: { children: React.ReactNode }) { return <L size={15} color={useDew().soft}>{children}</L>; }
/** The leaf of this part of the day, as the page takes it: called, not mounted. */
export function closingLead({ state, balance, hidden, shown, onShow, money, next, onNext, onRound, onCount }: {
  state: ClosingState; /** What the phone knows he owes, until the statement is here. */ balance: number; hidden: boolean; shown: boolean; onShow: () => void; money: (n: number) => string; next?: Order; onNext: (order: Order) => void; onRound: () => void; onCount: () => void;
}) {
  const { round } = state, cash = round?.cash, held = round ? moneyWith(round) : { kind: balance > 0 ? "held" as const : balance < 0 ? "owed" as const : "none" as const, value: Math.abs(balance) }, hide = hidden && !shown;
  const say = (n: number) => (hide ? "•••••" : figures(n)), wages = round?.wages?.total ?? 0;
  const lines = [
    cash && cash.handed > 0 && `عليك ${say(cash.custody)}، منها ${say(cash.handed)} تنتظر الموافقة`,
    cash && cash.given > 0 && `سلّمت كابتناً ${say(cash.given)} ولم يؤكّدها بعد`,
    cash && cash.sham > 0 && `${say(cash.sham)} من هذا الرقم في حسابك بشام كاش`,
    wages > 0 && `وأجورك ${say(wages)} لك، خارج هذا الرقم`,
  ].filter(Boolean) as string[];
  return {
    lead: (
      <View testID="close-lead" style={{ paddingTop: 14 }}>
        <L size={17} color="#FFFFFF">{held.kind === "held" ? "بقي أن تسدّد للإدارة" : held.kind === "owed" ? "بقي لك عند الإدارة" : "لا شيء عليك للإدارة"}</L>
        <LeadMoney testID="close-amount" value={held.value} hidden={hide} onShow={onShow} size={56} share={0.154} name="المبلغ المتبقي" />
        <View style={{ marginTop: 4 }}>{lines.map((line) => <Soft key={line}>{line}</Soft>)}</View>
      </View>
    ),
    action: <LeadAct testID="close-act" label={next ? `الطلب التالي:\u00a0${next.order_no}` : "راجع كشف الجولة وأغلقها"} onPress={() => (next ? onNext(next) : onRound())} side={{ icon: "calc", label: "عدّ نقدك", onPress: onCount, testID: "close-count" }} />,
  };
}

export function ClosingBody({ state, hidden, money, now, left, stopped, back, later, onRound, onCount, onPast, onLeft, onReturns, onLater }: {
  state: ClosingState; hidden: boolean; money: (n: number) => string; now: number; /** Still in the round. */ left: number; stopped: number; /** Bags he brings back. */ back: number; /** Put off or to be followed. */ later: number;
  onRound: () => void; onCount: () => void; onPast: () => void; onLeft: () => void; onReturns: () => void; onLater: () => void;
}) {
  const { round, count } = state, own = !!round?.wages?.total;
  const compared = round && count ? comparison(round, count) : null, stands = round && count ? countState(round, count) : "none", must = round?.cash ? mustHave(round.cash, count?.own ?? false) : null;
  const note = must === null ? "قارن ما معك بما يقوله الكشف" : hidden ? "قارن ما معك بما يقوله الكشف" : must > 0 ? `يجب أن تجد ${money(must)}${own ? (count?.own ? "، مع أجورك" : "، دون أجورك") : ""}` : "لا مبلغ يجب أن يكون معك";
  return (
    <View>
      {state.failed && <Note icon="info" tone="warn" title="تعذّر تحديث الكشف" style={{ marginBottom: 12 }} action={<LeafButton size="small" kind="second" label="أعد المحاولة" onPress={state.read} />}>الرقم أعلاه آخر ما يعرفه هاتفك.</Note>}
      {stands === "compared" && compared ? <CountTriple expected={compared.expected} counted={compared.total} gap={compared.gap} money={money} hidden={hidden} onPress={onCount} />
        : <Rows><Row testID="close-count-row" icon="calc" tone={stands === "stale" ? "warn" : undefined} title={stands === "stale" ? "عددت نقدك قبل آخر حركة" : stands === "started" ? "أكمل عدّ نقدك" : "عدّ نقدك"} note={stands === "started" && count && !hidden ? `وصلت إلى ${money(notesTotal(count.notes))}` : note} onPress={onCount} /></Rows>}
      {left > 0 && <Rows><Row testID="close-round-row" icon="receipt" title="راجع كشف الجولة وأغلقها" note="تستطيع إغلاقها الآن، والأفضل بعد آخر طلب" onPress={onRound} /></Rows>}
      <Section title="يبقى معك بعد الكشف" end={<LeafButton kind="text" size="small" label="كشوف سابقة" onPress={onPast} testID="close-past" />} />
      <Rows>
        {left > 0 && <Row icon="motorcycle" tone="warn" title={`بقي في جولتك ${countAr(left, ORDERS)}`} note={stopped ? `منها ${countAr(stopped, { one: "طلب متوقف", two: "طلبان متوقفان", few: "طلبات متوقفة", many: "طلبًا متوقفًا" })}` : "تبقى معك بعد الإغلاق، أو تكملها أولاً"} onPress={onLeft} testID="close-left" />}
        {back > 0 && <Row icon="undo" tone="warn" title={`${countAr(back, { one: "كيس واحد تعيده", two: "كيسان تعيدهما", few: "أكياس تعيدها", many: "كيسًا تعيده" })} إلى الإدارة`} note="خرجت معك ثم أُلغيت أو أُرجعت" onPress={onReturns} testID="close-returns" />}
        {later > 0 && <Row icon="calendar" title={`${countAr(later, ORDERS)} للمتابعة أو مؤجلة`} onPress={onLater} testID="close-later" />}
        {!left && !back && !later && <Row icon="checkc" tone="good" title="لا أكياس ولا طلبات باقية معك" />}
      </Rows>
    </View>
  );
}

/** Three figures side by side: what must be there, what he counted, and what lies between them. */
function CountTriple({ expected, counted, gap, money, hidden, onPress }: { expected: number; counted: number; gap: number; money: (n: number) => string; hidden: boolean; onPress: () => void }) {
  const c = useLeaf(), letters = useLetters(), bare = (n: number) => (hidden ? "•••" : figures(n)), word = gap < 0 ? "ينقصك" : gap > 0 ? "معك زيادة" : "مطابق", ink = gap < 0 ? c.red : gap > 0 ? c.warn : c.green;
  const cell = (label: string, value: string, color: string) => <View key={label} style={{ flexGrow: 1, flexBasis: letters > 1.3 ? "100%" : 0, minWidth: 0 }}><L size={14} color={c.muted}>{label}</L><L size={18} weight={700} color={color} numberOfLines={1}>{value}</L></View>;
  return (
    <Squeeze testID="close-counted" accessibilityRole="button" accessibilityLabel={`المتوقع ${bare(expected)}، عددت ${bare(counted)}، ${word}${gap ? ` ${bare(Math.abs(gap))}` : ""}. عدّل العدّ`} onPress={onPress}>
      <Ground style={{ paddingHorizontal: 18, paddingVertical: 13 }}><View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 10 }}>{cell("المتوقع", bare(expected), c.text)}{cell("عددت", bare(counted), c.text)}{cell(gap ? word : "النتيجة", gap ? bare(Math.abs(gap)) : "مطابق", ink)}</View></Ground>
    </Squeeze>
  );
}
