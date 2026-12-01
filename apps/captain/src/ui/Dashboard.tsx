// "Today": the next order with everything needed to act on it, what needs the captain's action, today's counts,
// the orders after the next one, and the custody. One gold action per screen (60/30/10): the hero's main button.
import { Pull, type Refresh } from "./motion";
import React from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Button, Icon, RollingNumber, StatusBadge, Text, useTheme } from "./primitives";
import { followupStatuses, mapLink, money, cashDue, phone, statuses, walletPaid, whatsapp, type OrderFilter } from "../domain/model";
import type { Order, Snapshot, Status } from "../domain/types";

const workDate = new Intl.DateTimeFormat("ar-SY-u-nu-latn", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Asia/Damascus",
});
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Damascus" }).format(d);
const byAge = (a: Order, b: Order) => Date.parse(a.created_at) - Date.parse(b.created_at);

export function Dashboard({
  data,
  remaining,
  preparationTotal,
  hideBalance,
  onOrders,
  onAccount,
  onBasket,
  onOrder,
  onAction,
  onStock,
  followups,
  onFollowups,
  refresh,
  top,
}: {
  data: Snapshot;
  remaining: number;
  preparationTotal: number;
  hideBalance: boolean;
  onOrders: (status: OrderFilter) => void;
  onAccount: () => void;
  onBasket: () => void;
  onOrder: (o: Order) => void;
  onAction?: (o: Order, to: Status) => void;
  /** Opens the stock tab filtered to what ran out (or ran low). */
  onStock?: (filter: "out" | "low") => void;
  /** 3.4: follow-ups needing the captain today (due calls, postponed deliveries due today, late ones). */
  followups?: { due: number; today: number; late: number; total: number };
  onFollowups?: (filter: "followup" | "postponed") => void;
  refresh?: Refresh;
  top?: React.ReactNode;
}) {
  const { colors, s } = useTheme();
  const currency = data.settings.currency || "";
  // Private sales have their own section in the orders tab.
  const work = data.orders.filter((o) => o.order_source !== "captain_sale");
  const assigned = work.filter((o) => o.status === "assigned").sort(byAge);
  const enRoute = work.filter((o) => o.status === "in_delivery").sort(byAge);
  const followup = work.filter((o) => followupStatuses.includes(o.status)).sort(byAge);
  const queue = [...enRoute, ...assigned, ...followup];
  const next = queue[0];
  const after = queue.slice(1, 4);
  const today = dayKey(new Date());
  const deliveredToday = work.filter((o) => o.status === "delivered" && o.delivered_at && dayKey(new Date(o.delivered_at)) === today);
  const feesToday = deliveredToday.reduce((n, o) => n + Number(o.delivery_fee || 0), 0);
  const prepare = enRoute.length > 0 && remaining > 0;
  const completion = preparationTotal ? Math.round((1 - remaining / preparationTotal) * 100) : 0;
  const low = Number(data.settings.low_stock || 3);
  // What is free to sell, split into out of stock and running low (reference v1.7, section 6).
  const free = (i: (typeof data.stock)[number]) => Math.max(0, Number(i.qty) - Number(i.reserved || 0));
  const out = data.stock.filter((i) => free(i) <= 0),
    lowStock = data.stock.filter((i) => free(i) > 0 && free(i) <= low),
    short = [...out, ...lowStock];
  const follow = followups && followups.due + followups.today + followups.late > 0 ? followups : null;
  const needsAction = prepare || short.length > 0 || !!follow;
  const counts = [
    { status: "assigned", label: "جديد", count: assigned.length, icon: "inbox" },
    { status: "in_delivery", label: "قيد التوصيل", count: enRoute.length, icon: "truck" },
    { status: "followup", label: "للمتابعة", count: followup.length, icon: "phoneoff" },
    { status: "delivered", label: "سُلّمت اليوم", count: deliveredToday.length, icon: "checkc" },
  ] as const;
  const open = (url: string | null) => url && void Linking.openURL(url).catch(() => {});
  return (
    <Pull refresh={refresh}>
    <ScrollView contentContainerStyle={s.content} testID="dashboard-screen">
      <View style={{ gap: 2 }}>
        <Text style={s.muted}>{workDate.format(new Date())}</Text>
        <Text accessibilityRole="header" style={s.pageTitle}>
          اليوم
        </Text>
      </View>
      {top}

      {next ? (
        <LinearGradient colors={[colors.navy, colors.primary]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={{ borderRadius: 24, padding: 18, gap: 12 }}>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Text style={{ color: colors.headerText, fontSize: 13, lineHeight: 21 }}>
              الطلب التالي · {queue.length > 1 ? `1 من ${queue.length}` : "الوحيد الآن"}
            </Text>
            <View style={[s.row, { backgroundColor: "rgba(255,255,255,.14)", borderRadius: 11, paddingHorizontal: 9, minHeight: 24, gap: 4 }]}>
              <Icon name={statuses[next.status].icon} size={14} color="#FFFAF0" />
              <Text style={{ color: "#FFFAF0", fontSize: 12, lineHeight: 20, fontWeight: "700" }}>{statuses[next.status].label}</Text>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`افتح الطلب ${next.order_no}`} onPress={() => onOrder(next)} style={{ gap: 4 }}>
            <Text style={{ color: "#FFFAF0", fontSize: 20, lineHeight: 30, fontWeight: "700" }} numberOfLines={2}>
              {next.customer_name}
            </Text>
            {!!next.customer_address && (
              <Text style={{ color: colors.headerText }} numberOfLines={2}>
                {next.customer_address}
              </Text>
            )}
            {!!next.note && (
              <View style={[s.row, { backgroundColor: "rgba(255,255,255,.1)", borderRadius: 12, padding: 8, alignItems: "flex-start" }]}>
                <Icon name="note" size={16} color={colors.accent} />
                <Text style={{ color: "#F3DFB0", fontSize: 13, lineHeight: 21, flex: 1 }} numberOfLines={2}>
                  {next.note}
                </Text>
              </View>
            )}
          </Pressable>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Text style={{ color: colors.headerText, fontSize: 13 }}>#{next.order_no} · {walletPaid(next) ? "مدفوع من الرصيد · لا تحصيل نقدي" : "للتحصيل"}</Text>
            <Text style={{ color: "#FFFAF0", fontSize: 22, lineHeight: 30, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(cashDue(next), currency)}</Text>
          </View>
          <View style={s.row}>
            {[
              { label: "اتصال", icon: "phone", url: "tel:" + phone(next.customer_phone, "") },
              { label: "واتساب", icon: "wa", url: whatsapp(next, data.captain.name, data.settings.business_name || "", currency, data.settings.phone_country || "") },
              { label: "الخريطة", icon: "pin", url: mapLink(next) },
            ].map((c) => (
              <Pressable
                key={c.label}
                accessibilityRole="button"
                accessibilityLabel={c.label + " — " + next.customer_name}
                disabled={!c.url}
                onPress={() => open(c.url)}
                style={[s.row, { flex: 1, minHeight: 48, borderRadius: 14, justifyContent: "center", gap: 6, backgroundColor: "rgba(255,255,255,.12)", opacity: c.url ? 1 : 0.4 }]}
              >
                <Icon name={c.icon} size={18} color="#FFFAF0" />
                <Text style={{ color: "#FFFAF0", fontSize: 13, fontWeight: "700" }}>{c.label}</Text>
              </Pressable>
            ))}
          </View>
          {onAction && (
            <Button
              accent
              icon={next.status === "in_delivery" ? "checkc" : "truck"}
              label={next.status === "in_delivery" ? "تم التسليم" : "ابدأ التوصيل"}
              testID="today-primary"
              onPress={() => onAction(next, next.status === "in_delivery" ? "delivered" : "in_delivery")}
            />
          )}
        </LinearGradient>
      ) : needsAction ? null : (
        <View style={[s.card, { alignItems: "center", gap: 8, paddingVertical: 24 }]}>
          <Icon name="checkc" size={32} color={colors.green} />
          <Text style={{ fontWeight: "700" }}>شغلك مرتب</Text>
          <Text style={s.muted}>لا طلبات تحتاج إجراءً الآن.</Text>
        </View>
      )}

      {needsAction && (
        <View style={{ gap: 10 }}>
          <Text style={s.heading}>يحتاج تصرفك</Text>
          {follow && (
            // The late before the coming: overdue and due first, then today's postponed deliveries.
            <Pressable testID="today-followups" accessibilityRole="button" accessibilityLabel={`${follow.total} طلب يحتاج متابعتك اليوم، افتح المتابعة`}
              onPress={() => onFollowups?.(follow.due || follow.late ? "followup" : "postponed")}
              style={({ pressed }) => [s.card, { gap: 6, borderWidth: 1, borderColor: follow.due || follow.late ? colors.red + "55" : colors.border, backgroundColor: pressed ? colors.soft : colors.card }]}>
              <View style={s.row}>
                <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: follow.due || follow.late ? colors.dangerFill : colors.soft, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="hourglass" size={20} color={follow.due || follow.late ? colors.red : colors.primary} />
                </View>
                <Text style={{ fontWeight: "700", flex: 1 }}>{follow.total} {follow.total === 1 ? "طلب يحتاج متابعتك اليوم" : "طلبات تحتاج متابعتك اليوم"}</Text>
                <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={16} color={colors.muted} /></View>
              </View>
              <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
                {follow.due > 0 && <StatusBadge label={follow.due + " اتصال مستحق"} tone="danger" />}
                {follow.late > 0 && <StatusBadge label={follow.late + " حان موعدها"} tone="danger" />}
                {follow.today > 0 && <StatusBadge label={follow.today + " توصيل اليوم"} tone="info" />}
              </View>
            </Pressable>
          )}
          {prepare && (
            <Pressable accessibilityRole="button" accessibilityLabel="افتح سلة التجهيز" onPress={onBasket} style={[s.card, { gap: 8 }]}>
              <View style={s.row}>
                <Icon name="box" size={22} />
                <Text style={{ fontWeight: "700", flex: 1 }}>جهّز منتجات الطلبات</Text>
                <Text style={{ fontWeight: "700", color: colors.primary }}>{completion}%</Text>
              </View>
              <Text style={s.muted}>منتجات {enRoute.length} طلب قيد التوصيل</Text>
              <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: completion }} style={{ backgroundColor: colors.soft, height: 8, borderRadius: 4 }}>
                <View style={{ width: completion + "%", alignSelf: "flex-end", height: 8, borderRadius: 4, backgroundColor: colors.accent }} />
              </View>
            </Pressable>
          )}
          {short.length > 0 && (
            // Out of stock and low are told apart, each item with what is free to sell; a tap opens the stock tab
            // filtered to them.
            <Pressable
              testID="today-stock-alert"
              accessibilityRole="button"
              accessibilityLabel={[out.length ? out.length + " نفد" : "", lowStock.length ? lowStock.length + " منخفض" : ""].filter(Boolean).join("، ") + "، افتح المخزون"}
              onPress={() => onStock?.(out.length ? "out" : "low")}
              style={({ pressed }) => [s.card, { gap: 8, borderWidth: 1, borderColor: out.length ? colors.red + "55" : colors.warning + "55", backgroundColor: pressed ? colors.soft : colors.card }]}
            >
              <View style={s.row}>
                <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: out.length ? colors.dangerFill : colors.warningFill, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="store" size={20} color={out.length ? colors.red : colors.warning} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontWeight: "700" }}>{out.length ? "منتجات نفدت من مستودعك" : "منتجات قاربت على النفاد"}</Text>
                  <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
                    {out.length > 0 && <StatusBadge label={out.length + " نفد"} tone="danger" />}
                    {lowStock.length > 0 && <StatusBadge label={lowStock.length + " منخفض"} tone="warning" />}
                  </View>
                </View>
                <View style={{ transform: [{ rotate: "90deg" }] }}>
                  <Icon name="chev" size={16} color={colors.muted} />
                </View>
              </View>
              {short.slice(0, 3).map((i) => (
                <View key={i.product_id || i.products.name} style={[s.row, { justifyContent: "space-between", gap: 8 }]}>
                  <Text numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{i.products.name}</Text>
                  <Text style={{ fontWeight: "700", color: free(i) <= 0 ? colors.red : colors.warning, fontVariant: ["tabular-nums"] }}>
                    {free(i) <= 0 ? "نفد" : "متاح " + free(i)}
                  </Text>
                </View>
              ))}
              {short.length > 3 && <Text style={s.muted}>و{short.length - 3} غيرها</Text>}
            </Pressable>
          )}
        </View>
      )}
      {!next && needsAction && (
        // With something to do, the calm message steps back to one line after it.
        <View testID="today-calm" style={[s.row, { gap: 8, paddingHorizontal: 4 }]}>
          <Icon name="checkc" size={18} color={colors.green} />
          <Text style={s.muted}>لا طلبات توصيل تنتظرك الآن.</Text>
        </View>
      )}

      {/* Two by two, so every label reads in full on a 360 screen and with large text (roadmap ع2). */}
      <View style={[s.row, { flexWrap: "wrap", alignItems: "stretch", gap: 8 }]}>
        {counts.map(({ status, label, count, icon }) => (
          <Pressable
            key={status}
            accessibilityRole="button"
            accessibilityLabel={label + "، " + count + " طلب"}
            onPress={() => onOrders(status)}
            style={({ pressed }) => [
              s.card,
              s.row,
              { flexBasis: "47%", flexGrow: 1, minWidth: 0, padding: 12, gap: 10, backgroundColor: pressed ? colors.soft : colors.card },
            ]}
          >
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Icon name={icon} size={20} color={colors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <RollingNumber value={count} format={(n) => String(n)} style={{ fontSize: 20, fontWeight: "700", lineHeight: 28, fontVariant: ["tabular-nums"] }} />
              <Text style={[s.muted, { fontSize: 13, lineHeight: 22 }]}>{label}</Text>
            </View>
          </Pressable>
        ))}
      </View>

      {after.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={s.heading}>التالي بعده</Text>
          {/* Closure: the last card peeks so the strip reads as scrollable (Motion UI laws). */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, flexDirection: "row-reverse", paddingLeft: 4 }}>
            {after.map((o) => (
              <Pressable
                key={o.id}
                accessibilityRole="button"
                accessibilityLabel={`الطلب ${o.order_no}، ${o.customer_name}`}
                onPress={() => onOrder(o)}
                style={[s.card, { width: 220, gap: 6 }]}
              >
                <StatusBadge label={statuses[o.status].label} tone={statuses[o.status].tone} icon={statuses[o.status].icon} />
                <Text style={{ fontWeight: "700" }} numberOfLines={1}>
                  {o.customer_name}
                </Text>
                <Text style={s.muted} numberOfLines={1}>
                  {o.customer_address || o.governorate || ""}
                </Text>
                <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(cashDue(o), currency)}</Text>
                {walletPaid(o) && <Text style={s.muted} numberOfLines={1}>مدفوع من الرصيد · لا تحصيل نقدي</Text>}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="افتح حسابي والتحصيل"
        onPress={onAccount}
        style={({ pressed }) => [s.card, s.row, { backgroundColor: pressed ? colors.soft : colors.card, gap: 12 }]}
      >
        <View style={[s.iconButton, { backgroundColor: colors.soft, borderWidth: 0 }]}>
          <Icon name="wallet" />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={s.muted}>معك للإدارة</Text>
          {hideBalance ? (
            <Text style={{ fontSize: 20, lineHeight: 30, fontWeight: "700" }}>••••</Text>
          ) : (
            <RollingNumber value={Number(data.balance?.balance || 0)} format={(n) => money(n, currency)} style={{ fontSize: 20, lineHeight: 30, fontWeight: "700", fontVariant: ["tabular-nums"] }} />
          )}
          {feesToday > 0 && <Text style={s.muted}>أجورك اليوم {hideBalance ? "••••" : money(feesToday, currency)}</Text>}
        </View>
        <Icon name="chev" size={16} color={colors.muted} />
      </Pressable>
      {preparationTotal > 0 && !prepare && <Button label="سلة المنتجات · جاهزة" outline icon="checkc" onPress={onBasket} />}
    </ScrollView>
    </Pull>
  );
}
