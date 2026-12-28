// Internal transfer between her two accounts, in both directions, and its receipt.
//
// Journey: direction and amount → the server's preview (both accounts before and after) → review → slide to confirm →
// waiting inside the action → the receipt. Nothing is shown as moved before the server answered: the receipt screen
// opens only with the server's own receipt.
// Idempotency: the UUID is made once and stored on the phone before the request leaves; a definite refusal (or
// NC409/NC403) of the first send drops it. An uncertain attempt stays until the server returns a matching receipt or
// permanently closes its UUID. The first step is always a read, even after an unsuccessful retry.

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { ArrowLeftRight, Landmark, Sprout } from "lucide-react-native";
import { SkeletonBlock, SlideToConfirm, StatePanel, TransferRoute } from "@naturecare/ui";
import { Banner, Button, Chip, Txt } from "../../design/kit";
import { useFeedback, useKitHaptics, useNotify } from "../../design/Feedback";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { ServerError } from "../api";
import { confirmOnDevice } from "../authProtection";
import { vault } from "../vault";
import { investApi } from "./api";
import { limitedHome } from "./gate";
import { accountName, directionShort, directionTitle, FINANCIAL_NAME, transferStatus, WALLET_NAME } from "./labels";
import { AmountInput, DetailSkeleton, Divider, Line, LoadProblem, money, Page, Panel, ReceiptPaper, rtl, Shift, TermLine, useSlideLabel, when } from "./parts";
import { usePreview } from "./preview";
import { amountProblem, checkFailedNote, draftIsOld, draftKey, flip, keepsDraft, localSaveNote, movedNote, offNote, parseAmount, readDraft, transferNotFound, writeOutcome, type PendingWrite } from "./rules";
import { useBackGuard, useFocused, useForeground, useInvest } from "./session";
import type { Direction, TransferPreview, TransferReceipt } from "./types";

type Draft = PendingWrite<{ direction: Direction; amount: number; closing?: boolean }>;
const validDraft = (value: Record<string, unknown>) => (value.closing == null || value.closing === true) && typeof value.amount === "number" && value.amount > 0 && (value.direction === "to_invest" || value.direction === "to_wallet");
// Receipts the server has just returned in this visit: the receipt screen opens on them without asking again.
const justConfirmed = new Map<string, TransferReceipt>();

export function TransferScreen({ direction: startDirection, amount: startAmount, reason }: { direction?: Direction; amount?: number; reason?: string }) {
  const { owner, home, hidden, requireVerification, changed, nav } = useInvest();
  const focused = useFocused();
  const foreground = useForeground();
  const haptic = useKitHaptics();
  const feedback = useFeedback();
  const notify = useNotify();
  const color = usePalette();
  const slideLabel = useSlideLabel("اسحبي لتأكيد التحويل");
  const currency = home.currency;
  // An account that is no longer eligible can only move its available money out (the server refuses the other way).
  const limited = limitedHome(home);
  const [direction, setDirection] = useState<Direction>(limited ? "to_wallet" : startDirection ?? "to_invest");
  const [raw, setRaw] = useState(startAmount ? String(startAmount) : "");
  const [touched, setTouched] = useState(!!startAmount);
  const [step, setStep] = useState<"amount" | "review">("amount");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPendingDraft] = useState<Draft | null | undefined>(undefined);
  // What is known of the pending transfer: the read-only check answered «not on the server», and it is older than a day.
  const [readFailed, setReadFailed] = useState(false);
  const [absent, setAbsent] = useState(false);
  const [old, setOld] = useState(false);
  const setPending = useCallback((draft: Draft | null) => { setPendingDraft(draft); setAbsent(false); setOld(!!draft && draftIsOld(draft, Date.now())); }, []);
  const alive = useRef(true);
  const transferring = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const key = draftKey(owner, "transfer");
  // A transfer whose answer never arrived (this visit or an earlier one) comes first: it is settled before a new one.
  useEffect(() => {
    let current = true;
    void vault.get<unknown>(key).then((stored) => {
      if (!current) return;
      const draft = readDraft<{ direction: Direction; amount: number }>(stored, validDraft);
      if (stored != null && !draft) setReadFailed(true);
      else setPending(draft);
    }).catch(() => { if (current) setReadFailed(true); });
    return () => { current = false; };
  }, [key, setPending]);

  const amount = parseAmount(raw);
  const sourceAvailable = direction === "to_invest" ? home.financial.available : home.wallet.withdrawable;
  const problem = amountProblem(amount, {}, currency, touched);
  // The preview follows what she typed after a short pause; an older answer never replaces a newer question. It stays
  // on screen while the transfer is being sent, and is asked again when the server says the figures moved.
  const asked = usePreview<TransferPreview>(pending === null && amount != null && amount > 0 ? `${direction}:${amount}` : null,
    () => investApi.transferPreview(direction, amount!), 350);
  const preview = asked.data;
  const previewing = asked.loading;
  const matches = !!preview;
  const allowed = matches && preview.allowed;
  useBackGuard(() => {
    if (busy) return true;
    if (step === "review" && !done) { setStep("amount"); setError(""); return true; }
    return false;
  });

  const finish = (receipt: TransferReceipt, fresh: boolean) => {
    justConfirmed.set(receipt.id, receipt);
    changed();
    if (!alive.current) return;
    setPending(null);
    if (!fresh) { nav.replace({ k: "transferReceipt", id: receipt.id }); return; }
    setDone(true);
    // The slide shows its done state for a beat, then the receipt takes the screen's place (Back never returns here).
    setTimeout(() => { if (alive.current) nav.replace({ k: "transferReceipt", id: receipt.id, fresh: true }); }, 400);
  };
  /** `existing`: the pending transfer, sent again under its own UUID: only ever on her explicit «نفّذيها الآن». */
  async function send(existing?: Draft) {
    if (transferring.current || busy || done || readFailed || (!existing && pending !== null)) return;
    if (existing && (existing !== pending || !absent || existing.closing)) return;
    const draft: Draft | null = existing ?? (amount != null && allowed ? { id: randomUUID(), at: Date.now(), direction, amount } : null);
    if (!draft) return;
    Keyboard.dismiss();
    setError("");
    transferring.current = true;
    setBusy(true);
    try {
      if (requireVerification && !await confirmOnDevice("تأكيد التحويل الداخلي").catch(() => false)) { setError("أُلغي التحقق؛ لم يُرسل التحويل."); return; }
      if (!alive.current) return;
      // The draft is on the phone before the request leaves. If the phone cannot keep it, nothing is sent.
      if (!existing) {
        try { await vault.set(key, draft); }
        catch { if (alive.current) setError(localSaveNote); return; }
      }
      if (!alive.current) return;
      const receipt = await investApi.transfer(draft.id, draft.direction, draft.amount);
      if (receipt?.id !== draft.id || receipt.direction !== draft.direction || receipt.amount !== draft.amount) throw Error(checkFailedNote);
      await vault.remove(key).catch(() => {});
      notify(true);
      finish(receipt, true);
    } catch (failure) {
      const known = failure instanceof ServerError ? failure : new ServerError("", false, true);
      const outcome = writeOutcome(known);
      // A refusal of a retry cannot settle an earlier send that may still reach the server.
      if (existing) {
        if (alive.current) {
          setPending(existing);
          if (outcome !== "lost") setError(known.message || checkFailedNote);
        }
        return;
      }
      if (!keepsDraft(outcome)) await vault.remove(key).catch(() => {});
      if (!alive.current) return;
      // A lost reply is not a failure: nothing is known yet, so nothing is signalled.
      if (outcome === "lost") { setPending(draft); setStep("amount"); return; }
      notify(false);
      setPending(null);
      setError(outcome === "moved" ? movedNote : outcome === "off" ? (known.message || offNote) : known.message || "تعذّر تنفيذ التحويل.");
      if (outcome === "moved" || outcome === "off") { setStep("amount"); changed(); asked.again(); }
    } finally { transferring.current = false; if (alive.current) setBusy(false); }
  }
  /** The read-only check of a pending transfer: its receipt by the same UUID. Nothing is sent. */
  async function check(draft: Draft) {
    if (transferring.current || busy || draft !== pending) return;
    transferring.current = true;
    setBusy(true); setError(""); setAbsent(false);
    try {
      const receipt = await investApi.transferReceipt(draft.id);
      if (receipt?.id !== draft.id || receipt.direction !== draft.direction || receipt.amount !== draft.amount ||
          receipt.status !== "completed") throw Error(checkFailedNote);
      await vault.remove(key);
      finish(receipt, false);
    } catch (failure) {
      if (!alive.current) return;
      if (failure instanceof ServerError && transferNotFound(failure)) setAbsent(true);
      else setError(checkFailedNote);
    } finally { transferring.current = false; if (alive.current) setBusy(false); }
  }
  // A missing receipt alone cannot rule out a delayed writer. Save her choice
  // before closing the key so a restart never offers to send it after a lost close reply.
  async function closeAttempt(draft: Draft) {
    if (transferring.current || busy || draft !== pending || !absent) return;
    transferring.current = true;
    setBusy(true); setError("");
    try {
      if (!draft.closing) {
        const closing = { ...draft, closing: true };
        await vault.set(key, closing);
        if (!alive.current) return;
        setPending(closing);
      }
      const result = await investApi.closeTransferAttempt(draft.id, draft.direction, draft.amount);
      if (result?.id !== draft.id || result.direction !== draft.direction || result.amount !== draft.amount ||
          ("closed" in result ? result.closed !== true : result.status !== "completed")) throw Error(checkFailedNote);
      await vault.remove(key);
      if ("closed" in result) {
        if (alive.current) { setPending(null); setRaw(""); setStep("amount"); setTouched(false); }
      } else finish(result, false);
    } catch {
      if (alive.current) {
        setAbsent(false);
        setError("تعذّر تأكيد إغلاق المحاولة. بقيت محفوظة. تحققي منها مجدداً.");
      }
    } finally { transferring.current = false; if (alive.current) setBusy(false); }
  }

  const accounts: [Parameters<typeof TransferRoute>[0]["accounts"][0], Parameters<typeof TransferRoute>[0]["accounts"][1]] = [
    { key: "financial", title: FINANCIAL_NAME, caption: "أرباحكِ ومستحقاتكِ", value: `المتاح ${money(home.financial.available, currency, hidden)}`, icon: (ink) => <Landmark size={20} color={ink} strokeWidth={1.8} /> },
    { key: "investment", title: WALLET_NAME, caption: "المتاح للمشاركة والتحويل", value: `المتاح ${money(home.wallet.available, currency, hidden)}`, icon: (ink) => <Sprout size={20} color={ink} strokeWidth={1.8} /> },
  ];

  if (readFailed) return <Page><Banner tone="danger" message="تعذّرت قراءة التحويل السابق. أعيدي فتح الصفحة للتحقق قبل إجراء تحويل جديد." /></Page>;
  if (pending === undefined) return <Page><DetailSkeleton rows={3} /></Page>;
  if (!home.features.transfers && !pending) return (
    <Page><StatePanel testID="invest-transfer-off" icon={<ArrowLeftRight size={28} color={color.brand} strokeWidth={1.8} />} title="التحويل الداخلي غير متاح الآن"
      body="أوقفت الإدارة التحويل بين الحسابين مؤقتاً. رصيدكِ في الحسابين محفوظ كما هو." action={<Button small variant="secondary" title="رجوع" onPress={nav.pop} />} /></Page>
  );
  if (pending) {
    return (
      <Page testID="invest-transfer-pending">
        <Banner tone="warning" message={absent
          ? "لم نجد إيصالاً بعد. عند إغلاق المحاولة سيتحقق الخادم مجدداً ويمنع تنفيذها لاحقاً أو يعرض إيصالها إن سبقت الإغلاق."
          : "لم يصلنا تأكيد هذه المحاولة. التحقق يبحث عن الإيصال فقط ولا ينقل أي مبلغ."} />
        <Panel testID="invest-pending-write">
          <Txt kind="heading">تحويل لم يصلنا تأكيده</Txt>
          <Line label="المبلغ" value={money(pending.amount, currency, hidden)} strong />
          <Line label="الاتجاه" value={directionTitle(pending.direction)} />
          <Line label="وقت المحاولة" value={when(new Date(pending.at).toISOString())} ltr />
          {old && <TermLine testID="invest-pending-old" text="مضى على هذه المحاولة أكثر من يوم." />}
        </Panel>
        {!!error && <Banner tone="danger" message={error} />}
        {absent ? <>
          {!pending.closing && <Button title="نفّذيها الآن" loading={busy} onPress={() => void send(pending)} />}
          <Button variant="secondary" title={pending.closing ? "تأكيد إغلاق المحاولة" : "إغلاق المحاولة"} disabled={busy} onPress={() => void closeAttempt(pending)} />
        </> : <Button title="التحقق من العملية" loading={busy} onPress={() => void check(pending)} />}
      </Page>
    );
  }

  const reviewing = step === "review";
  const short = matches && !preview.allowed;
  const lockedFunds = direction === "to_wallet" && (home.wallet.active_principal > 0 || home.wallet.held > 0 || home.wallet.pending_deposits > 0);
  return (
    <Page testID="invest-transfer" footer={reviewing ? (
      <SlideToConfirm testID="invest-transfer-slide" thumbTestID="invest-transfer-thumb" label={slideLabel} busyLabel="جارٍ تنفيذ التحويل…" doneLabel="تم التحويل"
        failedLabel="لم يُنفَّذ، اسحبي مرة أخرى" accessibilityLabel={`تأكيد تحويل ${money(amount, currency)} ${directionShort(direction)}`}
        accessibilityHint="اسحبي الزر إلى اليسار أو انقري مرتين للتأكيد" busy={busy} done={done} disabled={!allowed && !busy && !done} onConfirm={() => send()} onHaptic={haptic} />
    ) : (
      <Button title="مراجعة التحويل" disabled={!allowed} onPress={() => { Keyboard.dismiss(); setError(""); setStep("review"); }}
        hint={allowed ? undefined : "اكتبي مبلغاً تسمح به المعاينة أولاً"} />
    )}>
      {/* The server's refusal comes first, above the fold, and is announced when it arrives. */}
      {short && (
        <View testID="invest-transfer-refused" accessibilityLiveRegion="polite">
          <Banner tone="warning" animate={false} message={preview.reason || "لا يمكن تنفيذ هذا التحويل الآن."} />
        </View>
      )}
      {!!reason && !reviewing && !short && <Banner tone="info" animate={false} message={reason} />}
      <TransferRoute testID="invest-transfer-route" accounts={accounts} reversed={direction === "to_wallet"} busy={busy} done={done} active={focused && foreground}
        onSwap={reviewing || limited ? undefined : () => { feedback(); setDirection(flip(direction)); setError(""); }} />
      {!reviewing && (
        <View style={{ gap: space.sm }}>
          <AmountInput testID="invest-transfer-amount" label="مبلغ التحويل" currency={currency} raw={raw} onRaw={(next) => { setRaw(next); setTouched(true); setError(""); }}
            error={problem || undefined} hint={`المتاح في ${accountName(direction === "to_invest" ? "financial" : "investment")}: ${money(sourceAvailable, currency, hidden)}`} />
          {sourceAvailable > 0 && (
            <View style={[rtl, { gap: space.sm }]}>
              <Chip title="كل المتاح" active={amount === sourceAvailable} onPress={() => { setRaw(String(sourceAvailable)); setTouched(true); }} />
            </View>
          )}
        </View>
      )}
      {reviewing && (
        <Panel testID="invest-transfer-review" style={{ alignItems: "stretch" }}>
          <Txt kind="small" tone="soft" style={{ textAlign: "center" }}>{directionTitle(direction)}</Txt>
          <Txt selectable kind="display" tone="brand" style={{ textAlign: "center" }} accessibilityLabel={`المبلغ ${money(amount, currency)}`}>{money(amount, currency)}</Txt>
        </Panel>
      )}
      {(previewing || matches) && amount != null && amount > 0 && (
        <Panel testID="invest-transfer-preview" style={{ gap: space.sm }}>
          <Txt kind="small" tone="soft">{reviewing ? "ما سيتغيّر في الحسابين" : "معاينة من الخادم"}</Txt>
          {matches ? (
            <>
              <Shift testID="invest-preview-source" label={accountName(preview.source.account)} before={preview.source.before} after={preview.source.after} currency={currency} hidden={hidden} tone="down" />
              {/* What the destination would hold is shown only for a transfer the server allows. */}
              {preview.allowed && <Shift testID="invest-preview-destination" label={accountName(preview.destination.account)} before={preview.destination.before} after={preview.destination.after} currency={currency} hidden={hidden} tone="up" />}
              <Divider dashed />
              <Line label="الرسوم" value={preview.fee > 0 ? money(preview.fee, currency) : "بدون رسوم"} />
            </>
          ) : (
            <View accessible accessibilityLabel="جارٍ طلب المعاينة" accessibilityState={{ busy: true }} style={{ gap: 12 }}>
              {[0, 1].map((i) => <View key={i} style={[rtl, { justifyContent: "space-between" }]}><SkeletonBlock width="34%" height={12} /><SkeletonBlock width="44%" height={14} /></View>)}
              <SkeletonBlock width="30%" height={12} />
            </View>
          )}
        </Panel>
      )}
      {short && lockedFunds && (
        <Panel tone="soft" testID="invest-transfer-locked" style={{ gap: space.sm }}>
          <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>ما يمكن تحويله هو الرصيد المتاح فقط</Txt>
          <Line label="المتاح للتحويل" value={money(home.wallet.withdrawable, currency, hidden)} />
          {home.wallet.active_principal > 0 && <Line label="رأس المال النشط" value={money(home.wallet.active_principal, currency, hidden)} note="لا يُحوَّل؛ يعود إلى المتاح مع كل تسوية." />}
          {home.wallet.held > 0 && <Line label="محجوز لاكتتاب" value={money(home.wallet.held, currency, hidden)} note="لا يُحوَّل قبل تفعيل الفرصة أو إلغاء الاكتتاب." />}
          {home.wallet.pending_deposits > 0 && <Line label="إيداعات بانتظار التحقق" value={money(home.wallet.pending_deposits, currency, hidden)} note="ليست رصيداً بعد." />}
        </Panel>
      )}
      {short && direction === "to_invest" && (
        <TermLine text="يمكنكِ الإيداع في محفظة استثماراتي مباشرة من «إيداع» إن لم يكفِ رصيدكِ المالي." />
      )}
      {!!asked.error && (
        asked.connection
          ? <LoadProblem testID="invest-preview-problem" connection message="" onRetry={asked.again} />
          : <Banner tone="danger" message={asked.error} action={{ title: "إعادة المعاينة", onPress: asked.again }} />
      )}
      {reviewing && <TermLine text="يُنفَّذ التحويل فوراً بين حسابيكِ. للتراجع عنه أجري تحويلاً معاكساً." />}
      {!!error && <Banner tone="danger" message={error} />}
    </Page>
  );
}

/** The receipt of a transfer: right after the server confirmed it (`fresh`), or reopened from a statement. */
export function TransferReceiptScreen({ id, fresh }: { id: string; fresh: boolean }) {
  const { home, hidden, homeTitle, receiptOnly, nav } = useInvest();
  const [receipt, setReceipt] = useState<TransferReceipt | undefined>(() => justConfirmed.get(id));
  const [failure, setFailure] = useState<{ message: string; connection: boolean } | null>(null);
  const [loading, setLoading] = useState(!receipt);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const read = useCallback(() => investApi.transferReceipt(id).then(
    (next) => { if (alive.current) { setReceipt(next); setFailure(null); setLoading(false); } },
    (problem: ServerError) => { if (alive.current) { setFailure({ message: problem?.message || "تعذّر فتح الإيصال.", connection: !!problem?.connection }); setLoading(false); } },
  ), [id]);
  const load = () => { setLoading(true); setFailure(null); return read(); };
  useEffect(() => { if (!justConfirmed.has(id)) void read(); }, [id, read]);
  if (!receipt) return <Page>{failure && !loading ? <LoadProblem connection={failure.connection} message={failure.message} onRetry={() => void load()} /> : <DetailSkeleton rows={6} />}</Page>;
  const currency = receipt.currency || home.currency;
  return (
    <Page testID="invest-transfer-receipt" footer={<>
      <Button title={homeTitle} onPress={nav.exit} />
      {!receiptOnly && <Button variant="ghost" title="سجل المحفظة" onPress={() => nav.returnTo({ k: "statement" })} />}
    </>}>
      <ReceiptPaper testID="invest-receipt-paper" fresh={fresh} title={fresh ? "تم التحويل" : "إيصال تحويل داخلي"} reference={receipt.reference}>
        <Line label="المبلغ" value={money(receipt.amount, currency, hidden)} strong />
        <Line label="الاتجاه" value={directionTitle(receipt.direction)} />
        <Line label="الحالة" value={transferStatus(receipt.status)} tone={receipt.status === "completed" ? "success" : "ink"} />
        <Line label="التاريخ" value={when(receipt.at)} ltr />
        <Line label="الرسوم" value={receipt.fee > 0 ? money(receipt.fee, currency) : "بدون رسوم"} />
        <Divider dashed />
        <Shift label={FINANCIAL_NAME} before={receipt.financial.before} after={receipt.financial.after} currency={currency} hidden={hidden} tone={receipt.direction === "to_wallet" ? "up" : "down"} />
        <Shift label={WALLET_NAME} before={receipt.investment.before} after={receipt.investment.after} currency={currency} hidden={hidden} tone={receipt.direction === "to_invest" ? "up" : "down"} />
      </ReceiptPaper>
    </Page>
  );
}
