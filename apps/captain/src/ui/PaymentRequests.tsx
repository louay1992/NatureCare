// «ما سدّدته للإدارة»: what he recorded and its decisions, settling with the administration, a work expense, and one payment whole. Only a
// server-enabled electronic transfer goes to tsa_payment; its status and receipt come from the original intent. Transfers with a photo, cash and
// expenses keep their own calls. Whatever he sends carries one reference until the form changes, so asking again never records it twice.
import React, { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { AccessibilityInfo, Linking, Modal, View } from "react-native";
import { randomUUID } from "expo-crypto";
import type { TsaIntent } from "@naturecare/ui/src/shamCash";
import { Chip, Field, Hands, L, LeafButton, LeafPage, MoneyLead, Note, PageScroll, PaperPage, Row, Rows, useLeaf } from "@naturecare/ui";
import { ManagedPaymentSheet, type PaymentSimulation } from "./ManagedPaymentSheet";
import type { api as captainApi } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { countAr, type CountForms } from "../domain/arabic";
import {
  applicableScope, draftErrors, firstDraftError, foundAmong, keepForPickups, lostReply, noteLabel, notePlaceholder, parseAmount, proofNeed, requestRefusal, requestRoom, rowState, showScope, submittedText, transferMethods,
  type DraftField, type PaymentProof, type PaymentRequestRow, type PaymentRequestsPage, type RequestDraft, type RequestKind, type RequestScope, type TransferMethod,
} from "../domain/payment-requests";
import type { Withdrawal } from "../domain/types";
import { InnerPages, useInnerBack } from "./InnerPages";
import { EyeTool, Failure, LinesLoading, Part, useBackOnline, useSay, usePlaces, useShown } from "./MoneyKit";
import { usePackHaptic } from "./usePackHaptic";
import { PaymentList, PaymentPage, ReviewWindow, WalletWindow, scopeNames, ways } from "./PaymentPages";
import { ProofField, type Photo } from "./PaymentProofField";
import { Empty } from "./primitives";

export type RequestService = Pick<typeof captainApi, "tsaPayment" | "paymentRequests" | "submitPaymentRequest" | "cancelPaymentRequest" | "paymentProofUrl" | "uploadPaymentProof">;
export type PaymentsStart = "list" | "pay" | "expense";
type View_ = { at: "list" } | { at: "form"; kind: RequestKind } | { at: "one"; id: string; fresh?: boolean };
const NEED: CountForms = { one: "طلب قبض واحد يحتاج", two: "طلبا قبض يحتاجان", few: "طلبات قبض تحتاج", many: "طلب قبض تحتاج" };
const blankDraft = (kind: RequestKind = "transfer"): RequestDraft => ({ kind, method: null, amount: "", note: "", proof: false, scope: "delivery" });
const still = () => {};

export function PaymentRequestsScreen({ api, simulation, currency, hidden, onToggleHidden, readonly, start = "list", pickups, backLabel = "رجوع إلى حسابي", onBack, onChanged, onBusy, onNotice }: {
  api: RequestService;
  simulation?: PaymentSimulation;
  currency: string;
  hidden: boolean;
  onToggleHidden?: () => void;
  readonly: boolean;
  /** Which of its pages he asked for. */
  start?: PaymentsStart;
  /** The pickups he still has to pay from the same custody. */
  pickups?: Withdrawal[];
  backLabel?: string;
  onBack?: () => void;
  /** A request was recorded or cancelled: the rest of the app reads his balance again. */
  onChanged?: () => void;
  /** True while a request or a photo waits for the server: the app keeps him on this screen until it answers. */
  onBusy?: (busy: boolean) => void;
  onNotice?: (text: string, error?: boolean) => void;
}) {
  const say = useSay(currency, hidden), haptic = usePackHaptic(), places = usePlaces();
  const [page, setPage] = useState<PaymentRequestsPage | null | undefined>(undefined), [loadError, setLoadError] = useState(""), [pulling, setPulling] = useState(false);
  // The pages he opened, one over the other; the last is before him.
  const [stack, setStack] = useState<View_[]>(() => [simulation || start === "pay" ? { at: "form", kind: "transfer" } : start === "expense" ? { at: "form", kind: "expense" } : { at: "list" }]);
  const [review, setReview] = useState(false), [linking, setLinking] = useState(false), [linkError, setLinkError] = useState("");
  const [payment, setPayment] = useState<{ row: PaymentRequestRow } | { initial: TsaIntent } | null>(null);
  const [source, setSource] = useState<"personal" | "other">("personal"), reviewed = useRef("");
  const [draft, setDraft] = useState<RequestDraft>(() => simulation ? { ...blankDraft(), method: "shamcash", amount: "25000" } : blankDraft(start === "expense" ? "expense" : "transfer"));
  const [photo, setPhoto] = useState<Photo>({ phase: "idle" }), [shown, setShown] = useState(false), [sending, setSending] = useState(false), [refusal, setRefusal] = useState("");
  // Sent, and no answer came: nothing on the form changes until the same request was asked about, or his list shows it.
  const [unsure, setUnsure] = useState(false), [done, setDone] = useState<PaymentRequestRow | null>(null);
  const requestId = useRef(randomUUID()), submitting = useRef(false), mounted = useRef(true), asked = useRef<Parameters<typeof foundAmong>[1] | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const uploading = photo.phase === "uploading";
  useEffect(() => { onBusy?.(sending || uploading); }, [sending, uploading, onBusy]);
  useEffect(() => () => onBusy?.(false), [onBusy]);

  const revision = useLiveRevision("payments", !readonly), read = useRef(0);
  const load = useCallback(async () => {
    const n = ++read.current;
    try {
      const next = await api.paymentRequests();
      if (!mounted.current || n !== read.current) return;
      setPage(next); setLoadError("");
    } catch (e) { if (mounted.current && n === read.current) setLoadError(requestRefusal(e)); }
  }, [api]);
  useEffect(() => { let live = true; queueMicrotask(() => { if (live) void load(); }); return () => { live = false; }; }, [load, revision]);
  useBackOnline(readonly, !!loadError, () => void load());
  const settle = useEffectEvent((rows: PaymentRequestRow[]) => {
    const found = asked.current && !submitting.current ? foundAmong(rows, asked.current) : undefined;
    if (!found) return;
    // It had arrived: this payment is where it belongs, and the form is free for another.
    asked.current = null; requestId.current = randomUUID();
    setUnsure(false); setRefusal(""); setPhoto({ phase: "idle" }); setShown(false);
    setDraft(found.tsa_managed ? { ...blankDraft(), method: "shamcash", scope: found.scope } : blankDraft(found.kind));
    if (!found.tsa_managed) { setDone(found); setStack((all) => (all[all.length - 1].at === "form" ? [...all.slice(0, -1), { at: "one", id: found.id, fresh: true }] : all)); }
    onNotice?.(found.kind === "expense" ? "مصروفك مسجّل، والردّ وحده تأخّر." : "دفعتك مسجّلة، والردّ وحده تأخّر.");
    onChanged?.();
  });
  useEffect(() => { if (page) settle(page.rows); }, [page]);

  const balance = page?.balance, scope = balance ? applicableScope(balance, draft.scope) : draft.scope, room = balance ? requestRoom(balance, scope) : 0;
  const method = draft.kind === "transfer" ? draft.method : null, electronic = method === "shamcash" && page?.tsa_enabled === true;
  const unavailable = electronic && page?.tsa_online !== true, unlinked = electronic && !page?.tsa_primary;
  const draftNow = { ...draft, scope, note: electronic ? "" : draft.note, proof: !electronic && photo.phase === "done" };
  const value = parseAmount(draft.amount), rows = page?.rows ?? [], reserved = electronic ? rows.find((r) => r.tsa_managed && r.status === "pending" && r.scope === scope) : undefined;
  const lost = unsure;
  const edit = (next: Partial<RequestDraft>) => {
    if (lost) return;
    setDraft((d) => ({ ...d, ...next }));
    setRefusal("");
    // A new request after a changed form: a lost reply's retry keeps the reference only while the form is unchanged.
    requestId.current = randomUUID();
  };
  const v = stack[stack.length - 1], busy = sending || uploading;
  const open = (next: View_) => setStack((all) => [...all, next]), replace = (next: View_) => setStack((all) => [...all.slice(0, -1), next]);
  const back = () => { if (stack.length > 1) setStack((all) => all.slice(0, -1)); else onBack?.(); };
  useInnerBack(busy && stack.length === 1 ? still : null);
  const form = (kind: RequestKind, from?: PaymentRequestRow) => {
    // What has no answer yet comes before anything new: its own form opens, as it was sent.
    if (lost) { const first: View_ = { at: "form", kind: draft.kind }; if (from) replace(first); else open(first); return; }
    if (from || kind !== draft.kind) {
      // Another kind of payment is another page: nothing of the first is carried into it.
      edit(from ? { kind, method: kind === "expense" ? null : from.method, amount: String(from.amount), note: from.note ?? "", scope: from.scope } : { ...blankDraft(kind), scope: draft.scope });
      setPhoto({ phase: "idle" }); setShown(false);
    }
    if (from) replace({ at: "form", kind }); else open({ at: "form", kind });
  };

  const link = async (address: string) => {
    if (readonly || submitting.current) return;
    submitting.current = true;
    setSending(true); setLinkError("");
    try {
      await api.tsaPayment("link", { sender: address });
      await load();
      if (!mounted.current) return;
      haptic("success"); setLinking(false);
    } catch (e) { if (mounted.current) { haptic("error"); setLinkError(requestRefusal(e)); } }
    finally { submitting.current = false; if (mounted.current) setSending(false); }
  };

  function send() {
    if (submitting.current || sending || readonly) return;
    if (reserved) { setReview(false); setPayment({ row: reserved }); return; }
    if (lost) { void transmit(); return; }
    const found = draftErrors(draftNow, balance, electronic);
    setShown(true);
    if (uploading) { setRefusal("انتظر حتى يكتمل رفع الصورة."); return; }
    const first = firstDraftError(found);
    if (first) {
      setReview(false); haptic("error");
      AccessibilityInfo.announceForAccessibility?.(hidden && first === "amount" && value !== null && value > room ? "المبلغ يتجاوز المتاح على هذا الرصيد" : found[first] ?? "");
      places.lead(first);
      return;
    }
    const key = JSON.stringify([requestId.current, scope, electronic, source, page?.tsa_primary]);
    if (unlinked || unavailable || (review && reviewed.current !== key)) {
      setReview(false);
      setRefusal("تغيّرت حالة الدفع. راجع الرصيد والطريقة قبل المتابعة."); places.top();
      return;
    }
    if (!review) { reviewed.current = key; setReview(true); return; }
    void transmit();
  }
  /** Sends what stands on the form, or asks about it again exactly as it was sent: the same reference, way and custody. */
  async function transmit() {
    if (submitting.current) return;
    submitting.current = true;
    const sent = asked.current ?? { id: requestId.current, electronic, scope };
    setSending(true);
    if (!asked.current) setRefusal("");
    try {
      if (sent.electronic) {
        const next = await api.tsaPayment("create", { kind: "captain", source, id: sent.id, amount: value!, scope: sent.scope });
        if (!mounted.current) return;
        // An answer about something else says nothing of his payment: it is as good as none.
        if (!next || next.kind !== "captain" || !next.id || next.scope !== sent.scope || Number(next.amount) !== value) throw Object.assign(Error("تعذّر التحقق من طلبك. راجع دفعاتك ولا تُعد التحويل."), { unsure: true });
        setPayment({ initial: next }); setUnsure(false); setRefusal(""); asked.current = null;
        setDraft(simulation ? { ...blankDraft(), method: "shamcash" } : blankDraft()); setPhoto({ phase: "idle" }); setShown(false);
        requestId.current = randomUUID();
        onChanged?.();
        void load();
        return;
      }
      const row = await api.submitPaymentRequest(sent.id, { ...draftNow, scope: sent.scope }, photo.proof?.id ?? null);
      if (!mounted.current) { onNotice?.(submittedText(row)); return; }
      haptic("success");
      AccessibilityInfo.announceForAccessibility?.(submittedText(row));
      setDone(row); setUnsure(false); setRefusal(""); asked.current = null; replace({ at: "one", id: row.id, fresh: true });
      setDraft(blankDraft(draft.kind)); setPhoto({ phase: "idle" }); setShown(false);
      requestId.current = randomUUID();
      onChanged?.();
      void load();
    } catch (e) {
      const text = requestRefusal(e), unknown = lostReply(e) || (e as { unsure?: boolean }).unsure === true;
      if (!mounted.current) { onNotice?.(text, true); return; }
      asked.current = unknown ? sent : null;
      if (sent.electronic) void load();
      haptic("error");
      setUnsure(unknown); setRefusal(text); places.top();
      AccessibilityInfo.announceForAccessibility?.(text);
    } finally { submitting.current = false; if (mounted.current) { setReview(false); setSending(false); } }
  }
  async function cancel(row: PaymentRequestRow) {
    try { await api.cancelPaymentRequest(row.id); } catch (e) { throw new Error(requestRefusal(e)); }
    onNotice?.(`ألغيت ${row.kind === "expense" ? "تسجيل المصروف" : "تسجيل الدفعة"} ${row.request_no}. لم تتغيّر عهدتك.`);
    setDone((was) => (was?.id === row.id ? { ...was, status: "cancelled" } : was));
    onChanged?.();
    await load();
  }
  async function openProof(proof: PaymentProof) {
    try { await Linking.openURL(await api.paymentProofUrl(proof)); } catch (e) { onNotice?.(requestRefusal(e), true); }
  }

  const away = busy ? still : stack.length > 1 ? undefined : onBack, tools = onToggleHidden && <EyeTool hidden={hidden} onPress={onToggleHidden} />;
  const title = v.at === "list" ? "ما سدّدته للإدارة" : v.at === "form" && v.kind === "expense" ? "مصروف عمل" : "سدّد للإدارة";
  const shut = page === null || (!page && !!loadError);
  const row = v.at === "one" ? rows.find((r) => r.id === v.id) ?? (done?.id === v.id ? done : undefined) : undefined;
  return (
    <View style={{ flex: 1 }} testID="payment-requests-screen">
      <InnerPages id={v.at === "one" ? "one:" + v.id : v.at === "form" ? "form:" + v.kind : "list"} depth={stack.length - 1} back={busy ? still : back} backLabel={stack[stack.length - 2]?.at === "list" ? "رجوع إلى ما سدّدته" : backLabel}>
        {!page || (v.at === "one" && !row) ? (
          <PaperPage title={title} titleTestID="page-title" back={away} backLabel={stack.length > 1 ? undefined : backLabel}>
            <PageScroll>
              {!shut ? <LinesLoading testID="payment-loading" label="جارٍ جلب رصيدك وطلباتك" count={4} />
                : page === null ? <Empty icon="payout" title="تسجيل الدفعات غير متاح بعد" detail="حدّث التطبيق أو تواصل مع الإدارة." />
                : <Failure title="تعذّر جلب رصيدك" onRetry={load}>{loadError}</Failure>}
            </PageScroll>
          </PaperPage>
        ) : v.at === "list" ? (
          <PaymentList rows={rows} balance={page.balance} say={say} tools={tools} back={away} backLabel={stack.length > 1 ? undefined : backLabel} readonly={readonly} error={loadError}
            refresh={{ refreshing: pulling, onRefresh: () => { setPulling(true); void load().finally(() => { if (mounted.current) setPulling(false); }); } }}
            onOpen={(r) => (r.tsa_managed ? setPayment({ row: r }) : open({ at: "one", id: r.id }))} onPay={() => form("transfer")} onExpense={() => form("expense")} />
        ) : v.at === "one" && row ? (
          <PaymentPage row={row} fresh={v.fresh} hidden={hidden} currency={currency} readonly={readonly} onBack={back} onProof={openProof} onCancel={cancel} onAgain={() => form(row.kind, row)} />
        ) : (
          <PaymentForm api={api} page={page} draft={{ ...draft, scope }} value={value} room={room} electronic={electronic} unavailable={unavailable} unlinked={unlinked} reserved={reserved} lost={lost} source={source} simulated={!!simulation} pickups={pickups}
            errors={shown ? draftErrors(draftNow, balance, electronic) : {}} photo={photo} setPhoto={setPhoto} hidden={hidden} currency={currency} readonly={readonly} sending={sending} refusal={refusal} places={places} back={away} backLabel={stack.length > 1 ? undefined : backLabel}
            onEdit={edit} onSource={(next) => { if (!lost) { setSource(next); requestId.current = randomUUID(); } }} onMethod={(next) => { if (draft.method !== next) { edit({ method: next }); setPhoto({ phase: "idle" }); } }}
            onSend={send} onLink={() => { setLinkError(""); setLinking(true); }} onRefresh={load} />
        )}
      </InnerPages>
      {review && value !== null && !!balance && <ReviewWindow draft={draftNow} value={value} scope={scope} electronic={electronic} source={source} tail={page?.tsa_primary?.slice(-4)} owed={scope === "shipping" ? balance.shipping : balance.delivery} hidden={hidden} currency={currency} busy={sending} readonly={readonly} onClose={() => { if (!submitting.current) setReview(false); }} onConfirm={send} />}
      {linking && <WalletWindow review={!!page?.tsa_link} busy={sending} error={linkError} readonly={readonly} onClose={() => { if (!submitting.current) setLinking(false); }} onSend={(address) => void link(address)} />}
      {!!payment && (
        <Modal visible transparent onRequestClose={() => { if (!submitting.current) setPayment(null); }}>
          <ManagedPaymentSheet request={api.tsaPayment} simulation={simulation} source={payment} hidden={hidden} readonly={readonly}
            // Back from the payment he sees it among what he settled: the list he came from, or one of its own.
            onClose={() => { setPayment(null); if (v.at !== "form") return; if (stack[stack.length - 2]?.at === "list") back(); else replace({ at: "list" }); }}
            onUpdated={() => { onChanged?.(); void load(); }} />
        </Modal>
      )}
    </View>
  );
}

function PaymentForm({ api, page, draft, value, room, electronic, unavailable, unlinked, reserved, lost, source, simulated, pickups = [], errors, photo, setPhoto, hidden, currency, readonly, sending, refusal, places, back, backLabel, onEdit, onSource, onMethod, onSend, onLink, onRefresh }: {
  api: RequestService; page: PaymentRequestsPage; draft: RequestDraft; value: number | null; room: number; electronic: boolean; unavailable: boolean; unlinked: boolean; reserved?: PaymentRequestRow; /** Sent, and no answer came. */ lost: boolean;
  source: "personal" | "other"; simulated: boolean; pickups?: Withdrawal[]; errors: Partial<Record<DraftField, string>>; photo: Photo; setPhoto: (p: Photo) => void; hidden: boolean; currency: string; readonly: boolean; sending: boolean; refusal: string;
  places: ReturnType<typeof usePlaces>; back?: () => void; backLabel?: string; onEdit: (next: Partial<RequestDraft>) => void; onSource: (source: "personal" | "other") => void; onMethod: (method: TransferMethod) => void; onSend: () => void; onLink: () => void; onRefresh: () => Promise<void>;
}) {
  const { page: pageRef, onScroll: scrolled, parts } = places;
  const c = useLeaf(), { hide, eye } = useShown(hidden), say = useSay(currency, hide), { m, bare } = say, b = page.balance, { scope, method } = draft, it = draft.kind === "expense", blocked = sending || photo.phase === "uploading" || photo.phase === "camera";
  const held = (scope === "shipping" ? b.pending_shipping : b.pending_delivery) ?? b.pending, over = value !== null && value > room, stopped = lost || (electronic && (!!reserved || unavailable || unlinked));
  const need = proofNeed(draft.kind, method, electronic), total = value !== null && !over && !hide ? b.total - value : null, unread = !method && !it;
  const keep = keepForPickups(room, it || scope !== "delivery" ? [] : pickups.map((w) => w.amount)), low = keep.need > 0 && value !== null && !over && value > keep.free;
  const scopes = showScope(b) && (
    <Part of={parts} name="scope" title={it ? "من أي عهدة تُخصم؟" : "من أي عهدة؟"}>
      <Rows ground role="radiogroup" label="العهدة">{(["delivery", "shipping"] as RequestScope[]).map((k) => {
        const waits = k === "shipping" ? b.pending_shipping : b.pending_delivery;
        return <Row key={k} testID={"payment-scope-" + k} mark="radio" on={scope === k} title={scopeNames[k]} note={`${m(k === "shipping" ? b.shipping : b.delivery)}${waits ? `، منها ${m(waits)} تنتظر الموافقة` : ""}`} onPress={() => { if (!blocked) onEdit({ scope: k }); }} />;
      })}</Rows>
    </Part>
  );
  const methods = !it && !simulated && (
    <Part of={parts} name="method" title={electronic ? "كيف تدفع؟" : "كيف وصل المال إلى الإدارة؟"} error={errors.method && "اختر الطريقة أولاً"}>
      <Rows ground role="radiogroup" label="الطريقة">{transferMethods.map(({ key }) => (
        <Row key={key} testID={"payment-method-" + key} mark="radio" on={method === key} title={ways[key === "shamcash" && !page.tsa_enabled ? "shot" : key][0]} onPress={() => { if (!blocked) onMethod(key); }}
          note={key === "cash" ? "تكتب لمن دفعتها وأين" : key === "postal" ? "ترفق صورة الإيصال" : !page.tsa_enabled ? "ترفق صورة الإشعار" : !page.tsa_online ? "التحقق متوقف مؤقتاً" : page.tsa_primary ? "نتحقق من وصولها تلقائياً" : page.tsa_link ? "محفظتك قيد التوثيق" : "تربط محفظتك أولاً، مرة واحدة"} />
      ))}</Rows>
    </Part>
  );
  const amount = (
    <Part of={parts} name="amount">
      <Field testID="payment-amount" label={it ? "كم صرفت؟" : "كم المبلغ؟"} name="قيمة الدفعة بالليرة" figures keyboardType="decimal-pad" inputMode="decimal" value={draft.amount} editable={!readonly && !sending} placeholder="0" onChangeText={(t) => onEdit({ amount: t })}
        error={over ? (hide ? "المبلغ يتجاوز المتاح على هذا الرصيد" : `أكبر من المتاح بـ ${m(value - room)}`) : errors.amount}
        help={total !== null ? electronic ? `بعد وصول الحوالة يبقى عليك ${m(total)}` : `بعد الموافقة ${showScope(b) ? "يصير كل ما عليك" : "تصير عهدتك"} ${m(total)}` : electronic ? "تنقص عهدتك عند وصول الحوالة" : "لا تنقص عهدتك قبل موافقة الإدارة"} />
      {!it && room > 0 && !hide && (
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          <Chip testID="payment-amount-all" label={`الكل ${bare(room)}`} on={value === room} onPress={() => { if (!blocked) onEdit({ amount: String(room) }); }} />
          {keep.need > 0 && keep.free > 0 && <Chip testID="payment-amount-keep" label={`${bare(keep.free)}، والباقي للقبض`} on={value === keep.free} onPress={() => { if (!blocked) onEdit({ amount: String(keep.free) }); }} />}
        </View>
      )}
    </Part>
  );
  const note = !electronic && (
    <Part of={parts} name="note">
      <Field testID="payment-note" label={it ? "ماذا اشتريت أو دفعت، ولماذا؟" : method === "cash" ? "لمن دفعتها، وأين؟" : "ملاحظة، اختيارية"} name={noteLabel(draft.kind, method)} value={draft.note} maxLength={500} multiline editable={!readonly && !sending}
        placeholder={notePlaceholder(draft.kind, method)} error={errors.note} help={draft.note.length > 400 ? `${draft.note.length} من 500` : undefined} onChangeText={(t) => onEdit({ note: t })} />
    </Part>
  );
  const photoPart = need !== "none" && (
    <Part of={parts} name="proof" title={it ? "صورة الفاتورة، اختيارية" : method === "shamcash" ? "صورة إشعار التحويل" : "صورة إيصال الحوالة"} error={errors.proof}>
      <ProofField api={api} draft={draft} photo={photo} setPhoto={setPhoto} readonly={readonly || sending} />
    </Part>
  );
  const wallet = electronic && (reserved ? <Note icon="hourglass" tone="warn" title={`عندك دفعة شام كاش قائمة من ${scopeNames[scope]}`}>{`${m(reserved.amount)}، ${rowState(reserved).label}. أكملها قبل أن تبدأ غيرها.`}</Note>
    : unavailable ? <Note testID="payment-paused" icon="hourglass" tone="warn" title="التحقق من الحوالات متوقف مؤقتاً">لا تحوّل الآن. إن أرسلت مبلغاً قبل توقفه فتابعه من «ما سدّدته للإدارة».</Note>
    : unlinked ? page.tsa_link ? (
      <View style={{ gap: 8 }}>
        <Note testID="payment-wallet-review" icon="hourglass" tone="warn" title="محفظتك قيد التوثيق">{`تنتهي بـ ${page.tsa_link.slice(-4)}. لا تحوّل الآن من أي محفظة. إن استعجلت فسدّد نقداً أو بحوالة بريدية.`}</Note>
        <Rows><Row testID="tsa-link-edit" icon="edit" title="صحّح العنوان" note="تراجع الإدارة آخر عنوان ترسله" disabled={readonly} onPress={onLink} /></Rows>
      </View>
    ) : <Note testID="payment-wallet-none" icon="wallet" title="اربط محفظتك الشخصية أولاً">توثّقها الإدارة مرة واحدة. بعدها نتحقق من كل تسديد وحدنا، من محفظتك أو من محفظة أخرى.</Note>
    : null);
  const sources = electronic && !stopped && (
    <Part of={parts} name="source" title="من أي محفظة؟">
      <Rows ground role="radiogroup" label="المحفظة">
        <Row testID="tsa-personal" mark="radio" on={source === "personal"} title="من محفظتي الأساسية" note={`المنتهية بـ ${hidden ? "••••" : page.tsa_primary?.slice(-4)}. دون رمز`} onPress={() => onSource("personal")} />
        <Row testID="tsa-other" mark="radio" on={source === "other"} title="من محفظة أخرى" note="بإذن صاحبها. تكتب رمزاً في الملاحظات" onPress={() => onSource("other")} />
      </Rows>
    </Part>
  );
  const missing = !!firstDraftError(draftErrors({ ...draft, note: electronic ? "" : draft.note, proof: photo.phase === "done" }, b, electronic));
  const body = (
    <View testID="payment-request-form" style={{ gap: 18 }}>
      {simulated && <Note icon="info" tone="warn">محاكاة محلية، لا تحوّل أموالاً</Note>}
      {!!refusal && <Note testID="payment-refusal" icon={lost ? "clock" : "unavailable"} tone="bad" alert title={lost ? "أرسلتها ولم يصل الردّ" : it ? "لم يُسجَّل المصروف" : "لم تُسجَّل الدفعة"}>{lost ? "قد تكون وصلت إلى الإدارة. تحقّق من نتيجتها قبل أي خطوة أخرى، فلا تُسجَّل مرتين." : refusal}</Note>}
      <View pointerEvents={lost || sending ? "none" : "auto"} accessibilityElementsHidden={lost} importantForAccessibility={lost ? "no-hide-descendants" : "auto"} style={{ gap: 18, opacity: lost ? 0.55 : 1 }}>
        {it ? <>{note}{amount}{photoPart}{scopes}</> : <>{/* What stands comes first: it is where the button leads. */}{!!reserved && wallet}{scopes}{methods}{!reserved && wallet}
          {!stopped && !unread && <>{amount}{low && <Note testID="payment-low" icon="info" tone="warn" title="انتبه لطلبات القبض">{`عندك ${countAr(pickups.length, NEED)} عهدة ${m(keep.need)}. إن سدّدت هذا المبلغ قبلها فلن تكفي.`}</Note>}{photoPart}{note}{sources}</>}
          {unread && amount}</>}
      </View>
    </View>
  );
  const foot = (
    <>
      {readonly && <L size={14} color={c.muted}>اتصل بالإنترنت لتسجيل دفعة.</L>}
      {lost ? <LeafButton testID="payment-request-send" icon="refresh" label={sending ? "نتحقق من النتيجة…" : "تحقّق من النتيجة"} busy={sending} disabled={readonly} onPress={onSend} />
        : reserved ? <LeafButton testID="payment-request-send" icon="wallet" label="تابع الدفعة القائمة" disabled={readonly} onPress={onSend} />
        : unavailable || (unlinked && page.tsa_link) ? <Recheck onRefresh={onRefresh} />
        : unlinked ? <LeafButton testID="payment-link" icon="wallet" label="اربط محفظتك" disabled={readonly} onPress={onLink} />
        : <LeafButton testID="payment-request-send" label={it ? "راجع المصروف" : "راجع الدفعة"} soft={missing} hint={missing ? "بعض ما يلزم ناقص، واللمس يصل بك إليه" : undefined} busy={sending} disabled={readonly || blocked} onPress={onSend} />}
    </>
  );
  if (it && !lost) return <PaperPage title="مصروف عمل" titleTestID="page-title" sub="دفعته لغير الإدارة لإتمام العمل" back={back} backLabel={backLabel} foot={foot}><PageScroll ref={pageRef} onScroll={(e) => scrolled(e.nativeEvent.contentOffset.y)}>{body}</PageScroll></PaperPage>;
  const hands = it ? undefined : <Hands way="out" who="الإدارة" />;
  return (
    <LeafPage ground tone={lost ? "stop" : ""} title={it ? "مصروف عمل" : "سدّد للإدارة"} titleTestID="page-title" sub={`من ${scopeNames[scope]}`} back={back} backLabel={backLabel} scrollRef={pageRef} onScroll={scrolled} foot={foot}
      lead={lost ? <MoneyLead top={hands} label="أرسلتها ولم يصل الردّ" end={eye()} value={value ?? 0} hidden={hide} currency={currency} sentence="لا تسجّلها مرة ثانية. تحقّق من نتيجتها أولاً." />
        : value !== null ? <MoneyLead top={hands} label={over ? "أكبر من المتاح" : "ستسدّد للإدارة"} end={eye()} value={value} hidden={hide} currency={currency} sentence={over ? `المتاح ${m(room)} فقط.` : value === room ? "وهذا كل ما بقي عليك." : `ويبقى عليك أن تسدّد ${m(room - value)}.`} />
        : room > 0 ? <MoneyLead top={hands} label="المتاح للتسديد" end={eye()} value={room} hidden={hide} currency={currency} sentence={held > 0 ? `بعد ${m(held)} تنتظر الموافقة.` : "كل ما عليك الآن."} />
        : <MoneyLead top={hands} label="المتاح للتسديد" word="لا شيء الآن" sentence={held > 0 ? `${m(held)} تنتظر موافقة الإدارة.` : "لا مبلغ عليك للإدارة."} />}>{body}</LeafPage>
  );
}

/** Nothing can be sent from here now: he looks again at where it stands. */
function Recheck({ onRefresh }: { onRefresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return <LeafButton testID="payment-recheck" kind="second" icon="refresh" label="حدّث الحالة" busy={busy} onPress={() => { setBusy(true); void onRefresh().finally(() => setBusy(false)); }} />;
}
