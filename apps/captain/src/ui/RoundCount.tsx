// «عدّ نقدك»: the captain counts the cash of his round, by its notes or as one sum, and compares it with what must be with him.
// What he counted, and how far it is from the sum, stays in view above the list while he counts. The count is kept encrypted on his
// phone until he closes the round, so a call, another page or a closed app loses nothing.
//
// Motion: the total rolls and the bar follows it; when the count meets the sum exactly the check draws itself once, with a light
// success haptic. Reduced motion: figures and bar are set at once.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { GoalBar, Landing, NoteCounter, Segmented, StateGlyph } from "@naturecare/ui";
import { FinanceWindow } from "./FinanceWindow";
import { usePackHaptic } from "./Packs";
import { Button, Icon, RollingNumber, Text, useTheme } from "./primitives";
import { useMoney } from "./RoundParts";
import { money } from "../domain/model";
import { cashNotes, comparison, countProgress, mustHave, newCount, notesTotal, ownMoney, restoreCount, shamExpected, sumTyped, type CountDraft } from "../domain/round-count";
import { actualCount } from "../domain/round-review";
import type { RoundSummary } from "../domain/operations34";
import { accountNotes } from "../services/accountNotes";

const DRAFT = "round-count";
/** His count of the round that began at `from`: null until the phone was read. `flush` writes what still waits. */
export function useCountDraft(owner: string, from: string | undefined, left: CountDraft | null = null) {
  const [count, setCount] = useState<CountDraft | null>(left);
  const waiting = useRef<{ value: CountDraft | null; timer: ReturnType<typeof setTimeout> } | null>(null);
  const known = useRef(left?.from);
  const flush = useCallback(() => {
    const last = waiting.current;
    waiting.current = null;
    if (last) { clearTimeout(last.timer); accountNotes.write(owner, DRAFT, last.value); }
  }, [owner]);
  useEffect(() => {
    if (!from || known.current === from) return;
    let active = true;
    void accountNotes.read(owner, DRAFT).then((saved) => { if (active) { known.current = from; setCount(restoreCount(saved, from) ?? newCount(from)); } });
    return () => { active = false; };
  }, [owner, from]);
  useEffect(() => flush, [flush]);
  const change = useCallback((next: CountDraft | null) => {
    if (waiting.current) clearTimeout(waiting.current.timer);
    if (next) setCount(next);
    waiting.current = { value: next, timer: setTimeout(flush, 400) };
  }, [flush]);
  return { count: count && count.from === from ? count : null, change, flush };
}

const unreadable = (text: string | null) => !!text?.trim() && actualCount(text) === null;
/** A sum he writes himself, with the ready answer beside it where there is one. */
function CountField({ label, detail, value, onChange, testID, children }: { label: string; detail: string; value: string; onChange: (text: string) => void; testID: string; children?: React.ReactNode }) {
  const { colors, s } = useTheme();
  const bad = unreadable(value);
  return (
    <View style={[s.card, { gap: 8 }]}>
      <View>
        <Text style={{ fontWeight: "700", fontSize: 15 }}>{label}</Text>
        <Text style={[s.muted, { fontSize: 13 }]}>{detail}</Text>
      </View>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        <TextInput testID={testID} accessibilityLabel={label} value={value} onChangeText={(text) => onChange(sumTyped(text))} keyboardType="decimal-pad" inputMode="decimal" maxLength={16} selectTextOnFocus
          placeholder="0" placeholderTextColor={colors.muted} returnKeyType="done"
          style={[s.input, { flexGrow: 1, flexBasis: 130, minWidth: 0, minHeight: 52, fontSize: 19, textAlign: "center", fontVariant: ["tabular-nums"], writingDirection: "ltr" }]} />
        {children}
      </View>
      {bad && <Text testID={testID + "-bad"} accessibilityRole="alert" style={{ color: colors.red, fontWeight: "700", fontSize: 14 }}>اكتب المبلغ أرقاماً فقط، مثل 95000</Text>}
    </View>
  );
}
function QuietAction({ icon, label, onPress, testID }: { icon: string; label: string; onPress: () => void; testID: string }) {
  const { colors, s } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.row, { alignSelf: "center", minHeight: 48, gap: 6, paddingHorizontal: 12, opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={icon} size={17} color={colors.primary} />
      <Text style={{ fontWeight: "700", fontSize: 14, color: colors.primary, flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

export function RoundCount({ round, count, hidden, onToggleHidden, onChange, onCompare, onClose }: {
  round: RoundSummary;
  count: CountDraft;
  hidden: boolean;
  onToggleHidden: () => void;
  onChange: (count: CountDraft) => void;
  onCompare: (count: CountDraft) => void;
  onClose: () => void;
}) {
  const { colors, s } = useTheme();
  const haptic = usePackHaptic();
  const leave = useRef<(() => void) | null>(null);
  const m = useMoney(false, round.currency);
  // What the clearing took away stays at hand until he counts again.
  const [cleared, setCleared] = useState<CountDraft | null>(null);
  const latest = useRef(count);
  useEffect(() => { latest.current = count; });
  const set = useCallback((over: Partial<CountDraft>) => {
    const next = { ...latest.current, ...over, done: null };
    latest.current = next;
    setCleared(null);
    onChange(next);
  }, [onChange]);
  const onNote = useCallback((note: number, n: number) => {
    const { [note]: _was, ...rest } = latest.current.notes;
    set({ notes: n ? { ...rest, [note]: n } : rest });
  }, [set]);
  const cash = round.cash!, sham = shamExpected(round, count.own), c = comparison(round, count);
  const { cash: counted, target, rest } = countProgress(round, count), even = !!c && !rest;
  const bad = (count.by === "sum" && unreadable(count.sum)) || unreadable(count.sham);
  // A day paid into his account alone: there is nothing to look for in his hand, so the account comes first.
  const shamFirst = sham > 0 && mustHave(cash, count.own) <= sham;
  const touched = !!notesTotal(count.notes) || !!count.sum || count.sham !== null;
  const wasEven = useRef(even);
  useEffect(() => { if (even && !wasEven.current) haptic("success"); wasEven.current = even; }, [even, haptic]);
  const clear = () => {
    if (cleared) { onChange(cleared); latest.current = cleared; setCleared(null); return; }
    const empty = { ...newCount(count.from), by: count.by, own: count.own };
    setCleared(count); latest.current = empty; onChange(empty);
  };
  const byNotes = count.by === "notes";
  // The account is counted as the statement has it until he looked; then as he found it.
  const looked = count.sham !== null && !!count.sham.trim() && actualCount(count.sham) === sham;
  const account = sham > 0 || count.sham !== null
    ? <CountField testID="round-count-sham" label="في حسابك بشام كاش" detail={sham > 0 ? `المسجّل ${m(sham)}. افتح حسابك وتأكد` : "ما نقلته من نقد الجولة إلى حسابك"} value={count.sham ?? money(sham, "")} onChange={(text) => set({ sham: text })}>
      {sham > 0 && <Pressable testID="round-count-looked" accessibilityRole="button" accessibilityState={{ selected: looked }} accessibilityLabel={looked ? "تأكدت من حسابك" : "المبلغ موجود في حسابي"} onPress={() => set({ sham: money(sham, "") })}
        style={({ pressed }) => [s.row, { minHeight: 52, paddingHorizontal: 14, gap: 6, borderRadius: 14, justifyContent: "center", flexGrow: 1, backgroundColor: looked ? colors.successFill : colors.soft, opacity: pressed ? 0.7 : 1 }]}>
        {looked && <StateGlyph meaning="done" size={18} />}
        <Text style={{ fontWeight: "700", fontSize: 14, color: looked ? colors.green : colors.primary }}>{looked ? "تأكدت" : "موجود في حسابي"}</Text>
      </Pressable>}
    </CountField>
    : <QuietAction testID="round-count-add-sham" icon="plus" label="بعضه في حسابي بشام كاش" onPress={() => set({ sham: "" })} />;
  return (
    <FinanceWindow title="عدّ نقدك" testID="round-count-screen" closeID="round-count-back" backLabel="رجوع إلى الكشف" onBack={onClose} closeRef={leave}
      tools={!hidden && (touched || cleared) && (
        <Pressable testID="round-count-clear" accessibilityRole="button" accessibilityLabel={cleared ? "تراجع عن المسح" : "امسح العدّ"} onPress={clear}
          style={({ pressed }) => [s.row, { minHeight: 48, paddingHorizontal: 10, gap: 5, opacity: pressed ? 0.6 : 1 }]}>
          <Icon name={cleared ? "undo" : "trash"} size={16} color={colors.primary} />
          <Text style={{ fontWeight: "700", fontSize: 14, color: colors.primary }}>{cleared ? "تراجع" : "امسح"}</Text>
        </Pressable>
      )}>
      {hidden ? (
        <View style={{ padding: 24, gap: 12, alignItems: "center" }}>
          <Icon name="eyeoff" size={30} color={colors.primary} />
          <Text style={{ textAlign: "center" }}>المبالغ مخفية. أظهرها لتعدّ نقدك وتقارنه.</Text>
          <Button testID="round-count-show" label="أظهر المبالغ" icon="eye" onPress={onToggleHidden} style={{ alignSelf: "stretch" }} />
        </View>
      ) : (
        <>
          <View testID="round-count-total" style={{ marginHorizontal: 15, paddingBottom: 10, gap: 6 }}>
            <View accessible accessibilityLabel={`عددت حتى الآن ${m(counted)}`} style={[s.row, { gap: 5, alignItems: "baseline" }]}>
              <Text style={[s.muted, { flex: 1, fontSize: 13 }]}>عددت حتى الآن</Text>
              <RollingNumber testID="round-count-now" lines={1} value={counted} format={(n) => money(n, "")} style={{ fontSize: 28, fontWeight: "700", color: colors.primary, fontVariant: ["tabular-nums"] }} />
              <Text style={{ fontSize: 14, fontWeight: "700", color: colors.muted }}>{round.currency}</Text>
            </View>
            {/* A line of its own at every sum: what is under it never moves while he counts. */}
            <View accessibilityLiveRegion="polite" style={[s.row, { gap: 5, minHeight: 26 }]}>
              {even && <Landing from={{ scale: 0.9 }} ms={200}><StateGlyph meaning="done" size={22} /></Landing>}
              <Text testID="round-count-rest" numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: "700", color: even ? colors.green : rest < 0 ? colors.warning : colors.text, fontVariant: ["tabular-nums"] }}>
                {even ? "مطابق للمطلوب" : rest < 0 ? `زائد ${money(-rest, "")} عن ${money(target, "")}` : counted ? `بقي ${money(rest, "")} من ${money(target, "")}`
                  : target ? `يجب أن تجد ${money(target, "")}` : shamFirst ? "تأكد من حسابك بشام كاش" : "لا نقد للإدارة معك"}
              </Text>
            </View>
            <GoalBar label="ما عددته من المطلوب" confirmed={target > 0 ? Math.min(counted / target, 1) : even ? 1 : 0} marks={[]} height={8} />
          </View>
          <ScrollView testID="round-count-list" keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingTop: 2, gap: 12 }]}>
            {cash.own > 0 && <Segmented label="ما تعدّه" value={count.own ? "both" : "company"} onChange={(v) => set({ own: v === "both" })}
              options={[{ key: "company", label: "نقد الإدارة وحده", testID: "round-count-company" }, { key: "both", label: "مع أجوري", testID: "round-count-own" }]} />}
            {shamFirst && account}
            {byNotes
              ? <View style={[s.card, { paddingVertical: 2 }]}><NoteCounter testID="round-note" notes={cashNotes} counts={count.notes} onChange={onNote} format={(n) => money(n, "")} onHaptic={haptic} /></View>
              : <CountField testID="round-count-sum" label="مجموع النقد معك" detail="أوراقك كلها رقماً واحداً" value={count.sum} onChange={(sum) => set({ sum })} />}
            <QuietAction testID="round-count-by" icon={byNotes ? "cash" : "calc"} label={byNotes ? "اكتب المجموع رقماً واحداً" : "عدّ حسب الفئات"}
              onPress={() => set(byNotes ? { by: "sum", sum: counted ? money(counted, "") : count.sum } : { by: "notes" })} />
            {!shamFirst && account}
            <Text style={[s.muted, { fontSize: 13, paddingHorizontal: 4 }]}>
              {["العدّ لك وحدك، ولا تراه الإدارة. عدّ نقد جولتك وحده، دون مالك الخاص" + (count.own || !(cash.own > 0) ? "" : ` و${ownMoney(round).words} (${m(cash.own)})`) + ".",
                cash.shipping_held > 0 && `معك ${m(cash.shipping_held)} من نقد الشحن، ويُعدّ وحده.`, cash.handed > 0 && `سدّدت ${m(cash.handed)} وتنتظر التأكيد، فلا تعدّها.`].filter(Boolean).join(" ")}
            </Text>
          </ScrollView>
          <View style={s.sheetFooter}>
            <Button testID="round-count-compare" label="قارنه بالمطلوب" disabled={!c || bad}
              onPress={() => { onCompare({ ...count, done: { at: new Date().toISOString(), expected: mustHave(cash, count.own) } }); leave.current?.(); }} />
          </View>
        </>
      )}
    </FinanceWindow>
  );
}
