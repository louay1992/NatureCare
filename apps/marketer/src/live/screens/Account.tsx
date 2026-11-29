import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, Switch, View } from "react-native";
import { Banner, Button, Card, Field, Row, Txt } from "../../design/kit";
import { color, space } from "../../design/tokens";
import { formatDate, formatMoney } from "../../design/format";
import { randomUUID } from "expo-crypto";
import { digits, entryKinds, expectedProfit, withdrawalProblem, withdrawalStates, type Order, type Profile, type Statement } from "../model";
import { service } from "../api";
import { push } from "../push";

export function AccountScreen({ profile, orders, hideAmounts, setHideAmounts, onRefresh, onLogout, busy, version }: { profile: Profile; orders: Order[]; hideAmounts: boolean; setHideAmounts: (v: boolean) => void; onRefresh: () => void; onLogout: () => void; busy: boolean; version: string }) {
  // Expected profit: orders on their way (it becomes due on delivery and then appears in the balance).
  const expected = expectedProfit(orders);
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <Card tone="brand">
        <Txt kind="title" tone="onBrand">{profile.name}</Txt>
        <Txt tone="onBrand">{[profile.team, profile.province].filter(Boolean).join(" · ")}</Txt>
      </Card>
      <Earnings expected={expected} hideAmounts={hideAmounts} refreshKey={orders.length + ":" + orders.filter((o) => o.status === "delivered").length} />
      <Notifications />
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

function Notifications() {
  const [state, setState] = useState<{ configured: boolean; bound: boolean; permission: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    push.status().then((s) => active && setState(s)).catch(() => {});
    return () => { active = false; };
  }, []);
  const enable = async () => {
    setBusy(true);
    setError("");
    try {
      await push.enable();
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
        <Banner tone="success" message="الإشعارات مفعّلة على هذا الهاتف." />
      ) : (
        <Button variant="secondary" title="تفعيل الإشعارات" loading={busy} onPress={() => void enable()} />
      )}
      {!!error && <Banner tone="danger" message={error} />}
    </Card>
  );
}

// The balance comes only from the server ledger: profit is due on delivery, returns reverse it, rewards and
// deductions carry their reason, and a withdrawal is held at once. The app never computes a balance itself.
function Earnings({ expected, hideAmounts, refreshKey }: { expected: number; hideAmounts: boolean; refreshKey: string }) {
  const [st, setSt] = useState<Statement | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const request = useRef(randomUUID());
  const money = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const load = useCallback(() => service.statement().then((s) => { setSt(s); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => {
    let active = true;
    service.statement().then((s) => active && (setSt(s), setFailed(false))).catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [refreshKey]);
  async function withdraw() {
    if (!st || busy) return;
    const problem = withdrawalProblem(amount, st);
    setError(problem);
    setDone("");
    if (problem) return;
    setBusy(true);
    try {
      setSt(await service.requestWithdrawal(request.current, Number(digits(amount.trim()))));
      request.current = randomUUID();
      setAmount("");
      setDone("وصل طلب السحب للإدارة، والمبلغ محجوز من رصيدك حتى الصرف.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Txt kind="heading">أرباحي</Txt>
      {failed && !st && <Banner tone="warning" message="تعذّر تحميل كشف الحساب." action={{ title: "إعادة المحاولة", onPress: () => void load() }} />}
      {st && (
        <>
          <Row label="الرصيد المتاح" value={money(st.balance)} tone={st.balance < 0 ? "danger" : "success"} strong />
          {st.held > 0 && <Row label="قيد السحب" value={money(st.held)} tone="soft" />}
          {st.balance < 0 && <Banner tone="danger" message="رصيدك سالب بسبب مرتجع أو حسم. تغطيه أرباحك القادمة تلقائياً، ولا يمكن السحب حتى يصبح موجباً." />}
        </>
      )}
      <Row label="ربح متوقع من طلبات لم تُسلَّم بعد" value={money(expected)} tone="soft" />
      <Txt kind="caption" tone="faint">يُضاف الربح إلى رصيدك عند تسليم الطلب، ويُعكس إذا أصبح الطلب مرتجعاً.</Txt>
      {st?.settings.enabled ? (
        <View style={{ gap: space.sm }}>
          <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>طلب سحب</Txt>
          {!!st.settings.note && <Txt kind="small" tone="soft">{st.settings.note}</Txt>}
          <Field label="المبلغ (ل.س)" ltr value={amount} onChangeText={(v) => { setAmount(v); setError(""); }} keyboardType="decimal-pad" error={error} hint={Number(st.settings.min) > 0 ? "أقل مبلغ " + formatMoney(st.settings.min) : undefined} />
          {!!done && <Banner tone="success" message={done} />}
          <Button variant="secondary" title="إرسال طلب السحب" loading={busy} disabled={st.balance <= 0} onPress={() => void withdraw()} />
        </View>
      ) : st ? (
        <Txt kind="small" tone="faint">السحب غير مفعّل حالياً من الإدارة.</Txt>
      ) : null}
      {st && st.withdrawals.length > 0 && (
        <View style={{ gap: space.xs }}>
          <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>طلبات السحب</Txt>
          {st.withdrawals.slice(0, 5).map((w) => (
            <Row key={w.id} label={withdrawalStates[w.status] + " · " + formatDate(w.requested_at)} value={money(w.amount)} tone="soft" />
          ))}
        </View>
      )}
      {st && (
        <View style={{ gap: space.xs }}>
          <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>كشف الحساب</Txt>
          {st.entries.length === 0 && <Txt kind="small" tone="faint">لا توجد حركات بعد.</Txt>}
          {(all ? st.entries : st.entries.slice(0, 8)).map((e) => (
            <View key={e.id} accessible accessibilityLabel={entryKinds[e.kind] + " " + e.amount} style={{ borderTopWidth: 1, borderColor: color.line, paddingTop: space.xs }}>
              <Row label={(entryKinds[e.kind] || e.kind) + (e.order_no ? " · #" + e.order_no : "")} value={money(e.amount)} tone={e.amount < 0 ? "danger" : "success"} />
              {!!e.reason && <Txt kind="caption" tone="soft">{e.reason}</Txt>}
              <Txt kind="caption" tone="faint">{formatDate(e.at)}</Txt>
            </View>
          ))}
          {st.entries.length > 8 && <Button small variant="ghost" title={all ? "عرض أقل" : "كل الحركات"} onPress={() => setAll((v) => !v)} />}
        </View>
      )}
    </Card>
  );
}
