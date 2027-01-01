// «ماذا حدث؟»: what kept an order from being delivered. He chooses what happened, sees what follows from it, and only then it is recorded. A
// delivery is recorded from the customer's own face of the order, never from here.
import React, { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { Field, L, LeafButton, Note, Row, Rows, useLeaf } from "@naturecare/ui";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { orderActionAllowed, statusActions, statusNoteRequired } from "../domain/model";
import { addressClosedAttempt, customerReadsNote, followupsByOrder, validateCall } from "../domain/operations34";
import { reminderMoment, results, type Reminder, type ResultKey } from "../domain/order-windows";
import { sayTime } from "../domain/pick-time";
import type { Order, Snapshot, Status } from "../domain/types";
import { messageFor, messageProblem, readyMessage } from "../domain/whatsapp";
import { PublicNoteField } from "./PublicNote";
import { Sheet } from "./Sheet";
import { Choices, Foot, Part, ReadOnly, Said, TimePicker, useSpots, who } from "./WindowParts";

/** An attempt at a closed address is saved as no_answer with its own result, and the note she reads may go with it. */
export type AttemptExtra = { result: "address_closed"; publicNote?: string };
/** `message` after the result: a text opens WhatsApp with it, null only records, and nothing said offers it in its own window. */
export type SaveStatus = (status: Status, note: string, reminder?: Reminder, attempt?: AttemptExtra, message?: string | null) => void;
const CANCELS = ["طلب الزبون الإلغاء", "طلب مكرّر", "رفض استلام الطلب"];
const keyOf = (status?: Status) => (status && status in results ? (status as ResultKey) : null);

export function StatusForm({ order, onSave, busy, readonly, initial, onNote, onClose, closeRef, snapshot, customerReply, arrival }: {
  order: Order; onSave: SaveStatus; /** Something is being saved. */ busy: boolean; readonly?: boolean; /** What was already chosen where he came from. */ initial?: Status;
  onNote?: () => void; onClose: () => void; closeRef: React.MutableRefObject<(() => void) | null>; snapshot: Snapshot; customerReply?: OrderReply; /** A fast order: he came in time and nobody answered. It is kept for the office, and the order stays his. */ arrival?: { can: boolean; title: string; note: string; busy: boolean; error: string; onPress: () => void };
}) {
  const c = useLeaf(), spots = useSpots(), [chosen, setChosen] = useState<ResultKey | null>(() => keyOf(initial)), [note, setNote] = useState(order.captain_note || ""), [reason, setReason] = useState("");
  const [publicNote, setPublicNote] = useState(order.public_note || ""), [error, setError] = useState(""), [sent, setSent] = useState("");
  const [remind, setRemind] = useState("0"), [custom, setCustom] = useState<Date | null>(null), [now, setNow] = useState(() => Date.now());
  const it = chosen && results[chosen], kind = it && chosen !== "address_closed" ? messageFor(it.status) : null, calls = !!it && !!messageFor(it.status) && !!snapshot.operations && order.fulfillment_type !== "shipping";
  const [ready] = useState(() => ({ captain: snapshot.captain.name, country: snapshot.settings.phone_country || "", settings: snapshot.operations?.settings })), [words, setWords] = useState<Partial<Record<ResultKey, string>>>({}), [writing, setWriting] = useState(false);
  const made = kind ? readyMessage(order, kind, ready) : null, text = made && chosen ? words[chosen] ?? made.text : "", stops = made ? messageProblem(text, made.number) : "";
  const blocked = !!customerReply && (customerReply.review || customerReply.approval === "unknown" || customerReply.approval === "dispute"), readsNote = customerReadsNote(order);
  const can = (status: Status) => statusActions.includes(status) && orderActionAllowed(order, status), locked = busy || !!readonly;
  const existing = useMemo(() => followupsByOrder(snapshot.operations?.followups).get(order.id)?.call, [order.id, snapshot.operations?.followups]);
  // A delay is counted from the moment of the save: the time under the choices walks with the clock until then.
  useEffect(() => { if (!calls) return; const clock = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(clock); }, [calls]);
  const cancelling = chosen === "cancelled", required = !!it && statusNoteRequired(it.status), value = cancelling ? reason : note;
  const reminder: Reminder | undefined = !calls || remind === "0" ? undefined : remind === "custom" ? custom?.toISOString() : Number(remind), at = reminder === undefined ? null : reminderMoment(reminder, now), late = remind === "custom" ? validateCall(custom, now) : "";
  const need = required && !value.trim() ? { at: "note", say: cancelling ? "اختر سبباً أو اكتبه" : "اكتب السبب ليعرفه من يراجع الطلب" } : late ? { at: "remind", say: late }
    : chosen === "address_closed" && readsNote && publicNote.trim().length > 200 ? { at: "public", say: "ملاحظة الزبون 200 حرف على الأكثر" } : null;
  const choose = (key: ResultKey | null) => { setChosen(key); setRemind("0"); setError(""); setWriting(false); spots.scroll.current?.scrollTo({ y: 0, animated: false }); };
  const go = (key: string, message?: string | null) => {
    if (!it || locked) return;
    if (need) { setError(need.say); spots.lead(need.at, need.say); return; }
    setSent(key);
    onSave(it.status, value, reminder, chosen === "address_closed" ? addressClosedAttempt(order, publicNote) : undefined, message);
  };
  const row = (key: ResultKey) => can(results[key].status) && !(key === "address_closed" && order.fulfillment_type === "shipping") &&
    <Row key={key} testID={"status-choice-" + key} icon={results[key].icon} tone={key === "cancelled" ? "bad" : "warn"} title={results[key].title} note={results[key].note} disabled={locked} onPress={() => choose(key)} />;
  const foot = !it ? <LeafButton kind="second" label="رجوع دون تغيير" disabled={busy} onPress={() => closeRef.current?.()} testID="status-back" />
    : kind && !stops ? <>
      <LeafButton testID="status-submit" icon="wa" label="سجّل وافتح واتساب" busy={busy && sent === "wa"} disabled={locked} onPress={() => go("wa", text)} />
      <LeafButton testID="status-only" kind="second" label="سجّل فقط" busy={busy && sent === "only"} disabled={locked} onPress={() => go("only", null)} />
    </> : <LeafButton testID="status-submit" icon={it.status === "cancelled" ? "xc" : "check"} label={cancelling ? "راجع الإلغاء" : "سجّل الحالة"} soft={!!need} busy={busy} disabled={locked} onPress={() => go("one", kind ? null : undefined)} />;
  return (
    <Sheet title="ماذا حدث؟" detail={who(order)} scrollRef={spots.scroll} closeDisabled={busy} closeRef={closeRef} onClose={onClose} footer={<Foot>{foot}</Foot>}>
      {readonly && <ReadOnly>بلا اتصال: ما يغيّر الطلب ينتظر عودته.</ReadOnly>}
      {!it && <L color={c.muted}>لا يتغيّر شيء قبل أن تختار ثم تحفظ. التسليم يتم من «عند الزبون» فقط.</L>}
      {!it && blocked && <Note icon="info" tone="bad" title="التوصيل والتحصيل متوقفان">ينتظر الطلب مراجعته مع الزبون. تستطيع تسجيل ما حدث.</Note>}
      {!it && arrival && <View style={{ marginBottom: 6 }}>
        <Rows><Row testID="fast-arrived" icon={arrival.can ? "pin" : "checkc"} tone={arrival.can ? undefined : "good"} title={arrival.title} note={arrival.busy ? "يُسجَّل الآن" : arrival.note} chevron={false} disabled={locked || arrival.busy} onPress={arrival.can ? arrival.onPress : undefined} /></Rows>
        {!!arrival.error && <Note icon="info" tone="bad" alert title="لم يُسجَّل شيء">{arrival.error}</Note>}
      </View>}
      {!it ? <Rows label="ماذا حدث؟">
        {row("no_answer")}{row("address_closed")}{row("closed")}{row("other")}
        {order.status !== "in_delivery" && can("in_delivery") && !blocked && <Row testID="status-choice-in_delivery" icon="motorcycle" tone="good" title="ابدأ توصيله الآن" disabled={locked} onPress={() => onSave("in_delivery", note)} />}
        {!!onNote && <Row testID="status-note" icon="note" title="ملاحظتي ووقتي" note="لا يغيّر حالة الطلب" disabled={locked} onPress={onNote} />}
        {row("cancelled")}
      </Rows> : <>
        <Row testID="status-chosen" icon={it.icon} tone={cancelling ? "bad" : "warn"} title={it.title} note={it.note} end={<LeafButton testID="status-change" kind="text" size="small" label="غيّر" name="غيّر ما حدث" disabled={locked} onPress={() => choose(null)} />} />
        {calls && <Part title="ذكّرني بالاتصال" onLayout={spots.spot("remind")}>
          <Choices label="ذكّرني بالاتصال" value={remind} disabled={locked} onChange={(key) => { setNow(Date.now()); setRemind(key); setError(""); if (key === "custom" && !custom) setCustom(new Date(Date.now() + 3600_000)); }}
            items={[["0", existing ? "أبقِ تذكيرك" : "بلا تذكير"], ["15", "بعد 15 دقيقة"], ["30", "بعد 30 دقيقة"], ["60", "بعد ساعة"], ["custom", "وقت محدد"]].map(([key, label]) => ({ key, label, testID: "status-reminder-" + key }))} />
          {remind === "custom" && custom && <TimePicker label="موعد التذكير" days={7} value={custom} onChange={(d) => { setNow(Date.now()); setCustom(d); }} />}
          {at ? <Said word="نذكّرك" at={at} now={now} testID="status-remind-at" /> : !!existing && <L color={c.muted} style={{ marginTop: 10 }}>{`تذكيرك ${sayTime(existing.due_at, now)}`}</L>}
        </Part>}
        {chosen === "address_closed" && readsNote && <View onLayout={spots.spot("public")}><PublicNoteField value={publicNote} disabled={locked} help="تظهر للزبون. ملاحظتك الخاصة لا يراها." onChange={(v) => { setPublicNote(v); setError(""); }} /></View>}
        {!!made && !writing && <Note testID="status-message" icon="wa" title="رسالة جاهزة للزبون" action={<LeafButton kind="text" size="small" icon="edit" label="عدّلها" disabled={locked} onPress={() => setWriting(true)} testID="status-message-edit" />}>
          <L size={14} color={stops ? c.red : c.muted}>{stops || text.replace(/\s+/g, " ")}</L></Note>}
        {!!made && writing && <Field label="رسالة واتساب لهذه المرة" multiline numberOfLines={8} maxLength={1000} value={text} editable={!locked} error={stops || undefined} onChangeText={(v) => setWords({ ...words, [chosen!]: v })} testID="status-message-text" />}
        {cancelling && <Part title="سبب الإلغاء، مطلوب"><Choices role="button" label="سبب الإلغاء" value={reason} disabled={locked} items={CANCELS.map((label) => ({ key: label, label }))} onChange={(key) => { setReason(key); setError(""); }} /></Part>}
        <View onLayout={spots.spot("note")}><Field label={cancelling ? "أو اكتب السبب" : required ? "ما السبب؟ مطلوب" : "ملاحظة لك وللإدارة"} accessibilityLabel={cancelling ? "سبب الإلغاء" : "ملاحظة الحالة"} multiline value={value} editable={!locked}
          placeholder={required && !cancelling ? "مثلاً: طلب التوصيل بعد الخامسة" : undefined} error={error && need?.at === "note" ? error : undefined} onChangeText={(v) => { if (cancelling) setReason(v); else setNote(v); setError(""); }} testID="status-note-field" /></View>
      </>}
    </Sheet>
  );
}
