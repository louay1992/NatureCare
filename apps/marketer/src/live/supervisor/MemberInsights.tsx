import React, { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { CatalogueImage as Image } from "../imageCache/CatalogueImage";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Ellipse } from "react-native-svg";
import Animated, { useAnimatedProps, useSharedValue } from "react-native-reanimated";
import { ArrowLeft, ChevronLeft, Package, Target, Trophy, UsersRound } from "lucide-react-native";
import { withAlpha } from "@naturecare/ui";
import { ActionPressable as Pressable } from "../../design/ActionPressable";
import { Txt } from "../../design/kit";
import { timing, useReducedMotionSetting } from "../../design/motion";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { safeUrl } from "../parts";
import { rtlRow, Sheet } from "../storefront/controls";
import { Progress } from "../plus/Progress";
import { maskAmounts } from "../storefront/noticePresentation";
import { dayTime } from "./data";
import { type BestProduct, type MemberGoal, type Comparison, goalView, units } from "./memberReport";
import { Line, ListCard, TeamHeading } from "./parts";
import { shownMoney } from "./overview";

const Arc = Animated.createAnimatedComponent(Circle);
function GoalRing({ ratio, label, size }: { ratio: number; label: string; size: number }) {
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const progress = useSharedValue(reduced ? ratio : 0);
  useEffect(() => { progress.set(reduced ? ratio : timing(ratio, 620)); }, [reduced, ratio, progress]);
  const length = Math.PI * (size - 10);
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.get()) }));
  const common = { cx: size / 2, cy: size / 2, r: size / 2 - 5, strokeWidth: 8, fill: "none" };
  return <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
    <Svg aria-hidden width={size} height={size} style={[StyleSheet.absoluteFill, { transform: [{rotate: "-90deg"}] }]}>
      <Circle {...common} stroke={withAlpha(c.onHero, 0.22)} />
      {ratio > 0 && <Arc {...common} stroke={c.heroAccent} strokeLinecap="round" strokeDasharray={length + " " + length} animatedProps={props} />}
    </Svg>
    <Txt kind="title" tone="onHero" numeric numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.45}
      style={{ maxWidth: size - 22, textAlign: "center" }}>{label}</Txt>
  </View>;
}

function PersonGoal({ goal, hidden }: { goal: MemberGoal; hidden: boolean }) {
  const reduced = useReducedMotionSetting();
  const view = goalView(goal.progress, goal.target);
  if (!view) return null;
  return <ListCard>
    <Line label={maskAmounts(goal.title, hidden)} value={view.percent} strong />
    <Progress label={maskAmounts(goal.title, hidden)} value={view.share} instantValue={reduced ? view.share : undefined} />
    <Line label={goal.progress + " من " + goal.target + " " + units[goal.metric]}
      value={view.reached ? "تحقّق الهدف" : "بقي " + view.left} />
    <Txt kind="caption" tone="soft">حتى {dayTime(goal.ends_at)}</Txt>
  </ListCard>;
}

export function Achievements({ data, hidden, detail, open }: {
  data: Comparison; hidden: boolean; detail: boolean; open: () => void;
}) {
  const c = usePalette();
  const corners = useCorners();
  const reduced = useReducedMotionSetting();
  const { width, fontScale } = useWindowDimensions();
  const scale = useTextScale() * fontScale;
  const compact = width < 360 || scale > 1.15;
  const [inspect, setInspect] = useState(false);
  const [first, ...others] = (data.goals ?? []).filter(g => goalView(g.progress, g.target));
  const team = data.challenge;
  const financial = team?.metric === "sales_value";
  const teamProgress = team && !(hidden && financial) ? goalView(team.total, team.target) : null;
  const value = (n: number) => financial ? shownMoney(n, hidden) : n + (team?.metric === "product_units" ? " قطعة" : " طلب");
  const lead = first ? goalView(first.progress, first.target) : teamProgress;
  const teamTitle = financial && hidden ? "تحدّي قيمة المبيعات" : maskAmounts(team?.title ?? "", hidden);
  const title = first ? maskAmounts(first.title, hidden) : teamTitle;
  const origin = first ? "هدف المسوّقة" : "تحدّي الفريق";
  const progress = first ? first.progress + " من " + first.target + " " + units[first.metric]
    : team && teamProgress ? value(team.total) + " من " + value(team.target) : "";
  const until = first?.ends_at ?? team?.ends_at;
  const remaining = lead?.reached ? "تحقّق الهدف" : lead ? "بقي " + (first ? lead.left + " " + units[first.metric] : value(lead.left)) : "";
  const next = detail ? "تفاصيل التقدّم" : "متابعة الأهداف";
  return <>
    {lead && <Pressable testID="member-report-goal" accessibilityRole="button"
      accessibilityLabel={[origin,title,progress,lead.percent,remaining,next].join("، ")} onPress={detail ? () => setInspect(true) : open}
      style={({ pressed }) => ({ opacity: pressed ? 0.84 : 1 })}>
      <LinearGradient colors={[c.heroFrom,c.heroTo]} start={{x:1,y:0}} end={{x:0,y:1}}
        style={[rtlRow, { padding: space.lg, gap: space.md, borderRadius: corners.lg, overflow: "hidden", flexWrap: "wrap" }]}>
        <View style={{ position:"absolute", left:-40, opacity:0.09 }} pointerEvents="none">
          <Svg width={210} height={210} viewBox="-110 -110 220 220" aria-hidden>
            {Array.from({ length: 16 }, (_, i) => <Ellipse key={i} cx={0} cy={-49} rx={25} ry={51} rotation={i * 22.5}
              stroke={c.heroAccent} strokeWidth={1.3} fill="none" />)}
          </Svg>
        </View>
        <View style={{ flex:1, minWidth: 130, gap: space.xs }}>
          <View style={[rtlRow, { gap: space.xs }]}>
            <Target color={c.heroAccent} size={18} aria-hidden />
            <Txt kind="small" style={{ color:c.heroAccent, flexShrink:1 }}>{origin}</Txt>
          </View>
          <Txt kind="heading" tone="onHero">{title}</Txt>
          <Txt kind="small" tone="onHero">{progress + " · " + remaining}</Txt>
          <View style={[rtlRow, { gap: space.sm, marginTop: space.xs }]}>
            <Txt kind="small" style={{ fontFamily:font.bold, color:c.heroAccent, flexShrink:1 }}>{next}</Txt>
            <ArrowLeft size={16} color={c.heroAccent} aria-hidden />
          </View>
        </View>
        <GoalRing ratio={lead.share} size={compact ? 86 : 100} label={lead.percent} />
      </LinearGradient>
    </Pressable>}
    {lead && detail && inspect && <Sheet title={origin} onClose={() => setInspect(false)}>
      <ListCard>
        <Txt kind="heading">{title}</Txt>
        <Line label="المحقّق" value={progress} strong />
        <Line label={remaining} value={lead.percent} strong />
        {!!first?.starts_at && <Line label="البداية" value={dayTime(first.starts_at)} />}
        {!!until && <Line label="النهاية" value={dayTime(until)} />}
        <Txt kind="caption" tone="soft">يُحسب الإنجاز خلال مدة الهدف وفق شروطه، وقد ينخفض بعد المرتجعات.</Txt>
      </ListCard>
    </Sheet>}
    {detail && <>
      {!first && <ListCard><Txt style={{fontFamily:font.bold}}>لا هدف فردي متاح</Txt>
        <Txt kind="small" tone="soft">تظهر الأهداف الفردية السارية التي خصّصتها الشركة لهذا الفريق.</Txt></ListCard>}
      {others.map(goal => <PersonGoal goal={goal} key={goal.id} hidden={hidden} />)}
      {team && <ListCard testID="member-team-contribution">
        <TeamHeading title="تحدّي الفريق" icon={UsersRound} />
        {(first || !lead) && <Txt>{teamTitle}</Txt>}
        <Line label="مساهمة المسوّقة" value={value(team.contribution)} strong />
        {first && teamProgress && <>
          <Line label={value(team.total) + " من " + value(team.target)} value={teamProgress.percent} />
          <Progress label="إنجاز الفريق" value={teamProgress.share} instantValue={reduced ? teamProgress.share : undefined} />
        </>}
        {!!team.ends_at && <Txt kind="caption" tone="soft">حتى {dayTime(team.ends_at)}</Txt>}
      </ListCard>}
      <Txt kind="small" tone="soft">لكل هدف مدّته المستقلة عن فترة تقرير المبيعات.</Txt>
    </>}
  </>;
}

function ProductIcon({ product, rank }: { product: BestProduct; rank: number }) {
  const c = usePalette();
  const corners = useCorners();
  const reduced = useReducedMotionSetting();
  const [failed, setFailed] = useState<string>();
  const url = product.image;
  return <View style={{ width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: corners.md, backgroundColor: c.brandSoft }}>
    {safeUrl(url) && url !== failed ? <Image source={{uri:url}} aria-hidden contentFit="contain" transition={reduced ? 0 : 160}
      recyclingKey={url} onError={() => setFailed(url)} style={{width:touch, height:touch, borderRadius:corners.md}} />
      : <Package size={23} color={c.brand} aria-hidden />}
    <View style={{ position:"absolute", right:-4, bottom:-5, minWidth:24, alignItems:"center", borderRadius:corners.lg,
      backgroundColor:rank===1 ? c.goldSoft : c.surface, borderColor:c.line, borderWidth:1 }}>
      <Txt kind="small" tone={rank===1 ? "gold" : "brand"} numeric style={{ fontFamily:font.bold }}>{rank}</Txt>
    </View>
  </View>;
}

export function BestProducts({ rows, days }: { rows: BestProduct[]; days: number }) {
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const [active, setActive] = useState<BestProduct>();
  const top = Math.max(1,...rows.map(row => row.qty));
  return <ListCard testID="member-best">
    <TeamHeading title="الأكثر مبيعاً" icon={Trophy} />
    <Txt kind="small" tone="soft">صافي القطع المسلّمة من طلبات آخر {days === 7 ? "7 أيام" : days + " يوماً"} بعد المرتجعات والتبديلات.</Txt>
    {!rows.length && <Txt kind="small">لم تُسلّم قطع في هذه الفترة أو أُعيدت كلّها.</Txt>}
    {rows.map((row,i) => <Pressable key={row.id ?? i} accessibilityRole="button" onPress={() => setActive(row)}
      accessibilityLabel={`المرتبة ${i+1}، ${row.name}، ${row.qty} قطعة، فتح تفاصيل الكمية`} testID={`member-best-${i+1}`}
      style={({pressed}) => [rtlRow,{ minHeight:touch, paddingVertical:space.sm, borderTopWidth:i ? 1 : 0, borderColor:c.line,
        gap:space.md, opacity:pressed ? 0.7 : 1 }]}>
      <ProductIcon product={row} rank={i+1} />
      <View style={{flex:1, gap:space.sm}}>
        <Line label={row.name} value={row.qty + " قطعة"} strong />
        <Progress height={6} value={row.qty/top} instantValue={reduced ? row.qty/top : undefined}
          label={row.name + " مقارنة بالمنتج الأوّل"} />
      </View>
      <ChevronLeft size={17} color={c.brand} aria-hidden />
    </Pressable>)}
    {active && <Sheet title="تفاصيل الكمية" onClose={() => setActive(undefined)}>
      <ListCard>
        <Txt kind="heading">{active.name}</Txt>
        {active.delivered != null && <Line label="القطع المسلّمة" value={String(active.delivered)} />}
        {active.returned != null && <Line label="المُعادة والمستبدلة" value={String(active.returned)} />}
        <Line label="صافي القطع" value={active.qty + " قطعة"} strong />
        <Txt kind="caption" tone="soft">يقارن طول الشريط صافي القطع بالمنتج الأوّل، ويُحسب البديل ضمن منتجه بعد إتمام التبديل.</Txt>
      </ListCard>
    </Sheet>}
  </ListCard>;
}
