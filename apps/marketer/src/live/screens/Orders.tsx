import React, { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { ArrowLeft, CalendarDays, CheckCircle2, Clock3, RotateCcw, Truck, UsersRound, XCircle } from "lucide-react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Card, Empty, Field, Row, Txt } from "../../design/kit";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { formatDate, formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { digits, orderProfit, statuses, type Order, type OrderEvent } from "../model";
import { service } from "../api";
import { StatusBadge, needsFollowUp } from "../parts";
import { fold } from "../storefront/catalogue";
import { rtlRow } from "../storefront/controls";
import { ContactButtons } from "../storefront/ContactButtons";
import { deliveredPoints, orderMoment, profitRate, recentOrders } from "../storefront/orderHistory";

const groups = [
  { key: "all", title: "الكل", matches: () => true },
  { key: "follow", title: "تحتاج متابعة", matches: needsFollowUp, Icon: Clock3 },
  { key: "active", title: "قيد التنفيذ", matches: (s: string) => ["assigned", "in_delivery"].includes(s), Icon: Truck },
  { key: "done", title: "تم التسليم", matches: (s: string) => s === "delivered", Icon: CheckCircle2 },
  { key: "cancelled", title: "ملغاة", matches: (s: string) => s === "cancelled", Icon: XCircle },
  { key: "returned", title: "مرتجعة", matches: (s: string) => s === "returned", Icon: RotateCcw },
];

export function OrderCard({ order, hideAmounts, open }: {
  order: Order;
  hideAmounts: boolean;
  open: () => void;
}) {
  const color = usePalette();
  const orderStyles = useOrderStyles();
  const moment = orderMoment(order);
  const points = deliveredPoints(order);
  const ended = order.status === "cancelled" || order.status === "returned";
  const closed = ended || order.status === "delivered";
  const shade = ended ? color.dangerSoft : order.status === "delivered" ? color.successSoft : color.brandSoft;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`طلب ${order.order_no}، ${order.customer_name}`} onPress={open}
      style={({ pressed }) => [orderStyles.record, pressed && orderStyles.pressed]}>
      <View style={orderStyles.row}>
        <View style={orderStyles.flex}>
          <Txt kind="heading">طلب {order.order_no}</Txt>
          <Txt kind="small" tone="soft" numberOfLines={2}>{order.customer_name}</Txt>
        </View>
        <StatusBadge status={order.status} />
      </View>
      <View style={orderStyles.date}>
        <CalendarDays size={14} color={color.inkSoft} />
        <Txt kind="caption" tone="soft">{moment.label}{moment.date ? ` · ${formatDate(moment.date)}` : " غير متاح"}</Txt>
      </View>
      <View style={[orderStyles.summary, { backgroundColor: shade }]}>
        <View style={orderStyles.flex}>
          <Txt kind="caption" tone="soft">إجمالي الطلب</Txt>
          <Txt kind="small" style={orderStyles.bold}>{hideAmounts ? "••••" : formatMoney(order.total)}</Txt>
        </View>
        <View style={orderStyles.flex}>
          <Txt kind="caption" tone="soft">{ended ? "الربح المستحق" : closed ? "ربح التسليم" : "الربح المتوقع"}</Txt>
          <Txt kind="small" style={orderStyles.bold} tone={ended ? "danger" : "success"}>
            {hideAmounts ? "••••" : formatMoney(ended ? 0 : orderProfit(order).profit)}
          </Txt>
        </View>
        {points != null && <View style={orderStyles.points}>
          <Txt kind="caption" tone="soft">النقاط</Txt>
          <Txt kind="small" style={orderStyles.bold}>{points}</Txt>
        </View>}
        <ArrowLeft size={17} color={color.brand} />
      </View>
    </Pressable>
  );
}

export function OrdersScreen({ orders, open, refreshing, onRefresh, updatedAt, error, hideAmounts, openCustomers }: {
  orders: Order[];
  open: (id: string) => void;
  refreshing: boolean;
  onRefresh: () => void;
  updatedAt: number;
  error: string;
  hideAmounts: boolean;
  openCustomers: () => void;
}) {
  const color = usePalette();
  const orderStyles = useOrderStyles();
  const [group, setGroup] = useState("all");
  const [query, setQuery] = useState("");
  const counts = useMemo(() => Object.fromEntries(groups.map(({ key, matches }) => [key, orders.filter((o) => matches(o.status)).length])), [orders]);
  const list = useMemo(() => {
    const selected = groups.find(({ key }) => key === group) ?? groups[0];
    const q = fold(query);
    const number = digits(query).trim();
    return recentOrders(orders.filter((order) => selected.matches(order.status) && (!q ||
      String(order.order_no).includes(number) || fold(order.customer_name).includes(q) || order.customer_phone.includes(number))));
  }, [orders, group, query]);
  return (
    <View style={orderStyles.flex}>
      <View style={orderStyles.heading}>
        {!!error && <Banner tone="danger" message={error} />}
        <Field label="بحث" value={query} onChangeText={setQuery} placeholder="رقم الطلب أو اسم الزبون أو رقمه" />
        <Pressable accessibilityRole="button" accessibilityLabel="العملاء" onPress={openCustomers} style={orderStyles.clients}>
          <UsersRound size={18} color={color.brand} />
          <Txt kind="small" tone="brand" style={orderStyles.bold}>العملاء</Txt>
        </Pressable>
      </View>
      <View>
        <ScrollView horizontal style={orderStyles.rtlScroll} showsHorizontalScrollIndicator={false} contentContainerStyle={orderStyles.filters}>
          {groups.map(({ key, title, Icon }) => (
            <Pressable key={key} accessibilityRole="button" accessibilityLabel={`${title} (${counts[key]})`}
              accessibilityState={{ selected: key === group }} onPress={() => setGroup(key)}
              style={[orderStyles.filter, key === group && orderStyles.selected]}>
              {Icon && <Icon size={15} color={key === group ? color.onBrand : color.brand} />}
              <Txt kind="small" tone={key === group ? "onBrand" : "brand"} style={key === group && orderStyles.bold}>{title} {counts[key]}</Txt>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <Animated.View key={group} entering={FadeIn.duration(210).reduceMotion(ReduceMotion.System)} style={orderStyles.flex}>
        <FlashList data={list} keyExtractor={(order) => order.id} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.brand} />}
          contentContainerStyle={orderStyles.records}
          ListHeaderComponent={updatedAt ? <Txt kind="caption" tone="faint" style={orderStyles.updated}>آخر تحديث {formatDate(new Date(updatedAt).toISOString())}</Txt> : null}
          ListEmptyComponent={<Empty title={orders.length ? "لا توجد طلبات مطابقة" : "لا توجد طلبات بعد"} body={orders.length ? "غيّري الفلتر أو كلمة البحث." : "عندما ترسلين أول طلب يظهر هنا مع حالته."} />}
          renderItem={({ item }) => <OrderCard order={item} hideAmounts={hideAmounts} open={() => open(item.id)} />} />
      </Animated.View>
    </View>
  );
}

const useOrderStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { ...rtlRow, justifyContent: "space-between", gap: space.sm },
  record: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.lg,
    padding: space.md, gap: space.sm, marginBottom: space.sm },
  pressed: { opacity: 0.74 },
  bold: { fontFamily: font.bold },
  date: { ...rtlRow, gap: space.xs },
  summary: { ...rtlRow, borderRadius: radius.md, gap: space.sm, padding: space.sm },
  points: { minWidth: 44 },
  heading: { paddingHorizontal: space.lg, gap: space.xs, paddingBottom: space.xs },
  clients: { ...rtlRow, gap: space.xs, minHeight: touch, alignSelf: "flex-end", paddingHorizontal: space.sm },
  rtlScroll: { direction: "rtl" },
  filters: { paddingHorizontal: space.lg, gap: space.xs },
  filter: { ...rtlRow, paddingHorizontal: space.md, minHeight: touch, gap: space.xs, borderRadius: radius.pill,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  selected: { backgroundColor: color.brand, borderColor: color.brand },
  records: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  updated: { marginVertical: space.sm },
  line: { borderBottomWidth: 1, borderColor: color.line, paddingBottom: space.sm, gap: space.xs },
}));

function Timeline({ order }: { order: Order }) {
  const color = usePalette();
  const [events, setEvents] = useState<OrderEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Reloaded whenever the order's status changes (after a refresh or a notification).
  useEffect(() => {
    let active = true;
    service.orderEvents(order.id).then((e) => active && (setEvents(e), setFailed(false))).catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [order.id, order.status]);
  return (
    <Card>
      <Txt kind="heading">مراحل الطلب</Txt>
      {failed && !events && <Txt tone="faint" kind="small">تعذّر تحميل المراحل. حدّثي الصفحة.</Txt>}
      {!events && !failed && <Txt tone="faint" kind="small">جارٍ التحميل…</Txt>}
      {events?.map((e, n) => (
        <Animated.View key={`${e.at}-${n}`}
          entering={n === events.length - 1 ? FadeIn.duration(240).reduceMotion(ReduceMotion.System) : undefined}
          style={{ flexDirection: "row-reverse", gap: space.md, alignItems: "flex-start" }}>
          <View style={{ alignItems: "center", width: 14, paddingTop: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: e.status === "delivered" ? color.success :
              e.status === "cancelled" || e.status === "returned" ? color.danger : n === events.length - 1 ? color.brand : color.lineStrong }} />
            {n < events.length - 1 && <View style={{ width: 2, height: 30, backgroundColor: color.line }} />}
          </View>
          <View style={{ flex: 1 }}>
            <Txt style={{ fontFamily: n === events.length - 1 ? "ArabicBold" : "Arabic" }}>
              {e.kind === "created" ? "أُرسل الطلب" : e.kind === "price" ? "تعديل سعر معتمد" : e.kind === "admin_cancel" ? "ألغته الإدارة" : statuses[e.status] || e.status}
            </Txt>
            <Txt kind="caption" tone="faint">{formatDate(e.at)}</Txt>
          </View>
        </Animated.View>
      ))}
    </Card>
  );
}

export function OrderDetail({ order: o, hideAmounts, onRefresh, busy, actionCards }: {
  order: Order; hideAmounts: boolean; onRefresh: () => void; busy: boolean; actionCards?: React.ReactNode;
}) {
  const orderStyles = useOrderStyles();
  const pr = orderProfit(o);
  const moment = orderMoment(o);
  const points = deliveredPoints(o);
  const rate = profitRate(o);
  const reversed = o.status === "cancelled" || o.status === "returned";
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <Card>
        <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
          <Txt kind="title">طلب {o.order_no}</Txt>
          <StatusBadge status={o.status} />
        </View>
        {!!o.assignment_reason && o.status === "new" && <Banner tone="warning" message={o.assignment_reason} />}
        <Row label={moment.label} value={moment.date ? formatDate(moment.date) : "غير متاح"} tone="soft" />
        {o.status !== "new" && <Row label="إنشاء الطلب" value={formatDate(o.created_at)} tone="soft" />}
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
          <Txt style={{ flex: 1 }}>{o.customer_name} · {isolateLtr(formatPhone(o.customer_phone))}</Txt>
          <ContactButtons name={o.customer_name} phone={o.customer_phone} orderNo={o.order_no} />
        </View>
        <Txt tone="soft">{o.customer_address}</Txt>
        {!!o.customer_note && <Row label="ملاحظة الطلب" value={o.customer_note} tone="soft" />}
      </Card>
      {actionCards}
      <Timeline order={o} />
      <Card>
        <Txt kind="heading">البنود</Txt>
        {o.items.map((i, n) => (
          <View key={n} style={orderStyles.line}>
            <Row label={`${i.name} × ${i.qty}`} value={hide(i.unit_price * i.qty)} strong />
            <Row label="سعر القطعة للزبون" value={hide(i.unit_price)} tone="soft" />
            <Row label="ربح القطعة المسجّل" value={hide(i.profit)} tone="soft" />
            {o.status === "delivered" && i.points_per_unit != null && <Row label="نقاط هذا البند" value={String(i.points_per_unit * i.qty)} tone="success" />}
          </View>
        ))}
        {o.items_total != null && <Row label="قيمة المنتجات" value={hide(o.items_total)} /> }
        <Row label="أجرة التوصيل" value={hide(o.delivery_fee)} tone="soft" />
        <Row label="المطلوب من الزبون" value={hide(o.total)} strong tone="brand" />
      </Card>
      <Card>
        <Txt kind="heading">ربحك من الطلب</Txt>
        <Row label={reversed ? "الربح المستحق" : o.status === "delivered" ? "ربح التسليم" : "الربح المتوقع"}
          value={hide(reversed ? 0 : pr.profit)} tone={reversed ? "danger" : "success"} strong />
        {rate != null && !reversed && <Row label="نسبة الربح من قيمة المنتجات" value={hideAmounts ? "••••" : `${rate}%`} tone="soft" />}
        {points != null && <Row label="النقاط المحصّلة بعد التسليم" value={String(points)} tone="success" /> }
        {o.status === "returned" && o.delivered_at && <Txt kind="caption" tone="soft">عُكست نقاط التسليم عند الإرجاع.</Txt>}
        {o.status !== "delivered" && !reversed && <Txt kind="caption" tone="soft">تُحتسب النقاط عند التسليم.</Txt>}
        {(o.adjustments ?? []).map((a, n) => <Banner key={n} tone="gold" message={`خُصم ${hide(a.amount)} من ربحك. السبب ${a.reason}`} />)}
        {!!o.adjustments?.length && <Row label="الربح قبل الخصم" value={hide(pr.before)} tone="soft" />}

      </Card>
      <Button variant="ghost" title="تحديث الحالة" loading={busy} onPress={onRefresh} />
    </ScrollView>
  );
}
