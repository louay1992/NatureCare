// One wallet deposit whole, its receipt and its window «لماذا لم تستلم؟»: the approved pages of «إيداعات المحفظة» (29 December 2026). Cash
// enters his custody here, in full and with no wage, so he says first what he counted in his hand, and only then holds the button.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Share, View, type ScrollView } from "react-native";
import * as Clipboard from "expo-clipboard";
import { CashTask, Chip, Field, Flow, Hands, L, LeafButton, LeafPage, MoneyLead, Note, OptionCard, Row, Rows, Section, isBig, useLeaf, useLetters, evenShare, selectWritten } from "@naturecare/ui";
import {
  amountText, custodyChange, declineCheck, declineReasons, depositFieldNames, depositLook, depositReversed, depositWaiting, differenceWords, parseAmount, receiptShareText, receivedCheck,
  type DepositRefusal, type InvestDepositReceipt, type InvestDepositRow,
} from "../domain/invest-deposits";
import { calledBy } from "../domain/money-view";
import type { Preferences } from "../domain/preferences";
import { HoldToConfirm } from "./DeliveryConfirm";
import { MoneyWindow, moment, useSay, useShown, type Say } from "./MoneyKit";
import { Ways, call } from "./WithdrawalPages";

const iso = (text: string) => "\u2068" + text + "\u2069";
const grouped = (n: number) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
const OTHER = "سبب آخر";
/** Why she handed over less than she asked for: chosen, or in his own words. */
const LESS = ["جهّزت جزءاً من المبلغ", "طلبت تخفيض الإيداع"];

/** A deposit in the list: from whom, how much and where. */
export function DepositTask({ row, say, contacts = true, onPress }: { row: InvestDepositRow; say: Say; contacts?: boolean; onPress: () => void }) {
  const waiting = depositWaiting(row);
  return (
    <CashTask testID={"invest-task-" + row.deposit_no} icon="walletin" does="استلم" name={row.name} amount={say.bare(row.amount)} place={row.area ?? undefined} onPress={onPress} label={`الإيداع ${row.reference}، استلم من ${row.name} ${say.m(row.amount)}${row.area ? "، " + row.area : ""}${row.note ? "، " + row.note : ""}`}
      marks={[!waiting && { icon: "info", text: depositLook(row).label, tone: "warn" }, !!row.note && { icon: "note", text: row.note }]} onCall={contacts && row.phone ? () => call(row.phone!) : undefined} callName={`اتصل ب${row.name}`} />
  );
}

/** A finished one: what he took and what it did to his custody, or why nothing was taken. */
export function DepositDone({ row, say, onPress }: { row: InvestDepositRow; say: Say; onPress: () => void }) {
  const c = useLeaf(), { m, bare } = say, took = row.status === "confirmed", fixed = depositReversed(row), at = moment(row.confirmed_at || row.created_at), got = Number(row.received ?? row.amount), less = took && row.received != null && Number(row.received) < Number(row.amount);
  const note = took ? `${at}، زادت عهدتك ${m(got)}${less ? `. ${say.hidden ? "أقل من المطلوب" : differenceWords(got - Number(row.amount), say.currency)}` : ""}${fixed ? ". صحّحته الإدارة، فخرج المبلغ من عهدتك" : ""}`
    : `${row.status === "declined" ? "تعذّر الاستلام" : depositLook(row).label}${row.decline_reason ? "، " + row.decline_reason : ""}. لم تتغيّر عهدتك`;
  return (
    <Row testID={"invest-done-" + row.deposit_no} icon={took ? "walletin" : "xc"} tone={took ? undefined : "bad"} title={took ? `استلمت من ${row.name}` : row.name} note={note} chevron={false} onPress={onPress} label={`الإيداع ${row.reference}، ${took ? `استلمت من ${row.name} ${m(got)}` : row.name}، ${note}`}
      end={took ? <L weight={600} end color={fixed ? c.muted : undefined} style={{ textDecorationLine: fixed ? "line-through" : "none", writingDirection: "ltr" }}>{bare(got)}</L> : undefined} />
  );
}

function Refused({ refusal, changed }: { refusal: DepositRefusal; changed: string[] }) {
  const fields = changed.map((k) => depositFieldNames[k]).filter(Boolean), stale = refusal.kind === "stale" && refusal.retry === "review";
  return (
    <Note testID="invest-refusal" icon={refusal.kind === "stale" ? "edit" : "unavailable"} tone={refusal.kind === "stale" ? "warn" : "bad"} alert title={refusal.title}>
      {[stale && (fields.length ? `تغيّر: ${fields.join("، ")}.` : "تغيّرت تفاصيله لدى الإدارة."), refusal.detail].filter(Boolean).join("\n")}
    </Note>
  );
}

export function DepositPage({ task, custody, hidden, currency, prefs, readonly, busy, amount, onAmount, reason, onReason, refusal, refusalKey, changed, sent, onConfirm, onDecline, onResend, onReviewed, onRecheck, onBack }: {
  task: InvestDepositRow; custody: number; hidden: boolean; currency: string; prefs: Preferences; readonly: boolean; busy: boolean;
  /** What he counted, as he wrote it; null before he said it. */ amount: string | null; onAmount: (text: string) => void; reason: string; onReason: (text: string) => void;
  refusal: DepositRefusal | null; refusalKey: number; changed: string[]; /** The amount of the confirmation whose answer was lost. */ sent: number | null;
  onConfirm: (received: number, reason: string | null) => void; onDecline: () => void; onResend: () => void; onReviewed: () => void; onRecheck: () => void; onBack: () => void;
}) {
  const c = useLeaf(), big = isBig(useLetters()), { hide, eye, show } = useShown(hidden), say = useSay(currency, hide), { m, bare } = say, page = useRef<React.ElementRef<typeof ScrollView>>(null), at = useRef(0);
  const full = grouped(Number(amountText(task.amount))), [part, setPart] = useState(amount !== null && parseAmount(amount) !== Number(task.amount)), [own, setOwn] = useState(!!reason && !LESS.includes(reason)), [asked, setAsked] = useState(false);
  const waiting = depositWaiting(task), her = calledBy(task.name), check = receivedCheck(task, amount ?? "", reason), less = check.direction === "less", wrong = part && !!amount?.trim() && ["invalid", "zero", "more"].includes(check.error ?? "");
  // The outcome is not known (no answer): the same call is repeated, so what he counted stays as it was sent.
  const locked = refusal?.retry === "resend", over = !!refusal && (refusal.kind === "gone" || refusal.retry === null), frozen = locked || over || busy;
  useEffect(() => { if (refusalKey) page.current?.scrollTo({ y: 0, animated: true }); }, [refusalKey]);
  const missing = amount === null ? "عدّ المبلغ ثم اختر ما عددته" : check.error === "empty" ? "اكتب المبلغ الذي عددته" : check.error === "more" ? "المبلغ أكبر من المطلوب" : check.error === "reason" ? "اختر سبب الفرق أولاً" : check.error ? "صحّح المبلغ الذي عددته" : "";
  // Cash entering his custody is never confirmed by a plain tap, whatever his delivery preference says.
  const holdPrefs = prefs.deliveryHold === "tap" ? { ...prefs, deliveryHold: "3" as const } : prefs;
  const back = <LeafButton testID={over ? "invest-refusal-back" : "invest-page-back"} kind="second" label="عد إلى الإيداعات" onPress={onBack} />;
  const foot = locked ? <LeafButton testID="invest-retry" icon="refresh" label={busy ? "يُعاد الإرسال…" : sent != null && !hide ? `أعد إرسال ${m(sent)}` : "أعد المحاولة"} busy={busy} disabled={readonly} onPress={onResend} />
    : over || !waiting ? back
    : refusal?.kind === "stale" && refusal.retry === "refresh" ? <LeafButton testID="invest-recheck" icon="refresh" label={busy ? "يُحدَّث الطلب…" : "حدّث الطلب"} busy={busy} onPress={onRecheck} />
    // He confirms again only after reading what changed.
    : refusal?.kind === "stale" ? <LeafButton testID="invest-reviewed" icon="check" label="راجعت التعديل" onPress={onReviewed} />
    : hide ? <LeafButton testID="invest-show" icon="eye" label="أظهر المبلغ قبل التأكيد" onPress={show} />
    : missing && !busy ? <LeafButton testID="invest-missing" soft label={missing} onPress={() => { setAsked(true); page.current?.scrollTo({ y: Math.max(0, at.current - 40), animated: true }); }} />
    : <HoldToConfirm testID="invest-confirm" prefs={holdPrefs} pending={busy} disabled={readonly || !check.ok} icon="walletin" action="تأكيد استلام الإيداع" label={`استلمت من ${her} ${m(check.received ?? 0)}`} pendingLabel="يُسجَّل الاستلام" onConfirm={() => { if (check.ok && check.received != null) onConfirm(check.received, check.reason); }} />;
  return (
    <LeafPage ground scrollRef={page} testID="invest-page" tone={locked ? "stop" : over || !waiting ? "off" : ""} title={`إيداع المحفظة ${task.deposit_no}`} titleTestID="page-title" sub="تستلم أنت، وتزيد عهدتك" foot={foot}
      lead={<View accessibilityLiveRegion="polite" onLayout={(e) => { at.current = e.nativeEvent.layout.height; }}>
        {over || !waiting ? <MoneyLead label={waiting ? `إيداع ${task.name}` : task.status === "confirmed" ? `استلمت من ${task.name}` : task.status === "declined" ? "سجّلت تعذّر الاستلام" : `إيداع ${task.name} ملغى`} word="لا تستلم" sentence={waiting ? undefined : `${task.decline_reason ? task.decline_reason + ". " : ""}${task.status === "confirmed" ? "سُجّل استلامه من قبل." : "لم تتغيّر عهدتك."}`} />
          : <><MoneyLead top={<Hands way="in" who={task.name} />} label={locked ? "أرسلت ما عددته ولم يصل الردّ" : `استلم من ${task.name}`} end={eye()} value={locked && sent != null ? sent : task.amount} hidden={hide} currency={currency} amountTestID="invest-requested" sentence={locked ? "لا تستلم منها مرة ثانية حتى تتضح النتيجة." : "عدّها بيدك قبل أن تؤكد."} /><Ways name={task.name} phone={task.phone} /></>}
      </View>}>
      <View style={{ gap: 12 }}>
        {!!refusal && <Refused refusal={refusal} changed={changed} />}
        {!refusal && !!changed.length && <Note icon="edit" tone="warn" title="تغيّر هذا الطلب">{`${changed.map((k) => depositFieldNames[k]).filter(Boolean).join("، ")}. راجعه قبل أن تستلم.`}</Note>}
        {readonly && waiting && !locked && <Note testID="invest-page-offline" icon="unavailable" tone="warn" title="لا تستلم قبل أن يعود الاتصال">لا نستطيع تسجيل الاستلام الآن، ولا نعرف إن تغيّر الطلب.</Note>}
        {waiting && !over && !locked && (
          <View accessibilityRole="radiogroup" accessibilityLabel="كم عددت في يدك؟">
            <Section title="كم عددت في يدك؟" first tight />
            <View style={{ flexDirection: big ? "column" : "row-reverse", gap: 10 }}>
              <View style={big ? undefined : evenShare()}><OptionCard testID="invest-full" title="المبلغ كاملاً" note={m(task.amount)} on={amount !== null && !part} disabled={frozen} onPress={() => { setPart(false); setOwn(false); onAmount(full); onReason(""); }} /></View>
              <View style={big ? undefined : evenShare()}><OptionCard testID="invest-part" title="مبلغ آخر" note="اكتب ما عددته" on={part} disabled={frozen} onPress={() => { if (!part) { setPart(true); onAmount(""); } }} /></View>
            </View>
            {asked && amount === null && <L accessibilityRole="alert" size={13} weight={700} color={c.red} style={{ marginTop: 6 }}>عدّ المبلغ ثم اختر ما عددته</L>}
            {part && (
              <View style={{ gap: 12, marginTop: 14 }}>
                <Field testID="invest-received-input" label="المبلغ الذي في يدك" name="المبلغ المستلم نقداً" figures unit={currency} autoFocus value={amount ?? ""} editable={!frozen} keyboardType="decimal-pad" inputMode="decimal" returnKeyType="done" maxLength={15} {...selectWritten()} onChangeText={onAmount}
                  error={wrong ? (hide && check.error === "more" ? "أكبر من المطلوب" : check.message) : asked && check.error === "empty" ? check.message : undefined}
                  onBlur={() => { const n = parseAmount(amount ?? ""); if (n != null) onAmount(grouped(n)); /* The difference is said once, when he leaves the field. */ if (less) AccessibilityInfo.announceForAccessibility?.(differenceWords(check.difference, currency)); }} />
                {less && (
                  <View testID="invest-difference" style={{ gap: 10 }}>
                    <L weight={700}><L weight={700} testID="invest-difference-words">{hide ? "أقل من المطلوب" : differenceWords(check.difference, currency)}</L>. ما السبب؟</L>
                    <View accessibilityRole="radiogroup" accessibilityLabel="سبب الفرق" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
                      {LESS.map((x) => <Chip key={x} label={x} on={!own && reason === x} onPress={() => { if (frozen) return; setOwn(false); onReason(x); }} />)}
                      <Chip label={OTHER} testID="invest-difference-other" on={own} onPress={() => { if (frozen || own) return; setOwn(true); onReason(""); }} />
                    </View>
                    {own && <Field testID="invest-difference-reason" label="اكتب السبب" name="سبب الفرق بين المطلوب والمستلم" value={reason} onChangeText={onReason} editable={!frozen} maxLength={300} placeholder="ثلاثة أحرف على الأقل" />}
                    {asked && !own && check.error === "reason" && <L accessibilityRole="alert" size={13} weight={700} color={c.red}>اختر سبب الفرق أولاً</L>}
                    {(own ? asked && check.error === "reason" : check.error === "reason_long") && <L accessibilityRole="alert" size={13} weight={700} color={c.red}>{check.message}</L>}
                  </View>
                )}
              </View>
            )}
          </View>
        )}
        {waiting && !over && !locked && check.received != null && !wrong && <Flow testID="invest-flow" from={custody} to={custody + check.received} format={bare} say={hide ? "المبالغ مخفية" : `تزيد ${m(check.received)}، ويدخل\nالمبلغ نفسه محفظتها. لا أجرة لك`} />}
        {!waiting && <Note testID={task.status === "declined" ? "invest-declined-note" : "invest-cancelled-note"} icon="info">{task.status === "declined" ? "إن جهّزت المبلغ لاحقاً فاطلب من الإدارة إعادة الإيداع إليك." : task.status === "confirmed" ? "تجد إيصاله في «المنتهية». لا تستلم منها مرة ثانية." : "إن كنت استلمت المبلغ فعلاً فلا تعده وحدك، وراجع الإدارة الآن."}</Note>}
        {!!task.note && <Note testID="invest-note" icon="note" title={task.note}><L size={13} color={c.muted}>ملاحظتها</L></Note>}
        <Rows>
          <Row icon="pin" title={task.area || "المنطقة غير مكتوبة"} note={[task.phone && iso(task.phone), `طلبته ${moment(task.created_at)}`].filter(Boolean).join("، ")} />
          {waiting && !over && !locked && <Row testID="invest-decline" icon="xc" title="لم أستلم المبلغ" note="سجّل السبب. لا يتغيّر أي رصيد" disabled={readonly || busy || refusal?.kind === "stale"} onPress={onDecline} />}
        </Rows>
      </View>
    </LeafPage>
  );
}

export function DeclineWindow({ task, readonly, busy, why, onWhy, refusal, onDecline, onResend, onClose }: {
  task: InvestDepositRow; readonly: boolean; busy: boolean; why: string; onWhy: (text: string) => void; refusal: DepositRefusal | null; onDecline: (reason: string) => void; onResend: () => void; onClose: () => void;
}) {
  const c = useLeaf(), [own, setOwn] = useState(!!why && !declineReasons.includes(why)), [asked, setAsked] = useState(false), check = declineCheck(why), locked = refusal?.retry === "resend", off = busy || locked;
  return (
    <MoneyWindow testID="invest-decline-step" title="لماذا لم تستلم؟" detail={task.name} onClose={onClose} closeDisabled={busy}
      footer={<View style={{ gap: 8 }}>
        {locked ? <LeafButton testID="invest-retry" icon="refresh" label={busy ? "يُعاد الإرسال…" : "أعد المحاولة"} busy={busy} disabled={readonly} onPress={onResend} />
          : <LeafButton testID="invest-decline-confirm" label={busy ? "يُسجَّل السبب…" : "سجّل أنني لم أستلم"} busy={busy} soft={!check.ok} disabled={readonly} onPress={() => { if (check.reason) onDecline(check.reason); else setAsked(true); }} />}
        <LeafButton testID="invest-decline-back" kind="text" label="ارجع إلى الإيداع" disabled={busy} onPress={onClose} />
      </View>}>
      <View style={{ gap: 12 }}>
        <Rows ground role="radiogroup" label="السبب">
          {declineReasons.map((x) => <Row key={x} title={x} mark="radio" on={!own && why === x} disabled={off} onPress={() => { setOwn(false); onWhy(x); }} />)}
          <Row title={OTHER} testID="invest-decline-other" mark="radio" on={own} disabled={off} onPress={() => { if (!own) { setOwn(true); onWhy(""); } }} />
        </Rows>
        {own && <Field testID="invest-decline-reason" label="اكتب السبب" name="سبب تعذّر الاستلام" value={why} onChangeText={onWhy} editable={!off} maxLength={300} error={asked && !check.ok ? check.message : undefined} />}
        {asked && !own && !check.ok && <L testID="invest-decline-hint" accessibilityRole="alert" size={13} weight={700} color={c.red}>اختر السبب أولاً</L>}
        <L size={13} color={c.muted}>سجّله فقط إن لم يدخل يدك شيء. لا تتغيّر عهدتك ولا محفظتها.</L>
        {!!refusal && <Refused refusal={refusal} changed={[]} />}
      </View>
    </MoneyWindow>
  );
}

/** «سُجّل أنك لم تستلم»: nothing moved. */
export function DeclinedPage({ row, onBack }: { row: InvestDepositRow; onBack: () => void }) {
  return (
    <LeafPage ground tone="off" testID="invest-declined" title={`إيداع المحفظة ${row.deposit_no}`} titleTestID="page-title" sub={row.name} foot={<LeafButton testID="invest-done" kind="second" label="انتهيت، عد إلى الإيداعات" onPress={onBack} />}
      lead={<View accessibilityLiveRegion="polite"><MoneyLead label="سجّلت تعذّر الاستلام" word="لم تستلم" sentence={`${row.decline_reason ? row.decline_reason + ". " : ""}لم تتغيّر عهدتك ولا محفظتها.`} /></View>}>
      <Note icon="info">يظهر السبب لصاحبة الطلب وللإدارة. إن جهّزت المبلغ لاحقاً فاطلب من الإدارة إعادة الإيداع إليك.</Note>
    </LeafPage>
  );
}

export function DepositReceiptPage({ r, entered, hidden, currency, next, onNext, onBack }: {
  r: InvestDepositReceipt; /** What he wrote now, where the server had kept another amount. */ entered: number | null; hidden: boolean; currency: string; next?: InvestDepositRow; onNext: (row: InvestDepositRow) => void; onBack: () => void;
}) {
  const { hide, eye } = useShown(hidden), say = useSay(currency, hide), { m, bare } = say, [copied, setCopied] = useState(false), change = custodyChange(r), fixed = !!r.reversed;
  return (
    <LeafPage ground tone="done" testID="invest-receipt" title="إيصال استلام" titleTestID="page-title" sub={`إيداع المحفظة ${r.deposit_no}`} foot={<LeafButton testID="invest-done" kind="second" label="انتهيت، عد إلى الإيداعات" onPress={onBack} />}
      lead={<View accessibilityLiveRegion="polite"><MoneyLead top={<Hands way="in" who={r.name} done />} label={`استلمت من ${r.name}`} end={eye()} value={r.received} hidden={hide} currency={currency} amountTestID="invest-receipt-received" sentence={moment(r.confirmed_at)} /></View>}>
      <View style={{ gap: 12 }}>
        {entered != null && <Note testID="invest-receipt-kept" icon="info" tone="warn" alert title="هذا الإيداع مسجّل من قبل بمبلغ آخر">{hide ? "بقي المبلغ المسجّل عند الإدارة، ولم يُسجَّل شيء جديد. راجعها إن كان مختلفاً عما استلمته." : `المسجّل عند الإدارة ${m(r.received)}، لا ما كتبته الآن (${m(entered)}). لم يُسجَّل شيء جديد. راجع الإدارة إن كان مختلفاً عما استلمته.`}</Note>}
        <Flow testID="invest-receipt-custody" done from={change.before} to={change.after} format={bare} say={hide ? "المبالغ مخفية" : change.matches ? `زادت ${m(change.delta)}،\nودخل المبلغ نفسه محفظتها` : `دخل محفظتها ${m(r.received)}`} />
        {fixed && <Note testID="invest-receipt-reversed" icon="undo" tone="warn" alert title="صحّحته الإدارة بعد ذلك">خرج مبلغه من عهدتك ومن محفظتها بقيد تصحيح، وتجده في حركات العهدة.</Note>}
        {r.difference !== 0 && <Note testID="invest-receipt-difference" icon="info" title={hide ? "أقل من المطلوب" : differenceWords(r.difference, currency)}>{`${hide ? "" : `طلبت إيداع ${m(r.requested)}. `}${r.difference_reason ? `السبب: ${r.difference_reason}` : ""}`}</Note>}
        <Rows>
          <Row testID="invest-share" icon="share" title="شارك الإيصال" note={hide ? "يظهر فيه المبلغ لمن يستلمه" : "فيه الاسم والمبلغ والوقت، دون عهدتك"} onPress={() => void Share.share({ message: receiptShareText(r) }).catch(() => {})} />
          <Row testID="invest-receipt-copy" icon={copied ? "check" : "copy"} title={copied ? "نُسخ رقم الإيصال" : "انسخ رقم الإيصال"} note={iso(r.reference)} onPress={() => void Clipboard.setStringAsync(r.reference).then(() => setCopied(true), () => {})} />
          {!fixed && <Row icon="flag" title="سجّلته بالخطأ؟" note={`لا تراجع من الهاتف. اطلب التصحيح من الإدارة برقم الإيصال ${iso(r.reference)}`} numberOfLines={2} />}
        </Rows>
        {next && <><Section title="إيداع آخر ينتظرك" /><DepositTask row={next} say={say} onPress={() => onNext(next)} /></>}
      </View>
    </LeafPage>
  );
}
