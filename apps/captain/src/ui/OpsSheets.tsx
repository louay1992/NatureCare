// Captain 3.4 sheets: «ذكّرني أتصل», postponement and its follow-up result, the WhatsApp message after no answer or a
// closed phone, a request for an administration decision, and the edit comparison of an order.
import React, { useMemo, useRef, useState } from "react";
import { Animated, Linking, Pressable, ScrollView, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { Icon, Sheet, Text, useMotion, useTheme, StatusBadge } from "./primitives";
import { useAnimatedValue } from "./animation";
import { StateButton } from "./StateButton";
import { cashDue, money, walletPaid } from "../domain/model";
import type { Order } from "../domain/types";
import {
  callChoices, clock, damascus, damascusDay, decisionReasons, fieldLabels, fromDamascus, postponeChoices, postponeReasons, reminderChoices,
  shiftDay, validateCall, validatePostpone, when, windowLabel,
  type CaptainSettings, type Change, type Decision, type DecisionReason, type Followup, type PostponeReason,
} from "../domain/operations34";
import { defaultTemplates, fill, messageFor, unresolved, waLink, waNumber, type MessageKind } from "../domain/whatsapp";
import { api } from "../services/api";
import { ListLoading } from "./Loading";

/** A chip that can be chosen; the chosen one fills. */
function Choice({ label, on, onPress, disabled, hint, testID }: { label: string; on: boolean; onPress: () => void; disabled?: boolean; hint?: string; testID?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={hint ? label + "، " + hint : label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44, paddingHorizontal: 14, borderRadius: 22, justifyContent: "center", borderWidth: on ? 2 : 1,
        borderColor: on ? colors.action : colors.border, backgroundColor: on ? colors.soft : colors.card, opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
      })}
    >
      <Text style={{ fontWeight: on ? "700" : "400", fontSize: 14, color: on ? colors.primary : colors.text }}>{label}</Text>
      {!!hint && disabled && <Text style={{ fontSize: 11, lineHeight: 18, color: colors.muted }}>{hint}</Text>}
    </Pressable>
  );
}

/** A date (next seven days) and a time (hour stepper and quarter hours), always showing the actual moment. */
function WhenPicker({ value, onChange, label }: { value: Date | null; onChange: (d: Date) => void; label: string }) {
  const { colors, s } = useTheme();
  const [opened] = useState(() => new Date().getTime());
  const today = damascusDay(opened);
  const v = value ? damascus(value) : { ...damascus(opened + 3600_000), min: 0 };
  const day = value ? damascusDay(value) : today;
  const set = (d: string, h: number, m: number) => {
    const [y, mo, dd] = d.split("-").map(Number);
    onChange(fromDamascus(y, mo, dd, ((h % 24) + 24) % 24, m));
  };
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(today, i));
  return (
    <View style={{ gap: 10 }} accessibilityLabel={label}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, flexDirection: "row-reverse" }}>
        {days.map((d, i) => (
          <Choice key={d} label={i === 0 ? "اليوم" : i === 1 ? "غداً" : `${d.slice(8)}/${Number(d.slice(5, 7))}`} on={d === day} onPress={() => set(d, v.h, v.min)} />
        ))}
      </ScrollView>
      <View style={[s.row, { gap: 10, justifyContent: "space-between" }]}>
        <View style={[s.row, { gap: 6 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="ساعة أبكر" onPress={() => set(day, v.h - 1, v.min)} style={s.iconButton}><Icon name="minus" size={18} /></Pressable>
          <Text accessibilityLiveRegion="polite" style={{ fontWeight: "700", fontSize: 20, minWidth: 92, textAlign: "center", fontVariant: ["tabular-nums"] }}>
            {value ? clock(value) : "—"}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="ساعة أبعد" onPress={() => set(day, v.h + 1, v.min)} style={s.iconButton}><Icon name="plus" size={18} /></Pressable>
        </View>
        <View style={[s.row, { gap: 4 }]}>
          {[0, 15, 30, 45].map((m) => (
            <Pressable key={m} accessibilityRole="radio" accessibilityState={{ checked: v.min === m && !!value }} accessibilityLabel={`الدقيقة ${m}`}
              onPress={() => set(day, v.h, m)}
              style={{ minWidth: 40, minHeight: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: v.min === m && value ? colors.action : colors.soft }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: v.min === m && value ? "#fff" : colors.text }}>{String(m).padStart(2, "0")}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

function Preview({ icon, children }: { icon: string; children: React.ReactNode }) {
  const { colors, s } = useTheme();
  return (
    <View style={[s.row, { gap: 10, backgroundColor: colors.soft, borderRadius: 16, padding: 12 }]}>
      <Icon name={icon} size={20} color={colors.primary} />
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
    </View>
  );
}

// ───────── «ذكّرني أتصل» ─────────
export function CallReminderSheet({ order, current, onClose, onSaved }: {
  order: Order; current?: Followup; onClose: () => void; onSaved: (f: Followup | null) => void;
}) {
  const { colors, s } = useTheme();
  const [mode, setMode] = useState<"15" | "30" | "60" | "custom">(current ? "custom" : "15");
  const [custom, setCustom] = useState<Date | null>(current ? new Date(current.due_at) : null);
  const [error, setError] = useState("");
  const request = useRef(randomUUID());
  const choices = callChoices();
  const at = mode === "custom" ? custom : choices.find((c) => c.key === mode)!.at;
  const problem = validateCall(at);
  return (
    <Sheet title={current ? "تعديل موعد الاتصال" : "ذكّرني أتصل"} onClose={onClose} footer={
      <View style={{ gap: 8 }}>
        {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
        <StateButton testID="call-save" label={current ? "حفظ الموعد" : "ذكّرني"} icon="hourglass" disabled={!!problem} doneLabel="سيذكّرك التطبيق"
          onPress={async () => {
            setError("");
            try {
              const f = await api.setCallReminder(order.id, at!, request.current, current?.version);
              setTimeout(() => onSaved(f), 700);
            } catch (e) { setError((e as Error).message); request.current = randomUUID(); throw e; }
          }} />
        {current && (
          <StateButton outline danger label="إلغاء التذكير" doneLabel="أُلغي التذكير" onPress={async () => {
            try { await api.cancelFollowup(current.id, current.version); setTimeout(() => onSaved(null), 600); }
            catch (e) { setError((e as Error).message); throw e; }
          }} />
        )}
      </View>
    }>
      <Text style={s.muted}>الطلب #{order.order_no} · {order.customer_name}. التذكير لا يغيّر حالة الطلب.</Text>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        {choices.map((c) => <Choice key={c.key} testID={"call-" + c.key} label={c.label} on={mode === c.key} onPress={() => setMode(c.key as "15" | "30" | "60")} />)}
        <Choice testID="call-custom" label="وقت مخصص" on={mode === "custom"} onPress={() => { setMode("custom"); if (!custom) setCustom(new Date(Date.now() + 3600_000)); }} />
      </View>
      {mode === "custom" && <WhenPicker label="موعد الاتصال" value={custom} onChange={setCustom} />}
      <Preview icon="hourglass">
        <Text style={{ fontWeight: "700" }}>{at ? "سنذكّرك " + when(at) : "اختر الوقت"}</Text>
        {!!problem && at && <Text style={{ color: colors.red, fontSize: 13 }}>{problem}</Text>}
        <Text style={[s.muted, { fontSize: 13 }]}>يصلك تنبيه ويظهر الطلب أعلى «لم يتم الرد» عند حلول الموعد.</Text>
      </Preview>
    </Sheet>
  );
}

// ───────── «أجّل لوقت متفق عليه» ─────────
export function PostponeSheet({ order, current, settings, onClose, onSaved }: {
  order: Order; current?: Followup; settings: CaptainSettings; onClose: () => void; onSaved: (f: Followup) => void;
}) {
  const { colors, s } = useTheme();
  const [opened] = useState(() => new Date().getTime());
  const quick = useMemo(() => postponeChoices(opened, settings), [opened, settings]);
  const [reason, setReason] = useState<PostponeReason | null>(current?.reason || null);
  const [note, setNote] = useState(current?.note || "");
  const [shared, setShared] = useState(current?.shared_note || "");
  const [slot, setSlot] = useState<string>(current ? "custom" : "");
  const [from, setFrom] = useState<Date | null>(current?.deliver_from ? new Date(current.deliver_from) : null);
  const [length, setLength] = useState(current?.deliver_from && current.deliver_to ? Math.round((new Date(current.deliver_to).getTime() - new Date(current.deliver_from).getTime()) / 3600_000) : 2);
  const [remindKey, setRemindKey] = useState<string>(current ? "custom" : "hour");
  const [remindCustom, setRemindCustom] = useState<Date | null>(current ? new Date(current.due_at) : null);
  const [confirmed, setConfirmed] = useState(!!current?.confirmed);
  const [error, setError] = useState("");
  const request = useRef(randomUUID());
  const to = from ? new Date(from.getTime() + length * 3600_000) : null;
  const reminders = from ? reminderChoices(from) : [];
  const remind = remindKey === "custom" ? remindCustom : reminders.find((r) => r.key === remindKey && r.valid)?.at || null;
  const problem = !reason ? "اختر سبب التأجيل" : reason === "other" && !note.trim() ? "اكتب سبب التأجيل" : validatePostpone(from, to, remind);
  const conflict = remind && settings.work_start && settings.work_end
    ? (() => { const p = damascus(remind), m = p.h * 60 + p.min, [a, b] = [settings.work_start!, settings.work_end!].map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3))); return m < a || m > b; })()
    : false;
  return (
    <Sheet title={current ? "تعديل التأجيل" : "تأجيل الطلب"} onClose={onClose} footer={
      <View style={{ gap: 8 }}>
        {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
        <StateButton testID="postpone-save" label="تأكيد التأجيل" icon="hourglass" disabled={!!problem} doneLabel="أُجّل الطلب"
          onPress={async () => {
            setError("");
            try {
              const f = await api.postponeOrder({ order: order.id, reason: reason!, note, shared, from: from!, to: to!, remind: remind!, confirmed, request: request.current, version: current?.version });
              setTimeout(() => onSaved(f), 700);
            } catch (e) { setError((e as Error).message); request.current = randomUUID(); throw e; }
          }} />
      </View>
    }>
      <Text style={s.muted}>الطلب #{order.order_no} · {order.customer_name} · {walletPaid(order) ? "مدفوع من الرصيد، لا تحصيل نقدي" : money(cashDue(order), "")}</Text>
      <Text style={{ fontWeight: "700" }}>السبب</Text>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        {postponeReasons.map(([k, label]) => <Choice key={k} testID={"reason-" + k} label={label} on={reason === k} onPress={() => setReason(k)} />)}
      </View>
      {(reason === "other" || note) && (
        <TextInput accessibilityLabel="ملاحظة داخلية للتأجيل" placeholder="ملاحظة لك وللإدارة" placeholderTextColor={colors.muted} value={note} onChangeText={setNote} maxLength={500} style={s.input} />
      )}
      <Text style={{ fontWeight: "700" }}>موعد التوصيل الجديد</Text>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        {quick.map((q) => (
          <Choice key={q.key} testID={"slot-" + q.key} label={q.label} on={slot === q.key} disabled={!q.valid} hint={q.why}
            onPress={() => { setSlot(q.key); setFrom(q.from); setLength(Math.max(1, Math.round((q.to.getTime() - q.from.getTime()) / 3600_000))); }} />
        ))}
        <Choice testID="slot-custom" label="تاريخ مخصص" on={slot === "custom"} onPress={() => { setSlot("custom"); if (!from) setFrom(new Date(Math.ceil((Date.now() + 86400_000) / 900_000) * 900_000)); }} />
      </View>
      {slot === "custom" && <WhenPicker label="بداية فترة التوصيل" value={from} onChange={setFrom} />}
      {from && (
        <View style={[s.row, { gap: 8 }]}>
          <Text style={s.muted}>مدة الفترة</Text>
          {[1, 2, 3, 4].map((h) => <Choice key={h} label={h + " س"} on={length === h} onPress={() => setLength(h)} />)}
        </View>
      )}
      <Text style={{ fontWeight: "700" }}>ذكّرني للتواصل مع الزبون</Text>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        {reminders.map((r) => <Choice key={r.key} testID={"remind-" + r.key} label={r.label} on={remindKey === r.key} disabled={!r.valid} hint="فات وقته" onPress={() => setRemindKey(r.key)} />)}
        <Choice testID="remind-custom" label="وقت مخصص" on={remindKey === "custom"} onPress={() => { setRemindKey("custom"); if (!remindCustom && from) setRemindCustom(new Date(from.getTime() - 2 * 3600_000)); }} />
      </View>
      {remindKey === "custom" && <WhenPicker label="موعد التذكير" value={remindCustom} onChange={setRemindCustom} />}
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: confirmed }} onPress={() => setConfirmed(!confirmed)}
        style={[s.row, { gap: 10, minHeight: 48, borderRadius: 14, paddingHorizontal: 12, backgroundColor: confirmed ? colors.successFill || colors.soft : colors.soft }]}>
        <Icon name={confirmed ? "checkc" : "hourglass"} size={20} color={confirmed ? colors.green : colors.muted} />
        <Text style={{ flex: 1, fontWeight: "700" }}>{confirmed ? "الموعد مؤكد مع الزبون" : "موعد مقترح — يحتاج تنسيقاً"}</Text>
      </Pressable>
      <TextInput accessibilityLabel="ملاحظة للمسوّقة" placeholder="ملاحظة تراها المسوّقة (اختياري)" placeholderTextColor={colors.muted} value={shared} onChangeText={setShared} maxLength={500} style={s.input} />
      <Preview icon="hourglass">
        <Text style={{ fontWeight: "700" }}>{from && to ? "التوصيل " + windowLabel(from.toISOString(), to.toISOString()) : "اختر موعد التوصيل"}</Text>
        {remind && <Text>والتذكير {when(remind)}</Text>}
        {!!problem && <Text style={{ color: colors.red, fontSize: 13 }}>{problem}</Text>}
        {conflict && !problem && <Text style={{ color: colors.warning, fontSize: 13 }}>موعد التذكير خارج ساعات عملك؛ سيصلك في وقته كما اخترت.</Text>}
      </Preview>
    </Sheet>
  );
}

// ───────── Result of a follow-up ─────────
export function OutcomeSheet({ order, followup, onClose, onSaved, onResume }: {
  order: Order; followup: Followup; onClose: () => void; onSaved: (f: Followup) => void; onResume: () => void;
}) {
  const { colors, s } = useTheme();
  const [outcome, setOutcome] = useState<"agreed" | "no_answer" | "call_again" | "cancel_requested" | null>(null);
  const [next, setNext] = useState<Date | null>(() => new Date(new Date().getTime() + 3600_000));
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const needsNext = outcome === "no_answer" || outcome === "call_again";
  return (
    <Sheet title="نتيجة المتابعة" onClose={onClose} footer={
      <View style={{ gap: 8 }}>
        {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
        <StateButton label="حفظ النتيجة" disabled={!outcome || (needsNext && !next)} onPress={async () => {
          try { const f = await api.followupOutcome(followup.id, outcome!, note, needsNext ? next : null, followup.version); setTimeout(() => onSaved(f), 600); }
          catch (e) { setError((e as Error).message); throw e; }
        }} />
        <StateButton outline label="ذكّرني بعد 15 دقيقة" icon="hourglass" doneLabel="سنذكّرك" onPress={async () => {
          try { const f = await api.snoozeFollowup(followup.id, 15); setTimeout(() => onSaved(f), 500); } catch (e) { setError((e as Error).message); throw e; }
        }} />
        {followup.kind === "postpone" && <StateButton outline label="استأنف التوصيل الآن" icon="truck" onPress={async () => { onResume(); }} />}
      </View>
    }>
      <Text style={s.muted}>الطلب #{order.order_no} · {order.customer_name}. فتح الهاتف أو واتساب لا يسجّل نتيجة.</Text>
      {followup.kind === "postpone" && <Text>التوصيل {windowLabel(followup.deliver_from!, followup.deliver_to)} · {followup.confirmed ? "مؤكد" : "مقترح"}</Text>}
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        <Choice label="تم الاتفاق" on={outcome === "agreed"} onPress={() => setOutcome("agreed")} />
        <Choice label="لم يرد" on={outcome === "no_answer"} onPress={() => setOutcome("no_answer")} />
        <Choice label="يحتاج اتصالاً آخر" on={outcome === "call_again"} onPress={() => setOutcome("call_again")} />
        <Choice label="طلب الإلغاء" on={outcome === "cancel_requested"} onPress={() => setOutcome("cancel_requested")} />
      </View>
      {needsNext && <WhenPicker label="موعد الاتصال التالي" value={next} onChange={setNext} />}
      <TextInput accessibilityLabel="ملاحظة النتيجة" placeholder="ملاحظة (اختياري)" placeholderTextColor={colors.muted} value={note} onChangeText={setNote} maxLength={300} style={s.input} />
    </Sheet>
  );
}

// ───────── WhatsApp after no answer / phone off ─────────
export function WhatsAppSheet({ onRemind, order, kind, captain, country, settings, onClose, onCustomize }: {
  onRemind?:()=>void;
  order: Order; kind: MessageKind; captain: string; country: string; settings: CaptainSettings; onClose: () => void; onCustomize: () => void;
}) {
  const { colors, s } = useTheme();
  const template = (kind === "no_answer" ? settings.wa_no_answer : settings.wa_phone_off) || defaultTemplates[kind];
  const [text, setText] = useState(() => fill(template, { customer: order.customer_name, captain, orderNo: order.order_no }));
  const [error, setError] = useState("");
  const number = waNumber(order.customer_phone, country || "963");
  const invalid = !text.trim() ? "الرسالة فارغة" : unresolved(text) ? "في الرسالة متغير لم يُستبدل" : !number ? "رقم الزبون غير صالح لواتساب" : "";
  const open = async () => {
    if (invalid) { setError(invalid); throw Error(invalid); }
    const url = waLink(number!, text);
    try { await Linking.openURL(url); onClose(); }
    catch { setError("تعذّر فتح واتساب. انسخ الرسالة والرقم وأرسلها يدوياً."); throw Error("wa"); }
  };
  return (
    <Sheet title="إبلاغ الزبون عبر واتساب؟" onClose={onClose} footer={
      <View style={{ gap: 8 }}>
        {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
        {onRemind&&<StateButton outline testID="wa-remind" icon="hourglass" label="ذكّرني بالاتصال" onPress={async()=>onRemind()}/>}
        <StateButton testID="wa-open" label="فتح واتساب" icon="wa" doneLabel="فُتح واتساب" onPress={open} />
        <View style={[s.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}><StateButton outline label="لاحقاً" onPress={async () => onClose()} /></View>
          <View style={{ flex: 1 }}><StateButton outline label="نسخ الرسالة" doneLabel="نُسخت" onPress={async () => { await Clipboard.setStringAsync(text + (number ? "\n+" + number : "")); }} /></View>
        </View>
      </View>
    }>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        <StatusBadge label={kind === "no_answer" ? "لم يتم الرد" : "الهاتف مغلق"} tone="warning" />
        <Text style={s.muted}>الطلب #{order.order_no} · {order.customer_name || "زبون"}</Text>
      </View>
      <Text style={[s.muted, { fontSize: 13 }]} accessibilityLabel={"رقم الزبون " + (number ? "+" + number : "غير صالح")}>
        {number ? "إلى +" + number : "لا يوجد رقم صالح"}
      </Text>
      <TextInput testID="wa-text" accessibilityLabel="نص الرسالة لهذه المرة" multiline value={text} onChangeText={setText} maxLength={1000}
        style={[s.input, { minHeight: 170, textAlignVertical: "top", lineHeight: 24, paddingTop: 12 }]} />
      <Text style={[s.muted, { fontSize: 12 }]}>تعديلك هنا لهذه الرسالة فقط. فتح واتساب لا يعني أن الرسالة أُرسلت.</Text>
      <Pressable accessibilityRole="link" onPress={onCustomize} style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ color: colors.primary, fontWeight: "700" }}>تخصيص الرسائل في التفضيلات</Text>
      </Pressable>
    </Sheet>
  );
}

// ───────── Administration decision ─────────
export function DecisionSheet({ order, current, onClose, onSaved, onSeen }: {
  order: Order; current?: Decision; onClose: () => void; onSaved: (d: Decision) => void; onSeen: (d: Decision) => void;
}) {
  const { colors, s } = useTheme();
  const [reason, setReason] = useState<DecisionReason | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const request = useRef(randomUUID());
  const motion = useMotion();
  const glow = useAnimatedValue(current && current.status !== "open" && !current.seen ? 1 : 0);
  React.useEffect(() => {
    if (current && current.status !== "open" && !current.seen && motion)
      Animated.timing(glow, { toValue: 0, duration: 1600, useNativeDriver: false }).start();
  }, [current, motion, glow]);
  const reasonLabel = (k: DecisionReason) => decisionReasons.find(([r]) => r === k)?.[1] || k;
  return (
    <Sheet title="بحاجة قرار من الإدارة" onClose={onClose} footer={
      current && current.status === "open" ? undefined : (
        <View style={{ gap: 8 }}>
          {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
          {current && current.status !== "open" && !current.seen && (
            <StateButton label="اطّلعت على الرد" doneLabel="تم" onPress={async () => { try { onSeen(await api.seenDecision(current.id)); } catch (e) { setError((e as Error).message); throw e; } }} />
          )}
          <StateButton outline={!!current} testID="decision-send" label="إرسال للإدارة" icon="msg" doneLabel="أُرسل للإدارة" disabled={!reason || !note.trim()}
            onPress={async () => {
              setError("");
              try { const d = await api.requestDecision(order.id, reason!, note, request.current); setTimeout(() => onSaved(d), 700); }
              catch (e) { setError((e as Error).message); request.current = randomUUID(); throw e; }
            }} />
        </View>
      )
    }>
      <Text style={s.muted}>الطلب #{order.order_no} · {order.customer_name}</Text>
      {current && (
        <Animated.View style={{ gap: 6, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border,
          backgroundColor: glow.interpolate({ inputRange: [0, 1], outputRange: [colors.card, colors.soft] }) }}>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Text style={{ fontWeight: "700" }}>{reasonLabel(current.reason)}</Text>
            <StatusBadge label={current.status === "open" ? "بانتظار الرد" : current.status === "answered" ? "تم الرد" : "مغلق"} tone={current.status === "open" ? "warning" : "success"} />
          </View>
          {!!current.note && <Text>{current.note}</Text>}
          <Text style={[s.muted, { fontSize: 12 }]}>أُرسل {when(current.created_at)}</Text>
          {current.answer && (
            <View style={{ gap: 4, borderTopWidth: 1, borderColor: colors.border, paddingTop: 8 }}>
              <Text style={{ fontWeight: "700", color: colors.primary }}>رد {current.answered_by || "الإدارة"} · {current.answered_at ? when(current.answered_at) : ""}</Text>
              <Text>{current.answer}</Text>
              <Text style={[s.muted, { fontSize: 12 }]}>الاطلاع لا يعني أن المشكلة حُلّت؛ أي تعديل يصل الطلب بمساره المعتمد.</Text>
            </View>
          )}
        </Animated.View>
      )}
      {(!current || current.status !== "open") && (
        <>
          <Text style={{ fontWeight: "700" }}>{current ? "طلب جديد" : "ما الذي يحتاج قراراً؟"}</Text>
          <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
            {decisionReasons.map(([k, label]) => <Choice key={k} testID={"decision-" + k} label={label} on={reason === k} onPress={() => setReason(k)} />)}
          </View>
          <TextInput testID="decision-note" accessibilityLabel="ملاحظة للإدارة" placeholder="اشرح ما تحتاجه باختصار" placeholderTextColor={colors.muted} multiline value={note} onChangeText={setNote} maxLength={500}
            style={[s.input, { minHeight: 90, textAlignVertical: "top" }]} />
        </>
      )}
    </Sheet>
  );
}

// ───────── Edits after dispatch ─────────
function show(v: unknown, currency: string): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number") return money(v, currency);
  if (Array.isArray(v)) return v.map((i: any) => `${i.qty}× ${i.name || "منتج"}`).join("، ") || "—";
  return String(v);
}
export function RevisionSheet({ order, currency, onClose, onAck, conflict }: {
  order: Order; currency: string; onClose: () => void; onAck: (revision: number) => Promise<void>; conflict?: boolean;
}) {
  const { colors, s } = useTheme();
  const [data, setData] = useState<Awaited<ReturnType<typeof api.orderRevisions>> | null>(null);
  const [error, setError] = useState("");
  React.useEffect(() => {
    let alive = true;
    api.orderRevisions(order.id).then((d) => alive && setData(d)).catch((e) => alive && setError((e as Error).message));
    return () => { alive = false; };
  }, [order.id]);
  const unseenRevs = data ? data.revisions.filter((r) => r.revision > (data.seen ?? 0)) : [];
  // Fields changed since the captain last confirmed: first value before, latest after.
  const merged = new Map<string, Change>();
  for (const r of [...unseenRevs].reverse()) for (const c of r.changes) merged.set(c.field, { field: c.field, before: merged.get(c.field)?.before ?? c.before, after: c.after });
  return (
    <Sheet title={conflict ? "تغيّر الطلب أثناء التأكيد" : "تعديلات على الطلب"} onClose={onClose} footer={
      data && data.revision > (data.seen ?? 0) ? (
        <View style={{ gap: 8 }}>
          {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
          <StateButton testID="revision-ack" label={conflict ? "راجعت البيانات الجديدة" : "اطّلعت على التعديل"} doneLabel="تم" onPress={async () => {
            try { await onAck(data.revision); setTimeout(onClose, 500); } catch (e) { setError((e as Error).message); throw e; }
          }} />
        </View>
      ) : undefined
    }>
      <Text style={s.muted}>الطلب #{order.order_no} · {order.customer_name}{conflict ? " — راجع الفرق ثم أكّد التسليم بالبيانات الجديدة." : ""}</Text>
      {!data && !error && <ListLoading label="جارٍ تحميل التعديلات" count={2} lines={1} />}
      {!!error && !data && <Text style={{ color: colors.red }}>{error}</Text>}
      {merged.size > 0 && (
        <View style={{ gap: 8 }}>
          {[...merged.values()].map((c) => (
            <View key={c.field} style={{ borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 10, gap: 4 }}>
              <Text style={{ fontWeight: "700" }}>{fieldLabels[c.field] || c.field}</Text>
              <View style={[s.row, { gap: 8, alignItems: "flex-start" }]}>
                <Text style={{ flex: 1, color: colors.muted, textDecorationLine: "line-through" }}>{show(c.before, currency)}</Text>
                <Icon name="back" size={16} color={colors.muted} />
                <Text style={{ flex: 1, fontWeight: "700", color: colors.text }}>{show(c.after, currency)}</Text>
              </View>
            </View>
          ))}
          <Text style={[s.muted, { fontSize: 12 }]}>الاطلاع لا يعني موافقة مالية أو استبدال البضاعة. إن اختلفت المنتجات عمّا معك فاستخدم «تعديل المنتجات» أو الإسناد.</Text>
        </View>
      )}
      {data && data.revisions.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={{ fontWeight: "700" }}>السجل</Text>
          {data.revisions.map((r) => (
            <View key={r.revision} style={{ gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.border }}>
              <Text style={{ fontSize: 13, fontWeight: "700" }}>
                مراجعة {r.revision} · {r.actor_kind === "admin" ? "الإدارة" : r.actor_kind === "marketer" ? "المسوّقة" : r.actor_kind === "captain" ? "الكابتن" : "النظام"}: {r.actor_name} · {when(r.at)}
              </Text>
              {!!r.reason && <Text style={{ fontSize: 13 }}>السبب: {r.reason}</Text>}
              <Text style={[s.muted, { fontSize: 13 }]}>{r.changes.map((c) => fieldLabels[c.field] || c.field).join("، ")}</Text>
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}
export { messageFor };
