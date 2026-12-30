// His own note on an order and the time he means to be there: before he starts it, or later from its card. What he wrote and did not save
// waits fifteen minutes for him.
import React, { useState } from "react";
import { View } from "react-native";
import { Field, L, LeafButton, Note, useLeaf } from "@naturecare/ui";
import { damascus, fromDamascus } from "../domain/operations34";
import { planDraftKey } from "../domain/plan-draft";
import type { Order } from "../domain/types";
import { Sheet } from "./Sheet";
import { Choices, Foot, Part, SaveButton, Said, TimePicker, useSave, who } from "./WindowParts";

const HOUR = 3600_000;
/** The next moment at hour:minute in Damascus (today, or tomorrow when it already passed more than an hour ago). */
export function nextAt(hour24: number, minute: number, from = new Date()) {
  const p = damascus(from), today = fromDamascus(p.y, p.m, p.d, hour24, minute);
  return today.getTime() < from.getTime() - HOUR ? new Date(today.getTime() + 24 * HOUR) : today;
}
type PlanProps = {
  order: Order; /** Before the delivery starts. */ start: boolean; area?: string | null; recent: string[];
  keepNote: (o: Order, text: string) => void; readNote: (key: string) => string | undefined; draftError: boolean;
  onSave: (note: string, eta: string | null) => Promise<void>; onSkip?: () => void; onClose: () => void;
};
export function PlanSheet(props: PlanProps) {
  return <PlanEditor key={planDraftKey(props.order)} {...props} />;
}
type Mode = "none" | "30" | "60" | "120" | "custom";
const SOON: [Mode, string][] = [["none", "بلا وقت"], ["30", "بعد 30 دقيقة"], ["60", "بعد ساعة"], ["120", "بعد ساعتين"], ["custom", "وقت محدد"]];
function PlanEditor({ order, start, area, recent, onSave, onSkip, onClose, keepNote, readNote, draftError }: PlanProps) {
  const c = useLeaf(), save = useSave(), was = order.captain_note || "", [draft, setDraft] = useState(() => { const kept = readNote(planDraftKey(order)); return kept && kept !== was ? kept : ""; });
  const [note, setNote] = useState(draft || was), [opened] = useState(() => Date.now());
  const [mode, setMode] = useState<Mode>(order.captain_eta ? "custom" : "none"), [custom, setCustom] = useState(() => (order.captain_eta ? new Date(Math.round(Date.parse(order.captain_eta) / 300_000) * 300_000) : nextAt(damascus(opened + HOUR).h, 0, new Date(opened))));
  const write = (value: string) => { save.clear(); setNote(value); keepNote(order, value === was ? "" : value); };
  // What is shown counts from the moment the window opened; saving counts again from the moment of the save.
  const etaAt = (base: number) => {
    if (mode === "none") return null;
    if (mode === "custom") { const p = damascus(custom); return nextAt(p.h, p.min, new Date(base)).toISOString(); }
    return new Date(Math.ceil((base + Number(mode) * 60_000) / 300_000) * 300_000).toISOString();
  };
  const eta = etaAt(opened), any = !!note.trim() || !!eta, busy = !!save.run || !!save.done;
  const store = (text: string, at: string | null) => async () => { await onSave(text, at); keepNote(order, ""); setDraft(""); };
  const words = [...new Set([area, "بعد العصر", "اتصل قبل الوصول", ...recent].map((x) => x?.trim()).filter((x): x is string => !!x))].slice(0, 6);
  return (
    <Sheet title={start ? "قبل أن تنطلق" : "ملاحظتي ووقتي"} detail={who(order)} onClose={onClose} closeDisabled={!!save.run} footer={
      <Foot error={save.error}>
        <SaveButton save={save} id="save" testID="plan-save" icon={start ? "motorcycle" : "check"} label={start ? (any ? "ابدأ التوصيل ومعه ملاحظتي" : "ابدأ التوصيل") : "احفظ ملاحظتي ووقتي"} doneLabel={start ? "بدأ التوصيل" : "حُفظت"} act={async () => store(note.trim(), etaAt(Date.now()))()} />
        {start && onSkip && any ? <LeafButton testID="plan-skip" kind="text" label="ابدأ دون ملاحظة" disabled={busy} onPress={() => { keepNote(order, ""); onSkip(); }} />
          : !start && (was || order.captain_eta) ? <SaveButton save={save} id="clear" testID="plan-clear" kind="text" label="امسحهما" doneLabel="مُسحت" act={store("", null)} /> : null}
      </Foot>
    }>
      <View testID="plan-sheet" style={{ gap: 12 }}>
        <L color={c.muted}>تظهر على بطاقة الطلب، وتراها أنت والإدارة فقط.</L>
        {draftError && <Note icon="info" tone="bad" alert>تعذّر حفظ المسودة على هذا الهاتف. قد تفقد آخر ما كتبته إذا أغلقت النافذة.</Note>}
        {!!draft && <Note icon="replyHistory" testID="plan-draft" action={<LeafButton kind="text" size="small" label={was ? "أعد ملاحظتي المحفوظة" : "امسح المسودة"} disabled={busy} onPress={() => { setDraft(""); write(was); }} testID="plan-draft-drop" />}>أعدنا ما كتبته ولم تحفظه. راجعه قبل الحفظ.</Note>}
        <Field testID="plan-note" label="ملاحظتي" accessibilityLabel="ملاحظتك الخاصة" value={note} onChangeText={write} editable={!busy} maxLength={200} placeholder={`مثلاً: ${area?.trim() || "المزة"}، بعد العصر`} />
        <Choices role="button" label="كلمات جاهزة" value={note.trim()} disabled={busy} onChange={write} items={words.map((x) => ({ key: x, label: x }))} />
        <Part title="أصل إليه">
          <Choices label="أصل إليه" value={mode} disabled={busy} onChange={(key) => setMode(key as Mode)} items={SOON.map(([key, label]) => ({ key, label, testID: "plan-time-" + key }))} />
          {mode === "custom" && <TimePicker testID="plan-clock" label="وقت الوصول" value={nextAt(damascus(custom).h, damascus(custom).min, new Date(opened))} onChange={setCustom} />}
          {!!eta && <Said word="الوصول" at={new Date(eta)} testID="plan-at" />}
        </Part>
      </View>
    </Sheet>
  );
}
