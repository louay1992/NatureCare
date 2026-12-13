// The goal in front: «هذا هدفكِ، هذا ما تحقق فعلاً، هذا ما قد يتحقق بعد التسليم». The confirmed figure leads (the kit's
// counter rolls when the server changes it), the two-part bar keeps what is confirmed and what is only expected apart,
// and the lines under it say what is left, what waits for delivery, where the goal stands in time and the pace it
// asks. Each state has its own calm ending: a reached goal offers her story and a choice (nothing restarts by itself),
// and a period that closed short of the target is said kindly, with what she can do next.
// The compact rows of her other goals and of the record («السجل») live here too.
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { CalendarClock, CalendarDays, ChevronLeft, CircleCheck, Flag, Gauge, MoreHorizontal, Pause, Play } from "lucide-react-native";
import { GoalBar, PumpCounter } from "@naturecare/ui";
import { Button, Card, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { maskMoney } from "../storefront/club";
import { tabular } from "../storefront/ClubParts";
import { IconButton, rtlRow } from "../storefront/controls";
import { calendarDay, cardState, endedLine, goalAmount, goalBar, goalFigures, goalPace, goalTimeLine, instantDay, type CardState, type PersonalGoal } from "./model";
import { AfterDeliveryTag, GoalIconTile, StateWord, useLargeText } from "./parts";

import { metricLabel } from "./leaderGoals";
export { metricLabel };

/** The expected line without its closing words: the tag beside it says «بعد التسليم». */
const expectedShort = (line: string) => line.replace(/،? ?(?:يُحتسب|يُحتسبان|تُحتسب)? ?بعد التسليم$/, "");

function StateMark({ state, goal }: { state: CardState; goal: PersonalGoal }) {
  if (state === "upcoming") return <StateWord icon={CalendarClock} label="لم يبدأ بعد" tone="info" />;
  if (state === "paused") return <StateWord icon={Pause} label="متوقف مؤقتاً" />;
  if (state === "reached") return <StateWord icon={CircleCheck} label="اكتمل الهدف" tone="gold" />;
  if (state === "ended") return <StateWord icon={Flag} label={endedLine(goal)} />;
  return null;
}

export type GoalCardProps = {
  goal: PersonalGoal; today: string; hidden: boolean; leader?: boolean;
  /** A supervisor: her own sales are in her figure too (leaderGoals.metricLabel). */
  seller?: boolean;
  /** The goal's own action is waiting for the server (resume): its button shows it. */
  busy?: boolean;
  onManage: () => void; onDetails: () => void; onStory: () => void; onNew: () => void; onRenew: () => void; onArchive: () => void; onResume: () => void;
};

export function GoalCard({ goal, today, hidden, leader, seller, busy, onManage, onDetails, onStory, onNew, onRenew, onArchive, onResume }: GoalCardProps) {
  const c = usePalette();
  const s = useStyles();
  const large = useLargeText();
  const state = cardState(goal);
  const figures = goalFigures(goal);
  const bar = goalBar(goal);
  const money = goal.metric === "profit";
  const mask = (text: string) => maskMoney(text, hidden && money);
  const pace = goalPace(goal);
  const digits = figures.achieved.length;
  const reachedDay = goal.reached_at ? calendarDay(instantDay(goal.reached_at), today) : "";
  const time = state === "reached" && reachedDay ? `وصلتِ في ${reachedDay}` : goalTimeLine(goal, today);
  return (
    <Card style={s.card}>
      <View testID="goal-card" style={s.body}>
        <View style={s.head}>
          <GoalIconTile icon={goal.icon} tone={state === "reached" ? "gold" : state === "paused" || state === "ended" ? "rest" : "brand"} />
          <View style={s.flex}>
            <Txt kind="heading" accessibilityRole="header" testID="goal-title">{goal.title}</Txt>
            {!!goal.reason && <Txt kind="caption" tone="soft">{goal.reason}</Txt>}
          </View>
          <IconButton icon={MoreHorizontal} label={`إدارة الهدف: ${goal.title}`} onPress={onManage} />
        </View>
        <StateMark state={state} goal={goal} />

        <View style={s.figure}>
          <Txt kind="caption" tone="soft">{metricLabel(goal, leader, seller)}</Txt>
          <View style={s.counterRow}>
            <PumpCounter value={goal.confirmed} color={c.ink} size={digits > 10 ? 26 : digits > 8 ? 30 : 36} hidden={hidden && money} currency={money ? "ل.س" : false}
              accessibilityLabel={hidden && money ? "المبلغ المحقق مخفي" : `${goalAmount(goal, goal.confirmed)} محققة`} testID="goal-confirmed" />
            <View style={s.percent} accessible accessibilityLabel={`${goal.percent} بالمئة من الهدف`}>
              <Txt kind="small" tone="brand" style={[s.bold, tabular]}>{figures.percent}</Txt>
            </View>
          </View>
          <Txt kind="small" tone="soft" style={tabular} testID="goal-of">من {mask(figures.of)}</Txt>
        </View>

        <GoalBar confirmed={bar.confirmed} expected={bar.expected} percent={goal.percent} label={mask(figures.spoken)} resting={state === "paused"} testID="goal-bar" />

        <View style={s.lines}>
          <Txt kind="body" style={[s.bold, tabular]} testID="goal-remaining">{mask(figures.remaining)}</Txt>
          {!!figures.expected && (
            <View style={[s.expected, large && s.stack]} accessible accessibilityLabel={`${mask(figures.expected)}، ولا تدخل في النسبة`} testID="goal-expected">
              <AfterDeliveryTag />
              <Txt kind="small" style={[s.wrap, tabular]}>{mask(expectedShort(figures.expected))}</Txt>
            </View>
          )}
          <View style={s.line}>
            <CalendarDays size={15} color={c.inkSoft} strokeWidth={1.8} aria-hidden />
            <Txt kind="small" tone="soft" style={[s.wrap, tabular]}>{time}</Txt>
          </View>
          {!!pace && (
            <View style={s.line}>
              <Gauge size={15} color={c.inkSoft} strokeWidth={1.8} aria-hidden />
              <Txt kind="small" tone="soft" style={[s.wrap, tabular]}>{mask(pace)}</Txt>
            </View>
          )}
        </View>

        {state === "reached" && (
          <View style={[s.ending, { backgroundColor: c.goldSoft }]} testID="goal-reached">
            <Txt kind="small" tone="gold" style={s.bold}>وصلتِ إلى هدفكِ. ما تحقق محفوظ لكِ.</Txt>
            <Txt kind="caption" tone="gold">لا يبدأ هدف جديد من تلقاء نفسه: اختاري أنتِ ما بعده.</Txt>
            <Button title="قصة إنجازي" onPress={onStory} small />
            <View style={[s.choices, large && s.stack]}>
              <View style={s.choice}><Button title="هدف جديد" variant="secondary" small onPress={onNew} /></View>
              <View style={s.choice}><Button title="أرشفة" variant="ghost" small onPress={onArchive} /></View>
            </View>
          </View>
        )}
        {state === "ended" && (
          <View style={[s.ending, { backgroundColor: c.surfaceAlt }]} testID="goal-ended">
            <Txt kind="small" style={s.bold}>{endedLine(goal)}، وما تحقق محفوظ لكِ.</Txt>
            <Txt kind="caption" tone="soft">كل فترة تبدأ من جديد. اختاري ما يناسبكِ الآن.</Txt>
            <Button title="فترة جديدة بالهدف نفسه" onPress={onRenew} small />
            <Button title="أرشفة" variant="ghost" small onPress={onArchive} />
          </View>
        )}
        {state === "paused" && <Button title="استئناف الهدف" icon={Play} variant="secondary" small loading={busy} onPress={onResume} />}

        <Pressable accessibilityRole="button" accessibilityLabel="كيف حُسب هذا الرقم؟" accessibilityHint="يفتح الطلبات التي صنعت الرقم وطريقة حسابه" onPress={onDetails}
          style={({ pressed }) => [s.link, { opacity: pressed ? 0.7 : 1 }]}>
          <Txt kind="small" tone="brand" style={s.bold}>كيف حُسب هذا الرقم؟</Txt>
          <ChevronLeft size={16} color={c.brand} aria-hidden />
        </Pressable>
      </View>
    </Card>
  );
}

/** Another goal she follows, in one compact row: its mark, name, where it stands and a bare two-part bar. */
export function GoalRow({ goal, today, hidden, onPress }: { goal: PersonalGoal; today: string; hidden: boolean; onPress: () => void }) {
  const c = usePalette();
  const s = useStyles();
  const state = cardState(goal);
  const figures = goalFigures(goal);
  const bar = goalBar(goal);
  const mask = (text: string) => maskMoney(text, hidden && goal.metric === "profit");
  const where = state === "reached" ? "اكتمل الهدف" : state === "paused" ? "متوقف مؤقتاً" : state === "ended" ? endedLine(goal) : goalTimeLine(goal, today);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${goal.title}، ${goal.percent} بالمئة، ${where}`} accessibilityHint="يفتح إدارة هذا الهدف" onPress={onPress}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: c.surfaceAlt }]} testID="goal-row">
      <GoalIconTile icon={goal.icon} size={38} tone={state === "reached" ? "gold" : state === "running" || state === "upcoming" ? "brand" : "rest"} />
      <View style={[s.flex, { gap: 3 }]}>
        <View style={s.rowTop}>
          <Txt kind="small" style={[s.bold, s.wrap]}>{goal.title}</Txt>
          <Txt kind="small" tone="brand" style={[s.bold, tabular]}>{figures.percent}</Txt>
        </View>
        <GoalBar confirmed={bar.confirmed} expected={bar.expected} percent={goal.percent} label={mask(figures.spoken)} marks={[]} height={6} resting={state === "paused"} />
        <Txt kind="caption" tone="soft" style={tabular}>{where}</Txt>
      </View>
      <ChevronLeft size={18} color={c.inkSoft} aria-hidden />
    </Pressable>
  );
}

/** A goal in the record: what it reached and when, as it stood. */
export function ArchivedRow({ goal, today, hidden, onPress }: { goal: PersonalGoal; today: string; hidden: boolean; onPress: () => void }) {
  const c = usePalette();
  const s = useStyles();
  const figures = goalFigures(goal);
  const mask = (text: string) => maskMoney(text, hidden && goal.metric === "profit");
  const line = `${mask(goalAmount(goal, goal.confirmed))} من ${mask(figures.of)} · ${figures.percent}`;
  const period = `${calendarDay(goal.starts_on, today)} – ${calendarDay(goal.ends_on, today)}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${goal.title}، في السجل، ${line}، ${period}`} accessibilityHint="يفتح تفاصيل الهدف" onPress={onPress}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: c.surfaceAlt }]} testID="goal-archived">
      <GoalIconTile icon={goal.icon} size={38} tone={goal.reached_at || goal.percent >= 100 ? "gold" : "rest"} />
      <View style={[s.flex, { gap: 1 }]}>
        <Txt kind="small" style={s.bold}>{goal.title}</Txt>
        <Txt kind="caption" tone="soft" style={tabular}>{line}</Txt>
        <Txt kind="caption" tone="faint" style={tabular}>{period}</Txt>
      </View>
      <ChevronLeft size={18} color={c.inkSoft} aria-hidden />
    </Pressable>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  card: { padding: 0 },
  body: { padding: space.lg, gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  wrap: { flexShrink: 1 },
  bold: { fontFamily: font.bold },
  head: { ...rtlRow, alignItems: "flex-start", gap: space.md },
  figure: { gap: 2 },
  counterRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: space.sm },
  percent: { paddingHorizontal: space.md, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: c.brandSoft },
  lines: { gap: space.xs + 2 },
  line: { ...rtlRow, alignItems: "flex-start", gap: space.sm },
  expected: { ...rtlRow, alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  stack: { flexDirection: "column", alignItems: "stretch" },
  ending: { gap: space.sm, padding: space.md, borderRadius: corners.md, borderCurve: "continuous" },
  choices: { flexDirection: "row-reverse", gap: space.sm },
  choice: { flex: 1, minWidth: 0 },
  link: { ...rtlRow, gap: space.xs, minHeight: touch, marginBottom: -space.sm, alignSelf: "flex-end" },
  row: { ...rtlRow, gap: space.md, minHeight: touch + 16, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: corners.md, borderCurve: "continuous" },
  rowTop: { ...rtlRow, gap: space.sm, alignItems: "flex-start" },
}));
