// «كيف كانت المكالمة؟»: he comes back from a call. The call itself changed nothing; each answer opens the window where it is recorded. And on the
// page of the order: that a call is due, with the way to what came of it.
import React from "react";
import { L, LeafButton, Note, Row, Rows, useLeaf } from "@naturecare/ui";
import { customerAsked, type Followup } from "../domain/operations34";
import { callAnswers, type CallAnswer } from "../domain/order-windows";
import { lastAttempt } from "../domain/stand";
import type { Order } from "../domain/types";
import { Sheet } from "./Sheet";
import { useStop } from "./stop";
import { useShut, who } from "./WindowParts";

const rows: Record<CallAnswer, { id: string; icon: string; tone: "good" | "warn"; title: string; note?: string }> = {
  settle: { id: "call-settle", icon: "check", tone: "good", title: "اتفقنا، سجّل كيف حُلّ الاعتراض", note: "يرفع التوقف عن الطلب" },
  ack: { id: "call-ack", icon: "check", tone: "good", title: "اتصلت به كما طلب", note: "يقرأ في صفحته أنك سجّلت الاتصال" },
  start: { id: "call-start", icon: "motorcycle", tone: "good", title: "ردّ، سأبدأ توصيله" },
  plan: { id: "call-agreed", icon: "clock", tone: "good", title: "ردّ، واتفقنا على وقت", note: "يظهر الوقت على بطاقة الطلب" },
  kept: { id: "call-kept", icon: "check", tone: "good", title: "ردّ، والموعد كما هو", note: "يصير مؤكداً" },
  resume: { id: "call-resume", icon: "motorcycle", tone: "good", title: "يريد التسليم الآن" },
  missed: { id: "call-missed", icon: "phoneoff", tone: "warn", title: "لم يرد", note: "نذكّرك مرة أخرى" },
  no_answer: { id: "call-no-answer", icon: "phoneoff", tone: "warn", title: "لم يرد" },
  closed: { id: "call-closed", icon: "lock", tone: "warn", title: "هاتفه مغلق" },
  postpone: { id: "call-postpone", icon: "calendar", tone: "good", title: "طلب يوماً أو موعداً آخر" },
  remind: { id: "call-remind", icon: "bell", tone: "good", title: "ذكّرني أن أتصل" },
};
/** What the delivery waits for keeps him from starting it, not from writing what was said. */
const starts: CallAnswer[] = ["start", "plan"];

export function CallReturn({ order, reply, postpone, onClose, canPlan, locked, blocked, onAnswer }: {
  order: Order; reply?: Parameters<typeof callAnswers>[1]["reply"]; postpone?: Followup; onClose: () => void; canPlan: boolean; locked: boolean; /** The delivery waits for the customer's answer, an edit or stock. */ blocked: boolean;
  onAnswer: (answer: CallAnswer) => void;
}) {
  const c = useLeaf(), { ref, shut } = useShut(), answers = callAnswers(order, { reply, postpone, canPlan });
  // Taking a postponement back ends it and nothing more: an order that had not started still waits for him to start it.
  const note: Partial<Record<CallAnswer, string>> = { resume: order.status === "in_delivery" ? "يعود إلى الجولة" : "ينتهي التأجيل، ثم تبدأ توصيله", ...(postpone?.confirmed && { kept: "الموعد مؤكد من قبل" }) };
  return (
    <Sheet title="كيف كانت المكالمة؟" detail={who(order)} onClose={onClose} closeRef={ref} footer={<LeafButton kind="second" label="رجوع دون تسجيل" onPress={shut} testID="call-back" />}>
      <L testID="call-review" color={c.muted}>الاتصال وحده لم يغيّر شيئاً. اختر ما حدث، أو ارجع دون تسجيل.</L>
      {locked && <Note icon="unavailable" tone="warn">لا يمكن التسجيل الآن. تنتظر النتيجة عودة الاتصال أو اكتمال ما يُحفظ.</Note>}
      {blocked && <Note icon="info" tone="warn">التوصيل متوقف حتى تراجع الطلب. تستطيع تسجيل ما حدث في المكالمة.</Note>}
      <Rows label="كيف كانت المكالمة؟">
        {answers.map((key) => { const it = rows[key]; return <Row key={key} testID={it.id} icon={it.icon} tone={it.tone} title={it.title} note={note[key] ?? it.note} disabled={locked || (blocked && starts.includes(key))} onPress={() => onAnswer(key)} />; })}
      </Rows>
    </Sheet>
  );
}

/** On the page of the order: the call is due. What the last attempt came to, and where he writes what came of this one. */
export function CallDue() {
  const { order: o, known, go, readonly, now } = useStop(), asked = customerAsked(known.call, now), last = lastAttempt(o, now);
  return (
    <Note icon="phone" tone="warn" title={asked ? "الزبون يريد اتصالاً منك" : "حان الاتصال بالزبون"} testID="order-call-due"
      action={!readonly && <LeafButton kind="second" size="small" icon="check" label="سجّل نتيجة المتابعة" onPress={go.outcome} testID="order-outcome" />}>
      {[asked && `${asked.suits ? `يناسبه ${asked.suits}. ` : ""}هذا وقت اتصال وليس موعد توصيل.`, last && `آخر محاولة: ${last}`].filter(Boolean).join("\n") || undefined}
    </Note>
  );
}
