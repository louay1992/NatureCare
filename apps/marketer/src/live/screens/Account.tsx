import React from "react";
import { ScrollView, Switch, View } from "react-native";
import { Banner, Button, Card, Row, Txt } from "../../design/kit";
import { color, space } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { orderProfit, type Order, type Profile } from "../model";

export function AccountScreen({ profile, orders, hideAmounts, setHideAmounts, onRefresh, onLogout, busy, version }: { profile: Profile; orders: Order[]; hideAmounts: boolean; setHideAmounts: (v: boolean) => void; onRefresh: () => void; onLogout: () => void; busy: boolean; version: string }) {
  // Expected profit is the profit of orders that are still alive or delivered. It is an estimate from order prices,
  // not a balance: the server has no ledger of payments, withdrawals or settlements yet.
  const live = orders.filter((o) => !["cancelled", "returned"].includes(o.status));
  const expected = live.reduce((a, o) => a + orderProfit(o).profit, 0);
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <Card tone="brand">
        <Txt kind="title" tone="onBrand">{profile.name}</Txt>
        <Txt tone="onBrand">{[profile.team, profile.province].filter(Boolean).join(" · ")}</Txt>
      </Card>
      <Card>
        <Txt kind="heading">أرباحي</Txt>
        <Row label="ربح متوقع من الطلبات الجارية والمسلَّمة" value={hideAmounts ? "••••" : formatMoney(expected)} tone="success" strong />
        <Banner tone="info" message="رصيد الأرباح القابلة للسحب وكشف الحركات غير مفعّلين بعد: لا يوجد سجل مالي موثوق على الخادم. لن يُعرض رصيد إلا عندما تعتمد الإدارة قواعد الاستحقاق والسحب." />
      </Card>
      <Card>
        <Txt kind="heading">التفضيلات</Txt>
        <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", minHeight: 48 }}>
          <Txt style={{ flexShrink: 1 }}>إخفاء المبالغ والأرباح</Txt>
          <Switch accessibilityLabel="إخفاء المبالغ والأرباح" value={hideAmounts} onValueChange={setHideAmounts} trackColor={{ true: color.brand, false: color.lineStrong }} />
        </View>
      </Card>
      <Button variant="secondary" title="تحديث بيانات الحساب والكتالوج" loading={busy} onPress={onRefresh} />
      <Button variant="danger" title="تسجيل الخروج" onPress={onLogout} />
      <Txt kind="caption" tone="faint" style={{ textAlign: "center" }}>{version}</Txt>
    </ScrollView>
  );
}
