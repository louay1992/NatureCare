// «روتيني» in «معرض الزبائن» (docs/customer-app-plan.ar.md §5.2.1): her routine editor. A name, a line saying who it is for,
// then numbered steps: each a product of her catalogue with her word for it («غسول», «تونر», «كريم»), moved with its
// arrows and removed with its cross, and products added from a search under them. The routine saves into the draft; her
// customers see it after «نشر», with each step's price, the whole routine's and «أضيفي الروتين كاملاً».
//
// Motion: a step added arrives (fades and drops 6 points, 200ms), a step removed fades out (160ms), and the others slide
// into their new places (200ms, ease out) when one moves or leaves. Reduced motion: the system setting turns them off.
import React, { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, FadeInDown, FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { ArrowDown, ArrowUp, X } from "lucide-react-native";
import {
  SHOWCASE_LIMITS, moveStep, removeRoutine, routineId, routineProblem, routinesOf, saveRoutine, stepsCount, visibleInDraft,
  type ShowcaseDraft, type ShowcaseLine, type ShowcaseRoutine, type ShowcaseRoutineStep,
} from "@naturecare/ui/src/showcase";
import { Button, Chip, Field, Txt } from "../../design/kit";
import { continuous, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { IconButton, Sheet, rtlRow } from "../storefront/controls";
import { LeavePrompt } from "../storefront/DraftSheet";

const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
const stepIn = FadeInDown.duration(200).easing(easeOut).reduceMotion(ReduceMotion.System);
const stepOut = FadeOut.duration(160).reduceMotion(ReduceMotion.System);
const slide = LinearTransition.duration(200).easing(easeOut).reduceMotion(ReduceMotion.System);

/** A routine new or hers: saved into the draft (or removed from it, after she confirms). `refused` explains a save the
 *  draft cannot take (a fourth routine). */
export function RoutineSheet({ draft, id, lines, name, onClose, onSave, refused }: {
  draft: ShowcaseDraft; id?: string; lines: ShowcaseLine[]; name: (id: string) => string; onClose: () => void;
  onSave: (draft: ShowcaseDraft, removed: boolean) => void; refused: (message: string) => void;
}) {
  const styles = useStyles();
  const colors = usePalette();
  const existing = routinesOf(draft).find((r) => r.id === id);
  const [title, setTitle] = useState(existing?.name ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [steps, setSteps] = useState<ShowcaseRoutineStep[]>(existing?.steps ?? []);
  const [query, setQuery] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const routine: ShowcaseRoutine = {
    id: existing?.id ?? routineId(routinesOf(draft).map((r) => r.id)), name: title.trim(), note: note.trim(),
    steps: steps.map((s) => ({ product_id: s.product_id, label: s.label.trim() })),
  };
  const problem = routineProblem(routine);
  const dirty = JSON.stringify([title, note, steps]) !== JSON.stringify([existing?.name ?? "", existing?.note ?? "", existing?.steps ?? []]);
  const full = steps.length >= SHOWCASE_LIMITS.routineSteps;
  const byId = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);
  const choices = useMemo(() => {
    const taken = new Set(steps.map((s) => s.product_id));
    const q = query.trim();
    return lines.filter((l) => !taken.has(l.id) && (!q || name(l.id).includes(q)))
      .sort((a, b) => Number(visibleInDraft(b)) - Number(visibleInDraft(a))).slice(0, 30);
  }, [lines, steps, query, name]);
  const save = () => {
    if (problem) return;
    const result = saveRoutine(draft, routine);
    if (result.refused) { refused(result.refused); return; }
    onSave(result.draft, false);
  };
  const setLabel = (at: number, label: string) => setSteps((x) => x.map((s, i) => (i === at ? { ...s, label } : s)));

  const footer = leaving ? (
    <LeavePrompt busy={false} count={1} applyTitle="حفظ والخروج" question="حفظ الروتين قبل الخروج؟"
      apply={() => { if (problem) setLeaving(false); else save(); }} stay={() => setLeaving(false)} />
  ) : deleting ? (
    <View style={{ gap: space.sm }} accessibilityLiveRegion="polite">
      <Txt kind="body" style={{ fontWeight: "700" }}>حذف هذا الروتين من المسودة؟</Txt>
      <View style={[rtlRow, { gap: space.sm }]}>
        <View style={styles.flex}><Button variant="danger" title="حذف" onPress={() => onSave(removeRoutine(draft, existing!.id), true)} testID="showcase-routine-delete-confirm" /></View>
        <View style={styles.flex}><Button variant="secondary" title="إبقاء" onPress={() => setDeleting(false)} testID="showcase-routine-delete-cancel" /></View>
      </View>
    </View>
  ) : (
    <View style={{ gap: space.sm }}>
      <Button title={existing ? "حفظ الروتين" : "إنشاء الروتين"} disabled={!!problem || !dirty} onPress={save} testID="showcase-routine-save"
        hint={problem ?? undefined} />
      {!!problem && dirty && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite" testID="showcase-routine-problem">{problem}</Txt>}
      {existing && <Button variant="danger" small title="حذف الروتين" onPress={() => setDeleting(true)} testID="showcase-routine-delete" />}
    </View>
  );

  return (
    <Sheet title={existing ? "تعديل الروتين" : "روتين جديد"} onClose={onClose} expanded footer={footer}
      holdClose={() => { if (!dirty) return false; setLeaving(true); return true; }}>
      <View style={{ gap: space.md }}>
        <Field label="اسم الروتين" value={title} onChangeText={setTitle} maxLength={SHOWCASE_LIMITS.routineName}
          placeholder="مثل: روتين الصباح" testID="showcase-routine-name" />
        <Field label="لمن هذا الروتين؟ (اختياري)" value={note} onChangeText={setNote} maxLength={SHOWCASE_LIMITS.routineNote}
          placeholder="مثل: للبشرة الجافة، صباحاً ومساءً" testID="showcase-routine-note" />
        <View style={[rtlRow, styles.between]}>
          <Txt kind="heading" accessibilityRole="header">الخطوات</Txt>
          <Txt kind="small" tone={full ? "warning" : "soft"}>{`${steps.length}/${SHOWCASE_LIMITS.routineSteps}`}</Txt>
        </View>
        {!steps.length && <Txt kind="small" tone="soft">اختاري منتجات الروتين من القائمة تحت، بالترتيب الذي تُستعمل به.</Txt>}
        <View style={{ gap: space.sm }} testID="showcase-routine-steps">
          {steps.map((step, at) => {
            const line = byId.get(step.product_id);
            const hidden = line ? !visibleInDraft(line) : true;
            return (
              <Animated.View key={step.product_id} entering={stepIn} exiting={stepOut} layout={slide} style={[styles.card, { gap: space.sm }]}
                testID={`showcase-routine-step-${at + 1}`}>
                <View style={[rtlRow, styles.row]}>
                  <View style={[styles.number, { backgroundColor: colors.brand }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                    <Txt kind="small" style={{ color: colors.onBrand, fontWeight: "700" }}>{String(at + 1)}</Txt>
                  </View>
                  <View style={styles.flex}>
                    <Txt kind="body" numberOfLines={2} style={{ fontWeight: "700" }}>{name(step.product_id)}</Txt>
                    {hidden && <Txt kind="small" tone="warning">لا يراه زبائنكِ بعد؛ لن يظهر في الروتين.</Txt>}
                  </View>
                  <IconButton icon={ArrowUp} label={`تقديم الخطوة ${at + 1}`} disabled={at === 0} slim
                    onPress={() => setSteps((x) => moveStep(x, at, -1))} />
                  <IconButton icon={ArrowDown} label={`تأخير الخطوة ${at + 1}`} disabled={at === steps.length - 1} slim
                    onPress={() => setSteps((x) => moveStep(x, at, 1))} />
                  <IconButton icon={X} label={`إزالة ${name(step.product_id)} من الروتين`} slim
                    onPress={() => setSteps((x) => x.filter((_, i) => i !== at))} />
                </View>
                <Field label={`اسم الخطوة ${at + 1} (اختياري)`} value={step.label} onChangeText={(v) => setLabel(at, v)}
                  maxLength={SHOWCASE_LIMITS.stepLabel} placeholder="مثل: غسول" testID={`showcase-routine-label-${at + 1}`} />
              </Animated.View>
            );
          })}
        </View>
        <View style={{ gap: space.sm }}>
          <Txt kind="heading" accessibilityRole="header">{full ? `${stepsCount(SHOWCASE_LIMITS.routineSteps)} على الأكثر` : "إضافة خطوة"}</Txt>
          {!full && <>
            <Field label="ابحثي عن منتج" hideLabel placeholder="ابحثي عن منتج" value={query} onChangeText={setQuery} testID="showcase-routine-search" />
            <View style={[rtlRow, styles.wrap]} accessibilityLabel="منتجات تضاف خطوةً">
              {choices.map((l) => (
                <Chip key={l.id} active={false} title={name(l.id) + (visibleInDraft(l) ? "" : " · غير ظاهر")}
                  onPress={() => { setSteps((x) => [...x, { product_id: l.id, label: "" }]); setQuery(""); }} testID={`showcase-routine-add-${l.id}`} />
              ))}
              {!choices.length && <Txt kind="small" tone="soft">{query.trim() ? "لا منتج بهذا الاسم." : "لا منتج متاح هنا."}</Txt>}
            </View>
          </>}
        </View>
      </View>
    </Sheet>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { gap: space.xs, alignItems: "center" },
  between: { justifyContent: "space-between", alignItems: "center", gap: space.sm },
  wrap: { gap: space.sm, flexWrap: "wrap" },
  card: { padding: space.md, minHeight: touch, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line,
    borderRadius: corners.md, ...continuous },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", marginLeft: space.xs },
}));
