import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Minus, Plus } from "lucide-react-native";
import { JasmineIcon } from "../../design/JasmineIcon";
import { Button, Row, Txt } from "../../design/kit";
import { font } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { orderStatusLabel } from "../model";
import type { StageActions } from "../storefront/StagePanels";
import { Sheet, rtlRow } from "../storefront/controls";
import { deliveriesCount } from "../storefront/orderToolbar";
import { goalPlan, type DaySummary } from "./day";
import { HomeLine } from "./Shortcuts";
import { money, type DaySheet } from "./Today";

const titles = { sales: "مبيعاتي وأرباحي", active: "قيد التنفيذ", delivered: "سُلّم اليوم", goal: "هدفي الشهري" };
const shortDate = new Intl.DateTimeFormat("ar-SY", { timeZone: "UTC", day: "numeric", month: "long", numberingSystem: "latn" });

function Plan({ day }: { day: DaySummary }) {
  const [guess, setGuess] = useState(0);
  const color = usePalette();
  const pace = day.pace;
  if (!pace) return null;
  const { remaining, daysLeft, goal, delivered } = pace;
  const { predicted, rest, days } = goalPlan(remaining, daysLeft, guess, day.eligible.length);
  const date = Date.parse(day.day + "T00:00:00Z");
  return <>
    <View style={[s.card, { backgroundColor: color.brandSoft }]}>
      <Row label="التسليمات المؤكّدة" value={delivered + " من " + goal} strong />
      <View style={s.strip}>
        {delivered > 0 && <View style={{ flex: Math.min(delivered, goal), backgroundColor: color.brand }} />}
        {predicted > 0 && <View style={{ flex: predicted, backgroundColor: color.gold }} />}
        {rest > 0 && <View style={{ flex: rest, backgroundColor: color.lineStrong }} />}
      </View>
      <Txt kind="small">{pace.reached ? "حقّقتِ هدفك لهذا الشهر." : "على وتيرتكِ الحالية، نحو " + deliveriesCount(pace.forecast) + " بنهاية الشهر."}</Txt>
    </View>
    {!pace.reached && <>
      {!!day.eligible.length && <>
        <Txt>كم طلباً من الطلبات الجارية تتوقّعين تسليمه قبل نهاية الشهر؟</Txt>
        <View style={s.tools}>
          <Pressable disabled={predicted >= Math.min(remaining, day.eligible.length)} accessibilityRole="button"
            accessibilityLabel="زيادة عدد التسليمات" style={({ pressed }) => [s.key, { backgroundColor: color.brandSoft }, pressed && { opacity: .65 }]} onPress={() => setGuess(predicted + 1)}>
            <Plus color={color.brand} size={20} />
          </Pressable>
          <Txt accessibilityLiveRegion="polite" numeric kind="heading">{predicted}</Txt>
          <Pressable disabled={predicted === 0} accessibilityRole="button" accessibilityLabel="تخفيض عدد التسليمات"
            style={({ pressed }) => [s.key, { backgroundColor: color.brandSoft }, pressed && { opacity: .65 }]} onPress={() => setGuess(predicted - 1)}>
            <Minus color={color.brand} size={20} />
          </Pressable>
        </View>
      </>}
      <Row label="المتبقي بعد التقدير" value={String(rest)} strong />
      {rest > 0 && <>
        <Txt kind="small" tone="soft">توزيع مقترح للتسليمات الإضافية. لا يتغيّر العدد المسجّل حتى يتأكّد التسليم.</Txt>
        <View style={[s.card, { backgroundColor: color.surface }]}>
          {days.map((n, i) => n > 0 && <Row key={i} label={daysLeft === 0 ? "اليوم" : shortDate.format(date + (i + 1) * 86400000)} value={String(n)} />)}
        </View>
      </>}
    </>}
  </>;
}

export function DayDetails({ day, sheet, hidden, actions, close }: {
  day: DaySummary; sheet: DaySheet; hidden: boolean; actions: StageActions; close: () => void;
}) {
  const color = usePalette();
  const rows = sheet === "active" ? day.moving : day.delivered;
  const finish = (action: () => void) => { close(); action(); };
  return <Sheet title={titles[sheet]} onClose={close}>
    {sheet === "sales" ? <>
      <View style={[s.card, { backgroundColor: color.brandSoft }]}>
        <Txt kind="small">ربح اليوم المسجّل</Txt>
        <Txt tone="brand" kind="title" numeric>{money(day.recorded, hidden)}</Txt>
        {day.credits.map(credit => <Row key={credit.id} label={(credit.kind === "order_return" ? "مرتجع · " : credit.kind === "exchange_profit" ? "تبديل · " : "") + (credit.order_no ? "طلب " + credit.order_no : "قيد ربح طلب")}
          value={money(credit.amount, hidden)} />)}
        {day.recorded == null && <Txt kind="caption" tone="soft">{day.partial ? "الكشف المتاح لا يشمل اليوم كاملاً." : "لا يتوفر كشف الحركات حالياً."}</Txt>}
      </View>
      <Txt style={s.bold}>المتوقّع من الطلبات الجارية</Txt>
      {day.eligible.map(({ order, amount }) => <HomeLine key={order.id} name="order"
        title={order.customer_name + " · " + order.order_no}
        detail={orderStatusLabel(order.status, order.attempt_result) + " · " + money(amount, hidden)}
        onPress={() => finish(() => actions.openOrder(order.id))} />)}
      <Row label="إجمالي المتوقّع" value={money(day.expected, hidden)} strong />
      <Txt kind="small" tone="soft">هذا تقدير منفصل عن أرباح اليوم. لا يُضاف إلى الرصيد حتى يُسجَّل في الكشف.</Txt>
      <Button title="كشف الحركات" onPress={() => finish(actions.openWallet)} />
    </> : sheet === "goal" ? <>
      <Plan day={day} />
      {actions.customize && <Button title="تخصيص بطاقات الرئيسية" variant="secondary" onPress={() => finish(actions.customize!)} />}
    </> : <>
      {!rows.length && <View style={s.tools}><JasmineIcon name="order" size={32} /><Txt tone="soft">لا توجد طلبات بهذه الحالة.</Txt></View>}
      {rows.map(order => <HomeLine key={order.id} name={sheet === "active" ? "truck" : "package"}
        title={order.customer_name} detail={"طلب " + order.order_no + " · " + orderStatusLabel(order.status, order.attempt_result)}
        onPress={() => finish(() => actions.openOrder(order.id))} />)}
      <Button title="كل طلباتي" variant="secondary" onPress={() => finish(actions.goOrders)} />
    </>}
  </Sheet>;
}

const s = StyleSheet.create({
  bold: { fontFamily: font.bold },
  tools: { ...rtlRow, gap: 22, justifyContent: "center" },
  key: { alignItems: "center", justifyContent: "center", width: 46, height: 46, borderRadius: 23 },
  card: { padding: 16, borderRadius: 18, gap: 6 },
  strip: { flexDirection: "row-reverse", height: 8, borderRadius: 4, overflow: "hidden" },
});
