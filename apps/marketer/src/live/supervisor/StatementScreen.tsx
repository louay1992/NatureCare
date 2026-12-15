// «كشفي» is the supervisor's own read-only statement, newest entries first.
// Direction applies to entries only. Balance, holds and withdrawals remain global.
import React, { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { BalanceShift, PartsBar, ScreenTransition, StatePanel } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { font, space } from "../../design/tokens";
import { rpc } from "../api";
import { supervisor, type StatementEntry, type SupervisorStatement } from "./data";
import { Updated } from "./TeamRecords";
import { useLoad } from "./useLoad";
import { heldParts, sectionLabel, statementLine } from "./earningsView";
import { statementPage, statementText, type StatementFilter } from "./statementFilter";
import { FilterRail, ListCard, Line, Loading, Problem, ScreenHeader, StaleProblem, message, money } from "./parts";

const WITHDRAWAL = { pending: "قيد المراجعة", paid: "دُفع", rejected: "رُفض" } as const;
type Summary = Pick<SupervisorStatement, "balance" | "held" | "withdrawals" | "has_telecom"> & { at?: string };
const read = (direction: StatementFilter, before?: number) => statementPage(supervisor.statement, rpc, direction, before);

export function StatementScreen({ links, onBack, hidden }: { links?: import("../Shell").TeamControls["walletLinks"]; onBack: () => void; hidden: boolean }) {
  const [filter,setFilter] = useState<StatementFilter>("all");
  const first = useLoad(() => read(filter), "statement:" + filter);
  // Keep the dated summary and controls in place while changing directions.
  // Never reuse another direction's rows, errors, cursor or in-flight request.
  const [previous,setPrevious] = useState<Summary>();
  const select = (direction: StatementFilter) => {
    if (filter === direction) return;
    if (first.data) {
      const { balance, held, withdrawals } = first.data;
      setPrevious({ balance, held, withdrawals, has_telecom:first.data.has_telecom, at:first.updatedAt });
    }
    setFilter(direction);
  };
  const s = first.data ?? previous;
  const mask = (n: number) => (hidden ? "••••" : money(n));
  const held = s ? heldParts(s.held) : undefined;
  const filters: { key: StatementFilter; label: string }[] = [
    {key:"all",label:"الكل"},{key:"in",label:"الإضافات"},{key:"out",label:"الخصومات"},
  ];
  if (s?.has_telecom || filter === "telecom") filters.push({key:"telecom",label:"خدمات الاتصالات"});
  return (
    <View style={{ flex: 1 }} testID="statement-screen">
      <ScreenHeader title="كشفي" subtitle="ما دخل رصيدكِ وما خرج منه" onBack={onBack} />
      {first.error && !s ? <Problem message={first.error} retry={first.reload} /> : !s || !held ? <Loading label="جارٍ تحميل الكشف" count={4} /> : (
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl * 3 }}>
          <Updated at={first.updatedAt ?? previous?.at} />
          {!!first.error && !!first.data && <StaleProblem message={first.error} retry={first.reload} testID="statement-stale" />}
          <ListCard testID="statement-balance">
            <Line label="رصيدي" value={mask(s.balance)} strong />
            {held.total > 0 && <Line label="محجوز منه الآن" value={mask(held.total)} tone="gold" />}
          </ListCard>
          {!hidden && held.parts.length > 0 && (
            <PartsBar testID="statement-held" label={`المحجوز ${money(held.total)}`}
              parts={held.parts.map((p) => ({ key: p.key, label: p.label, value: p.value, text: money(p.value), tone: "held" as const }))} />
          )}

          {links && <View style={{flexDirection:"row-reverse",flexWrap:"wrap",gap:space.sm}}>
            <Button small variant="secondary" title="طلبات القبض" onPress={links.pickups} />
            {links.shop && <Button small variant="secondary" title="شراء منتجات" onPress={links.shop} />}
            {links.invest && <Button small variant="secondary" title="استثماري" onPress={links.invest} />}
          </View>}
          <Txt kind="heading" accessibilityRole="header">الحركات</Txt>
          <FilterRail<StatementFilter> prefix="statement-direction" value={filter} onChange={select}
            options={filters} />
          {!first.data ? (first.error ? <Problem message={first.error} retry={first.reload}/>
            : <Loading label="جارٍ تحميل الحركات" count={2}/>) :
            <StatementRows key={first.page} direction={filter} initial={first.data} hidden={hidden} />}

          {s.withdrawals.length > 0 && <>
            <Txt kind="heading" accessibilityRole="header">طلبات السحب</Txt>
            {s.withdrawals.map((w) => (
              <ListCard key={w.id} testID="statement-withdrawal">
                <Line label={`${WITHDRAWAL[w.status] ?? w.status} · ${formatDate(w.requested_at)}`} value={mask(w.amount)} tone={w.status === "rejected" ? "danger" : undefined} />
              </ListCard>
            ))}
          </>}
        </ScrollView>
      )}
    </View>
  );
}

// A page belongs to its first answer. A delayed response cannot append to another
// filter (even after in → out → in), and double taps cannot duplicate the cursor.
function StatementRows({ direction, initial, hidden }: { direction: StatementFilter; initial: SupervisorStatement; hidden: boolean }) {
  const [entries, setEntries] = useState(initial.entries);
  const [before, setBefore] = useState(initial.next_before);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const loadOlder = async () => {
    if (running.current || before === null) return;
    running.current = true;
    setBusy(true); setError("");
    try {
      const page = await read(direction, before);
      setEntries(old => [...old,...page.entries]);
      setBefore(page.next_before);
    } catch (problem) { setError(message(problem)); }
    finally { running.current = false; setBusy(false); }
  };
  return <ScreenTransition kind="fade" transitionKey={direction} fill={false} style={{gap:space.md}}>
    {entries.length ? entries.map(e => <EntryRow key={e.id} entry={e} hidden={hidden} />)
      : direction === "all" ?
        <StatePanel title="لا حركات بعد" body="حين تُسلَّم طلبات فريقكِ أو ترسلين قسيمة أو تشترين من رصيدكِ تظهر الحركة هنا." testID="statement-empty" /> :
        <StatePanel title={direction === "telecom" ? "لا حركات اتصالات بعد" : direction === "in" ? "لا إضافات بعد" : "لا خصومات بعد"}
          body="اختاري «الكل» لعرض جميع الحركات." testID="statement-filter-empty" />}
    {error ? <Problem message={error} retry={loadOlder} /> :
      before !== null && <Button variant="ghost" title="الأقدم" loading={busy} onPress={loadOlder} testID="statement-older" />}
  </ScreenTransition>;
}

function EntryRow({ entry, hidden }: { entry: StatementEntry; hidden: boolean }) {
  const l = statementLine(entry);
  const { title, reason } = statementText(entry, hidden);
  const reservation = entry.direction === "reservation";
  const shown = hidden ? "••••" : `${l.sign}${money(l.amount)}`;
  return (
    <ListCard testID={`statement-entry-${entry.id}`} label={`${title}: ${reservation ? "تغيّر المتاح" : l.tone === "in" ? "دخل" : "خرج"} ${hidden ? "مبلغ مخفي" : money(l.amount)}`}>
      <View style={{ flexDirection: "row-reverse", flexWrap:"wrap", justifyContent: "space-between", alignItems: "baseline", gap: space.sm }}>
        <Txt kind="body" style={{ fontFamily:font.bold, flexShrink: 1 }} numberOfLines={2}>{title}</Txt>
        <Txt kind="body" numeric tone={reservation ? "warning" : l.tone === "in" ? "success" : "danger"} style={{ fontFamily:font.bold }}>{shown}</Txt>
      </View>
      <Txt kind="caption" tone="faint">{`${sectionLabel(entry.section)} · ${formatDate(entry.at)}`}</Txt>
      {!!reason && <Txt kind="small" tone="soft">{reason}</Txt>}
      {!hidden && entry.telecom && <Line label="قيمة الباقة" value={money(entry.telecom.face)} />}
      {!hidden && <BalanceShift label={reservation ? "المتاح" : "الرصيد"} before={money(l.from)} after={money(l.to)} tone={l.tone === "in" ? "up" : "down"} testID={`statement-shift-${entry.id}`} />}
    </ListCard>
  );
}
