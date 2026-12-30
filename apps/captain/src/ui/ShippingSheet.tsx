// The officer's sheet for a shipping order (docs/design/captain-shipping-ui.ar.md + captain-shipping-plan-v2.ar.md).
// It renders the app's Sheet itself when `onClose` is given (so the main button is pinned in the Sheet footer, above the
// keyboard, instead of living inside the scroll). Views: choose the next step (a main card, quick contact outcomes, other
// moves, the reassign entry), fill it in (forms per move, the camera for the hand-over notice), confirm (final moves only),
// update the notice (after a reassign) and the success view (with the WhatsApp / image share offer after a hand-over).
// After the first step the big header collapses to one line so the form is visible at once.
// Motion: transform/opacity on the native driver; widths, stroke offsets and colours on JS; nothing sets state per frame.
// Reduced motion (app preference or system) gives the final state at once, colours and texts still carry the meaning.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, BackHandler, Linking, Pressable, TextInput, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import { ScreenTransition, StateGlyph, ease, landRun, type TransitionKind } from "@naturecare/ui";
import { Card, CopyButton, Icon, RollingNumber, Sheet, StatusBadge, Text, UiContext, toneColors, useFit, useTheme } from "./primitives";
import { canChangePayment, money } from "../domain/model";
import { api } from "../services/api";
import {
  defaultBearer, failureReasons, isShipping, latinDigits, noOpsReason, normalizeWaybill, parseLoss, shippingOpRules, shippingOps, shippingStages,
  collectionLine, defaultPickupReminderTemplate, shippingAmounts, stepIssue, trackingLink, waybillOk, type ShippingAmounts, type ShippingCompany, type ShippingDue, type ShippingOp, type StepIssue,
} from "../domain/shipping";
import { cancelReasons, dueChip, groupOps, latestReceipt, needsReceiptUpdate, opFooterLabels, opTitles } from "../domain/shipping-flow";
import type { ShippingReceipt } from "../domain/shipping-stock";
import type { Order, ShippingStage } from "../domain/types";
import { useAnimatedValue } from "./animation";
import { CompanyLoading } from "./Loading";
import { ShippingJourney } from "./ShippingJourney";
import { FieldError, FieldLabel, PillButton, Reveal, buzz, native, usePress, useStill } from "./ShippingKit";
import { NatureLogoLoader, ShippingGlyph, shippingMotion, useDelayedFlag, useShake, type ShippingGlyphName } from "./ShippingMotion";
import { ShippingReceiptCapture, type ConfirmedReceipt } from "./ShippingReceiptCapture";
import { PickupReminder, ShareActions, ShareOffer, type ShareContext } from "./ShippingShare";
import type { ShippingPayload } from "./shippingActions";

export type { ShippingPayload };

type Step = "choose" | "form" | "confirm" | "update";
type Phase = "idle" | "saving" | "success" | "error";
type Bearer = "naturecare" | "captain";
const stepOrder: Record<Step, number> = { choose: 0, form: 1, update: 1, confirm: 2 };
const stageGlyph: Record<ShippingStage, ShippingGlyphName> = {
  awaiting_confirmation: "parcel", awaiting_handoff: "parcel", handed_to_carrier: "parcel", in_transit: "truck", arrived: "parcel", delivery_failed: "fail",
  delivered_by_carrier: "check", return_started: "return", return_received: "return", reassigned: "return",
};
const noteIssueFields = ["reason", "note"];

/** The officer's sheet for a shipping order: where the parcel is, and the next move the server allows. */
export function ShippingSheet({
  order, currency, readonly, onRun, onClose, onReassign, onChangeMethod, reassignAvailable = false, due, pickupTemplate, company: companyProp, phoneCountry, onReceiptUpdated,
}: {
  order: Order;
  currency: string;
  readonly: boolean;
  /** Runs one move on the server (CaptainApp: `shippingCall` from ./shippingActions). Resolves when accepted, throws the Arabic reason. */
  onRun: (op: ShippingOp, payload: ShippingPayload) => Promise<void>;
  /** When given, the sheet renders the app's Sheet itself (pinned footer) and closes with it: do NOT wrap it in another Sheet. */
  onClose?: () => void;
  /** Opens the reassign screen (Engineer C). The entry card shows only when `reassignAvailable` is true. */
  onReassign?: () => void;
  /** Opens «تغيير طريقة الدفع» (cash to the company or Sham Cash prepaid), offered until the hand-off. */
  onChangeMethod?: () => void;
  reassignAvailable?: boolean;
  /** The server's due state of this order (header chip; «ذكّر الزبون بالاستلام» for `pickup`). */
  due?: { state: ShippingDue["state"]; days: number } | null;
  /** The captain's pickup-reminder template (default: defaultPickupReminderTemplate). */
  pickupTemplate?: string | null;
  /** The order's shipping company when the caller already has it (else the sheet fetches the list). */
  company?: ShippingCompany | null;
  /** The configured phone country code for WhatsApp numbers (default 963). */
  phoneCountry?: string;
  /** Called after an updated notice is confirmed, so the caller refreshes the order (the banner goes away). */
  onReceiptUpdated?: () => void | Promise<void>;
}) {
  const { colors, s } = useTheme();
  const fit = useFit(), { width } = useWindowDimensions();
  const still = useStill();
  const { prefs } = React.useContext(UiContext);
  const large = prefs.font === "large";

  // ---- the shipping company (a failed fetch is not silent) ----
  const [companies, setCompanies] = useState<{ status: "loading" | "ok" | "error"; rows: ShippingCompany[] }>({ status: "loading", rows: [] });
  const [attempt, setAttempt] = useState(0);
  const retryCompanies = () => { setCompanies((c) => ({ ...c, status: "loading" })); setAttempt((n) => n + 1); };
  useEffect(() => {
    if (companyProp) return;
    let live = true;
    api.shippingCompanies()
      .then((rows) => live && setCompanies({ status: "ok", rows: rows as ShippingCompany[] }))
      .catch(() => live && setCompanies({ status: "error", rows: [] }));
    return () => { live = false; };
  }, [attempt, companyProp]);
  const company = companyProp ?? companies.rows.find((c) => c.id === order.shipping_company_id);
  const companyStatus = companyProp ? "ok" : companies.status;

  // ---- the confirmed notice photos (for the share actions) ----
  const [receipts, setReceipts] = useState<ShippingReceipt[]>([]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const stageNow = order.shipping_stage;
  const mayHaveReceipt = !!stageNow && stageNow !== "awaiting_confirmation" && stageNow !== "awaiting_handoff";
  const loadReceipts = useCallback(() => {
    api.shippingReceiptList(order.id).then((rows) => { if (alive.current) setReceipts(rows); }).catch(() => {});
  }, [order.id]);
  useEffect(() => { if (mayHaveReceipt && !readonly) loadReceipts(); }, [mayHaveReceipt, readonly, loadReceipts, order.receipt_update_pending]);

  // ---- the journey of the sheet ----
  const [step, setStep] = useState<Step>("choose");
  const [op, setOp] = useState<ShippingOp | null>(null);
  const [waybill, setWaybill] = useState("");
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<Bearer | null>(null);
  const [loss, setLoss] = useState("0");
  const [infoOk, setInfoOk] = useState(false);
  const [amountOk, setAmountOk] = useState(false);
  const [receipt, setReceipt] = useState<ConfirmedReceipt | null>(null);
  const [updated, setUpdated] = useState<ConfirmedReceipt | null>(null);
  const [uploading, setUploading] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [issue, setIssue] = useState<StepIssue | null>(null);
  const [failure, setFailure] = useState("");
  const [slow, setSlow] = useState(false);
  const [done, setDone] = useState<{ label: string; offer: boolean; receipt: ShippingReceipt | null } | null>(null);
  const [savedWaybill, setSavedWaybill] = useState("");
  const bearer: Bearer = picked ?? defaultBearer(company);

  const available = isShipping(order) ? shippingOps(order) : [];
  const stage = stageNow ? shippingStages[stageNow] : null;
  const link = trackingLink(company?.tracking_url, order.waybill_no);
  // Every amount of the order (products, shipping, the collection fee, the total) and what the company collects: the
  // total with cash, nothing when the customer paid the administration in advance by Sham Cash.
  const amounts = shippingAmounts(order);
  const cod = Number(order.cod_amount ?? amounts.due);
  const amountText = money(amounts.prepaid ? amounts.total : cod, currency);
  const prepaidWaiting = amounts.prepaid && !amounts.paid;
  const rule = op ? shippingOpRules[op] : null;
  const saving = phase === "saving";
  const locked = saving || uploading;
  const chip = dueChip(due);
  const pendingUpdate = needsReceiptUpdate(order) && !updated;

  const flight = useRef(false);
  const swapping = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);
  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(() => alive.current && fn(), ms)); };

  // Leaving one view for another: the old one fades out (120ms), the new one arrives from the side of travel.
  const [kind, setKind] = useState<TransitionKind>("expand");
  const out = useAnimatedValue(1);
  const go = (next: Step) => {
    if (swapping.current || next === step) return;
    swapping.current = true;
    setKind(stepOrder[next] >= stepOrder[step] ? "forward" : "back");
    const swap = () => { setStep(next); out.setValue(1); swapping.current = false; };
    if (still) { swap(); return; }
    // The next view opens after the fade, and even if the phone never reports its end.
    landRun(Animated.timing(out, { toValue: 0, duration: 120, easing: ease.out, useNativeDriver: native }), swap, 120);
  };

  const choose = (next: ShippingOp) => {
    if (next === "reassign") { onReassign?.(); return; }
    if (next !== op) { setNote(""); setInfoOk(false); setAmountOk(false); }
    setOp(next); setIssue(null); setFailure(""); setPhase("idle"); go("form");
  };
  const back = () => { if (locked) return; setIssue(null); setFailure(""); go(step === "confirm" ? "form" : "choose"); };

  // The sheet follows the server: if the chosen move is no longer allowed (the stage moved on), go back to the list.
  if (op && !available.includes(op) && phase !== "success" && phase !== "saving") { setOp(null); setStep("choose"); }

  // Android back goes one step back inside the sheet instead of leaving it; never while saving or uploading.
  useEffect(() => {
    if (step === "choose" || phase === "success") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { if (!locked) back(); return true; });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, locked, op, phase]);

  // ---- saving: 0-400ms the label, 400ms+ the emblem, 8s a slow hint, 20s a timeout; typed fields always stay ----
  const showLogo = useDelayedFlag(saving);
  useEffect(() => { if (showLogo) AccessibilityInfo.announceForAccessibility?.("جارٍ حفظ الخطوة"); }, [showLogo]);
  useEffect(() => {
    if (!saving) return;
    const id = setTimeout(() => setSlow(true), shippingMotion.slowHint);
    return () => clearTimeout(id);
  }, [saving]);
  const buttonShake = useShake();
  const fieldShake = useShake();

  /** ONE error: a field issue shows under its field, anything else above the footer button; never both. */
  const fail = (message: string, field?: StepIssue | null) => {
    setPhase("error"); setFailure(field ? "" : message); setIssue(field ?? null);
    buttonShake.run(); if (field) fieldShake.run(); buzz("error");
    AccessibilityInfo.announceForAccessibility?.(message);
    later(() => setPhase((p) => (p === "error" ? "idle" : p)), 1600);
  };

  const fields = () => ({ waybill, note, loss, infoOk, amountOk, receiptId: receipt ? receipt.receipt.id : null });

  async function save() {
    if (!op || flight.current || saving || readonly) return;
    const found = stepIssue(op, fields());
    if (found) return fail(found.message, found);
    flight.current = true;
    setPhase("saving"); setSlow(false); setIssue(null); setFailure("");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const payload: ShippingPayload = {
        waybill: op === "handoff" ? normalizeWaybill(waybill) : undefined, note: note.trim(), bearer, loss: parseLoss(loss) ?? 0,
        receiptId: op === "handoff" ? receipt?.receipt.id ?? null : undefined, infoOk, amountOk,
      };
      await Promise.race([
        onRun(op, payload),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("TIMEOUT")), shippingMotion.timeout); }),
      ]);
      if (!alive.current) return;
      const label = `${opTitles[op]}: تم`;
      const offer = op === "handoff";
      if (offer) { setSavedWaybill(normalizeWaybill(waybill)); loadReceipts(); }
      setDone({ label, offer, receipt: offer ? receipt?.receipt ?? null : null });
      setPhase("success"); buzz("success");
      AccessibilityInfo.announceForAccessibility?.(label);
      if (onClose && !offer) later(onClose, shippingMotion.closeAfterSuccess);
    } catch (e) {
      if (!alive.current) return;
      const message = (e as Error).message;
      fail(message === "TIMEOUT" ? "تعذّر الحفظ: الاتصال بطيء. ما كتبته محفوظ، أعد المحاولة." : message || "تعذّر التنفيذ، أعد المحاولة.");
    } finally {
      if (timer) clearTimeout(timer);
      flight.current = false;
    }
  }

  /** The main button of a form: final steps go on to the confirm view, the others save. */
  function submitForm() {
    if (!op || !rule) return;
    if (!rule.final) return void save();
    const found = stepIssue(op, fields());
    if (found) return fail(found.message, found);
    go("confirm");
  }

  /** An updated notice was confirmed on the server (it cleared the banner): tell the caller, then offer to share it. */
  const updatedConfirmed = (v: ConfirmedReceipt | null) => {
    setUpdated(v);
    if (!v) return;
    setDone({ label: "تم تحديث الإشعار", offer: true, receipt: v.receipt });
    setPhase("success"); buzz("success"); loadReceipts();
    AccessibilityInfo.announceForAccessibility?.("تم تحديث إشعار الشحن");
    void Promise.resolve(onReceiptUpdated?.()).catch(() => {});
  };

  // ---- pieces ----
  const shareOrder = { ...order, waybill_no: savedWaybill || order.waybill_no };
  const shareContext: ShareContext = { order: shareOrder, company, country: phoneCountry };
  const shareReceipt = latestReceipt(receipts);
  const fieldsLocked = locked;
  const cardH = large ? 64 : 56;
  const fullHeader = step === "choose" && phase !== "success";

  const fullHead = (
    <Card style={{ backgroundColor: colors.soft, gap: 10 }}>
      <View style={s.row}>
        <ShippingGlyph name={stageNow ? stageGlyph[stageNow] : "truck"} size={28} color={colors.primary} />
        <Text accessibilityRole="header" style={{ flex: 1, fontWeight: "700" }}>{order.customer_name}{!onClose && " · #" + order.order_no}</Text>
      </View>
      {/* The amount sits in the header (one card, not two), so the next step is visible without scrolling. */}
      <View accessible accessibilityLabel={`${amounts.headline} ${amountText}. ${amounts.prepaid ? "لا تحصّل الشركة شيئاً." : "لا تستلمه ولا يُسجَّل في عهدتك."}`} style={{ gap: 0 }}>
        <View style={[s.row, { alignItems: "baseline" }]}>
          <Text style={[s.muted, { flex: 1 }]}>{amounts.headline}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
            style={{ fontWeight: "700", fontSize: fit(amountText, Math.min(width, 760) - 174, 22), lineHeight: 30, fontVariant: ["tabular-nums"] }}>{amountText}</Text>
        </View>
        <Text style={[s.muted, { fontSize: 12, lineHeight: 18 }]}>{amounts.prepaid
          ? prepaidWaiting ? "يحوّله الزبون لرمز شام كاش الإدارة، وتؤكده الإدارة قبل تسليم الشحنة للشركة. لا تحصّل الشركة شيئاً." : "أكّدت الإدارة الدفع؛ لا تحصّل الشركة شيئاً من الزبون."
          : "لا تستلمه ولا يُسجَّل في عهدتك؛ تحصّله الشركة وتحوّله للإدارة."}</Text>
      </View>
      <AmountRows amounts={amounts} currency={currency} />
      {onChangeMethod && !readonly && canChangePayment(order) ? (
        <View style={[s.row, { justifyContent: "flex-start" }]}>
          <PillButton testID="shipping-change-method" kind="outline" icon="swap" label="تغيير طريقة الدفع" onPress={onChangeMethod} />
        </View>
      ) : null}
      {stage ? (
        <View accessible accessibilityLabel={`مرحلة الشحنة: ${stage.label}${chip ? "، " + chip.label : ""}`} accessibilityLiveRegion="polite" style={[s.row, { flexWrap: "wrap" }]}>
          <StatusBadge label={stage.label} tone={stage.tone} />
          {chip ? <StatusBadge label={chip.label} tone={chip.tone} /> : null}
        </View>
      ) : null}
      {stageNow ? <ShippingJourney stage={stageNow} /> : null}
      {companyStatus === "loading" ? (
        <CompanyLoading onRetry={retryCompanies} />
      ) : companyStatus === "error" ? (
        <View style={[s.row, { flexWrap: "wrap" }]}>
          <Text accessibilityRole="alert" style={[s.muted, { color: colors.red }]}>تعذّر جلب الشركة · رابط التتبّع غير متاح.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="أعد المحاولة" onPress={retryCompanies} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
            <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 14 }}>أعد المحاولة</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={s.muted}>{company ? `شركة الشحن: ${company.name}` : "شركة الشحن"}</Text>
      )}
      {order.waybill_no ? (
        <View style={[s.row, { flexWrap: "wrap" }]}>
          <Text style={s.muted}>بوليصة</Text>
          <Text selectable numberOfLines={1} ellipsizeMode="middle" accessibilityLabel={`رقم البوليصة ${order.waybill_no}`}
            style={{ fontWeight: "700", flexShrink: 1, textAlign: "left", writingDirection: "ltr", fontVariant: ["tabular-nums"] }}>{order.waybill_no}</Text>
          <CopyButton value={order.waybill_no} label="رقم البوليصة" />
          {link ? (
            <Pressable accessibilityRole="link" accessibilityLabel="تتبّع الشحنة على موقع الشركة" onPress={() => void Linking.openURL(link).catch(() => {})}
              style={[s.row, { minHeight: 44, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.soft, justifyContent: "center", gap: 6 }]}>
              <Icon name="pin" size={18} />
              <Text style={{ fontWeight: "700", fontSize: 14, color: colors.primary }}>تتبّع الشحنة</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {shareReceipt ? <ShareActions context={shareContext} receipt={shareReceipt} readonly={readonly} /> : null}
      {due?.state === "pickup" ? <PickupReminder context={shareContext} template={pickupTemplate ?? defaultPickupReminderTemplate} days={due.days} readonly={readonly} /> : null}
    </Card>
  );

  // After the first step the big header folds into one line (name, amount, stage), so the form is visible at once.
  const miniHead = (
    <Reveal kind="fade" ms={160}>
      <View testID="shipping-mini-header" style={{ gap: 4, padding: 10, borderRadius: 16, backgroundColor: colors.soft }}>
        <View style={s.row}>
          <ShippingGlyph name={stageNow ? stageGlyph[stageNow] : "truck"} size={22} color={colors.primary} />
          <Text accessibilityRole="header" style={{ flex: 1, fontWeight: "700", fontSize: 15, lineHeight: 22 }}>{order.customer_name}{!onClose && " · #" + order.order_no}</Text>
          <Text accessibilityLabel={`${amounts.headline} ${amountText}`} numberOfLines={1} style={{ fontWeight: "700", fontSize: 15, lineHeight: 22, fontVariant: ["tabular-nums"], flexShrink: 0 }}>{amountText}</Text>
        </View>
        {stage ? (
          <View accessible accessibilityLabel={`مرحلة الشحنة: ${stage.label}`} style={[s.row, { flexWrap: "wrap" }]}>
            <StatusBadge label={stage.label} tone={stage.tone} />
            {chip ? <StatusBadge label={chip.label} tone={chip.tone} /> : null}
          </View>
        ) : null}
      </View>
    </Reveal>
  );

  const readonlyNotice = readonly ? (
    <View accessible accessibilityRole="alert" style={[s.row, { padding: 12, borderRadius: 14, backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.border }]}>
      <Icon name="lock" size={20} color={colors.muted} />
      <Text style={{ flex: 1, fontSize: 14 }}>للقراءة فقط (لا اتصال): الخطوات متوقفة حتى يعود الاتصال.</Text>
    </View>
  ) : null;

  const updateBanner = pendingUpdate ? (
    <Reveal>
      <View testID="shipping-update-banner" accessible accessibilityRole="alert" accessibilityLabel="حدّث اسم المستلم عند الشركة ثم صوّر الإشعار المعدّل"
        style={{ gap: 10, padding: 14, borderRadius: 18, borderWidth: 2, borderColor: colors.warning, backgroundColor: colors.warningFill }}>
        <View style={s.row}>
          <ShippingGlyph name="parcel" size={28} color={colors.warning} />
          <Text style={{ flex: 1, fontWeight: "700", color: colors.warning }}>حدّث اسم المستلم عند الشركة ثم صوّر الإشعار المعدّل</Text>
        </View>
        <Text style={{ fontSize: 13, color: colors.text }}>هذه الشحنة أُخذت من طلب آخر. اسم المستلم على إشعار الشركة ما زال القديم.</Text>
        <PillButton testID="shipping-update-open" kind="outline" label="صوّر الإشعار المعدّل" icon="camera" disabled={readonly} onPress={() => { setIssue(null); go("update"); }} />
      </View>
    </Reveal>
  ) : null;

  const groups = groupOps(stageNow, available, reassignAvailable && !!onReassign);
  const chooseView = !available.length ? (
    <View style={{ gap: 12 }}>
      {updateBanner}
      <View accessible accessibilityLiveRegion="polite" style={{ alignItems: "center", gap: 10, paddingVertical: 12 }} testID="shipping-no-ops">
        <StateGlyph meaning="info" size={44} />
        <Text style={{ fontWeight: "700", textAlign: "center" }}>لا إجراءات متاحة الآن</Text>
        <Text style={[s.muted, { textAlign: "center" }]}>{noOpsReason(order)}</Text>
        {onClose ? <PillButton label="إغلاق" kind="outline" onPress={onClose} /> : null}
      </View>
    </View>
  ) : (
    <View style={{ gap: 12 }}>
      {updateBanner}
      <ChooseList groups={groups} height={cardH} disabled={readonly} onChoose={choose} auto={autoStageHint(order.shipping_stage)} />
    </View>
  );

  const waybillError = issue?.field === "waybill" ? issue.message : "";
  const noteError = issue && noteIssueFields.includes(issue.field) ? issue.message : "";
  const formView = op && rule ? (
    <View style={{ gap: 12 }}>
      <StepHeader title={opTitles[op]} glyph={rule.glyph} tone={rule.tone} onBack={back} disabled={locked} />
      {rule.form !== "confirm" && <Text style={s.muted}>{rule.hint}</Text>}
      {op === "handoff" && prepaidWaiting ? (
        <Text accessibilityRole="alert" style={[s.muted, { color: colors.warning }]}>الزبون اختار الدفع المسبق بشام كاش ولم تؤكده الإدارة بعد؛ لا تسلّم الشحنة للشركة قبل تأكيد الدفع.</Text>
      ) : null}
      <View pointerEvents={fieldsLocked ? "none" : "auto"} style={{ gap: 12, opacity: fieldsLocked ? 0.6 : 1 }}>
        {rule.form === "confirm" ? (
          <ConfirmFields order={order} amounts={amounts} currency={currency} amountText={amountText} infoOk={infoOk} amountOk={amountOk} onInfo={setInfoOk} onAmount={setAmountOk}
            error={issue?.field === "confirm" ? issue.message : ""} shake={fieldShake.x} locked={fieldsLocked} />
        ) : null}
        {rule.form === "waybill" ? (
          <>
            <Animated.View style={{ transform: [{ translateX: fieldShake.x }] }}>
              <WaybillField value={waybill} onChange={(v) => { setWaybill(v); if (issue) setIssue(null); }} error={waybillError} locked={fieldsLocked} />
            </Animated.View>
            <ShippingReceiptCapture order={order} kind="handoff" value={receipt} onChange={(v) => { setReceipt(v); if (issue) setIssue(null); }} onBusy={setUploading}
              readonly={readonly} error={issue?.field === "receipt" ? issue.message : ""} />
          </>
        ) : null}
        {rule.form === "reason" ? (
          <Animated.View style={{ transform: [{ translateX: fieldShake.x }] }}>
            <ReasonField label="سبب فشل المحاولة" chips={failureReasons} value={note} onChange={(v) => { setNote(v); if (issue) setIssue(null); }} error={noteError} locked={fieldsLocked} />
          </Animated.View>
        ) : null}
        {rule.form === "cancel" ? (
          <Animated.View style={{ transform: [{ translateX: fieldShake.x }] }}>
            <ReasonField label="سبب إلغاء الزبون" chips={cancelReasons} value={note} onChange={(v) => { setNote(v); if (issue) setIssue(null); }} error={noteError} locked={fieldsLocked} />
          </Animated.View>
        ) : null}
        {rule.form === "return" ? (
          <ReturnFields bearer={bearer} onBearer={(b) => { setPicked(b); buzz("select"); }} loss={loss} onLoss={(v) => { setLoss(latinDigits(v)); if (issue) setIssue(null); }}
            currency={currency} error={issue?.field === "loss" ? issue.message : ""} shake={fieldShake.x} locked={fieldsLocked} />
        ) : null}
        {op === "contact_other" || op === "reopen" ? (
          <Animated.View style={{ transform: [{ translateX: fieldShake.x }] }}>
            <NoteField required label={op === "reopen" ? "سبب إعادة التواصل" : "ما الذي جرى مع الزبون؟"} value={note} onChange={(v) => { setNote(v); if (issue) setIssue(null); }} error={noteError} locked={fieldsLocked} />
          </Animated.View>
        ) : null}
        {!["contact_other", "reopen", "delivery_failed", "cancel_by_customer"].includes(op) ? <OptionalNote value={note} onChange={setNote} locked={fieldsLocked} /> : null}
      </View>
    </View>
  ) : null;

  const confirmView = op && rule ? (
    <View style={{ gap: 12 }}>
      <StepHeader title="راجع قبل التأكيد" glyph={rule.glyph} tone={rule.tone} onBack={back} disabled={locked} />
      <Card style={{ gap: 8, backgroundColor: colors.soft }}>
        <Text style={{ fontWeight: "700" }}>{opTitles[op]}</Text>
        {op === "delivery_failed" || op === "cancel_by_customer" ? <Line label="السبب" value={note.trim()} /> : null}
        {op === "deliver" ? <Line label="المبلغ" value={amounts.prepaid ? "مدفوع مسبقاً بشام كاش" : amountText} /> : null}
        {op === "receive_return" ? (
          <>
            <Line label="الحالة" value="تم إرجاعه، الزبون لم يستلم" />
            <Line label="الخسارة" value={bearer === "captain" ? "عليّ" : "على الشركة (تعوّضني الإدارة)"} />
            <Line label="المبلغ" value={money(parseLoss(loss) ?? 0, currency)} />
          </>
        ) : null}
        {!["delivery_failed", "cancel_by_customer"].includes(op) && note.trim() ? <Line label="ملاحظة" value={note.trim()} /> : null}
      </Card>
      {rule.final ? (
        <Reveal kind="fade">
          <View accessible accessibilityRole="alert" style={[s.row, { padding: 12, borderRadius: 14, backgroundColor: colors.warningFill, alignItems: "flex-start" }]}>
            <Icon name="lock" size={20} color={colors.warning} />
            <Text style={{ flex: 1, fontSize: 14, fontWeight: "700", color: colors.warning }}>لا يمكن التراجع عن هذه الخطوة بعد التأكيد.</Text>
          </View>
        </Reveal>
      ) : null}
    </View>
  ) : null;

  const updateView = (
    <View style={{ gap: 12 }}>
      <StepHeader title="تحديث إشعار الشحن" glyph="parcel" tone="warning" onBack={back} disabled={locked} />
      <Text style={s.muted}>بعد أن تحدّث اسم المستلم عند الشركة، صوّر الإشعار الجديد. يحلّ محل الإشعار القديم ويصل إلى المسوّق.</Text>
      <ShippingReceiptCapture order={order} kind="updated" value={updated} onChange={updatedConfirmed} onBusy={setUploading} readonly={readonly}
        title="صوّر الإشعار المعدّل" hint="الإشعار الذي يحمل اسم المستلم الجديد عند الشركة." testID="shipping-receipt-updated" />
    </View>
  );

  const successView = done ? (
    <ScreenTransition kind="pop" transitionKey="done" style={{ flex: 0 }}>
      <View style={{ alignItems: "center", gap: 12, paddingVertical: done.offer ? 4 : 16 }} testID="shipping-success">
        <View accessible accessibilityLiveRegion="polite" accessibilityLabel={done.label} style={{ alignItems: "center", gap: 8 }}>
          <NatureLogoLoader variant="done" size={done.offer ? 56 : 72} label="تم" />
          <Text style={{ fontWeight: "700", textAlign: "center" }}>{done.label}</Text>
        </View>
        {done.offer ? <ShareOffer context={shareContext} receipt={done.receipt ?? shareReceipt} readonly={readonly} /> : null}
      </View>
    </ScreenTransition>
  ) : null;

  const buttonLabel = readonly ? "للقراءة فقط (لا اتصال)" : step === "confirm" ? "تأكيد نهائي" : op ? opFooterLabels[op] : "حفظ الخطوة";
  const showFooter = phase !== "success" && (step === "form" || step === "confirm") && !!op;
  const offerFooter = phase === "success" && !!done?.offer && !!onClose;

  const body = (
    <View testID="shipping-sheet" style={{ gap: 12 }}>
      {fullHeader ? fullHead : miniHead}
      {readonlyNotice}
      {phase === "success" ? successView : (
        <Animated.View style={{ opacity: out }}>
          <ScreenTransition key={step} kind={kind} transitionKey={step} style={{ flex: 0 }}>
            {step === "choose" ? chooseView : step === "form" ? formView : step === "confirm" ? confirmView : updateView}
          </ScreenTransition>
        </Animated.View>
      )}
    </View>
  );

  const footer = showFooter ? (
    <View style={{ gap: 8 }}>
      {!!failure && (
        <Reveal kind="fade">
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.red, fontSize: 14 }}>{failure}</Text>
        </Reveal>
      )}
      <FooterButton label={buttonLabel} phase={phase} showLogo={showLogo} disabled={readonly || uploading} shakeX={buttonShake.x} onPress={step === "confirm" ? () => void save() : submitForm} />
      {saving && slow ? <Text accessibilityLiveRegion="polite" style={[s.muted, { textAlign: "center" }]}>الاتصال بطيء، ننتظر الخادم…</Text> : null}
    </View>
  ) : offerFooter ? (
    <FooterButton label="تم" quiet phase="idle" showLogo={false} disabled={false} shakeX={buttonShake.x} onPress={() => onClose?.()} />
  ) : null;

  if (!onClose) return <View style={{ gap: 12 }}>{body}{footer}</View>;
  return <Sheet title={`شحن الطلب #${order.order_no}`} onClose={onClose} closeDisabled={locked} footer={footer}>{body}</Sheet>;
}

// ---------------------------------------------------------------------------------------------------------------

/** Back arrow in the sheet's own header (never at the bottom) + the title of the view. */
function StepHeader({ title, glyph, tone, onBack, disabled }: { title: string; glyph: ShippingGlyphName; tone: "info" | "success" | "warning" | "danger"; onBack: () => void; disabled?: boolean }) {
  const { colors, s } = useTheme();
  const t = toneColors(colors, tone);
  return (
    <View style={s.row}>
      <Pressable accessibilityRole="button" accessibilityLabel="رجوع" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onBack} hitSlop={4}
        style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft, opacity: disabled ? 0.5 : 1 }}>
        {/* the arrow points to the right, the way back in a right-to-left app */}
        <Icon name="back" size={20} />
      </Pressable>
      <Text accessibilityRole="header" style={{ flex: 1, fontWeight: "700" }}>{title}</Text>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.fill, alignItems: "center", justifyContent: "center" }}>
        <ShippingGlyph name={glyph} size={22} color={t.ink} />
      </View>
    </View>
  );
}

/** The order's amounts, line by line: products, shipping fee, the collection fee (on both), the total and the payment. */
function AmountRows({ amounts, currency, highlight = false }: { amounts: ShippingAmounts; currency?: string; highlight?: boolean }) {
  const fit = useFit(), { width } = useWindowDimensions();
  const { s, colors } = useTheme();
  // Sham Cash prepaid carries a collection fee of 0, shown with its reason (owner, 2 December 2026).
  const fee = collectionLine({ collection_fee: amounts.collection, payment_method: amounts.prepaid ? "shamcash_prepaid" : "cash" });
  const rows: [string, string, boolean?, string?][] = [
    ["قيمة المنتجات", money(amounts.products, currency)],
    ["أجرة الشحن", money(amounts.shipping, currency)],
    ...(fee ? [["رسوم التحصيل", money(fee.amount, currency), false, fee.amount ? undefined : fee.note] as [string, string, boolean, string?]] : []),
    ["الإجمالي", money(amounts.total, currency), true],
    ["الدفع", amounts.method],
  ];
  return (
    <View testID="shipping-amounts" style={{ gap: 2 }}>
      {rows.map(([label, value, strong, note]) => (
        <View key={label} accessible accessibilityLabel={`${label} ${value}${note ? "، " + note : ""}`}>
          <View style={[s.row, { alignItems: "baseline" }, strong && highlight && { borderTopWidth: 1, borderColor: colors.rule, paddingTop: 6, marginTop: 4 }]}>
            <Text style={[s.muted, { flex: 1, minWidth: 78, fontSize: 13, lineHeight: 20 }, strong && highlight && { fontWeight: "700", color: colors.primary }]}>{label}</Text>
            <Text style={[{ fontSize: 13, lineHeight: 20, fontWeight: strong ? "700" : "400", fontVariant: ["tabular-nums"], flexShrink: 1 }, strong && highlight && { color: colors.primary, fontSize: fit(value, Math.min(width, 760) - 174, 20), lineHeight: 30 }]}>{value}</Text>
          </View>
          {note ? <Text testID="shipping-collection-note" style={[s.muted, { fontSize: 12, lineHeight: 18 }]}>{note}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function Line({ label, value, ltr }: { label: string; value: string; ltr?: boolean }) {
  const { s } = useTheme();
  return (
    <View style={[s.row, { alignItems: "flex-start" }]}>
      <Text style={[s.muted, { minWidth: 72 }]}>{label}</Text>
      <Text style={{ flex: 1, fontWeight: "700", ...(ltr ? { textAlign: "left", writingDirection: "ltr" as const } : {}) }}>{value}</Text>
    </View>
  );
}

/** The moves as cards: the main one filled; quick contact outcomes as chips; other moves (folded when more than 3);
 *  the reassign entry; the cancel card last. */
/** The stages that move by themselves on the server (20261202130000): what the officer reads above the next step. */
function autoStageHint(stage: ShippingStage | null | undefined): string | null {
  if (stage === "handed_to_carrier") return "تصير «في الطريق» تلقائياً بعد 24 ساعة من التسليم للشركة، ويمكنك تسجيلها قبل ذلك.";
  if (stage === "in_transit") return "تصير «تم الوصول» تلقائياً بعد أيام الاستلام المحددة لهذه المنطقة في إعدادات الشحن، ويمكنك تسجيلها قبل ذلك.";
  return null;
}

function ChooseList({ groups, height, disabled, onChoose, auto }: { groups: ReturnType<typeof groupOps>; height: number; disabled: boolean; onChoose: (op: ShippingOp) => void; auto?: string | null }) {
  const { colors, s } = useTheme();
  const { primary, quick, others, cancel, reassign } = groups;
  const fold = others.length > 3;
  const [open, setOpen] = useState(!fold);
  const spin = useAnimatedValue(open ? 1 : 0);
  const still = useStill();
  useEffect(() => {
    const run = Animated.timing(spin, { toValue: open ? 1 : 0, duration: still ? 0 : 350, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [open, spin, still]);
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" style={{ fontWeight: "700" }}>الخطوة التالية</Text>
      {auto ? (
        <View style={[s.row, { gap: 8, alignItems: "flex-start" }]}>
          <Icon name="hourglass" size={16} color={colors.info} />
          <Text style={{ flex: 1, fontSize: 13, lineHeight: 21, color: colors.info }}>{auto}</Text>
        </View>
      ) : null}
      {primary ? <OpCard op={primary} main height={height} disabled={disabled} onChoose={onChoose} /> : null}
      {quick.length ? (
        <View style={{ gap: 6 }}>
          <Text style={[s.muted, { fontWeight: "700" }]}>نتيجة التواصل مع الزبون</Text>
          <View accessibilityRole="toolbar" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
            {quick.map((q) => <QuickOutcome key={q} op={q} disabled={disabled} onChoose={onChoose} />)}
          </View>
        </View>
      ) : null}
      {fold ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`عمليات أخرى (${others.length})`} onPress={() => setOpen((v) => !v)}
          style={[s.row, { minHeight: 48, justifyContent: "space-between", paddingHorizontal: 4 }]}>
          <Text style={{ fontWeight: "700", color: colors.primary }}>{`عمليات أخرى (${others.length})`}</Text>
          <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
            <Icon name="chev" size={18} color={colors.primary} />
          </Animated.View>
        </Pressable>
      ) : null}
      {open ? others.map((op, i) => (
        <Reveal key={op} delay={fold ? i * 45 : 0}><OpCard op={op} height={height} disabled={disabled} onChoose={onChoose} /></Reveal>
      )) : null}
      {reassign ? <OpCard op="reassign" height={height} disabled={disabled} onChoose={onChoose} /> : null}
      {cancel ? <OpCard op="cancel_by_customer" height={height} disabled={disabled} onChoose={onChoose} /> : null}
    </View>
  );
}

/** A quick contact outcome («لم يرد» / «مغلق» / «ملاحظة أخرى»): a 48dp chip with its glyph; opens the short form. */
function QuickOutcome({ op, disabled, onChoose }: { op: ShippingOp; disabled: boolean; onChoose: (op: ShippingOp) => void }) {
  const { colors } = useTheme();
  const still = useStill();
  const press = usePress();
  const tone = toneColors(colors, shippingOpRules[op].tone);
  return (
    <Animated.View style={{ flexGrow: 1, transform: still ? [] : [{ scale: press.scale }] }}>
      <Pressable testID={`shipping-op-${op}`} accessibilityRole="button" accessibilityLabel={`${opTitles[op]}. ${shippingOpRules[op].hint}`} accessibilityState={{ disabled }} disabled={disabled}
        onPressIn={press.handlers.onPressIn} onPressOut={press.handlers.onPressOut} onPress={() => { buzz("select"); onChoose(op); }}
        style={({ pressed }) => ({ minHeight: 48, borderRadius: 24, paddingHorizontal: 16, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1,
          borderColor: colors.border, backgroundColor: tone.fill, opacity: disabled ? 0.5 : still && pressed ? 0.85 : 1 })}>
        <ShippingGlyph name={shippingOpRules[op].glyph} size={22} color={tone.ink} />
        <Text style={{ fontWeight: "700", fontSize: 14, color: colors.text }}>{opTitles[op]}</Text>
      </Pressable>
    </Animated.View>
  );
}

/**
 * One step as a card (glyph, name, one line). Touch: the card presses in, a tone fill sweeps across from the right
 * edge over 180ms (the start side), the glyph plays once and a light haptic ticks; then the step opens.
 */
function OpCard({ op, main, height, disabled, onChoose }: { op: ShippingOp; main?: boolean; height: number; disabled: boolean; onChoose: (op: ShippingOp) => void }) {
  const { colors, s } = useTheme();
  const still = useStill();
  const rule = shippingOpRules[op];
  const tone = toneColors(colors, rule.tone);
  const press = usePress();
  const fill = useAnimatedValue(0);
  const [width, setWidth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const pick = () => {
    if (disabled || busy.current) return;
    busy.current = true; setPlaying(true); buzz("select");
    const finish = () => { busy.current = false; onChoose(op); };
    if (still) return finish();
    if (!main) Animated.timing(fill, { toValue: 1, duration: shippingMotion.select, easing: ease.out, useNativeDriver: false }).start();
    timer.current = setTimeout(finish, shippingMotion.select);
  };
  const ink = main ? "#fff" : op === "cancel_by_customer" ? colors.red : colors.text;
  return (
    <Animated.View style={{ transform: still ? [] : [{ scale: press.scale }] }}>
      <Pressable testID={`shipping-op-${op}`} accessibilityRole="button" accessibilityLabel={`${opTitles[op]}. ${rule.hint}`} accessibilityState={{ disabled }} disabled={disabled}
        onPressIn={press.handlers.onPressIn} onPressOut={press.handlers.onPressOut} onPress={pick} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={({ pressed }) => [s.row, { minHeight: height, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, gap: 12, overflow: "hidden", borderWidth: 1,
          borderColor: main ? colors.action : op === "cancel_by_customer" ? colors.red : colors.border, backgroundColor: main ? colors.action : colors.card, opacity: disabled ? 0.5 : still && pressed ? 0.85 : 1 }]}>
        {!main ? (
          <Animated.View pointerEvents="none" style={{ position: "absolute", right: 0, top: 0, bottom: 0, backgroundColor: tone.fill, width: fill.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }} />
        ) : null}
        <ShippingGlyph name={rule.glyph} size={28} color={main ? "#fff" : tone.ink} play={playing} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "700", fontSize: 15, color: ink }}>{opTitles[op]}</Text>
          <Text numberOfLines={2} style={{ fontSize: 12, lineHeight: 20, color: main ? "#ffffffd9" : colors.muted }}>{rule.hint}</Text>
        </View>
        <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="back" size={18} color={ink} /></View>
      </Pressable>
    </Animated.View>
  );
}

const AnimatedInput = Animated.createAnimatedComponent(TextInput);
const AnimatedCheckPath = Animated.createAnimatedComponent(Path);
function AnimatedCheck({ progress, color, width = 2.6 }: { progress: Animated.Value; color: string; width?: number }) {
  return (
    <AnimatedCheckPath d="M5 12.5L10 17.5L19 7" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="22 22"
      strokeDashoffset={progress.interpolate({ inputRange: [0, 1], outputRange: [22, 0] })} />
  );
}

/** The confirm move: the customer's details and the amount to read out, and TWO explicit checks (info right, amount confirmed). */
function ConfirmFields({ order, amounts, currency, amountText, infoOk, amountOk, onInfo, onAmount, error, shake, locked }: {
  order: Order; amounts: ShippingAmounts; currency?: string; amountText: string; infoOk: boolean; amountOk: boolean; onInfo: (v: boolean) => void; onAmount: (v: boolean) => void;
  error: string; shake: Animated.Value; locked: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 6, backgroundColor: colors.soft }}>
        {order.customer_phone ? <Line label="الهاتف" value={order.customer_phone} ltr /> : null}
        {order.customer_address ? <Line label="العنوان" value={order.governorate && order.customer_address && !order.customer_address.includes(order.governorate) ? `${order.governorate}، ${order.customer_address}` : order.customer_address} /> : null}
        {amountText !== money(amounts.total, currency) && <Line label={amounts.headline} value={amountText} />}
        <AmountRows amounts={amounts} currency={currency} highlight />
      </Card>
      <Animated.View style={{ gap: 8, transform: [{ translateX: shake }] }}>
        <CheckRow testID="shipping-check-info" on={infoOk} label="المعلومات صحيحة" detail="الاسم والهاتف والعنوان كما قالها الزبون" onToggle={() => { onInfo(!infoOk); buzz("select"); }} disabled={locked} />
        <CheckRow testID="shipping-check-amount" on={amountOk} label="المبلغ مؤكد" detail={amounts.prepaid ? `الزبون وافق على ${amountText} ويدفعه بشام كاش مسبقاً` : `الزبون وافق على دفع ${amountText} للشركة مع رسوم التحصيل`} onToggle={() => { onAmount(!amountOk); buzz("select"); }} disabled={locked} />
        <FieldError message={error} />
      </Animated.View>
    </View>
  );
}

function CheckRow({ on, label, detail, onToggle, disabled, testID }: { on: boolean; label: string; detail: string; onToggle: () => void; disabled: boolean; testID: string }) {
  const { colors, s } = useTheme();
  const still = useStill();
  const t = useAnimatedValue(on ? 1 : 0);
  useEffect(() => {
    if (still) { t.setValue(on ? 1 : 0); return; }
    const run = Animated.timing(t, { toValue: on ? 1 : 0, duration: 220, easing: ease.out, useNativeDriver: false });
    run.start();
    return () => run.stop();
  }, [on, t, still]);
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled }} accessibilityLabel={`${label}. ${detail}`} disabled={disabled} onPress={onToggle}
      style={[s.row, { minHeight: 64, paddingHorizontal: 12, paddingVertical: 8, gap: 12, borderRadius: 16, borderWidth: on ? 2 : 1, borderColor: on ? colors.green : colors.border, backgroundColor: on ? colors.successFill : colors.card }]}>
      <Animated.View style={{ width: 28, height: 28, borderRadius: 8, borderWidth: 2, alignItems: "center", justifyContent: "center",
        borderColor: t.interpolate({ inputRange: [0, 1], outputRange: [colors.field, colors.action] }),
        backgroundColor: t.interpolate({ inputRange: [0, 1], outputRange: [colors.paper, colors.action] }) }}>
        <Svg width={20} height={20} viewBox="0 0 24 24"><AnimatedCheck progress={t} color="#fff" width={3} /></Svg>
      </Animated.View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: "700" }}>{label}</Text>
        <Text style={{ fontSize: 13, lineHeight: 20, color: colors.muted }}>{detail}</Text>
      </View>
    </Pressable>
  );
}

/** Waybill: LTR, upper case, digits normalised; after 250ms of 3+ valid characters the border turns green and draws a check. */
function WaybillField({ value, onChange, error, locked }: { value: string; onChange: (v: string) => void; error: string; locked: boolean }) {
  const { colors, s } = useTheme();
  const still = useStill();
  const accept = useAnimatedValue(0);
  const [settled, setSettled] = useState(false);
  const accepted = settled && waybillOk(value);
  useEffect(() => {
    if (!waybillOk(value)) return;
    const id = setTimeout(() => setSettled(true), 250);
    return () => clearTimeout(id);
  }, [value]);
  useEffect(() => {
    if (still) { accept.setValue(accepted ? 1 : 0); return; }
    const run = Animated.timing(accept, { toValue: accepted ? 1 : 0, duration: 220, easing: ease.out, useNativeDriver: false });
    run.start();
    return () => run.stop();
  }, [accepted, accept, still]);
  const border = error ? colors.red : accept.interpolate({ inputRange: [0, 1], outputRange: [colors.field, colors.green] });
  return (
    <View>
      <FieldLabel>رقم البوليصة</FieldLabel>
      <View>
        <AnimatedInput
          testID="shipping-waybill"
          accessibilityLabel={accepted ? "رقم البوليصة، مقبول" : "رقم البوليصة"}
          accessibilityHint="من وصل شركة الشحن، 3 خانات على الأقل"
          value={value}
          onChangeText={(t) => { setSettled(false); onChange(normalizeWaybill(t).replace(/\s+/g, "")); }}
          editable={!locked}
          autoCapitalize="characters"
          autoCorrect={false}
          keyboardType="default"
          maxLength={60}
          placeholder="رقم البوليصة من وصل الشركة"
          placeholderTextColor={colors.muted}
          style={[s.input, { textAlign: "left", writingDirection: "ltr", paddingLeft: 44, borderWidth: error || accepted ? 2 : 1, borderColor: border }]}
        />
        {/* the field is left-aligned (LTR text), so the accepted mark sits at its left end, the start of the text */}
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 14, top: 0, bottom: 0, justifyContent: "center", opacity: accept }}>
          <Svg width={20} height={20} viewBox="0 0 24 24"><AnimatedCheck progress={accept} color={colors.green} /></Svg>
        </Animated.View>
      </View>
      <FieldError message={error} />
    </View>
  );
}

/** A required reason: free text plus quick chips that fill the field and stay editable. */
function ReasonField({ label, chips, value, onChange, error, locked }: { label: string; chips: readonly string[]; value: string; onChange: (v: string) => void; error: string; locked: boolean }) {
  const { colors, s } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <FieldLabel>{label}</FieldLabel>
      <View style={[s.row, { flexWrap: "wrap" }]}>
        {chips.map((r) => {
          const on = value.trim() === r;
          return (
            <Pressable key={r} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`سبب سريع: ${r}`} disabled={locked}
              onPress={() => { onChange(r); buzz("select"); }}
              style={[s.chip, { backgroundColor: on ? colors.infoFill : colors.card, borderColor: on ? colors.info : colors.border, borderWidth: on ? 2 : 1 }]}>
              <Text style={{ fontSize: 14, fontWeight: on ? "700" : "400" }}>{r}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        testID="shipping-reason"
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        editable={!locked}
        multiline
        placeholder={`${label} (مطلوب)`}
        placeholderTextColor={colors.muted}
        style={[s.input, { minHeight: 80, textAlignVertical: "top", borderColor: error ? colors.red : colors.field, borderWidth: error ? 2 : 1 }]}
      />
      <FieldError message={error} />
    </View>
  );
}

/** A note box; `required` is for moves that cannot be saved without it. */
function NoteField({ value, onChange, locked, required, label = "ملاحظة", error = "" }: { value: string; onChange: (v: string) => void; locked: boolean; required?: boolean; label?: string; error?: string }) {
  const { colors, s } = useTheme();
  return (
    <View>
      {required ? <FieldLabel>{label}</FieldLabel> : <FieldLabel optional>{label}</FieldLabel>}
      <TextInput testID="shipping-note" accessibilityLabel={required ? `${label} (مطلوب)` : `${label} (اختياري)`} value={value} onChangeText={onChange} editable={!locked} multiline placeholder={required ? `${label} (مطلوب)` : label}
        placeholderTextColor={colors.muted} style={[s.input, { minHeight: 80, maxHeight: 120, textAlignVertical: "top", borderColor: error ? colors.red : colors.field, borderWidth: error ? 2 : 1 }]} />
      <FieldError message={error} />
    </View>
  );
}

/** The optional note stays folded behind one line so the form is short; it opens by itself when it already has text. */
function OptionalNote({ value, onChange, locked }: { value: string; onChange: (v: string) => void; locked: boolean }) {
  const { colors, s } = useTheme();
  const [open, setOpen] = useState(value.trim().length > 0);
  if (open) return <Reveal kind="fade"><NoteField value={value} onChange={onChange} locked={locked} /></Reveal>;
  return (
    <Pressable testID="shipping-note-toggle" accessibilityRole="button" accessibilityState={{ expanded: false }} accessibilityLabel="إضافة ملاحظة (اختياري)" onPress={() => setOpen(true)}
      style={[s.row, { minHeight: 44, paddingHorizontal: 4 }]}>
      <Icon name="plus" size={18} color={colors.primary} />
      <Text style={{ fontWeight: "700", fontSize: 14, color: colors.primary }}>إضافة ملاحظة (اختياري)</Text>
    </Pressable>
  );
}

/** Who bears the loss (two radios, the company first on the right) + the amount + a live summary of what it means. */
function ReturnFields({ bearer, onBearer, loss, onLoss, currency, error, shake, locked }: {
  bearer: Bearer; onBearer: (b: Bearer) => void; loss: string; onLoss: (v: string) => void; currency: string; error: string; shake: Animated.Value; locked: boolean;
}) {
  const { colors, s } = useTheme();
  const value = parseLoss(loss) ?? 0;
  const text = bearer === "naturecare" ? (value > 0 ? "تعوّضك الإدارة" : "لا خسارة تُسجَّل عليك") : value > 0 ? "تبقى عليك" : "لا خسارة عليك";
  return (
    <View style={{ gap: 12 }}>
      <View>
        <FieldLabel>دفعتَ ثمن المرتجع من جيبك. من يتحمل الخسارة؟</FieldLabel>
        <View accessibilityRole="radiogroup" style={[s.row, { gap: 8 }]}>
          {(["naturecare", "captain"] as const).map((k) => (
            <BearerOption key={k} on={bearer === k} label={k === "captain" ? "عليّ" : "على الشركة (تعوّضني)"} onPress={() => onBearer(k)} disabled={locked} />
          ))}
        </View>
      </View>
      <Animated.View style={{ transform: [{ translateX: shake }] }}>
        <FieldLabel>مبلغ ما دفعته للمرتجع</FieldLabel>
        <TextInput
          testID="shipping-loss"
          accessibilityLabel="مبلغ الخسارة"
          accessibilityHint="الصفر إن لم تدفع شيئًا"
          value={loss}
          onChangeText={onLoss}
          editable={!locked}
          keyboardType="numeric"
          placeholder="0"
          placeholderTextColor={colors.muted}
          style={[s.input, { fontVariant: ["tabular-nums"], borderColor: error ? colors.red : colors.field, borderWidth: error ? 2 : 1 }]}
        />
        <FieldError message={error} />
      </Animated.View>
      <Reveal key={`${bearer}:${value > 0}`} kind="fade" ms={140}>
        <View accessible accessibilityLiveRegion="polite" style={[s.row, { flexWrap: "wrap", gap: 6 }]}>
          <Text style={{ fontWeight: "700", fontSize: 14, color: bearer === "naturecare" ? colors.green : colors.warning }}>{text}</Text>
          {value > 0 ? (
            <RollingNumber value={value} format={(n) => money(n, currency)}
              style={{ fontWeight: "700", fontSize: 14, lineHeight: 24, fontVariant: ["tabular-nums"], color: bearer === "naturecare" ? colors.green : colors.warning }} />
          ) : null}
        </View>
      </Reveal>
    </View>
  );
}

function BearerOption({ on, label, onPress, disabled }: { on: boolean; label: string; onPress: () => void; disabled: boolean }) {
  const { colors, s } = useTheme();
  const still = useStill();
  const dot = useAnimatedValue(on ? 1 : 0);
  useEffect(() => {
    if (still) { dot.setValue(on ? 1 : 0); return; }
    const run = Animated.spring(dot, { toValue: on ? 1 : 0, speed: 20, bounciness: 10, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [on, dot, still]);
  const t = toneColors(colors, "info");
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on, disabled }} accessibilityLabel={label} disabled={disabled} onPress={onPress}
      style={[s.row, { flex: 1, minHeight: 56, paddingHorizontal: 12, borderRadius: 14, borderWidth: 2, gap: 10, borderColor: on ? t.ink : colors.border, backgroundColor: on ? t.fill : colors.card }]}>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? t.ink : colors.field, alignItems: "center", justifyContent: "center" }}>
        <Animated.View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.ink, transform: [{ scale: dot }] }} />
      </View>
      <Text style={{ flex: 1, fontWeight: "700", fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

/**
 * The one main button of the sheet (52dp, the action colour), pinned in the Sheet footer. While saving it shows the
 * label, then after 400ms the pulsing NatureCare emblem (never a spinner); a failure shakes it and turns it red for a moment.
 */
function FooterButton({ label, quiet, phase, showLogo, disabled, shakeX, onPress }: { label: string; quiet?: boolean; phase: Phase; showLogo: boolean; disabled: boolean; shakeX: Animated.Value; onPress: () => void }) {
  const { colors } = useTheme();
  const still = useStill();
  const press = usePress();
  const saving = phase === "saving", failed = phase === "error";
  const text = saving ? "جارٍ الحفظ…" : failed ? "تعذّر — أعد المحاولة" : label;
  return (
    <Animated.View style={{ alignSelf: "stretch", transform: [{ scale: still ? 1 : press.scale }, { translateX: shakeX }] }}>
      <Pressable testID="shipping-submit" accessibilityRole="button" accessibilityLabel={text} accessibilityState={{ disabled: disabled || saving, busy: saving }} disabled={disabled}
        onPressIn={press.handlers.onPressIn} onPressOut={press.handlers.onPressOut} onPress={onPress}
        style={({ pressed }) => ({ minHeight: 52, borderRadius: 26, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 18, paddingVertical: 6,
          // quiet: a dismiss beside a filled follow-up on the same surface (one filled action per sheet).
          backgroundColor: failed ? colors.dangerAction : quiet ? colors.soft : colors.action, opacity: disabled ? 0.5 : still && pressed ? 0.85 : 1 })}>
        <View style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}>
          {saving ? (showLogo ? <NatureLogoLoader variant="save" size={24} label="جارٍ حفظ الخطوة" /> : <Icon name="hourglass" size={20} color="#fff" />) : failed ? <Icon name="xc" size={20} color="#fff" /> : null}
        </View>
        <Text numberOfLines={2} style={{ fontWeight: "700", fontSize: 16, color: quiet && !failed ? colors.text : "#fff", flexShrink: 1, textAlign: "center" }}>{text}</Text>
      </Pressable>
    </Animated.View>
  );
}
