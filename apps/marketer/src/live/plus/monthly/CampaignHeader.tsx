import React, { useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { CalendarDays, Check, ChevronDown, Gift, LockKeyhole } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown, ZoomIn, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { formatDate, formatQty } from "../../../design/format";
import { Txt } from "../../../design/kit";
import { EASE_OUT, ReduceMotion, useReducedMotionSetting } from "../../../design/motion";
import { themedStyles, usePalette } from "../../../design/Theme";
import { font, radius, space, touch } from "../../../design/tokens";
import type { MonthlyActivity } from "./api";
import { prizeAmount, prizeTerms, prizeText, stepState, ticketNumber, visibleStepTitle } from "./journeyModel";
import { PrizeArt } from "./PrizeArt";

export const CampaignHeader = React.memo(function CampaignHeader({ activity, hidden, opened }: {
  activity: MonthlyActivity; hidden: boolean; opened: boolean;
}) {
  const s = useStyles();
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const [expanded, setExpanded] = useState(false);
  const { width } = useWindowDimensions();
  const { campaign, status, steps, completed_count: count } = activity;
  const turn = useAnimatedStyle(() => {
    const angle = reduced ? Number(expanded) * 180 : withTiming(expanded ? 180 : 0, { duration: 180, reduceMotion: ReduceMotion.System });
    return { transform: [{ rotate: angle + "deg" }] };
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
  const compact = width < 360;
  const dense = steps.length >= 7 && width < 390;
  return <Animated.View entering={entrance} style={s.intro} testID="monthly-activity-heading">
    <Txt kind="title" accessibilityRole="header">{campaign.title}</Txt>
    {!closed && <View style={s.date}><CalendarDays size={15} color={c.inkSoft} aria-hidden />
      <Txt kind="small" tone="soft" style={s.flex}>{deadline} بتوقيت دمشق</Txt></View>}
    {!closed && <>
      {!earned && <LinearGradient style={s.reward} colors={[c.heroTo, c.heroFrom]} start={{x:0, y:0}} end={{x:1, y:0.65}}>
        <View style={s.rewardText}>
          <Txt kind="small" style={s.caption}>{prize.label}</Txt>
          <Txt kind="title" style={s.value} numeric>{prizeText(prize.kind, prizeAmount(prize), hidden)}</Txt>
        </View>
        <Animated.View entering={reduced ? undefined : ZoomIn.delay(90).duration(360).easing(EASE_OUT)} aria-hidden>
          <PrizeArt size={compact ? 92 : 113} />
        </Animated.View>
      </LinearGradient>}
      <Pressable testID="monthly-journey-toggle" accessibilityRole="button"
        accessibilityLabel={disclosure + "، اكتمل " + count + " من " + campaign.step_count}
        accessibilityState={{ expanded }} aria-expanded={expanded}
        onPress={() => setExpanded(!expanded)} style={({pressed}) => [s.toggle, pressed && s.pressed]}>
        <View style={s.group}><Txt kind="small" tone="brand" style={s.strong}>مسار المهمات</Txt>
          <Animated.View style={turn} aria-hidden><ChevronDown size={16} color={c.brand} /></Animated.View>
        </View>
        <Txt tone="soft" kind="small" numeric>اكتمل {formatQty(count)} من {formatQty(campaign.step_count)}</Txt>
      </Pressable>
      <View style={s.journey} testID="monthly-journey" accessible accessibilityRole="image"
        accessibilityLabel={[...steps.map(step => "المهمة " + step.position + " " + stepState(step, activity)), prizeStatus].join("، ")}>
        {steps.map(step => {
          const done = step.state === "done";
          const active = !done && (status === "scratch" ? activity.next?.position === step.position : step.state === "current");
          return <React.Fragment key={step.position}>
            <View style={[s.station, dense && s.dense, done && s.done, active && s.active]}>
              <Txt kind="caption" allowFontScaling={false} numeric style={[s.digit, done && s.doneDigit, active && s.activeDigit]}>
                {ticketNumber(step.position)}
              </Txt>
              {done && <Animated.View entering={reduced ? undefined : ZoomIn.duration(220)} style={s.tick}>
                <Check size={10} color={c.goldInk} strokeWidth={3} /></Animated.View>}
              {active && <View style={s.currentDot} />}
            </View>
            <View style={[s.link, done && s.linkDone]} />
          </React.Fragment>;
        })}
        <View style={[s.station, dense && s.dense, earned && s.active]}>
          <Gift size={dense ? 15 : 18} color={earned ? c.goldInk : c.inkSoft} />
        </View>
      </View>
      {expanded && <Animated.View entering={entrance} style={s.details} testID="monthly-journey-details">
        {!!campaign.description && <Txt tone="soft" kind="small">{campaign.description}</Txt>}
        {steps.map(step => {
          const title = visibleStepTitle(step, activity);
          const state = stepState(step, activity);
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

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  intro: { gap: space.xs },
  date: { flexDirection: "row-reverse", alignItems: "center", gap: space.sm, marginBottom: space.sm },
  flex: { flex: 1, minWidth: 0 },
  reward: { flexDirection: "row-reverse", gap: space.xs, paddingRight: space.lg, paddingLeft: space.xs, alignItems: "center",
    borderRadius: corners.lg, overflow: "hidden", minHeight: 92 },
  rewardText: { flex: 1, minWidth: 0, paddingVertical: space.md },
  caption: { color: c.heroMuted },
  value: { color: c.heroAccent },
  toggle: { minHeight: touch, flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", alignContent: "center", flexWrap: "wrap", columnGap: space.sm },
  group: { flexDirection: "row-reverse", alignItems: "center", gap: space.xs },
  strong: { fontFamily: font.bold },
  pressed: { opacity: 0.72 },
  journey: { flexDirection: "row-reverse", alignItems: "center", paddingBottom: space.sm },
  station: { width: 34, height: 34, borderRadius: radius.pill, backgroundColor: c.surface, borderWidth: 1, borderColor: c.lineStrong, justifyContent: "center", alignItems: "center" },
  dense: { width: 26, height: 26 },
  digit: { textAlign: "center", color: c.inkSoft, fontSize: 12, lineHeight: 18, writingDirection: "ltr" },
  active: { backgroundColor: c.goldSoft, borderColor: c.goldInk, borderWidth: 2 },
  activeDigit: { color: c.goldInk, fontFamily: font.bold },
  currentDot: { position: "absolute", bottom: -7, height: 3, width: 10, borderRadius: 2, backgroundColor: c.goldInk },
  done: { backgroundColor: c.heroTo, borderColor: c.heroTo },
  doneDigit: { color: c.onHero },
  tick: { position: "absolute", right: -3, top: -5, width: 14, height: 14, backgroundColor: c.goldSoft, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  link: { flex: 1, height: 2, backgroundColor: c.lineStrong },
  linkDone: { backgroundColor: c.brand },
  details: { marginTop: space.sm, backgroundColor: c.surface, padding: space.md, borderRadius: corners.md, gap: space.sm },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: space.sm },
}));
