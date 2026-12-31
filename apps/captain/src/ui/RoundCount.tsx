// «عدّ نقدك» (the approved design, 29 December 2026): the captain counts the cash of his round, by its notes or as one sum, and compares it with
// what must be with him. What he counted, and how far it is from the sum, stands on the leaf while he counts. The count is kept encrypted on his
// phone until he closes the round, so a call, another page or a closed app loses nothing.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, type TextInput } from "react-native";
import { Field, L, LeafButton, LeafPage, MoneyLead, NoteLine, PageTool, Segments, StateWord, WordLink, useDew, useLeaf, selectWritten } from "@naturecare/ui";
import { usePackHaptic } from "./usePackHaptic";
import { useSay } from "./MoneyKit";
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
const digits = (n: number) => money(n, "").trim();
/** A sum he writes himself, with the ready answer under it where there is one. */
function CountField({ label, detail, value, onChange, testID, unit, children }: { label: string; detail: string; value: string; onChange: (text: string) => void; testID: string; unit: string; children?: React.ReactNode }) {
  const bad = unreadable(value);
  return (
    <View style={{ gap: 6 }}>
      <Field label={label} testID={testID} help={bad ? undefined : detail} error={bad ? "اكتب المبلغ أرقاماً فقط، مثل 95000" : undefined} figures unit={unit} value={value} onChangeText={(text) => onChange(sumTyped(text))}
        keyboardType="decimal-pad" inputMode="decimal" maxLength={16} {...selectWritten()} placeholder="0" returnKeyType="done" />
      {children}
    </View>
  );
}

/** One kind of note after another, and the keyboard's next leads down them. */
function Notes({ counts, onChange, worth, onHaptic }: { counts: CountDraft["notes"]; onChange: (note: number, n: number) => void; worth: (n: number) => string; onHaptic: (kind: "selection") => void }) {
  const boxes = useRef<Record<number, React.ElementRef<typeof TextInput> | null>>({});
  return <View testID="round-note">{cashNotes.map((note, i) => {
    const n = counts[note] ?? 0, next = cashNotes[i + 1];
    return <NoteLine key={note} testID={"round-note-" + note} note={note} label={`فئة ${digits(note)}`} count={n} worth={n ? worth(note * n) : ""} onCount={(value) => onChange(note, value)} onHaptic={onHaptic}
      box={(input) => { boxes.current[note] = input; }} onNext={next === undefined ? undefined : () => boxes.current[next]?.focus()} />;
  })}</View>;
}

export function RoundCount({ round, count, hidden, onToggleHidden, onChange, onCompare }: {
  round: RoundSummary; count: CountDraft; hidden: boolean; onToggleHidden: () => void; onChange: (count: CountDraft) => void; onCompare: (count: CountDraft) => void;
}) {
  const c = useLeaf(), dew = useDew(), haptic = usePackHaptic(), { m } = useSay(round.currency, false);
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
  const cash = round.cash!, sham = shamExpected(round, count.own), result = comparison(round, count);
  const { cash: counted, target, rest } = countProgress(round, count), even = !!result && !rest;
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
  const byNotes = count.by === "notes", ready = !!result && !bad;
  // The account is counted as the statement has it until he looked; then as he found it.
  const looked = count.sham !== null && !!count.sham.trim() && actualCount(count.sham) === sham;
  const account = sham > 0 || count.sham !== null
    ? <CountField testID="round-count-sham" label="في حسابك بشام كاش" unit={round.currency} detail={sham > 0 ? `المسجّل ${m(sham)}. افتح حسابك وتأكد` : "ما نقلته من نقد الجولة إلى حسابك"} value={count.sham ?? money(sham, "")} onChange={(text) => set({ sham: text })}>
      {sham > 0 && (looked ? <View style={{ minHeight: 48, justifyContent: "center" }}><StateWord icon="check" tone="good" label="تأكدت من حسابك" /></View>
        : <WordLink testID="round-count-looked" icon="check" label="المبلغ موجود في حسابي" onPress={() => set({ sham: money(sham, "") })} />)}
    </CountField>
    : <WordLink testID="round-count-add-sham" icon="plus" label="بعضه في حسابي بشام كاش" onPress={() => set({ sham: "" })} />;
  if (hidden) return (
    <LeafPage ground testID="round-count-screen" title="عدّ نقدك" titleTestID="page-title" lead={<MoneyLead word="المبالغ مخفية" sentence="أظهرها لتعدّ نقدك وتقارنه بالمطلوب." />}
      action={<LeafButton testID="round-count-show" kind="ivory" label="أظهر المبالغ" icon="eye" onPress={onToggleHidden} style={{ marginTop: 18 }} />} />
  );
  const say = even ? "مطابق للمطلوب" : rest < 0 ? `زائد ${digits(-rest)} عن ${digits(target)}` : counted ? `بقي ${digits(rest)} من ${digits(target)}`
    : target ? `يجب أن تجد ${digits(target)}` : shamFirst ? "تأكد من حسابك بشام كاش" : "لا نقد للإدارة معك";
  return (
    <LeafPage ground testID="round-count-screen" title="عدّ نقدك" titleTestID="page-title" tone={even ? "done" : ""}
      tools={(touched || cleared) && <PageTool key="clear" testID="round-count-clear" icon={cleared ? "undo" : "trash"} label={cleared ? "تراجع عن المسح" : "امسح العدّ"} onPress={clear} />}
      lead={<MoneyLead testID="round-count-total" amountTestID="round-count-now" label="عددت حتى الآن" name="عددت حتى الآن" value={counted} currency={round.currency}
        // One line at every sum: what is under it never moves while he counts.
        sentence={<View accessibilityLiveRegion="polite" style={{ marginTop: 2 }}><L testID="round-count-rest" weight={even || rest < 0 ? 700 : 400} color={even ? "#FFFFFF" : rest < 0 ? dew.gold : dew.soft} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{say}</L></View>} />}
      foot={<LeafButton testID="round-count-compare" label="قارنه بالمطلوب" soft={!ready} hint={ready ? undefined : bad ? "صحّح المبلغ أولاً" : "عدّ نقدك أولاً"}
        onPress={() => { if (!ready) { haptic("warning"); return; } onCompare({ ...count, done: { at: new Date().toISOString(), expected: mustHave(cash, count.own) } }); }} />}>
      <View testID="round-count-list" style={{ gap: 12 }}>
        {cash.own > 0 && <Segments label="ما تعدّه" value={count.own ? "both" : "company"} onChange={(v) => set({ own: v === "both" })}
          items={[{ key: "company", label: "نقد الإدارة وحده", testID: "round-count-company" }, { key: "both", label: "مع أجوري", testID: "round-count-own" }]} />}
        {shamFirst && account}
        {byNotes ? <Notes counts={count.notes} onChange={onNote} worth={digits} onHaptic={haptic} />
          : <CountField testID="round-count-sum" label="مجموع النقد معك" detail="أوراقك كلها رقماً واحداً" unit={round.currency} value={count.sum} onChange={(sum) => set({ sum })} />}
        <WordLink testID="round-count-by" icon={byNotes ? "edit" : "calc"} label={byNotes ? "اكتب المجموع رقماً واحداً" : "عدّ حسب الفئات"}
          onPress={() => set(byNotes ? { by: "sum", sum: counted ? money(counted, "") : count.sum } : { by: "notes" })} />
        {!shamFirst && account}
        <L size={14} color={c.muted}>
          {["العدّ لك وحدك، ولا تراه الإدارة. عدّ نقد جولتك وحده، دون مالك الخاص" + (count.own || !(cash.own > 0) ? "" : ` و${ownMoney(round).words} (${m(cash.own)})`) + ".",
            cash.shipping_held > 0 && `معك ${m(cash.shipping_held)} من نقد الشحن، ويُعدّ وحده.`, cash.handed > 0 && `سدّدت ${m(cash.handed)} وتنتظر التأكيد، فلا تعدّها.`].filter(Boolean).join(" ")}
        </L>
      </View>
    </LeafPage>
  );
}
