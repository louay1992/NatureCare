// «ساعدني»: one screen. A scope, a plan, its rates by the piece's price, and one button. She changes a rate in its place;
// nothing is priced before the button, and the administration's plan itself never changes.
// Motion (docs/motion-map.ar.md, «التسعير»): choosing a plan slides the check (the kit's Segmented) and every rate that
// changes rolls to its new figure like a fuel pump's counter (owner's decision, 25 December 2026; the kit's PumpCounter):
// up when it rises, down when it falls, from where it is on fast taps. What she types herself never rolls. No field is
// ever mounted again while she types, so the caret and the keyboard stay.
import React, { startTransition, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";
import { ChevronDown, RotateCcw } from "lucide-react-native";
import { Landing, PumpCounter, Segmented, Toggle } from "@naturecare/ui";
import { duration } from "@naturecare/ui/src/motion";
import { ActionPressable } from "../../design/ActionPressable";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { useFeedback } from "../../design/Feedback";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { useReducedMotionSetting } from "../../design/motion";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { RtlRail } from "../storefront/RtlRail";
import { useKeyboardReveal } from "../storefront/useKeyboardReveal";
import { idleReason, keptText, ratesOf, tierRows, tierSpoken, type Bound, type Card, type Desk, type Draft, type Outcome, type TierRow, type Tiers } from "./desk.ts";
import { changeText, noteText, productsText, tiersEdited } from "./words.ts";
import { PageHead, Turning } from "./Window";

export type Notice = { tone: "warning" | "danger" | "info" | "success"; message: string; action?: { title: string; onPress: () => void } };
export type Ready = { plan: Tiers; base: string | null; outcome: Outcome; name: string | null };

export function PlanDesk({ desk, source, draft, onDraft, name, onName, nameProblem, nameHint, onReplace, nameLimit, limits, notice, busy, locked, done, checking, hidden, editing, creating, onScope, onSend, onBack }: {
  desk: Desk;
  /** A template opened to be fixed or edited: its own tiers stand in for a plan. */
  source?: Card;
  draft: Draft; onDraft: (draft: Draft) => void;
  /** The template's name while «حفظ كقالب» is on (null: off). In `editing` it is always there. */
  name: string | null; onName: (name: string | null) => void; nameProblem?: string; nameHint?: string; onReplace?: () => void; nameLimit: number;
  /** Tighter limits the server just answered with. */
  limits?: Record<number, Bound>;
  notice?: Notice; busy: boolean;
  /** A result is still unknown: nothing else is sent before it. */
  locked: boolean; done: boolean; checking: boolean; hidden?: boolean;
  /** Editing a saved template: it is saved, and no price changes. */
  editing?: boolean;
  /** A new template from the library: it can also be saved without applying it. */
  creating?: boolean;
  onScope: (id: string) => void; onSend: (ready: Ready, saveOnly?: boolean) => void; onBack: () => void;
}) {
  const c = usePalette(), corners = useCorners(), reduced = useReducedMotionSetting(), tick = useFeedback();
  const { width, fontScale } = useWindowDimensions();
  const scale = useTextScale() * fontScale;
  const { frame, scroll, inset, reveal, onScroll, settle } = useKeyboardReveal(reduced);
  const own = draft.plan === "template" && source ? source : undefined;
  const plan = own ?? desk.plans.find(p => p.key === draft.plan) ?? desk.plans[0];
  const key = own ? "template" : (plan as { key: string }).key;
  const bounded = useMemo<Desk>(() => limits ? { ...desk, bounds: l => desk.bounds(l).map((b, i) => limits[i] ?? b) } : desk, [desk, limits]);
  const rows = useMemo(() => tierRows(bounded, plan, draft.edits[key]), [bounded, plan, draft.edits, key]);
  const rates = useMemo(() => ratesOf(plan, rows), [plan, rows]);
  const measured = useMemo(() => rates ? desk.outcome(rates) : undefined, [desk, rates]);
  // From her tap to the page's end, the count is the one she applied: the new prices already in the desk would read as
  // «nothing changes» under the button that has just changed them.
  const [held, setHeld] = useState<Outcome>();
  const outcome = (busy || done) && held ? held : measured;
  const edited = rows.filter(row => row.edited).length;
  const saving = editing ? name ?? "" : name;

  const setRate = (index: number, raw: string) => onDraft({ ...draft, plan: key, edits: { ...draft.edits, [key]: { ...draft.edits[key], [index]: raw } } });
  const reset = (index?: number) => {
    const { [index ?? -1]: _gone, ...others } = draft.edits[key] ?? {};
    tick();
    onDraft({ ...draft, edits: { ...draft.edits, [key]: index === undefined ? {} : others } });
  };

  const problems = rows.some(row => row.problem);
  const idle = !!outcome && !outcome.count;
  const title = editing ? "تعديل القالب" : creating ? "قالب جديد" : desk.title;
  const send = editing ? "حفظ القالب" : saving !== null ? idle ? "حفظ القالب" : "حفظ وتطبيق"
    : desk.audience === "team" ? "تطبيق النسب" : "تطبيق الأسعار";
  const blocked = !rates || (saving === null && idle) || (saving !== null && !saving.trim());
  const ready = rates && outcome && { plan: rates, base: own ? null : key, outcome, name: saving === null ? null : saving.trim() };
  const summary = problems ? "صحّحي النسبة المعلّمة أولاً." : !outcome ? "" : editing ? "حفظ القالب لا يغيّر أي سعر حالي."
    : idle ? idleReason(desk, outcome) : changeText(outcome.products);
  const note = editing || idle || !outcome ? "" : [keptText(outcome), noteText(outcome)].filter(Boolean).join(". ");

  return (
    <KeyboardFocus.Provider value={reveal}>
      <View ref={frame} style={[styles.fill, { paddingBottom: inset }]} testID="pricing-desk">
        <PageHead title={title} onBack={onBack} note={editing ? undefined : desk.audience === "team" ? "تسعير منتجات الفريق" : "ربحكِ من زبائنكِ"} />
        <ScrollView ref={scroll} style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
          onScroll={onScroll} onScrollEndDrag={onScroll} onMomentumScrollEnd={onScroll} scrollEventThrottle={64}
          onLayout={e => settle(e.nativeEvent.layout.height)}>
          {editing && <Field label="اسم القالب" testID="pricing-name" value={saving ?? ""} onChangeText={onName} maxLength={nameLimit} error={nameProblem} hint={nameHint}
            editable={!busy} placeholder="مثلاً: أسعار الأعياد" />}
          {editing && nameProblem && onReplace && <Button small variant="secondary" title="استبدال القالب القديم" testID="pricing-replace" onPress={onReplace} />}
          {!editing && <ScopePicker desk={desk} busy={busy} onScope={onScope} />}
          {!editing && !!desk.customCount && desk.toggleCustom && <View style={[rtlRow,{gap:space.sm,minHeight:touch}]}>
            <Txt kind="small" style={styles.fill}>تضمين الأرباح المخصّصة ({desk.customCount})</Txt>
            <Toggle value={!!desk.includeCustom} label="تضمين الأرباح المخصّصة" testID="include-custom" disabled={busy} onChange={desk.toggleCustom}/>
          </View>}
          {!editing && <Segmented label="خطة النسب" testID="pricing-plan" check options={desk.plans.map(p => ({ key: p.key, label: p.name, testID: "pricing-plan-" + p.key }))}
            maxInTrack={width / scale < 250 ? 1 : 3} value={key} disabled={busy} onChange={next => onDraft({ ...draft, plan: next })} />}
          <View style={styles.caption}>
            <Txt kind="small" tone={edited ? "gold" : "soft"} style={styles.fill} accessibilityLiveRegion="polite" testID="pricing-caption">
              {edited ? tiersEdited(edited) : own ? `من قالب «${own.name}»` : isLast(desk, plan, key) ? "آخر خطة طبّقتِها هنا" : "عدّلي أي نسبة تريدين"}
            </Txt>
            {edited > 0 && <Button small variant="ghost" title={own ? "نسب القالب" : "نسب الخطة"} icon={RotateCcw} testID="pricing-reset" disabled={busy}
              hint="إعادة كل النسب إلى أصلها" onPress={() => reset()} />}
          </View>
          <View style={[styles.table, { backgroundColor: c.surface, borderColor: c.line, borderRadius: corners.lg }]}>
            <View style={[styles.legend, { borderColor: c.line }]} accessible={false} importantForAccessibility="no-hide-descendants">
              <Txt kind="caption" tone="soft" style={styles.fill}>{desk.audience === "team" ? "سعر الإدارة" : "سعر القطعة عليكِ"}</Txt>
              <Txt kind="caption" tone="soft" style={[styles.legendRate, { width: fieldWidth(scale) }]}>نسبة ربحكِ</Txt>
            </View>
            <RateTable rows={rows} limits={plan.limits} hidden={hidden} busy={busy} scale={scale} onRate={setRate} onReset={reset} />
          </View>
          {!editing && (
            <View style={[styles.save, { backgroundColor: c.surface, borderColor: c.line, borderRadius: corners.lg }]}>
              <View style={[rtlRow, { gap: space.md, minHeight: touch }]}>
                <Txt style={[styles.fill, styles.bold]}>حفظ كقالب</Txt>
                <Toggle value={saving !== null} label="حفظ النسب كقالب" testID="pricing-save" disabled={busy} onChange={on => onName(on ? "" : null)} />
              </View>
              {saving !== null && <Landing from="above" ms={duration.feedback}>
                <NameField value={saving} onChange={onName} limit={nameLimit} problem={nameProblem} hint={nameHint} busy={busy} />
                {!!nameProblem && onReplace && <Button small variant="secondary" title="استبدال القالب القديم" testID="pricing-replace" onPress={onReplace} style={{ marginTop: space.sm }} />}
              </Landing>}
            </View>
          )}
        </ScrollView>
        <View style={[styles.foot, { backgroundColor: c.surface, borderColor: c.line }]}>
          {notice && <Banner key={notice.message} tone={notice.tone} message={notice.message} action={notice.action} announce={notice.tone === "danger"} />}
          <View accessibilityLiveRegion="polite" style={{ gap: 2 }}>
            <Txt tone={problems ? "danger" : "ink"} style={styles.bold} testID="pricing-summary" numeric>{checking ? "نتحقّق من النتيجة على الخادم…" : summary}</Txt>
            {!!note && !checking && <Txt kind="small" tone="soft" numeric testID="pricing-note">{note}</Txt>}
          </View>
          <Button title={send} testID="pricing-apply" loading={busy} completed={done} disabled={blocked || locked || busy || done}
            onPress={() => { if (ready) { setHeld(outcome); onSend(ready); } }} />
          {creating && saving !== null && !idle && <Button small variant="ghost" title="حفظ القالب دون تطبيقه" testID="pricing-save-only" disabled={blocked || locked || busy || done} onPress={() => { if (ready) { setHeld(outcome); onSend(ready, true); } }} />}
        </View>
      </View>
    </KeyboardFocus.Provider>
  );
}

/** What the rates cover, always in view; the choices open in their place. A search in the gallery never narrows it. */
export function ScopePicker({ desk: { scopes, scope }, busy, onScope }: { desk: Desk; busy: boolean; onScope: (id: string) => void }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const chosen = scopes.find(s => s.id === scope) ?? scopes[0];
  if (scopes.length < 3) return null;
  return (
    <View style={{ gap: space.sm }}>
      <ActionPressable testID="pricing-scope" accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} disabled={busy}
        accessibilityLabel={`النطاق: ${chosen.name}، ${productsText(chosen.products)}. تغيير النطاق`} onPress={() => setOpen(v => !v)}
        style={({ pressed }) => [styles.scope, { backgroundColor: pressed ? c.brandSoft : c.surfaceAlt }]}>
        <Txt style={[styles.bold, { flexShrink: 1 }]} numberOfLines={2}>{chosen.name}</Txt>
        <Txt kind="small" tone="soft" numeric>{productsText(chosen.products)}</Txt>
        <Turning open={open}><ChevronDown size={18} color={c.brand} aria-hidden /></Turning>
      </ActionPressable>
      {open && <Landing from="above" ms={duration.feedback}>
        <RtlRail horizontal showsHorizontalScrollIndicator={false} fade={c.ivory} contentContainerStyle={styles.rail}
          accessibilityRole="radiogroup" accessibilityLabel="نطاق التسعير" keyboardShouldPersistTaps="handled">
          {scopes.map(s => <Chip key={s.id} radio title={s.name} active={s.id === scope} testID={"pricing-scope-" + (s.id || "all")}
            onPress={() => { setOpen(false); if (s.id !== scope) onScope(s.id); }} />)}
        </RtlRail>
      </Landing>}
    </View>
  );
}

const isLast = ({ last }: Desk, plan: Tiers, key: string) => !!last && last.base === key && String(last.values) === String(plan.values);
// Room for «12.5» at her size and no more: the price range beside it stays on one line at 320 with the largest text.
const fieldWidth = (scale: number) => Math.round(84 * Math.min(Math.max(scale, 1), 1.1));

function NameField({ value, onChange, limit, problem, hint, busy }: { value: string; onChange: (v: string) => void; limit: number; problem?: string; hint?: string; busy: boolean }) {
  // Opened by her own switch: the field is ready to type in, once it has arrived.
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => { const t = setTimeout(() => input.current?.focus(), duration.feedback); return () => clearTimeout(t); }, []);
  return <Field label="اسم القالب" testID="pricing-name" inputRef={input} value={value} onChangeText={onChange} maxLength={limit} error={problem} hint={hint} editable={!busy}
    placeholder="مثلاً: أسعار الأعياد" returnKeyType="done" />;
}

const RateTable = React.memo(function RateTable({ rows, limits, hidden, busy, scale, onRate, onReset }: {
  rows: TierRow[]; limits: number[]; hidden?: boolean; busy: boolean; scale: number; onRate: (i: number, raw: string) => void; onReset: (i: number) => void;
}) {
  const most = Math.max(1, ...rows.map(row => row.products));
  const fields = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);
  // The counters' wheels are drawn once the page has opened, in the background: they never cost it a frame.
  const [rolls, setRolls] = useState(false);
  useEffect(() => { const timer = setTimeout(() => startTransition(() => setRolls(true)), duration.screen); return () => clearTimeout(timer); }, []);
  return rows.map(row => (
    <RateRow key={row.index} row={row} spoken={hidden ? `الشريحة ${row.index + 1}` : tierSpoken(limits, row.index)} label={hidden ? `الشريحة ${row.index + 1}` : row.label}
      share={row.products / most} rolls={rolls} busy={busy} scale={scale} last={row.index === rows.length - 1}
      attach={node => { fields.current[row.index] = node; }} onNext={() => fields.current[row.index + 1]?.focus()}
      onRate={raw => onRate(row.index, raw)} onReset={() => onReset(row.index)} />
  ));
});

function RateRow({ row, label, spoken, share, rolls, busy, scale, last, attach, onNext, onRate, onReset }: {
  row: TierRow; label: string; spoken: string; share: number; rolls: boolean; busy: boolean; scale: number; last: boolean;
  attach: (node: ComponentRef<typeof TextInput> | null) => void; onNext: () => void; onRate: (raw: string) => void; onReset: () => void;
}) {
  const c = usePalette(), corners = useCorners(), reveal = React.useContext(KeyboardFocus);
  const [focus, setFocus] = useState(false);
  const whole = useRef<ComponentRef<typeof View>>(null);
  const { products, raw, edited, problem } = row;
  // The counter stands where the field's own figure would, letter for letter. In the field she is in, that figure is on,
  // until something other than her typing changes it (a plan, a reset): then it rolls there too.
  const [typed, setTyped] = useState<string | null>(null);
  const size = Math.round(18 * Math.min(scale, 1.35)), textScale = useTextScale();
  const counted = rolls && typed !== raw && row.value !== null && String(row.value) === raw;
  useEffect(() => { if (problem && focus) reveal(whole); }, [problem, focus, reveal]);
  return (
    <View ref={whole} collapsable={false}>
      <Animated.View style={[styles.row, { borderColor: c.line, borderTopWidth: row.index ? StyleSheet.hairlineWidth : 0, backgroundColor: edited ? c.goldSoft : c.surface,
        transitionProperty: "backgroundColor", transitionDuration: 180 }]}>
        <View style={styles.tier} accessible accessibilityLabel={`${spoken}، ${productsText(products)}`}>
          <Txt style={styles.bold} numeric>{label}</Txt>
          <View style={[rtlRow, { gap: space.sm }]}>
            <Txt kind="caption" tone={products ? "soft" : "faint"} numeric>{products ? productsText(products) : "لا منتجات"}</Txt>
            <View style={[styles.bar, { backgroundColor: edited ? c.surface : c.surfaceAlt }]} aria-hidden>
              <View style={{ height: 4, borderRadius: 2, width: `${Math.round(share * 100)}%`, backgroundColor: c.brand, opacity: 0.55 }} />
            </View>
          </View>
        </View>
        <View style={styles.reset}>
          {edited && <Landing ms={duration.feedback} from="fade">
            <ActionPressable testID={"pricing-reset-" + row.index} accessibilityRole="button" accessibilityLabel={`إعادة نسبة ${spoken} إلى ${row.base}%`} disabled={busy} onPress={onReset}
              style={({ pressed }) => [styles.icon, { opacity: pressed ? 0.6 : 1 }]}><RotateCcw size={18} color={c.goldInk} aria-hidden /></ActionPressable>
          </Landing>}
        </View>
        <View style={[styles.box, { width: fieldWidth(scale), borderRadius: corners.md, backgroundColor: c.surface,
          borderColor: problem ? c.danger : focus ? c.brand : edited ? c.goldInk : c.fieldLine }]}>
          <View style={styles.fill}>
            <TextInput ref={attach} testID={"pricing-rate-" + row.index} accessibilityLabel={`نسبة الربح، ${spoken}`} accessibilityHint={edited ? "معدّلة" : undefined} aria-invalid={!!problem}
              value={raw} onChangeText={text => { setTyped(text); onRate(text); }} editable={!busy} inputMode="decimal" keyboardType="decimal-pad" selectTextOnFocus maxLength={12} allowFontScaling={false} cursorColor={c.brand}
              returnKeyType={last ? "done" : "next"} submitBehavior={last ? "blurAndSubmit" : "submit"} onSubmitEditing={onNext}
              onFocus={() => { setFocus(true); setTyped(raw); reveal(whole); }} onBlur={() => { setFocus(false); setTyped(null); }}
              style={[styles.input, { color: counted ? "transparent" : c.ink, fontSize: size }, Platform.OS === "web" && { caretColor: c.brand } as object]} />
            {rolls && <View style={[styles.counter, { opacity: counted ? 1 : 0 }]} pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants">
              <PumpCounter value={row.value ?? row.base} color={c.ink} size={size / Math.min(textScale, 1.3)} currency={false} pace="meter" accessible={false} still={!counted} />
            </View>}
          </View>
          <Txt tone="soft" style={styles.percent} accessible={false} importantForAccessibility="no">%</Txt>
        </View>
      </Animated.View>
      {!!problem && <Landing ms={140}><Txt kind="small" tone="danger" accessibilityRole="alert" style={styles.problem} testID={"pricing-problem-" + row.index}>{problem}</Txt></Landing>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bold: { fontFamily: font.bold },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
  scope: { ...rtlRow, alignSelf: "flex-end", minHeight: touch, maxWidth: "100%", gap: space.sm, paddingHorizontal: space.lg, borderRadius: radius.pill },
  rail: { flexDirection: "row-reverse", gap: space.sm, paddingHorizontal: 2 },
  // It belongs to the table under it; its height is already the reset button's, so nothing moves when that one appears.
  caption: { ...rtlRow, minHeight: touch, gap: space.sm, marginVertical: -space.sm },
  table: { borderWidth: 1, overflow: "hidden" },
  legend: { ...rtlRow, paddingHorizontal: space.md, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  legendRate: { textAlign: "center" },
  row: { ...rtlRow, minHeight: 66, paddingHorizontal: space.md, paddingVertical: space.sm },
  tier: { flex: 1, minWidth: 96, gap: 4 },
  bar: { flex: 1, maxWidth: 96, height: 4, borderRadius: 2, alignItems: "flex-end" },
  reset: { width: touch - 8, alignItems: "center" },
  icon: { width: touch, height: touch, alignItems: "center", justifyContent: "center" },
  box: { flexDirection: "row", alignItems: "center", minHeight: touch, borderWidth: 1.5, borderCurve: "continuous", paddingHorizontal: space.sm },
  input: { flex: 1, minWidth: 0, minHeight: touch - 4, padding: 0, textAlign: "center", writingDirection: "ltr", fontFamily: font.bold, fontVariant: ["tabular-nums"], outlineWidth: 0, outlineStyle: "solid" },
  counter: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, justifyContent: "center" },
  percent: { fontFamily: font.bold },
  problem: { paddingHorizontal: space.md, paddingBottom: space.sm },
  save: { borderWidth: 1, paddingHorizontal: space.md, paddingVertical: space.xs, gap: space.xs },
  foot: { gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, borderTopWidth: StyleSheet.hairlineWidth },
});
