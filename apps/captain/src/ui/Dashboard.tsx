import {
  Pressable,
  ScrollView,
  View,
  type ScrollViewProps,
} from "react-native";
import { Button, Card, Icon, Text, useTheme } from "./primitives";
import { followupStatuses, money, type OrderFilter } from "../domain/model";
import type { Order, Snapshot } from "../domain/types";

const workDate = new Intl.DateTimeFormat("ar-SY", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Asia/Damascus",
});
const earliest = (orders: Order[]) =>
  orders.reduce<Order | undefined>(
    (first, order) =>
      !first || Date.parse(order.created_at) < Date.parse(first.created_at)
        ? order
        : first,
    undefined,
  );

export function Dashboard({
  data,
  remaining,
  preparationTotal,
  hideBalance,
  onOrders,
  onAccount,
  onBasket,
  onOrder,
  refreshControl,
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
  refreshControl?: ScrollViewProps["refreshControl"];
  top?: React.ReactNode;
}) {
  const { colors, s } = useTheme();
  // Private sales have their own section in the orders tab.
  const work = data.orders.filter((o) => o.order_source !== "captain_sale");
  const assigned = work.filter((o) => o.status === "assigned");
  const enRoute = work.filter((o) => o.status === "in_delivery");
  const followup = work.filter((o) =>
    followupStatuses.includes(o.status),
  );
  const nextOrder =
    earliest(enRoute) || earliest(assigned) || earliest(followup);
  const prepare = enRoute.length > 0 && remaining > 0;
  const completion = preparationTotal
    ? Math.round((1 - remaining / preparationTotal) * 100)
    : 0;
  const counts = [
    {
      status: "assigned",
      label: "جديدة",
      count: assigned.length,
      icon: "inbox",
    },
    {
      status: "in_delivery",
      label: "قيد التوصيل",
      count: enRoute.length,
      icon: "truck",
    },
    {
      status: "followup",
      label: "للمتابعة",
      count: followup.length,
      icon: "phoneoff",
    },
  ] as const;
  return (
    <ScrollView
      refreshControl={refreshControl}
      contentContainerStyle={s.content}
      testID="dashboard-screen"
    >
      <View style={{ gap: 4 }}>
        <Text style={s.muted}>{workDate.format(new Date())}</Text>
        <Text accessibilityRole="header" style={s.pageTitle}>
          لوحة اليوم
        </Text>
      </View>
      {top}
      <Card
        style={{
          backgroundColor: colors.navy,
          borderColor: colors.navy,
          gap: 13,
          padding: 18,
        }}
      >
        <View style={s.row}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              backgroundColor: "rgba(255,255,255,.13)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name={prepare ? "box" : nextOrder ? "pin" : "checkc"}
              color={colors.accent}
              size={24}
            />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: colors.headerText, fontSize: 13 }}>
              الخطوة التالية
            </Text>
            <Text
              style={{
                color: "#fff",
                fontSize: 20,
                lineHeight: 28,
                fontWeight: "700",
              }}
            >
              {prepare
                ? "جهّز منتجات الطلبات"
                : nextOrder
                  ? enRoute.length
                    ? "تابع التوصيل"
                    : assigned.length
                      ? "راجع أقدم طلب جديد"
                      : "راجع طلبات المتابعة"
                  : "شغلك مرتب"}
            </Text>
          </View>
        </View>
        {prepare ? (
          <>
            <View style={s.row}>
              <Text style={{ color: colors.headerText, flex: 1 }}>
                تجهيز منتجات {enRoute.length} طلب
              </Text>
              <Text style={{ color: colors.accent, fontWeight: "700" }}>
                {completion}%
              </Text>
            </View>
            <View
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: completion }}
              style={{
                backgroundColor: "rgba(255,255,255,.17)",
                height: 6,
                borderRadius: 6,
              }}
            >
              <View
                style={{
                  width: completion + "%",
                  alignSelf: "flex-end",
                  height: 6,
                  borderRadius: 6,
                  backgroundColor: colors.accent,
                }}
              />
            </View>
            <Button
              label="افتح سلة التجهيز"
              onPress={onBasket}
              icon="box"
              accent
            />
          </>
        ) : nextOrder ? (
          <>
            <Text
              style={{ color: "#fff", fontWeight: "700" }}
              numberOfLines={2}
            >
              {nextOrder.customer_name} · #{nextOrder.order_no}
            </Text>
            {!!nextOrder.customer_address && (
              <Text style={{ color: colors.headerText }} numberOfLines={2}>
                {nextOrder.customer_address}
              </Text>
            )}
            <Button
              label="افتح الطلب"
              onPress={() => onOrder(nextOrder)}
              icon="eye"
              accent
            />
          </>
        ) : (
          <Text style={{ color: colors.headerText }}>
            ما في طلبات تحتاج إجراء حاليًا.
          </Text>
        )}
      </Card>
      <View style={[s.row, { alignItems: "stretch" }]}>
        {counts.map(({ status, label, count, icon }) => (
          <Pressable
            key={status}
            accessibilityRole="button"
            accessibilityLabel={label + "، " + count + " طلب"}
            onPress={() => onOrders(status)}
            style={({ pressed }) => [
              s.card,
              {
                flex: 1,
                minWidth: 0,
                padding: 10,
                gap: 3,
                alignItems: "flex-end",
                backgroundColor: pressed ? colors.soft : colors.card,
              },
            ]}
          >
            <Icon name={icon} size={19} color={colors.primary} />
            <Text style={{ fontSize: 22, fontWeight: "700", lineHeight: 28 }}>
              {count}
            </Text>
            <Text style={[s.muted, { fontSize: 12 }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="افتح حسابي والتحصيل"
        onPress={onAccount}
        style={({ pressed }) => [
          s.card,
          s.row,
          { backgroundColor: pressed ? colors.soft : colors.card, gap: 12 },
        ]}
      >
        <View style={s.iconButton}>
          <Icon name="wallet" />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={s.muted}>المتبقي لتسليمه للإدارة</Text>
          <Text style={{ fontSize: 20, fontWeight: "700" }}>
            {hideBalance
              ? "••••"
              : money(data.balance?.balance, data.settings.currency)}
          </Text>
        </View>
        <Icon name="chev" size={16} color={colors.muted} />
      </Pressable>
      {preparationTotal > 0 && !prepare && (
        <Button
          label="سلة المنتجات · جاهزة"
          outline
          icon="checkc"
          onPress={onBasket}
        />
      )}
    </ScrollView>
  );
}
