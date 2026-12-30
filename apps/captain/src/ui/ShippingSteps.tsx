// The steps of a parcel: what happened to it, what its customer agreed to, the hand-over to the company, the parcel that came back, and the
// page he turns to the company's employee. A step runs once: while its answer is lost nothing else can be recorded, and he asks the server
// what became of it. What he typed and photographed stays until the step is saved, also when he leaves the page and comes back.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AccessibilityInfo, View, useWindowDimensions } from "react-native";
import { Amount, Bill, Chip, Field, HoldButton, L, LeafButton, LeafIcon, LeafPage, Note, Row, Rows, Section, Segments, sizeWithin, useGutter, useLeaf, useLetters, useUITheme, widthOf } from "@naturecare/ui";
import { NetworkError } from "../services/api";
import { failureReasons, defaultBearer, normalizeWaybill, parseLoss, shippingAmounts, waybillOk, type ShippingCompany, type ShippingOp } from "../domain/shipping";
import { PIECES, countAr } from "../domain/arabic";
import { cancelReasons } from "../domain/shipping-flow";
import { eventsOf, feeText, stepLanded, stepLeft, type HandOverBlock, waybillTaken, type ParcelEvent } from "../domain/shipping-parcel";
import { wasCancelled } from "../domain/shipping-desk";
import type { Order } from "../domain/types";
import { buzz } from "./ShippingKit";
import { shippingMotion } from "./ShippingMotion";
import { LeafSay, ParcelHead, ShippingPage, ShippingWindow } from "./ShippingParts";
import { DirectionalSwap } from "./ShippingSwitcher";
import { ShippingReceiptCapture, type ConfirmedReceipt } from "./ShippingReceiptCapture";
import type { ShippingPayload } from "./shippingActions";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
const said = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر التنفيذ، أعد المحاولة.");

// ---- one step at a time ----

export type StepState = { op: ShippingOp; phase: "saving" | "checking" | "unknown" | "failed"; message: string } | null;
export type Step = {
  state: StepState; slow: boolean;
  /** Something is on its way, or its end is not known yet. */ held: boolean; busy: boolean;
  run: (op: ShippingOp, payload: ShippingPayload, first?: { op: ShippingOp; payload: ShippingPayload }) => void;
  check: () => void; clear: () => void;
};
/** Sends one step, and says when its end is not known: a slow answer, or a connection that broke on the way. */
export function useStep({ order, readonly, onRun, onCheck, onDone }: {
  order: Order; readonly: boolean; onRun: (op: ShippingOp, payload: ShippingPayload) => Promise<void>;
  /** The order as the server has it now. */ onCheck: () => Promise<Order | null>; onDone: (op: ShippingOp) => void;
}): Step {
  const [state, setState] = useState<StepState>(null), [slow, setSlow] = useState(false);
  const sent = useRef<{ op: ShippingOp; before: Order } | null>(null), flight = useRef(false), alive = useRef(true), done = useRef(onDone);
  useLayoutEffect(() => { done.current = onDone; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const saving = state?.phase === "saving";
  useEffect(() => { if (!saving) return; const id = setTimeout(() => setSlow(true), shippingMotion.slowHint); return () => clearTimeout(id); }, [saving]);

  const finish = (op: ShippingOp) => { setState(null); setSlow(false); sent.current = null; buzz("success"); done.current(op); };
  const send = async (op: ShippingOp, payload: ShippingPayload, before: Order) => {
    sent.current = { op, before };
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { await Promise.race([onRun(op, payload), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new NetworkError("TIMEOUT")), shippingMotion.timeout); })]); }
    finally { if (timer) clearTimeout(timer); }
  };
  const run: Step["run"] = async (op, payload, first) => {
    if (flight.current || readonly || state?.phase === "unknown" || state?.phase === "checking") return;
    flight.current = true;
    setSlow(false); setState({ op, phase: "saving", message: "" });
    try {
      if (first) await send(first.op, first.payload, order);
      await send(op, payload, first ? { ...order, shipping_stage: "awaiting_confirmation", status_at: undefined } : order);
      if (alive.current) finish(op);
    } catch (e) {
      if (!alive.current) return;
      const lost = e instanceof NetworkError, message = lost ? "" : said(e);
      setState({ op, phase: lost ? "unknown" : "failed", message });
      buzz("error"); AccessibilityInfo.announceForAccessibility?.(message || "لم يصل ردّ الخادم");
    } finally { flight.current = false; }
  };
  const check = async () => {
    const was = sent.current;
    if (!was || flight.current) return;
    flight.current = true; setState({ op: was.op, phase: "checking", message: "" });
    try {
      const now = await onCheck();
      if (!alive.current) return;
      if (!now) throw new Error("NOT_READ");
      if (stepLanded(was.op, was.before, now)) finish(was.op);
      else setState({ op: was.op, phase: "failed", message: "لم يصل التسجيل إلى الخادم، ولم يتغيّر شيء. سجّله من جديد." });
    } catch { if (alive.current) setState({ op: was.op, phase: "unknown", message: "لم نستطع قراءة الطلب من الخادم. تحقّق حين يعود الاتصال." }); }
    finally { flight.current = false; }
  };
  const busy = saving || state?.phase === "checking";
  return { state, slow, busy, held: busy || state?.phase === "unknown", run: (...a) => void run(...a), check: () => void check(), clear: () => { if (!flight.current && state?.phase === "failed") setState(null); } };
}

/** What became of the step, where it was pressed. */
export function StepNote({ step }: { step: Step }) {
  const c = useLeaf(), s = step.state;
  if (!s) return null;
  if (s.phase === "saving") return step.slow ? <L testID="shipping-step-slow" accessibilityLiveRegion="polite" size={14} color={c.muted}>الاتصال بطيء، ننتظر الخادم. ما كتبته محفوظ.</L> : null;
  if (s.phase === "failed") return <Note testID="shipping-step-error" alert tone="bad" icon="unavailable">{s.message}</Note>;
  return (
    <Note testID="shipping-step-unknown" alert tone="warn" icon="replyWait" title="لم يصل ردّ الخادم"
      action={<LeafButton kind="second" size="small" icon="refresh" label="تحقّق" name="تحقّق من نتيجة العملية السابقة" ground={c.paper} busy={s.phase === "checking"} onPress={step.check} testID="shipping-step-check" />}>
      {s.message || "ربما سُجّلت الخطوة وربما لا. تحقّق من نتيجة العملية السابقة أولاً، حتى لا تُسجَّل مرتين."}
    </Note>
  );
}

/** The button of a step: pale while something is missing, and pressing it then says what. */
export function StepButton({ step, label, icon, left, always, danger, readonly, onPress, onMissing, testID = "shipping-submit" }: {
  step: Step; label: string; icon: string; left: string | null; /** What is missing is said from the start. */ always?: boolean; danger?: boolean; readonly: boolean; onPress: () => void; onMissing?: () => void; testID?: string;
}) {
  const c = useLeaf(), [asked, setAsked] = useState(false);
  const press = () => { if (!left) { setAsked(false); onPress(); return; } setAsked(true); buzz("error"); AccessibilityInfo.announceForAccessibility?.("بقي: " + left); onMissing?.(); };
  return (
    <View style={{ gap: 6 }}>
      <LeafButton size="large" kind={danger ? "danger" : "main"} icon={icon} label={label} busy={step.busy} disabled={readonly || step.state?.phase === "unknown"} soft={!!left} hint={left ? "بقي: " + left : undefined} lines={3} onPress={press} testID={testID} />
      {!!left && (always || asked) && <L testID="shipping-step-left" center size={14} color={asked ? c.red : c.muted}>{"بقي: " + left}</L>}
    </View>
  );
}

// ---- «ماذا حدث للطرد؟» ----

const saveWords: Partial<Record<ShippingOp, string>> = {
  contact_no_answer: "سجّل: لم يرد", contact_closed: "سجّل: هاتفه مغلق", contact_other: "سجّل الملاحظة", in_transit: "سجّل: في الطريق", arrived: "سجّل: وصل", delivery_failed: "سجّل أنه تعذّر",
  start_return: "سجّل بدء الإرجاع", reopen: "أعده إلى التأكيد",
};
const noteWords: Partial<Record<ShippingOp, string>> = { contact_other: "ما الذي جرى؟ مطلوب", delivery_failed: "أو اكتب السبب", cancel_by_customer: "أو اكتب السبب", reopen: "لماذا تعيد التأكيد؟ مطلوب" };

export function EventsWindow({ order: o, matchNo, call, chosen, step, amount, figure, readonly, none, onGo, onRestore, onDecision, onClose, closeRef }: {
  order: Order; /** The order that could take this parcel, or the parcel this order could take. */ matchNo?: number; /** He has just called. */ call?: boolean; chosen?: ShippingOp; step: Step;
  /** An amount as he sees it here; null when he hides amounts. */ amount: (n: number) => string | null; /** The same without its currency. */ figure: (n: number) => string; readonly: boolean; /** Why nothing can be recorded. */ none: string;
  /** A step that has a page or a window of its own. */ onGo: (op: ShippingOp) => void; onRestore?: () => void; onDecision?: () => void; onClose: () => void; closeRef: React.MutableRefObject<(() => void) | null>;
}) {
  const c = useLeaf(), events = eventsOf(o, matchNo != null);
  const [op, setOp] = useState<ShippingOp | null>(chosen ?? null), [note, setNote] = useState(""), [asked, setAsked] = useState(false), [paid, setPaid] = useState(false);
  const next = useRef<ShippingOp | null>(null), noteRef = useRef<{ focus: () => void } | null>(null);
  // The server moved the parcel while he was choosing: a step that is no longer possible is not kept on the screen.
  const event = events.find((e) => e.op === op) ?? null, before = ["awaiting_confirmation", "awaiting_handoff"].includes(o.shipping_stage!), a = shippingAmounts(o);
  const pick = (e: ParcelEvent) => {
    if (step.held) return;
    buzz("select"); step.clear();
    if (["confirm", "handoff", "receive_return", "reassign"].includes(e.op)) { next.current = e.op; closeRef.current?.(); return; }
    setOp(e.op); setNote(""); setAsked(false); setPaid(false);
  };
  const back = () => { if (step.busy) return true; if (paid) { setPaid(false); return true; } if (event && !chosen) { setOp(null); step.clear(); return true; } return false; };
  const send = () => { if (!event) return; if (event.op === "cancel_by_customer" && a.prepaid && !a.paid && !paid) { setPaid(true); return; } step.run(event.op, { note: note.trim() }); };
  const left = event ? stepLeft(event.op, { waybill: "", note, loss: "0" }) : null, title = call ? "كيف كانت المكالمة؟" : before ? "ماذا حدث مع الزبون؟" : "ماذا حدث للطرد؟";
  const reasons = event?.op === "delivery_failed" ? failureReasons : event?.op === "cancel_by_customer" ? cancelReasons : null, total = amount(a.total);
  const footer = !event ? (wasCancelled(o) && onRestore ? <LeafButton size="large" icon="undo" label="أعده إلى العمل" onPress={onRestore} /> : <LeafButton size="large" kind="second" label="رجوع دون تسجيل" onPress={() => closeRef.current?.()} testID="shipping-events-back" />)
    : paid ? (
      <View style={{ gap: 8 }}>
        <LeafButton size="large" kind="danger" icon="xc" label="لم يحوّل، ألغِ الطلب" busy={step.busy} disabled={readonly || step.state?.phase === "unknown"} onPress={send} testID="shipping-cancel-unpaid" />
        <LeafButton kind="second" label="ربما حوّل، أبقه" disabled={step.busy} onPress={() => closeRef.current?.()} />
      </View>
    ) : event.op === "deliver" ? (
      <HoldButton testID="shipping-submit" icon="checkc" label={a.prepaid ? "استلمه الزبون، دون تحصيل" : `استلمه الزبون ودفع ${total ?? "ثمنه"} للشركة`} busyLabel="يُسجَّل الاستلام" busy={step.busy} disabled={readonly || step.state?.phase === "unknown"}
        onDone={send} onHaptic={(kind) => buzz(kind === "done" ? "success" : "select")} />
    ) : <StepButton key={event.op} step={step} readonly={readonly} danger={event.op === "cancel_by_customer"} icon={event.op === "cancel_by_customer" ? "xc" : "check"} label={event.op === "cancel_by_customer" ? "ألغِ الطلب " + o.order_no : saveWords[event.op] ?? "سجّله"} left={left}
      onMissing={() => { setAsked(true); if (!reasons) noteRef.current?.focus(); }} onPress={send} />;
  return (
    <ShippingWindow title={paid ? "هل خرج المبلغ من حساب الزبون؟" : title} detail={`${o.customer_name}، الطلب ${o.order_no}`} testID="shipping-events" closeRef={closeRef} closeDisabled={step.busy} back={back} footer={footer}
      onClose={() => { onClose(); if (next.current) onGo(next.current); }}>
      <DirectionalSwap index={paid ? 2 : event ? 1 : 0}>
        {paid ? (
          <View style={{ gap: 14 }}>
            <L>معه رمز دفع لهذا الطلب. إن حوّل فلا تلغِه، بل اطلب قراراً من الإدارة.</L>
            <StepNote step={step} />
            {!!onDecision && <LeafButton kind="text" icon="msg" label="اطلب قراراً من الإدارة" onPress={onDecision} />}
          </View>
        ) : !events.length ? <Note testID="shipping-no-ops" icon="info" title="لا خطوات بعد هذه المرحلة">{none}</Note> : !event ? (
          <View>
            <L color={c.muted} style={{ marginBottom: 6 }}>{call ? "الاتصال وحده لم يغيّر شيئاً. اختر ما حدث، أو ارجع دون تسجيل." : "لا يُسجَّل شيء قبل أن تختار ثم تحفظ."}</L>
            <StepNote step={step} />
            <Rows>{events.map((e) => <Row key={e.op} testID={"shipping-op-" + e.op} title={e.title} note={e.note} icon={e.icon} tone={e.tone} disabled={readonly} onPress={() => pick(e)} />)}</Rows>
          </View>
        ) : (
          <View style={{ gap: 16 }}>
            <Row title={event.title} note={event.note} icon={event.icon} tone={event.tone} end={chosen || step.held ? undefined : <LeafButton kind="text" size="small" label="غيّر" name="اختر حدثاً آخر" onPress={() => { setOp(null); step.clear(); }} testID="shipping-event-change" />} />
            {event.op === "deliver" && (a.prepaid ? <Note icon="shield" title="لا يدخل رصيد الشحن شيء">{`دفع الزبون ${total ?? "ثمنه"} للإدارة قبل الشحن. أجرتك محفوظة.`}</Note> : (
              <>
                <Bill testID="shipping-deliver-bill" facts={[{ label: "دفع الزبون للشركة", value: figure(a.total) }, a.collection != null && { label: "تدفع لك الشركة", value: figure(a.total - a.collection) }, { label: "ثمن المنتجات", value: "يصير عليك للإدارة", words: true }]} />
                <Note tone="warn" icon="info">سجّله بعد أن تتأكد من الشركة أو الزبون. لا تراجع عنه من الهاتف.</Note>
              </>
            ))}
            {!!reasons && (
              <View>
                <Section first title={event.op === "delivery_failed" ? "ما الذي منع التسليم؟" : "لماذا ألغى؟"} />
                <View testID="shipping-reasons" accessibilityRole="radiogroup" accessibilityLabel={event.op === "delivery_failed" ? "سبب التعذّر" : "سبب الإلغاء"} style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
                  {reasons.map((r) => <Chip key={r} role="radio" label={r} on={note.trim() === r} disabled={step.held} onPress={() => { buzz("select"); setNote(note.trim() === r ? "" : r); }} />)}
                </View>
              </View>
            )}
            {event.op === "cancel_by_customer" && <Note icon="info">يخرج من الشحن، وتبقى قطعه في مخزونك. تستطيع إعادته إلى العمل من «انتهت».</Note>}
            {event.op === "start_return" && matchNo != null && <Note tone="info" icon="tag" title={`قبل أن يرجع: الطلب ${matchNo} يريد المنتجات نفسها`}
              action={<LeafButton kind="second" size="small" icon="tag" label="استبدال المستلم" ground={c.paper} onPress={() => { next.current = "reassign"; closeRef.current?.(); }} />}>إن أعطيته الطرد فلا إرجاع ولا أجور.</Note>}
            <Field ref={noteRef as never} testID={reasons ? "shipping-reason" : "shipping-note"} label={noteWords[event.op] ?? "ملاحظة، اختيارية"} multiline maxLength={300} value={note} onChangeText={(v) => { setNote(v); step.clear(); }} editable={!step.held} error={asked && left ? left : undefined} />
            <StepNote step={step} />
          </View>
        )}
      </DirectionalSwap>
    </ShippingWindow>
  );
}

// ---- «ماذا وافق عليه الزبون؟» ----

export function ConfirmWindow({ order: o, phone, place, step, money, readonly, onCall, onClose, closeRef }: {
  order: Order; phone: string; place: string; step: Step; /** The amount in full: he reads it out to the customer. */ money: (n: number) => string; readonly: boolean; onCall?: () => void; onClose: () => void; closeRef: React.MutableRefObject<(() => void) | null>;
}) {
  const c = useLeaf(), [infoOk, setInfo] = useState(false), [amountOk, setAmount] = useState(false), a = shippingAmounts(o), was = o.shipping_stage === "awaiting_handoff" ? Number(o.shipping_confirmed_total) : null;
  // He agrees to the amount that stands here: another one, and the tick is taken back.
  const [seen, setSeen] = useState(a.total);
  if (seen !== a.total) { setSeen(a.total); setAmount(false); }
  const toggle = (set: (v: boolean) => void, on: boolean) => { if (step.held) return; buzz("select"); step.clear(); set(!on); };
  const save = () => step.run("confirm", { note: "", infoOk, amountOk }, was == null ? undefined : { op: "reopen", payload: { note: `تغيّر المبلغ من ${money(was)} إلى ${money(a.total)}` } });
  return (
    <ShippingWindow title="ماذا وافق عليه الزبون؟" detail={`${o.customer_name}، الطلب ${o.order_no}`} testID="shipping-confirm" closeRef={closeRef} closeDisabled={step.busy} onClose={onClose}
      footer={<StepButton step={step} readonly={readonly} icon="check" label="سجّل موافقته" left={stepLeft("confirm", { waybill: "", note: "", loss: "0", infoOk, amountOk })} onPress={save} />}>
      <View style={{ gap: 14 }}>
        <View style={[row, { gap: 12, justifyContent: "space-between" }]}>
          <L color={c.muted} style={{ flex: 1 }}>اقرأها عليه كما هي هنا.</L>
          {!!onCall && <LeafButton kind="second" size="small" icon="phone" label="اتصل به" onPress={onCall} />}
        </View>
        <Rows ground>
          <Row testID="shipping-check-info" mark="check" on={infoOk} disabled={step.held} title="الاسم والهاتف والمحافظة صحيحة" note={`${o.customer_name}، ${phone}\n${place ? place + ". " : ""}يستلم من فرع الشركة، لا من منزله`} onPress={() => toggle(setInfo, infoOk)} />
          <Row testID="shipping-check-amount" mark="check" on={amountOk} disabled={step.held} title={a.prepaid ? `يدفع ${money(a.total)} للإدارة بشام كاش قبل الشحن` : `يدفع ${money(a.total)} للشركة عند الاستلام`}
            note={was != null ? "وافق سابقاً على " + money(was) : `منتجات ${money(a.products)}، شحن ${money(a.shipping)}${a.collection ? "، رسوم تحصيل " + money(a.collection) : ""}`} onPress={() => toggle(setAmount, amountOk)} />
        </Rows>
        <StepNote step={step} />
      </View>
    </ShippingWindow>
  );
}

// ---- «سلّم الطرد» ----

/** What he typed and photographed for a hand-over, by order: it waits for him while the app is open. */
const drafts = new Map<string, { waybill: string; receipt: ConfirmedReceipt | null }>();

export function HandOverPage({ order: o, all, company, place, step, says, readonly, block, onBlock, onShow, onClose, closeRef }: {
  order: Order; all: Order[]; company: ShippingCompany | undefined; place: string[]; step: Step; /** What he tells the employee. */ says: string; readonly: boolean;
  /** Why the server would refuse it now, and the way to what comes first. */ block: HandOverBlock | null; onBlock?: () => void; onShow: () => void; onClose: () => void; closeRef: React.MutableRefObject<(() => void) | null>;
}) {
  const c = useLeaf(), [first] = useState(() => drafts.get(o.id)), [waybill, setWaybill] = useState(first?.waybill ?? ""), [receipt, setReceipt] = useState(first?.receipt ?? null), [uploading, setUploading] = useState(false), [asked, setAsked] = useState(false);
  useEffect(() => { if (waybill || receipt) drafts.set(o.id, { waybill, receipt }); else drafts.delete(o.id); }, [o.id, waybill, receipt]);
  const name = company?.name || "الشركة", short = company ? company.name.split(/\s+/)[0] : "الشركة", taken = waybillTaken(waybill, o, all), wayRef = useRef<{ focus: () => void } | null>(null);
  const code = normalizeWaybill(waybill), left = stepLeft("handoff", { waybill, note: "", loss: "0", receiptId: receipt?.receipt.id ?? null }) ?? (taken ? "راجع رقم البوليصة" : null);
  const save = () => step.run("handoff", { waybill: code, note: "", receiptId: receipt?.receipt.id ?? null });
  if (block) return (
    <ShippingPage title={"سلّم الطرد " + o.order_no} testID="shipping-handover" onClose={onClose} closeRef={closeRef}>
      <LeafPage ground tone="stop" title={"سلّم الطرد " + o.order_no} sub={`${o.customer_name}${place[0] ? "، إلى " + place[0] : ""}`}
        lead={<><ParcelHead no={o.order_no} name={o.customer_name} place={place} line={piecesOf(o)} /><LeafSay testID="shipping-handover-blocked" icon="unavailable" title={block.title} say={block.say} /></>}
        foot={onBlock && !readonly ? <LeafButton size="large" icon={block.act === "payment" ? "wallet" : "check"} label={block.label} onPress={onBlock} testID="shipping-handover-first" /> : undefined}>
        <Note icon="bag" title="أبقِ الطرد معك">{block.keep}</Note>
      </LeafPage>
    </ShippingPage>
  );
  return (
    <ShippingPage title={"سلّم الطرد " + o.order_no} testID="shipping-handover" onClose={onClose} closeRef={closeRef} closeDisabled={step.busy || uploading}>
      <LeafPage ground title={"سلّم الطرد " + o.order_no} sub={`${o.customer_name}${place[0] ? "، إلى " + place[0] : ""}`}
        lead={<>
          <ParcelHead no={o.order_no} name={o.customer_name} place={place} line={piecesOf(o)} />
          <LeafSay icon="truck" title={"سلّمه لموظف " + short} say={says} />
          <View style={{ marginTop: 16 }}><LeafButton kind="dew" size="large" icon="eye" label="اعرض له البيانات بخط كبير" onPress={onShow} testID="shipping-show-employee" /></View>
        </>}
        foot={<StepButton step={step} always readonly={readonly} icon="truck" label={"استلمه الموظف" + (waybillOk(waybill) ? " ببوليصة " + code : "")} left={uploading ? "تصل صورة الإشعار إلى الخادم" : left} onPress={save}
          onMissing={() => { setAsked(true); if (receipt) wayRef.current?.focus(); }} />}>
        <View style={{ gap: 18 }}>
          <ShippingReceiptCapture order={o} kind="handoff" value={receipt} onChange={(v) => { setReceipt(v); step.clear(); }} onBusy={setUploading} readonly={readonly || step.held} error={asked && !receipt && !uploading ? "صوّر إشعار الشركة أولاً" : ""} />
          <Field ref={wayRef as never} testID="shipping-waybill" ltr label="رقم البوليصة" placeholder="كما هو على الوصل" value={waybill} editable={!step.held && !readonly} maxLength={60} autoCapitalize="characters" autoCorrect={false}
            onChangeText={(t) => { setWaybill(normalizeWaybill(t).replace(/\s+/g, "")); step.clear(); }} error={taken || (asked && receipt && !waybillOk(waybill) ? "3 خانات على الأقل، كما هو على الوصل" : undefined)}
            help={waybillOk(waybill) ? "قارنه بالصورة قبل أن تغادر الفرع" : "الأرقام العربية تتحوّل وحدها، والفراغات تُحذف"} />
          <L size={14} color={c.muted}>{`ما كتبته وصورته يبقى إن خرجت من هنا. لا يدخل رصيد الشحن شيء حتى يستلم الزبون طرده من ${name}.`}</L>
          <StepNote step={step} />
        </View>
      </LeafPage>
    </ShippingPage>
  );
}
/** The hand-over was saved: nothing of it waits any more. */
export const forgetDraft = (id: string) => { drafts.delete(id); };
const piecesOf = (o: Order) => { const n = (o.order_items ?? []).reduce((sum, i) => sum + i.qty, 0); return n ? countAr(n, PIECES) : undefined; };

// ---- «الطرد الراجع» ----

export function ReturnPage({ order: o, company, place, step, matchNo, readonly, onReassign, onClose, closeRef }: {
  order: Order; company: ShippingCompany | undefined; place: string[]; step: Step; matchNo?: number; readonly: boolean; onReassign: () => void; onClose: () => void; closeRef: React.MutableRefObject<(() => void) | null>;
}) {
  const c = useLeaf(), [paid, setPaid] = useState<boolean | null>(null), [loss, setLoss] = useState(""), [bearer, setBearer] = useState(defaultBearer(company)), [note, setNote] = useState(""), [asked, setAsked] = useState(false), lossRef = useRef<{ focus: () => void } | null>(null);
  const left = stepLeft("receive_return", { waybill: "", note, loss, paid });
  // Nothing was paid: nothing is lost, and the company's own rule for a loss stands as it is.
  const save = () => step.run("receive_return", { note: note.trim(), bearer: paid ? bearer : defaultBearer(company), loss: paid ? parseLoss(loss) ?? 0 : 0 });
  const missing = () => { setAsked(true); buzz("error"); if (paid) lossRef.current?.focus(); };
  return (
    <ShippingPage title={"الطرد الراجع " + o.order_no} testID="shipping-return" onClose={onClose} closeRef={closeRef} closeDisabled={step.busy}>
      <LeafPage ground tone="wait" title={"الطرد الراجع " + o.order_no} sub={[company?.name, o.waybill_no ? "بوليصة " + o.waybill_no : ""].filter(Boolean).join("، ")}
        lead={<>
          <ParcelHead no={o.order_no} name={o.customer_name} place={place} line={"لم يستلم طرده" + (piecesOf(o) ? "، " + piecesOf(o) : "")} />
          <LeafSay icon="unpack" title="افحص القطع قبل أن تغادر الفرع" say="تعود كلها إلى مخزونك. إن نقصت قطعة أو تلفت فاطلب قراراً من الإدارة قبل أن تسجّل." />
        </>}
        foot={<View style={{ gap: 6 }}>
          <HoldButton testID="shipping-submit" icon="unpack" label="أعد القطع إلى مخزوني" busyLabel="تعود القطع إلى مخزونك" busy={step.busy} disabled={readonly || !!left || step.state?.phase === "unknown"} onWhy={left ? missing : undefined} onDone={save} onHaptic={(kind) => buzz(kind === "done" ? "success" : "select")} />
          {!!left && <L testID="shipping-step-left" center size={14} color={asked ? c.red : c.muted}>{"بقي: " + left}</L>}
        </View>}>
        <View style={{ gap: 18 }}>
          {matchNo != null && <Note tone="info" icon="tag" title={`الطلب ${matchNo} يريد المنتجات نفسها`} action={<LeafButton kind="second" size="small" icon="tag" label="استبدال المستلم" ground={c.paper} onPress={onReassign} />}>إن أعطيته الطرد وهو عند الشركة، فلا إرجاع ولا أجور.</Note>}
          <View>
            <Section first title="هل دفعت للشركة مقابل الإرجاع؟" />
            <Segments role="radio" label="هل دفعت للشركة مقابل الإرجاع؟" value={paid == null ? "" : paid ? "yes" : "no"} disabled={step.held} onChange={(k) => { buzz("select"); setPaid(k === "yes"); step.clear(); }}
              items={[{ key: "no", label: "لم أدفع", testID: "shipping-loss-none" }, { key: "yes", label: "دفعت", testID: "shipping-loss-paid" }]} />
          </View>
          {paid && <>
            <Field ref={lossRef as never} testID="shipping-loss" figures label="المبلغ الذي دفعته من جيبك" unit="ل.س" value={loss} keyboardType="decimal-pad" inputMode="decimal" maxLength={13} editable={!step.held} onChangeText={(v) => { setLoss(feeText(v)); step.clear(); }} error={asked && left ? left : undefined} />
            <View>
              <Section first title="من يتحمّله؟" />
              <Rows role="radiogroup" label="من يتحمّل المبلغ">
                <Row testID="shipping-bearer-naturecare" mark="radio" on={bearer === "naturecare"} disabled={step.held} title="NatureCare تعوّضني" note="تصل للإدارة لتضيفه إلى مستحقك" onPress={() => { buzz("select"); setBearer("naturecare"); }} />
                <Row testID="shipping-bearer-captain" mark="radio" on={bearer === "captain"} disabled={step.held} title="أتحمّله أنا" note="لا يُعوَّض، ولا يزيد رصيد الشحن" onPress={() => { buzz("select"); setBearer("captain"); }} />
              </Rows>
            </View>
          </>}
          <Field testID="shipping-note" label="ملاحظة، اختيارية" multiline maxLength={300} value={note} onChangeText={setNote} editable={!step.held} />
          <StepNote step={step} />
        </View>
      </LeafPage>
    </ShippingPage>
  );
}

// ---- «بيانات الطرد»: he turns the phone to the company's employee ----

export function EmployeePage({ order: o, phone, place, collects, currency, onClose }: {
  order: Order; phone: string; place: string[]; /** What the company collects, in full; null: paid in advance. */ collects: number | null; currency: string; onClose: () => void;
}) {
  const c = useLeaf(), closeRef = useRef<(() => void) | null>(null), rename = o.receipt_update_pending, { width } = useWindowDimensions(), gutter = useGutter();
  // A number he reads off this phone stands whole on one line, whatever the size of the letters.
  const { textScale = 1 } = useUITheme(), letters = Math.min(1.2, useLetters() / textScale) * textScale;
  const line = (label: string, value: string, ltr?: boolean, most = 30) => { const size = ltr ? sizeWithin(widthOf(value) * 1.08, Math.min(width, 760) - gutter * 2, most, letters) : most; return (
    <View key={label} accessible accessibilityLabel={`${label}: ${value}`}>
      <L color={c.muted}>{label}</L>
      <L weight={800} size={size} maxFontSizeMultiplier={1.2} numberOfLines={ltr ? 1 : undefined} style={ltr ? { writingDirection: "ltr", textAlign: "right" } : undefined}>{value}</L>
    </View>
  ); };
  return (
    <ShippingPage title="بيانات الطرد" testID="shipping-employee" onClose={onClose} closeRef={closeRef}>
      <LeafPage ground title={rename ? "تعديل اسم المستلم" : "طرد للشحن"} sub={"الطلب " + o.order_no}
        lead={<View accessible style={{ paddingBottom: 8 }}>
          <L color="#FFFFFF" style={{ opacity: 0.9 }}>{collects != null ? "حصّلوا من الزبون" : "التحصيل"}</L>
          {collects != null ? <Amount value={collects} currency={currency} size={48} room={width - gutter * 2} color="#FFFFFF" quick /> : <L weight={800} size={34} color="#FFFFFF" maxFontSizeMultiplier={1.1}>لا تحصّلوا شيئاً</L>}
          {collects == null && <L color="#FFFFFF" style={{ opacity: 0.9 }}>مدفوع مسبقاً</L>}
        </View>}
        foot={<LeafButton size="large" kind="second" label="انتهيت" onPress={() => closeRef.current?.()} />}>
        <View style={{ gap: 20 }}>
          {rename && !!o.waybill_no && line("رقم البوليصة", o.waybill_no, true)}
          {line(rename ? "الاسم الجديد" : "المستلم", o.customer_name)}
          {line("الهاتف", phone, true)}
          {!!place[0] && line("المحافظة", place.filter(Boolean).join("، "), false, 24)}
          {rename && <View style={[row, { gap: 9, alignItems: "flex-start" }]}><View style={{ paddingTop: 4 }}><LeafIcon name="tag" size={19} color={c.warn} /></View><L style={{ flex: 1 }}>الاسم على الإشعار ما زال القديم. غيّروه إلى هذا الاسم.</L></View>}
        </View>
      </LeafPage>
    </ShippingPage>
  );
}
