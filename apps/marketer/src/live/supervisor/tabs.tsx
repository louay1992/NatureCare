// The supervisor's three lists: «الرئيسية» (figures, inbox, deputy), «الطلبات» (her team's orders and her own sales)
// and «فريقي» (her marketers). Each keeps its filter and scroll while she opens a record and comes back (the tabs stay
// mounted in SupervisorApp).
import React, { useState } from "react";
import { FlatList, ScrollView, View } from "react-native";
import { BellRing, Crown, Search, UserPlus } from "lucide-react-native";
import { MetricTile, RefreshControl, Segmented, StatePanel } from "@naturecare/ui";
import { WebRefreshBar } from "../storefront/WebRefresh";
import { usePalette } from "../../design/Theme";
import { Chip, Field, Txt } from "../../design/kit";
import { space, radius } from "../../design/tokens";
import { formatDate } from "../../design/format";
import {
  supervisor, readFigures, inboxOwner, inboxTitle, waited, memberFilters, orderStates, dayTime,
  type InboxItem, type MemberFilter, type OrderState, type SupervisorTeam, type TeamOrder, type MySale,
} from "./data";
import { useLoad } from "./useLoad";
import { ListCard, Line, Loading, Problem, StatusPill, money } from "./parts";

export type Period = 7 | 30 | 90;
const periods: { key: "7" | "30" | "90"; label: string }[] = [{ key: "7", label: "٧ أيام" }, { key: "30", label: "٣٠ يوماً" }, { key: "90", label: "٩٠ يوماً" }];

export function HomeTab({ team, period, setPeriod, hidden, openOrders, openTeam, openMember, refreshKey }: {
  team: SupervisorTeam; period: Period; setPeriod: (p: Period) => void; hidden: boolean;
  openOrders: (state: OrderState) => void; openTeam: (filter: MemberFilter) => void; openMember: (id: string) => void; refreshKey: number;
}) {
  const palette = usePalette();
  const home = useLoad(() => supervisor.home(team.id, period), `${team.id}:${period}:${refreshKey}`);
  const f = home.data ? readFigures(home.data.figures) : null;
  const inbox = home.data?.inbox ?? [];
  const deputy = home.data?.deputy;
  const act = (item: InboxItem) => {
    if (item.kind === "join_request") openMember(item.member_id);
    else if (item.kind === "deputy_waiting") openMember(item.term.member_id);
    else if (item.kind === "late_order" || item.kind === "pricing") openOrders("open");
  };
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl * 2 }}
      refreshControl={<RefreshControl refreshing={home.loading && !!home.data} onRefresh={home.reload} />}>
      <WebRefreshBar refreshing={home.loading && !!home.data} onRefresh={home.reload} />
      <Segmented label="الفترة" testID="supervisor-period" value={String(period) as "7" | "30" | "90"} options={periods}
        onChange={(k) => setPeriod(Number(k) as Period)} />
      {home.error && !home.data ? <Problem message={home.error} retry={home.reload} /> : !f ? <Loading label="جارٍ تحميل أرقام الفريق" count={3} /> : (
        <>
          <View style={{ gap: space.sm }} testID="supervisor-figures">
            <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
              <MetricTile index={0} label="طلبات الفريق" value={String(f.created_count)} note={money(f.created_value)} hidden={false}
                onPress={() => openOrders("all")} hint="تفتح طلبات الفريق" testID="figure-created" />
              <MetricTile index={1} label="المسلّمة" value={String(f.delivered_count)} note={money(f.delivered_value)} tone="done"
                onPress={() => openOrders("delivered")} hint="تفتح الطلبات المسلّمة" testID="figure-delivered" />
            </View>
            <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
              <MetricTile index={2} label="مفتوحة الآن" value={String(f.open_count)} note={`متوقَّع لكِ ${hidden ? "••••" : money(f.expected)}`}
                tone={f.open_count ? "attention" : undefined} onPress={() => openOrders("open")} hint="تفتح الطلبات المفتوحة" testID="figure-open" />
              <MetricTile index={3} label="حصتي من الإشراف" value={money(f.my_share)} hidden={hidden} tone="done"
                note={f.returned ? `بعد مرتجع ${money(f.returned)}` : "صافية بعد حصة النائبة"} testID="figure-share" />
            </View>
            {f.deputy_share > 0 && (
              <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
                <MetricTile index={4} label="حصة نائبة الفريق" value={money(f.deputy_share)} hidden={hidden} note="من إشرافكِ، بنسبتها" testID="figure-deputy" />
              </View>
            )}
          </View>

          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
              <BellRing size={20} color={palette.brand} aria-hidden />
              <Txt kind="heading" accessibilityRole="header">ما ينتظر</Txt>
              {inbox.length > 0 && <Txt kind="small" tone="soft">{`(${inbox.length})`}</Txt>}
            </View>
            {inbox.length === 0 ? (
              <StatePanel title="لا شيء ينتظر الآن" body="طلبات الانضمام والطلبات المتأخرة وتعديلات الأسعار تظهر هنا أولاً بأول." testID="inbox-empty" />
            ) : inbox.map((item, i) => (
              <ListCard key={item.kind + i} testID={`inbox-${item.kind}`} label={inboxTitle(item)}
                onPress={item.owner === "supervisor" || item.kind === "late_order" || item.kind === "pricing" ? () => act(item) : undefined}>
                <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", gap: space.sm }}>
                  <Txt kind="body" style={{ flex: 1 }} numberOfLines={2}>{inboxTitle(item)}</Txt>
                  <View style={{ paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, alignSelf: "flex-start",
                    backgroundColor: item.owner === "supervisor" ? palette.goldSoft : palette.surfaceAlt }}>
                    <Txt kind="caption" style={{ color: item.owner === "supervisor" ? palette.goldInk : palette.inkSoft }}>{inboxOwner[item.owner]}</Txt>
                  </View>
                </View>
                <Txt kind="caption" tone={item.age_hours >= 48 ? "danger" : "faint"}>{waited(item.age_hours)}</Txt>
              </ListCard>
            ))}
          </View>

          <ListCard testID="deputy-card" label="نائبة الفريق" onPress={() => openTeam("all")}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
              <Crown size={20} color={palette.goldInk} aria-hidden />
              <Txt kind="body" style={{ fontWeight: "700" }}>نائبة الفريق</Txt>
            </View>
            {deputy?.current ? <Txt kind="small">{`${deputy.current.name} — ${deputy.current.rate}% من حصتكِ في الإشراف`}</Txt>
              : <Txt kind="small" tone="soft">لا نائبة الآن. يمكنكِ ترقية مسوّقة مفعّلة من ملفها في «فريقي».</Txt>}
            {deputy?.pending && <Txt kind="caption" tone="warning">{`تغيير ينتظر السريان ${dayTime(deputy.pending.effective_at)}: ${deputy.pending.name} بنسبة ${deputy.pending.rate}%`}</Txt>}
          </ListCard>
        </>
      )}
    </ScrollView>
  );
}

export function OrdersTab({ team, state, setState, view, setView, hidden }: {
  team: SupervisorTeam; state: OrderState; setState: (s: OrderState) => void; view: "team" | "mine"; setView: (v: "team" | "mine") => void; hidden: boolean;
}) {
  const orders = useLoad<(TeamOrder | MySale)[]>(() => view === "team" ? supervisor.orders(team.id, state) : supervisor.mySales(), `${view}:${team.id}:${state}`);
  const [more, setMore] = useState(false);
  const [end, setEnd] = useState(false);
  const rows = orders.data ?? [];
  const loadMore = () => {
    if (more || end || rows.length < 30) return;
    setMore(true);
    const last = rows[rows.length - 1].created_at;
    (view === "team" ? supervisor.orders(team.id, state, last) as Promise<(TeamOrder | MySale)[]> : supervisor.mySales(last))
      .then((next) => { if (next.length < 30) setEnd(true); orders.setData([...rows, ...next]); })
      .catch(() => setEnd(true)).finally(() => setMore(false));
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
        <WebRefreshBar refreshing={orders.loading && !!orders.data} onRefresh={() => { setEnd(false); orders.reload(); }} />
        <Segmented label="الطلبات" testID="orders-view" value={view} onChange={(v) => { setEnd(false); setView(v); }}
          options={[{ key: "team", label: "طلبات الفريق" }, { key: "mine", label: "مبيعاتي" }]} />
        {view === "team" && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: space.sm, paddingVertical: 2 }}>
            {orderStates.map((s) => <Chip key={s.key} title={s.label} active={state === s.key} testID={`orders-state-${s.key}`} onPress={() => { setEnd(false); setState(s.key); }} />)}
          </ScrollView>
        )}
      </View>
      {orders.error && !orders.data ? <Problem message={orders.error} retry={orders.reload} /> : !orders.data ? <Loading label="جارٍ تحميل الطلبات" /> : (
        <FlatList data={rows} keyExtractor={(o) => o.id} onEndReached={loadMore} onEndReachedThreshold={0.4}
          contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: space.xxl * 2 }}
          refreshControl={<RefreshControl refreshing={orders.loading && !!orders.data} onRefresh={() => { setEnd(false); orders.reload(); }} />}
          ListEmptyComponent={<StatePanel title={view === "mine" ? "لا مبيعات باسمكِ بعد" : "لا طلبات بهذا الفلتر"}
            body={view === "mine" ? "اضغطي «طلب جديد» في الأسفل لتبيعي باسمكِ بسعر الإدارة." : "غيّري الفلتر أو الفترة لتري طلبات أخرى."} testID="orders-empty" />}
          renderItem={({ item }) => (
            <ListCard testID={`order-${item.order_no}`}>
              <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
                <Txt kind="body" style={{ fontWeight: "700" }} numeric>{`#${item.order_no}`}</Txt>
                <StatusPill status={item.status} />
              </View>
              <Txt kind="small" tone="soft" numberOfLines={1}>{"marketer" in item && item.marketer ? `${item.marketer} · ${item.customer}` : item.customer}</Txt>
              <Line label="قيمة المنتجات" value={money(item.items_total)} />
              {"my_share" in item ? <Line label="حصتي" value={hidden ? "••••" : money(item.my_share)} tone="success" />
                : <Line label="ربحي" value={hidden ? "••••" : money(item.profit)} tone="success" />}
              <Txt kind="caption" tone="faint">{formatDate(item.created_at)}</Txt>
            </ListCard>
          )} />
      )}
    </View>
  );
}

export function TeamTab({ team, filter, setFilter, period, openMember }: {
  team: SupervisorTeam; filter: MemberFilter; setFilter: (f: MemberFilter) => void; period: Period; openMember: (id: string) => void;
}) {
  const palette = usePalette();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const page = useLoad(() => supervisor.members(team.id, filter, query, period), `${team.id}:${filter}:${query}:${period}`);
  const counts = page.data?.counts;
  const used = team.active_members + team.pending_members;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
        <WebRefreshBar refreshing={page.loading && !!page.data} onRefresh={page.reload} />
        <View testID="team-capacity" accessible accessibilityLabel={`سعة الفريق ${used} من ${team.capacity}`} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row-reverse", justifyContent: "space-between" }}>
            <Txt kind="small" tone="soft">{`كود الانضمام ${team.join_code}`}</Txt>
            <Txt kind="small" tone={team.capacity_warn ? "warning" : "soft"} numeric>{`${used} / ${team.capacity}`}</Txt>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: palette.surfaceAlt, overflow: "hidden", flexDirection: "row-reverse" }}>
            <View style={{ width: `${Math.min(100, (used / Math.max(team.capacity, 1)) * 100)}%`, backgroundColor: team.capacity_warn ? palette.warning : palette.brand }} />
          </View>
        </View>
        <Field label="ابحثي باسم أو رقم" hideLabel placeholder="ابحثي باسم أو رقم" value={search} onChangeText={setSearch} icon={Search}
          returnKeyType="search" onSubmitEditing={() => setQuery(search.trim())} onBlur={() => setQuery(search.trim())} testID="team-search" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: space.sm, paddingVertical: 2 }}>
          {memberFilters.map((m) => (
            <Chip key={m.key} testID={`team-filter-${m.key}`} active={filter === m.key} onPress={() => setFilter(m.key)}
              title={counts ? `${m.label} ${counts[m.key]}` : m.label} />
          ))}
        </ScrollView>
      </View>
      {page.error && !page.data ? <Problem message={page.error} retry={page.reload} /> : !page.data ? <Loading label="جارٍ تحميل الفريق" /> : (
        <FlatList data={page.data.rows} keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: space.xxl * 2 }}
          refreshControl={<RefreshControl refreshing={page.loading && !!page.data} onRefresh={page.reload} />}
          ListEmptyComponent={<StatePanel title={filter === "pending" ? "لا طلبات انضمام" : "لا مسوّقات بهذا الفلتر"}
            icon={<UserPlus size={24} color={palette.brand} aria-hidden />}
            body={filter === "pending" ? `من تنضمّ بكود ${team.join_code} تظهر هنا لتقرّري.` : "جرّبي فلتراً آخر أو امسحي البحث."} testID="team-empty" />}
          renderItem={({ item }) => (
            <ListCard testID={`member-${item.name}`} label={`ملف ${item.name}`} onPress={() => openMember(item.id)}>
              <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
                <Txt kind="body" style={{ flex: 1, fontWeight: "700" }} numberOfLines={1}>{item.name}</Txt>
                {item.deputy && <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 4, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: palette.goldSoft }}>
                  <Crown size={14} color={palette.goldInk} aria-hidden /><Txt kind="caption" style={{ color: palette.goldInk }}>نائبة</Txt></View>}
                <StatusPill status={item.status} member />
              </View>
              <Line label={`طلبات ${period} يوماً`} value={`${item.period_count} · ${money(item.period_value)}`} />
              <Txt kind="caption" tone="faint">{item.last_order ? `آخر طلب ${formatDate(item.last_order)}` : "لم تطلب بعد"}</Txt>
            </ListCard>
          )} />
      )}
    </View>
  );
}
