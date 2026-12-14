// «أرباحي من الفريق» (brief §6): the supervision on her teams' orders, split into her net and the deputy's share, each as
// expected (awaited now: open orders and carrier orders not yet paid), credited and reversed in the period; then by team,
// by every marketer, and the order rows behind any figure, which add up to it. The server gives every amount
// (supervisor_earnings, supervisor_earnings_orders); this screen names and arranges them (earningsView.ts).
//
// Phone first: one column, the split as a compact table with tabular figures, the filters as segmented controls within
// thumb reach, the order list paged by «المزيد». A marketer row filters the order list in place and scrolls to it.
// Motion: the screen enters with the record transition of the app; a new answer of the table settles in with the kit's
// short fade (ScreenTransition «fade», keyed on the scope and period). Reduced motion: no fade.
import React, { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { Disclosure } from "@naturecare/ui/src/Disclosure";
import { FilterChips, PartsBar, ScreenTransition, Segmented, StatePanel } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { supervisor, type EarningsFilter, type EarningsOrder, type EarningsSplit } from "./data";
import { Updated } from "./TeamRecords";
import { useLoad } from "./useLoad";
import { earningsRows, orderStateLabel, profitChange } from "./earningsView";
import { ListCard, Line, Loading, Problem, ScreenHeader, StaleProblem, message, money } from "./parts";
import type { Period } from "./tabs";

const PERIODS = [{ key: "7", label: "7 أيام" }, { key: "30", label: "30 يوماً" }, { key: "90", label: "90 يوماً" }] as const;
const FILTERS: { key: EarningsFilter; label: string }[] = [
  { key: "all", label: "الكل" }, { key: "expected", label: "المتوقَّع" }, { key: "credited", label: "المُضاف" }, { key: "reversed", label: "المردود" },
];

export function EarningsScreen({ onBack, hidden, initialPeriod, initialTeam }: {
  onBack: () => void; hidden: boolean; initialPeriod: Period; initialTeam: string | null;
}) {
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [team, setTeam] = useState<string | null>(initialTeam);
  const [filter, setFilter] = useState<EarningsFilter>("all");
  const [member, setMember] = useState<{ id: string; name: string } | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const ordersAt = useRef(0);
  const earnings = useLoad(() => supervisor.teamEarnings(team, period), `${team ?? "all"}:${period}`);
  const e = earnings.data;
  const mask = (n: number) => (hidden ? "••••" : money(n));
  const scope = team ? e?.teams.find((t) => t.team_id === team)?.name ?? "" : "كل فرقي";
  return (
    <View style={{ flex: 1 }} testID="earnings-screen">
      <ScreenHeader title="أرباحي من الفريق" subtitle={`${scope} · ${PERIODS.find((p) => Number(p.key) === period)?.label ?? ""}`} onBack={onBack} />
      <ScrollView ref={scroll} contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl * 3 }}>
        <Segmented label="الفترة" testID="earnings-period" value={String(period) as "7" | "30" | "90"} options={[...PERIODS]}
          onChange={(k) => setPeriod(Number(k) as Period)} />
        {e && e.teams.length > 1 && (
          <Segmented label="الفريق" testID="earnings-team" value={team ?? "all"} maxInTrack={3}
            options={[{ key: "all", label: "كل فرقي" }, ...e.teams.map((t) => ({ key: t.team_id, label: t.name }))]}
            onChange={(k) => { setTeam(k === "all" ? null : k); setMember(null); }} />
        )}
        {earnings.error && !e ? <Problem message={earnings.error} retry={earnings.reload} /> : !e ? <Loading label="جارٍ حساب أرباحكِ" count={3} /> : (
          <ScreenTransition kind="fade" transitionKey={`${team ?? "all"}:${period}`}>
            <View style={{ gap: space.md }}>
              <Updated at={earnings.updatedAt} />
          {!!earnings.error && <StaleProblem message={earnings.error} retry={earnings.reload} testID="earnings-screen-stale" />}
              <SplitTable split={e.totals} mask={mask} testID="earnings-totals" />
              {!hidden && Number(e.totals.net.credited) + Number(e.totals.deputy.credited) > 0 && (
                <PartsBar testID="earnings-screen-split" label={`أُضيف من الإشراف ${money(e.totals.gross.credited)}`} parts={[
                  { key: "me", label: "صافيّ", value: Number(e.totals.net.credited), text: money(e.totals.net.credited), tone: "paid" },
                  { key: "deputy", label: "النائبة", value: Number(e.totals.deputy.credited), text: money(e.totals.deputy.credited), tone: "held" },
                ]} />
              )}
              <Txt kind="caption" tone="faint">المتوقَّع ما ينتظر الآن تسليم الطلب أو وصول مبلغ شركة الشحن، أياً كانت الفترة. المُضاف والمردود ما سُجّل في رصيدكِ خلال الفترة.</Txt>
              <WhyChanged team={team} days={period} hidden={hidden} />

              {!team && e.by_team.length > 1 && <>
                <Txt kind="heading" accessibilityRole="header">حسب الفريق</Txt>
                {e.by_team.map((t) => (
                  <ListCard key={t.team_id} testID={`earnings-team-${t.name}`} label={`${t.name}: صافيّ ${mask(t.net.credited)}`}
                    onPress={() => { setTeam(t.team_id); setMember(null); }}>
                    <Line label={`${t.name} (${t.orders} طلب)`} value={mask(t.net.credited)} strong tone="success" />
                    <Line label="متوقَّع" value={mask(t.net.expected)} />
                  </ListCard>
                ))}
              </>}

              <Txt kind="heading" accessibilityRole="header">{`حسب المسوّقة (${e.by_marketer.length})`}</Txt>
              {e.by_marketer.length === 0
                ? <StatePanel title="لا أرباح في هذه الفترة" body="حين تُسلَّم طلبات فريقكِ أو تُنشأ طلبات جديدة تظهر هنا حصتكِ منها." testID="earnings-empty" />
                : e.by_marketer.map((m) => (
                  <ListCard key={m.member_id} testID={`earnings-member-${m.member_id}`} label={`${m.name}: صافيّ ${mask(m.net.credited)}، متوقَّع ${mask(m.net.expected)}`}
                    onPress={() => { setMember({ id: m.member_id, name: m.name }); setFilter("all"); scroll.current?.scrollTo({ y: ordersAt.current, animated: true }); }}>
                    <Line label={`${m.name} (${m.orders} طلب)`} value={mask(m.net.credited)} strong tone="success" />
                    {Number(m.net.expected) > 0 && <Line label="متوقَّع" value={mask(m.net.expected)} />}
                    {Number(m.net.reversed) > 0 && <Line label="مردود" value={mask(m.net.reversed)} tone="danger" />}
                    {Number(m.deputy.credited) + Number(m.deputy.expected) > 0 && <Line label="منها للنائبة" value={mask(Number(m.deputy.credited) + Number(m.deputy.expected))} />}
                  </ListCard>
                ))}

              <View onLayout={(ev) => { ordersAt.current = ev.nativeEvent.layout.y; }} style={{ gap: space.sm }}>
                <Txt kind="heading" accessibilityRole="header">الطلبات</Txt>
                <Segmented label="حالة المبلغ" testID="earnings-filter" value={filter} options={FILTERS} onChange={(k) => setFilter(k as EarningsFilter)} />
                {member && <FilterChips items={[{ key: "member", label: member.name, spoken: `طلبات ${member.name} فقط` }]} onRemove={() => setMember(null)} testID="earnings-member-filter" />}
                <OrderRows key={`${team ?? "all"}:${member?.id ?? "all"}:${period}:${filter}`} team={team} member={member?.id ?? null} days={period} filter={filter} mask={mask} />
              </View>
            </View>
          </ScreenTransition>
        )}
      </ScrollView>
    </View>
  );
}

/** «لماذا تغيّر ربحي؟»: her net against the period before it, and each reason the server proved (pieces, the
 * supervision per piece, the deputy's share, returns, exchanges), adding up to the change. Closed, it shows the change. */
function WhyChanged({ team, days, hidden }: { team: string | null; days: number; hidden: boolean }) {
  const [open, setOpen] = useState(false);
  const change = useLoad(() => supervisor.profitChange(team, days), `${team ?? "all"}:${days}`);
  if (hidden || !change.data) return null;
  const view = profitChange(change.data, money);
  const widest = Math.max(1, ...view.reasons.map((r) => Math.abs(r.amount)));
  return (
    <Disclosure title="لماذا تغيّر ربحي؟" open={open} onToggle={() => setOpen((o) => !o)} preview={view.headline} testID="earnings-why">
      <View style={{ gap: space.sm }}>
        <Txt kind="small" tone={view.tone === "down" ? "danger" : view.tone === "up" ? "success" : "soft"} testID="earnings-why-headline">{view.headline}</Txt>
        {view.reasons.length === 0
          ? <Txt kind="caption" tone="faint">لا فرق تثبته القيود بين الفترتين.</Txt>
          : view.reasons.map((r) => (
            <View key={r.key} accessible accessibilityLabel={`${r.title}: ${r.amount < 0 ? "نقص" : "زاد"} ${money(Math.abs(r.amount))}. ${r.detail}`}
              testID={`earnings-why-${r.key}`} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "baseline", gap: space.sm }}>
                <Txt kind="small" style={{ flexShrink: 1 }}>{r.title}</Txt>
                <Txt kind="small" numeric tone={r.tone === "down" ? "danger" : "success"}>{`${r.amount < 0 ? "−" : "+"}${money(Math.abs(r.amount))}`}</Txt>
              </View>
              <ReasonBar share={Math.abs(r.amount) / widest} down={r.tone === "down"} />
              <Txt kind="caption" tone="faint">{r.detail}</Txt>
            </View>
          ))}
        <Txt kind="caption" tone="faint">تُحسب الفترتان من وقت القيد في رصيدكِ، والأسباب مجموعها فرق الصافي.</Txt>
      </View>
    </Disclosure>
  );
}

/** How much of the change one reason carries, against the largest; right-aligned, red for a fall. */
function ReasonBar({ share, down }: { share: number; down: boolean }) {
  const color = usePalette();
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: color.surfaceAlt, flexDirection: "row-reverse" }} importantForAccessibility="no-hide-descendants">
      <View style={{ width: `${Math.max(4, Math.round(share * 100))}%`, borderRadius: 3, backgroundColor: down ? color.danger : color.success }} />
    </View>
  );
}

/** Her net, the deputy's share and their total, each as expected, credited and reversed. */
function SplitTable({ split, mask, testID }: { split: EarningsSplit; mask: (n: number) => string; testID: string }) {
  const rows = earningsRows(split);
  const cell = { flex: 1, textAlign: "left" as const };
  return (
    <ListCard testID={testID}>
      <View style={{ flexDirection: "row-reverse", gap: space.sm }} importantForAccessibility="no-hide-descendants">
        <Txt kind="caption" tone="faint" style={{ flex: 1.3 }}> </Txt>
        {["المتوقَّع", "المُضاف", "المردود"].map((h) => <Txt key={h} kind="caption" tone="faint" style={cell}>{h}</Txt>)}
      </View>
      {rows.map((r) => (
        <View key={r.key} accessible accessibilityLabel={`${r.label}: متوقَّع ${mask(r.expected)}، مُضاف ${mask(r.credited)}، مردود ${mask(r.reversed)}`}
          style={{ flexDirection: "row-reverse", gap: space.sm, alignItems: "baseline" }} testID={`${testID}-${r.key}`}>
          <Txt kind="small" style={{ flex: 1.3, fontWeight: r.key === "net" ? "700" : "400" }}>{r.label}</Txt>
          <Txt kind="small" numeric style={cell}>{mask(r.expected)}</Txt>
          <Txt kind="small" numeric tone={r.key === "net" ? "success" : undefined} style={{ ...cell, fontWeight: r.key === "net" ? "700" : "400" }}>{mask(r.credited)}</Txt>
          <Txt kind="small" numeric tone={r.reversed ? "danger" : undefined} style={cell}>{mask(r.reversed)}</Txt>
        </View>
      ))}
    </ListCard>
  );
}

/** The order rows of one filter, paged; each shows what it adds to the figure above. */
function OrderRows({ team, member, days, filter, mask }: {
  team: string | null; member: string | null; days: number; filter: EarningsFilter; mask: (n: number) => string;
}) {
  const [more, setMore] = useState<EarningsOrder[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const first = useLoad(() => supervisor.earningsOrders({ team, member, days, state: filter }), `${team}:${member}:${days}:${filter}`);
  if (first.error && !first.data) return <Problem message={first.error} retry={first.reload} />;
  if (!first.data) return <Loading label="جارٍ تحميل الطلبات" count={2} />;
  const rows = [...first.data.rows, ...more];
  if (rows.length === 0) return <StatePanel title="لا طلبات هنا" body="جرّبي حالة أخرى أو فترة أطول." testID="earnings-orders-empty" />;
  const loadMore = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try { const page = await supervisor.earningsOrders({ team, member, days, state: filter }, rows.length); setMore((m) => [...m, ...page.rows]); }
    catch (problem) { setError(message(problem)); } finally { setBusy(false); }
  };
  const amount = (r: EarningsOrder) => (filter === "expected" ? r.net.expected : filter === "reversed" ? r.net.reversed
    : Number(r.net.credited) - Number(r.net.reversed) + Number(r.net.expected));
  return (
    <View style={{ gap: space.sm }} testID="earnings-orders">
      <Txt kind="caption" tone="faint">{`${rows.length} من ${first.data.total}`}</Txt>
      {rows.map((r) => (
        <ListCard key={r.order_id} testID={`earnings-order-${r.order_no}`}>
          <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "baseline", gap: space.sm }}>
            <Txt kind="body" style={{ fontWeight: "700" }}>{`#${r.order_no}`}</Txt>
            <Txt kind="body" numeric tone={filter === "reversed" ? "danger" : "success"} style={{ fontWeight: "700" }}>{mask(Number(amount(r)))}</Txt>
          </View>
          <Txt kind="small" tone="soft">{`${r.member_name ?? "—"} · ${r.team} · ${orderStateLabel(r.state)}`}</Txt>
          {Number(r.deputy.expected) + Number(r.deputy.credited) > 0 && (
            <Txt kind="caption" tone="faint">{`إشراف ${mask(Number(r.gross.expected) + Number(r.gross.credited))}، منه للنائبة ${mask(Number(r.deputy.expected) + Number(r.deputy.credited))}`}</Txt>
          )}
          <Txt kind="caption" tone="faint">{formatDate(r.at)}</Txt>
        </ListCard>
      ))}
      {!!error && <Problem message={error} retry={loadMore} />}
      {rows.length < first.data.total && <Button variant="ghost" title="المزيد" loading={busy} onPress={loadMore} testID="earnings-orders-more" />}
    </View>
  );
}
