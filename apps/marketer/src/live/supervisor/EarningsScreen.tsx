// «أرباحي من الفريق» (brief §6): the supervision on her teams' orders, split into her net and the deputy's share, each as
// expected (awaited now: open orders and carrier orders not yet paid), credited and reversed in the period; then by team,
// by every marketer, and the order rows behind any figure, which add up to it. The server gives every amount
// (supervisor_earnings, supervisor_earnings_orders); this screen names and arranges them (earningsView.ts).
//
// Phone first: one column, a settled total and a separate pending figure, the filters as segmented controls within
// thumb reach, the order list paged by «المزيد». A marketer row filters the order list in place and scrolls to it.
// Motion: the screen enters with the record transition of the app; a new earnings result settles in with the kit's
// short fade (ScreenTransition «fade», keyed on the scope and period). Reduced motion: no fade.
import React, { useRef, useState } from "react";
import { TeamScroll, TeamPageEnd } from "./TeamScroll";
import { ScrollView, View } from "react-native";
import { Disclosure } from "@naturecare/ui/src/Disclosure";
import { FilterChips, RefreshControl, ScreenTransition, Segmented, StatePanel } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { useReducedMotionSetting } from "../../design/motion";
import { ChevronLeft } from "lucide-react-native";
import { ordersCount } from "../storefront/orderToolbar";
import { rtlRow } from "../storefront/controls";
import { WebRefreshButton } from "../storefront/WebRefresh";
import { Progress } from "../plus/Progress";
import { usePalette, useJasmine } from "../../design/Theme";
import { space } from "../../design/tokens";
import { supervisor, type EarningsFilter, type EarningsOrder, type EarningsSplit } from "./data";
import { Updated } from "./TeamRecords";
import { useLoad } from "./useLoad";
import { TeamPicker } from "./TeamPicker";
import { EarningsSummary } from "./EarningsSummary";
import { orderContributions, orderStateLabel, periodNet, profitChange } from "./earningsView";
import { ListCard, Line, Loading, Problem, ScreenHeader, StaleProblem, message, money } from "./parts";
import type { Period } from "./tabs";

const PERIODS = [{ key: "7", label: "7 أيام" }, { key: "30", label: "30 يوماً" }, { key: "90", label: "90 يوماً" }] as const;
const FILTERS: { key: EarningsFilter; label: string }[] = [
  { key: "all", label: "الكل" }, { key: "expected", label: "المتوقَّع" }, { key: "credited", label: "المُضاف" }, { key: "reversed", label: "المردود" },
];

export function EarningsScreen({ onBack, hidden, initialPeriod, initialTeam }: {
  onBack: () => void; hidden: boolean; initialPeriod: Period; initialTeam: string | null;
}) {
  const reduced = useReducedMotionSetting();
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [team, setTeam] = useState<string | null>(initialTeam);
  const [filter, setFilter] = useState<EarningsFilter>("all");
  const [member, setMember] = useState<{ id: string; name: string } | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const ordersAt = useRef(0);
  const bodyAt = useRef(0);
  const earnings = useLoad(() => supervisor.teamEarnings(team, period), `${team ?? "all"}:${period}`);
  const e = earnings.data;
  const mask = (n: number) => (hidden ? "••••" : money(n));
  const scope = team ? e?.teams.find((t) => t.team_id === team)?.name ?? "" : "كل فرقي";
  return (
    <View style={{ flex: 1 }} testID="earnings-screen">
      <ScreenHeader title="أرباحي من الفريق" subtitle={[scope, PERIODS.find((p) => Number(p.key) === period)?.label].filter(Boolean).join(" · ")} onBack={onBack}
        trailing={<WebRefreshButton refreshing={earnings.loading && !!e} failed={!!earnings.error} onRefresh={earnings.reload} />} />
      <TeamScroll ref={scroll} refreshControl={<RefreshControl refreshing={earnings.loading && !!e} onRefresh={earnings.reload} />} contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl * 3 }}>
        <Segmented label="الفترة" testID="earnings-period" value={String(period) as "7" | "30" | "90"} options={[...PERIODS]}
          onChange={(k) => setPeriod(Number(k) as Period)} />
        {e && e.teams.length > 1 && (
          <TeamPicker testID="earnings-team" value={team ?? "all"}
            teams={[{ id: "all", name: "كل فرقي" }, ...e.teams.map(t => ({ id: t.team_id, name: t.name }))]}
            onChange={id => { setTeam(id === "all" ? null : id); setMember(null); }} />
        )}
        {earnings.error && !e ? <Problem message={earnings.error} retry={earnings.reload} /> : !e ? <Loading label="جارٍ حساب أرباحكِ" count={3} /> : (
          <View onLayout={(ev) => { bodyAt.current = ev.nativeEvent.layout.y; }}>
          <ScreenTransition kind="fade" fill={false} transitionKey={`${team ?? "all"}:${period}`}>
            <View style={{ gap: space.md }}>
              <Updated at={earnings.updatedAt} />
              {!!earnings.error && <StaleProblem message={earnings.error} retry={earnings.reload} testID="earnings-screen-stale" />}
              <ListCard testID="earnings-totals">
                <EarningsSummary split={e.totals} hidden={hidden} detail />
              </ListCard>
              <WhyChanged key={earnings.page} team={team} days={period} hidden={hidden} />

              {!team && e.by_team.length > 1 && <>
                <Txt kind="heading" accessibilityRole="header">حسب الفريق</Txt>
                {e.by_team.map((t) => (
                  <GroupRow key={t.team_id} name={t.name} item={t} hidden={hidden} testID={`earnings-team-${t.name}`}
                    onPress={() => { setTeam(t.team_id); setMember(null); }} />
                ))}
              </>}

              <Txt kind="heading" accessibilityRole="header">{`حسب المسوّقة (${e.by_marketer.length})`}</Txt>
              {e.by_marketer.length === 0
                ? <StatePanel title="لا أرباح في هذه الفترة" body="حين تُسلَّم طلبات فريقكِ أو تُنشأ طلبات جديدة تظهر هنا حصتكِ منها." testID="earnings-empty" />
                : e.by_marketer.map((m) => (
                  <GroupRow key={m.member_id} name={m.name} item={m} hidden={hidden} testID={`earnings-member-${m.member_id}`}
                    onPress={() => {
                      setMember({ id: m.member_id, name: m.name });
                      setFilter("all");
                      scroll.current?.scrollTo({ y: bodyAt.current + ordersAt.current, animated: !reduced });
                    }} />
                ))}

              <View onLayout={(ev) => { ordersAt.current = ev.nativeEvent.layout.y; }} style={{ gap: space.sm }}>
                <Txt kind="heading" accessibilityRole="header">الطلبات</Txt>
                <Segmented label="حالة المبلغ" testID="earnings-filter" value={filter} options={FILTERS} onChange={(k) => setFilter(k as EarningsFilter)} />
                {member && <FilterChips items={[{ key: "member", label: member.name, spoken: `طلبات ${member.name} فقط` }]} onRemove={() => setMember(null)} testID="earnings-member-filter" />}
                <Txt kind="caption" tone="soft">{filter === "expected" ? "طلبات تنتظر التسليم أو التحصيل من كل الفترات."
                  : filter === "all" ? "حركات الفترة والطلبات التي ما زالت قيد الانتظار."
                  : "بحسب وقت تسجيل الحركة في الرصيد."}</Txt>
                <OrderRows key={`${earnings.page}:${team ?? "all"}:${member?.id ?? "all"}:${period}:${filter}`} team={team} member={member?.id ?? null} days={period} filter={filter} mask={mask} />
              </View>
            </View>
          </ScreenTransition>
          </View>
        )}
      </TeamScroll>
    </View>
  );
}

/** «لماذا تغيّر ربحي؟»: her net against the period before it, and each reason the server proved (pieces, the
 * supervision per piece, the deputy's share, returns, exchanges), adding up to the change. Closed, it shows the change. */
function WhyChanged({ team, days, hidden }: { team: string | null; days: number; hidden: boolean }) {
  const [open, setOpen] = useState(false);
  const change = useLoad(() => supervisor.profitChange(team, days), `${team ?? "all"}:${days}`, 0, !hidden);
  if (hidden) return null;
  if (change.error) return <Problem message={change.error} retry={change.reload} />;
  if (!change.data) return <Loading label="جارٍ مقارنة الفترتين" count={1} />;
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
  const reduced = useReducedMotionSetting();
  return <View importantForAccessibility="no-hide-descendants" aria-hidden>
    <Progress value={share} label="حجم التغيّر" instantValue={reduced ? share : undefined} height={6}
      track={color.surfaceAlt} fill={down ? color.danger : color.success} />
  </View>;
}

function GroupRow({ name, item, hidden, testID, onPress }: {
  name: string; item: EarningsSplit & { orders: number }; hidden: boolean; testID: string; onPress: () => void;
}) {
  const c = usePalette();
  const net = periodNet(item.net);
  const mask = (value: number) => hidden ? "••••" : money(value);
  return (
    <ListCard testID={testID} onPress={onPress}>
      <View style={[rtlRow, { gap: space.sm }]}>
        <Txt kind="body" style={{ fontWeight: "700", flex: 1 }}>{name} · {ordersCount(item.orders)}</Txt>
        <ChevronLeft size={17} color={c.inkSoft} aria-hidden />
      </View>
      <Line label="صافي حصتي في الفترة" value={mask(net)} strong tone={hidden ? undefined : net < 0 ? "danger" : "success"} />
      {!!item.net.reversed && <Line label="المردود خلال الفترة" value={mask(item.net.reversed)} />}
      <Line label="متوقّع الآن · كل الفترات" value={mask(item.net.expected)} />
      {(!!item.deputy.credited || !!item.deputy.reversed) &&
        <Line label="صافي النائبة في الفترة" value={mask(periodNet(item.deputy))} />}
      {!!item.deputy.expected && <Line label="متوقّع للنائبة الآن" value={mask(item.deputy.expected)} />}
    </ListCard>
  );
}

/** The order rows of one filter, paged; each shows what it adds to the figure above. */
function OrderRows({ team, member, days, filter, mask }: {
  team: string | null; member: string | null; days: number; filter: EarningsFilter; mask: (n: number) => string;
}) {
  const jasmine = useJasmine();
  const [more, setMore] = useState<EarningsOrder[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const first = useLoad(() => supervisor.earningsOrders({ team, member, days, state: filter }), `${team}:${member}:${days}:${filter}`);
  if (first.error && !first.data) return <Problem message={first.error} retry={first.reload} />;
  if (!first.data) return <Loading label="جارٍ تحميل الطلبات" count={2} />;
  const rows = [...first.data.rows, ...more];
  if (rows.length === 0) return <StatePanel title="لا طلبات هنا" body={filter === "expected" ? "لا طلبات بانتظار التسليم أو التحصيل حالياً." : "جرّبي حالة أخرى أو فترة أطول."} testID="earnings-orders-empty" />;
  const loadMore = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const page = await supervisor.earningsOrders({ team, member, days, state: filter }, rows.length);
      if (jasmine) {
        const ids = new Set(rows.map(r => r.order_id));
        if (!page.rows.length || page.rows.some(r => ids.has(r.order_id))) {
          setError("تغيّر السجل أثناء التصفح. حدّثي الصفحة لمراجعة الأرقام الجديدة.");
          return;
        }
      }
      setMore((m) => [...m, ...page.rows]);
    }
    catch (problem) { setError(message(problem)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space.sm }} testID="earnings-orders">
      <Txt kind="caption" tone="faint">{`${rows.length} من ${first.data.total}`}</Txt>
      {rows.map((r) => (
        <ListCard key={r.order_id} testID={`earnings-order-${r.order_no}`}>
          <Txt kind="body" selectable style={{ fontWeight: "700" }}>{`#${r.order_no}`}</Txt>
          <Txt kind="small" tone="soft">{`${r.member_name ?? "—"} · ${r.team} · ${orderStateLabel(r.state)}`}</Txt>
          {orderContributions(r, filter).map((part) => <View key={part.key} style={{ gap: space.xs }}>
            <Line label={part.label} value={mask(part.amount)} strong />
            {part.deputy !== 0 && <Txt kind="caption" tone="soft">
              {`إجمالي الإشراف ${mask(part.gross)} · حصة النائبة ${mask(part.deputy)}`}
            </Txt>}
          </View>)}
          <Txt kind="caption" tone="faint">{formatDate(r.at)}</Txt>
        </ListCard>
      ))}
      {!!error && <Problem message={error} retry={loadMore} />}
      {rows.length < first.data.total && (jasmine
        ? !error && <TeamPageEnd cursor={JSON.stringify([first.page, rows.length])} busy={busy} load={loadMore} />
        : <Button variant="ghost" title="المزيد" loading={busy} onPress={loadMore} testID="earnings-orders-more" />)}
    </View>
  );
}
