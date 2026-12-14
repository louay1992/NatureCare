import React from "react";
import { ScrollView, View } from "react-native";
import { Button, Txt } from "../../design/kit";
import { font, space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { rpc } from "../api";
import { Progress } from "../plus/Progress";
import { maskAmounts } from "../storefront/noticePresentation";
import { dayTime } from "./data";
import { Line, ListCard, Loading, Problem, ScreenHeader, StatusPill } from "./parts";
import { shownMoney } from "./overview";
import { growthLabel } from "./priorities";
import { useLoad } from "./useLoad";

export function Updated({ at, compact }: { at?: string; compact?: boolean }) {
  if (at && compact) {
    const d = new Date(at);
    const zone = "Asia/Damascus";
    const day = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: zone });
    const text = day(d) === day(new Date()) ? d.toLocaleTimeString("ar-SY-u-nu-latn", { timeZone: zone, hour: "numeric", minute: "2-digit" }) : dayTime(at);
    return <Txt kind="caption" tone="soft" accessibilityLabel={`آخر تحديث ناجح · ${dayTime(at)} بتوقيت دمشق`} testID="team-updated">{`تحديث ${text} · دمشق`}</Txt>;
  }
  return at ? <Txt kind="caption" tone="soft" testID="team-updated">{`آخر تحديث ناجح · ${dayTime(at)} بتوقيت دمشق`}</Txt> : null;
}

type Detail = {
  order_no: number; status: string; marketer: string | null; created_at: string; delivered_at: string | null;
  items_total: number; total: number; items: { name: string; qty: number; returned: number }[];
};
type Decision = {
  title: string; body: string; at: string; team?: string; kind: string; member?: string;
  status?: string; decided?: string; name?: string;
};

export function TeamRecord({ team, id, order, hidden, back, profile, manage }: {
  team: string; id: string; order: boolean; hidden: boolean; back: () => void;
  profile: (member: string) => void; manage: () => void;
}) {
  const read = useLoad<Detail | Decision>(() => order
    ? rpc<Detail>("supervisor_order_detail", { p_team: team, p_order: id })
    : rpc<Decision>("supervisor_decision", { p_notice: id }), `${team}:${order}:${id}`);
  const d = read.data;
  return <View style={{ flex: 1 }}>
    <ScreenHeader title={order ? "تفاصيل طلب الفريق" : "تفاصيل الإشعار"} onBack={back} />
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
      {read.error ? <Problem message={read.error} retry={read.reload} /> : !d ? <Loading label="جارٍ تحميل التفاصيل" /> :
        "order_no" in d ? <>
          <ListCard testID="team-order-detail">
            <Txt kind="heading">{`طلب #${d.order_no}`}</Txt>
            <StatusPill status={d.status} />
            {!!d.marketer && <Line label="المسوّقة" value={d.marketer} />}
            <Line label="تاريخ الإنشاء" value={dayTime(d.created_at)} />
            {!!d.delivered_at && <Line label="تاريخ التسليم" value={dayTime(d.delivered_at)} />}
          </ListCard>
          <ListCard>
            <Txt style={{ fontFamily: font.bold }}>منتجات الطلب</Txt>
            {d.items.map((row, i) => <Line key={i} label={row.name}
              value={`× ${row.qty}${row.returned ? " · أُعيد " + row.returned : ""}`} />)}
            <Line label="قيمة المنتجات" value={shownMoney(d.items_total, hidden)} />
            <Line label="إجمالي الطلب" value={shownMoney(d.total, hidden)} strong />
          </ListCard>
          <Updated at={read.updatedAt} />
          <Button title="تحديث حالة الطلب" variant="secondary" loading={read.loading} onPress={read.reload} />
        </> : <ListCard testID="team-decision">
          <Txt kind="heading">{maskAmounts(d.title, hidden)}</Txt>
          <Txt kind="caption" tone="soft">{dayTime(d.decided || d.at)}</Txt>
          {!!d.name && <Line label="الفريق المطلوب" value={d.name} />}
          {!!d.status && <Line label="قرار الإدارة" value={d.status === "approved" ? "مقبول" : "مرفوض"} strong />}
          <Txt>{maskAmounts(d.body, hidden)}</Txt>
          {!!d.member && d.team === team && <Button title="فتح ملف المسوّقة" onPress={() => profile(d.member!)} />}
          {(d.kind === "team_code_changed" || d.kind === "team_request_decision") &&
            <Button title="إدارة الفريق" onPress={manage} />}
        </ListCard>}
    </ScrollView>
  </View>;
}

type Comparison = {
  since: string; end_at: string; previous_since: string; count: number; previous_count: number;
  delivered: number; previous_delivered: number; value: number; previous_value: number;
  months?: { month:string; value:number; count:number }[];
  challenge?: { title:string; metric:string; contribution:number; total:number; target:number } | null;
  best: { name: string; qty: number }[];
};

export function Performance({ team, member, days, hidden }: { team: string; member: string; days: number; hidden: boolean }) {
  const palette = usePalette();
  const reduced = useReducedMotionSetting();
  const read = useLoad(() => rpc<Comparison>("supervisor_member_performance", {
    p_team: team, p_member: member, p_days: days,
  }), `${team}:${member}:${days}`);
  const r = read.data;
  if (read.error) return <Problem message={read.error} retry={read.reload} />;
  if (!r) return <Loading label="جارٍ مقارنة الفترتين" count={1} />;
  const goal = r.challenge;
  const monthly = r.months ?? [];
  const peak = Math.max(1,...monthly.map(row => hidden ? row.count : row.value));
  const max = Math.max(1, r.count, r.previous_count);
  return <ListCard testID="member-comparison">
    <Txt kind="body" style={{ fontFamily: font.bold }}>مقارنة الأداء</Txt>
    <Txt kind="caption" tone="soft">الطلبات المنشأة دون الملغاة، وقيمة المنتجات قبل التوصيل</Txt>
    {[{ name: "الفترة الحالية", start: r.since, count: r.count, value: r.value, delivered: r.delivered },
      { name: "الفترة السابقة", start: r.previous_since, count: r.previous_count, value: r.previous_value, delivered: r.previous_delivered }].map((row, i) =>
      <View key={row.name} style={{ gap: space.xs }}>
        <Line label={row.name} value={shownMoney(row.value, hidden)} strong={!i} />
        <Txt kind="caption" tone="soft">{`من ${dayTime(row.start)} · ${row.count} طلب · سُلّم منها ${row.delivered}`}</Txt>
        <Progress label={`عدد الطلبات في ${row.name}: ${row.count}`} value={row.count / max}
          instantValue={reduced ? row.count / max : undefined} fill={i ? palette.gold : palette.brand} />
      </View>)}
    {!hidden && <Line label="تغيّر قيمة المنتجات" value={growthLabel(r.value, r.previous_value)} />}
    <Line label="نسبة تسليم طلبات الفترة الحالية" value={r.count ? Math.round(r.delivered / r.count * 100) + "%" : "لا طلبات"} />
    {!!r.best.length && <Txt style={{ fontFamily: font.bold }}>الأكثر تسليماً بعد المرتجعات</Txt>}
    {r.best.map((b, i) => <Line key={i} label={b.name} value={`${b.qty} قطعة`} />)}
    {!!monthly.length && <>
      <Txt style={{fontFamily:font.bold}}>{hidden ? "عدد الطلبات خلال 6 أشهر" : "قيمة المنتجات خلال 6 أشهر"}</Txt>
      <Txt kind="caption" tone="soft">حسب شهر إنشاء الطلب بتوقيت دمشق، والشهر الحالي حتى الآن.</Txt>
      {monthly.map(row => {
        const ratio = (hidden ? row.count : row.value) / peak;
        const value = hidden ? row.count + " طلب" : shownMoney(row.value,false);
        return <View key={row.month} style={{gap:space.xs}}>
          <Line label={row.month} value={value}/>
          <Progress label={row.month + " · " + value} value={ratio} instantValue={reduced ? ratio : undefined} fill={palette.brand}/>
        </View>;
      })}
    </>}
    {goal && <View style={{gap:space.xs}}>
      <Txt style={{fontFamily:font.bold}}>تحدّي الفريق · {goal.title}</Txt>
      <Line label="مساهمة المسوّقة" value={goal.metric === "sales_value" ? shownMoney(goal.contribution,hidden) :
        goal.contribution + (goal.metric === "product_units" ? " قطعة" : " طلب")} />
      {(!hidden || goal.metric !== "sales_value") && <>
        <Line label="إنجاز الفريق" value={goal.total + " من " + goal.target} />
        <Progress label="تقدّم الفريق" value={Math.min(1,goal.total/goal.target)}
          instantValue={reduced ? Math.min(1,goal.total/goal.target) : undefined} fill={palette.brand}/>
      </>}
    </View>}
    <Updated at={r.end_at} />
  </ListCard>;
}
