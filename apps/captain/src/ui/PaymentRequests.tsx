import { useLiveRevision } from "../services/liveBus";
// «تسجيل دفعة». Only a server-enabled electronic transfer routes to tsa_payment. Its status and receipt
// come from the original intent. Legacy transfers, postal receipts, cash and expenses keep their existing APIs.
// A retry after a lost reply uses the same ID until the draft changes.
// Motion: cards rise in, the chosen option fills with a short spring, the photo waits behind the NatureCare emblem, the
// confirmation pops its check; reduced motion (the app's switch or the system's) shows each state at once.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Image, Linking, Modal, Pressable, ScrollView, TextInput, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { randomUUID } from "expo-crypto";
import type { TsaIntent } from "@naturecare/ui/src/shamCash";
import { ManagedPaymentSheet, type PaymentSimulation } from "./ManagedPaymentSheet";
import type { api as captainApi } from "../services/api";
import { date, money } from "../domain/model";
import {
  draftErrors, firstDraftError, noteLabel, noteNeed, notePlaceholder, parseAmount, proofFileName, proofHint, proofNeed, proofSubject,
  applicableScope, requestKinds, requestRefusal, requestRoom, rowState, requestTabs, requestTitle, scopeLabels, showScope, submittedText,
  transferMethods, visibleRows,
  type DraftField, type PaymentProof, type PaymentRequestRow, type PaymentRequestsPage, type RequestDraft, type RequestKind,
  type RequestScope, type TransferMethod,
} from "../domain/payment-requests";
import { useAnimatedValue } from "./animation";
import { Card, Icon, Sheet, SegmentTabs, StatusBadge, Text, useTheme } from "./primitives";
import { FinanceWindow } from "./FinanceWindow";
import { PullRefresh, Stagger } from "./motion";
import { ShippingCamera, type CapturedPhoto } from "./ShippingCamera";
import { FieldError, PillButton, Reveal, buzz, native, usePress, useStill } from "./ShippingKit";
import { NatureLogoLoader, useShake } from "./ShippingMotion";

export type RequestService = Pick<typeof captainApi,
  "tsaPayment" | "paymentRequests" | "submitPaymentRequest" | "cancelPaymentRequest" | "paymentProofUrl" | "uploadPaymentProof">;
type Photo = { phase: "idle" | "camera" | "uploading" | "done" | "failed"; local?: CapturedPhoto; proof?: PaymentProof; request?: string; message?: string };
// The browser draws its own focus ring inside our bordered field; the field's border already shows the state.
const webPlain = native ? null : ({ outlineStyle: "none" } as object);
const blankDraft = (kind: RequestKind = "transfer"): RequestDraft => ({ kind, method: null, amount: "", note: "", proof: false, scope: "delivery" });

/** One of the choices (kind, method, balance): fills with the action colour on a short spring when chosen. */
function Choice({ label, hint, icon, on, onPress, testID, wide }: { label: string; hint?: string; icon: string; on: boolean; onPress: () => void; testID?: string; wide?: boolean }) {
  const { colors } = useTheme();
  const still = useStill();
  const press = usePress();
  const fill = useAnimatedValue(on ? 1 : 0);
  useEffect(() => {
    if (still) { fill.setValue(on ? 1 : 0); return; }
    const run = Animated.spring(fill, { toValue: on ? 1 : 0, speed: 26, bounciness: 6, useNativeDriver: false });
    run.start();
    return () => run.stop();
  }, [on, still, fill]);
  const ink = on && testID ? "#fff" : colors.primary;
  return (
    <Animated.View style={{ flexGrow: 1, flexBasis: wide ? "46%" : "30%", minWidth: wide ? 105 : 72, transform: still ? [] : [{ scale: press.scale }] }}>
      <Pressable testID={testID} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={hint ? label + "، " + hint : label}
        onPressIn={press.handlers.onPressIn} onPressOut={press.handlers.onPressOut} onPress={() => { buzz("select"); onPress(); }}>
        <Animated.View style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, padding: 6, gap: 2, justifyContent: "center",
          borderColor: fill.interpolate({ inputRange: [0, 1], outputRange: [colors.border, colors.action] }),
          backgroundColor: fill.interpolate({ inputRange: [0, 1], outputRange: [testID?colors.bg:colors.card, testID?colors.action:colors.soft] }) }}>
          <View style={{ flexDirection:"row-reverse", alignItems:"center", justifyContent:"center", gap:5 }}>
            {!testID&&<Icon name={icon} size={16} color={ink}/>}
            <Text style={{ fontWeight: "700", fontSize: 14, color: ink, flexShrink: 1, textAlign: "center" }}>{label}</Text>
          </View>
          {hint && !testID ? <Text style={{fontWeight:"700", fontSize: 13, color: on ? colors.primary : colors.muted, textAlign: "center" }}>{hint}</Text> : null}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

function FieldTitle({ children, optional }: { children: string; optional?: boolean }) {
  const { colors } = useTheme();
  return <Text style={{ fontWeight: "700", color: colors.text }}>{children}{optional ? <Text style={{ color: colors.muted, fontWeight: "400" }}> (اختياري)</Text> : null}</Text>;
}

/** The photo of the receipt, the notice or the invoice: camera, or a picture already on the phone (a Sham Cash
 *  screenshot), uploaded at once to private storage so sending stays quick and a retry reuses the same request id. */
function ProofField({ api, draft, photo, setPhoto, readonly, error }: { api: RequestService; draft: RequestDraft; photo: Photo; setPhoto: (p: Photo) => void; readonly: boolean; error?: string }) {
  const { colors } = useTheme();
  const shake = useShake();
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => {alive.current = false;}; }, []);
  const subject = proofSubject(draft.kind, draft.method);
  const need = proofNeed(draft.kind, draft.method);

  async function upload(local: CapturedPhoto, request = randomUUID()) {
    setPhoto({ phase: "uploading", local, request });
    try {
      const proof = await api.uploadPaymentProof({ uri: local.uri, file: local.file, name: local.name, mimeType: local.mimeType, size: local.size }, request);
      if (!alive.current) return;
      buzz("success");
      AccessibilityInfo.announceForAccessibility?.("تم رفع صورة " + subject);
      setPhoto({ phase: "done", local, proof, request });
    } catch (e) {
      if (!alive.current) return;
      shake.run(); buzz("error");
      setPhoto({ phase: "failed", local, request, message: requestRefusal(e) });
    }
  }
  async function pick() {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ["image/jpeg", "image/png"], multiple: false, copyToCacheDirectory: true });
      if (result.canceled) return;
      const a = result.assets[0];
      const mime = a.mimeType === "image/png" ? "image/png" : "image/jpeg";
      void upload({ uri: a.uri, file: a.file, name: proofFileName(draft.kind, draft.method, mime), mimeType: mime, size: a.size ?? 0 });
    } catch (e) { setPhoto({ phase: "failed", message: requestRefusal(e) }); }
  }

  if (photo.phase === "camera") {
    return <ShippingCamera orderNo={0} kind="handoff" subject={subject} hint={proofHint(draft.kind, draft.method)}
      fileName={(mime) => proofFileName(draft.kind, draft.method, mime)}
      onPhoto={(p) => void upload(p)} onCancel={() => setPhoto({ phase: "idle" })} testID="payment-camera" />;
  }
  const frame = { width: 76, height: 76, borderRadius: 16, overflow: "hidden" as const, backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.border };
  if (photo.local && photo.phase !== "idle") {
    const busy = photo.phase === "uploading";
    return (
      <Animated.View testID={"payment-proof-" + photo.phase} style={{ gap: 8, transform: [{ translateX: shake.x }] }}>
        <View accessible accessibilityLiveRegion="polite" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12, padding: 12, borderRadius: 18, borderWidth: 1,
          borderColor: photo.phase === "failed" ? colors.red : photo.phase === "done" ? colors.green : colors.border, backgroundColor: colors.card }}>
          <View style={frame}>
            <Image source={{ uri: photo.local.uri }} accessibilityLabel={"صورة " + subject} resizeMode="cover" style={{ flex: 1, opacity: busy ? 0.4 : 1 }} />
            {busy ? <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" }}>
              <NatureLogoLoader variant="fetch" size={34} label={"جارٍ رفع صورة " + subject} /></View> : null}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: "700", color: photo.phase === "done" ? colors.green : photo.phase === "failed" ? colors.red : colors.text }}>
              {busy ? "جارٍ رفع الصورة…" : photo.phase === "done" ? "تم رفع صورة " + subject : "لم تُرفع الصورة"}</Text>
            <Text style={{ fontSize: 13, color: colors.muted }}>{busy ? "لا تغلق الشاشة حتى يكتمل الرفع." : photo.phase === "done" ? "تصل للإدارة مع الطلب، ولا يراها غيرها." : photo.message}</Text>
          </View>
        </View>
        {!busy ? (
          <View style={{ flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" }}>
            {photo.phase === "failed" ? <PillButton testID="payment-proof-retry" label="أعد المحاولة" icon="refresh" onPress={() => photo.local && void upload(photo.local, photo.request)} disabled={readonly} grow /> : null}
            <PillButton testID="payment-proof-replace" label={photo.phase === "done" ? "تغيير الصورة" : "صورة أخرى"} icon="camera" kind="outline" onPress={() => setPhoto({ phase: "idle" })} disabled={readonly} grow={photo.phase === "done"} />
          </View>
        ) : null}
      </Animated.View>
    );
  }
  return (
    <View testID="payment-proof-idle" style={{ gap: 4 }}>
      <View style={{ gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderStyle: "dashed", borderColor: error ? colors.red : colors.border, backgroundColor: colors.soft }}>
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10 }}>
          <Icon name="camera" size={26} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "700" }}>{need === "required" ? "صورة " + subject : "صورة " + subject + " (اختياري)"}</Text>
            <Text style={{ fontSize: 13, color: colors.muted }}>{proofHint(draft.kind, draft.method)}</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" }}>
          {native ? <PillButton testID="payment-proof-camera" label="صوّر الآن" icon="camera" kind="outline" onPress={() => setPhoto({ phase: "camera" })} disabled={readonly} grow /> : null}
          <PillButton testID="payment-proof-pick" label={native ? "من الصور" : "اختر الصورة"} icon="receipt" kind="outline" onPress={() => void pick()} disabled={readonly} grow />
        </View>
      </View>
      <FieldError message={error ?? ""} />
    </View>
  );
}

/** One request in his list: what, how much, its state; a rejection's reason stands out; a pending one can be cancelled. */
function RequestRow({ row, index, currency, hidden, readonly, onCancel, onProof, onOpen }: {
  row: PaymentRequestRow; index: number; currency: string; hidden: boolean; readonly: boolean;
  onOpen: (row: PaymentRequestRow) => void;
  onCancel: (row: PaymentRequestRow) => Promise<void>; onProof: (proof: PaymentProof) => void;
}) {
  const { colors } = useTheme();
  const state = rowState(row);
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);
  const pending = row.status === "pending" && !row.tsa_managed;
  return (
    <Stagger index={index} group="payment-requests">
      <Card testID={"payment-request-" + row.request_no} style={{ gap: 8 }}>
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10 }}>
          <View style={{ width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: row.kind === "expense" ? colors.warningFill : colors.soft }}>
            <Icon name={row.kind === "expense" ? "receipt" : row.method === "shamcash" ? "wallet" : "cash"} size={20} color={row.kind === "expense" ? colors.warning : colors.primary} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontWeight: "700" }} numberOfLines={1}>{requestTitle(row)}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{date(row.created_at)}{row.scope === "shipping" ? " · " + scopeLabels.shipping : ""}</Text>
          </View>
          <View style={{ alignItems: "flex-start", gap: 4 }}>
            <Text style={{ fontWeight: "700", fontSize: 16 }}>{hidden ? "••••" : money(row.amount, currency)}</Text>
            <StatusBadge label={state.label} tone={state.tone === "neutral" ? "neutral" : state.tone} />
          </View>
        </View>
        {row.note ? <Text style={{ fontSize: 13, color: colors.muted }}>{row.note}</Text> : null}
        {row.status === "rejected" && row.reason ? (
          <View accessible accessibilityLabel={"سبب الرفض: " + row.reason} style={{ flexDirection: "row-reverse", gap: 8, padding: 10, borderRadius: 12, backgroundColor: colors.dangerFill }}>
            <Icon name="info" size={16} color={colors.red} />
            <Text style={{ flex: 1, fontSize: 13, color: colors.red }}><Text style={{ fontWeight: "700", color: colors.red }}>سبب الرفض: </Text>{row.reason}</Text>
          </View>
        ) : <Text style={{ fontSize: 12, color: colors.muted }}>{state.text}</Text>}
        {row.tsa_managed ? (
          <PillButton label={row.status === "approved" ? "عرض الإيصال" : row.status === "pending" ? "متابعة الحوالة" : "تفاصيل الحوالة"}
            testID={"tsa-resume-" + row.request_no} icon={row.status === "pending" ? "wallet" : "receipt"} kind="outline" onPress={() => onOpen(row)} disabled={readonly} />
        ) : (row.proof || pending) ? (
          <View style={{ flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" }}>
            {row.proof ? <PillButton label="عرض الصورة" icon="eye" kind="outline" onPress={() => row.proof && onProof(row.proof)} disabled={readonly} /> : null}
            {pending && !asking ? <PillButton testID={"payment-request-cancel-" + row.request_no} label="إلغاء الطلب" icon="x" kind="outline" onPress={() => setAsking(true)} disabled={readonly} /> : null}
            {pending && asking ? <>
              <PillButton testID={"payment-request-cancel-confirm-" + row.request_no} label="تأكيد الإلغاء" icon="x" kind="danger" busy={busy} disabled={readonly}
                onPress={() => { setBusy(true); void onCancel(row).finally(() => { setBusy(false); setAsking(false); }); }} />
              <PillButton label="تراجع" kind="outline" onPress={() => setAsking(false)} disabled={busy} />
            </> : null}
          </View>
        ) : null}
      </Card>
    </Stagger>
  );
}

export function PaymentRequestsScreen({ api, simulation, currency, hidden, readonly, backLabel = "رجوع إلى حسابي", onBack, onChanged, onBusy, onNotice }: {
  api: RequestService;
  simulation?: PaymentSimulation;
  currency: string;
  hidden: boolean;
  readonly: boolean;
  backLabel?: string;
  onBack?: () => void;
  /** A request was recorded or cancelled: the rest of the app reads his balance again. */
  onChanged?: () => void;
  /** True while a request or a photo waits for the server: the app keeps him on this screen until it answers. */
  onBusy?: (busy: boolean) => void;
  onNotice?: (text: string, error?: boolean) => void;
}) {
  const { colors, s } = useTheme();
  const still = useStill();
  const [page, setPage] = useState<PaymentRequestsPage | null | undefined>(undefined);
  const [loadError, setLoadError] = useState("");
  const [pulling, setPulling] = useState(false);
  const [tab, setTab] = useState<"pending" | "all">("pending");
  const [review,setReview]=useState(false);
  const [payment, setPayment] = useState<{ row: PaymentRequestRow } | { initial: TsaIntent } | null>(null);
  const [source, setSource] = useState<"personal" | "other">("personal");
  const [sender, setSender] = useState("");
  const reviewed = useRef("");
  const [draft, setDraft] = useState<RequestDraft>(() => simulation ? { ...blankDraft(), method: "shamcash", amount: "25000" } : blankDraft());
  const [photo, setPhoto] = useState<Photo>({ phase: "idle" });
  const [shown, setShown] = useState(false);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState("");
  const [done, setDone] = useState<PaymentRequestRow | null>(null);
  const requestId = useRef(randomUUID());
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const formY = useRef(0), listY=useRef(0), submitting=useRef(false);
  const mounted = useRef(true);
  const shake = useShake();
  useEffect(() => {mounted.current=true; return () => { mounted.current = false; };}, []);
  useEffect(() => { onBusy?.(sending || photo.phase === "uploading"); }, [sending, photo.phase, onBusy]);
  useEffect(() => () => onBusy?.(false), [onBusy]);

  const revision=useLiveRevision("payments",!readonly);
  const read=useRef(0);
  const load = useCallback(async () => {
    const n=++read.current;
    try {
      const next = await api.paymentRequests();
      if (!mounted.current||n!==read.current) return;
      setPage(next); setLoadError("");
    } catch (e) { if (mounted.current&&n===read.current) setLoadError(requestRefusal(e)); }
  }, [api]);
  useEffect(() => { let live = true; queueMicrotask(() => { if (live) void load(); }); return () => { live = false; }; }, [load,revision]);

  const balance = page?.balance;
  const scope = balance ? applicableScope(balance, draft.scope) : draft.scope;
  const room = balance ? requestRoom(balance, scope) : 0;
  const method = draft.kind === "transfer" ? draft.method : null;
  const electronic = method === "shamcash" && page?.tsa_enabled === true;
  const unavailable = electronic && page?.tsa_online !== true;
  const unlinked = electronic && !page?.tsa_primary;
  const requestLink = async () => {
    if (readonly || submitting.current || !/^[A-Za-z0-9_-]{16,128}$/.test(sender.trim())) return;
    submitting.current = true;
    setSending(true); setRefusal("");
    try {
      await api.tsaPayment("link", { sender: sender.trim() });
      await load();
      setSender("");
    } catch (e) { setRefusal(requestRefusal(e)); }
    finally { submitting.current = false; if (mounted.current) setSending(false); }
  };
  const need = proofNeed(draft.kind, method, electronic);
  const draftNow = { ...draft, scope, note: electronic ? "" : draft.note, proof: !electronic && photo.phase === "done" };
  const live = shown ? draftErrors(draftNow, balance, electronic) : {};
  const value = parseAmount(draft.amount);
  const rows = page?.rows ?? [];
  const reserved = electronic ? rows.find(r => r.tsa_managed && r.status === "pending" && r.scope === scope) : undefined;
  const pendingCount = rows.filter((r) => r.status === "pending").length;
  const list = visibleRows(rows, tab);
  const edit = (next: Partial<RequestDraft>) => {
    setDraft((d) => ({ ...d, ...next }));
    setRefusal("");
    // A new request after a changed form: a lost reply's retry keeps the id only while the form is unchanged.
    requestId.current = randomUUID();
  };

  async function send() {
    if (submitting.current || sending || readonly) return;
    if (reserved) { setReview(false); setPayment({ row: reserved }); return; }
    const found = draftErrors(draftNow, balance, electronic);
    setShown(true);
    if (photo.phase === "uploading") { setRefusal("انتظر حتى يكتمل رفع الصورة."); return; }
    const first = firstDraftError(found);
    if (first) {
      setReview(false);
      shake.run(); buzz("error");
      AccessibilityInfo.announceForAccessibility?.(hidden&&first==="amount"&&value!==null&&value>room?"المبلغ يتجاوز المتاح على هذا الرصيد":found[first] ?? "");
      scroll.current?.scrollTo({ y: Math.max(0, formY.current - 12), animated: !still });
      return;
    }
    const key = JSON.stringify([requestId.current, scope, electronic, source, page?.tsa_primary]);
    if (unlinked || unavailable || (review && reviewed.current !== key)) {
      setReview(false);
      setRefusal("تغيّرت حالة الدفع. راجع الرصيد والطريقة قبل المتابعة.");
      return;
    }
    if(!review){reviewed.current=key;setReview(true);return}
    submitting.current=true;
    setSending(true); setRefusal("");
    try {
      if (electronic) {
        const next = await api.tsaPayment("create", { kind: "captain", source, id: requestId.current, amount: value!, scope });
        if (!mounted.current) return;
        if (!next || next.kind !== "captain" || !next.id || next.scope !== scope || Number(next.amount) !== value)
          throw Error("تعذّر التحقق من طلبك. راجع دفعاتك ولا تُعد التحويل.");
        setPayment({ initial: next });
        setTab(next.status === "pending" || next.status === "review" ? "pending" : "all");
        setDraft(simulation ? { ...blankDraft(), method: "shamcash" } : blankDraft()); setPhoto({ phase: "idle" }); setShown(false); setDone(null);
        requestId.current = randomUUID();
        onChanged?.();
        void load();
        buzz("select");
        return;
      }
      const row = await api.submitPaymentRequest(requestId.current, draftNow, photo.proof?.id ?? null);
      if (!mounted.current) { onNotice?.(submittedText(row)); return; }
      buzz("success");
      AccessibilityInfo.announceForAccessibility?.(submittedText(row));
      setDone(row); setTab("pending");
      setDraft(blankDraft(draft.kind)); setPhoto({ phase: "idle" }); setShown(false);
      requestId.current = randomUUID();
      onChanged?.();
      void load();
      scroll.current?.scrollTo({ y: 0, animated: !still });
    } catch (e) {
      const text = requestRefusal(e);
      if (!mounted.current) { onNotice?.(text, true); return; }
      if (electronic) void load();
      shake.run(); buzz("error");
      setRefusal(text);
      AccessibilityInfo.announceForAccessibility?.(text);
    } finally { submitting.current=false; if (mounted.current) {setReview(false);setSending(false);} }
  }
  async function cancel(row: PaymentRequestRow) {
    try {
      await api.cancelPaymentRequest(row.id);
      onNotice?.("أُلغي الطلب " + requestTitle(row) + ". لم يُخصم شيء من رصيدك.");
      onChanged?.();
      await load();
    } catch (e) { onNotice?.(requestRefusal(e), true); }
  }
  async function openProof(proof: PaymentProof) {
    try { await Linking.openURL(await api.paymentProofUrl(proof)); } catch (e) { onNotice?.(requestRefusal(e), true); }
  }

  // Once he has pressed «إرسال», each field's message follows what he types (the server's words), never a stale one.
  const fieldError = (f: DraftField) => {
    if (!shown) return undefined;
    if (hidden&&f==="amount"&&value!==null&&value>room) return "المبلغ يتجاوز المتاح على هذا الرصيد";
    return live[f];
  };
  const header = (
    <View style={[s.row, { gap: 10, alignItems: "flex-start" }]}>
      {!!onBack && (
        <Pressable testID="payment-requests-back" accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} style={s.iconButton} hitSlop={4}>
          <Icon name="back" size={20} color={colors.text} />
        </Pressable>
      )}
      <View style={{ flex: 1, minWidth: 0, paddingTop: 4 }}>
        <Text accessibilityRole="header" style={{ fontSize: 22, lineHeight: 34, fontWeight: "700" }}>تسجيل دفعة</Text>

      </View>
    </View>
  );

  if (page === undefined && !loadError) {
    return (
      <View style={{ flex: 1 }} testID="payment-requests-screen">
        <ScrollView contentContainerStyle={[s.content, { gap: 14 }]}>{header}
          <View accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ جلب رصيدك وطلباتك" style={{ alignItems: "center", paddingVertical: 48, gap: 10 }}>
            <NatureLogoLoader variant="fetch" size={56} label="جارٍ جلب رصيدك وطلباتك" />
            <Text style={{ color: colors.muted }}>جارٍ جلب رصيدك وطلباتك…</Text>
          </View>
        </ScrollView>
      </View>
    );
  }
  if (page === null || (!page && loadError)) {
    return (
      <View style={{ flex: 1 }} testID="payment-requests-screen">
        <ScrollView contentContainerStyle={[s.content, { gap: 14 }]}>{header}
          <Card style={{ alignItems: "center", gap: 10, paddingVertical: 28 }}>
            <Icon name={page === null ? "lock" : "refresh"} size={36} color={colors.muted} />
            <Text style={{ fontWeight: "700", textAlign: "center" }}>{page === null ? "تسجيل الدفعات غير متاح بعد" : "تعذّر جلب رصيدك"}</Text>
            <Text style={{ color: colors.muted, textAlign: "center" }}>{page === null ? "حدّث التطبيق أو تواصل مع الإدارة." : loadError}</Text>
            {page !== null ? <PillButton label="أعد المحاولة" icon="refresh" onPress={() => { setLoadError(""); setPage(undefined); void load(); }} /> : null}
          </Card>
        </ScrollView>
      </View>
    );
  }

  const b = page!.balance;
  const blocked=sending||photo.phase==="uploading"||photo.phase==="camera"||!!payment;
  const projection = !hidden && value!==null&&value<=room ? money(b.total-value,currency) : null;
  return (
    <FinanceWindow title="تسجيل دفعة" testID="payment-requests-screen" closeID="payment-requests-back" onBack={onBack} backLabel={backLabel} busy={blocked}>
      <PullRefresh refreshing={pulling} onRefresh={() => { setPulling(true); void load().finally(() => { if (mounted.current) setPulling(false); }); }}>
        <ScrollView ref={scroll} contentContainerStyle={[s.content, { gap: 8, paddingBottom: 120 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {done ? (
            <Reveal key={done.id}>
              <View testID="payment-request-done" accessible accessibilityLiveRegion="polite" style={{ flexDirection: "row-reverse", gap: 12, alignItems: "center", padding: 14, borderRadius: 18, backgroundColor: colors.successFill }}>
                <NatureLogoLoader variant="done" size={40} label="سُجّل الطلب" />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontWeight: "700", color: colors.green }}>سُجّل الطلب {requestTitle(done)}</Text>
                  <Text style={{ fontSize: 13, color: colors.text }}>{submittedText(done)}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="إخفاء الرسالة" onPress={() => setDone(null)} hitSlop={8}><Icon name="x" size={18} color={colors.muted} /></Pressable>
              </View>
            </Reveal>
          ) : null}

          <View onLayout={(e) => { formY.current = e.nativeEvent.layout.y; }}>
            <Reveal delay={still ? 0 : 60}>
              <View style={{ gap: 9 }} testID="payment-request-form">
                <View style={[s.row,{gap:6}]}>
                {simulation ? <Text style={{ flex: 1, color: colors.warning, fontWeight: "700" }}>محاكاة محلية · لا تحوّل أموالاً</Text> :
                <View accessibilityRole="radiogroup" accessibilityLabel="نوع الطلب" style={[s.row,{flex:1,gap:3,flexWrap:"wrap",padding:3,borderRadius:14,backgroundColor:colors.bg}]}>
                  {requestKinds.map((k) => <Choice key={k.key} wide testID={"payment-kind-" + k.key} label={k.label} hint={k.hint} icon={k.icon} on={draft.kind === k.key}
                    onPress={() => { if(blocked||draft.kind===k.key)return; edit({ kind: k.key, method: k.key === "expense" ? null : draft.method }); setPhoto({ phase: "idle" }); setShown(false); }} />)}
                </View>}
                <Pressable testID="payment-history" accessibilityRole="button" onPress={()=>scroll.current?.scrollTo({y:listY.current,animated:!still})}
                  style={[s.row,{minWidth:48,minHeight:48,gap:3}]}><Icon name="receipt" size={15}/><Text style={{fontSize:13,fontWeight:"700",color:colors.primary}}>دفعاتي</Text>
                </Pressable>
                </View>
                {!simulation && draft.kind === "transfer" ? (
                  <View style={{ gap: 8 }}>
                    <View accessibilityRole="radiogroup" accessibilityLabel="نوع العملية" style={[s.row,{gap:3,flexWrap:"wrap",padding:3,borderRadius:14,backgroundColor:colors.bg}]}>
                      {transferMethods.map((m) => <Choice key={m.key} testID={"payment-method-" + m.key} label={m.label} hint={m.key === "shamcash" && page?.tsa_enabled ? "تحويل إلى الإدارة" : m.hint} icon={m.icon} on={draft.method === m.key}
                        onPress={() => { if (!blocked&&draft.method !== m.key) { edit({ method: m.key as TransferMethod }); setPhoto({ phase: "idle" }); } }} />)}
                    </View>
                    <FieldError message={fieldError("method") ?? ""} />
                  </View>
                ) : (
                  null
                )}

                {unlinked && !reserved && <Reveal>
                  <View style={{ padding: 14, gap: 10, backgroundColor: colors.soft, borderRadius: 16 }}>
                    <Text style={{ fontWeight: "700" }}>اربط محفظتك الشخصية في شام كاش.</Text>
                    <Text style={s.muted}>ستكون محفظتك الأساسية، وسنتحقق من دفعاتك منها تلقائياً دون رمز دفع أو رقم عملية.</Text>
                    {!!page?.tsa_link && <Text>طلب توثيق العنوان المنتهي بـ {page.tsa_link.slice(-4)} قيد المراجعة. لا تحوّل الآن.</Text>}
                    <TextInput testID="tsa-link-address" value={sender} onChangeText={setSender} autoCapitalize="none" autoCorrect={false}
                      accessibilityLabel="عنوان محفظتي الشخصية" placeholder="عنوان محفظتي الشخصية" maxLength={128}
                      style={{ backgroundColor: colors.warningFill, padding: 12, borderRadius: 12, color: colors.primary, textAlign: "left" }} />
                    <PillButton label={page?.tsa_link ? "تعديل طلب الربط" : "إرسال طلب التوثيق"} icon="wallet" busy={sending}
                      disabled={readonly || !/^[A-Za-z0-9_-]{16,128}$/.test(sender.trim())} onPress={() => void requestLink()} />
                    <PillButton kind="outline" icon="refresh" label="تحديث حالة التوثيق" onPress={() => void load()} />
                  </View>
                </Reveal>}
                {electronic && (!unlinked || reserved) && <Reveal>
                  {!reserved && <View style={[s.row, {gap: 8, marginBottom: 8}]}>
                    <Choice label="من محفظتي" testID="tsa-personal" icon="wallet" hint={"الأساسية · " + (hidden ? "••••" : page?.tsa_primary?.slice(-4))}
                      on={source === "personal"} onPress={() => { setSource("personal"); requestId.current = randomUUID(); }} />
                    <Choice label="من محفظة أخرى" testID="tsa-other" icon="transfer" hint="برمز دفع" on={source === "other"}
                      onPress={() => { setSource("other"); requestId.current = randomUUID(); }} />
                  </View>}
                  <View style={[s.row, { gap: 8, padding: 11, backgroundColor: unavailable ? colors.warningFill : colors.soft, borderRadius: 14 }]}>
                    <Icon name={unavailable ? "hourglass" : "wallet"} size={21} color={unavailable ? colors.warning : colors.primary} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={{ fontWeight: "700" }}>{reserved ? "دفعة قائمة · " + scopeLabels[scope] : unavailable ? "التحقق متوقّف مؤقتاً" : "دفعة إلى محفظة الإدارة"}</Text>
                      <Text style={s.muted}>{reserved ? rowState(reserved).text : unavailable
                        ? "لا تحوّل الآن. إن أرسلت المبلغ فتابع طلبك من دفعاتي."
                        : source === "personal" ? "سجّل الدفعة قبل التحويل من محفظتك الأساسية. لا يلزم رمز أو رقم عملية."
                        : "استخدم المحفظة بإذن صاحبها وأضف رمز الدفعة في الملاحظات. لن تُربط هذه المحفظة بحسابك."}</Text>
                      {unavailable && <PillButton kind="outline" icon="refresh" label="تحديث الحالة" onPress={() => void load()} />}
                    </View>
                  </View>
                </Reveal>}
                {showScope(b) ? (
                  <View style={{ gap: 8 }}>
                    <FieldTitle>يُخصم من</FieldTitle>
                    <View accessibilityRole="radiogroup" style={{ flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" }}>
                      {(["delivery", "shipping"] as RequestScope[]).map((k) => <Choice key={k} wide label={scopeLabels[k]} icon={k === "shipping" ? "truck" : "box"}
                        hint={hidden ? undefined : money(k === "shipping" ? b.shipping : b.delivery, currency)} on={scope === k} onPress={() => !blocked&&edit({ scope: k })} />)}
                    </View>
                  </View>
                ) : null}

                {!reserved && <Animated.View style={{ gap: 6, transform: [{ translateX: fieldError("amount") ? shake.x : 0 }] }}>
                  <View style={[s.row,{justifyContent:"space-between",gap:6,flexWrap:"wrap"}]}>
                    <FieldTitle>قيمة الدفعة</FieldTitle>
                    {room>0&&!hidden&&<Pressable testID="payment-amount-all" accessibilityRole="button" accessibilityLabel={"كامل المتاح "+money(room,currency)}
                      disabled={blocked} onPress={()=>edit({amount:String(room)})} style={{minHeight:44,justifyContent:"center"}}>
                      <Text style={{fontSize:13,color:colors.primary,fontWeight:"700"}}>كامل المتاح · {money(room,currency)}</Text>
                    </Pressable>}
                  </View>
                  <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14,
                    borderColor: fieldError("amount") ? colors.red : colors.border, backgroundColor: colors.card }}>
                    <TextInput testID="payment-amount" accessibilityLabel="قيمة الدفعة بالليرة" accessibilityHint={fieldError("amount")} value={draft.amount}
                      onChangeText={(t) => edit({ amount: t })} keyboardType="decimal-pad" inputMode="decimal" editable={!readonly && !sending} placeholder="0"
                      placeholderTextColor={colors.muted} style={[{ flex: 1, minWidth: 0, width: 0, minHeight: 52, fontSize: 24, fontWeight: "700", color: colors.text, textAlign: "right" }, webPlain]} />
                    <Text numberOfLines={1} style={{ color: colors.muted, fontWeight: "700",flexShrink:0 }}>{currency}</Text>
                  </View>
                  <View style={[s.row,{backgroundColor:colors.soft,minHeight:38,borderRadius:11,padding:7,gap:6}]}>
                    <Icon name="hourglass" size={15}/>
                    <Text accessibilityLiveRegion="polite" style={{flex:1,fontSize:13,color:!hidden&&value!==null&&value>room?colors.red:colors.primary}}>
                      {projection?"إجمالي العهدة بعد اعتمادها · "+projection:!hidden&&value!==null&&value>room?"تجاوزت المتاح بـ "+money(value-room,currency):electronic?"يُخصم المبلغ عند مطابقة الحوالة":"يبقى الرصيد كما هو حتى موافقة الإدارة"}
                    </Text>
                  </View>
                  <FieldError message={fieldError("amount") ?? ""} />
                </Animated.View>}

                {need !== "none" ? (
                  <View style={{ gap: 6 }}>
                    <ProofField api={api} draft={draft} photo={photo} setPhoto={setPhoto} readonly={readonly || sending} error={fieldError("proof")} />
                  </View>
                ) : null}

                {!electronic && (draft.kind === "expense" || draft.method) ? (
                  <View style={{ gap: 6 }}>
                    <FieldTitle optional={noteNeed(draft.kind, method) === "optional"}>{noteLabel(draft.kind, method)}</FieldTitle>
                    <TextInput testID="payment-note" accessibilityLabel={noteLabel(draft.kind, method)} accessibilityHint={fieldError("note")} value={draft.note}
                      onChangeText={(t) => edit({ note: t })} multiline maxLength={500} editable={!readonly && !sending} placeholder={notePlaceholder(draft.kind, method)}
                      placeholderTextColor={colors.muted} textAlignVertical="top"
                      style={[{ minHeight: 56, borderRadius: 16, borderWidth: 1, padding: 12, fontSize: 16, color: colors.text, textAlign: "right",
                        borderColor: fieldError("note") ? colors.red : colors.border, backgroundColor: colors.card }, webPlain]} />
                    <View style={{ flexDirection: "row-reverse", justifyContent: "space-between" }}>
                      <FieldError message={fieldError("note") ?? ""} />
                      <Text style={{ fontSize: 12, color: colors.muted }}>{draft.note.length}/500</Text>
                    </View>
                  </View>
                ) : null}

                {refusal ? (
                  <Animated.View style={{ transform: [{ translateX: shake.x }] }}>
                    <View accessible accessibilityRole="alert" style={{ flexDirection: "row-reverse", gap: 8, padding: 12, borderRadius: 14, backgroundColor: colors.dangerFill }}>
                      <Icon name="info" size={18} color={colors.red} />
                      <Text style={{ flex: 1, color: colors.red, fontSize: 14 }}>{refusal}</Text>
                    </View>
                  </Animated.View>
                ) : null}

                {readonly&&<Text style={s.muted}>اتصل بالإنترنت لتسجيل دفعة.</Text>}
              </View>
            </Reveal>
          </View>

          <View style={{ gap: 10 }} onLayout={e=>{listY.current=e.nativeEvent.layout.y;}}>
          <Reveal>
            <View testID="payment-balance" style={{borderRadius:15,padding:10,gap:5,backgroundColor:colors.navy}}>
              <View style={[s.row,{gap:5,flexWrap:"wrap"}]}>
                <Icon name="wallet" size={17} color="#fff"/>
                <Text style={{color:"#fff",fontSize:14,flex:1}}>المطلوب منك الآن</Text>
                <Text style={{color:"#fff",fontWeight:"700",fontSize:18}}>{hidden?"••••":money(b.total,currency)}</Text>
              </View>
              <Text style={{color:"#fff",fontSize:12}}>قيد التأكيد {hidden?"••••":money(b.pending,currency)} · المتاح {hidden?"••••":money(room,currency)}</Text>
            </View>
          </Reveal>

            <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" }}>
              <Text accessibilityRole="header" style={{ fontSize: 18, fontWeight: "700" }}>طلباتك</Text>
              {pendingCount ? <StatusBadge label={pendingCount + " قيد التأكيد"} tone="warning" /> : null}
            </View>
            <SegmentTabs value={tab} onChange={setTab} items={requestTabs.map((t) => ({ key: t.key, label: t.label, badge: t.key === "pending" ? pendingCount : rows.length }))} />
            {list.length ? list.map((row, i) => (
              <RequestRow key={row.id} row={row} index={i} currency={currency} hidden={hidden} readonly={readonly || blocked} onOpen={row => setPayment({ row })} onCancel={cancel} onProof={(p) => void openProof(p)} />
            )) : (
              <Card style={{ alignItems: "center", gap: 8, paddingVertical: 24 }}>
                <Icon name="inbox" size={32} color={colors.muted} />
                <Text style={{ fontWeight: "700" }}>{tab === "pending" ? "لا طلبات قيد التأكيد" : "لم تسجّل دفعة بعد"}</Text>
                <Text style={{ fontSize: 13, color: colors.muted, textAlign: "center" }}>ما تسجّله يظهر هنا مع قرار الإدارة.</Text>
              </Card>
            )}
            {loadError ? <Text style={{ fontSize: 13, color: colors.red, textAlign: "center" }}>{loadError}</Text> : null}
          </View>
        </ScrollView>
      </PullRefresh>
      <View style={[s.sheetFooter,s.row,{gap:7,paddingVertical:9}]}>
        <PillButton testID="payment-request-send" label={reserved?"متابعة الدفعة الحالية":sending?"جارٍ الإرسال…":draft.kind==="expense"?"مراجعة المصروف":"مراجعة الدفعة"} icon="check" busy={sending}
          disabled={readonly||blocked||((unavailable || unlinked) && !reserved)} onPress={()=>void send()} grow/>
        {onBack&&<Pressable accessibilityRole="button" onPress={onBack} disabled={blocked} style={[s.row,{gap:5,paddingHorizontal:18,minHeight:48,borderRadius:14,backgroundColor:colors.soft}]}>
          <Icon name="back" size={16}/><Text style={{color:colors.primary,fontWeight:"700"}}>رجوع</Text>
        </Pressable>}
      </View>
      {(review || payment) && <Modal visible transparent onRequestClose={() => {
        if (!submitting.current) { setReview(false); setPayment(null); }
      }}>
        {payment ? <ManagedPaymentSheet request={api.tsaPayment} simulation={simulation} source={payment} hidden={hidden} readonly={readonly}
          onClose={() => {
            setPayment(null);
            scroll.current?.scrollTo({ y: listY.current, animated: !still });
          }}
          onUpdated={() => {
            setTab("all"); onChanged?.(); void load();
          }} /> :
        <Sheet title="مراجعة الدفعة" edge closeDisabled={sending} onClose={()=>setReview(false)}>
          <Text style={{fontWeight:"700"}}>{draft.kind==="expense"?"مصاريف عمل":transferMethods.find(m=>m.key===method)?.label} · {scopeLabels[scope]}</Text>
          <Text style={{fontSize:24,fontWeight:"700"}}>{hidden?"••••":money(value??0,currency)}</Text>
          {!!draftNow.note&&<Text>{draftNow.note}</Text>}
          {draftNow.proof&&<Text>الصورة مرفقة</Text>}
          {projection&&<Text style={{color:colors.primary,fontWeight:"700"}}>العهدة بعد اعتماد الدفعة · {projection}</Text>}
          <Text style={s.muted}>{electronic
            ? source === "personal" ? "حوّل من محفظتك الأساسية فقط بعد تسجيل الدفعة. الخصم تلقائي عند المطابقة." : "بعد تجهيز الرمز، أضفه إلى ملاحظات شام كاش عند التحويل. يُخصم المبلغ بعد المطابقة فقط."
            : "يبقى الرصيد كما هو حتى موافقة الإدارة."}</Text>
          <View style={[s.row,{gap:8}]}>
            <PillButton label={electronic ? source === "personal" ? "تسجيل الدفعة" : "تجهيز رمز الدفع" : "إرسال للتأكيد"} testID="payment-review-confirm" grow icon="checkc" busy={sending} disabled={readonly||sending} onPress={()=>void send()}/>
            <Pressable accessibilityRole="button" disabled={sending} onPress={()=>setReview(false)} style={{minHeight:48,justifyContent:"center",paddingHorizontal:15}}>
              <Text style={{fontWeight:"700",color:colors.primary}}>تعديل</Text>
            </Pressable>
          </View>
        </Sheet>}
      </Modal>}
    </FinanceWindow>
  );
}

