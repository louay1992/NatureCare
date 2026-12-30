// What passes between him and a customer through the order's own page: who asks for him, when he arrives, and the code that proves the hand-over.
import React, { useState } from "react";
import { View } from "react-native";
import { CodeField, L, LeafButton, Note, PageScroll, PaperPage, PaleFlower, Section } from "@naturecare/ui";
import { followTasks, type OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { countAr } from "../domain/arabic";
import { clock, dayLabel } from "../domain/operations34";
import type { Order } from "../domain/types";
import { api } from "../services/api";
import { Sheet } from "./Sheet";
import { useTick } from "./tick";

const CUSTOMERS = { one: "زبون واحد ينتظر", two: "زبونان ينتظران", few: "زبائن ينتظرون", many: "زبوناً ينتظرون" };
export type Ask = "issue" | "call" | "ready" | "later";
/** The one thing he asks for that nobody has answered. */
export function askOf(reply?: OrderReply): Ask | undefined {
  const tasks = followTasks(reply);
  return (["issue", "call", "ready", "later"] as const).find((key) => tasks.includes(key) && !(key === "later" && reply?.ready_seen) && !(key === "ready" && reply?.ready_seen && reply.readiness !== "now"));
}
/** In his own words, as they stand on the round's page. */
export function askWords(reply: OrderReply, now: number): string {
  const day = reply.ready_at ? dayLabel(reply.ready_at, now) : "";
  return reply.readiness === "call" ? "الزبون يريد اتصالاً منك" : reply.readiness === "now" ? "الزبون جاهز لاستلامه الآن" : reply.readiness === "waiting" ? "الزبون بانتظارك" : reply.readiness === "hour" ? `الزبون يريده بعد ساعة${reply.ready_at ? `، قرابة ${clock(reply.ready_at)}` : ""}`
    : reply.readiness === "schedule" && reply.ready_at ? `الزبون يطلبه ${day} ${clock(reply.ready_at)}` : "الزبون يحتاج وقتاً إضافياً";
}
const GROUPS: [Ask, string][] = [["issue", "اعتراض على الطلب"], ["call", "يريدون اتصالاً"], ["ready", "جاهزون لاستلامه"], ["later", "طلبوا موعداً آخر"]];

/** «متابعة الزبائن»: everyone who asked for something from the order's page, by what he asked. */
export function RepliesPage({ orders, replies, line, onClose }: { orders: Order[]; replies: Record<string, OrderReply>; line: (order: Order) => React.ReactNode; onClose: () => void }) {
  const asked = orders.map((order) => ({ order, ask: askOf(replies[order.id]) })).filter((x) => x.ask);
  return (
    <Sheet edge="leaf" title="متابعة الزبائن" testID="customer-followup" onClose={onClose}>
      <PaperPage title="متابعة الزبائن" sub={asked.length ? countAr(asked.length, CUSTOMERS) : undefined}>
        <PageScroll>
        {GROUPS.map(([key, title], n) => { const mine = asked.filter((x) => x.ask === key); return mine.length ? <View key={key} testID={"replies-" + key}><Section title={title} first={!asked.some((x) => GROUPS.findIndex(([k]) => k === x.ask) < n)} />{mine.map((x) => line(x.order))}</View> : null; })}
        {!asked.length && <View style={{ alignItems: "center", paddingTop: 56, gap: 10 }}><PaleFlower icon="msg" size={148} /><L size={20} weight={700} center>لا أحد ينتظر ردّاً منك</L><L center>حين يطلب زبون اتصالاً أو موعداً من صفحة طلبه تجده هنا.</L></View>}
        </PageScroll>
      </PaperPage>
    </Sheet>
  );
}

/** «متى تصل إليه؟»: one touch, and the time stands on his page. */
export function EtaSheet({ order, reply, onSaved, onClose }: { order: Order; reply: OrderReply; onSaved: (at: number) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(0), [error, setError] = useState(""), [now] = useState(() => Date.now()), tick = useTick();
  const send = async (minutes: number) => {
    if (busy) return;
    setBusy(minutes); setError("");
    try { await api.deliveryAction(order.id, reply.revision, "eta", { minutes }); tick("success"); onSaved(Date.now() + minutes * 60_000); }
    catch (e) { setError((e as Error).message); setBusy(0); }
  };
  return (
    <Sheet testID="eta-sheet" title="متى تصل إليه؟" detail={`${order.customer_name}، الطلب ${order.order_no}`} onClose={onClose} closeDisabled={!!busy}>
      <L>{reply.eta ? `أخبرته أنك تصل قرابة ${clock(reply.eta)}. لمسة واحدة تغيّره.` : "لمسة واحدة ترسله، فيظهر في صفحة طلبه فوراً."}</L>
      {!!error && <Note icon="info" tone="bad" alert>{error}</Note>}
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 10 }}>
        {([[5, "5 دقائق"], [10, "10 دقائق"], [15, "ربع ساعة"], [30, "نصف ساعة"]] as const).map(([minutes, label]) => (
          <LeafButton key={minutes} kind="second" size="medium" testID={"eta-" + minutes} label={label} name={`${label}، قرابة ${clock(new Date(now + minutes * 60_000).toISOString())}`} busy={busy === minutes} disabled={!!busy} onPress={() => void send(minutes)} style={{ flexGrow: 1, flexBasis: "44%" }} />
        ))}
      </View>
    </Sheet>
  );
}

/** «رمز الاستلام»: he arrives, the company sends the customer four digits, and the customer reads them to him. */
export function CodeSheet({ order, reply, phone, onSaved, onClose }: { order: Order; reply: OrderReply; phone: string; onSaved: (verified: boolean) => void; onClose: () => void }) {
  const [pin, setPin] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [sent, setSent] = useState(!!reply.door), tick = useTick();
  const send = async (action: "door" | "verify", data: Record<string, unknown> = {}) => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const answer = await api.deliveryAction(order.id, reply.revision, action, data) as { remaining?: number | null };
      if (action === "door") { setSent(true); onSaved(false); }
      else if (answer.remaining != null) { setPin(""); setError(answer.remaining > 0 ? `الرمز غير صحيح. بقي ${countAr(answer.remaining, { one: "محاولة واحدة", two: "محاولتان", few: "محاولات", many: "محاولة" })}.` : "انتهت المحاولات. اتصل بالإدارة لتكمل التسليم."); }
      else { tick("success"); onSaved(true); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Sheet testID="code-sheet" title="رمز الاستلام" detail={`الطلب ${order.order_no}`} onClose={onClose} closeDisabled={busy}
      footer={sent ? <LeafButton testID="code-verify" label="تحقّق من الرمز" busy={busy} soft={pin.length !== 4} hint={pin.length === 4 ? undefined : "اكتب الأرقام الأربعة"} disabled={pin.length !== 4} onPress={() => void send("verify", { pin })} /> : <LeafButton testID="code-send" icon="pin" label="وصلت، أرسل له الرمز" busy={busy} onPress={() => void send("door")} />}>
      <L>{sent ? `وصل إلى ${phone || order.customer_name} رمز من 4 أرقام في رسالة من الشركة. اطلب من الزبون أن يقرأه لك.` : "حين تصل إليه ترسل الشركة رمزاً من 4 أرقام إلى هاتفه، وبه يثبت أنك سلّمته بيدك."}</L>
      {sent && <CodeField label="الرمز" length={4} value={pin} onChange={setPin} error={error || undefined} testID="code-input" autoFocus />}
      {!sent && !!error && <Note icon="info" tone="bad" alert>{error}</Note>}
      {sent && <L size={14} style={{ opacity: 0.75 }}>لم يصله الرمز؟ اتصل بالإدارة.</L>}
    </Sheet>
  );
}
