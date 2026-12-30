// «حوافز التوصيل» (owner, 8 and 13 December 2026; reference 2.62), in the approved design: the captain's delivery incentive. It runs in cycles of a
// month from the moment the administration switches it on for him, each with the plan of that moment; before the first one it says so and how it works.
// Journey: the account or the sections → his tier, his ratio on the track of the tiers and what lifts it now → the estimate, the counts (each
// opens its orders, IncentiveOrders.tsx) → the cycle ends: in review, approved (a separate entry in his incentive balance) and his, once the
// administration paid it by deducting it from his custody (owner, 12 December 2026). An earlier cycle opens over the running one, as a statement.
// Shipping orders never appear here: the server leaves them out of every number, list and alert.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { LeafButton, LeafPage, MoneyLead, Note } from "@naturecare/ui";
import { useLiveRevision } from "../services/liveBus";
import { api } from "../services/api";
import { dayName, type IncentiveAction, type IncentiveHome, type OrdersGroup } from "../domain/incentives";
import { lateOrders } from "../domain/incentive-track";
import { CycleBody, CycleLead, HowItWorks, NotYetLead, StatementBody, StatementLead, TryWindow, countOf } from "./IncentivePages";
import { InnerPages } from "./InnerPages";
import { Failure, FigureLoading, LinesLoading, useBackOnline, useSay, useShown } from "./MoneyKit";

export { AffectingOrders } from "./IncentiveOrders";
export type { IncentiveAction };
const message = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)) || "تعذّر الاتصال بالخادم";
export type GroupCounts = Partial<Record<OrdersGroup, number>>;
const NOW = "now";

export function IncentivesScreen({ hidden, readonly, onOrders, onOrder, cycle: initial = null, onCycle, refreshKey }: {
  hidden: boolean; readonly: boolean;
  /** Opens the orders of one count (or «الطلبات المؤثرة») for the cycle on screen. */ onOrders: (cycle: string, span: string, group: OrdersGroup, open: boolean, counts: GroupCounts) => void;
  onOrder?: (id: string) => void;
  /** The cycle to show first (back from its orders); null: the latest. */ cycle?: string | null;
  /** He opened another cycle: kept so the way back from its orders returns to it. */ onCycle?: (cycle: string | null) => void;
  refreshKey?: number;
}) {
  const [cycle, setCycle] = useState<string | null>(initial), key = cycle ?? NOW;
  // What was read of each cycle stays while he moves between them; every opening reads it again.
  const [homes, setHomes] = useState<Record<string, IncentiveHome | null>>({}), [errors, setErrors] = useState<Record<string, string>>({}), [pulling, setPulling] = useState(false), [trying, setTrying] = useState(false), [now, setNow] = useState(() => Date.now());
  const { hide, eye } = useShown(hidden), home = homes[key], error = errors[key] ?? "";
  const mounted = useRef(true), turn = useRef(0);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const revision = useLiveRevision("deliveries", !readonly && !cycle);
  const load = useCallback(async (which: string | null = cycle) => {
    const n = ++turn.current, at = which ?? NOW;
    try {
      const got = await api.incentives(which);
      if (!mounted.current || n !== turn.current) return;
      setHomes((all) => ({ ...all, [at]: got })); setErrors((all) => ({ ...all, [at]: "" })); setNow(Date.now());
    } catch (e) {
      if (mounted.current && n === turn.current) setErrors((all) => ({ ...all, [at]: message(e) }));
    }
  }, [cycle]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(cycle); });
    return () => { active = false; };
  }, [cycle, refreshKey, revision, load]);
  useBackOnline(readonly, !!error, () => void load());
  const pick = (next: string | null) => { setTrying(false); setCycle(next); onCycle?.(next); };

  const say = useSay(home?.summary?.currency ?? "ل.س", hide), refresh = { refreshing: pulling, onRefresh: () => { setPulling(true); void load().finally(() => { if (mounted.current) setPulling(false); }); } };
  const cy = home?.cycle, sm = home?.summary, begun = !!cy && !!sm && home!.state !== "inactive", open = begun && home!.state === "open";
  // The latest of his cycles is the screen itself; an earlier one lies over it, and the way back leads to the latest.
  const latest = begun ? Math.max(cy!.cycle_no, ...home!.history.map((h) => h.cycle_no)) === cy!.cycle_no : !cycle || cycle === homes[NOW]?.cycle?.id;
  const go = (group: OrdersGroup) => { if (cy && sm) onOrders(cy.id, cycleWords(cy), group, open, { delivered: sm.delivered, cancel_counted: sm.cancelled, late: sm.late, on_time: sm.on_time, excluded: sm.excluded }); };
  const stale = error && home !== undefined ? <View style={{ marginBottom: 12 }}><Failure testID="incentive-refresh-error" title="تعذّر التحديث" onRetry={() => load()}>{error}</Failure></View> : null;
  const kept = readonly && home ? <View style={{ marginBottom: 12 }}><Note icon="unavailable" tone="warn" title="أنت دون اتصال">أرقام محفوظة على الهاتف. تتحدث بعد عودة الاتصال.</Note></View> : null;

  const page = () => {
    if (home === undefined) return (
      <LeafPage ground title="حوافز التوصيل" titleTestID="page-title" refresh={refresh} lead={error ? <MoneyLead word="لم تصل أرقامك" sentence="لم يتغيّر شيء في حسابك." /> : <FigureLoading label="جارٍ حساب حافزك" />}>
        {error ? <Failure testID="incentive-load-error" title="تعذّر جلب حافزك" onRetry={() => load()}>{error}</Failure> : <LinesLoading label="جارٍ حساب حافزك" count={4} />}
      </LeafPage>
    );
    if (home === null) return <LeafPage ground tone="off" title="حوافز التوصيل" titleTestID="page-title" refresh={refresh} lead={<MoneyLead word="غير متاحة بعد" sentence="حدّث التطبيق أو تواصل مع الإدارة." />}>{stale}<HowItWorks /></LeafPage>;
    if (!begun) return <LeafPage ground title="حوافز التوصيل" titleTestID="page-title" refresh={refresh} lead={<NotYetLead />}>{stale}{kept}<HowItWorks /></LeafPage>;
    if (open) return (
      <LeafPage ground title="حوافز التوصيل" titleTestID="page-title" sub={`الدورة ${cy!.cycle_no}، حتى ${dayName(cy!.ends_at)}`} refresh={refresh} lead={<CycleLead sm={sm!} tiers={home.tiers} ends={cy!.ends_at} now={now} />}
        foot={sm!.late > 0 ? <LeafButton testID="incentive-affecting" icon="clock" label={`اعرض ${countOf(sm!, "late") === 1 ? "الطلب المتأخر" : countOf(sm!, "late") === 2 ? "الطلبين المتأخرين" : lateOrders(sm!.late)}`} onPress={() => go("affecting")} />
          : sm!.denominator > 0 ? <LeafButton testID="incentive-affecting" kind="second" icon="receipt" label="اعرض الطلبات المؤثرة" onPress={() => go("affecting")} /> : undefined}>
        {stale}{kept}<CycleBody home={home} say={say} eye={hidden ? eye(true) : null} onTry={() => setTrying(true)} onOrders={go} onOrder={onOrder} onCycle={pick} />
      </LeafPage>
    );
    return (
      <LeafPage ground tone={home.state === "paid" ? "done" : "wait"} title={`كشف الدورة ${cy!.cycle_no}`} titleTestID="page-title" refresh={refresh} lead={<StatementLead home={home} hide={hide} eye={eye()} currency={say.currency} />}>
        {stale}{kept}<StatementBody home={home} say={say} first={latest} past={home.history.filter((h) => h.id !== cy!.id)} onOrders={go} onOrder={onOrder} onCycle={pick} />
      </LeafPage>
    );
  };
  return (
    <View style={{ flex: 1 }} testID="incentives-screen">
      <InnerPages id={latest ? NOW : "cycle:" + key} depth={latest ? 0 : 1} back={() => pick(null)} backLabel="رجوع إلى حوافز التوصيل">{page()}</InnerPages>
      {trying && open && sm!.late > 0 && <TryWindow sm={sm!} tiers={home!.tiers} say={say} onOrders={() => { setTrying(false); go("late"); }} onClose={() => setTrying(false)} />}
    </View>
  );
}
const cycleWords = (c: { starts_at: string; ends_at: string }) => `${dayName(c.starts_at)} إلى ${dayName(c.ends_at)}`;
