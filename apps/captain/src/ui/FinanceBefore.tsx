// «حسابي» and its three lists on a server that has no log of movements yet: the same page of the approved design with what that server gives.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Keys, L, LeafButton, LeafPage, MoneyLead, MoneyRow, Note, PageScroll, PaperPage, Pocket, Row, Rows, Section, useLeaf } from "@naturecare/ui";
import { ORDERS, countAr } from "../domain/arabic";
import { cashPaid, walletFee } from "../domain/model";
import { accountFigures, dayWords, groupDays } from "../domain/money-view";
import { damascusDay, shiftDay } from "../domain/operations34";
import type { Snapshot, Statement } from "../domain/types";
import { api } from "../services/api";
import { vault } from "../services/vault";
import type { Refresh } from "./motion";
import { useHouseTools } from "./Shell";
import { Empty } from "./primitives";
import { AccountLead, LeadActions, Ways, type AccountWays } from "./Finance";
import { DayBars } from "./FinanceWindows";
import { EyeTool, Failure, LinesLoading, signed, useSay, moment, hour } from "./MoneyKit";

export type Before = "orders" | "pay" | "fees";
const names: Record<Before, string> = { orders: "الطلبات المسلّمة", pay: "الدفعات المسددة", fees: "أجور التوصيل" };

export function AccountScreen({ data, hidden, contact, version, refresh, pickupsOpen = 0, investOpen = 0, onToggleHidden, onLedger, ...ways }: AccountWays & {
  data: Snapshot; hidden: boolean; contact: string; version: string; refresh?: Refresh; pickupsOpen?: number; investOpen?: number; onToggleHidden: () => void; onLedger: (section: Before) => void;
}) {
  const c = useLeaf(), currency = data.settings.currency || "", say = useSay(currency, hidden), { bell } = useHouseTools(), b = data.balance, figures = b ? accountFigures({ balance: Number(b.balance) }, null) : null, peer = Number(b?.peer_net ?? 0);
  const [days] = useState(() => { const today = damascusDay(); return Array.from({ length: 7 }, (_, i) => shiftDay(today, -i)); });
  const done = data.orders.filter((o) => o.status === "delivered" && o.delivered_at).map((o) => damascusDay(o.delivered_at!));
  return (
    <LeafPage testID="account-screen" title="حسابي" titleTestID="page-title" tone={figures?.state === "clear" ? "done" : figures?.state === "theirs" ? "free" : ""} sub={data.savedAt ? "محدّث " + hour(data.savedAt) : undefined} tools={[<EyeTool key="eye" hidden={hidden} onPress={onToggleHidden} />, bell]} refresh={refresh}
      lead={<AccountLead figures={figures} say={say} ready={!!figures} failed={!figures} />} action={<LeadActions owed={!figures || figures.owed > 0} onPay={ways.onPay} onLedger={() => onLedger("orders")} name="الطلبات المسلّمة" />}>
      <View style={{ gap: 12 }}>
        <Pocket mine testID="wages-card" title="لك أنت" value={Number(b?.fees_total ?? 0)} word={b ? undefined : "لم تصل بعد"} hidden={hidden} currency={currency} note="أجور توصيلك، وليست مما عليك" label={`أجورك: ${b ? say.m(Number(b.fees_total ?? 0)) : "لم تصل بعد"}`} onPress={() => onLedger("fees")} />
        <Keys label="أفعال على العهدة" items={[
          { icon: "edit", label: "سجّل مصروفاً", name: "سجّل مصروف عمل دفعته لغير الإدارة", testID: "quick-expense", onPress: ways.onExpense },
          !!ways.onPeer && { icon: "swap", label: "نقد لكابتن", name: "سلّم نقداً لكابتن", testID: "finance-peer-transfer", onPress: ways.onPeer },
          { icon: "receipt", label: "ما سدّدته", testID: "account-payment-requests", onPress: ways.onPayments },
        ]} />
      </View>
      <Ways ways={ways} pickupsOpen={pickupsOpen} investOpen={investOpen} records={
        <>
          <Section title="مما حُسبت عهدتك" />
          <Rows>
            <Row icon="box" title={names.orders} label="مجموع الطلبات المسلّمة" note={`${say.m(Number(b?.delivered_total ?? 0))}، ${countAr(Number(b?.delivered_count ?? 0), ORDERS)}`} onPress={() => onLedger("orders")} />
            <Row icon="cash" title={names.pay} label="مجموع الدفعات المسددة" note={b ? say.m(cashPaid(b, data.payments)) : undefined} onPress={() => onLedger("pay")} />
            <Row icon="motorcycle" title={names.fees} label="مجموع أجور التوصيل" note={say.m(Number(b?.fees_total ?? 0))} onPress={() => onLedger("fees")} />
            {!!peer && <Row icon="swap" title="صافي تحويلات العهدة بين الكباتن" note={`${signed(peer, say.m)}، وهو داخل في ما عليك`} />}
          </Rows>
          <DayBars today={days[0]} days={days.map((day) => ({ day, delivered: done.filter((x) => x === day).length }))} />
          <Section title="آخر الدفعات" />
          {data.payments.length ? data.payments.slice(0, 5).map((p) => <MoneyRow key={p.id} title="دفعة مسددة" lines={[moment(p.created_at), p.note]} amount={say.bare(Number(p.amount))} />) : <L color={c.muted}>لا دفعات بعد.</L>}
        </>
      } />
      <L center size={13} color={c.muted} style={{ marginTop: 24 }}>{data.captain.name}، {contact}</L><L center size={13} color={c.muted}>{version}</L>
    </LeafPage>
  );
}

/** What one of the three sums is made of, day by day. */
export function LedgerScreen({ data, section, hidden, readonly, onBack, onOrder }: { data: Snapshot; section: Before; hidden: boolean; readonly: boolean; onBack: () => void; onOrder: (id: string) => void }) {
  const [statement, setStatement] = useState<Statement | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(""), [limit, setLimit] = useState(50), [retry, setRetry] = useState(0), [today] = useState(() => damascusDay());
  useEffect(() => {
    let alive = true;
    queueMicrotask(() => { if (alive) { setLoading(true); setError(""); } });
    const key = "private:" + data.owner + ":statement";
    void (async () => {
      try {
        if (readonly) {
          const cached = await vault.get<Statement>(key);
          if (alive) { setStatement(cached); setError("آخر بيانات محفوظة على الجهاز"); }
          return;
        }
        const result = await api.statement(data.captain.id);
        if (alive) { setStatement(result); await vault.set(key, result); }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "تعذّر تحميل الكشف الكامل");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [data.owner, data.captain.id, section, readonly, retry]);
  const pay = section === "pay", fees = section === "fees", currency = data.settings.currency || "", say = useSay(currency, hidden);
  const records: any[] = pay ? statement?.payments || data.payments : (fees ? statement?.wage_rows : undefined) || statement?.orders || data.orders.filter((o) => o.status === "delivered");
  const at = (r: any) => (pay ? r.created_at : r.delivered_at || r.status_at || r.created_at) as string;
  const amount = (r: any) => Number(pay ? r.amount : fees ? r.delivery_fee : (r.owed_amount ?? r.items_total)) || 0;
  // A wallet order's fee settles the company due without cash (#91): listed apart, never in a cash total.
  const fee = (r: any) => pay && walletFee(r);
  const still = (r: any) => pay || ["reward_delivery_fee", "exchange_fee", "exchange_cash"].includes(r.kind);
  const title = (r: any) => r.kind === "exchange_fee" ? `أجرة التبديل ${r.exchange_no}` : r.kind === "exchange_cash" ? `فرق التبديل ${r.exchange_no}` : r.kind === "reward_delivery_fee" ? `أجرة توصيل الهدية ${r.reward_no}، ${r.customer_name}`
    : fee(r) || r.kind === "wallet_delivery_fee" ? "أجرة طلب مدفوع من الرصيد" : pay ? "دفعة مسددة" : `الطلب ${r.order_no}، ${r.customer_name}`;
  const ordered = records.slice().sort((a, b) => Date.parse(at(b)) - Date.parse(at(a))), days = groupDays(ordered.slice(0, limit).map((r) => ({ at: at(r), amount: fee(r) ? 0 : amount(r), r })));
  const b = statement?.balance || data.balance, total = pay ? (b ? cashPaid(b, records) : undefined) : b?.[fees ? "fees_total" : "delivered_total"];
  return (
    <PaperPage testID="ledger-before" title={names[section]} titleTestID="page-title" back={onBack} backLabel="رجوع إلى حسابي">
      <PageScroll>
        <MoneyLead label={"مجموع " + names[section]} value={Number(total ?? 0)} hidden={hidden} currency={currency} sentence={!statement ? "تظهر أحدث التفاصيل المتاحة إلى حين تحميل الكشف الكامل." : undefined} />
        {!!error && <View style={{ marginTop: 12 }}>{readonly ? <Note icon="clock" tone="info">{error}</Note> : <Failure onRetry={() => setRetry(retry + 1)}>{error}</Failure>}</View>}
        {loading && <LinesLoading label="جارٍ تحميل كشف الحساب الكامل" count={records.length ? 1 : 3} />}
        {days.map((g) => (
          <View key={g.day}><Section title={dayWords(g.day, today)} end={say.m(g.net)} />
            {g.rows.map(({ r }) => <MoneyRow key={r.id} title={title(r)} lines={[hour(at(r)), r.note]} amount={say.bare(amount(r))} onPress={still(r) ? undefined : () => onOrder(r.order_id || r.id)} />)}</View>
        ))}
        {ordered.length > limit && <LeafButton label="اعرض المزيد" kind="second" onPress={() => setLimit(limit + 50)} style={{ marginTop: 16 }} />}
        {!loading && !error && !records.length && <Empty icon="receipt" title="لا شيء هنا بعد" detail="يظهر هنا مع أول تسليم أو دفعة." />}
      </PageScroll>
    </PaperPage>
  );
}
