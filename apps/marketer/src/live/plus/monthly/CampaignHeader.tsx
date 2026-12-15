import React, { useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CalendarDays, Check, ChevronDown, Gift, Info, LockKeyhole } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { G, Path } from "react-native-svg";
import Animated, { FadeInDown, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { formatDate, formatQty } from "../../../design/format";
import { Txt } from "../../../design/kit";
import { EASE_OUT, ReduceMotion, useReducedMotionSetting } from "../../../design/motion";
import { themedStyles, usePalette, useTextScale } from "../../../design/Theme";
import { font, radius, space, touch } from "../../../design/tokens";
import type { MonthlyActivity } from "./api";
import { prizeAmount, prizeTerms, prizeText, stepState, ticketNumber, visibleStepTitle } from "./journeyModel";
import { BloomDial, useBloomTones } from "./BloomDial";

export const CampaignHeader = React.memo(function CampaignHeader({
  activity, hidden, opened, choice, onChoice, onNotch, reduced: preferReduced,
}: {
  activity: MonthlyActivity; hidden: boolean; opened: boolean;
  choice?: 0 | 1; onChoice?: (choice: 0 | 1) => void; onNotch?: () => void; reduced?: boolean;
}) {
  const s = useStyles();
  const c = usePalette();
  const tones = useBloomTones();
  const reduced = useReducedMotionSetting() || !!preferReduced;
  const textScale = useTextScale();
  const [expanded, setExpanded] = useState(false);
  const screen = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const width = screen.width - insets.left - insets.right;
  const height = screen.height - insets.top - insets.bottom;
  const { campaign, status, steps, completed_count: count } = activity;
  const turn = useAnimatedStyle(() => {
    const angle = expanded ? "180deg" : "0deg";
    const rotate = reduced ? angle : withTiming(angle, { duration: 180, reduceMotion: ReduceMotion.System });
    return { transform: [{ rotate }] };
  });
  if (!campaign) return null;
  const prize = activity.reward ?? {
    label: campaign.reward_label, points: campaign.reward_points, kind: campaign.reward_kind,
    value: campaign.reward_value, terms: campaign.reward_terms, id: null, claimed_at: null,
  };
  const earned = status === "reward" || status === "claimed";
  const closed = status === "full" || status === "expired";
  const deadline = status === "claimed" && prize.claimed_at ? "تاريخ الاستلام " + formatDate(prize.claimed_at)
    : status === "reward" ? "استلمي قبل " + formatDate(campaign.claim_until) : "حتى " + formatDate(campaign.ends_at);
  const disclosure = expanded ? "إخفاء تفاصيل النشاط" : "عرض تفاصيل النشاط";
  const prizeStatus = status === "claimed" ? "تم تسجيل الجائزة" : status === "reward" ? opened ? "الجائزة جاهزة للاستلام" : "الجائزة جاهزة للكشف" : "الجائزة بعد إتمام المهمات";
  const terms = prizeTerms(prize, hidden);
  const entrance = reduced ? undefined : FadeInDown.duration(230).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
  // Keep the entire horizontal scratch surface reachable on shorter handsets.
  // At large type, stack instead of squeezing the text alongside the dial.
  const scale = textScale * Math.min(screen.fontScale || 1, 1.6);
  const compact = height < 815 && width / scale >= 300;
  const iconOnly = width / scale < 435;
  // Reserve room for the shell, campaign copy, horizontal ticket and its action.
  const ticketAndChrome = 656;
  const size = compact ? Math.round(Math.min(width * 0.41, 158)) : Math.round(Math.min(width - 62, Math.max(height - ticketAndChrome, 160), 262));
  const toggle = () => setExpanded(value => !value);
  const stateOf = (step: MonthlyActivity["steps"][number]) =>
    choice != null && activity.next?.position === step.position ? "بانتظار اختياركِ" : stepState(step, activity);
  const label = [...steps.map(step => "المهمة " + step.position + " " + stateOf(step)), prizeStatus].join("، ");
  const amount = !earned && <View style={[s.reward, compact && s.smallReward]}>
    <View style={s.group}><Gift size={16} color={tones.light} aria-hidden />
      <Txt kind="small" tone="onHero" style={s.shrink}>{prize.label}</Txt></View>
    <Txt kind="body" style={[s.value, s.shrink]} numeric>{prizeText(prize.kind, prizeAmount(prize), hidden)}</Txt>
  </View>;
  return <Animated.View entering={entrance} style={s.intro} testID="monthly-activity-heading">
    {closed ? <Txt kind="title" accessibilityRole="header">{campaign.title}</Txt> : <>
      <LinearGradient style={s.hero} colors={[tones.deep, tones.base, tones.deep]} start={{x:0, y:0}} end={{x:0.88, y:1}}>
        <Garden />
        <View style={[s.meta, width / scale < 235 && s.stacked]}>
          <View style={s.caption}>
            <Txt kind="small" tone="onHero" accessibilityRole="header" style={s.strong}>{campaign.title}</Txt>
            <View style={s.group}><CalendarDays size={14} color={c.heroMuted} aria-hidden />
              <Txt kind="small" style={[s.date, s.shrink]} accessibilityLabel={deadline + " بتوقيت دمشق"}>{deadline} بتوقيت{"\u00A0"}دمشق</Txt></View>
          </View>
          <Pressable testID="monthly-journey-toggle" accessibilityRole="button"
            accessibilityLabel={disclosure + "، اكتمل " + count + " من " + campaign.step_count}
            accessibilityState={{ expanded }} aria-expanded={expanded}
            onPress={toggle} style={({ pressed }) => [s.toggle, iconOnly && s.icon, pressed && s.pressed]}>
            {!iconOnly && <Txt kind="small" style={[s.link, s.shrink]}>مسار المهمات</Txt>}
            {iconOnly && !expanded ? <Info size={19} color={c.heroAccent} aria-hidden /> :
              <Animated.View style={turn} aria-hidden><ChevronDown size={16} color={c.heroAccent} /></Animated.View>}
          </Pressable>
        </View>
        <View style={compact ? s.sideBySide : s.stacked}>
          <View style={[s.copy, compact && s.flex]}>
            <Txt kind={compact ? "heading" : "title"} tone="onHero" style={s.center}>زهرة الشهر</Txt>
            <Txt kind="small" style={[s.date, s.center]} numeric>{choice != null ? "حرّكي القرص لاختيار طريقكِ" :
              (iconOnly && !compact ? "مسار المهمات · " : "") + "اكتمل " + formatQty(count) + " من " + formatQty(campaign.step_count)}</Txt>
            {compact && amount}
          </View>
          <BloomDial activity={activity} size={size} label={label} reduced={reduced} onDetails={toggle} disclosure={disclosure}
            choice={choice} onChoice={onChoice} onNotch={onNotch} />
        </View>
        {!compact && amount}
      </LinearGradient>
      {expanded && <Animated.View entering={entrance} style={s.details} testID="monthly-journey-details">
        <Txt tone="brand" kind="body" style={s.strong}>مسار المهمات</Txt>
        {!!campaign.description && <Txt tone="soft" kind="small">{campaign.description}</Txt>}
        {!earned && <Txt kind="small">تضيء بتلات المهمة الحالية بالذهبي، وتخضرّ مع كل إنجاز. أكملي المسار لفتح الجائزة.</Txt>}
        {steps.map(step => {
          const title = visibleStepTitle(step, activity);
          const state = stateOf(step);
          return <View style={s.row} key={step.position}>
            <Txt kind="small" style={s.strong} tone="brand" numeric>{ticketNumber(step.position)}</Txt>
            <Txt style={s.flex} kind="small">{title ? title + " · " + state : state}</Txt>
            {step.state === "done" ? <Check color={c.success} size={16} aria-hidden /> : state === "مقفلة" && <LockKeyhole color={c.inkSoft} size={15} aria-hidden />}
          </View>;
        })}
        <View style={s.row}><Gift size={17} color={c.goldInk} aria-hidden /><Txt tone="gold" style={[s.strong, s.flex]} kind="small">{prizeStatus}</Txt></View>
        {status !== "claimed" && <Txt kind="small" tone="soft">آخر مهلة للاستلام {formatDate(campaign.claim_until)} بتوقيت دمشق</Txt>}
        {!!terms && <Txt kind="small" tone="soft">{terms}</Txt>}
      </Animated.View>}
    </>}
  </Animated.View>;
});

function Garden() {
  const c = usePalette();
  return <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
    <Svg viewBox="0 0 360 360" width="100%" height="100%" preserveAspectRatio="none">
      {[false, true].map(mirror => <G key={String(mirror)} transform={mirror ? "translate(360 -16) scale(-1 1)" : undefined}>
        <Path d="M-12 314Q16 257 30 180M-6 304Q11 286 45 271M-12 263Q6 234 0 161" stroke={c.heroMuted} fill="none" opacity={0.14} />
        <Path d="M-8 303Q13 250 58 256Q38 296-8 303 M12 243Q8 195 44 168Q47 215 12 243 M-4 232Q-34 180 3 113Q25 169-4 232"
          fill={c.heroMuted} fillOpacity={0.06} stroke={c.heroMuted} strokeOpacity={0.09} />
        <Path d="M35 103l1 3 2 1-2 1-1 3-1-3-2-1 2-1zM51 211l1 3 2 1-2 1-1 3-1-3-2-1 2-1zM18 248l2 5 4 1-4 1-2 5-2-5-4-1 4-1zM57 307l1 3 2 1-2 1-1 3-1-3-2-1 2-1z"
          fill={c.heroAccent} opacity={0.55} />
      </G>)}
    </Svg>
  </View>;
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  intro: { gap: space.xs },
  hero: { borderRadius: corners.lg, overflow: "hidden", paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.md },
  meta: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", columnGap: space.sm, marginBottom: space.xs },
  caption: { flexShrink: 1, minWidth: 0, alignItems: "flex-end", maxWidth: "100%" },
  date: { color: c.heroMuted },
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  copy: { alignItems: "center", maxWidth: "100%" },
  center: { textAlign: "center" },
  stacked: { flexDirection: "column", alignItems: "center" },
  sideBySide: { flexDirection: "row-reverse", gap: space.sm, alignItems: "center" },
  reward: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", flexWrap: "wrap", columnGap: space.sm, maxWidth: "100%" },
  smallReward: { flexDirection: "column", marginTop: space.sm },
  value: { color: c.heroAccent, fontFamily: font.bold, textAlign: "center" },
  toggle: { minHeight: touch, flexDirection: "row-reverse", alignItems: "center", gap: space.xs, paddingHorizontal: space.sm,
    borderRadius: radius.pill, borderWidth: 1, borderColor: c.heroMuted, maxWidth: "100%" },
  icon: { width: touch, justifyContent: "center" },
  link: { fontFamily: font.bold, color: c.heroAccent },
  group: { flexDirection: "row-reverse", alignItems: "center", gap: space.xs, maxWidth: "100%" },
  strong: { fontFamily: font.bold },
  pressed: { opacity: 0.72 },
  details: { marginTop: space.sm, backgroundColor: c.surface, padding: space.md, borderRadius: corners.md, gap: space.sm },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: space.sm },
}));
