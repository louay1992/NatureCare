import React, { useEffect, useState } from "react";
import { ScrollView, Switch, View } from "react-native";
import { Banner, Button, Card, Row, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { orderProfit, type Order, type Profile } from "../model";
import { push } from "../push";

export function AccountScreen({ profile, orders, hideAmounts, setHideAmounts, onRefresh, onLogout, busy, version, openSettings, openCustomers, openWallet, customize, appearance }: {
  profile: Profile; orders: Order[]; hideAmounts: boolean; setHideAmounts: (v: boolean) => void;
  onRefresh: () => void; onLogout: () => void; busy: boolean; version: string;
  openSettings: () => void; openCustomers: () => void; openWallet: () => void; customize: () => void; appearance: () => void;
}) {
  const color = usePalette();
  const live = orders.filter((o) => !["cancelled", "returned", "delivered"].includes(o.status));
  const expected = live.reduce((a, o) => a + orderProfit(o).profit, 0);
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <Card tone="brand">
        <Txt kind="title" tone="onBrand">{profile.name}</Txt>
        <Txt tone="onBrand">{[profile.team, profile.province].filter(Boolean).join(" · ")}</Txt>
      </Card>
      <Button variant="secondary" title="الملف والأمان" onPress={openSettings} />
      <Button variant="secondary" title="العملاء" onPress={openCustomers} />
      <Card>
        <Txt kind="heading">أرباحي</Txt>
        <Row label="ربح متوقع من الطلبات الجارية" value={hideAmounts ? "••••" : formatMoney(expected)} tone="success" strong />
        <Button title="الرصيد وكشف الحركات" variant="secondary" onPress={openWallet} />
      </Card>
      <Notifications />
      <Card>
        <Txt kind="heading">التفضيلات</Txt>
        <Button title="مظهر التطبيق" variant="ghost" onPress={appearance} />
        <Button title="تخصيص بطاقات الرئيسية" variant="ghost" onPress={customize} />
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

function Notifications() {
  const [state, setState] = useState<{ configured: boolean; bound: boolean; permission: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    push.status().then((s) => active && setState(s)).catch(() => {});
    return () => { active = false; };
  }, []);
  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      if (state?.bound) await push.disable();
      else await push.enable();
      setState(await push.status());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Txt kind="heading">إشعارات الطلبات</Txt>
      <Txt tone="soft" kind="small">يصلك إشعار عند تغيّر حالة طلباتك فقط. يظهر رقم الطلب وحالته، دون اسم الزبون أو رقمه.</Txt>
      {!state ? null : !state.configured ? (
        <Banner tone="info" message="الإشعارات غير مهيأة في هذا الإصدار. ستُفعَّل في تحديث قادم." />
      ) : state.bound ? (
        <Button variant="secondary" title="إيقاف الإشعارات على هذا الهاتف" loading={busy} onPress={() => void toggle()} />
      ) : (
        <Button variant="secondary" title="تفعيل الإشعارات" loading={busy} onPress={() => void toggle()} />
      )}
      {!!error && <Banner tone="danger" message={error} />}
    </Card>
  );
}
