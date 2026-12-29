// The same order groups, badges and delivery motion as «طلباتي». Only data that
// the server releases to this team's supervisor, never the seller's actions.
import React, { useEffect, useRef, useState } from "react";
import { FlatList, Keyboard, View } from "react-native";
import { ArrowLeft, CalendarDays, CheckCircle2, Clock3, Hourglass, PackageSearch, RotateCcw, Search, Truck, XCircle, type LucideIcon } from "lucide-react-native";
import { RefreshControl, StatePanel } from "@naturecare/ui";
import { formatDate, formatDay, formatMoney, formatQty } from "../../design/format";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { useCorners, usePalette, useJasmine } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { rpc } from "../api";
import { orderStatusLabel } from "../model";
import { StateBadge, StatusBadge } from "../parts";
import { IconButton, rtlRow, SearchClear, Sheet } from "../storefront/controls";
import { DeliveryMotion, shippingMotion } from "../storefront/DeliveryMotion";
import { trackingStatuses } from "../storefront/orderTracking";
import { ordersCount } from "../storefront/orderToolbar";
import { StatusPill } from "../storefront/OrdersToolbar";
import { RtlRail } from "../storefront/RtlRail";
import { shippingBadgeLabel, shippingMeaning, shippingStageLabel, type ShippingOrder } from "../storefront/shipping";
import { WebRefreshButton } from "../storefront/WebRefresh";
import type { MemberProfile } from "./data";
import { Line, ListCard, Loading, message, Problem, ScreenHeader } from "./parts";
import { useLoad } from "./useLoad";

type Group = "all" | "follow" | "stock" | "active" | "done" | "cancelled" | "returned";
const groups: { key: Group; title: string; Icon?: LucideIcon }[] = [
  { key: "all", title: "الكل" },
  { key: "follow", title: "تحتاج متابعة", Icon: Clock3 },
  { key: "stock", title: "بانتظار المخزون", Icon: Hourglass },
  { key: "active", title: "قيد التنفيذ", Icon: Truck },
  { key: "done", title: "تم التسليم", Icon: CheckCircle2 },
  { key: "cancelled", title: "ملغاة", Icon: XCircle },
  { key: "returned", title: "مرتجعة", Icon: RotateCcw },
];
type Row = {
  id: string; order_no: number; status: string; customer: string; total: number; items_total: number;
  created_at: string; status_at: string | null; delivered_at: string | null; waiting: boolean;
  province: string | null; area: string | null;
  shipping: Pick<ShippingOrder, "stage" | "returned_unclaimed" | "reassigned"> | null;
  items: {name: string; qty: number; returned: number}[];
};
type Page = { rows: Row[]; count: number; counts: Record<Group, number>; more: boolean };
const period = (days: number) => days === 0 ? "كل الفترات" : days === 7 ? "آخر 7 أيام" : `آخر ${days} يوماً`;
const area = (o: Row) => [o.province, o.area].filter(Boolean).join(" · ") || "المنطقة غير مسجّلة";
const status = (o: Row) => o.shipping ? shippingStageLabel(o.shipping) : orderStatusLabel(o.status);
const amount = (value: number, hidden: boolean) => hidden ? "••••" : formatMoney(value);
const spread = [rtlRow, { justifyContent: "space-between", flexWrap: "wrap", gap: space.sm } as const];

function OrderRow({ order, hidden, detailed, open }: { order: Row; hidden: boolean; detailed: boolean; open: () => void }) {
  const palette = usePalette();
  const corners = useCorners();
  const { shipping, items, waiting, order_no, customer } = order;
  const total = amount(order.total, hidden);
  const updated = order.status_at ?? order.created_at;
  const qty = items.reduce((sum, item) => sum + item.qty, 0);
  const returned = items.reduce((sum, item) => sum + item.returned, 0);
  const ended = order.status === "cancelled" || order.status === "returned";
  const shade = ended ? palette.dangerSoft : order.status === "delivered" ? palette.successSoft : palette.brandSoft;
  const caption = [waiting && "بانتظار المخزون", returned > 0 && `مرتجع · ${formatQty(returned)} قطعة`].filter(Boolean).join("، ");
  return (
    <ListCard onPress={open} testID={`member-history-order-${order_no}`}
      label={[`طلب ${order_no}`, customer, status(order), caption, formatDate(updated), total].filter(Boolean).join("، ")}>
      <View style={[rtlRow, { alignItems: "flex-start", gap: space.sm }]}>
        <View style={{ flex: 1 }}>
          <Txt kind="heading">طلب {order_no}</Txt>
          <Txt kind="small" tone="soft" numberOfLines={2}>{customer}</Txt>
        </View>
        <View style={{ maxWidth: "48%", alignItems: "flex-start", gap: space.xs }}>
          {shipping ? <StateBadge label={shippingBadgeLabel(shipping)} meaning={shippingMeaning(shipping)} align="auto" /> : <StatusBadge status={order.status} />}
          {!detailed && <Txt kind="caption" tone="soft">{formatDay(updated)}</Txt>}
        </View>
      </View>
      {detailed && <>
        <Txt kind="caption" tone="soft">{order.status_at ? "آخر حالة" : "تاريخ الطلب"} · {formatDate(updated)}</Txt>
        <Txt kind="small" tone="soft">{area(order)}</Txt>
        {shipping && <Txt kind="small">{shippingStageLabel(shipping)}</Txt>}
      </>}
      {!!caption && <Txt kind="small" tone="warning">{caption}</Txt>}
      <View style={[...spread, { padding: space.sm, borderRadius: corners.md, backgroundColor: shade }]}>
        <Txt kind="caption" tone="soft">{formatQty(qty)} قطعة</Txt>
        <View style={[rtlRow, { gap: space.sm, flexShrink: 1 }]}>
          <Txt kind="small" style={{ fontFamily: font.bold, flexShrink: 1 }} numeric>{total}</Txt>
          <ArrowLeft size={17} color={palette.brand} aria-hidden />
        </View>
      </View>
    </ListCard>
  );
}

function OrderDetail({ order, hidden, close }: { order: Row; hidden: boolean; close: () => void }) {
  const palette = usePalette();
  const motion = order.shipping?.stage ? shippingMotion(order.shipping.stage)
    : { status: trackingStatuses.find((s) => s === order.status) ?? "other" as const };
  return (
    <Sheet title={`طلب ${order.order_no}`} titleSelectable onClose={close}>
      <View style={[rtlRow, { gap: space.md }]}>
        <DeliveryMotion {...motion} size={46} ink={palette.brand} />
        <View style={{ flex: 1 }}>
          <Txt kind="heading">{status(order)}</Txt>
          {order.waiting && <Txt kind="small" tone="warning">بانتظار المخزون</Txt>}
          {!!order.status_at && <Txt kind="caption" tone="soft">آخر حالة · {formatDate(order.status_at)}</Txt>}
        </View>
      </View>
      <ListCard>
        <Txt kind="body" style={{ fontFamily: font.bold }}>{order.customer}</Txt>
        <Txt kind="small" tone="soft">{area(order)}</Txt>
        <Line label="تاريخ الطلب" value={formatDate(order.created_at)} />
        {!!order.delivered_at && <Line label="تاريخ التسليم" value={formatDate(order.delivered_at)} />}
      </ListCard>
      <ListCard>
        <Txt kind="heading" accessibilityRole="header">المنتجات</Txt>
        {order.items.map((item, index) => <View key={index}>
          <Line label={item.name} value={`× ${formatQty(item.qty)}`} />
          {item.returned > 0 && <Txt kind="caption" tone="warning">منها {formatQty(item.returned)} مرتجع</Txt>}
        </View>)}
        <Line label="قيمة المنتجات" value={amount(order.items_total, hidden)} />
        <Line label="إجمالي الطلب" value={amount(order.total, hidden)} strong />
      </ListCard>
    </Sheet>
  );
}

export function MemberOrders({ profile, hidden, onBack, density = "compact" }: {
  profile: MemberProfile; hidden: boolean; onBack: () => void; density?: "compact" | "detailed";
}) {
  const palette = usePalette();
  const [selected, setSelected] = useState<string>();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<Group>("all");
  const [days, setDays] = useState(0);
  const [draft, setDraft] = useState<number>();
  const jasmine = useJasmine();
  const [paging, setPaging] = useState<{ page: string; busy?: boolean; error?: string }>();
  const busy = useRef<string>(undefined);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  function clearSearch() { setSearch(""); setQuery(""); }
  function reset() { clearSearch(); setDays(0); setGroup("all"); }
  const filters = !!(search || query || days || group !== "all");
  const fetchPage = (after?: Row) => rpc<Page>("supervisor_member_orders", {
    p_team: profile.team_id, p_member: profile.id, p_group: group, p_days: days, p_search: query,
    p_before: after?.created_at ?? null, p_before_id: after?.id ?? null,
  });
  const read = useLoad(() => fetchPage(), JSON.stringify([profile.team_id, profile.id, days, query, group]));
  const data = read.error || search.trim() !== query ? undefined : read.data;
  const rows = data?.rows ?? [];
  const here = paging?.page === read.page ? paging : undefined;
  const detail = selected && rows.find((o) => o.id === selected);
  async function more() {
    const page = read.page;
    if (!page || busy.current === page || !data?.more || read.loading) return;
    busy.current = page;
    setPaging({ page, busy: true });
    try {
      const next = await fetchPage(rows[rows.length - 1]);
      read.append(page, (old) => {
        const ids = new Set(old.rows.map((o) => o.id));
        return { ...next, rows: [...old.rows, ...next.rows.filter((o) => !ids.has(o.id))] };
      });
      setPaging({ page });
    } catch (problem) {
      setPaging({ page, error: message(problem) });
    } finally { if (busy.current === page) busy.current = undefined; }
  }
  const header = (
    <View style={{ gap: space.sm }}>
      <View style={[rtlRow, { gap: space.sm }]}>
        <View style={{ flex: 1 }}>
          <Field label="رقم الطلب أو اسم الزبون أو هاتفه" hideLabel placeholder="رقم الطلب أو اسم الزبون"
            icon={Search} value={search} onChangeText={setSearch} autoCorrect={false} returnKeyType="search"
            leading={search ? () => <SearchClear query={search} clear={clearSearch} /> : undefined}
            maxLength={100} onSubmitEditing={() => setQuery(search.trim())} testID="member-orders-search" />
        </View>
        <IconButton label="فترة الطلبات" icon={CalendarDays} selected={!!days} onPress={() => { Keyboard.dismiss(); setDraft(days); }} />
      </View>
      <RtlRail fade={palette.ivory} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.sm }}>
        {groups.filter((g) => g.key !== "stock" || group === "stock" || data?.counts.stock).map((g) =>
          <StatusPill key={g.key} title={g.title} Icon={g.Icon} count={data?.counts[g.key]} selected={group === g.key}
            onPress={() => { Keyboard.dismiss(); setGroup(g.key); }} />)}
      </RtlRail>
      <View style={spread}>
        <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">{period(days)}{data ? " · " + ordersCount(data.count) : ""}</Txt>
        {filters && <Button small title="مسح التصفية" variant="ghost" onPress={reset} />}
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="طلبات المسوّقة" subtitle={`${profile.name} · ${profile.team}`} onBack={onBack}
        trailing={<WebRefreshButton refreshing={read.loading && !!read.data} onRefresh={read.reload} failed={!!read.error} />} />
      <FlatList data={rows} onEndReached={jasmine && !here?.error && !detail ? more : undefined} onEndReachedThreshold={0.4}
        keyExtractor={(row) => row.id} testID="member-orders-list"
        keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xxl * 2 }}
        ListHeaderComponent={header} refreshControl={<RefreshControl refreshing={read.loading && !!read.data} onRefresh={read.reload} />}
        renderItem={({item}) => <OrderRow order={item} hidden={hidden} detailed={density === "detailed"} open={() => { Keyboard.dismiss(); setSelected(item.id); }} />}
        ListEmptyComponent={read.error ? <Problem message={read.error} retry={read.reload} />
          : !data ? <Loading label="جارٍ تحميل طلبات المسوّقة" count={3} />
          : <StatePanel title={filters ? "لا طلبات مطابقة" : "لم تطلب هذه المسوّقة بعد"}
            body={filters ? "جرّبي اسماً آخر أو غيّري الفترة أو الحالة." : "ستظهر هنا طلباتها في هذا الفريق."}
            icon={<PackageSearch size={24} color={palette.brand} aria-hidden />}
            action={filters ? <Button title="كل الطلبات" variant="secondary" onPress={reset} /> : undefined} />}
        ListFooterComponent={!data?.more ? undefined : here?.busy ? <Loading label="جارٍ جلب المزيد" count={1} />
          : here?.error ? <Banner tone="warning" message={here.error} action={{ title: "إعادة المحاولة", onPress: more }} />
          : jasmine ? undefined : <Button title="عرض المزيد" variant="secondary" disabled={read.loading} testID="member-orders-more" onPress={more} />} />
      {draft !== undefined && <Sheet title="فترة الطلبات" onClose={() => setDraft(undefined)}
        footer={<Button title={`عرض الطلبات · ${period(draft)}`} onPress={() => { setDays(draft); setDraft(undefined); }} />}>
        <Txt kind="small" tone="soft">بحسب تاريخ إنشاء الطلب</Txt>
        <View style={[rtlRow, { flexWrap: "wrap", gap: space.sm }]}>
          {[0, 7, 30, 90].map((n) => <Chip key={n} title={period(n)} active={n === draft} onPress={() => setDraft(n)} />)}
        </View>
      </Sheet>}
      {!!detail && <OrderDetail order={detail} hidden={hidden} close={() => setSelected(undefined)} />}
    </View>
  );
}
