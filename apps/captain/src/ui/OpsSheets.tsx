// The windows of what happens between him and the customer: a call to make later, an agreed date, how a follow-up ended, a message after no
// answer, a decision he asks of the administration, and what was changed on an order while he had it.
import React, { useEffect, useRef, useState } from "react";
import { Linking, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { Field, L, LeafButton, Note, Quantity, Row, Rows, Section, useLeaf } from "@naturecare/ui";
import { countAr } from "../domain/arabic";
import { money } from "../domain/model";
import type { Order } from "../domain/types";
import {
  callChoices, clock, dayLabel, decisionReasons, fieldLabels, postponeChoices, postponeReasons, reminderChoices, validateCall,
  type CaptainSettings, type Decision, type DecisionReason, type Followup, type PostponeReason,
} from "../domain/operations34";
import { actorOf, offHours, postponeNeeds, revisionFacts } from "../domain/order-windows";
import { sayTime, windowSay } from "../domain/pick-time";
import { ago } from "../domain/stand";
import { messageProblem, readyMessage, waLink, type MessageKind } from "../domain/whatsapp";
import { api } from "../services/api";
import { ListLoading } from "./Loading";
import { Sheet } from "./Sheet";
import { Choices, Foot, Part, SaveButton, Said, TimePicker, afterDone, useSave, useSpots, who } from "./WindowParts";

const HOURS = { one: "ساعة واحدة", two: "ساعتان", few: "ساعات", many: "ساعة" };
const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const Quiet = ({ children }: { children: string }) => { const c = useLeaf(); return <L color={c.muted}>{children}</L>; };

// ───────── «ذكّرني أن أتصل» ─────────
export function CallReminderSheet({ order, current, onClose, onSaved }: {
  order: Order; current?: Followup; onClose: () => void; onSaved: (f: Followup | null) => void;
}) {
  const save = useSave(), request = useRef(randomUUID());
  // A reminder that is still ahead opens on its time; one that has rung is asked for anew.
  const [ahead] = useState(() => (current && Date.parse(current.due_at) > Date.now() ? new Date(current.due_at) : null));
  const [mode, setMode] = useState<"15" | "30" | "60" | "custom">(ahead ? "custom" : "30"), [custom, setCustom] = useState<Date | null>(ahead);
  const choices = callChoices(), at = mode === "custom" ? custom : choices.find((c) => c.key === mode)!.at, problem = validateCall(at);
  return (
    <Sheet title="ذكّرني أن أتصل" detail={who(order)} onClose={onClose} closeDisabled={!!save.run} footer={
      <Foot error={save.error}>
        <SaveButton save={save} id="save" testID="call-save" icon="bell" label={problem || (current ? "احفظ الموعد" : "ذكّرني")} soft={!!problem} doneLabel="سنذكّرك"
          act={async () => {
            try { const f = await api.setCallReminder(order.id, at!, request.current, current?.version); afterDone(() => onSaved(f)); }
            catch (e) { request.current = randomUUID(); throw e; }
          }} />
        {current && <SaveButton save={save} id="clear" testID="call-clear" kind="text" label="ألغِ التذكير" doneLabel="أُلغي التذكير" act={async () => { await api.cancelFollowup(current.id, current.version); afterDone(() => onSaved(null)); }} />}
      </Foot>
    }>
      <Quiet>يبقى الطلب في «للمتابعة»، ويصعد إلى أعلاها عند الموعد.</Quiet>
      <View>
        <Choices label="وقت الاتصال" value={mode} items={[...choices.map((c) => ({ key: c.key, label: c.label, testID: "call-" + c.key })), { key: "custom", label: "وقت محدد", testID: "call-custom" }]}
          onChange={(key) => { setMode(key as typeof mode); if (key === "custom" && !custom) setCustom(later(60)); }} />
        {mode === "custom" && custom && <TimePicker label="موعد الاتصال" days={7} value={custom} onChange={setCustom} />}
        {at && !problem && <Said word="نذكّرك" at={at} testID="call-said" />}
      </View>
    </Sheet>
  );
}

// ───────── «أجّل لموعد متفق عليه» ─────────
export function PostponeSheet({ order, current, settings, onClose, onSaved, onResume }: {
  order: Order; current?: Followup; settings: CaptainSettings; onClose: () => void; onSaved: (f: Followup) => void; onResume?: () => void;
}) {
  const save = useSave(), spots = useSpots(), request = useRef(randomUUID()), [opened] = useState(() => Date.now()), quick = postponeChoices(opened, settings);
  const [reason, setReason] = useState<PostponeReason | null>(current?.reason || null), [note, setNote] = useState(current?.note || ""), [shared, setShared] = useState(current?.shared_note || "");
  const [slot, setSlot] = useState<string>(current ? "keep" : ""), [from, setFrom] = useState<Date | null>(current?.deliver_from ? new Date(current.deliver_from) : null);
  const [length, setLength] = useState(current?.deliver_from && current.deliver_to ? Math.max(1, Math.round((Date.parse(current.deliver_to) - Date.parse(current.deliver_from)) / 3600_000)) : 2);
  const [remindKey, setRemindKey] = useState<string>(current ? "custom" : "hour"), [remindCustom, setRemindCustom] = useState<Date | null>(current ? new Date(current.due_at) : null);
  const [confirmed, setConfirmed] = useState(!!current?.confirmed);
  const to = from ? new Date(from.getTime() + length * 3600_000) : null, reminders = reminderChoices(from ?? new Date(opened + 3 * 86_400_000));
  const remind = !from ? null : remindKey === "custom" ? remindCustom : reminders.find((r) => r.key === remindKey && r.valid)?.at || null;
  const need = postponeNeeds({ reason, note, from, to, remind }), outside = !!remind && offHours(remind, settings), marketer = order.order_source !== "captain_sale", before = current?.postpone_count ?? 0;
  return (
    <Sheet title="أجّل لموعد متفق عليه" detail={who(order)} onClose={onClose} closeDisabled={!!save.run} scrollRef={spots.scroll} footer={
      <Foot error={save.error}>
        <SaveButton save={save} id="save" testID="postpone-save" icon={need ? undefined : "calendar"} label={need?.say ?? "أجّل الطلب"} soft={!!need} onMissing={() => need && spots.lead(need.at, need.say)} doneLabel="أُجّل الطلب"
          act={async () => {
            try {
              const f = await api.postponeOrder({ order: order.id, reason: reason!, note, shared, from: from!, to: to!, remind: remind!, confirmed, request: request.current, version: current?.version });
              afterDone(() => onSaved(f));
            } catch (e) { request.current = randomUUID(); throw e; }
          }} />
        {current && onResume && <LeafButton kind="text" label="استأنف التوصيل الآن" disabled={!!save.run || !!save.done} onPress={onResume} testID="postpone-resume" />}
      </Foot>
    }>
      <Part title="السبب" onLayout={spots.spot("reason")}>
        <Choices label="السبب" value={reason} onChange={(key) => setReason(key as PostponeReason)} items={postponeReasons.map(([key, label]) => ({ key, label, testID: "reason-" + key }))} />
      </Part>
      <Part title="متى التوصيل؟" onLayout={spots.spot("slot")}>
        <Choices label="متى التوصيل؟" value={slot} items={[
          current?.deliver_from ? { key: "keep", label: "الموعد الحالي", testID: "slot-keep" } : null,
          ...quick.filter((q) => q.valid).map((q) => ({ key: q.key, label: q.label, testID: "slot-" + q.key })), { key: "custom", label: "موعد آخر", testID: "slot-custom" },
        ]} onChange={(key) => {
          setSlot(key);
          const q = quick.find((x) => x.key === key);
          if (q) { setFrom(q.from); setLength(Math.max(1, Math.round((q.to.getTime() - q.from.getTime()) / 3600_000))); }
          else if (key === "keep") setFrom(new Date(current!.deliver_from!));
          else if (!from) setFrom(new Date(Math.ceil((Date.now() + 86400_000) / 900_000) * 900_000));
        }} />
        {slot === "custom" && from && <TimePicker label="بداية فترة التوصيل" days={7} far={60} value={from} onChange={setFrom} />}
      </Part>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 4 }}>
        <View style={{ flex: 1, minWidth: 0 }}><L weight={700}>مدة الفترة</L><Small>{countAr(length, HOURS)}</Small></View>
        <Quantity label="مدة الفترة بالساعات" value={length} min={1} max={4} onChange={setLength} />
      </View>
      <Rows ground><Row title="الموعد مؤكد مع الزبون" note={confirmed ? undefined : "يظهر «موعد مقترح» حتى تنسّقه"} mark="switch" on={confirmed} onPress={() => setConfirmed(!confirmed)} testID="postpone-confirmed" /></Rows>
      <Part title="ذكّرني أن أتصل قبله" onLayout={spots.spot("remind")}>
        <Choices label="ذكّرني أن أتصل قبله" value={remindKey} items={[
          ...reminders.map((r) => ({ key: r.key, label: r.key === "hour" ? "بساعة" : "بيوم", disabled: !!from && !r.valid, hint: from && !r.valid ? "فات وقته" : undefined, testID: "remind-" + r.key })), { key: "custom", label: "وقت آخر", testID: "remind-custom" },
        ]} onChange={(key) => { setRemindKey(key); if (key === "custom" && !remindCustom) setRemindCustom(new Date((from?.getTime() ?? Date.now() + 86400_000) - 2 * 3600_000)); }} />
        {remindKey === "custom" && remindCustom && <TimePicker label="موعد التذكير" days={7} far={60} value={remindCustom} onChange={setRemindCustom} />}
      </Part>
      <View onLayout={spots.spot("note")}><Field label={reason === "other" ? "اكتب السبب" : "ملاحظة لك وللإدارة"} accessibilityLabel="ملاحظة داخلية للتأجيل" value={note} onChangeText={setNote} maxLength={500} testID="postpone-note" /></View>
      {marketer && <Field label="ملاحظة تراها المسوّقة" accessibilityLabel="ملاحظة للمسوّقة" placeholder="اختياري، مثلاً: الزبون مسافر حتى السبت" value={shared} onChangeText={setShared} maxLength={500} testID="postpone-shared" />}
      {from && to && !need && remind && <Note icon="calendar" tone={outside ? "warn" : "good"} title={`التوصيل ${windowSay(from, to)}`} testID="postpone-said">{`ونذكّرك بالاتصال ${sayTime(remind)}${outside ? "، وهو خارج ساعات عملك، ويصلك في وقته كما اخترت" : ""}.`}</Note>}
      {before >= 2 && <Note icon="info">{`أُجّل هذا الطلب ${countAr(before, { one: "مرة", two: "مرتين", few: "مرات", many: "مرة" })} من قبل. تكرار التأجيل يصل إلى الإدارة لتراجعه.`}</Note>}
    </Sheet>
  );
}
function Small({ children }: { children: string }) { const c = useLeaf(); return <L size={13} color={c.muted}>{children}</L>; }

// ───────── «نتيجة المتابعة» ─────────
export type Outcome = "agreed" | "no_answer" | "call_again" | "cancel_requested";
export function OutcomeSheet({ order, followup, initial = null, onClose, onSaved, onResume }: {
  order: Order; followup: Followup; /** What he said already, coming back from the call. */ initial?: Outcome | null; onClose: () => void; onSaved: (f: Followup, outcome?: Outcome) => void; onResume: () => void;
}) {
  const save = useSave(), spots = useSpots(), [outcome, setOutcome] = useState(initial), [mode, setMode] = useState("60"), [next, setNext] = useState(() => later(60)), [note, setNote] = useState("");
  const again = outcome === "no_answer" || outcome === "call_again", dated = followup.kind === "postpone" && !!followup.deliver_from, moment = mode === "custom" ? next : later(Number(mode)), problem = again ? validateCall(moment) : "";
  // The answer closes the reminder or confirms the time, and nothing else: the order itself goes back to the round when he starts it.
  const [opened] = useState(() => Date.now()), agreed = !dated ? { title: "اتفقنا على التسليم", note: order.status === "in_delivery" ? "ينتهي التذكير، والطلب في جولتك" : "ينتهي التذكير، وتعيده إلى الجولة بعدها" }
    : { title: "اتفقنا على الموعد", note: Date.parse(followup.deliver_from!) > opened ? `يبقى مؤجلاً حتى ${sayTime(followup.deliver_from!)}، ويصير مؤكداً` : "حان وقته. إن أراده الآن فاستأنف التوصيل" };
  const line = (key: Outcome, title: string, small: string) => <Row key={key} title={title} note={small} mark="radio" on={outcome === key} disabled={!!save.run} onPress={() => { save.clear(); setOutcome(key); }} testID={"outcome-" + key} />;
  return (
    <Sheet title="نتيجة المتابعة" detail={who(order)} onClose={onClose} closeDisabled={!!save.run} scrollRef={spots.scroll} footer={
      <Foot error={save.error}>
        <SaveButton save={save} id="save" testID="outcome-save" icon="check" label={problem || (outcome === "cancel_requested" ? "سجّل ثم راجع الإلغاء" : "احفظ النتيجة")} soft={!outcome || !!problem} onMissing={() => spots.lead("what", "اختر ما حدث")} doneLabel="حُفظت النتيجة"
          act={async () => { const f = await api.followupOutcome(followup.id, outcome!, note, again ? moment : null, followup.version); afterDone(() => onSaved(f, outcome!)); }} />
        <SaveButton save={save} id="snooze" testID="outcome-snooze" kind="text" label="ذكّرني بعد 15 دقيقة" doneLabel="سنذكّرك" act={async () => { const f = await api.snoozeFollowup(followup.id, 15); afterDone(() => onSaved(f)); }} />
        {followup.kind === "postpone" && <LeafButton kind="text" label="استأنف التوصيل الآن" disabled={!!save.run || !!save.done} onPress={onResume} testID="outcome-resume" />}
      </Foot>
    }>
      <Quiet>فتح الهاتف أو واتساب لا يسجّل نتيجة.</Quiet>
      <View onLayout={spots.spot("what")}><Rows ground role="radiogroup" label="ماذا حدث؟">
        {line("agreed", agreed.title, agreed.note)}
        {line("no_answer", "لم يرد", "نذكّرك مرة أخرى")}
        {line("call_again", "يحتاج اتصالاً آخر", "نذكّرك مرة أخرى")}
        {line("cancel_requested", "يريد الإلغاء", "تسجيل الرغبة لا يلغي الطلب. الإلغاء خطوة تالية بسبب")}
      </Rows></View>
      {again && <Part title="الاتصال التالي">
        <Choices label="الاتصال التالي" value={mode} items={[{ key: "15", label: "بعد 15 دقيقة", testID: "next-15" }, { key: "60", label: "بعد ساعة", testID: "next-60" }, { key: "custom", label: "وقت محدد", testID: "next-custom" }]} onChange={setMode} />
        {mode === "custom" && <TimePicker label="موعد الاتصال التالي" days={7} value={next} onChange={setNext} />}
        {!problem && <Said word="نذكّرك" at={moment} />}
      </Part>}
      {!!outcome && <Field label="ملاحظة لك وللإدارة" accessibilityLabel="ملاحظة النتيجة" value={note} onChangeText={setNote} maxLength={300} testID="outcome-note" />}
    </Sheet>
  );
}

// ───────── «رسالة واتساب» ─────────
export function WhatsAppSheet({ onRemind, order, kind, captain, country, settings, onClose, onCustomize }: {
  onRemind?: () => void;
  order: Order; kind: MessageKind; captain: string; country: string; settings: CaptainSettings; onClose: () => void; onCustomize: () => void;
}) {
  const save = useSave(), [ready] = useState(() => readyMessage(order, kind, { captain, country, settings })), [text, setText] = useState(ready.text), number = ready.number, problem = messageProblem(text, number);
  return (
    <Sheet title="رسالة واتساب" detail={who(order)} onClose={onClose} footer={
      <Foot error={save.error}>
        <SaveButton save={save} id="open" testID="wa-open" icon="wa" label="افتح واتساب" doneLabel="فُتح واتساب" act={async () => {
          if (problem) throw Error(problem);
          try { await Linking.openURL(waLink(number!, text)); } catch { throw Error("تعذّر فتح واتساب. انسخ الرسالة والرقم وأرسلها يدوياً."); }
          afterDone(onClose);
        }} />
        <LeafButton kind="text" label="لاحقاً" onPress={onClose} testID="wa-later" />
      </Foot>
    }>
      <L weight={700} accessibilityLabel={"رقم الزبون " + (number ? "+" + number : "غير صالح")}>{number ? `إلى \u2066${order.customer_phone}\u2069` : "لا يوجد رقم صالح"}</L>
      <Field testID="wa-text" accessibilityLabel="نص الرسالة لهذه المرة" multiline numberOfLines={8} value={text} onChangeText={(v) => { save.clear(); setText(v); }} maxLength={1000} error={problem && problem !== "رقم الزبون غير صالح لواتساب" ? problem : undefined} />
      <Note icon="info">يفتح واتساب ومعه النص. الإرسال من هناك، ولا يُسجَّل هنا أنه أُرسل.</Note>
      <Rows>
        <Row icon="copy" title="انسخ الرسالة والرقم" onPress={() => void save.go("copy", () => Clipboard.setStringAsync(text + (number ? "\n+" + number : "")))} note={save.done === "copy" ? "نُسخت" : undefined} testID="wa-copy" />
        {onRemind && <Row icon="bell" title="ذكّرني أن أتصل" onPress={onRemind} testID="wa-remind" />}
        <Row icon="gear" title="غيّر نص الرسائل" note="في تفضيلات الطلبات" onPress={onCustomize} testID="wa-customize" />
      </Rows>
    </Sheet>
  );
}

// ───────── «اطلب قراراً من الإدارة» ─────────
export function DecisionSheet({ order, current, onClose, onSaved, onSeen }: {
  order: Order; current?: Decision; onClose: () => void; onSaved: (d: Decision) => void; onSeen: (d: Decision) => void;
}) {
  const c = useLeaf(), save = useSave(), spots = useSpots(), request = useRef(randomUUID()), [reason, setReason] = useState<DecisionReason | null>(null), [note, setNote] = useState("");
  const open = current?.status === "open", unread = !!current && !open && !current.seen, asks = !current || (!open && !unread), about = (key: DecisionReason) => decisionReasons.find(([r]) => r === key)?.[1] || key;
  const need = !reason ? { at: "reason", say: "اختر ما يحتاج قراراً" } : !note.trim() ? { at: "note", say: "اشرحه باختصار" } : null;
  return (
    <Sheet title="اطلب قراراً من الإدارة" detail={who(order)} onClose={onClose} closeDisabled={!!save.run} scrollRef={spots.scroll} footer={
      <Foot error={save.error}>
        {unread ? <SaveButton save={save} id="seen" testID="decision-seen" icon="check" label="اطّلعت على الرد" doneLabel="تم" act={async () => { onSeen(await api.seenDecision(current!.id)); }} />
          : asks ? <SaveButton save={save} id="send" testID="decision-send" icon="msg" label="أرسل إلى الإدارة" doneLabel="أُرسل إلى الإدارة" soft={!!need} onMissing={() => need && spots.lead(need.at, need.say)}
            act={async () => { try { const d = await api.requestDecision(order.id, reason!, note, request.current); afterDone(() => onSaved(d)); } catch (e) { request.current = randomUUID(); throw e; } }} />
            : <LeafButton kind="second" label="حسناً" onPress={onClose} />}
      </Foot>
    }>
      {current && <Note icon="msg" tone="info" title={open ? `قرار الإدارة مطلوب: ${about(current.reason)}` : "ردّت الإدارة"} testID="decision-current">
        <View style={{ gap: 4 }}>
          {!open && !!current.answer && <L>{current.answer}</L>}
          {!!current.note && <L color={open ? undefined : c.muted}>{open ? current.note : `سألت عن ${about(current.reason)}: ${current.note}`}</L>}
          <L size={14} color={c.muted}>{open ? `أُرسل ${ago(current.created_at)}، ولم يصل رد بعد.` : [current.answered_by, current.answered_at && ago(current.answered_at)].filter(Boolean).join("، ")}</L>
          {!open && <L size={14} color={c.muted}>الاطلاع لا يعني أن المشكلة حُلّت. أي تعديل يصل الطلب بمساره المعتمد.</L>}
        </View>
      </Note>}
      {asks && <>
        <Part title={current ? "سؤال جديد" : "ما الذي يحتاج قراراً؟"} onLayout={spots.spot("reason")}>
          <Choices label="ما الذي يحتاج قراراً؟" value={reason} onChange={(key) => { save.clear(); setReason(key as DecisionReason); }} items={decisionReasons.map(([key, label]) => ({ key, label, testID: "decision-" + key }))} />
        </Part>
        <View onLayout={spots.spot("note")}><Field testID="decision-note" label="اشرحه باختصار" accessibilityLabel="ملاحظة للإدارة" multiline value={note} onChangeText={(v) => { save.clear(); setNote(v); }} maxLength={500} /></View>
      </>}
    </Sheet>
  );
}

// ───────── «تعديلات الطلب» ─────────
const counted = (items: { name: string; qty: number }[]) => items.map((i) => `${i.name} ×${i.qty}`).join("، ");
const parts = (items: { name: string; qty: number }[]) => items.map((i) => (i.qty > 1 ? `${i.name} ×${i.qty}` : i.name)).join("، و");
export function RevisionSheet({ order, currency, onClose, onAck, conflict, locked }: {
  order: Order; currency: string; onClose: () => void; onAck: (revision: number) => Promise<void>; conflict?: boolean; /** A fast order changes at the administration only. */ locked?: boolean;
}) {
  const c = useLeaf(), save = useSave(), [data, setData] = useState<Awaited<ReturnType<typeof api.orderRevisions>> | null>(null), [error, setError] = useState(""), [again, setAgain] = useState(0);
  useEffect(() => {
    let alive = true;
    api.orderRevisions(order.id).then((d) => { if (alive) { setData(d); setError(""); } }).catch((e) => { if (alive) setError((e as Error).message); });
    return () => { alive = false; };
  }, [order.id, again]);
  const it = data && revisionFacts(data, (n) => money(n, currency)), bag = it?.bag, work = [bag?.out.length ? `أخرج ${parts(bag.out)} من الكيس ${order.order_no}` : "", bag?.in.length ? `ضع ${parts(bag.in)} في الكيس ${order.order_no}` : ""].filter(Boolean).join("، و");
  const one = (list?: { qty: number }[]) => (list?.reduce((n, i) => n + i.qty, 0) === 1 ? "القطعة" : "القطع");
  const did = bag?.out.length && !bag.in.length ? `اطّلعت وأخرجت ${one(bag.out)}` : bag?.in.length && !bag.out.length ? `اطّلعت ووضعت ${one(bag.in)}` : work ? "اطّلعت وعدّلت الكيس" : "اطّلعت على التعديل";
  return (
    <Sheet title={conflict ? "تغيّر الطلب أثناء التأكيد" : "تعديلات الطلب"} detail={who(order)} onClose={onClose} closeDisabled={!!save.run} footer={
      it?.fresh ? <Foot error={save.error}><SaveButton save={save} id="ack" testID="revision-ack" icon="check" label={did} doneLabel="تم" act={async () => { await onAck(data!.revision); afterDone(onClose); }} /></Foot>
        : data ? <LeafButton kind="second" label="حسناً" onPress={onClose} /> : undefined
    }>
      {conflict && <Quiet>لم يُسجَّل التسليم. راجع ما تغيّر، ثم سلّم بالبيانات الجديدة.</Quiet>}
      {!data && !error && <ListLoading label="جارٍ تحميل التعديلات" count={2} lines={1} />}
      {!!error && !data && <Note icon="unavailable" tone="bad" alert title="تعذّر تحميل التعديلات" action={<LeafButton size="small" kind="second" icon="refresh" label="أعد المحاولة" onPress={() => { setError(""); setAgain(again + 1); }} />}>{error}</Note>}
      {!!it?.facts.length && <Note icon="edit" tone="warn" title={`${it.by}${it.at ? ` ${ago(it.at)}` : ""}`} testID="revision-note">
        <View style={{ gap: 6, marginTop: 4 }}>
          {it.facts.filter((f) => f.field !== "items" || !work).map((f) => <Change key={f.field} label={f.label} before={f.before} after={f.after} />)}
          {it.bag.out.length > 0 && <Change label="حُذف" after={counted(it.bag.out)} />}
          {it.bag.in.length > 0 && <Change label="أُضيف" after={counted(it.bag.in)} />}
          {it.reasons.map((r) => <Change key={r} label="السبب" after={r} />)}
          {!!work && <L weight={700} style={{ marginTop: 4 }}>{`${work} قبل التسليم.`}</L>}
        </View>
      </Note>}
      {!!it?.facts.length && <L size={14} color={c.muted}>الاطلاع لا يعني موافقة مالية أو استبدال البضاعة. {locked ? "إن اختلف ما في الكيس عن الطلب فاطلب قراراً من الإدارة." : "إن اختلف ما في الكيس عن الطلب فعدّل المنتجات أو أسند الطلب."}</L>}
      {!!data && !data.revisions.length && <Note icon="checkc" tone="good">لا تعديلات على هذا الطلب.</Note>}
      {!!data?.revisions.length && <View>
        <Section title="كل التعديلات" tight />
        {data.revisions.map((r) => (
          <Row key={r.revision} icon="edit" title={[actorOf(r.actor_kind), r.actor_kind === "captain" ? "" : r.actor_name].filter((x, i, all) => x && all.indexOf(x) === i).join("، ")} end={<L size={13} color={c.muted}>{`${dayLabel(r.at)} ${clock(r.at)}`}</L>}
            note={[r.changes.map((x) => fieldLabels[x.field] || x.field).join("، "), r.reason && `السبب: ${r.reason}`].filter(Boolean).join(". ")} />
        ))}
      </View>}
    </Sheet>
  );
}
function Change({ label, before, after }: { label: string; before?: string; after: string }) {
  const c = useLeaf();
  return (
    <View accessible accessibilityLabel={before === undefined ? `${label}: ${after}` : `${label}: كان ${before}، وصار ${after}`} style={{ flexDirection: "row-reverse", gap: 14 }}>
      <L color={c.muted} style={{ minWidth: 58 }}>{label}</L>
      <View style={{ flex: 1, minWidth: 0 }}>{before !== undefined && <L size={14} color={c.muted} style={{ textDecorationLine: "line-through" }}>{before}</L>}<L weight={600}>{after}</L></View>
    </View>
  );
}
