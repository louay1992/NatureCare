import React, { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Banner, Button, Card, Chip, Empty, Field, Row, Txt } from "../../design/kit";
import { color, space } from "../../design/tokens";
import { formatDate, formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { digits, orderProfit, statuses, type Order, type OrderEvent } from "../model";
import { service } from "../api";
import { StatusBadge, needsFollowUp } from "../parts";
import { fold } from "./Catalog";

const groups: [string, string, (s: string) => boolean][] = [
  ["all", "الكل", () => true],
  ["follow", "تحتاج متابعة", needsFollowUp],
  ["active", "قيد التنفيذ", (s) => ["assigned", "in_delivery"].includes(s)],
  ["done", "تم التسليم", (s) => s === "delivered"],
  ["closed", "ملغاة ومرتجعة", (s) => ["cancelled", "returned"].includes(s)],
];

export function OrdersScreen({ orders, open, refreshing, onRefresh, updatedAt, error, hideAmounts }: { orders: Order[]; open: (id: string) => void; refreshing: boolean; onRefresh: () => void; updatedAt: number; error: string; hideAmounts: boolean }) {
  const [group, setGroup] = useState("all");
  const [query, setQuery] = useState("");
  const counts = useMemo(() => Object.fromEntries(groups.map(([k, , f]) => [k, orders.filter((o) => f(o.status)).length])), [orders]);
  const list = useMemo(() => {
    const f = groups.find((g) => g[0] === group)![2];
    const q = fold(query);
    return orders.filter((o) => f(o.status) && (!q || String(o.order_no).includes(digits(query).trim()) || fold(o.customer_name).includes(q) || o.customer_phone.includes(digits(query).trim())));
  }, [orders, group, query]);
  return (
    <FlashList
      data={list}
      keyExtractor={(o) => o.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.brand} />}
      contentContainerStyle={{ padding: space.md }}
      ListHeaderComponent={
        <View style={{ gap: space.md, paddingBottom: space.md }}>
          {!!error && <Banner tone="danger" message={error} />}
          <Field label="بحث" value={query} onChangeText={setQuery} placeholder="رقم الطلب أو اسم الزبون أو رقمه" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: space.sm }}>
            {groups.map(([k, t]) => <Chip key={k} title={`${t} (${counts[k]})`} active={group === k} onPress={() => setGroup(k)} />)}
          </ScrollView>
          {!!updatedAt && <Txt kind="caption" tone="faint">آخر تحديث {formatDate(new Date(updatedAt).toISOString())}</Txt>}
        </View>
      }
      ListEmptyComponent={<Empty title={orders.length ? "لا توجد طلبات مطابقة" : "لا توجد طلبات بعد"} body={orders.length ? "غيّري الفلتر أو كلمة البحث." : "عندما ترسلين أول طلب يظهر هنا مع حالته."} />}
      renderItem={({ item: o }) => (
        <View style={{ paddingVertical: space.xs }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`طلب ${o.order_no}، ${o.customer_name}`} onPress={() => open(o.id)}>
            <Card>
              <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
                <Txt kind="heading">طلب {o.order_no}</Txt>
                <StatusBadge status={o.status} />
              </View>
              <Txt>{o.customer_name}</Txt>
              <Row label={formatDate(o.created_at)} value={formatMoney(o.total)} tone="soft" />
              <Row label="ربحك" value={hideAmounts ? "••••" : formatMoney(orderProfit(o).profit)} tone="success" />
            </Card>
          </Pressable>
        </View>
      )}
    />
  );
}

function Timeline({ order }: { order: Order }) {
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
        <View key={n} style={{ flexDirection: "row-reverse", gap: space.md, alignItems: "flex-start" }}>
          <View style={{ alignItems: "center", width: 14, paddingTop: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: n === events.length - 1 ? color.brand : color.lineStrong }} />
            {n < events.length - 1 && <View style={{ width: 2, height: 30, backgroundColor: color.line }} />}
          </View>
          <View style={{ flex: 1 }}>
            <Txt style={{ fontFamily: n === events.length - 1 ? "ArabicBold" : "Arabic" }}>
              {e.kind === "created" ? "أُرسل الطلب" : e.kind === "price" ? "تعديل سعر معتمد" : e.kind === "admin_cancel" ? "ألغته الإدارة" : statuses[e.status] || e.status}
            </Txt>
            <Txt kind="caption" tone="faint">{formatDate(e.at)}</Txt>
          </View>
        </View>
      ))}
    </Card>
  );
}

export function OrderDetail({ order: o, hideAmounts, onRefresh, busy }: { order: Order; hideAmounts: boolean; onRefresh: () => void; busy: boolean }) {
  const pr = orderProfit(o);
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <Card>
        <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
          <Txt kind="title">طلب {o.order_no}</Txt>
          <StatusBadge status={o.status} />
        </View>
        {!!o.assignment_reason && o.status === "new" && <Banner tone="warning" message={o.assignment_reason} />}
        <Txt kind="small" tone="faint">{formatDate(o.created_at)} · {statuses[o.status] || o.status}</Txt>
        <Txt>{o.customer_name} · {isolateLtr(formatPhone(o.customer_phone))}</Txt>
        <Txt tone="soft">{o.customer_address}</Txt>
      </Card>
      <Timeline order={o} />
      <Card>
        <Txt kind="heading">البنود</Txt>
        {o.items.map((i, n) => <Row key={n} label={`${i.name} × ${i.qty}`} value={formatMoney(i.unit_price * i.qty)} />)}
        <Row label="أجرة التوصيل" value={formatMoney(o.delivery_fee)} tone="soft" />
        <Row label="المطلوب من الزبون" value={formatMoney(o.total)} strong tone="brand" />
      </Card>
      <Card>
        <Txt kind="heading">ربحك من الطلب</Txt>
        <Row label="الربح الحالي" value={hide(pr.profit)} tone="success" strong />
        {(o.adjustments ?? []).map((a, n) => <Banner key={n} tone="gold" message={`خُصم ${formatMoney(a.amount)} من ربحك — السبب: ${a.reason}`} />)}
        {!!o.adjustments?.length && <Row label="الربح قبل الخصم" value={hide(pr.before)} tone="soft" />}
        <Txt kind="caption" tone="faint">هذا ربح متوقع بحسب أسعار الطلب. تحصيل الربح وصرفه لم يُفعَّل بعد في التطبيق.</Txt>
      </Card>
      <Button variant="ghost" title="تحديث الحالة" loading={busy} onPress={onRefresh} />
    </ScrollView>
  );
}
