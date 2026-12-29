// «تحدّي الفريق» · the pieces the marketer's cards and the supervisor's studio share: the head of a card, the prize
// with its «محجوزة» line, the one clock of the phase, the shared track, who joined, the three moments and the terms.
// Every sentence comes from goals/challenge.ts; nothing here decides anything about money.
import React, { useEffect } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Clock3, Leaf, LockKeyhole, Target, Trophy, UsersRound, type LucideIcon } from "lucide-react-native";
import { PeopleRow, type Person } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { EASE_OUT, ReduceMotion, useReducedMotionSetting } from "../../design/motion";
import { themedStyles, usePalette, useTextScale } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { ServerError } from "../api";
import { rtlRow } from "../storefront/controls";
import { tabular } from "../storefront/ClubParts";
import { maskMoney } from "../storefront/club";
import { formatMoney } from "../../design/format";
import { loadChallenges } from "./api";
import {
  challengeGoalLine, initials, membersLine, prizeHeldLine, sponsorLine, trackLine, type Challenge, type ChallengeClock, type ChallengesPage,
  type ChallengeViewer,
} from "./challenge";
import { calendarRows } from "./challengeWindow";
import { GOALS_MOTION } from "./motion";

/** Large text (the app's «أكبر» × the system scale) or a narrow phone: rows stack so no value is squeezed into a
 * column. */
export function useStacked() {
  const scale = useTextScale();
  const { fontScale, width } = useWindowDimensions();
  return scale * fontScale >= 1.2 || width < 350;
}
/** Too little room beside a card's title for anything else (a narrow phone, or large text). */
export function useTight() {
  const scale = useTextScale();
  const { fontScale, width } = useWindowDimensions();
  return scale * fontScale >= 1.2 || width < 380;
}

// The server's clock as far as the phone can tell: each page says what time it was when it answered. Countdowns and
// the states of the three moments are read against it, so a phone with a wrong clock does not close joining early.
let clockOffset = 0;
/** The page of challenges, noting how far the phone's clock is from the server's. */
export async function loadChallengesPage(): Promise<ChallengesPage | null> {
  const page = await loadChallenges();
  const at = Date.parse(page?.now ?? "");
  if (Number.isFinite(at)) clockOffset = at - Date.now();
  return page;
}
export const serverNow = (phoneNow: number = Date.now()) => phoneNow + clockOffset;

export type Problem = { message: string; connection: boolean };
/** What went wrong, in her words. A refusal carries the server's own sentence; anything else is a connection problem,
 * and asking again with the same id is safe. */
export function problemOf(error: unknown): Problem {
  if (error instanceof ServerError && !error.connection && error.definitive) return { message: error.message, connection: false };
  if (error instanceof ServerError) return { message: error.message, connection: true };
  return { message: "تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة.", connection: true };
}

/** The head of a challenge card: its mark, its name and who pays for it (or, for her own, which team it is for). */
export function ChallengeHead({ c, end, team, viewer = "team", hidden = false }: { c: Challenge; hidden?: boolean; end?: React.ReactNode; team?: boolean; viewer?: ChallengeViewer }) {
  const color = usePalette();
  const s = useStyles();
  // With little room the state badge sits under the name, so the name keeps the whole line.
  const tight = useTight();
  return (
    <View style={s.head}>
      <View style={s.tile}><UsersRound size={22} color={color.brand} strokeWidth={1.8} aria-hidden /></View>
      <View style={s.headText}>
        <Txt kind="heading" accessibilityRole="header">{maskMoney(c.title, hidden)}</Txt>
        <Txt kind="small" tone="soft">{team && c.team ? `${sponsorLine(c, viewer)} · ${c.team}` : sponsorLine(c, viewer)}</Txt>
        {tight && !!end && <View style={s.headEnd}>{end}</View>}
      </View>
      {!tight && end}
    </View>
  );
}

/** What the team is asked for, in its own unit. */
export function GoalRow({ c, hidden = false }: { c: Pick<Challenge, "metric" | "target" | "product" | "min_qty">; hidden?: boolean }) {
  return <IconLine icon={Target} text={maskMoney(challengeGoalLine(c), hidden)} strong />;
}

export function IconLine({ icon: Icon, text, strong = false, tone = "ink" }: { icon: LucideIcon; text: string; strong?: boolean; tone?: "ink" | "soft" | "success" | "brand" }) {
  const color = usePalette();
  const s = useStyles();
  const ink = tone === "soft" ? color.inkSoft : tone === "success" ? color.success : color.brand;
  return (
    <View style={s.line}>
      <View style={s.lineIcon}><Icon size={18} color={ink} strokeWidth={1.8} aria-hidden /></View>
      <Txt kind={strong ? "body" : "small"} tone={tone === "ink" ? "ink" : tone} style={[s.flex, strong && s.bold]}>{text}</Txt>
    </View>
  );
}

/** The prize and, only for a challenge the server announced, that it is held. Gold is the accent of this card. */
export function PrizeBlock({ c, hidden }: { c: Pick<Challenge, "prize" | "state" | "mine">; hidden: boolean }) {
  const color = usePalette();
  const s = useStyles();
  const held = prizeHeldLine(c);
  const amount = maskMoney(formatMoney(c.prize), hidden);
  return (
    <View style={s.prize} accessible accessibilityRole="text" accessibilityLabel={`الجائزة ${amount}${held ? `، ${held}` : ""}`}>
      <View style={s.prizeTile}><Trophy size={22} color={color.goldInk} strokeWidth={1.8} aria-hidden /></View>
      <View style={s.flex}>
        <Txt kind="caption" tone="gold">الجائزة</Txt>
        <Txt kind="title" style={tabular}>{amount}</Txt>
        {!!held && (
          <View style={s.held}>
            <LockKeyhole size={14} color={color.goldInk} strokeWidth={2} aria-hidden />
            <Txt kind="caption" tone="gold" style={s.flex}>{held}</Txt>
          </View>
        )}
      </View>
    </View>
  );
}

/** The one clock of the phase: what is left in words that change at most once a minute, and the Damascus time under
 * it. It is read when she reaches it; it never announces itself (not a live region). */
export function ClockLine({ clock }: { clock: ChallengeClock }) {
  const color = usePalette();
  const s = useStyles();
  return (
    <View style={s.line} accessible accessibilityRole="text" accessibilityLabel={clock.spoken} testID="challenge-clock">
      <View style={s.lineIcon}><Clock3 size={18} color={color.brand} strokeWidth={1.8} aria-hidden /></View>
      <View style={s.flex}>
        <Txt kind="small" style={s.bold}>{clock.left ? `${clock.label} ${clock.left}` : clock.label}</Txt>
        {!!clock.at && <Txt kind="caption" tone="soft">{clock.at} بتوقيت دمشق</Txt>}
      </View>
    </View>
  );
}

/** The shared track: one bar for the whole team, confirmed deliveries only. The first paint is drawn in place; a new
 * total from the server grows it over 360 ms (motion map row 18), from wherever it stands. */
export function TeamTrack({ c, hidden = false }: { c: Challenge; hidden?: boolean }) {
  const color = usePalette();
  const s = useStyles();
  const value = Math.max(0, Math.min(1, c.percent / 100));
  const p = useSharedValue(value);
  // Reduced motion read live (a change mid-session, the web): the bar takes its new value at once.
  const reduced = useReducedMotionSetting();
  useEffect(() => {
    p.set(reduced ? value : withTiming(value, { duration: GOALS_MOTION.bar, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [p, value, reduced]);
  const fill = useAnimatedStyle(() => ({ width: `${p.get() * 100}%` as `${number}%` }));
  const line = maskMoney(trackLine(c), hidden);
  return (
    <View style={s.track}>
      <View style={s.trackHead}>
        <Txt kind="body" style={[s.flex, s.bold, tabular]}>{line}</Txt>
        <Txt kind="small" tone="brand" style={[s.bold, tabular]} accessible={false} importantForAccessibility="no">{c.percent}%</Txt>
      </View>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={`مسار الفريق: ${line}`} accessibilityValue={{ min: 0, max: 100, now: c.percent }}
        style={[s.bar, { backgroundColor: color.line }]}>
        <Animated.View style={[s.barFill, { backgroundColor: color.brand }, fill]} />
      </View>
      <Txt kind="caption" tone="soft">المسار يعدّ ما سُلِّم فعلاً. الطلبات التي في الطريق تدخله عند تسليمها.</Txt>
    </View>
  );
}

/** Who joined: names as initials, and how many. Never what each of them added. */
export function Members({ c, entering, onEntered }: { c: Pick<Challenge, "members">; entering?: boolean; onEntered?: () => void }) {
  const color = usePalette();
  const s = useStyles();
  const people: Person[] = c.members.map((m, i) => ({ key: m.me ? "me" : `${i}:${m.name}`, initials: initials(m.name), me: m.me }));
  const count = membersLine(c);
  if (!people.length) return <IconLine icon={UsersRound} text={count} tone="soft" />;
  const names = c.members.map((m) => (m.me ? "أنتِ" : m.name)).filter(Boolean).join("، ");
  return (
    <View style={s.members}>
      <PeopleRow people={people} label={`${count}: ${names}`} entering={entering ? "me" : null} enterMs={GOALS_MOTION.joinChip} onEntered={onEntered} testID="challenge-members" />
      <Txt kind="small" tone="soft" style={{ color: color.inkSoft }} accessible={false} importantForAccessibility="no">{count}</Txt>
    </View>
  );
}

/** Show all three actual timestamps, in time order. Processing is a rule, not a fourth date. */
export function Moments({ c, now, compact = false }: { c: Challenge; now: number; compact?: boolean }) {
  const s = useStyles();
  const color = usePalette();
  const { rows, early, settlement } = calendarRows(c, now);
  const closed = c.state === "failed" || c.state === "cancelled";
  return <View style={s.dates} accessibilityRole="list" accessibilityLabel="مواعيد التحدّي" testID={compact ? "draft-dates-" + c.id : "challenge-moments"}>
    <View style={s.dateHeader}>
      <Clock3 size={16} color={color.brand} aria-hidden />
      <Txt kind="caption" tone="brand" style={s.bold}>بتوقيت دمشق</Txt>
    </View>
    {rows.map(({key,label,value,tag}, i) => <View key={key} style={s.dateRow}>
      <View style={[s.number, key === "join" && {backgroundColor:color.goldSoft}]}>
        <Txt tone={key === "join" ? "gold" : "brand"} style={s.bold} kind="small">{i+1}</Txt>
      </View>
      <View style={s.flex}>
        <View style={s.dateLabel}>
          <Txt kind="small" tone="soft">{label}</Txt>
          {!!tag && <Txt kind="caption" tone={tag === "مغلق" ? "soft" : "brand"} style={s.bold}>{tag}</Txt>}
        </View>
        <Txt kind="small" style={[s.bold,tabular]}>{value}</Txt>
        {key === "end" && !!early && !closed && !compact && <Txt kind="caption" tone="soft">{early}</Txt>}
      </View>
    </View>)}
    {!compact && !closed && <View style={s.settlement}>
      <Trophy size={18} color={color.goldInk} aria-hidden />
      <View style={s.flex}>
        <Txt kind="small" tone="gold" style={s.bold}>{settlement.label}</Txt>
        <Txt kind="small">{settlement.value}</Txt>
        {!!settlement.detail && <Txt kind="caption" tone="soft">{settlement.detail}</Txt>}
      </View>
    </View>}
  </View>;
}

/** The terms in words, one per line. */
export function TermsList({ lines }: { lines: string[] }) {
  const color = usePalette();
  const s = useStyles();
  return (
    <View style={s.terms} accessibilityRole="list">
      {lines.map((text) => (
        <View key={text} style={s.term}>
          <View style={s.termIcon}><Leaf size={14} color={color.brand} strokeWidth={2} aria-hidden /></View>
          <Txt kind="small" style={s.flex}>{text}</Txt>
        </View>
      ))}
    </View>
  );
}

/** A small title inside a sheet. */
export function SheetHeading({ children }: { children: string }) {
  return <Txt kind="small" tone="soft" accessibilityRole="header" style={{ fontFamily: font.bold }}>{children}</Txt>;
}

/** A label and its value: side by side, or stacked at large text so the value keeps its whole line. */
export function Fact({ label, value, strong = false, stacked, tone = "ink", selectable = false }: { label: string; value: string; strong?: boolean; stacked: boolean; tone?: "ink" | "brand" | "gold" | "success";
  /** Receipt amounts she may copy (her paid share); previews stay plain. */ selectable?: boolean }) {
  const s = useStyles();
  return (
    <View style={stacked ? s.factStacked : s.fact}>
      <Txt kind="small" tone="soft" style={stacked ? undefined : s.factLabel}>{label}</Txt>
      <Txt kind={strong ? "heading" : "body"} tone={tone} selectable={selectable} style={[tabular, s.bold, !stacked && s.factValue]}>{value}</Txt>
    </View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  dates: { borderWidth: 1, borderColor: c.line, borderRadius: corners.md, overflow: "hidden" },
  dateHeader: { ...rtlRow, gap: space.xs, alignItems: "center", backgroundColor: c.brandSoft, paddingVertical: space.xs, paddingHorizontal: space.md },
  dateRow: { ...rtlRow, gap: space.sm, alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, paddingHorizontal: space.md, paddingVertical: space.sm },
  dateLabel: { ...rtlRow, flexWrap: "wrap", alignItems: "center", gap: space.xs, justifyContent: "space-between" },
  number: { minWidth: 30, minHeight: 30, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: c.brandSoft },
  settlement: { ...rtlRow, alignItems: "flex-start", gap: space.sm, backgroundColor: c.goldSoft, padding: space.md },
  head: { ...rtlRow, alignItems: "flex-start", gap: space.md },
  headText: { flex: 1, minWidth: 0, gap: 2 },
  headEnd: { alignSelf: "flex-end", marginTop: space.xs },
  tile: { width: 44, height: 44, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" },
  line: { ...rtlRow, alignItems: "flex-start", gap: space.sm },
  lineIcon: { width: 24, minHeight: 25, alignItems: "center", justifyContent: "center" },
  prize: { ...rtlRow, alignItems: "flex-start", gap: space.md, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.goldSoft },
  prizeTile: { width: 40, height: 40, borderRadius: corners.sm, borderCurve: "continuous", backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  held: { ...rtlRow, gap: space.xs, marginTop: 2 },
  track: { gap: space.xs },
  trackHead: { ...rtlRow, alignItems: "baseline", gap: space.sm },
  bar: { height: 10, borderRadius: 5, overflow: "hidden" },
  // Out of flow and childless: growing its width lays out nothing else, and its rounded end keeps its shape.
  barFill: { position: "absolute", top: 0, bottom: 0, right: 0, borderRadius: 5 },
  members: { ...rtlRow, gap: space.md, flexWrap: "wrap" },
  terms: { gap: space.sm },
  term: { ...rtlRow, alignItems: "flex-start", gap: space.sm },
  termIcon: { width: 20, minHeight: 21, alignItems: "center", justifyContent: "center" },
  fact: { ...rtlRow, alignItems: "baseline", justifyContent: "space-between", gap: space.md },
  factStacked: { gap: 2 },
  factLabel: { flexShrink: 1 },
  factValue: { flexShrink: 1, textAlign: "left" },
}));
