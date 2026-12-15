// «كيف حُسب هذا الرقم؟»: the reason behind the goal's figure. The orders that made it, each with its amount, its day and
// its state as a word and an icon (a return shows what it took back and why); what still waits for delivery in a list
// of its own, never added to the figure; «كيف أصل؟», an estimate from her own last thirty days that says it is one, with
// a «ماذا لو؟» stepper that changes nothing; her last thirty days beside the thirty before them (herself only); and the
// goal's own history of changes. The sheet reads the server when it opens: its own skeleton, its own error with retry.
// Motion (map rows 11 and 15): the app Sheet; the lists are simply there (a record to read, no stagger); the «ماذا لو؟»
// bar glides like the goal's own.
import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Calculator, CircleCheck, Equal, History, ListChecks, TrendingDown, TrendingUp, Undo2, UserRound, WifiOff, type LucideIcon } from "lucide-react-native";
import { GoalBar, SkeletonBlock, StatePanel } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, radius, space } from "../../design/tokens";
import { orderStatusLabel } from "../model";
import { maskMoney } from "../storefront/club";
import { tabular } from "../storefront/ClubParts";
import { rtlRow, Sheet } from "../storefront/controls";
import { loadGoalDetails } from "./api";
import { metricHelp, metricLabel } from "./leaderGoals";
import {
  calendarDay, changeLine, goalAmount, goalBar, goalFigures, instantDay, ordersCount, ROW_STATE, selfComparison, simulate, simulateExtra,
  type GoalDetails as Details, type GoalRow, type GoalsHome, type PersonalGoal,
} from "./model";
import { AfterDeliveryTag, CountStepper, StateWord, useLargeText } from "./parts";

const PAGE = 15;
const ROW_ICON: Record<GoalRow["state"], LucideIcon> = { confirmed: CircleCheck, partly_reversed: Undo2, reversed: Undo2 };
const ROW_TONE = { confirmed: "success", partly_reversed: "warning", reversed: "neutral" } as const;

export function GoalDetailsSheet({ goal, home, hidden, leader, seller, onClose }: { goal: PersonalGoal; home: GoalsHome; hidden: boolean; leader?: boolean; seller?: boolean; onClose: () => void }) {
  const c = usePalette();
  const [state, setState] = useState<{ data?: Details; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    loadGoalDetails(goal.id).then((data) => { if (current) setState({ data }); }, (e: Error) => { if (current) setState({ error: e.message || "تعذّر تحميل التفاصيل الآن." }); });
    return () => { current = false; };
  }, [goal.id, attempt]);
  const retry = useCallback(() => { setState({}); setAttempt((n) => n + 1); }, []);
  return (
    <Sheet title="كيف حُسب هذا الرقم؟" onClose={onClose} expanded>
      {state.data ? <Body details={state.data} home={home} hidden={hidden} leader={leader} seller={seller} />
        : state.error ? (
          <StatePanel tone="problem" icon={<WifiOff size={26} color={c.danger} strokeWidth={1.7} />} title="تعذّر تحميل تفاصيل الهدف" body={state.error}
            action={<Button small title="إعادة المحاولة" onPress={retry} />} testID="goal-details-error" />
        ) : <DetailsSkeleton />}
    </Sheet>
  );
}

function DetailsSkeleton() {
  return (
    <View accessible accessibilityLabel="جارٍ تحميل تفاصيل الهدف" style={{ gap: space.md }} testID="goal-details-skeleton">
      <SkeletonBlock height={74} radius={14} />
      <SkeletonBlock width="46%" height={16} style={{ alignSelf: "flex-end" }} />
      <SkeletonBlock height={132} radius={14} />
      <SkeletonBlock width="38%" height={16} style={{ alignSelf: "flex-end" }} />
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.md }}>
          <View style={{ flex: 1, gap: 6, alignItems: "flex-end" }}><SkeletonBlock width="52%" height={13} /><SkeletonBlock width="34%" height={11} /></View>
          <SkeletonBlock width={84} height={16} />
        </View>
      ))}
    </View>
  );
}

function Block({ icon: Icon, title, note, children, testID }: { icon: LucideIcon; title: string; note?: string; children: React.ReactNode; testID?: string }) {
  const c = usePalette();
  const s = useStyles();
  return (
    <View style={s.block} testID={testID}>
      <View style={s.blockHead}>
        <Icon size={17} color={c.brand} strokeWidth={1.8} aria-hidden />
        <Txt kind="body" accessibilityRole="header" style={[s.bold, s.flex]}>{title}</Txt>
      </View>
      {!!note && <Txt kind="caption" tone="soft">{note}</Txt>}
      {children}
    </View>
  );
}

function Body({ details, home, hidden, leader, seller }: { details: Details; home: GoalsHome; hidden: boolean; leader?: boolean; seller?: boolean }) {
  const c = usePalette();
  const s = useStyles();
  const large = useLargeText();
  const goal = details.goal;
  const money = goal.metric === "profit";
  const mask = (text: string) => maskMoney(text, hidden && money);
  const figures = goalFigures(goal);
  const [shown, setShown] = useState(PAGE);
  const [extra, setExtra] = useState(3);
  const sim = simulate(goal, home.baseline);
  const what = sim.kind === "estimate" || sim.kind === "exact" ? simulateExtra(goal, home.baseline, extra) : null;
  const maxExtra = sim.kind === "estimate" || sim.kind === "exact" ? Math.max(1, Math.min(60, sim.orders)) : 1;
  const steps = Math.min(extra, maxExtra);
  const compare = selfComparison(home.baseline);
  const CompareIcon = compare?.direction === "up" ? TrendingUp : compare?.direction === "down" ? TrendingDown : Equal;
  const day = (iso: string) => calendarDay(instantDay(iso), home.today);
  const whatBar = what && goal.target > 0 ? { confirmed: goalBar(goal).confirmed, expected: Math.max(0, Math.min(1, what.value / goal.target) - goalBar(goal).confirmed) } : null;
  return (
    <>
      <View style={s.summary} accessible accessibilityLabel={mask(figures.spoken)} testID="goal-details-summary">
        <Txt kind="caption" tone="soft">{metricLabel(goal, leader, seller)}</Txt>
        <View style={s.summaryLine}>
          <Txt kind="heading" style={[tabular, s.flex]}>{mask(goalAmount(goal, goal.confirmed))} من {mask(figures.of)}</Txt>
          <View style={s.summaryPercent}><Txt kind="small" tone="brand" style={[s.bold, tabular]}>{figures.percent}</Txt></View>
        </View>
        <Txt kind="caption" tone="soft">
          {leader ? metricHelp(goal.metric, leader, seller)
            : money ? "الرقم مجموع أرباحكِ من الطلبات المسلَّمة داخل الفترة، ناقص ما أُرجع منها. ما ينتظر التسليم لا يدخل حتى يُسلَّم، والسحب لا يُنقص الهدف."
            : "الرقم عدد طلباتكِ التي سُلِّمت داخل الفترة. الطلب المرتجع يخرج من العدّ، وما في الطريق لا يدخل حتى يُسلَّم."}
        </Txt>
      </View>

      {sim.kind !== "done" && (
        <Block icon={Calculator} title="كيف أصل؟" testID="goal-simulator">
          {sim.kind === "unknown" ? <Txt kind="small" tone="soft">{sim.line}</Txt> : (
            <>
              <Txt kind="body" style={[s.bold, tabular]}>{sim.line}</Txt>
              {sim.kind === "estimate" && <Txt kind="caption" tone="soft" style={tabular}>{mask(sim.basis)}</Txt>}
              {!!what && (
                <View style={s.whatIf}>
                  <Txt kind="small" style={[s.bold, tabular]} accessibilityRole="header">ماذا لو سُلِّم {ordersCount(steps)}؟</Txt>
                  <CountStepper value={steps} min={1} max={maxExtra} onChange={setExtra} label="عدد الطلبات في التجربة" unit={ordersCount(steps)} />
                  {!!whatBar && <GoalBar confirmed={whatBar.confirmed} expected={whatBar.expected} percent={goal.percent} marks={[]} height={8}
                    label={`تجربة: المحقق ${goal.percent} بالمئة، ومع ${ordersCount(steps)} يصير نحو ${what.percent} بالمئة`} />}
                  <Txt kind="small" style={tabular} accessibilityLiveRegion="polite" testID="goal-what-if">
                    {money ? "يصير المحقق نحو " : "يصير المحقق "}{mask(goalAmount(goal, what.value))} ({what.percent}%){what.remaining > 0 ? `، ويبقى ${mask(goalAmount(goal, what.remaining))}` : "، ويكتمل الهدف"}.
                  </Txt>
                  <Txt kind="caption" tone="soft">تجربة على الورق فقط: لا تغيّر هدفكِ ولا رقمكِ{money ? "، وهي تقدير لا وعد" : ""}.</Txt>
                </View>
              )}
            </>
          )}
        </Block>
      )}

      <Block icon={ListChecks} title="ما صنع الرقم" note={details.rows.length ? `${ordersCount(details.rows.length)} داخل الفترة، الأحدث أولاً.` : undefined} testID="goal-rows">
        {!details.rows.length && <Txt kind="small" tone="soft">لا طلبات مسلَّمة داخل الفترة بعد. يظهر هنا كل طلب عند تسليمه.</Txt>}
        {details.rows.slice(0, shown).map((row, i) => (
          <View key={`${row.order_id}:${i}`} style={s.row} accessible
            accessibilityLabel={[`طلب رقم ${row.order_no}`, money ? mask(goalAmount(goal, row.amount)) : "", day(row.at), ROW_STATE[row.state],
              row.reversal ? `أُرجع ${money ? mask(goalAmount(goal, Math.abs(row.reversal.amount))) : "الطلب"}${row.reversal.reason ? `، ${row.reversal.reason}` : ""}` : ""].filter(Boolean).join("، ")}>
            <View style={[s.rowTop, large && s.stack]}>
              <View style={s.flex}>
                <Txt kind="small" selectable style={[s.bold, tabular]}>طلب رقم {row.order_no}</Txt>
                <Txt kind="caption" tone="soft" style={tabular}>{day(row.at)}</Txt>
              </View>
              {money && <Txt kind="small" style={[s.bold, tabular, row.state === "reversed" && { textDecorationLine: "line-through", color: c.inkSoft }]}>{mask(goalAmount(goal, row.amount))}</Txt>}
            </View>
            <StateWord icon={ROW_ICON[row.state]} label={ROW_STATE[row.state]} tone={ROW_TONE[row.state]} />
            {!!row.reversal && (
              <Txt kind="caption" tone="soft" style={tabular}>
                {money ? `أُرجع ${mask(goalAmount(goal, Math.abs(row.reversal.amount)))}` : "خرج من العدّ"}{row.reversal.reason ? ` · ${row.reversal.reason}` : ""}{row.reversal.at ? ` · ${day(row.reversal.at)}` : ""}
              </Txt>
            )}
          </View>
        ))}
        {details.rows.length > shown && (
          <Button small variant="ghost" title={`عرض ${Math.min(PAGE, details.rows.length - shown)} أخرى`} onPress={() => setShown((n) => n + PAGE)} />
        )}
      </Block>

      {(details.waiting.length > 0 || goal.expected > 0) && (
        <Block icon={UserRound} title="بانتظار التسليم" note="خارج الرقم والنسبة حتى تُسلَّم؛ قد تُلغى أو تُرجَع." testID="goal-waiting">
          {details.waiting.slice(0, PAGE).map((row, i) => (
            <View key={`${row.order_id}:${i}`} style={s.row} accessible
              accessibilityLabel={[`طلب رقم ${row.order_no}`, money ? `${mask(goalAmount(goal, row.amount))} متوقعة بعد التسليم` : "يُحتسب بعد التسليم", orderStatusLabel(row.status)].filter(Boolean).join("، ")}>
              <View style={[s.rowTop, large && s.stack]}>
                <View style={s.flex}>
                  <Txt kind="small" selectable style={[s.bold, tabular]}>طلب رقم {row.order_no}</Txt>
                  <Txt kind="caption" tone="soft">{orderStatusLabel(row.status)}</Txt>
                </View>
                {money && <Txt kind="small" tone="soft" style={[s.bold, tabular]}>{mask(goalAmount(goal, row.amount))}</Txt>}
              </View>
              <AfterDeliveryTag />
            </View>
          ))}
          {details.waiting.length > PAGE && <Txt kind="caption" tone="soft">و{ordersCount(details.waiting.length - PAGE)} غيرها في قائمة طلباتكِ.</Txt>}
        </Block>
      )}

      {!!compare && (
        <Block icon={CompareIcon} title="مقارنة مع نفسكِ فقط" testID="goal-compare">
          <Txt kind="small" style={tabular}>{compare.line}</Txt>
          <Txt kind="caption" tone="soft">{compare.note}. لا مقارنة مع أحد غيركِ.</Txt>
        </Block>
      )}

      <Block icon={History} title="تعديلات الهدف" testID="goal-changes">
        {!details.changes.length && <Txt kind="small" tone="soft">لم يُعدَّل الهدف منذ إنشائه.</Txt>}
        {details.changes.slice(0, 20).map((change, i) => (
          <View key={i} style={s.change}>
            <Txt kind="small" style={[s.flex, tabular]}>{mask(changeLine(change, goal.metric, home.today))}</Txt>
            <Txt kind="caption" tone="faint" style={tabular}>{day(change.at)}</Txt>
          </View>
        ))}
      </Block>
    </>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  summaryLine: { ...rtlRow, alignItems: "flex-start", gap: space.sm },
  summaryPercent: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: c.surface },
  summary: { gap: space.xs, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.brandSoft },
  block: { gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderColor: c.line },
  blockHead: { ...rtlRow, gap: space.sm },
  whatIf: { gap: space.sm, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  row: { gap: space.xs, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line },
  rowTop: { ...rtlRow, alignItems: "flex-start", gap: space.md },
  stack: { flexDirection: "column", alignItems: "stretch" },
  change: { ...rtlRow, alignItems: "flex-start", gap: space.md, paddingVertical: space.xs },
}));
