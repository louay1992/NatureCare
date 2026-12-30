// The shipping officer's settings: when he is reminded of a parcel in each governorate, what the customer pays there and what is his, what each
// company takes (ShippingFees), and the message that reminds a customer. Each window saves itself. What he changed and did not save stays here:
// its line says so, and the settings' own bar counts it, saves it or drops it (PendingChanges).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, TextInput, View, useWindowDimensions } from "react-native";
import { Chip, Facts, Field, Ground, L, LeafButton, LeafIcon, Note, Row, Rows, Section, SkeletonBlock, SkeletonRegion, leaf, useGutter, useLeaf, useLetters, useUITheme } from "@naturecare/ui";
import { countAr } from "../domain/arabic";
import { money } from "../domain/model";
import type { Preferences } from "../domain/preferences";
import { defaultPickupReminderTemplate, renderTemplate } from "../domain/shipping";
import { DAYS } from "../domain/shipping-desk";
import { tiersFromDraft, type DraftRow, type FeeSchedule, type FeeTier } from "../domain/shipping-fees";
import { daysIssue, feesWords, parseDays, placeOf, reminderPlaceholders, sampleParcel, templateForDisplay, templateForStorage, unknownPlaceholders, whenWords, type Sample } from "../domain/shipping-settings";
import type { ShippingSettings as Settings, ShippingSettingsArea as Area } from "../domain/shipping-stock";
import type { Order } from "../domain/types";
import { api } from "../services/api";
import { usePendingChange } from "./PendingChanges";
import { FeesPage, SaveFoot, SaveNote, useSave } from "./ShippingFees";
import { buzz } from "./ShippingKit";
import { Above, Said, ShippingWindow, useBig } from "./ShippingParts";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
const said = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");
const UNSAVED = "تعديل لم يُحفظ", OFFLINE = "لا اتصال. لا يُحفظ تغيير الآن";
type Days = { p: string; r: string };
type Read<T> = { data: T | null; error: string };
/** Reads a part of the settings, again when he asks or the connection is back. */
function useRead<T>(readonly: boolean, read: () => Promise<T>) {
  const [state, setState] = useState<Read<T>>({ data: null, error: "" }), [again, setAgain] = useState(0), latest = useRef(read);
  useEffect(() => { latest.current = read; });
  useEffect(() => {
    if (readonly) return;
    let live = true;
    latest.current().then((data) => { if (live) setState({ data, error: "" }); }, (e) => { if (live) setState((was) => ({ data: was.data, error: said(e) })); });
    return () => { live = false; };
  }, [readonly, again]);
  return { ...state, retry: () => { setState((was) => ({ ...was, error: "" })); setAgain((n) => n + 1); }, set: (data: T) => setState({ data, error: "" }) };
}

export function ShippingSettings({ prefs, readonly, orders = [], onSave, onNotice }: {
  prefs: Preferences; readonly: boolean; /** His orders: the message is shown as one of his customers reads it. */ orders?: Order[]; onSave: (changes: Partial<Preferences>) => Promise<unknown>; onNotice?: (text: string) => void;
}) {
  const c = useLeaf(), letters = useLetters(), [now] = useState(() => Date.now());
  const days = useRead<Settings>(readonly, () => api.captainShippingSettings()), fees = useRead<FeeSchedule[]>(readonly, () => api.captainShippingFees());
  const areas = days.data?.areas ?? [], companies = fees.data ?? [];
  const wait = () => onNotice?.("انتظر لحظة حتى يُحفظ التغيير");

  // ---- when he is reminded ----
  const [edits, setEdits] = useState<Record<string, Days>>({}), [day, setDay] = useState<{ id: string; asked?: boolean } | null>(null);
  const valueOf = (a: Area): Days => edits[a.area_id] ?? { p: String(a.pickup_days), r: String(a.return_days) };
  const issueOf = (a: Area) => { const v = valueOf(a); return daysIssue(parseDays(v.p), parseDays(v.r)); };
  const moved = areas.filter((a) => a.area_id in edits), badDay = moved.find((a) => issueOf(a));
  const setDays = (a: Area, v: Days) => setEdits(({ [a.area_id]: _was, ...rest }) => (parseDays(v.p) === a.pickup_days && parseDays(v.r) === a.return_days ? rest : { ...rest, [a.area_id]: v }));
  const saveDays = async (list: Area[]) => {
    const data = await api.captainShippingSettings({ areas: list.map((a) => ({ area_id: a.area_id, pickup_days: parseDays(valueOf(a).p), return_days: parseDays(valueOf(a).r) })) });
    days.set(data);
    setEdits((was) => Object.fromEntries(Object.entries(was).filter(([id]) => !list.some((a) => a.area_id === id))));
  };
  usePendingChange("shipping-days", { section: "shipping", count: moved.length, apply: () => saveDays(moved), discard: () => setEdits({}), problem: badDay ? `صحّح مواعيد ${placeOf(badDay, areas)}` : null, reveal: () => badDay && setDay({ id: badDay.area_id, asked: true }) });

  // ---- what each company takes ----
  const [drafts, setDrafts] = useState<Record<string, DraftRow[]>>({}), [at, setAt] = useState<{ co: string; area: string | null; asked?: boolean } | null>(null), [undo, setUndo] = useState<{ co: string; place: string; back: () => Promise<unknown> } | null>(null);
  const keyOf = (co: string, area: string | null) => co + ":" + (area ?? ""), partsOf = (key: string) => { const cut = key.indexOf(":"); return { co: key.slice(0, cut), area: key.slice(cut + 1) || null }; };
  const setDraft = (co: string, area: string | null, rows: DraftRow[] | null) => setDrafts(({ [keyOf(co, area)]: _was, ...rest }) => (rows ? { ...rest, [keyOf(co, area)]: rows } : rest));
  const saveFees = async (co: string, area: string | null, tiers: FeeTier[]) => { fees.set(await api.captainSaveShippingFees(co, area, tiers)); setDraft(co, area, null); };
  const waiting = Object.keys(drafts), broken = waiting.find((key) => tiersFromDraft(drafts[key]).issues.length > 0), brokenCo = broken ? companies.find((x) => x.company_id === partsOf(broken).co) : undefined;
  usePendingChange("shipping-fees", {
    section: "shipping", count: waiting.length, discard: () => setDrafts({}),
    apply: async () => { for (const key of waiting) { const { co, area } = partsOf(key); await saveFees(co, area, tiersFromDraft(drafts[key]).tiers); } },
    problem: broken ? `أكمل شرائح ${brokenCo?.company ?? "الشركة"}` : null, reveal: () => broken && setAt({ ...partsOf(broken), asked: true }),
  });
  const co = at ? companies.find((x) => x.company_id === at.co) : undefined, placesOf = (x: FeeSchedule) => x.areas?.length ? x.areas : x.exceptions;
  const area = co && at?.area ? [...(co.areas ?? []), ...co.exceptions].find((a) => a.area_id === at.area) : undefined;

  // ---- the message ----
  // He reads and writes the Arabic names of what is filled in; the stored message keeps {name} {company} {waybill} {days}.
  const fallback = templateForDisplay(defaultPickupReminderTemplate), kept = templateForDisplay(prefs.pickupReminderTemplate || defaultPickupReminderTemplate);
  const [text, setText] = useState<string | null>(null), [writing, setWriting] = useState<{ asked?: boolean } | null>(null);
  const message = text ?? kept, wrong = textIssue(message), changedText = message.trim() !== kept;
  const saveText = async () => { const stored = templateForStorage(message.trim()); await onSave({ pickupReminderTemplate: stored === defaultPickupReminderTemplate ? "" : stored }); setText(null); };
  usePendingChange("shipping-template", { section: "shipping", count: changedText ? 1 : 0, apply: saveText, discard: () => setText(null), problem: wrong ? "صحّح رسالة التذكير" : null, reveal: () => setWriting({ asked: true }) });
  const sample = useMemo(() => sampleParcel(orders, Object.fromEntries([...(days.data?.areas ?? []).filter((a) => a.company_id && a.company).map((a) => [a.company_id as string, a.company as string]), ...(fees.data ?? []).map((x) => [x.company_id, x.company])]), now), [orders, days.data, fees.data, now]);

  const gone = readonly && !days.data && !fees.data, editing = day ? areas.find((a) => a.area_id === day.id) : undefined;
  return (
    <View testID="shipping-settings">
      {readonly && <Note testID="shipping-settings-offline" tone="warn" icon="unavailable" title="بلا اتصال" style={{ marginBottom: 18 }}>{gone ? "تُقرأ المواعيد والرسوم من الخادم، وتظهر هنا عند عودة الاتصال." : "تقرأ الإعدادات، ولا يُحفظ تغيير الآن."}</Note>}
      {!gone && (
        <>
          <Section first title="متى نذكّرك بكل طرد؟" />
          {!days.data ? (days.error ? <Failed testID="shipping-settings-error" say={days.error} onRetry={days.retry} /> : <Coming label="جارٍ جلب المواعيد" testID="shipping-settings-loading" rows={3} />)
            : !areas.length ? <L color={c.muted}>لا مناطق شحن مربوطة بحسابك بعد. تضيفها الإدارة.</L> : (
              <Rows>
                {areas.map((a) => {
                  const unsaved = a.area_id in edits, v = valueOf(a), name = a.province ? `${a.province}، ${a.name}` : a.name, words = whenWords(unsaved && !issueOf(a) ? { ...a, pickup_days: parseDays(v.p), return_days: parseDays(v.r) } : a);
                  return <Row key={a.area_id} testID={"shipping-area-" + a.area_id} icon="calendar" title={name} label={`${name}، ${unsaved ? UNSAVED + "، " : ""}${words}`} onPress={() => setDay({ id: a.area_id })}><Said strong={unsaved ? UNSAVED : null} rest={words} color={c.warn} /></Row>;
                })}
              </Rows>
            )}
          {!!areas.length && (
            <>
              <Section title="أجور الشحن" end="تحددها الإدارة" />
              <Wages areas={areas} />
            </>
          )}
          <Section title="رسوم تحصيل كل شركة" />
          <View testID="shipping-fees">
            {!fees.data ? (fees.error ? <Failed testID="shipping-fees-error" say={fees.error} onRetry={fees.retry} /> : <Coming label="جارٍ جلب رسوم التحصيل" testID="shipping-fees-loading" rows={2} />)
              : !companies.length ? <L color={c.muted}>لا شركة شحن مربوطة بحسابك بعد. تضيفها الإدارة.</L> : (
                <Rows>
                  {companies.map((x) => {
                    const unsaved = waiting.some((key) => partsOf(key).co === x.company_id), words = feesWords(x);
                    return <Row key={x.company_id} testID={"fees-" + x.company_id} icon="cash" tone={x.tiers.length ? undefined : "warn"} title={x.company} label={`رسوم ${x.company}، ${unsaved ? UNSAVED : words}`} onPress={() => { setUndo(null); setAt({ co: x.company_id, area: null }); }}><Said strong={unsaved ? UNSAVED : null} rest={unsaved ? "" : words} color={c.warn} /></Row>;
                  })}
                </Rows>
              )}
          </View>
        </>
      )}
      <Section title="رسالة التذكير بالاستلام" first={gone} />
      <Row testID="pickup-template" icon="wa" title={prefs.pickupReminderTemplate ? "رسالتك" : "الرسالة الافتراضية"} label={`رسالة التذكير بالاستلام، ${changedText ? UNSAVED + "، " : ""}${message}`} onPress={() => setWriting({})}>
        {changedText && <L size={14} weight={700} color={c.warn}>{UNSAVED}</L>}
        <L size={14} color={c.muted} numberOfLines={2}>{message}</L>
      </Row>
      {!!areas.length && <L color={c.muted} style={{ marginTop: 16 }}>أجرتك جزء من أجرة الشحن، فتبقى معك مما تدفعه الشركة. والشركة المربوطة بكل محافظة تحددها الإدارة.</L>}

      {(!!editing || !!co || !!writing) && (
        <Above>
          {editing && days.data && (
            <DaysWindow key={editing.area_id} place={placeOf(editing, areas)} company={editing.company} area={editing} value={valueOf(editing)} defaults={days.data.defaults} issue={issueOf(editing)} changed={editing.area_id in edits} asked={!!day?.asked} readonly={readonly} stacked={letters >= 1.25}
              onChange={(v) => setDays(editing, v)} onSave={async () => { await saveDays([editing]); onNotice?.(`حُفظت مواعيد ${placeOf(editing, areas)}، وأُعيد ترتيب طرودها`); }} onClose={() => setDay(null)} />
          )}
          {co && at && (
            <FeesPage key={at.co} co={co} draft={drafts[keyOf(co.company_id, null)]} onDraft={(rows) => setDraft(co.company_id, null, rows)} waiting={(id) => keyOf(co.company_id, id) in drafts} readonly={readonly} asked={at.asked && !at.area}
              onSave={async (tiers) => { await saveFees(co.company_id, null, tiers); onNotice?.("حُفظت الرسوم. تسري على الطلبات الجديدة"); }}
              onArea={(a) => { setUndo(null); setAt({ co: co.company_id, area: a.area_id }); }} undo={undo?.co === co.company_id ? undo : null} onUndone={() => setUndo(null)} onWait={wait} onClose={() => { setAt(null); setUndo(null); }} />
          )}
          {co && area && (
            <FeesPage key={at?.co + ":" + area.area_id} co={co} area={area} draft={drafts[keyOf(co.company_id, area.area_id)]} onDraft={(rows) => setDraft(co.company_id, area.area_id, rows)} readonly={readonly} asked={at?.asked}
              onSave={async (tiers) => { await saveFees(co.company_id, area.area_id, tiers); onNotice?.(`حُفظ استثناء ${placeOf(area, placesOf(co))}. يسري على الطلبات الجديدة`); }}
              onRemove={async () => {
                const was = co.exceptions.find((e) => e.area_id === area.area_id)?.tiers ?? [], place = placeOf(area, placesOf(co));
                await saveFees(co.company_id, area.area_id, []);
                setUndo({ co: co.company_id, place, back: () => saveFees(co.company_id, area.area_id, was) });
              }} onWait={wait} onClose={() => setAt((was) => (was ? { co: was.co, area: null } : null))} />
          )}
          {writing && (
            <MessageWindow text={message} fallback={fallback} issue={wrong} changed={changedText} asked={!!writing.asked} sample={sample} onText={setText}
              onSave={async () => { await saveText(); onNotice?.("حُفظت رسالة التذكير"); }} onClose={() => setWriting(null)} />
          )}
        </Above>
      )}
    </View>
  );
}

/** What is wrong with the message as he wrote it. */
function textIssue(text: string): string | null {
  const unknown = unknownPlaceholders(templateForStorage(text));
  return !text.trim() ? "اكتب نص الرسالة" : unknown.length ? `لا نعرف ${unknown.join("، ")}. استخدم الأزرار أدناه` : null;
}

function Failed({ say, onRetry, testID }: { say: string; onRetry: () => void; testID: string }) {
  const c = useLeaf();
  return <Note testID={testID} alert tone="bad" icon="unavailable" title="تعذّر الجلب" action={<LeafButton kind="second" size="small" ground={c.paper} icon="refresh" label="أعد المحاولة" onPress={onRetry} />}>{say}</Note>;
}
function Coming({ label, rows, testID }: { label: string; rows: number; testID: string }) {
  return (
    <SkeletonRegion label={label} testID={testID}>
      <View style={{ gap: 24, paddingVertical: 8 }}>
        {Array.from({ length: rows }, (_, i) => <View key={i} style={[row, { gap: 14 }]}><SkeletonBlock width={46} height={46} radius={16} /><View style={{ flex: 1, gap: 9, alignItems: "flex-end" }}><SkeletonBlock width={i % 2 ? "44%" : "52%"} height={16} /><SkeletonBlock width={i % 2 ? "76%" : "68%"} height={13} /></View></View>)}
      </View>
    </SkeletonRegion>
  );
}

/** What the customer pays for the shipping in each governorate, and what of it is his. The administration sets both. */
function Wages({ areas }: { areas: Area[] }) {
  const c = useLeaf(), letters = useLetters(), { width } = useWindowDimensions(), gutter = useGutter(), side = Math.round(76 * Math.min(1.5, letters)), none = "لم تُحدَّد";
  // Three columns only where the longest governorate stands whole in its own; otherwise what is paid goes under the name.
  const under = Math.min(width, 760) - gutter * 2 - 36 - side * 2 - 24 < 76 * letters;
  const cell = (words: string, strong: boolean) => <L size={words === none ? 13 : strong ? 16 : 14} weight={words === none ? 400 : strong ? 700 : 400} color={words === none || !strong ? c.muted : c.text} style={{ width: side }}>{words}</L>;
  return (
    <Ground style={{ paddingVertical: 12, paddingHorizontal: 18, gap: 12 }}>
      {!under && <View style={[row, { gap: 12, alignItems: "flex-end" }]} accessible={false} importantForAccessibility="no-hide-descendants">
        <L size={14} color={c.muted} style={{ flex: 1 }}>المحافظة</L>{cell("يدفع الزبون", false)}{cell("منها لك", false)}
      </View>}
      {areas.map((a) => {
        const name = placeOf(a, areas), pays = a.delivery_fee == null ? none : money(Number(a.delivery_fee) + Number(a.officer_fee ?? 0), "").trim(), mine = a.officer_fee == null || Number(a.officer_fee) === 0 ? none : money(Number(a.officer_fee), "").trim();
        return (
          <View key={a.area_id} testID={"shipping-area-terms-" + a.area_id} accessible accessibilityLabel={`${name}، يدفع الزبون ${pays}، منها لك ${mine}`} style={under ? undefined : [row, { gap: 12 }]}>
            <L weight={700} style={under ? undefined : { flex: 1, minWidth: 0 }}>{name}</L>
            {under ? <Facts items={[{ label: "يدفع الزبون", value: pays, words: pays === none }, { label: "منها لك", value: mine, words: mine === none }]} /> : <>{cell(pays, true)}{cell(mine, true)}</>}
          </View>
        );
      })}
    </Ground>
  );
}

function DaysWindow({ place, company, area, value, defaults, issue, changed, asked: told, readonly, stacked, onChange, onSave, onClose }: {
  place: string; company?: string | null; area: Area; value: Days; defaults: Settings["defaults"]; issue: string | null; changed: boolean; asked: boolean; readonly: boolean; stacked: boolean;
  onChange: (value: Days) => void; onSave: () => Promise<unknown>; onClose: () => void;
}) {
  const c = useLeaf(), save = useSave(), closeRef = useRef<(() => void) | null>(null), [asked, setAsked] = useState(told);
  const p = parseDays(value.p), r = parseDays(value.r), typed = !Number.isNaN(p) && !Number.isNaN(r), say = issue && (typed || asked) ? issue : null;
  const left = readonly ? OFFLINE : issue ? "صحّح الأيام أولاً" : !changed ? "لم تغيّر شيئاً" : null;
  const change = (v: Days) => { save.clear(); setAsked(false); onChange(v); };
  useEffect(() => { if (save.done) closeRef.current?.(); }, [save.done]);
  const send = () => { if (save.busy) return; if (left) { setAsked(true); buzz("error"); AccessibilityInfo.announceForAccessibility?.(issue ?? left); return; } void save.run(onSave); };
  const line = (title: string, name: string, key: keyof Days, n: number) => (
    <View style={[stacked ? null : row, { gap: 12, paddingHorizontal: 14, paddingVertical: 9, justifyContent: "space-between" }]}>
      <View style={{ flex: stacked ? undefined : 1, minWidth: 0 }}><L weight={700}>{title}</L><L size={14} color={c.muted}>{Number.isNaN(n) ? "من تسليم الشركة" : countAr(n, DAYS) + " من تسليم الشركة"}</L></View>
      <DayStep testID={`${key === "p" ? "pickup" : "return"}-days-${area.area_id}`} label={name} value={value[key]} wrong={!!say && (Number.isNaN(n) || typed)} held={save.busy} onChange={(text) => change({ ...value, [key]: text })} />
    </View>
  );
  return (
    <ShippingWindow title={"مواعيد " + place} detail={company ? "مع " + company : undefined} testID="shipping-days" closeRef={closeRef} closeDisabled={save.busy} onClose={onClose}
      footer={<SaveFoot save={save} testID="shipping-days-save" label="احفظ المواعيد" waiting="تُحفظ المواعيد" left={left} asked={asked} onPress={send} />}>
      <View style={{ gap: 12 }}>
        <Ground style={{ paddingVertical: 5 }}>{line("ذكّر الزبون بعد", "أيام الاستلام", "p", p)}{line("استردّ الطرد بعد", "أيام الاسترداد", "r", r)}</Ground>
        {say ? <Note alert tone="bad" icon="unavailable" title={say} /> : <L color={c.muted}>يصير الطرد «وصل» وحده عند موعد الاستلام، ويظهر في «عليك» لتذكّر زبونه.</L>}
        {(p !== defaults.pickup_days || r !== defaults.return_days) && <LeafButton kind="text" size="small" icon="undo" testID="shipping-days-default" label={`أعد الافتراضي: ${defaults.pickup_days} و${countAr(defaults.return_days, DAYS)}`} disabled={save.busy} onPress={() => { buzz("select"); change({ p: String(defaults.pickup_days), r: String(defaults.return_days) }); }} style={{ alignSelf: "flex-end" }} />}
        <SaveNote save={save} />
      </View>
    </ShippingWindow>
  );
}
/** A number of days: one more, one less, or typed. */
function DayStep({ label, value, wrong, held, onChange, testID }: { label: string; value: string; wrong: boolean; held: boolean; onChange: (value: string) => void; testID: string }) {
  const c = useLeaf(), { font } = useUITheme(), letters = useLetters(), n = parseDays(value), [on, setOn] = useState(false);
  const step = (by: number) => { buzz("select"); onChange(String(Math.max(1, Math.min(120, (Number.isNaN(n) ? 0 : n) + by)))); };
  const side = (icon: "plus" | "minus", by: number, locked: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}، ${by > 0 ? "أكثر" : "أقل"}`} accessibilityState={{ disabled: locked }} disabled={locked} onPress={() => step(by)} testID={`${testID}-${icon}`} style={({ pressed }) => ({ width: 48, height: 52, alignItems: "center", justifyContent: "center", opacity: locked ? 0.35 : pressed ? 0.6 : 1 })}><LeafIcon name={icon} size={20} /></Pressable>
  );
  return (
    <View style={[row, { height: 52, backgroundColor: c.tint, alignSelf: "flex-end" }, leaf("key")]}>
      {side("minus", -1, held || (!Number.isNaN(n) && n <= 1))}
      <View style={{ width: 46 + 8 * letters, height: 42, borderRadius: 14, backgroundColor: c.paper, borderWidth: 1.5, borderColor: wrong ? c.red : on ? c.action : c.paper, justifyContent: "center" }}>
        <TextInput testID={testID} accessibilityLabel={label} value={value} onChangeText={onChange} editable={!held} keyboardType="number-pad" inputMode="numeric" maxLength={3} selectTextOnFocus selectionColor={c.action} onFocus={() => setOn(true)} onBlur={() => setOn(false)} maxFontSizeMultiplier={1.2}
          style={{ padding: 0, height: 38, textAlign: "center", color: c.text, fontSize: 17 * Math.min(1.3, letters), fontFamily: font.bold, fontWeight: "normal", ...({ outlineStyle: "none" } as object) }} />
      </View>
      {side("plus", 1, held || n >= 120)}
    </View>
  );
}

function MessageWindow({ text, fallback, issue, changed, asked: told, sample, onText, onSave, onClose }: {
  text: string; fallback: string; issue: string | null; changed: boolean; asked: boolean; sample: Sample; onText: (text: string) => void; onSave: () => Promise<unknown>; onClose: () => void;
}) {
  const c = useLeaf(), big = useBig(), save = useSave(), closeRef = useRef<(() => void) | null>(null), [asked, setAsked] = useState(told), [spot, setSpot] = useState<{ start: number; end: number } | null>(null);
  const left = issue ? (text.trim() ? "صحّح الاسم الذي لا نعرفه" : issue) : !changed ? "لم تغيّر شيئاً" : null, room = 600 - text.length;
  const write = (next: string) => { save.clear(); setAsked(false); onText(next); };
  useEffect(() => { if (save.done) closeRef.current?.(); }, [save.done]);
  const send = () => { if (save.busy) return; if (left) { setAsked(true); buzz("error"); AccessibilityInfo.announceForAccessibility?.(issue ?? left); return; } void save.run(onSave); };
  // Where he was writing, or at the end; never glued to the word before it.
  const add = (label: string) => {
    const from = spot?.start ?? text.length, to = spot?.end ?? text.length, before = text.slice(0, from), word = (before && !/\s$/.test(before) ? " " : "") + `{${label}}`;
    if (before.length + word.length + text.length - to > 600) { buzz("error"); return; }
    buzz("select"); write(before + word + text.slice(to)); setSpot({ start: from + word.length, end: from + word.length });
  };
  return (
    <ShippingWindow title="رسالة التذكير بالاستلام" detail="تفتحها في واتساب، ولا تُرسل وحدها" testID="shipping-message" closeRef={closeRef} closeDisabled={save.busy} onClose={onClose}
      footer={<SaveFoot save={save} testID="template-save" label="احفظ الرسالة" waiting="تُحفظ الرسالة" left={left} asked={asked} onPress={send} />}>
      <View style={{ gap: 14 }}>
        <Field multiline testID="template-text" label="نص الرسالة" name="نص رسالة تذكير الاستلام" value={text} maxLength={600} editable={!save.busy} onChangeText={write} onSelectionChange={(e) => setSpot(e.nativeEvent.selection)} error={issue ?? undefined} help={room <= 60 ? `بقي لك ${room} من 600 حرف` : undefined} />
        <View style={{ gap: 6 }}>
          <L size={14} color={c.muted}>أضف إلى النص</L>
          <View style={[row, { gap: 8, flexWrap: "wrap" }]}>{reminderPlaceholders.map(([key, label]) => <Chip key={key} label={label} name={"إدراج " + label} disabled={save.busy} onPress={() => add(label)} />)}</View>
        </View>
        {!issue && (
          <View style={{ gap: 6 }}>
            <L weight={700}>كما تصل الزبون</L>
            <Ground style={{ paddingHorizontal: 16, paddingVertical: big ? 14 : 12 }}><L testID="template-preview">{renderTemplate(templateForStorage(text), sample)}</L></Ground>
          </View>
        )}
        {text.trim() !== fallback && <LeafButton kind="text" size="small" icon="undo" testID="template-reset" label="أعد الرسالة الافتراضية" disabled={save.busy} onPress={() => { buzz("select"); setSpot(null); write(fallback); }} style={{ alignSelf: "flex-end" }} />}
        <SaveNote save={save} />
      </View>
    </ShippingWindow>
  );
}
