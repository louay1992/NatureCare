// What a shipping company keeps from each parcel it collects: bands of the amount, each with its fee, for the company and for a governorate
// where it differs. The draft lives with the settings page, so a change he did not save waits for him.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, View, useWindowDimensions, type ScrollView } from "react-native";
import { Ground, L, LeafButton, Note, PageScroll, PaperPage, RoundButton, Row, Rows, Section, useGutter, useLeaf, useLetters } from "@naturecare/ui";
import { MAX_BANDS, addRow, bandTitle, draftFromTiers, draftChanged, feeFor, parseAmount, removeRow, tierSummary, tiersFromDraft, type DraftRow, type FeeArea, type FeeSchedule, type FeeTier } from "../domain/shipping-fees";
import { placeOf } from "../domain/shipping-settings";
import { NetworkError } from "../services/api";
import { Reveal, buzz } from "./ShippingKit";
import { MoneyField, Said, ShippingPage } from "./ShippingParts";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
const figure = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Every save of the shipping settings writes the same thing twice without harm, so a lost answer is simply saved again. */
export function useSave() {
  const [busy, setBusy] = useState(false), [error, setError] = useState<{ lost: boolean; say: string } | null>(null), [done, setDone] = useState(0), flight = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = async (work: () => Promise<unknown>) => {
    if (flight.current) return;
    flight.current = true; setBusy(true); setError(null);
    try { await work(); buzz("success"); if (alive.current) { setBusy(false); setDone((n) => n + 1); } }
    catch (e) {
      buzz("error");
      const lost = e instanceof NetworkError, say = lost ? "احفظ مرة أخرى. لن يتكرّر الحفظ إن كان قد وصل." : e instanceof Error && e.message ? e.message : "تعذّر الحفظ. أعد المحاولة.";
      if (alive.current) { setBusy(false); setError({ lost, say }); }
    } finally { flight.current = false; }
  };
  return { busy, error, done, run, clear: () => setError(null) };
}
export type Save = ReturnType<typeof useSave>;
/** What became of a save that did not end well. */
export function SaveNote({ save, testID }: { save: Save; testID?: string }) {
  if (!save.error) return null;
  return <Reveal><Note testID={testID} alert tone={save.error.lost ? "warn" : "bad"} icon={save.error.lost ? "replyWait" : "unavailable"} title={save.error.lost ? "لم يصل ردّ الخادم" : "لم يُحفظ"}>{save.error.say}</Note></Reveal>;
}
/** The button at the foot, and under it why it does not save yet, once he pressed it. */
export function SaveFoot({ save, label, waiting, left, asked, testID, onPress, second }: { save: Save; label: string; waiting: string; /** Why it cannot be saved now. */ left: string | null; asked: boolean; testID?: string; onPress: () => void; second?: React.ReactNode }) {
  const c = useLeaf();
  return (
    <View style={{ gap: 6 }}>
      <LeafButton testID={testID} size="large" icon="check" label={save.busy ? waiting : label} busy={save.busy} soft={!!left} hint={left ?? undefined} onPress={onPress} />
      {asked && !!left && <L center size={14} weight={700} color={c.warn} accessibilityLiveRegion="polite">{left}</L>}
      {second}
    </View>
  );
}

type Undo = { place: string; back: () => Promise<unknown> };
type FeesPageProps = {
  co: FeeSchedule; /** The governorate whose fees differ; none for the company's own bands. */ area?: FeeArea | null;
  draft?: DraftRow[]; onDraft: (rows: DraftRow[] | null) => void; /** Drafts of the governorates that wait for him. */ waiting?: (area: string) => boolean; readonly: boolean; /** The settings' bar asked what is missing here. */ asked?: boolean;
  onSave: (tiers: FeeTier[]) => Promise<unknown>; /** Back to the company's own bands. */ onRemove?: () => Promise<unknown>; onArea?: (area: FeeArea) => void;
  undo?: Undo | null; onUndone?: () => void; onWait: () => void; onClose: () => void;
};
export function FeesPage({ co, area = null, draft, onDraft, waiting, readonly, asked: told = false, onSave, onRemove, onArea, undo, onUndone, onWait, onClose }: FeesPageProps) {
  const c = useLeaf(), save = useSave(), again = useSave(), closeRef = useRef<(() => void) | null>(null), scroll = useRef<React.ElementRef<typeof ScrollView>>(null), tops = useRef<Record<string, number>>({});
  const areas = co.areas ?? [], own = area ? co.exceptions.find((e) => e.area_id === area.area_id) : undefined, place = area ? placeOf(area, areas.length ? areas : [area]) : "";
  const saved = area ? own?.tiers ?? co.tiers : co.tiers, fresh = !!area && !own;
  const start = useMemo(() => (saved.length ? draftFromTiers(saved) : addRow([])), [saved]), rows = draft ?? start;
  const [seen, setSeen] = useState(told), [left, setLeft] = useState<Record<string, boolean>>({}), [tryIt, setTry] = useState(""), [open, setOpen] = useState(false);
  const { tiers, issues } = useMemo(() => tiersFromDraft(rows), [rows]), changed = draftChanged(rows, saved), last = rows.length - 1;
  // The first bands arrive with the page: only one he adds comes in on its own.
  const [first] = useState(() => new Set(rows.map((r) => r.key)));
  const why = readonly ? "لا اتصال. لا يُحفظ تغيير الآن" : !changed && !fresh && saved.length ? "لم تغيّر شيئاً" : issues.length ? "أكمل الشرائح المعلّمة بالأحمر" : null;
  const change = (next: DraftRow[]) => { save.clear(); if (!issues.length) setSeen(false); onDraft(draftChanged(next, saved) ? next : null); };
  const send = () => {
    if (save.busy) return;
    if (why) {
      setSeen(true); buzz("error"); AccessibilityInfo.announceForAccessibility?.(why);
      const at = issues.length && (changed || fresh || !saved.length) ? rows[issues[0].row] : null;
      if (at) scroll.current?.scrollTo({ y: Math.max(0, (tops.current.bands ?? 0) + (tops.current[at.key] ?? 0) - 12), animated: true });
      return;
    }
    void save.run(() => onSave(tiers));
  };
  // The page leaves once the save is over: while it runs, it does not close.
  useEffect(() => { if (save.done) closeRef.current?.(); }, [save.done]);
  // What became of it is said over the bands: he is taken to it.
  useEffect(() => { if (save.error) scroll.current?.scrollTo({ y: 0, animated: true }); }, [save.error]);
  const amount = parseAmount(tryIt), fee = issues.length || Number.isNaN(amount) ? null : feeFor(tiers, amount), busy = save.busy || again.busy;
  const id = area ? (own ? `fees-exception-${area.area_id}-editor` : `fees-${co.company_id}-new-exception`) : `fees-${co.company_id}-company`;
  const others = area ? [] : areas.filter((a) => !co.exceptions.some((e) => e.area_id === a.area_id));
  const title = area ? "استثناء " + place : "رسوم التحصيل";
  return (
    <ShippingPage title={title + "، " + co.company} testID={id} onClose={onClose} closeRef={closeRef} closeDisabled={busy} onWait={onWait}>
      <PaperPage title={title} sub={co.company} foot={(
        <SaveFoot save={save} testID={id + "-save"} label={area ? "احفظ استثناء " + place : "احفظ الرسوم"} waiting="تُحفظ الرسوم" left={why} asked={seen} onPress={send} second={
          changed ? <LeafButton kind="text" testID={id + "-undo"} label="تراجع عن التعديل" disabled={busy} onPress={() => { save.clear(); setSeen(false); setLeft({}); setOpen(false); onDraft(null); }} />
          : own && onRemove ? <LeafButton kind="text" testID={id + "-remove"} label={"ألغِ استثناء " + place} disabled={busy || readonly} onPress={() => void save.run(onRemove)} /> : undefined} />
      )}>
        <PageScroll ref={scroll} keyboardDismissMode="on-drag">
          <View style={{ gap: 12 }}>
            <L color={c.muted}>{(area ? `رسوم ${co.company} في ${place} تختلف عن رسومها العامة.` : "ما تقتطعه الشركة من مبلغ كل طرد تحصّله.") + " التعديل للطلبات الجديدة فقط."}</L>
            {!!undo && !area && (
              <Reveal><Note testID="fees-saved-removed" icon="checkc" tone="good" title={`عادت ${undo.place} إلى الرسوم العامة`} action={<LeafButton kind="second" size="small" ground={c.paper} icon="undo" label="تراجع" busy={again.busy} onPress={() => void again.run(() => undo.back().then(() => onUndone?.()))} testID="fees-removed-undo" />} /></Reveal>
            )}
            <SaveNote save={again} />
            <SaveNote save={save} testID={id + "-error"} />
            {(area ? own?.updated_by_admin : co.updated_by_admin) && !changed && <View style={[row, { gap: 8, alignItems: "flex-start" }]}><L size={14} color={c.info}>آخر تعديل على هذه الرسوم من الإدارة.</L></View>}
          </View>
          <View style={{ marginTop: 12 }} onLayout={(e) => { tops.current.bands = e.nativeEvent.layout.y; }}>
            <Ground style={{ paddingVertical: 6 }}>
              {rows.map((r, i) => {
                const mine = issues.filter((x) => x.row === i && (seen || left[r.key + x.field])), endless = i === last && !r.to.trim() && !open;
                return (
                  <View key={r.key} onLayout={(e) => { tops.current[r.key] = e.nativeEvent.layout.y; }}>
                    <Reveal instant={first.has(r.key)}>
                      <Band testID={`${id}-band-${i}`} n={i + 1} title={bandTitle(rows, i)} row={r} endless={endless} bounded={i === last} say={mine.map((x) => x.message)} wrong={mine.map((x) => x.field)} held={busy}
                        onChange={(x) => change(rows.map((y) => (y.key === r.key ? { ...y, ...x } : y)))}
                        onLeave={(field) => { if ((field === "to" ? r.to : r.fee).trim()) setLeft((was) => ({ ...was, [r.key + field]: true })); if (i === last && field === "to" && !r.to.trim()) setOpen(false); }}
                        onEnd={() => setOpen(true)} onRemove={rows.length > 1 ? () => { buzz("select"); setOpen(false); change(removeRow(rows, i)); } : undefined} />
                    </Reveal>
                  </View>
                );
              })}
            </Ground>
            {rows.length < MAX_BANDS && <LeafButton kind="second" size="small" style={{ marginTop: 8 }} testID={id + "-add"} icon="plus" label="أضف شريحة" disabled={busy} onPress={() => { buzz("select"); setOpen(false); change(addRow(rows)); }} />}
          </View>
          <Section title="جرّب مبلغاً" />
          <MoneyField testID={id + "-trial"} label="مبلغ الطلب مع أجرة الشحن" value={tryIt} onChangeText={setTry} placeholder="165,000" />
          <View accessibilityLiveRegion="polite" style={{ marginTop: 6 }}>
            {issues.length ? <L size={14} color={c.muted}>أكمل الشرائح أولاً</L> : Number.isNaN(amount) ? <L size={14} color={c.muted}>نريك ما تأخذه الشركة منه</L>
              : fee === null ? <L size={14} weight={700} color={c.warn}>لا شريحة تشمل هذا المبلغ</L> : <L weight={700}>{`تأخذ الشركة ${figure(fee)} ل.س`}</L>}
          </View>
          {!area && !!onArea && (co.exceptions.length > 0 || others.length > 0) && (
            <View>
              <Section title="محافظات برسوم مختلفة" />
              <Rows>
                {co.exceptions.map((e) => {
                  const name = placeOf(e, areas.length ? areas : co.exceptions), unsaved = waiting?.(e.area_id);
                  return <Row key={e.area_id} testID={"fees-exception-" + e.area_id} icon="pin" title={name} label={`استثناء ${name}، ${unsaved ? "تعديل لم يُحفظ" : tierSummary(e.tiers)}`} onPress={() => onArea(e)}><Said strong={unsaved ? "تعديل لم يُحفظ" : null} rest={unsaved ? "" : tierSummary(e.tiers)} color={c.warn} /></Row>;
                })}
                {others.map((a) => {
                  const name = placeOf(a, areas), unsaved = waiting?.(a.area_id);
                  return <Row key={a.area_id} testID={"fees-pick-" + a.area_id} icon="plus" title={"أضف استثناء " + name} label={`أضف استثناء ${name}${unsaved ? "، تعديل لم يُحفظ" : ""}`} onPress={() => onArea(a)}><Said strong={unsaved ? "تعديل لم يُحفظ" : null} rest={unsaved ? "" : co.tiers.length ? "نبدأ من الرسوم العامة وتعدّل ما يختلف" : "تكتب رسومها وحدها"} color={c.warn} /></Row>;
                })}
              </Rows>
            </View>
          )}
        </PageScroll>
      </PaperPage>
    </ShippingPage>
  );
}

/** One band: what it covers, where it ends and what the company takes. */
function Band({ n, title, row: r, endless, bounded, say, wrong, held, onChange, onLeave, onEnd, onRemove, testID }: {
  n: number; title: string; row: DraftRow; /** The last band, open above. */ endless: boolean; /** The last band: it may stay open. */ bounded: boolean; say: string[]; wrong: string[]; held: boolean;
  onChange: (change: Partial<DraftRow>) => void; onLeave: (field: "to" | "fee") => void; onEnd: () => void; onRemove?: () => void; testID: string;
}) {
  const c = useLeaf(), side = useGutter(), letters = useLetters(), { width } = useWindowDimensions();
  // Two fields beside each other only where an amount in the hundreds of thousands stands whole in half the page.
  const big = (width - 2 * side - 40) / 2 - 35 < 24 * letters * 4.4;
  const cell = (label: string, field: "to" | "fee", placeholder: string, name: string) => (
    <View style={big ? [row, { gap: 10 }] : { flex: 1, minWidth: 0 }}>
      <L size={14} color={c.muted} style={big ? { flex: 1, minWidth: 0 } : { marginBottom: 4 }} accessible={false} importantForAccessibility="no">{label}</L>
      <MoneyField style={big ? { width: "62%" } : undefined} testID={`${testID}-${field}`} name={name} value={r[field]} wrong={wrong.includes(field)} editable={!held} placeholder={placeholder} onChangeText={(text) => onChange({ [field]: text })} onBlur={() => onLeave(field)} />
    </View>
  );
  return (
    <View testID={testID} style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 12 }}>
      <View style={[row, { gap: 10, minHeight: 48, justifyContent: "space-between" }]}>
        <L weight={700} style={{ flex: 1 }}>{title}</L>
        {!!onRemove && <RoundButton quiet icon="trash" label={"احذف الشريحة " + n} disabled={held} onPress={onRemove} testID={testID + "-remove"} style={{ marginLeft: -12 }} />}
      </View>
      <View style={big ? { gap: 8 } : [row, { gap: 8, alignItems: "flex-start" }]}>
        {!endless && cell("حتى مبلغ", "to", bounded ? "وما فوق" : "100,000", `نهاية الشريحة ${n}`)}
        {cell("الرسوم", "fee", "1,500", `رسوم الشريحة ${n}`)}
      </View>
      {say.map((x) => <L key={x} accessibilityRole="alert" size={14} weight={700} color={c.red} style={{ marginTop: 4 }}>{x}</L>)}
      {endless && <LeafButton kind="text" size="small" label="ضع لها نهاية" name={"ضع نهاية للشريحة " + n} disabled={held} onPress={onEnd} testID={testID + "-end"} style={{ alignSelf: "flex-end" }} />}
    </View>
  );
}
