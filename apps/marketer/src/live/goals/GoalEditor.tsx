// The goal's editor, for a new goal and for a change: its name, her private reason, a mark, what is measured, the
// figure, the period, and a plain description of how the figure sits beside her own last thirty days (never a verdict:
// every figure can be saved). Nothing is created until she presses save, and success is shown only after the server
// answered: the sheet waits, then closes, and the card shows what the server kept. A refusal keeps every input and shows
// the server's sentence above the button; a lost connection keeps them too and the retry sends the same id, so one goal
// is made, never two. Her goal's name, reason and figure leave the phone only inside that one save.
// Motion (map rows 11–13): the app Sheet; choices tint in ≤140 ms; the fit description waits 250 ms after typing and
// cross-fades 140 ms when its level changes.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type TextInput } from "react-native";
import Animated, { cubicBezier, FadeIn, ReduceMotion } from "react-native-reanimated";
import { randomUUID } from "expo-crypto";
import { Check, Lock, Mountain, Sprout, TrendingUp, Waves, type LucideIcon } from "lucide-react-native";
import { Segmented } from "@naturecare/ui";
import { useFeedback, useNotify } from "../../design/Feedback";
import { Button, Chip, Field, Txt } from "../../design/kit";
import { themedStyles, usePalette, useTextScale } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { ServerError } from "../api";
import { amountTyping, formatAmountText, rawAmountText } from "../screens/wallet/amountInput";
import { maskMoney } from "../storefront/club";
import { tabular } from "../storefront/ClubParts";
import { rtlRow, Sheet } from "../storefront/controls";
import { DateField } from "../storefront/DateField";
import { goalAction, saveGoal } from "./api";
import { metricLabel } from "./GoalCard";
import {
  calendarDay, daysBetween, daysCount, draftInput, draftProblem, editDraft, GOAL_ICONS, goalFit, periodPresets, suggestedTargets, typedNumber,
  type GoalDraft, type GoalFit, type GoalMetric, type GoalsHome, type PersonalGoal,
} from "./model";
import { GOALS_MOTION } from "./motion";
import { GOAL_ICON_LABEL, GoalGlyph } from "./parts";

export type EditorStart =
  /** A new goal. `then` runs after it was saved: the new goal takes the lead, or the goal it renews goes to the record. */
  | { mode: "create"; draft: GoalDraft; title?: string; then?: { action: "primary" } | { action: "archive"; goal: string } }
  | { mode: "edit"; goal: PersonalGoal };

const ease = cubicBezier(0.23, 1, 0.32, 1);
const FIT_ICON: Record<GoalFit["level"], LucideIcon> = { near: Waves, stretch: TrendingUp, far: Mountain, unknown: Sprout };
type InputNode = { setSelection?: (start: number, end: number) => void; setSelectionRange?: (start: number, end: number) => void };

/** The figure as she types it, in any digits, grouped by thousands; whole numbers only. The caret stays where she typed. */
function TargetField({ value, onChange, money, error }: { value: string; onChange: (text: string) => void; money: boolean; error?: boolean }) {
  const textScale = useTextScale();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [shown, setShown] = useState(() => ({ text: formatAmountText(rawAmountText(value).split(".")[0]), caret: null as number | null }));
  // A figure set from outside (a suggestion) is shown formatted, the caret at its end.
  if (rawAmountText(shown.text) !== rawAmountText(value).split(".")[0]) setShown({ text: formatAmountText(rawAmountText(value).split(".")[0]), caret: null });
  useEffect(() => {
    if (shown.caret == null) return;
    const node = input.current as unknown as InputNode | null;
    if (node?.setSelection) node.setSelection(shown.caret, shown.caret);
    else node?.setSelectionRange?.(shown.caret, shown.caret);
  }, [shown]);
  return (
    <Field label={money ? "قيمة الهدف بالليرة السورية" : "عدد الطلبات المسلَّمة"} ltr suffix={money ? "ل.س" : "طلباً"} value={shown.text} keyboardType="number-pad" inputRef={input}
      placeholder={money ? "مثال: 600,000" : "مثال: 40"} maxLength={13} returnKeyType="done"
      onChangeText={(next) => {
        const typed = amountTyping(shown.text, next);
        const whole = typed.raw.includes(".");
        const raw = typed.raw.split(".")[0];
        setShown({ text: formatAmountText(raw), caret: whole ? null : typed.caret });
        onChange(formatAmountText(raw));
      }}
      style={{ fontSize: Math.round(24 * textScale), fontWeight: "700", textAlign: "right" }} error={error ? " " : undefined} />
  );
}

/** How the figure sits beside her own rhythm: a description on a neutral ground, with an icon for its level. */
function FitNote({ fit, hidden }: { fit: GoalFit; hidden: boolean }) {
  const c = usePalette();
  const s = useStyles();
  const Icon = FIT_ICON[fit.level];
  return (
    <Animated.View key={fit.level} entering={FadeIn.duration(140).reduceMotion(ReduceMotion.System)} style={s.fit} accessible accessibilityLiveRegion="polite"
      accessibilityLabel={`ملاءمة الهدف: ${fit.title}. ${maskMoney(fit.body, hidden)}`} testID="goal-fit">
      <View style={s.fitTile}><Icon size={17} color={c.brand} strokeWidth={1.8} aria-hidden /></View>
      <View style={s.flex}>
        <Txt kind="small" style={s.bold}>{fit.title}</Txt>
        <Txt kind="caption" tone="soft" style={tabular}>{maskMoney(fit.body, hidden)}</Txt>
      </View>
    </Animated.View>
  );
}

export function GoalEditor({ start, home, hidden, leader, onClose, onSaved }: {
  start: EditorStart; home: GoalsHome; hidden: boolean; leader?: boolean; onClose: () => void;
  /** The server kept the goal: the page as it stands now, and what to tell her. */
  /** `partial`: the goal was saved but the step chosen with it was not (said in an attention toast, never as done). */
  onSaved: (home: GoalsHome, message: string, partial?: string) => void;
}) {
  const c = usePalette();
  const s = useStyles();
  const tick = useFeedback();
  const notify = useNotify();
  const editing = start.mode === "edit";
  const today = home.today;
  const [initial] = useState<GoalDraft>(() => (start.mode === "edit" ? editDraft(start.goal) : start.draft));
  const [draft, setDraft] = useState(initial);
  // One id for this sheet: a retry after a lost reply asks for the same goal again.
  const [id] = useState(() => (start.mode === "edit" ? start.goal.id : randomUUID()));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [failure, setFailure] = useState<{ message: string; connection: boolean } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);
  const reasonRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const presets = editing ? [] : periodPresets(today);
  const preset = presets.find((p) => p.starts_on === draft.starts_on && p.ends_on === draft.ends_on);
  const [custom, setCustom] = useState(() => editing || !preset);
  const set = (patch: Partial<GoalDraft>) => { setDraft((d) => ({ ...d, ...patch })); setProblem(""); setFailure(null); };
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const money = draft.metric === "profit";
  const days = daysBetween(draft.starts_on, draft.ends_on) + 1;
  const target = typedNumber(draft.target);

  // The description follows the figure a moment after she stops typing, so it does not flicker per keystroke.
  const [settled, setSettled] = useState({ metric: draft.metric, target, days });
  useEffect(() => {
    const timer = setTimeout(() => setSettled({ metric: draft.metric, target, days }), GOALS_MOTION.fitDebounce);
    return () => clearTimeout(timer);
  }, [draft.metric, target, days]);
  const fit = goalFit(settled.metric, settled.target, settled.days, home.baseline);
  const offers = days > 0 ? suggestedTargets(draft.metric, days, home.baseline) : [];

  // Closing after a save goes through the sheet's own exit, once it is no longer busy.
  useEffect(() => { if (saved) closeRef.current?.(); }, [saved]);

  async function save() {
    if (busy) return;
    const stop = draftProblem(draft, today, editing);
    if (stop) { setProblem(stop); setFailure(null); notify(false); return; }
    setBusy(true); setProblem(""); setFailure(null);
    try {
      let next = await saveGoal(id, draftInput(draft));
      // What she chose with the new goal (it leads, or the goal it renews goes to the record). The goal itself is
      // saved either way; if this second step is lost she is told what is left (never a plain «done») and does it from
      // the goal's menu.
      const then = start.mode === "create" ? start.then : undefined;
      let followed = true;
      if (then) next = await goalAction(then.action === "archive" ? then.goal : id, then.action).catch(() => { followed = false; return next; });
      if (then && !followed) {
        notify(false);
        onSaved(next, "أُضيف هدفكِ", then.action === "archive"
          ? "لم يُؤرشف الهدف السابق بعد. أرشفيه من قائمته."
          : "لم يصر هدفكِ الأول بعد. اجعليه الأول من قائمته.");
      } else onSaved(next, editing ? "حُفظ تعديل هدفكِ" : "أُضيف هدفكِ");
      setBusy(false);
      setSaved(true);
    } catch (e) {
      const connection = e instanceof ServerError && e.connection;
      setFailure({ message: connection ? "تعذّر الاتصال. بقي كل ما كتبتِه هنا، وإعادة المحاولة ترسل الهدف نفسه مرة واحدة." : (e as Error).message || "تعذّر حفظ الهدف الآن.", connection });
      notify(false);
      setBusy(false);
    }
  }

  const footer = leaving ? (
    <>
      <Txt kind="small">تجاهل ما كتبتِه؟ لم يُحفظ بعد.</Txt>
      <View style={s.pair}>
        <View style={s.flex}><Button title="متابعة التعديل" variant="secondary" onPress={() => setLeaving(false)} /></View>
        <View style={s.flex}><Button title="تجاهل" variant="danger" onPress={() => closeRef.current?.()} /></View>
      </View>
    </>
  ) : (
    <>
      {!!problem && <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" testID="goal-editor-problem">{problem}</Txt>}
      {!!failure && <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" selectable testID="goal-editor-failure">{failure.message}</Txt>}
      <Button title={failure?.connection ? "إعادة المحاولة" : editing ? "حفظ التعديل" : "حفظ الهدف"} loading={busy} onPress={() => void save()} />
    </>
  );

  return (
    <Sheet title={editing ? "تعديل الهدف" : start.title ?? "هدف جديد"} onClose={onClose} busy={busy} expanded closeRef={closeRef} footer={footer}
      holdClose={() => { if (!dirty || saved) return false; setLeaving(true); return true; }}>
      {/* «التالي» on the keyboard moves on to the reason, as the key promises. */}
      <Field label="اسم الهدف" value={draft.title} onChangeText={(title) => set({ title })} maxLength={80} placeholder="مثال: قسط البيت" returnKeyType="next"
        submitBehavior="submit" onSubmitEditing={() => reasonRef.current?.focus()}
        hint={draft.title.length > 60 ? `${draft.title.length} من 80 حرفاً` : undefined} error={problem && !draft.title.trim() ? " " : undefined} />
      <Field label="لماذا هذا الهدف؟ (اختياري)" inputRef={reasonRef} value={draft.reason} onChangeText={(reason) => set({ reason })} maxLength={140} multiline placeholder="كلمات تذكّركِ بما يعنيه لكِ"
        hint={`لا يراه أحد غيركِ${draft.reason.length > 100 ? ` · ${draft.reason.length} من 140 حرفاً` : ""}`} />

      <View style={s.group}>
        <Txt kind="small" tone="soft">رمز الهدف</Txt>
        <View accessibilityRole="radiogroup" accessibilityLabel="رمز الهدف" style={s.icons}>
          {GOAL_ICONS.map((key) => {
            const on = draft.icon === key;
            return (
              <Pressable key={key} accessibilityRole="radio" accessibilityLabel={GOAL_ICON_LABEL[key]} accessibilityState={{ checked: on }} aria-checked={on}
                onPress={() => { if (!on) tick(); set({ icon: key }); }}>
                {({ pressed }) => (
                  <Animated.View style={[s.icon, { backgroundColor: on ? c.brandSoft : c.surface, borderColor: on ? c.brand : c.lineStrong, transform: [{ scale: pressed ? 0.95 : 1 }],
                    transitionProperty: ["backgroundColor", "borderColor", "transform"], transitionDuration: pressed ? GOALS_MOTION.press : 140, transitionTimingFunction: ease }]}>
                    <GoalGlyph icon={key} size={22} color={on ? c.brand : c.inkSoft} />
                    {on && <View style={s.iconCheck}><Check size={10} color={c.onBrand} strokeWidth={3} aria-hidden /></View>}
                  </Animated.View>
                )}
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={s.group}>
        <Txt kind="small" tone="soft">ما الذي نعدّه؟</Txt>
        <Segmented<GoalMetric> label="مقياس الهدف" value={draft.metric} disabled={editing}
          options={[{ key: "profit", label: metricLabel({ metric: "profit" }), accessibilityLabel: metricLabel({ metric: "profit" }, leader) }, { key: "orders", label: metricLabel({ metric: "orders" }) }]}
          onChange={(metric) => { if (metric !== draft.metric) set({ metric, target: "" }); }} />
        {editing ? (
          <View style={s.locked}><Lock size={14} color={c.inkSoft} aria-hidden /><Txt kind="caption" tone="soft" style={s.flex}>المقياس لا يتغيّر بعد إنشاء الهدف: مقياس آخر هو هدف آخر.</Txt></View>
        ) : (
          <Txt kind="caption" tone="soft">
            {money ? (leader ? "يُحسب من حصتكِ من أرباح فريقكِ المؤكدة بعد التسليم، ويُخصم منه ما يُرجَع." : "يُحسب من أرباحكِ المؤكدة بعد التسليم، ويُخصم منه ما يُرجَع.")
              : "يُحسب كل طلب سُلِّم داخل الفترة، والطلب المرتجع لا يُحسب."} لا يحجز الهدف مالاً.
          </Txt>
        )}
      </View>

      <View style={s.group}>
        <TargetField value={draft.target} onChange={(text) => set({ target: text })} money={money} error={!!problem && !(target > 0)} />
        {!!offers.length && !editing && (
          <View style={s.group}>
            <Txt kind="caption" tone="soft">اقتراحات من طلباتكِ المسلَّمة في آخر {home.baseline.days} يوماً، لهذه الفترة:</Txt>
            <View style={s.chips}>
              {offers.map((offer) => {
                const on = target === offer.value;
                const figure = money ? (hidden ? "" : ` · ${formatAmountText(String(offer.value))}`) : ` · ${offer.value}`;
                return <Chip key={offer.label} title={`${offer.label}${figure}`} active={on} onPress={() => set({ target: formatAmountText(String(offer.value)) })} />;
              })}
            </View>
          </View>
        )}
        {!offers.length && !editing && home.baseline.orders === 0 && (
          <Txt kind="caption" tone="soft">لا نقترح رقماً الآن: لا طلبات مسلَّمة في آخر {home.baseline.days} يوماً نبني عليها. اختاري ما ترينه ممكناً.</Txt>
        )}
        {!!fit.title && <FitNote fit={fit} hidden={hidden && settled.metric === "profit"} />}
      </View>

      <View style={s.group}>
        <Txt kind="small" tone="soft">الفترة</Txt>
        {!editing && (
          <View accessibilityRole="radiogroup" accessibilityLabel="فترة الهدف" style={s.chips}>
            {presets.map((p) => <Chip key={p.key} radio title={p.label} active={!custom && preset?.key === p.key} onPress={() => { setCustom(false); set({ starts_on: p.starts_on, ends_on: p.ends_on }); }} />)}
            <Chip radio title="فترة أخرى" active={custom} onPress={() => setCustom(true)} />
          </View>
        )}
        {custom && (editing ? (
          <View style={s.locked}><Lock size={14} color={c.inkSoft} aria-hidden />
            <Txt kind="caption" tone="soft" style={[s.flex, tabular]}>البداية {calendarDay(draft.starts_on, today)}، ولا تتغيّر بعد إنشاء الهدف.</Txt></View>
        ) : <DateField label="بداية الفترة" value={draft.starts_on} onChange={(starts_on) => set({ starts_on })} />)}
        {custom && <DateField label="نهاية الفترة" value={draft.ends_on} onChange={(ends_on) => set({ ends_on })} />}
        {days > 0 && Number.isFinite(days) && (
          <Txt kind="small" style={tabular} testID="goal-period-line">من {calendarDay(draft.starts_on, today)} إلى {calendarDay(draft.ends_on, today)} · {daysCount(days)}</Txt>
        )}
      </View>
    </Sheet>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  group: { gap: space.sm },
  pair: { flexDirection: "row-reverse", gap: space.sm },
  icons: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  icon: { width: touch + 4, height: touch + 4, borderRadius: corners.md, borderCurve: "continuous", borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  iconCheck: { position: "absolute", top: -5, left: -5, width: 18, height: 18, borderRadius: 9, backgroundColor: c.brand, alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: c.surface },
  chips: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  locked: { ...rtlRow, alignItems: "flex-start", gap: space.sm },
  fit: { ...rtlRow, alignItems: "flex-start", gap: space.md, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surfaceAlt },
  fitTile: { width: 34, height: 34, borderRadius: corners.sm, borderCurve: "continuous", backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" },
}));
