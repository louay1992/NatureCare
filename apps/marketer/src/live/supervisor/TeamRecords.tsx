import React, { useEffect, useState } from "react";
import { ChartNoAxesColumn, RefreshCw } from "lucide-react-native";
import { ScreenTransition, Segmented } from "@naturecare/ui";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { ActionPressable as Pressable } from "../../design/ActionPressable";
import { isolateLtr } from "../../design/format";
import { goalView, type Comparison, type Month } from "./memberReport";
import { MemberTimeline } from "./MemberTimeline";
import { Achievements, BestProducts } from "./MemberInsights";
import { ScrollView, View } from "react-native";
import { Button, Txt } from "../../design/kit";
import { font, space, touch } from "../../design/tokens";
import { useCorners, usePalette } from "../../design/Theme";
import { timing, useReducedMotionSetting } from "../../design/motion";
import { rpc } from "../api";
import { DeliveryMotion } from "../storefront/DeliveryMotion";
import { trackingStatuses } from "../storefront/orderTracking";
import { rtlRow } from "../storefront/controls";
import { Progress } from "../plus/Progress";
import { maskAmounts } from "../storefront/noticePresentation";
import { dayTime } from "./data";
import { Line, ListCard, Loading, Problem, ScreenHeader, StatusPill, TeamHeading } from "./parts";
import { shownMoney } from "./overview";
import { growthLabel } from "./priorities";
import { itemReasons, ResolveDispute } from "../storefront/ResolveDispute";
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
  /** The objection's amounts and items (20261223235800); never the customer's number or note. */
  objection?: { revision: number; issue: string; can_settle: boolean; shown?: number | null; agreed?: number | null;
    difference?: number | null; items?: { name: string; qty: number; reason: string }[] } | null;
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
  const c = usePalette();
  // Saved here: after the reload the objection is gone, so the card says it was resolved instead of disappearing.
  const [settled, setSettled] = useState(false);
  return <View style={{ flex: 1 }}>
    <ScreenHeader title={order ? "تفاصيل طلب الفريق" : "تفاصيل الإشعار"} onBack={back} />
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
      {read.error ? <Problem message={read.error} retry={read.reload} /> : !d ? <Loading label="جارٍ تحميل التفاصيل" /> :
        "order_no" in d ? <>
          <ListCard testID="team-order-detail">
            <View style={[rtlRow, { gap: space.md }]}>
              <DeliveryMotion size={46} status={trackingStatuses.find(status => status === d.status) ?? "other"} ink={c.brand} />
              <View style={{ flex: 1, gap: space.xs }}>
                <Txt kind="heading">طلب {isolateLtr("#" + d.order_no)}</Txt>
                <StatusPill status={d.status} />
              </View>
            </View>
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
          {d.objection?.can_settle ? <ListCard testID="team-objection">
            <Txt tone="danger">{d.objection.issue === "items" ? "اعتراض على المنتجات أو الكميات" :
              d.objection.issue === "price" ? "اعتراض على المبلغ" : "اعتراض على المنتجات والمبلغ"}</Txt>
            {d.objection.shown != null && <Line label="المبلغ المعروض وقت الاعتراض" value={shownMoney(d.objection.shown, hidden)} />}
            {d.objection.agreed != null && <Line label="المتفق عليه بحسب الزبون" value={shownMoney(d.objection.agreed, hidden)} />}
            {d.objection.difference != null && <Line label={d.objection.difference > 0 ? "المعروض أعلى بمقدار" : "المعروض أقل بمقدار"}
              value={shownMoney(Math.abs(d.objection.difference), hidden)} strong />}
            {d.objection.items?.map((row, i) => <Line key={i} label={row.name}
              value={`× ${row.qty} · ${itemReasons[row.reason as keyof typeof itemReasons] ?? "مختلف"}`} />)}
            {d.objection.shown != null && d.objection.shown !== d.total && <Line label="الإجمالي الآن" value={shownMoney(d.total, hidden)} />}
            <Txt kind="small" tone="soft">يتم التواصل مع الزبون عبر المسوّقة أو الكابتن، ولا يظهر رقمه هنا.</Txt>
            {hidden ? <Txt kind="small">أظهري المبالغ لتسجيل حل الاعتراض.</Txt>
              : <ResolveDispute key={id + ":" + d.objection.revision + ":" + d.total} by="supervisor"
                order={id} total={d.total} revision={d.objection.revision} onRefresh={read.reload} onSaved={() => setSettled(true)} />}
          </ListCard> : settled && <ListCard testID="team-objection-resolved">
            <Txt tone="success" accessibilityLiveRegion="polite">تم حل الاعتراض، وسُجّل الحل باسمك. لم تتغيّر الفاتورة.</Txt>
          </ListCard>}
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

type ReportTab = "overview" | "goals" | "operations";
type ReportProps = {
  team: string; member: string; days: number; hidden: boolean;
  periodControl?: React.ReactNode; initialTab?: ReportTab; openOrder?: (id: string) => void;
};

export function Performance({ team, member, days, hidden, initialTab, openOrder, periodControl }: ReportProps) {
  const [tab,setTab] = useState<ReportTab>(initialTab ?? "overview");
  const read = useLoad(() => rpc<Comparison>("supervisor_member_performance", {
    p_team: team, p_member: member, p_days: days,
  }), JSON.stringify([team,member,days]), 0, tab !== "operations");
  const r = read.data;
  return <View style={{gap:space.md}} testID="member-comparison">
    <Segmented label="تقرير المسوّقة" value={tab} onChange={setTab} testID="member-report-tabs" options={[
      { key:"overview",label:"الأداء",testID:"member-overview" },
      { key:"goals",label:"الأهداف",testID:"member-goals" },
      { key:"operations",label:"العمليات",testID:"member-operations" },
    ]} />
    {tab === "overview" && periodControl}
    {tab === "operations"
      ? <MemberTimeline team={team} member={member} hidden={hidden} openOrder={openOrder} rewards={initialTab === "operations"} />
      : read.error ? <Problem message={read.error} retry={read.reload} />
      : !r ? <Loading label="جارٍ قراءة أداء المسوّقة" count={2} />
      : <ScreenTransition kind="riseIn" fill={false} transitionKey={tab} style={{ gap:space.md }}>
        {tab === "overview" && <ReportCounts data={r} />}
        <Achievements data={r} hidden={hidden} detail={tab === "goals"} open={() => setTab("goals")} />
        {tab === "overview" && <>
          <BestProducts rows={r.best} days={days} />
          <ComparisonCard data={r} hidden={hidden} />
          {!!r.months?.length && <MonthlyChart months={r.months} hidden={hidden} />}
        </>}
        <Updated at={r.end_at} />
        <Button small title="تحديث التقرير" icon={RefreshCw} variant="ghost" loading={read.loading} onPress={read.reload} />
      </ScreenTransition>}
  </View>;
}

function ReportCounts({ data }: { data: Comparison }) {
  const rate = goalView(data.delivered, data.count);
  const items = [
    { label: "الطلبات", text: String(data.count) },
    { label: "المسلّمة", text: String(data.delivered) },
    { label: "نسبة التسليم", text: rate?.percent ?? "—" },
  ];
  return <ListCard testID="member-report-counts">
    <View style={[rtlRow, { alignItems: "flex-start", flexWrap: "wrap", gap: space.xs }]}>
      {items.map(({ label, text }, i) => <View key={label} accessible
        accessibilityLabel={label + "، " + (text === "—" ? "لا طلبات" : text)}
        style={{ flex: 1, minWidth: 72, alignItems: "center" }}>
        <Txt numeric kind="heading" tone={i === 2 ? "brand" : "ink"}>{text}</Txt>
        <Txt kind="caption" tone="soft" style={{ textAlign: "center" }}>{label}</Txt>
      </View>)}
    </View>
    <Txt kind="caption" tone="soft" style={{ textAlign: "center" }}>طلبات الفترة حسب تاريخ الإنشاء، دون الملغاة</Txt>
  </ListCard>;
}

function ComparisonCard({ data: r, hidden }: { data: Comparison; hidden: boolean }) {
  const palette = usePalette();
  const reduced = useReducedMotionSetting();
  const max = Math.max(1, r.count, r.previous_count);
  return <ListCard>
    <Txt kind="body" style={{ fontFamily: font.bold }}>مقارنة الأداء</Txt>
    <Txt kind="caption" tone="soft">الأشرطة تقارن عدد الطلبات دون الملغاة. المبالغ لقيمة المنتجات قبل التوصيل.</Txt>
    {[{ name: "الفترة الحالية", start: r.since, count: r.count, value: r.value, delivered: r.delivered },
      { name: "الفترة السابقة", start: r.previous_since, count: r.previous_count, value: r.previous_value, delivered: r.previous_delivered }].map((row, i) =>
      <View key={row.name} style={{ gap: space.xs }}>
        <Line label={row.name} value={shownMoney(row.value, hidden)} strong={!i} />
        <Txt kind="caption" tone="soft">{`من ${dayTime(row.start)} · ${row.count} طلب · سُلّم منها ${row.delivered}`}</Txt>
        <Progress label={`عدد الطلبات في ${row.name} · ${row.count}`} value={row.count / max}
          instantValue={reduced ? row.count / max : undefined} fill={i ? palette.goldInk : palette.brand} />
      </View>)}
    {!hidden && <Line label="تغيّر قيمة المنتجات" value={growthLabel(r.value, r.previous_value)} />}
  </ListCard>;
}

function MonthlyChart({ months, hidden }: { months: Month[]; hidden: boolean }) {
  const c = usePalette();
  const corners = useCorners();
  const [selected, setSelected] = useState(months.length - 1);
  const [width, setWidth] = useState<number>();
  const index = Math.min(months.length - 1,selected);
  const row = months[index];
  const bars = months.map(m => ({
    key:m.month, label:m.month.split("-")[1], value:hidden ? m.count : m.value,
    spoken:m.month + " · " + (hidden ? m.count + " طلب" : shownMoney(m.value,false)),
  }));
  const maximum = Math.max(1, ...bars.map(bar => bar.value));
  // Keep the entire six-month series visible, with full-size touch targets.
  const stacked = width !== undefined && width < touch * bars.length;
  return <ListCard testID="member-months">
    <TeamHeading title={hidden ? "الطلبات خلال 6 أشهر" : "قيمة المنتجات خلال 6 أشهر"} icon={ChartNoAxesColumn} />
    <Txt kind="caption" tone="soft">اختاري شهر الإنشاء لعرض أرقامه. الشهر الحالي حتى الآن بتوقيت دمشق.</Txt>
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={!stacked && rtlRow}>
      {bars.map((bar,i) => <Pressable key={bar.key} onPress={() => setSelected(i)}
        testID={"member-month-" + bar.key} accessibilityRole="button"
        accessibilityLabel={bar.spoken} accessibilityState={{ selected: i === index }}
        style={({pressed}) => [stacked && rtlRow, { flex: stacked ? undefined : 1, minHeight: touch,
          gap:space.xs, paddingVertical:space.xs, paddingHorizontal:stacked ? space.sm : 0,
          alignItems:"center", justifyContent:"center", opacity:pressed ? 0.7 : 1,
          borderRadius:corners.md, backgroundColor:i === index ? c.brandSoft : undefined }]}>
        <MonthBar share={bar.value / maximum} stacked={stacked} color={i === index ? c.brand : c.inkSoft} />
        <Txt numeric kind="small" tone={i === index ? "brand" : "soft"}
          style={{fontFamily: i === index ? font.bold : font.regular}}>{stacked ? bar.key : bar.label}</Txt>
      </Pressable>)}
    </View>
    <ScreenTransition transitionKey={row.month} kind="fade" fill={false}>
      <Txt kind="body" style={{fontFamily:font.bold}} accessibilityLiveRegion="polite">
        {isolateLtr(row.month) + " · " + row.count + " طلب" + (hidden ? "" : " · " + shownMoney(row.value,false))}
      </Txt>
    </ScreenTransition>
  </ListCard>;
}

function MonthBar({ share, stacked, color }: { share: number; stacked: boolean; color: string }) {
  const reduced = useReducedMotionSetting();
  const fraction = useSharedValue(reduced ? share : 0);
  useEffect(() => { fraction.set(reduced ? share : timing(share, 380)); }, [reduced, fraction, share]);
  const fill = useAnimatedStyle(() => stacked
    ? { width: `${fraction.get() * 100}%` as `${number}%`, height: 7 }
    : { width: 18, height: 70 * fraction.get() });
  return <View style={stacked ? { flex: 1, alignItems: "flex-end" } : { height: 70, justifyContent: "flex-end" }}>
    <Animated.View style={[fill, { backgroundColor: color, borderRadius: 9 }]} />
  </View>;
}
