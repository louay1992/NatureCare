// One sale that is written down: the money to take, the pieces to hand over, and the press that says both were done. The same page tells it
// afterwards, handed over or cancelled.
import React, { useContext, useEffect, useRef, useState } from "react";
import { Share, TextInput, View } from "react-native";
import { Chip, Field, L, LeafButton, LeafPage, Note, Row, Rows, useLeaf, type GroundTone } from "@naturecare/ui";
import { countAr, PIECES } from "../../domain/arabic";
import { money } from "../../domain/model";
import { clock, damascusDay } from "../../domain/operations34";
import { dayWords, saleFigures, saleFirst, saleItemWords, saleShareText, saleState } from "../../domain/sales";
import type { Order } from "../../domain/types";
import { HoldToConfirm } from "../DeliveryConfirm";
import { UiContext } from "../primitives";
import { Lead, Mine, OverPage, UnitRow, Window, pictureOf, twoActs } from "./parts";
import { ProductsLoading } from "./Products";

/** What happened to the hand-over: its answer never came, or it was refused and why. */
export type Trouble = { kind: "lost" | "refused"; text: string } | null;

export function SalePage({ order: o, title, total, fresh, pending, trouble, offline, currency, closeRef, onClose, onDeliver, onCheck, onRead, onCancel, onNew, onRepeat, onLater, say }: {
  /** Not there yet: the sale was accepted and its lines are still being read. */ order?: Order; title: string; total?: number;
  /** He has just written it down. */ fresh?: boolean; pending: boolean; trouble: Trouble; offline: boolean; currency: string;
  closeRef: React.MutableRefObject<(() => void) | null>; onClose: () => void;
  onDeliver: (order: Order) => void; onCheck: () => void; /** Its lines are asked for again. */ onRead: () => void; /** Rejects with what the server said. */ onCancel: (order: Order, why: string) => Promise<void>; onNew: () => void; onRepeat: (order: Order) => void; onLater: (order: Order) => void; say: (message: string) => void;
}) {
  const c = useLeaf(), { prefs } = useContext(UiContext), [mine, setMine] = useState(false), [shown, setShown] = useState(false), [asking, setAsking] = useState(false);
  const state = o ? saleState(o) : "open", hidden = prefs.hideBalance && !shown, cash = (n: number) => money(n, currency), lost = trouble?.kind === "lost" && state === "open";
  // It was open when he came to it: the word says what he has just done, not what the sale is.
  // Its lines come with the next read. When they do not, he is told that the sale stands, and asks for them himself.
  const [late, setLate] = useState(false), missing = !o;
  useEffect(() => { if (!missing) return; const wait = setTimeout(() => setLate(true), 7000); return () => { clearTimeout(wait); setLate(false); }; }, [missing]);
  const [was] = useState(state), now = was === "open" && state === "done";
  const { profit, owed } = o ? saleFigures(o) : { profit: 0, owed: 0 }, amount = o ? Number(o.total) : total;
  const at = o ? `سُجّل ${dayWords(damascusDay(o.created_at))}، ${clock(o.created_at)}` : undefined;
  const tone: GroundTone = lost ? "stop" : state === "done" ? "done" : state === "off" ? "off" : "";
  const reveal = prefs.hideBalance ? <LeafButton kind="dew" size="small" icon={shown ? "eyeoff" : "eye"} label={shown ? "أخفِ المبلغ" : "أظهره هنا فقط"} onPress={() => setShown(!shown)} style={{ alignSelf: "flex-end", marginTop: 8 }} /> : null;
  const lead = lost ? <Lead word="لا تقبض الآن" note="أرسلت عملية عليه ولم يصل الردّ. تحقّق من نتيجتها أولاً." />
    : state === "off" ? <Lead word="أُلغي البيع" note="عادت القطع إلى المتاح، ولم يُقبض شيء." />
    : <Lead testID="sale-total" label={state === "done" ? (now ? "تم البيع" : "سُلّم وقُبض") : "اقبض من الزبون"} value={amount ?? 0} hidden={hidden} currency={currency}
        note={state === "done" ? (o?.delivered_at ? `${dayWords(damascusDay(o.delivered_at))}، ${clock(o.delivered_at)}` : undefined) : "سُجّل البيع وحُجزت القطع. سلّمها ثم أكّد."}>{reveal}</Lead>;
  const foot = !o ? undefined : lost ? <LeafButton testID="sale-check" kind="gold" icon="replyWait" label={pending ? "جارٍ التحقق" : "تحقّق من النتيجة"} busy={pending} disabled={offline} onPress={onCheck} />
    : state === "open" ? (
      <View style={{ gap: 4 }}>
        {hidden ? <LeafButton icon="eye" kind="second" label="أظهر المبلغ لتؤكد قبضه" onPress={() => setShown(true)} />
          : <HoldToConfirm prefs={twoActs(prefs)} pending={pending} disabled={offline} testID={"private-deliver-" + o.order_no} icon="" action="تأكيد التسليم" label={`سلّمت القطع وقبضت ${cash(o.total)}`} pendingLabel="يُسجَّل التسليم" onConfirm={() => onDeliver(o)} onWhy={() => say("التسليم يحتاج اتصالاً")} />}
        {fresh && !pending && <LeafButton testID="sale-later" kind="text" label="أسلّمه لاحقاً" onPress={() => { onLater(o); closeRef.current?.(); }} />}
      </View>
    ) : now ? (
      <View style={{ gap: 4 }}><LeafButton testID="sale-new" icon="plus" label="بيع جديد" onPress={onNew} /><LeafButton testID="sale-close" kind="text" label="تم" name="إغلاق" onPress={() => closeRef.current?.()} /></View>
    ) : <LeafButton testID="sale-repeat-this" kind="second" icon="refresh" label="كرّر هذا البيع" disabled={offline} onPress={() => onRepeat(o)} />;
  return (
    <OverPage onClose={onClose} closeRef={closeRef} locked={pending} onLocked={() => say("انتظر نتيجة التسليم")} onLeaf testID="sale-done">
      <LeafPage ground tone={tone} title={title} sub={fresh || now ? undefined : at} lead={lead} foot={foot}>
        {!o ? (late || offline ? <Note testID="sale-late" icon="info" tone="warn" title="سُجّل البيع، ولم تصل تفاصيله بعد" action={<LeafButton testID="sale-read" size="small" kind="second" icon="refresh" label="حدّث" busy={pending} disabled={offline} onPress={onRead} />}>تجده في مبيعاتك حين تصل، فلا تسجّله مرة ثانية.</Note> : <ProductsLoading label="جارٍ قراءة البيع" count={2} />) : (
          <View testID={"private-order-" + o.order_no} style={{ gap: 12 }}>
            {!!trouble && state === "open" && <Note testID="sale-trouble" alert icon={lost ? "replyWait" : "info"} tone={lost ? "warn" : "bad"} title={lost ? "النتيجة غير مؤكدة" : "لم تُسجَّل العملية"}>{trouble.text}</Note>}
            <View>
              {o.order_items.map((i) => {
                const { free, text } = saleItemWords(i, currency);
                return <UnitRow key={i.id} image={pictureOf(null, i.products?.name)} figure={Number(i.qty)} title={i.products?.name ?? "منتج"} note={hidden && !free ? countAr(Number(i.qty), PIECES) : text} noteColor={free ? c.green : undefined} />;
              })}
              {Number(o.discount) > 0 && <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", gap: 12, paddingVertical: 12 }}><L>خصم على السلة</L><L weight={700} color={c.green}>{hidden ? "••••" : "−" + cash(Number(o.discount))}</L></View>}
            </View>
            {!!(o.captain_note || o.note) && <Note icon="note">{o.captain_note || o.note || ""}</Note>}
            {state !== "off" && <Mine open={mine} onToggle={() => setMine(!mine)} note={profit ? "ما عليك للإدارة، وربحك" : "ما عليك للإدارة"} facts={[{ label: "عليك للإدارة", value: hidden ? "••••" : cash(owed) }, profit > 0 && { label: state === "done" ? "ربحك" : "ربحك عند التسليم", value: hidden ? "••••" : cash(profit) }]} />}
            <Rows>
              {state === "done" && <Row testID="sale-share" icon="share" title="شارك الإيصال مع الزبون" note="فيه القطع والمبلغ فقط، دون ربحك" onPress={() => void Share.share({ message: saleShareText(o, currency) }).catch(() => {})} />}
              {state === "open" && !lost && <Row testID="sale-cancel" icon="xc" tone="bad" title="ألغِ هذا البيع" note="تعود القطع إلى المتاح" disabled={offline || pending} onPress={() => setAsking(true)} />}
            </Rows>
          </View>
        )}
      </LeafPage>
      {asking && o && <CancelWindow order={o} pending={pending} onClose={() => setAsking(false)} onCancel={(why) => onCancel(o, why)} />}
    </OverPage>
  );
}

const reasons = ["غيّر الزبون رأيه", "سُجّل خطأً", "سيأخذها في وقت آخر"];
/** A sale is taken back with its reason: the administration reads it, and the pieces return to what he can sell. */
function CancelWindow({ order: o, pending, onClose, onCancel }: { order: Order; pending: boolean; onClose: () => void; onCancel: (why: string) => Promise<void> }) {
  const close = useRef<(() => void) | null>(null), field = useRef<React.ElementRef<typeof TextInput>>(null), [why, setWhy] = useState(""), [missing, setMissing] = useState(false), [problem, setProblem] = useState(""), [sent, setSent] = useState(false);
  useEffect(() => { if (sent && !pending) close.current?.(); }, [sent, pending]);
  const send = () => {
    if (!why.trim()) { setMissing(true); field.current?.focus(); return; }
    setProblem("");
    onCancel(why.trim()).then(() => setSent(true), (e: Error) => setProblem(e.message));
  };
  return (
    <Window testID="sale-cancel-window" title={`إلغاء البيع ${o.order_no}؟`} detail={`تعود ${countAr(saleFirst(o).pieces, PIECES)} إلى المتاح عندك، ولم يُقبض من الزبون شيء.`} onClose={onClose} closeRef={close} closeDisabled={pending}
      footer={<View style={{ gap: 4 }}><LeafButton testID="sale-cancel-go" kind="danger" label={pending ? "يُلغى البيع" : "ألغِ البيع"} busy={pending} soft={!why.trim()} onPress={send} /><LeafButton kind="text" label="أبقِه" disabled={pending} onPress={() => close.current?.()} /></View>}>
      <View style={{ gap: 14 }}>
        {!!problem && <Note alert icon="info" tone="bad" title="لم يُلغَ البيع">{problem}</Note>}
        <View accessibilityRole="radiogroup" accessibilityLabel="أسباب شائعة" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 9 }}>
          {reasons.map((text) => <Chip key={text} role="radio" label={text} on={why === text} onPress={() => { setWhy(text); setMissing(false); }} />)}
        </View>
        <Field ref={field} testID="sale-cancel-why" label="السبب" value={why} maxLength={300} onChangeText={(text) => { setWhy(text); setMissing(false); }} error={missing ? "اكتب السبب ليعرفه من يراجع." : undefined} />
      </View>
    </Window>
  );
}
