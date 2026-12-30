// «كيف كانت المكالمة؟»: he comes back from a call. The call itself changed nothing; each answer opens the window where it is recorded.
import React from "react";
import { L, LeafButton, Note, Row, Rows, useLeaf } from "@naturecare/ui";
import type { Order, Status } from "../domain/types";
import { Sheet } from "./Sheet";
import { useShut, who } from "./WindowParts";

export function CallReturn({ order, onClose, canPlan, locked, blocked, onStatus, onTiming }: {
  order: Order; onClose: () => void; canPlan: boolean; locked: boolean; /** The delivery waits for the customer's answer, an edit or stock. */ blocked: boolean;
  onStatus: (status: Status) => void; onTiming: (kind: "call" | "postpone" | "plan") => void;
}) {
  const c = useLeaf(), { ref, shut } = useShut();
  return (
    <Sheet title="كيف كانت المكالمة؟" detail={who(order)} onClose={onClose} closeRef={ref} footer={<LeafButton kind="second" label="رجوع دون تسجيل" onPress={shut} testID="call-back" />}>
      <L testID="call-review" color={c.muted}>الاتصال وحده لم يغيّر شيئاً. اختر ما حدث، أو ارجع دون تسجيل.</L>
      {locked && <Note icon="unavailable" tone="warn">لا يمكن التسجيل الآن. تنتظر النتيجة عودة الاتصال أو اكتمال ما يُحفظ.</Note>}
      {blocked && <Note icon="info" tone="warn">التوصيل متوقف حتى تراجع الطلب. تستطيع تسجيل ما حدث في المكالمة.</Note>}
      <Rows label="كيف كانت المكالمة؟">
        <Row testID="call-agreed" icon="clock" tone="good" title="ردّ، واتفقنا على وقت" note="يظهر الوقت على بطاقة الطلب" disabled={locked || blocked} onPress={() => onTiming("plan")} />
        <Row testID="call-no-answer" icon="phoneoff" tone="warn" title="لم يرد" disabled={locked} onPress={() => onStatus("no_answer")} />
        <Row testID="call-closed" icon="lock" tone="warn" title="هاتفه مغلق" disabled={locked} onPress={() => onStatus("closed")} />
        {canPlan && <Row testID="call-postpone" icon="calendar" tone="good" title="طلب يوماً أو موعداً آخر" disabled={locked} onPress={() => onTiming("postpone")} />}
        {canPlan && <Row testID="call-remind" icon="bell" tone="good" title="ذكّرني أن أتصل" disabled={locked} onPress={() => onTiming("call")} />}
      </Rows>
    </Sheet>
  );
}
