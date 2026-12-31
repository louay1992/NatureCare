// What stands behind the figures of «حسابي», each in a window: how the custody was reached, his wages, and how his customers paid. The three
// speak of a period, and every step opens the movements it is made of.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Facts, Ground, L, LeafButton, MoneyLead, MoneyRow, MoneySteps, Note, Section, useLeaf, type MoneyStep } from "@naturecare/ui";
import { api } from "../services/api";
import { ORDERS, countAr } from "../domain/arabic";
import { MOVES, dayWords, type Span } from "../domain/money-view";
import { balanced, custodySteps, investSummary, stepsGap, type AccountOverview } from "../domain/operations34";
import type { PaymentBreakdown } from "../domain/types";
import { useLiveRevision } from "../services/liveBus";
import { PeriodChips, usePeriod, type PeriodState } from "./Period";
import { Failure, FigureLoading, LinesLoading, MoneyWindow, signedText, useShown, moment, type Say } from "./MoneyKit";

type LedgerQuery = Span & { kind?: string | null };
type Ask = { say: Say; start?: Span; onClose: () => void };

/** The account over the chosen period; what was read last stays while the next is fetched. */
export function usePeriodOverview(period: PeriodState, given?: AccountOverview | null) {
  const { from, to } = period.span, [o, setO] = useState<AccountOverview | null>(given ?? null), [state, setState] = useState<"loading" | "ready" | "failed">(given ? "ready" : "loading"), [turn, again] = useState(0), revision = useLiveRevision("money");
  useEffect(() => {
    let alive = true;
    queueMicrotask(() => { if (alive) setState("loading"); });
    api.accountOverview(from, to).then((x) => { if (alive) { setO(x); setState("ready"); } }, () => { if (alive) setState("failed"); });
    return () => { alive = false; };
  }, [from, to, turn, revision]);
  return { o, state, retry: () => again((n) => n + 1) };
}

const stepWords: Record<string, [string, string?]> = {
  opening: ["كانت في البداية"], orders: ["تحصيل الطلبات", "collection"], pickups: ["طلبات قبض دفعتها", "pickup_payout"], payments: ["تسديدات اعتمدتها الإدارة", "admin_payment"], exchange_fees: ["أجور التبديل", "exchange_fee"],
  exchange_cash: ["فروق التبديل", "exchange_cash"], telecom: ["خدمات الاتصالات", "telecom"], fees: ["أجور طلبات مدفوعة من الرصيد", "wallet_delivery_fee"], reward_fees: ["أجور هدايا المسوّقات", "reward_delivery_fee"],
  peer_in: ["نقد استلمته من كباتن", "peer_in"], peer_out: ["نقد سلّمته لكباتن", "peer_out"], adjust: ["تسويات ومرتجعات", "adjustment"], invest: ["إيداعات محفظة استلمتها", "invest_deposit"],
};

/** «كيف حُسب؟»: from what he began with to what is on him now, each step beginning where the one before it ended. */
export function HowWindow({ say, start, waiting = 0, reserved = 0, onLedger, onClose }: Ask & { waiting?: number; reserved?: number; onLedger: (q: LedgerQuery) => void }) {
  const c = useLeaf(), period = usePeriod("today", start), { o, state, retry } = usePeriodOverview(period), { m, hidden } = say, today = period.span.to === period.today;
  const steps = o ? custodySteps(o) : [], whole = !!o && balanced({ opening: o.opening, closing: o.closing, day: o.flow }) && stepsGap(steps) === 0;
  const invest = o ? investSummary(o.invest_deposits) : null;
  const items: MoneyStep[] = steps.filter((x) => x.kind === "start" || x.kind === "total" || x.value !== 0).map((x) => {
    const down = x.kind === "minus" || (x.kind === "signed" && x.value < 0), end = x.kind === "start" || x.kind === "total", [label, kind] = stepWords[x.key] ?? ["حركات أخرى"], value = end ? x.value : Math.abs(x.value);
    const count = x.key === "orders" ? o?.orders.count : x.key === "pickups" ? o?.pickups.count : x.key === "payments" ? o?.payments.count : x.key === "invest" ? o?.invest_deposits?.count : x.key === "adjust" ? o?.adjustments?.count : 0;
    return { key: x.key, value, note: Number(count) > 1 ? countAr(Number(count), MOVES) : undefined, kind: end ? "end" : down ? "down" : "up", text: end ? m(x.value) : signedText(down ? "−" : "+", m(value)),
      label: x.key === "closing" ? (today ? "عليك الآن" : "في نهاية الفترة") : x.key === "invest" && invest?.sign ? "تصحيح إيداعات المحفظة" : label,
      onPress: end ? undefined : () => { onClose(); onLedger({ ...period.span, kind: x.key === "invest" && invest?.sign ? null : kind ?? null }); } };
  });
  return (
    <MoneyWindow title="كيف حُسبت عهدتك؟" detail={period.words} onClose={onClose} footer={<LeafButton label="فهمت" kind="second" onPress={onClose} />}>
      <PeriodChips value={period} />
      {!o ? (state === "failed" ? <View style={{ marginTop: 14 }}><Failure title="لم يُحسب بعد" onRetry={retry}>تعذّر الوصول إلى الأرقام. عهدتك لم تتغيّر.</Failure></View> : <LinesLoading label="جارٍ الحساب" count={4} />) : (
        <View style={{ opacity: state === "loading" ? 0.55 : 1, gap: 12, marginTop: 10 }}>
          <MoneySteps testID="how-waterfall" items={items} hidden={hidden} />
          {state === "failed" && <Failure onRetry={retry}>تعذّر تحديث الأرقام. هذه آخر أرقام وصلت.</Failure>}
          {whole ? <Note testID="how-balanced" icon="checkc" tone="good" title="المجموع مطابق">البداية وما زاد وما نقص تساوي النهاية.</Note>
            : <Note testID="how-gap" icon="unavailable" tone="warn" title="الحركات لم تكتمل لهذه الفترة" action={<LeafButton label="افتح حركات العهدة" kind="text" size="small" onPress={() => { onClose(); onLedger(period.span); }} />}>افتحها لترى كل قيد، وراجع الإدارة إن بقي فرق.</Note>}
          {today && (waiting > 0 || reserved > 0) && (
            <View><Section title="ما لم ينقص منها بعد" />
              <Ground style={{ paddingVertical: 6, paddingHorizontal: 18 }}><Facts items={[waiting > 0 && { label: "سدّدته وينتظر الموافقة", value: m(waiting) }, reserved > 0 && { label: "سلّمته لكابتن وينتظر تأكيده", value: m(reserved) }]} /></Ground></View>
          )}
          <L size={13} color={c.muted}>طلب القبض ينقص العهدة بقيمته كاملة مرة واحدة.{Number(o.invest_deposits?.total) ? " وإيداع المحفظة يزيدها بما استلمته مرة واحدة." : ""} أجورك خارج هذا الحساب، وما دفعه الزبون للإدارة مباشرة لا يدخله.</L>
          {!!o.backfilled_until && <L size={13} color={c.muted}>الحركات حتى {moment(o.backfilled_until)} منقولة من السجل السابق بقيمها الحالية.</L>}
        </View>
      )}
    </MoneyWindow>
  );
}

/** What he delivered each day, the newest first: a word and a bar, never a bar alone. */
export function DayBars({ days, today }: { days: { day: string; delivered: number }[]; today: string }) {
  const c = useLeaf(), most = Math.max(1, ...days.map((d) => d.delivered));
  return (
    <View testID="deliveries-card"><Section title="ما سلّمته كل يوم" end={countAr(days.reduce((n, d) => n + d.delivered, 0), ORDERS)} />
      <Ground style={{ paddingVertical: 6, paddingHorizontal: 18 }}>
        {days.map((d) => (
          <View key={d.day} accessible accessibilityLabel={`${dayWords(d.day, today)}: ${d.delivered ? countAr(d.delivered, ORDERS) : "لا تسليم"}`} style={{ minHeight: 54, justifyContent: "center", gap: 6, paddingVertical: 8 }}>
            <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", gap: 12 }}><L weight={600}>{dayWords(d.day, today)}</L><L size={14} color={c.muted}>{d.delivered ? countAr(d.delivered, ORDERS) : "لا تسليم"}</L></View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: c.tint, flexDirection: "row-reverse", overflow: "hidden" }}><View style={{ width: `${(d.delivered / most) * 100}%`, borderRadius: 3, borderBottomLeftRadius: 1, backgroundColor: c.action }} /></View>
          </View>
        ))}
      </Ground></View>
  );
}

/** «أجورك»: his own, never a part of what he owes. */
export function WagesWindow({ say, start, onStatement, onClose }: Ask & { onStatement: () => void }) {
  const period = usePeriod("today", start), { o, state, retry } = usePeriodOverview(period), shown = useShown(say.hidden), m = (n: number) => (shown.hide ? "••••" : say.m(n));
  const delivery = Number(o?.wages.delivery ?? 0), pickup = Number(o?.wages.pickup ?? 0), days = [...(o?.days ?? [])].reverse();
  return (
    <MoneyWindow title="أجورك" detail="لك وحدك، وليست مما عليك للإدارة" onClose={onClose} footer={<LeafButton label="كشف الأجور" icon="receipt" kind="second" testID="wages-statement" onPress={() => { onClose(); onStatement(); }} />}>
      <PeriodChips value={period} />
      {!o ? (state === "failed" ? <View style={{ marginTop: 14 }}><Failure title="لم تصل أجورك بعد" onRetry={retry}>تعذّر الوصول إلى الأرقام.</Failure></View> : <FigureLoading label="جارٍ تحميل أجورك" />) : (
        <View style={{ opacity: state === "loading" ? 0.55 : 1 }}>
          <MoneyLead testID="wages-total" label={period.words} end={shown.eye(true)} value={delivery + pickup} hidden={shown.hide} currency={say.currency} size={48} name="أجورك"
            sentence={delivery + pickup ? `توصيل ${m(delivery)}${pickup ? `، وقبض ${m(pickup)}` : ""}` : "لا أجور في هذه الفترة بعد."} />
          {state === "failed" && <View style={{ marginTop: 12 }}><Failure onRetry={retry}>تعذّر تحديث الأرقام. هذه آخر أرقام وصلت.</Failure></View>}
          {!!days.length && (
            <DayBars days={days} today={period.today} />
          )}
        </View>
      )}
    </MoneyWindow>
  );
}

/** «كيف دفع زبائنك»: what reached his hand, what reached his Sham Cash and what went straight to the administration. */
export function PaidWindow({ say, start, onLedger, onClose }: Ask & { onLedger: (q: LedgerQuery) => void }) {
  const c = useLeaf(), period = usePeriod("today", start), { from, to } = period.span, [pay, setPay] = useState<PaymentBreakdown | null | undefined>(), [state, setState] = useState<"loading" | "ready" | "failed">("loading"), [turn, again] = useState(0), revision = useLiveRevision("money"), { m, bare, hidden } = say;
  useEffect(() => {
    let alive = true;
    queueMicrotask(() => { if (alive) setState("loading"); });
    api.paymentBreakdown(from, to).then((x) => { if (alive) { setPay(x ?? null); setState("ready"); } }, () => { if (alive) setState("failed"); });
    return () => { alive = false; };
  }, [from, to, turn, revision]);
  const methods = pay?.methods.filter((x) => x.orders > 0) ?? [];
  return (
    <MoneyWindow testID="payment-breakdown-window" title="كيف دفع زبائنك" detail="نقداً أو بشام كاش أو إلى الإدارة مباشرة" onClose={onClose}
      footer={<LeafButton label="حركات العهدة" icon="receipt" kind="second" onPress={() => { onClose(); onLedger({ from, to }); }} />}>
      <PeriodChips value={period} />
      {pay === undefined ? (state === "failed" ? <View style={{ marginTop: 14 }}><Failure onRetry={() => again((n) => n + 1)}>تعذّر الوصول إلى طرق الدفع.</Failure></View> : <LinesLoading label="جارٍ تحميل طرق الدفع" />)
        : !pay ? <L color={c.muted} style={{ marginTop: 16 }}>لا تفصيل لطرق الدفع في هذه النسخة من الخادم.</L> : (
          <View style={{ opacity: state === "loading" ? 0.55 : 1 }}>
            <MoneyLead label="استلمته من زبائنك" value={Number(pay.totals.received)} hidden={hidden} currency={say.currency} size={48}
              sentence={!methods.length ? "لا طلبات مسلّمة في هذه الفترة." : pay.totals.received_admin ? `ووصل ${m(pay.totals.received_admin)} للإدارة مباشرة، فلا يدخل عهدتك.` : undefined} />
            {state === "failed" && <View style={{ marginTop: 12 }}><Failure onRetry={() => again((n) => n + 1)}>تعذّر تحديث الأرقام. هذه آخر أرقام وصلت.</Failure></View>}
            <View style={{ marginTop: 10 }}>{methods.map((x) => (
              <MoneyRow key={x.method} testID={"payment-method-" + x.method} title={x.label} amount={bare(x.received_admin ? x.received_admin : x.received)}
                lines={[`${countAr(x.orders, ORDERS)}. للإدارة ${bare(x.company)}، وأجورك ${bare(x.wages)}`, x.door_fees > 0 && `من أجورك ${bare(x.door_fees)} للتوصيل إلى المنزل`, !!x.received_admin && "وصل للإدارة مباشرة"]} />
            ))}</View>
            {pay.totals.door_orders > 0 && <L size={13} color={c.muted} style={{ marginTop: 6 }}>{countAr(pay.totals.door_orders, ORDERS)} إلى المنزل، وأجورها الإضافية {m(pay.totals.door_fees)} ضمن أجورك.</L>}
            {pay.awaiting > 0 && <View style={{ marginTop: 12 }}><Note icon="hourglass" tone="warn">{countAr(pay.awaiting, ORDERS)} بانتظار الدفع</Note></View>}
            <L size={13} color={c.muted} style={{ marginTop: 12 }}>ما استلمته في حسابك تسدّده كالنقد.</L>
          </View>
        )}
    </MoneyWindow>
  );
}
