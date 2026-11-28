import React from "react";
import { ScrollView, View } from "react-native";
import { Button, Card, Row, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { orderProfit, type Order, type Profile } from "../model";
import { StatusBadge, needsFollowUp } from "../parts";

export function HomeScreen({ profile, orders, cartCount, hideAmounts, startOrder, openOrder, goOrders }: { profile: Profile; orders: Order[]; cartCount: number; hideAmounts: boolean; startOrder: () => void; openOrder: (id: string) => void; goOrders: () => void }) {
  const follow = orders.filter((o) => needsFollowUp(o.status));
  const today = new Date().toDateString();
  const todays = orders.filter((o) => new Date(o.created_at).toDateString() === today && !["cancelled", "returned"].includes(o.status));
  const todayProfit = todays.reduce((a, o) => a + orderProfit(o).profit, 0);
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <Card tone="brand">
        <Txt kind="title" tone="onBrand">أهلاً {profile.name.split(" ")[0]}</Txt>
        <Txt tone="onBrand">{profile.team}</Txt>
        <Button title={cartCount ? `أكملي طلبك (${cartCount})` : "ابدئي طلباً جديداً"} variant="secondary" onPress={startOrder} />
      </Card>
      <Card>
        <Txt kind="heading">اليوم</Txt>
        <Row label="طلبات أُرسلت اليوم" value={String(todays.length)} />
        <Row label="ربح متوقع منها" value={hideAmounts ? "••••" : formatMoney(todayProfit)} tone="success" />
      </Card>
      <Card>
        <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
          <Txt kind="heading">طلبات تحتاج متابعتك</Txt>
          <Txt tone="gold" style={{ fontFamily: "ArabicBold" }}>{follow.length}</Txt>
        </View>
        {follow.length === 0 && <Txt tone="soft">لا توجد طلبات تنتظر متابعتك الآن.</Txt>}
        {follow.slice(0, 4).map((o) => (
          <View key={o.id} style={{ gap: space.xs }}>
            <Button variant="ghost" title={`طلب ${o.order_no} · ${o.customer_name}`} onPress={() => openOrder(o.id)} />
            <StatusBadge status={o.status} />
          </View>
        ))}
        {follow.length > 0 && <Button small variant="secondary" title="كل الطلبات" onPress={goOrders} />}
      </Card>
    </ScrollView>
  );
}
