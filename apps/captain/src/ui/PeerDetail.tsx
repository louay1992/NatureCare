// One operation with another captain, on one page from the moment it is sent until it is over: what he is to do now leads, what he counted
// himself stands on the goods or the amount, and only his own count that agrees can be held to receive it.
import React, { useContext, useEffect, useRef, useState } from "react";
import { Share, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Bill, Chip, Field, GoodsCount, GoodsRow, Ground, Happenings, L, LeafButton, LeafIcon, LeafPage, LeafSay, Mark, Note, PageScroll, PaperPage, Road, Row, Rows, Squeeze, leaf, unbroken, useLeaf, useToast } from "@naturecare/ui";
import { api } from "../services/api";
import { money } from "../domain/model";
import { kinds, kindsIn, pieces, piecesOf } from "../domain/goods";
import { when } from "../domain/operations34";
import { disputeSummary, peerActualAmount, peerStatus, type PeerAction, type PeerContext, type PeerDetails, type PeerSubmission } from "../domain/peer-transfers";
import { countDeal, dealEvent, dealLead, dealOf, dealTitle, didIt, disputeNote, firstName } from "../domain/peers";
import { DealGoods, EyeTool, dealSaid, noAnswer, pictureOfItem, together } from "./dealParts";
import { HoldToConfirm } from "./DeliveryConfirm";
import { LinesSkeleton, NotLoaded, NotMore, Part, useTick } from "./goodsParts";
import { useInner, Win } from "./InnerPage";
import { PeerProof } from "./PeerProof";
import { UiContext } from "./primitives";

type Op = { is: "idle" } | { is: "saving"; action: PeerAction } | { is: "refused" | "unknown"; action: PeerAction; why: string };
const GAPS = { stock: ["نقص في العدد", "قطعة تالفة", "صنف مختلف"], cash: ["المبلغ أقل", "المبلغ أكثر", "ورقة تالفة"] }, NOT_DONE = ["لم يحدث التسليم", "أُرسلت بالخطأ", "تعذّر أن نلتقي"];
const plainAmount = (n: number) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });

export function PeerDetail({ id, given, hidden, readonly, setBusy, onChanged, onCorrect, onRepeat }: {
  id: string; /** Known already: it has just been sent. */ given?: PeerDetails; hidden: boolean; readonly: boolean; setBusy: (busy: boolean) => void; onChanged: () => void;
  onCorrect: (detail: PeerDetails) => void; onRepeat: (detail: PeerDetails) => Promise<void>;
}) {
  const [detail, set] = useState<PeerDetails | undefined>(given), [error, fail] = useState(""), [turn, again] = useState(0), known = useRef(!!given);
  useEffect(() => {
    if (known.current) { known.current = false; return; }
    let live = true;
    api.peerDetails(id).then((x) => { if (live) set(x); }).catch((e) => { if (live) fail(dealSaid(e)); });
    return () => { live = false; };
  }, [id, turn]);
  if (!detail) return <Reading title="العملية" what="العملية" error={error} onRetry={() => { fail(""); again(turn + 1); }} />;
  return <Deal detail={detail} hidden={hidden} readonly={readonly} setBusy={setBusy} onDetail={(next) => { set(next); onChanged(); }} onCorrect={() => onCorrect(detail)} onRepeat={() => onRepeat(detail)} />;
}
/** The page while its operation is read, or when it did not come. */
export function Reading({ title, what, error, onRetry }: { title: string; what: string; error: string; onRetry: () => void }) {
  useInner({ light: false });
  return <PaperPage title={title}><PageScroll>{error ? <NotLoaded testID="peer-error" what={what} why={error} onRetry={onRetry} /> : <LinesSkeleton testID="peer-waiting" count={6} label={`نحمّل ${what}`} />}</PageScroll></PaperPage>;
}

function Deal({ detail, hidden, readonly, setBusy, onDetail, onCorrect, onRepeat }: { detail: PeerDetails; hidden: boolean; readonly: boolean; setBusy: (busy: boolean) => void; onDetail: (next: PeerDetails) => void; onCorrect: () => void; onRepeat: () => Promise<void> }) {
  const c = useLeaf(), { prefs } = useContext(UiContext), toast = useToast(), tick = useTick(), d = dealOf(detail), cash = d.kind === "cash", other = firstName(d.who);
  const [op, setOp] = useState<Op>({ is: "idle" }), [open, show] = useState<"" | "handover" | "dispute" | "no">(""), [seen, see] = useState(false), [repeating, repeat] = useState(false), [refused, refuse] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({}), [writing, setWriting] = useState<string[]>([]), [amount, setAmount] = useState("");
  const [mine, setMine] = useState<PeerContext>(), [mineError, failMine] = useState(""), [turn, again] = useState(0);
  const attempt = useRef<PeerSubmission | undefined>(undefined), flight = useRef(false), alive = useRef(true), counted = useRef<React.ElementRef<typeof TextInput>>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const can = (action: PeerAction) => detail.actions.includes(action), counting = d.state === "wait" && d.in && can("accept"), busy = op.is === "saving", shown = !hidden || seen;
  const plain = (n: number) => money(n, detail.currency), m = (n: number | null) => (shown ? plain(Number(n)) : "••••"), what = cash ? m(detail.amount) : piecesOf(detail.units);
  // What the amount does to his custody is read before he may confirm it.
  const previews = cash && counting && !readonly;
  useEffect(() => {
    if (!previews) return;
    let live = true;
    api.peerContext("cash").then((x) => { if (live) { setMine(x); failMine(""); } }).catch((e) => { if (live) failMine(dealSaid(e)); });
    return () => { live = false; };
  }, [previews, turn]);
  useInner({ light: true, onBack: () => flight.current || undefined });

  const events = detail.events, reported = events.find((x) => x.action === "dispute")?.payload, came = new Map((d.state === "diff" ? reported?.items ?? [] : []).map((x) => [x.product_id, x.qty]));
  const count = countDeal(detail.items, counts), figure = (() => { try { return amount.trim() ? Number(peerActualAmount(amount)) : null; } catch { return null; } })(), gap = figure === null ? 0 : figure - Number(detail.amount);
  const own = !!mine && !mine.currency_mismatch && mine.currency === detail.currency;

  async function run(action: PeerAction, payload: Record<string, unknown> = {}) {
    if (flight.current || readonly) return;
    const json = JSON.stringify(payload);
    if (!attempt.current || attempt.current.action !== action || JSON.stringify(attempt.current.payload) !== json) attempt.current = { id: detail.id, request: randomUUID(), revision: detail.revision, action, payload };
    const x = attempt.current;
    flight.current = true; setOp({ is: "saving", action }); setBusy(true);
    const done = (next: PeerDetails, sure: boolean) => {
      attempt.current = undefined; setOp({ is: "idle" }); show(""); setCounts({}); setWriting([]); setAmount(""); onDetail(next);
      const after = dealOf(next);
      if (!sure && after.state === d.state && after.handed === d.handed) return;
      const says = after.state === "done" ? (after.in ? `${cash ? "دخل عهدتك" : "دخلت مخزونك"} ${cash ? m(next.amount) : pieces(next.units)}` : "تم الاستلام") : action === "handover" ? `سُجّل التسليم. بانتظار ${other}` : action === "dispute" ? `وصل بلاغك إلى ${other} والإدارة` : action === "reject" ? "رُفضت العملية، ولم يدخل حسابك شيء" : action === "cancel" ? `عاد ${cash ? "المبلغ" : "المحجوز"} إلى المتاح عندك` : "";
      if (says) toast.show({ title: says, meaning: "done" });
    };
    try {
      await api.peerAction(x.id, x.request, x.revision, x.action, x.payload);
      const next = await api.peerDetails(detail.id);
      if (alive.current) done(next, true);
    } catch (e) {
      if (!alive.current) return;
      // The record as the server holds it now settles most lost answers, and after a refusal the next attempt uses its revision.
      let now: PeerDetails | undefined;
      try { now = await api.peerDetails(detail.id); } catch { /* The same request remains available for a retry. */ }
      if (!alive.current) return;
      if (noAnswer(e)) { if (now && now.revision > detail.revision) done(now, true); else setOp({ is: "unknown", action, why: now ? "لم يصل طلبك إلى الخادم، ولم يتغيّر شيء. أعده." : "لا نعرف بعد هل سُجّلت. أعدها كما هي، ولن تُسجَّل مرتين." }); }
      else { setOp({ is: "refused", action, why: dealSaid(e) }); if (now && now.revision !== detail.revision) { attempt.current = undefined; show(""); onDetail(now); } }
    } finally { flight.current = false; setBusy(false); }
  }
  const told = op.is === "refused" || op.is === "unknown" ? <Note testID="peer-error" alert icon={op.is === "unknown" ? "hourglass" : "unavailable"} tone={op.is === "unknown" ? "warn" : "bad"} title={op.is === "unknown" ? "لم يصل جواب الخادم" : "لم تُسجَّل"}>{op.why}</Note> : null;
  const summary = [`NatureCare، ${d.state === "done" ? "إيصال استلام" : d.state === "off" ? "سجل عملية" : "إشعار إرسال وحجز"}`, detail.reference, `من ${detail.sender_name} إلى ${detail.receiver_name}`, cash ? m(detail.amount) : pieces(detail.units), peerStatus[detail.status].label, when(detail.updated_at)].join("\n");
  const share = async () => { try { await Share.share({ message: summary }); } catch { toast.show({ title: "تعذّرت المشاركة", meaning: "problem" }); } };
  const put = (item: string, n: number | undefined) => { tick(); setCounts((all) => { const next = { ...all }; if (n === undefined) delete next[item]; else next[item] = n; return next; }); if (op.is !== "idle") setOp({ is: "idle" }); };
  // «لم يصلني شيء»: the count of what came is nothing, and only the reason is left to say.
  const nothing = () => { if (cash) setAmount("0"); else { setCounts(Object.fromEntries(detail.items.map((x) => [x.product_id, 0]))); setWriting([]); } show("dispute"); };

  const line = (x: PeerDetails["items"][number]) => {
    const n = counts[x.product_id], done = n != null, wrong = done && n !== x.qty, written = writing.includes(x.product_id);
    return (
      <GoodsRow key={x.product_id} testID={`peer-line-${x.product_id}`} title={x.name} label={`اكتب ما وصلك من ${x.name}`} disabled={busy || readonly} onPress={() => { if (!written) setWriting([...writing, x.product_id]); if (!done) put(x.product_id, Math.max(0, x.qty - 1)); }}
        block={{ image: pictureOfItem(x), figure: x.qty, times: true, tone: wrong ? "low" : "ok" }}
        bits={done ? (wrong ? [{ text: n < x.qty ? `ينقص ${x.qty - n}` : `يزيد ${n - x.qty}`, tone: "warn", strong: true }] : ["وصل كاملاً"]) : undefined}
        end={<Squeeze testID={`peer-came-${x.product_id}`} accessibilityRole="checkbox" accessibilityState={{ checked: done, disabled: busy || readonly }} aria-checked={done} accessibilityLabel={wrong ? `${x.name}، وصل ${n} من ${x.qty}. المس لتتراجع` : `وصل كاملاً: ${x.name}`} disabled={busy || readonly} onPress={() => { if (done) { put(x.product_id, undefined); setWriting(writing.filter((y) => y !== x.product_id)); } else put(x.product_id, x.qty); }} face={{ width: 56, height: 52, alignItems: "center", justifyContent: "center" }}>{wrong ? <View style={[{ width: 30, height: 30, alignItems: "center", justifyContent: "center", backgroundColor: c.warnFill }, leaf("check")]}><LeafIcon name="flag" size={19} color={c.warn} /></View> : <Mark kind="check" on={done} />}</Squeeze>}>
        {done && (wrong || written) && <View style={{ alignItems: "flex-start", paddingTop: 8 }}><GoodsCount wide testID={`peer-actual-${x.product_id}`} name={x.name} value={n} max={2147483647} disabled={busy || readonly} onChange={(value) => put(x.product_id, value)} /></View>}
      </GoodsRow>
    );
  };
  const road = d.state === "off" ? undefined : d.in ? <Road icon={cash ? "cash" : "boxes"} arrived={d.state === "done"} from={{ name: other, does: d.state === "done" ? "أعطاك" : d.handed ? "سلّمك" : "يعطيك" }} to={{ name: "أنت", does: d.state === "done" ? "استلمت" : cash ? "تعدّه" : "تعدّها" }} />
    : <Road icon={cash ? "cash" : "boxes"} arrived={d.state === "done"} from={{ name: "أنت", does: d.state === "done" ? "أعطيت" : d.handed ? "سلّمت" : "تعطي" }} to={{ name: other, does: d.state === "done" ? "استلم" : cash ? "يعدّه" : "يعدّها" }} />;
  const say = dealLead(d), sentence = say.sentence ?? (d.state === "done" ? `سُجّلت مرة واحدة ${when(detail.updated_at).replace("، ", " ")}.` : undefined), reason = d.state === "off" || d.state === "diff" ? events.find((x) => ["dispute", "reject", "cancel", "reverse", "admin_return"].includes(x.action))?.note : undefined;
  const lead = <LeafSay testID={d.state === "done" ? "peer-receipt" : undefined} top={road} {...(cash ? { label: say.word, figure: shown ? plainAmount(Number(detail.amount)) : "••••", unit: shown ? detail.currency : undefined } : { word: together(say.word, d.who) })} sentence={sentence} />;
  const no = can("reject") || can("cancel"), agreed = cash ? figure !== null && gap === 0 : count.same;
  const foot = counting ? <>
    {agreed ? <HoldToConfirm prefs={{ ...prefs, deliveryHold: "3" }} pending={busy && op.action === "accept"} disabled={readonly || busy || (cash && !own)} onConfirm={() => void run("accept")} action="تأكيد الاستلام الفعلي" label={`استلمت ${what} من ${d.who}`} pendingLabel="يُسجَّل الاستلام" testID="peer-accept-hold" />
      : cash ? (figure === null ? <LeafButton soft disabled={readonly} label="اكتب ما عددته أولاً" onPress={() => counted.current?.focus()} /> : <LeafButton testID="peer-report" icon="flag" disabled={readonly} label={shown ? `أبلغ عن فرق ${plain(Math.abs(gap))}` : "أبلغ عن الفرق"} onPress={() => show("dispute")} />)
        : count.all ? <LeafButton testID="peer-report" icon="flag" disabled={readonly} label={`أبلغ عن الفرق في ${kindsIn(count.off.length)}`} onPress={() => show("dispute")} /> : <LeafButton soft disabled={readonly} label={`عدّ كل الأصناف: ${count.counted} من ${count.of}`} onPress={() => toast.show({ title: `بقي ${kinds(count.of - count.counted)} لم تعدّ${count.of - count.counted === 1 ? "ه" : count.of - count.counted === 2 ? "هما" : "ها"}`, message: "علّم ما وصل كاملاً، أو المس الصنف لتكتب عدده.", meaning: "attention" })} />}
    {agreed && !busy && !readonly && (!cash || own) ? <LeafButton testID="peer-accept-tap" kind="text" label="أكّد بلمسة بدل الضغط المطوّل" onPress={() => void run("accept")} /> : !busy && <LeafButton testID="peer-nothing" kind="text" disabled={readonly} label={can("reject") ? "لم أستلم شيئاً، ارفضها" : "لم يصلني شيء، أبلغ عنه"} onPress={() => (can("reject") ? show("no") : nothing())} />}
  </> : can("handover") ? <LeafButton testID="peer-handover" icon="handcash" busy={busy && op.action === "handover"} disabled={readonly} label={busy ? "يُسجَّل التسليم" : `${cash ? "سلّمت المبلغ" : "سلّمت القطع"} إلى ${d.who}`} onPress={() => show("handover")} />
    : d.state === "diff" && can("correct") ? <LeafButton icon="edit" disabled={readonly} label={cash ? "صحّح المبلغ وأعد إرساله" : "صحّح العدد وأعد إرسالها"} onPress={onCorrect} /> : undefined;
  return (
    <>
      <LeafPage ground testID="peer-page" tone={d.state === "wait" ? (d.in ? "" : "wait") : d.state === "diff" ? "stop" : d.state === "done" ? "done" : "off"} title={`${d.in ? "من" : "إلى"} ${d.who}`} sub={unbroken(`${cash ? "عهدة نقدية" : "بضاعة"}، رقم ${d.no}، ${when(detail.created_at).replace("، ", " ")}`)}
        tools={cash && hidden ? <EyeTool shown={shown} onPress={() => see(!seen)} /> : undefined} lead={lead} foot={foot}>
        <View style={{ gap: 14 }}>
          {readonly && <Note icon="info">أعد الاتصال لتسجّل أي شيء على هذه العملية.</Note>}
          {!open && told}
          {counting && !d.handed && <Note icon="info" tone="warn" title={`لم يسجّل ${d.who} أنه سلّمك بعد`}>{`أكّد فقط إن صار${cash ? " المبلغ" : "ت القطع"} في يدك.`}</Note>}
          {counting && cash && <>
            <Field ref={counted} testID="peer-counted" name="المبلغ الفعلي المستلم" label="كم عددت في يدك؟" figures unit={detail.currency} keyboardType="decimal-pad" maxLength={13} editable={!busy && !readonly} value={amount} onChangeText={(text) => { setAmount(text); if (op.is !== "idle") setOp({ is: "idle" }); }} placeholder="0" help={amount.trim() ? undefined : "عدّه أولاً، ثم اكتب المجموع"} error={amount.trim() && figure === null ? "اكتب المجموع رقماً، حتى منزلتين بعد الفاصلة" : undefined} />
            {figure !== null && <View accessible accessibilityLiveRegion="polite"><L size={17} weight={700} color={gap ? c.warn : c.green}>{gap ? `${gap < 0 ? "ينقص عمّا كتبه" : "يزيد عمّا كتبه"} ${m(Math.abs(gap))}` : "مطابق لما كتبه"}</L></View>}
            {!!mineError && <NotMore why={mineError} onRetry={() => { failMine(""); again(turn + 1); }} />}
            {!!mine && !own && <Note alert icon="unavailable" tone="warn">{mine.warning || "عملة عهدتك تحتاج مطابقة الإدارة قبل أن تؤكد."}</Note>}
            {agreed && own && <Bill facts={[{ label: "عهدتك الآن", value: m(Number(mine!.cash.balance)) }, { label: "تصير بعد التأكيد", value: m(Number(mine!.cash.balance) + Number(detail.amount)), total: true }]} />}
          </>}
          {!cash && (counting ? <View>{detail.items.map(line)}</View> : <DealGoods items={detail.items} block={(x) => { const n = came.get(x.product_id); return n != null ? { figure: n, note: `من ${x.qty}`, tone: n !== x.qty ? "low" : "ok" } : { figure: x.qty, times: true }; }} bits={(x) => { const n = came.get(x.product_id); return n == null ? [] : [n !== x.qty ? { text: `أُرسل ${x.qty}، ووصل ${n}`, tone: "warn", strong: true } : "مطابق"]; }} />)}
          {cash && d.state === "diff" && reported?.actual_amount != null && reported.actual_amount !== "" && <Bill facts={[{ label: "المكتوب", value: m(detail.amount) }, { label: "المعدود", value: m(Number(reported.actual_amount)) }, { label: "الفرق", value: m(Math.abs(Number(detail.amount) - Number(reported.actual_amount))), total: true }]} />}
          {cash && detail.own_balance_after != null && <Bill facts={[detail.own_balance_before != null && { label: "عهدتك قبلها", value: m(detail.own_balance_before) }, { label: "عهدتك بعدها", value: m(detail.own_balance_after), total: true }]} />}
          {!!reason && <Note icon="msg" tone={d.state === "diff" ? "warn" : undefined} title={d.state === "diff" ? (d.in ? "بلاغك" : `بلاغ ${other}`) : "السبب"}>{reason}</Note>}
          {!!detail.note && <Note icon="note" title={d.in ? `من ${d.who}` : "ملاحظتك له"}>{detail.note}</Note>}
          <Rows label="ما تستطيعه">
            {d.state === "done" && <Row testID="peer-share" icon="share" title="شارك الإيصال" note="نقل بين كابتنين، وليس بيعاً ولا تسديداً" chevron={false} onPress={() => void share()} />}
            {!d.in && (d.state === "wait" || d.state === "diff") && <Row testID="peer-remind" icon="msg" title={d.handed ? "ذكّره برسالة" : "أخبره برسالة"} note="رسالة جاهزة برقم العملية وما فيها" chevron={false} onPress={() => void share()} />}
            {can("correct") && d.state === "wait" && <Row testID="peer-correct" icon="edit" title={cash ? "صحّح المبلغ" : "صحّح العدد"} disabled={readonly || busy} onPress={onCorrect} />}
            {can("cancel") && <Row testID="peer-cancel" icon="xc" tone="bad" title={d.state === "diff" ? "ألغِ العملية" : `ألغِ${cash ? "ه وأعده" : "ها وأعدها"} إلى المتاح`} note={d.state === "diff" ? `إن عاد${cash ? " المبلغ إليك كله" : "ت القطع إليك كلها"}` : `إن لم تسلّمه شيئاً`} disabled={readonly || busy} onPress={() => { setOp({ is: "idle" }); show("no"); }} />}
            {d.in && d.state === "diff" && can("dispute") && <Row testID="peer-dispute-again" icon="flag" title="عدّل بلاغك" note="إن تغيّر ما وصلك" disabled={readonly || busy} onPress={() => { setOp({ is: "idle" }); setCounts(Object.fromEntries(detail.items.map((x) => [x.product_id, came.get(x.product_id) ?? x.qty]))); setAmount(String(reported?.actual_amount ?? "")); show("dispute"); }} />}
            {!cash && !d.in && (d.state === "done" || d.state === "off") && <Row testID="peer-repeat" icon="refresh" title="كرّرها بمسودة جديدة" note={repeating ? "نجهّز المسودة" : "تُراجع المتاح الحالي قبل الإرسال"} disabled={readonly || repeating} onPress={() => { repeat(true); refuse(""); onRepeat().catch((e) => { if (alive.current) refuse(dealSaid(e)); }).finally(() => { if (alive.current) repeat(false); }); }} />}
            {d.state !== "off" && <PeerProof transferId={detail.id} readonly={readonly} />}
          </Rows>
          {!!refused && <Note testID="peer-error" alert icon="unavailable" tone="bad">{refused}</Note>}
          <Part title="ما حدث"><Happenings testID="peer-events" items={events.map((x) => ({ key: String(x.revision), title: dealEvent(d, x.action), note: `${when(x.date)}، ${didIt(d, x.action) ? "أنت" : x.actor}`, more: [disputeSummary(x, detail.items, (n) => m(n)), x.note].filter(Boolean).join("\n") || undefined }))} /></Part>
        </View>
      </LeafPage>
      {open === "handover" && (
        <Win title={cash ? "هل صار المبلغ في يده؟" : "هل صارت القطع في يده؟"} closeDisabled={busy} onClose={() => show("")} footer={<>
          {told}
          <LeafButton testID="peer-handover-yes" icon="check" busy={busy} disabled={readonly} label={busy ? "يُسجَّل التسليم" : cash ? "نعم، سلّمته بيدي" : "نعم، سلّمتها بيدي"} onPress={() => void run("handover")} />
          {!busy && <LeafButton kind="text" label={cash ? "لم أسلّمه بعد" : "لم أسلّمها بعد"} onPress={() => show("")} />}
        </>}><L>{`بعد تسجيل التسليم لا تستطيع إلغاء العملية وحدك. ${cash ? "يبقى المبلغ على عهدتك حتى يعدّه" : "يبقى العدد على رصيدك حتى يعدّها"} ${d.who} ويؤكد.`}</L></Win>
      )}
      {open === "dispute" && <GapWindow detail={detail} who={d.who} counts={counts} figure={figure} m={m} busy={busy} readonly={readonly} told={told} onCount={(item, n) => put(item, n)} onAmount={setAmount} amount={amount} again={d.state === "diff"} onClose={() => show("")} onSend={(payload) => void run("dispute", payload)} />}
      {open === "no" && no && <NoWindow title={d.in ? "رفض قبل الاستلام" : "إلغاء قبل التسليم"} detail={dealTitle(d, what)} says={`أنت تؤكد أن ${cash ? "المبلغ لم ينتقل" : "القطع لم تنتقل"} من يد إلى يد. يعود المحجوز إلى صاحبه.`} reasons={NOT_DONE} yes={d.in ? `ارفض${cash ? "ه" : "ها"}، لم أستلم شيئاً` : `ألغِ${cash ? "ه" : "ها"}، لم أسلّم شيئاً`} keep="أبقِ العملية" busy={busy} readonly={readonly} told={told} onClose={() => show("")} onYes={(note) => void run(d.in ? "reject" : "cancel", { note, ...(d.in ? { not_received: true } : {}) })} />}
    </>
  );
}

/** A reason from a few, or in his own words: nothing is refused or cancelled without one. */
export function NoWindow({ title, detail, says, reasons, yes, keep, busy, readonly, told, name = "توضيح السبب", testID = "peer-no", onYes, onClose }: {
  title: string; detail: string; says: string; reasons: readonly string[]; yes: string; keep: string; busy: boolean; readonly: boolean; told?: React.ReactNode; name?: string; testID?: string; onYes: (note: string) => void; onClose: () => void;
}) {
  const [why, choose] = useState(""), [more, write] = useState(""), [missing, miss] = useState(false), note = disputeNote(why, more), tick = useTick();
  return (
    <Win testID={testID} title={title} detail={detail} closeDisabled={busy} onClose={onClose} footer={<>
      {told}
      <LeafButton testID={testID + "-yes"} kind="danger" busy={busy} soft={!note} disabled={readonly} label={busy ? "يُسجَّل قرارك" : yes} onPress={() => { if (note) onYes(note); else miss(true); }} />
      {!busy && <LeafButton kind="text" label={keep} onPress={onClose} />}
    </>}>
      <Reasons items={reasons} value={why} locked={busy} onChange={(x) => { tick(); choose(x); miss(false); }} />
      {missing && <L accessibilityRole="alert" size={14} weight={700}>اختر السبب أولاً، أو اكتبه</L>}
      <Field name={name} label="توضيح" optional multiline maxLength={500} editable={!busy} value={more} onChangeText={(text) => { write(text); miss(false); }} />
      <Note icon="info">{says}</Note>
    </Win>
  );
}
function Reasons({ items, value, locked, onChange }: { items: readonly string[]; value: string; locked: boolean; onChange: (reason: string) => void }) {
  return <View accessibilityRole="radiogroup" accessibilityLabel="السبب" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>{items.map((x) => <Chip key={x} role="radio" label={x} on={value === x} disabled={locked} onPress={() => onChange(value === x ? "" : x)} />)}</View>;
}

/** What he found against what was written, and why. It changes no balance: the reserved stays until the count is corrected or settled. */
function GapWindow({ detail, who, counts, figure, amount, m, busy, readonly, told, again, onCount, onAmount, onSend, onClose }: {
  detail: PeerDetails; who: string; counts: Record<string, number>; figure: number | null; amount: string; m: (n: number | null) => string; busy: boolean; readonly: boolean; told: React.ReactNode; /** He changes a report he sent. */ again: boolean;
  onCount: (item: string, n: number) => void; onAmount: (text: string) => void; onSend: (payload: Record<string, unknown>) => void; onClose: () => void;
}) {
  const cash = detail.kind === "cash", items = detail.items, off = items.filter((x) => (counts[x.product_id] ?? x.qty) !== x.qty), less = cash ? (figure ?? 0) < Number(detail.amount) : off.some((x) => (counts[x.product_id] ?? x.qty) < x.qty), none = cash ? figure === 0 : items.every((x) => counts[x.product_id] === 0);
  const [why, choose] = useState(none ? (cash ? "المبلغ أقل" : "نقص في العدد") : ""), [more, write] = useState(""), [missing, miss] = useState(false), note = disputeNote(why, more), bad = cash && !!amount.trim() && figure === null, tick = useTick();
  return (
    <Win testID="peer-gap" title={again ? "عدّل بلاغك" : "أبلغ عن الفرق"} detail={`يراه ${who} والإدارة`} closeDisabled={busy} onClose={onClose} footer={<>
      {told}
      <LeafButton testID="peer-gap-send" icon="flag" busy={busy} soft={!note || bad} disabled={readonly} label={busy ? "يُرسل البلاغ" : "أرسل البلاغ"} onPress={() => {
        if (!note || bad) { miss(true); return; }
        onSend({ note, ...(cash ? (amount.trim() ? { actual_amount: peerActualAmount(amount) } : {}) : { items: items.map((x) => ({ product_id: x.product_id, qty: counts[x.product_id] ?? x.qty })) }) });
      }} />
    </>}>
      {cash ? <>
        {again && <Field name="المبلغ الذي وصلك" label="كم وصلك؟" figures unit={detail.currency} keyboardType="decimal-pad" maxLength={13} editable={!busy} value={amount} onChangeText={onAmount} error={bad ? "اكتب المجموع رقماً، حتى منزلتين بعد الفاصلة" : undefined} />}
        <Bill facts={[{ label: "كتب أنه سلّمك", value: m(detail.amount) }, figure !== null && { label: "عددت", value: m(figure) }, figure !== null && { label: "الفرق", value: m(Math.abs(Number(detail.amount) - figure)), total: true }]} />
      </> : <Ground>{items.map((x) => { const n = counts[x.product_id] ?? x.qty; return <GoodsRow key={x.product_id} low={again} title={x.name} block={{ image: pictureOfItem(x), figure: n, note: `من ${x.qty}`, tone: n !== x.qty ? "low" : "ok" }} bits={[n !== x.qty ? { text: n < x.qty ? `ينقص ${x.qty - n}` : `يزيد ${n - x.qty}`, tone: "warn", strong: true } : "مطابق"]} end={again ? <GoodsCount wide name={`الفعلي ${x.name}`} value={n} max={2147483647} disabled={busy} onChange={(value) => onCount(x.product_id, value)} /> : undefined} />; })}</Ground>}
      <Part first title="السبب"><Reasons items={GAPS[detail.kind].filter((x) => !(cash && figure !== null && x === (less ? "المبلغ أكثر" : "المبلغ أقل")))} value={why} locked={busy} onChange={(x) => { tick(); choose(x); miss(false); }} /></Part>
      {missing && !note && <L accessibilityRole="alert" size={14} weight={700}>اختر السبب أولاً، أو اكتبه</L>}
      <Field name="توضيح السبب" label="توضيح" optional multiline maxLength={500} editable={!busy} value={more} onChangeText={(text) => { write(text); miss(false); }} />
      <Note icon="info">لا يتغيّر رصيد أي منكما. يبقى الحجز حتى يُصحَّح العدد أو تطابقه الإدارة.</Note>
    </Win>
  );
}
