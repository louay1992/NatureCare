// The three tools under the goal, each a row that opens its own sheet:
// - «خططي: إذا… فـ…»: three plans she may switch on. A plan is her own commitment; no reminder is sent and nothing is
//   counted as done because of it. Each plan says how many of her records meet its «if» right now.
// - «إيقاعي»: her path and the days she works. Continuity is flexible: there is no chain to break and no streak.
// - «أطلب دعماً»: a reason and a note for her supervisor. Her goal's name, reason and amount are never sent; only if she
//   switches it on, the percentage and the days left go with the request.
// Every switch and save waits for the server (the control is held, never moved ahead of the answer); a refusal is shown
// in place with the server's sentence and nothing she chose is lost (motion map rows 11–13).
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { CalendarRange, CircleCheck, Hourglass, LifeBuoy, ListTodo, ShieldCheck } from "lucide-react-native";
import { ChoiceCards, useToast } from "@naturecare/ui";
import { useNotify } from "../../design/Feedback";
import { Button, Card, Chip, Field, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { ServerError } from "../api";
import { tabular } from "../storefront/ClubParts";
import { rtlRow, Sheet } from "../storefront/controls";
import { requestGoalSupport, saveGoalProfile, setGoalPlan } from "./api";
import {
  calendarDay, instantDay, PATHS, PLAN_COPY, plansSummary, rhythmLine, SUPPORT_REASONS, supportReasonLabel, supportSummary, WEEKDAYS,
  type GoalPath, type GoalsHome, type PlanRule, type SupportReason,
} from "./model";
import { StateWord, SwitchRow, ToolRow } from "./parts";

export type Tool = "plans" | "rhythm" | "support";
const failureText = (e: unknown, fallback: string) =>
  e instanceof ServerError && e.connection ? "تعذّر الاتصال. لم يتغيّر شيء، وما اخترتِه باقٍ هنا." : (e as Error)?.message || fallback;

/** The entry rows, in one card. A leader has no supervisor to ask: the support row is left out for her. */
export function ToolsCard({ home, leader, onOpen }: { home: GoalsHome; leader?: boolean; onOpen: (tool: Tool) => void }) {
  const s = useStyles();
  const open = home.support.filter((r) => !r.closed_at).length;
  return (
    <Card style={s.card}>
      <ToolRow icon={ListTodo} title="خططي: إذا… فـ…" detail={plansSummary(home.plans)} onPress={() => onOpen("plans")} testID="goal-tool-plans" />
      <View style={s.rule} />
      <ToolRow icon={CalendarRange} title="إيقاعي" detail={rhythmLine(home.profile.rhythm)} onPress={() => onOpen("rhythm")} testID="goal-tool-rhythm" />
      {!leader && <>
        <View style={s.rule} />
        <ToolRow icon={LifeBuoy} title="أطلب دعماً" detail={supportSummary(home.support)} badge={open ? String(open) : undefined} onPress={() => onOpen("support")} testID="goal-tool-support" />
      </>}
    </Card>
  );
}

type ToolProps = { home: GoalsHome; onClose: () => void; onChanged: (home: GoalsHome) => void };

export function PlansSheet({ home, onClose, onChanged }: ToolProps) {
  const s = useStyles();
  const notify = useNotify();
  const [busy, setBusy] = useState<PlanRule | null>(null);
  const [problem, setProblem] = useState("");
  async function toggle(rule: PlanRule, enabled: boolean) {
    if (busy) return;
    setBusy(rule); setProblem("");
    try { onChanged(await setGoalPlan(rule, enabled)); }
    catch (e) { setProblem(failureText(e, "تعذّر حفظ الخطة الآن.")); notify(false); }
    setBusy(null);
  }
  return (
    <Sheet title="خططي: إذا… فـ…" onClose={onClose} busy={!!busy}>
      <Txt kind="small" tone="soft">خطة صغيرة تقررينها الآن لتعرفي ما تفعلينه حين يحدث الأمر. فعّلي ما يناسبكِ.</Txt>
      {home.plans.map((plan) => {
        const copy = PLAN_COPY[plan.rule];
        return (
          <View key={plan.rule} style={s.plan} testID={`goal-plan-${plan.rule}`}>
            <SwitchRow title={copy.when} detail={`فـ${copy.then}`} value={plan.enabled} busy={busy === plan.rule} label={`${copy.when}، ${copy.then}`}
              onChange={(next) => void toggle(plan.rule, next)} />
            <View style={s.due}>
              <Hourglass size={13} color={s.dueInk.color} strokeWidth={2} aria-hidden />
              <Txt kind="caption" tone="soft" style={[s.flex, tabular]}>{copy.due(plan.due)}</Txt>
            </View>
          </View>
        );
      })}
      {!!problem && <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" selectable>{problem}</Txt>}
      <Note icon="shield" text="الخطة التزام منكِ لنفسكِ. لا نرسل تذكيرات، ولا يُحسب تفعيلها إنجازاً ولا تقصيراً." />
    </Sheet>
  );
}

export function RhythmSheet({ home, onClose, onChanged }: ToolProps) {
  const s = useStyles();
  const notify = useNotify();
  const toast = useToast();
  const [path, setPath] = useState<GoalPath | null>(home.profile.path);
  const [days, setDays] = useState<number[]>(home.profile.rhythm);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);
  useEffect(() => { if (saved) closeRef.current?.(); }, [saved]);
  const toggle = (day: number) => { setProblem(""); setDays((list) => (list.includes(day) ? list.filter((d) => d !== day) : [...list, day].sort((a, b) => a - b))); };
  async function save() {
    if (busy) return;
    setBusy(true); setProblem("");
    try {
      onChanged(await saveGoalProfile({ path, rhythm: days }));
      toast.show({ title: "حُفظ إيقاعكِ", meaning: "done" });
      setBusy(false); setSaved(true);
    } catch (e) { setProblem(failureText(e, "تعذّر حفظ إيقاعكِ الآن.")); notify(false); setBusy(false); }
  }
  return (
    <Sheet title="إيقاعي" onClose={onClose} busy={busy} closeRef={closeRef} footer={<>
      {!!problem && <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" selectable>{problem}</Txt>}
      <Button title="حفظ إيقاعي" loading={busy} onPress={() => void save()} />
    </>}>
      <Txt kind="small" tone="soft" accessibilityRole="header" style={s.bold}>أين أنتِ الآن؟</Txt>
      <ChoiceCards<GoalPath> label="مساري" value={path} onChange={(next) => { setProblem(""); setPath(next); }}
        options={PATHS.map((p) => ({ key: p.key, title: p.title, detail: p.body }))} />
      <Txt kind="small" tone="soft" accessibilityRole="header" style={s.bold}>أيام عملي في الأسبوع</Txt>
      <View style={s.chips}>
        {WEEKDAYS.map((name, day) => <Chip key={day} title={name} active={days.includes(day)} onPress={() => toggle(day)} />)}
      </View>
      <Txt kind="small" style={tabular} accessibilityLiveRegion="polite" testID="goal-rhythm-line">{rhythmLine(days)}</Txt>
      <Note icon="shield" text="لا سلاسل تنكسر هنا: يوم الراحة جزء من الإيقاع، وما أنجزتِه في الأسابيع الماضية لا يُمحى. يمكنكِ تغيير أيامكِ متى شئتِ." />
    </Sheet>
  );
}

export function SupportSheet({ home, onClose, onChanged }: ToolProps) {
  const s = useStyles();
  const notify = useNotify();
  const toast = useToast();
  const [reason, setReason] = useState<SupportReason | null>(null);
  const [note, setNote] = useState("");
  const [share, setShare] = useState(false);
  // One id for this request: a retry after a lost reply asks for the same request, never a second one.
  const [id] = useState(() => randomUUID());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [connection, setConnection] = useState(false);
  const [sent, setSent] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);
  useEffect(() => { if (sent) closeRef.current?.(); }, [sent]);
  async function send() {
    if (busy) return;
    if (!reason) { setProblem("اختاري ما تحتاجين الدعم فيه"); notify(false); return; }
    setBusy(true); setProblem(""); setConnection(false);
    try {
      onChanged(await requestGoalSupport(id, reason, note.trim(), share));
      toast.show({ title: "وصل طلبكِ إلى مشرفتكِ", message: share ? "مع نسبة التقدم والأيام المتبقية فقط." : "السبب والملاحظة فقط.", meaning: "done" });
      setBusy(false); setSent(true);
      return;
    } catch (e) {
      setConnection(e instanceof ServerError && e.connection);
      setProblem(e instanceof ServerError && e.connection ? "تعذّر الاتصال. بقي ما كتبتِه هنا، وإعادة المحاولة ترسل الطلب نفسه مرة واحدة." : (e as Error).message || "تعذّر إرسال الطلب الآن.");
      notify(false);
    }
    setBusy(false);
  }
  const change = <T,>(setter: (value: T) => void) => (value: T) => { setProblem(""); setter(value); };
  return (
    <Sheet title="أطلب دعماً" onClose={onClose} busy={busy} expanded closeRef={closeRef} footer={<>
      {!!problem && <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" selectable testID="goal-support-problem">{problem}</Txt>}
      <Button title={connection ? "إعادة المحاولة" : "إرسال إلى مشرفتي"} loading={busy} onPress={() => void send()} />
    </>}>
      <Txt kind="small" tone="soft">اطلبي من مشرفة فريقكِ دعماً محدداً. تقرأ السبب وملاحظتكِ فقط.</Txt>
      <View style={s.group}>
        <Txt kind="small" tone="soft">أحتاج الدعم في</Txt>
        <View accessibilityRole="radiogroup" accessibilityLabel="سبب طلب الدعم" style={s.chips}>
          {SUPPORT_REASONS.map((r) => <Chip key={r.key} radio title={r.label} active={reason === r.key} onPress={() => change(setReason)(r.key)} />)}
        </View>
      </View>
      <Field label="ملاحظة لمشرفتكِ (اختياري)" value={note} onChangeText={change(setNote)} multiline maxLength={300} placeholder="ما الذي يساعدكِ الآن؟"
        hint={note.length > 240 ? `${note.length} من 300 حرف` : undefined} />
      <View style={s.share}>
        <SwitchRow title="أشارك نسبة التقدم والأيام المتبقية فقط" value={share} onChange={change(setShare)}
          detail={share ? "تصل مع الطلب نسبة تقدّم هدفكِ الأول وعدد الأيام المتبقية." : "مطفأ: لا يصل مع الطلب شيء عن هدفكِ."} />
        <Note icon="shield" text="اسم هدفكِ وسببه ومبلغه لا تُشارَك أبداً، مفعّلاً كان هذا الخيار أم لا." />
      </View>
      {!!home.support.length && (
        <View style={s.group} testID="goal-support-list">
          <Txt kind="small" tone="soft" accessibilityRole="header" style={s.bold}>طلباتي السابقة</Txt>
          {home.support.map((r) => (
            <View key={r.id} style={s.request} accessible accessibilityLabel={`${supportReasonLabel(r.reason)}، ${r.closed_at ? "تمّ التواصل" : "مفتوح بانتظار مشرفتكِ"}، ${calendarDay(instantDay(r.created_at), home.today)}`}>
              <View style={s.requestTop}>
                <Txt kind="small" style={[s.bold, s.flex]}>{supportReasonLabel(r.reason)}</Txt>
                {r.closed_at ? <StateWord icon={CircleCheck} label="تمّ التواصل" tone="success" /> : <StateWord icon={Hourglass} label="مفتوح" tone="info" />}
              </View>
              {!!r.note && <Txt kind="caption" tone="soft">{r.note}</Txt>}
              <Txt kind="caption" tone="faint" style={tabular}>{calendarDay(instantDay(r.created_at), home.today)}{r.shared ? " · شاركتِ النسبة والأيام" : ""}</Txt>
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}

/** A quiet promise line: what the section does not do. */
function Note({ text }: { icon: "shield"; text: string }) {
  const c = usePalette();
  const s = useStyles();
  return (
    <View style={s.note}>
      <ShieldCheck size={15} color={c.inkSoft} strokeWidth={1.8} aria-hidden />
      <Txt kind="caption" tone="soft" style={s.flex}>{text}</Txt>
    </View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  card: { padding: space.xs, gap: 0 },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginHorizontal: space.md },
  group: { gap: space.sm },
  chips: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  plan: { gap: space.xs, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", borderWidth: 1, borderColor: c.line },
  due: { ...rtlRow, alignItems: "flex-start", gap: space.xs },
  dueInk: { color: c.inkSoft },
  share: { gap: space.xs, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surfaceAlt },
  note: { ...rtlRow, alignItems: "flex-start", gap: space.sm },
  request: { gap: 2, paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line },
  requestTop: { ...rtlRow, alignItems: "flex-start", gap: space.sm },
}));
