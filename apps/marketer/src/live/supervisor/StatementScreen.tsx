// «كشفي» (brief §6): one statement of what came into and went out of her balance, newest first: each entry with what it
// was (order, voucher, challenge, or the reason), its section, its time, its amount in or out, and her balance before and
// after it; above it her balance and what is held from it now, by what holds it; below, her latest withdrawals.
// Read only (supervisor_statement): she gets no payout right of another role here.
//
// Phone first: the balance on a dark hero card, the held amount as parts that add up to it, entries as compact rows with
// tabular figures and «الأقدم» to page back. Motion: the record transition of the app on entry; an older page appends
// without moving what she already reads. Reduced motion: nothing else moves.
import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { BalanceShift, PartsBar, StatePanel } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { space } from "../../design/tokens";
import { supervisor, type StatementEntry } from "./data";
import { Updated } from "./TeamRecords";
import { useLoad } from "./useLoad";
import { heldParts, sectionLabel, statementLine } from "./earningsView";
import { FilterRail, ListCard, Line, Loading, Problem, ScreenHeader, StaleProblem, message, money } from "./parts";

const WITHDRAWAL = { pending: "قيد المراجعة", paid: "دُفع", rejected: "رُفض" } as const;

export function StatementScreen({ links, onBack, hidden }: { links?: import("../Shell").TeamControls["walletLinks"]; onBack: () => void; hidden: boolean }) {
  const first = useLoad(() => supervisor.statement(), "statement");
  const [older, setOlder] = useState<StatementEntry[]>([]);
  const [next, setNext] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const s = first.data;
  const [filter,setFilter] = useState("all");
  const visible = [...(s?.entries ?? []), ...older].filter(e => filter === "all" || statementLine(e).tone === filter);
  const mask = (n: number) => (hidden ? "••••" : money(n));
  const before = next === undefined ? s?.next_before ?? null : next;
  const loadOlder = async () => {
    if (busy || before === null) return;
    setBusy(true); setError("");
    try { const page = await supervisor.statement(before); setOlder((o) => [...o, ...page.entries]); setNext(page.next_before); }
    catch (problem) { setError(message(problem)); } finally { setBusy(false); }
  };
  const held = s ? heldParts(s.held) : undefined;
  return (
    <View style={{ flex: 1 }} testID="statement-screen">
      <ScreenHeader title="كشفي" subtitle="ما دخل رصيدكِ وما خرج منه" onBack={onBack} />
      {first.error && !s ? <Problem message={first.error} retry={first.reload} /> : !s || !held ? <Loading label="جارٍ تحميل الكشف" count={4} /> : (
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl * 3 }}>
          <Updated at={first.updatedAt} />
          {!!first.error && <StaleProblem message={first.error} retry={first.reload} testID="statement-stale" />}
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
          {!!s.entries.length && <FilterRail prefix="statement-direction" value={filter} onChange={setFilter}
            options={[{key:"all",label:"الكل"},{key:"in",label:"الإضافات"},{key:"out",label:"الخصومات"}]} />}
          {filter !== "all" && <Txt kind="caption" tone="soft">{visible.length ? "التصفية ضمن الحركات المحمّلة" : "لا نتائج ضمن الحركات المحمّلة"}</Txt>}
          {s.entries.length === 0
            ? <StatePanel title="لا حركات بعد" body="حين تُسلَّم طلبات فريقكِ أو ترسلين قسيمة أو تشترين من رصيدكِ تظهر الحركة هنا." testID="statement-empty" />
            : visible.map((e) => <EntryRow key={e.id} entry={e} hidden={hidden} />)}
          {!!error && <Problem message={error} retry={loadOlder} />}
          {before !== null && <Button variant="ghost" title="الأقدم" loading={busy} onPress={loadOlder} testID="statement-older" />}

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

function EntryRow({ entry, hidden }: { entry: StatementEntry; hidden: boolean }) {
  const l = statementLine(entry);
  const shown = hidden ? "••••" : `${l.sign}${money(l.amount)}`;
  return (
    <ListCard testID={`statement-entry-${entry.id}`} label={`${l.title}: ${l.tone === "in" ? "دخل" : "خرج"} ${hidden ? "مبلغ مخفي" : money(l.amount)}`}>
      <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "baseline", gap: space.sm }}>
        <Txt kind="body" style={{ fontWeight: "700", flexShrink: 1 }} numberOfLines={2}>{l.title}</Txt>
        <Txt kind="body" numeric tone={l.tone === "in" ? "success" : "danger"} style={{ fontWeight: "700" }}>{shown}</Txt>
      </View>
      <Txt kind="caption" tone="faint">{`${sectionLabel(entry.section)} · ${formatDate(entry.at)}`}</Txt>
      {!!entry.reason && entry.reason !== l.title && <Txt kind="small" tone="soft">{entry.reason}</Txt>}
      {!hidden && <BalanceShift label="الرصيد" before={money(l.from)} after={money(l.to)} tone={l.tone === "in" ? "up" : "down"} testID={`statement-shift-${entry.id}`} />}
    </ListCard>
  );
}
