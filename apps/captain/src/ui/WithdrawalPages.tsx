// One withdrawal request whole, its receipt and its three windows: the approved pages of «طلبات القبض» (29 December 2026). He pays the net
// from his custody and the full amount leaves it, so the page says both before he holds the button. While the answer to an earlier payment is
// not known, nothing on it invites him to pay again.
import React, { useEffect, useRef, useState } from "react";
import { Linking, Share, View, type ScrollView } from "react-native";
import * as Clipboard from "expo-clipboard";
import { CashTask, Chip, Field, Flow, Hands, L, LeafButton, LeafPage, MoneyLead, Note, Reaches, Row, Rows, Section, SumPanel, useLeaf } from "@naturecare/ui";
import { api } from "../services/api";
import { type PickupRow } from "../domain/operations34";
import { calledBy, toWhom } from "../domain/money-view";
import { withdrawalCheck, withdrawalStages } from "../domain/operations";
import { pickupShareText, sameAttempt, type PickupAttempt } from "../domain/pickupReceipt";
import type { Preferences } from "../domain/preferences";
import type { Withdrawal, WithdrawalReceipt } from "../domain/types";
import { HoldToConfirm } from "./DeliveryConfirm";
import { useInnerBack } from "./InnerPages";
import { Failure, LinesLoading, MoneyWindow, RunButton, moment, useSay, useShown, type Say } from "./MoneyKit";
import { Empty } from "./primitives";

export type Peer = { id: string; name: string };
export type Stage = keyof typeof withdrawalStages;
export const stages: Record<Stage, [string, string]> = { in_progress: ["في الطريق إليها", "motorcycle"], no_answer: ["لم ترد", "phoneoff"], closed: ["هاتفها مغلق", "lock"], other: ["ملاحظة", "note"] };
export const stageSay = (w: Pick<Withdrawal, "stage" | "stage_note">) => (w.stage ? (w.stage === "other" && w.stage_note ? w.stage_note : [stages[w.stage][0], w.stage_note].filter(Boolean).join("، ")) : "");

const digits = (phone: string) => String(phone).replace(/\D/g, "").replace(/^0/, "963");
export const call = (phone: string) => void Linking.openURL("tel:" + phone).catch(() => {});
const chat = (phone: string) => void Linking.openURL("https://wa.me/" + digits(phone)).catch(() => {});

/** The ways to her, on the leaf. */
export function Ways({ name, phone }: { name: string; phone?: string | null }) {
  if (!phone) return null;
  return <Reaches items={[{ icon: "phone", label: "اتصال", name: `اتصل ب${name}`, onPress: () => call(phone) }, { icon: "wa", label: "واتساب", name: `راسل ${name} في واتساب`, onPress: () => chat(phone) }]} />;
}

/** A request in the list: what he pays, whom and where, and what holds it back. */
export function WithdrawalTask({ w, say, custody, unsure, onPress }: { w: Withdrawal; say: Say; custody: number; /** Its payment was sent and no answer came. */ unsure?: boolean; onPress: () => void }) {
  const check = withdrawalCheck(w, custody), at = stageSay(w);
  return (
    <CashTask testID={"withdrawal-" + w.request_no} icon="payoutleft" does="ادفع" tone="info" name={w.name} amount={say.bare(w.net)} place={w.area ?? undefined} onPress={onPress}
      label={`طلب القبض ${w.request_no}، ادفع ${toWhom(w.name)} ${say.m(w.net)}${w.area ? "، " + w.area : ""}${unsure ? "، نتيجة الدفع غير مؤكدة" : check.allowed ? "" : "، عهدتك لا تكفيه"}${at ? "، " + at : ""}`}
      marks={[unsure ? { icon: "replyWait", text: "نتيجة الدفع غير مؤكدة. لا تدفع ثانية", tone: "warn" } : !check.allowed && { icon: "hourglass", text: say.hidden ? "عهدتك لا تكفيه الآن" : `ينقص عهدتك ${say.m(check.missing)}`, tone: "warn" },
        !!at && { icon: w.stage ? stages[w.stage][1] : "note", text: at }, !!w.handoff_from && { icon: "user", text: `أسنده إليك ${w.handoff_from}` }]}
      onCall={w.phone ? () => call(w.phone!) : undefined} callName={`اتصل ب${w.name}`} />
  );
}

type PageProps = { hidden: boolean; currency: string; onBack: () => void };

export function WithdrawalPage({ w, custody, attempt, known, hidden, currency, prefs, readonly, busy, paying, refusal, onDeliver, onStage, onCancel, onAssign, onCheck }: Omit<PageProps, "onBack"> & {
  w: Withdrawal; custody: number; attempt?: PickupAttempt; /** What he tried before has been read from the phone. */ known: boolean; prefs: Preferences; readonly: boolean; busy: boolean; paying: boolean; refusal: string;
  onDeliver: (w: Withdrawal) => void; onStage: (w: Withdrawal, stage: Stage, note: string) => Promise<void>; onCancel: (w: Withdrawal, reason: string) => Promise<void>; onAssign: (w: Withdrawal, peer: Peer, note: string) => Promise<void>; onCheck: () => Promise<void>;
}) {
  const { hide, eye, show } = useShown(hidden), say = useSay(currency, hide), { m, bare } = say, [open, setOpen] = useState<"" | "stage" | "assign" | "cancel">("");
  const check = withdrawalCheck(w, custody), lost = !!attempt && !paying, changed = !!attempt && !sameAttempt(attempt, w), short = !check.allowed && !attempt, her = calledBy(w.name), at = stageSay(w), off = readonly || busy;
  // What the server answered stands at the top of the page, whatever he was looking at.
  const page = useRef<React.ElementRef<typeof ScrollView>>(null);
  useEffect(() => { if (refusal || lost) page.current?.scrollTo({ y: 0, animated: true }); }, [refusal, lost]);
  const hold = (label: string) => (
    <HoldToConfirm prefs={prefs} pending={paying} disabled={!check.allowed || off || changed || !known} icon="payoutleft" action="تأكيد تسليم المبلغ" label={label} pendingLabel="يُسجَّل الدفع" testID={"withdrawal-hold-" + w.request_no} onConfirm={() => onDeliver(w)} />
  );
  return (
    <>
      <LeafPage ground scrollRef={page} testID={"withdrawal-page-" + w.request_no} tone={lost ? "stop" : short ? "wait" : ""} title={`طلب القبض ${w.request_no}`} titleTestID="page-title" sub="تدفع أنت، وتنقص عهدتك"
        lead={<View accessibilityLiveRegion="polite">
          <MoneyLead top={<Hands way="out" who={w.name} />} label={lost ? "لا تدفع لها مرة ثانية" : short ? "لا تدفع بعد، عهدتك لا تكفي" : `ادفع ${toWhom(w.name)}`} end={eye()} value={w.net} hidden={hide} currency={currency} amountTestID="withdrawal-net"
            sentence={lost ? "أرسلت تسجيل الدفع ولم يصل تأكيده. تحقّق من النتيجة أولاً." : short ? `ينقص عهدتك ${m(check.missing)}. حصّل المزيد، أو أسنده إلى كابتن آخر.` : `هذا المبلغ بالضبط، وعدّه أمامها. طلبت ${m(w.amount)}، وأجرتك ${m(w.fee)} مخصومة منه.`} />
          <Ways name={w.name} phone={w.phone} />
        </View>}
        foot={paying ? hold("تأكيد تسليم المبلغ")
          : hide && !short ? <LeafButton testID="withdrawal-show" icon="eye" label="أظهر المبلغ قبل التأكيد" onPress={show} />
          : lost ? <><RunButton testID="withdrawal-check" icon="refresh" label="تحقّق من النتيجة" kind="second" disabled={readonly} onPress={onCheck} />{hold("سلّمتها من قبل، سجّله")}</>
          : short ? <LeafButton testID="withdrawal-short-assign" kind="second" icon="user" label="أسنده إلى كابتن آخر" disabled={off} onPress={() => setOpen("assign")} />
          : hold(`دفعت ${toWhom(her)} ${m(w.net)}`)}>
        <View style={{ gap: 12 }}>
          {(!!refusal || lost) && <Note testID="withdrawal-refusal" icon="unavailable" tone="bad" alert title={refusal ? "لا تدفع الآن" : "قد يكون الدفع مسجّلاً"}>
            {[refusal, lost && (changed ? "تغيّر الطلب بعد محاولة الدفع. لا تدفع مجدداً وراجع الإدارة." : `أكّد التسجيل فقط إن كنت سلّمت ${m(w.net)} للمستلمة نفسها. إن لم يظهر الإيصال بعد التحقق فراجع الإدارة.`)].filter(Boolean).join("\n")}
          </Note>}
          {readonly && !lost && <Note icon="unavailable" tone="warn" title="لا تدفع قبل أن يعود الاتصال">لا نستطيع تسجيل الدفع الآن، ولا نعرف إن تغيّر الطلب.</Note>}
          {short ? <SumPanel items={[{ label: "طلبت", value: bare(w.amount) }, { label: "أجرتك منه", value: bare(w.fee) }, { label: "عهدتك الآن", value: bare(custody) }, { label: "ينقصها", value: m(check.missing), total: true }]} />
            : <Flow testID="withdrawal-flow" from={custody} to={custody - w.amount} format={bare} say={hide ? "المبالغ مخفية" : `تنقص ${m(w.amount)}:\n${m(w.net)} لها و${m(w.fee)} لك`} />}
          {!!w.handoff_from && <Note testID={"withdrawal-handoff-" + w.request_no} icon="user" title={`أسنده إليك ${w.handoff_from}`}>{w.handoff_note || ""}</Note>}
          <Rows>
            <Row icon="pin" title={w.area || "المنطقة غير مكتوبة"} note={[w.phone && "\u2068" + w.phone + "\u2069", `طلبته ${moment(w.requested_at)}`].filter(Boolean).join("، ")} />
            <Row testID={"withdrawal-stage-" + w.request_no} icon="flag" title="سجّل حالة" note={at ? `الآن: ${at}` : "في الطريق، لم ترد، هاتفها مغلق"} disabled={off} onPress={() => setOpen("stage")} />
            <Row testID={"withdrawal-assign-" + w.request_no} icon="user" title="أسنده إلى كابتن آخر" note={attempt ? "متوقف حتى تتضح النتيجة" : "لا تتغيّر عهدتك"} disabled={off || !!attempt} onPress={() => setOpen("assign")} />
            <Row testID={"withdrawal-cancel-" + w.request_no} icon="xc" title="ألغِ طلب القبض" note={attempt ? "متوقف حتى تتضح النتيجة" : "يعود المبلغ إلى رصيدها"} disabled={off || !!attempt} onPress={() => setOpen("cancel")} />
          </Rows>
        </View>
      </LeafPage>
      {open === "stage" && <StageWindow w={w} readonly={readonly} onClose={() => setOpen("")} onSave={onStage} />}
      {open === "assign" && <AssignWindow w={w} readonly={readonly} onClose={() => setOpen("")} onSave={onAssign} />}
      {open === "cancel" && <CancelWindow w={w} say={say} readonly={readonly} onClose={() => setOpen("")} onSave={onCancel} />}
    </>
  );
}

/** What a payment left behind: whom, how much, and his custody before and after. */
export function WithdrawalReceiptPage({ r, hidden, currency, next, custody, onNext, onBack }: PageProps & { r: Omit<WithdrawalReceipt, "custody_before" | "custody_after"> & { custody_before?: number | null; custody_after?: number | null }; /** Another request that his custody covers. */ next?: Withdrawal; custody: number; onNext: (w: Withdrawal) => void }) {
  const { hide, eye } = useShown(hidden), say = useSay(currency, hide), { m, bare } = say, [copied, setCopied] = useState(false);
  return (
    <LeafPage ground tone="done" testID="withdrawal-receipt" title="إيصال دفع" titleTestID="page-title" sub={`طلب القبض ${r.request_no}`}
      lead={<View accessibilityLiveRegion="polite"><MoneyLead top={<Hands way="out" who={r.name} done />} label={`دفعت ${toWhom(r.name)}`} end={eye()} value={r.net} hidden={hide} currency={currency} sentence={moment(r.delivered_at)} /></View>}
      foot={<LeafButton testID="withdrawal-done" kind="second" label="انتهيت، عد إلى الطلبات" onPress={onBack} />}>
      <View style={{ gap: 12 }}>
        {r.custody_before != null && r.custody_after != null
          ? <Flow testID="withdrawal-custody" done from={Number(r.custody_before)} to={Number(r.custody_after)} format={bare} say={hide ? "المبالغ مخفية" : `نقصت ${m(r.amount)}:\n${m(r.net)} للمسوّقة و${m(r.fee)} أجرتك`} />
          : <SumPanel items={[{ label: "نقصت به العهدة", value: m(r.amount) }, { label: "أجرتك منه", value: m(r.fee) }]} />}
        <Rows>
          <Row testID="withdrawal-share" icon="share" title="شارك الإيصال" note={hide ? "يظهر فيه المبلغ لمن يستلمه" : "فيه الاسم والمبلغ والوقت، دون عهدتك"} onPress={() => void Share.share({ message: pickupShareText(r, currency) }).catch(() => {})} />
          <Row testID="withdrawal-copy" icon={copied ? "check" : "copy"} title={copied ? "نُسخ رقم الطلب" : "انسخ رقم الطلب"} note={String(r.request_no)} onPress={() => void Clipboard.setStringAsync(String(r.request_no)).then(() => setCopied(true), () => {})} />
          <Row icon="flag" title="سجّلته بالخطأ؟" note={`لا تراجع من الهاتف. اطلب التصحيح من الإدارة برقم الطلب ${r.request_no}`} numberOfLines={2} />
        </Rows>
        {next && <><Section title="طلب قبض آخر تكفيه عهدتك" /><WithdrawalTask w={next} say={say} custody={custody} onPress={() => onNext(next)} /></>}
      </View>
    </LeafPage>
  );
}

/** Not his to pay any more: cancelled, or it went to another captain while he was looking at it. */
export function WithdrawalOffPage({ no, row, onBack }: { no: number; row?: PickupRow; onBack: () => void }) {
  return (
    <LeafPage ground tone="off" testID="withdrawal-off" title={`طلب القبض ${no}`} titleTestID="page-title" sub={row ? row.name : "لم يعد معك"} foot={<LeafButton kind="second" label="حسناً" onPress={onBack} />}
      lead={row ? <MoneyLead label={`طلب ${row.name} ملغى`} word="لا تدفع" sentence={`أُلغي ${moment(row.decided_at || row.requested_at)}. ${row.stage_note ? row.stage_note + ". " : ""}لم تتغيّر عهدتك.`} />
        : <MoneyLead label="لم يعد هذا الطلب معك" word="لا تدفع شيئاً" sentence="سُحب، أو أُسند إلى كابتن آخر." />}>
      <Note icon="info">إن كنت دفعت لها شيئاً فعلاً فلا تسترده وحدك، وراجع الإدارة الآن.</Note>
    </LeafPage>
  );
}

/** One request at a time in a window: what runs, and what it answered. */
function useSaving(onClose: () => void) {
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  useInnerBack(saving ? () => {} : null);
  const save = (work: () => Promise<unknown>) => { if (saving) return; setSaving(true); setError(""); void work().then(onClose, (e: Error) => { setError(e?.message || "تعذّر الحفظ. حاول مرة أخرى"); setSaving(false); }); };
  return { saving, error, save, refused: error ? <Note icon="unavailable" tone="bad" alert title="لم يُحفظ شيء">{error}</Note> : null };
}

function StageWindow({ w, readonly, onClose, onSave }: { w: Withdrawal; readonly: boolean; onClose: () => void; onSave: (w: Withdrawal, stage: Stage, note: string) => Promise<void> }) {
  const c = useLeaf(), { saving, refused, save } = useSaving(onClose), [stage, setStage] = useState<Stage | null>(w.stage ?? null), [note, setNote] = useState(w.stage_note ?? ""), [asked, setAsked] = useState(false), need = stage === "other" && !note.trim();
  return (
    <MoneyWindow testID="withdrawal-stage-form" title="سجّل حالة القبض" detail={`${w.name}. تراها المسوّقة والإدارة`} onClose={onClose} closeDisabled={saving}
      footer={<LeafButton testID="withdrawal-stage-save" label={saving ? "تُحفظ الحالة…" : stage ? "احفظ الحالة" : "اختر الحالة أولاً"} busy={saving} soft={!stage || need} disabled={readonly} onPress={() => { if (!stage || need) { setAsked(true); return; } save(() => onSave(w, stage, note)); }} />}>
      <View style={{ gap: 12 }}>
        <Rows role="radiogroup" label="الحالة">{(Object.keys(stages) as Stage[]).map((k) => <Row key={k} testID={"withdrawal-stage-" + k} icon={stages[k][1]} title={stages[k][0]} note={k === "other" ? "اكتب ما حدث" : undefined} mark="radio" on={stage === k} disabled={saving} onPress={() => setStage(k)} />)}</Rows>
        {asked && !stage && <L accessibilityRole="alert" size={13} weight={700} color={c.red}>اختر الحالة أولاً</L>}
        {!!stage && <Field label={stage === "other" ? "ماذا حدث؟" : "ملاحظة، اختيارية"} name="ملاحظة الحالة" value={note} onChangeText={setNote} maxLength={300} editable={!saving} error={asked && need ? "اكتب ما حدث" : undefined} testID="withdrawal-stage-note" />}
        <L size={13} color={c.muted}>الحالة لا تغيّر أي رصيد. الدفع يُسجَّل من صفحة الطلب فقط.</L>
        {refused}
      </View>
    </MoneyWindow>
  );
}

function AssignWindow({ w, readonly, onClose, onSave }: { w: Withdrawal; readonly: boolean; onClose: () => void; onSave: (w: Withdrawal, peer: Peer, note: string) => Promise<void> }) {
  const c = useLeaf(), { saving, refused, save } = useSaving(onClose), [peers, setPeers] = useState<Peer[] | null | undefined>(undefined), [fault, setFault] = useState(""), [turn, setTurn] = useState(0), [peer, setPeer] = useState<Peer | null>(null), [note, setNote] = useState(""), [asked, setAsked] = useState(false), need = !note.trim();
  // The colleagues are read when the window opens, so the list is never an old one.
  useEffect(() => { let on = true; api.withdrawalPeers().then((x) => { if (on) setPeers(x); }, (e: Error) => { if (on) { setPeers(null); setFault(e.message || "تعذّر تحميل الكباتن"); } }); return () => { on = false; }; }, [turn]);
  return (
    <MoneyWindow testID={"withdrawal-assign-form-" + w.request_no} title="أسند طلب القبض" detail={[w.name, w.area].filter(Boolean).join("، ")} onClose={onClose} closeDisabled={saving}
      footer={peers?.length ? <LeafButton testID={"withdrawal-assign-confirm-" + w.request_no} icon="user" label={saving ? "يُسند الطلب…" : peer ? `أسنده إلى ${calledBy(peer.name)}` : "اختر الكابتن"} busy={saving} disabled={readonly} soft={!peer || need} onPress={() => { if (!peer || need) { setAsked(true); return; } save(() => onSave(w, peer, note)); }} />
        : <LeafButton kind="second" label="ارجع إلى الطلب" onPress={onClose} />}>
      <View style={{ gap: 12 }}>
        {peers === undefined ? <LinesLoading label="جارٍ تحميل الكباتن" count={3} />
          : peers === null ? <Failure title="تعذّر جلب الكباتن" onRetry={() => { setPeers(undefined); setTurn((n) => n + 1); }}>{fault}</Failure>
          : !peers.length ? <Empty icon="user" title="لا كباتن آخرون في محافظتك" detail="تستطيع إلغاء الطلب بسبب واضح." />
          : <>
            <Rows role="radiogroup" label="الكابتن">{peers.map((x) => <Row key={x.id} testID={"withdrawal-peer-" + x.id} icon="user" title={x.name} mark="radio" on={peer?.id === x.id} disabled={saving} onPress={() => setPeer(x)} />)}</Rows>
            {asked && !peer && <L accessibilityRole="alert" size={13} weight={700} color={c.red}>اختر الكابتن أولاً</L>}
            <Field label="ملاحظة للكابتن" value={note} onChangeText={setNote} maxLength={300} multiline editable={!saving} placeholder="مثلاً: اتصل بها قبل الوصول" help="مطلوبة، ليعرف ما تم مع المسوّقة" error={asked && need ? "اكتب ملاحظة قصيرة للكابتن" : undefined} testID={"withdrawal-assign-note-" + w.request_no} />
            <L size={13} color={c.muted}>يخرج الطلب من قائمتك، ولا تتغيّر عهدتك. يدفع لها من عهدته هو.</L>
          </>}
        {refused}
      </View>
    </MoneyWindow>
  );
}

const WHY = ["لم تعد تريد القبض", "لا أستطيع الوصول إليها", "طلبت موعداً بعيداً"];
function CancelWindow({ w, say, readonly, onClose, onSave }: { w: Withdrawal; say: Say; readonly: boolean; onClose: () => void; onSave: (w: Withdrawal, reason: string) => Promise<void> }) {
  const { saving, refused, save } = useSaving(onClose), [note, setNote] = useState(""), [asked, setAsked] = useState(false), need = !note.trim();
  return (
    <MoneyWindow testID={"withdrawal-cancel-form-" + w.request_no} title="ألغِ طلب القبض" detail={w.name} onClose={onClose} closeDisabled={saving}
      footer={<View style={{ gap: 8 }}>
        <LeafButton testID={"withdrawal-cancel-confirm-" + w.request_no} kind="danger" label={saving ? "يُلغى الطلب…" : "لم أدفع، ألغِ الطلب"} busy={saving} disabled={readonly} soft={need} onPress={() => { if (need) { setAsked(true); return; } save(() => onSave(w, note)); }} />
        <LeafButton kind="text" label="أبقِ الطلب معي" disabled={saving} onPress={onClose} />
      </View>}>
      <View style={{ gap: 12 }}>
        <Note icon="unavailable" tone="warn" title="ألغِه فقط إن لم تدفع لها شيئاً">{`يعود ${say.hidden ? "المبلغ" : say.m(w.amount)} إلى رصيدها، وتصل الإدارة رسالة بالسبب. لا تراجع عن الإلغاء من الهاتف.`}</Note>
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>{WHY.map((x) => <Chip key={x} label={x} on={note === x} onPress={() => { if (!saving) setNote(x); }} />)}</View>
        <Field label="سبب الإلغاء" value={note} onChangeText={setNote} maxLength={300} editable={!saving} error={asked && need ? "اكتب سبب الإلغاء" : undefined} testID={"withdrawal-cancel-reason-" + w.request_no} />
        {refused}
      </View>
    </MoneyWindow>
  );
}
