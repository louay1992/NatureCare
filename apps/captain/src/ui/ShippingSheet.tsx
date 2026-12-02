// The officer's sheet for a shipping order (docs/design/captain-shipping-ui.ar.md sections 1-3): header with the journey,
// the money block, then one of four views inside the app's Sheet: choose the next step, fill it in, confirm it (final
// steps only), and the success mark. Saving never shows a generic spinner: the NatureCare emblem pulses after 400ms.
// Motion: transform/opacity on the native driver; widths, stroke offsets and colours on JS; nothing sets state per frame.
// Reduced motion (app preference or system) gives the final state at once, colours and texts still carry the meaning.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, BackHandler, Linking, Platform, Pressable, TextInput, View } from "react-native";
import * as Haptics from "expo-haptics";
import Svg, { Path } from "react-native-svg";
import { ScreenTransition, StateGlyph, ease, useReduceMotion, type TransitionKind } from "@naturecare/ui";
import { Card, CopyButton, Icon, RollingNumber, StatusBadge, Text, UiContext, fitFont, toneColors, useMotion, useTheme } from "./primitives";
import { money } from "../domain/model";
import { api } from "../services/api";
import {
  defaultBearer, failureReasons, isShipping, latinDigits, noOpsReason, normalizeWaybill, parseLoss, shippingOpLabels, shippingOpRules,
  shippingOps, shippingStages, stepIssue, trackingLink, waybillOk, type ShippingOp, type StepIssue,
} from "../domain/shipping";
import type { Order, ShippingStage } from "../domain/types";
import { useAnimatedValue } from "./animation";
import { CompanyLoading } from "./Loading";
import { ShippingJourney } from "./ShippingJourney";
import { NatureLogoLoader, ShippingGlyph, shippingMotion, useDelayedFlag, useShake, type ShippingGlyphName } from "./ShippingMotion";

type Company = { id: string; name: string; tracking_url: string | null; return_loss_bearer?: "naturecare" | "captain" };
export type ShippingPayload = { waybill?: string; note: string; bearer?: "naturecare" | "captain"; loss?: number };

type Step = "choose" | "form" | "confirm";
type Phase = "idle" | "saving" | "success" | "error";
type Bearer = "naturecare" | "captain";
const stepOrder: Record<Step, number> = { choose: 0, form: 1, confirm: 2 };
const native = Platform.OS !== "web";
const stageGlyph: Record<ShippingStage, ShippingGlyphName> = {
  awaiting_handoff: "parcel", handed_to_carrier: "parcel", in_transit: "truck", delivery_failed: "fail",
  delivered_by_carrier: "check", return_started: "return", return_received: "return",
};

/** True when no motion should play: the app preference or the system setting. */
function useStill() {
  const motion = useMotion();
  const kit = useReduceMotion();
  return !motion || kit;
}
const buzz = (kind: "select" | "success" | "error") => {
  if (!native) return;
  const run = kind === "select" ? Haptics.selectionAsync() : Haptics.notificationAsync(kind === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
  void run.catch(() => {});
};

/** Content that arrives: rises 16dp (or only fades) while it fades in, after an optional delay. */
function Reveal({ children, delay = 0, kind = "rise", ms = shippingMotion.stage.in }: { children: ReactNode; delay?: number; kind?: "rise" | "fade"; ms?: number }) {
  const still = useStill();
  const t = useAnimatedValue(still ? 1 : 0);
  useEffect(() => {
    if (still) { t.setValue(1); return; }
    const run = Animated.timing(t, { toValue: 1, duration: ms, delay, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [still, t, delay, ms]);
  return (
    <Animated.View style={{ opacity: t, transform: kind === "rise" ? [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] : [] }}>
      {children}
    </Animated.View>
  );
}

/** Press feedback shared by rows and buttons: scale 1 -> .96 -> 1 (spring), or only a dimmer face without motion. */
function usePress() {
  const motion = useMotion();
  const scale = useAnimatedValue(1);
  return {
    scale,
    handlers: {
      onPressIn: () => { if (motion) Animated.timing(scale, { toValue: 0.96, duration: shippingMotion.press, useNativeDriver: native }).start(); },
      onPressOut: () => { Animated.spring(scale, { toValue: 1, speed: 30, bounciness: 8, useNativeDriver: native }).start(); },
    },
  };
}

/** The officer's sheet for a shipping order: where the parcel is, and the next move the server allows. */
export function ShippingSheet({
  order,
  currency,
  readonly,
  onRun,
  onClose,
}: {
  order: Order;
  currency: string;
  readonly: boolean;
  onRun: (op: ShippingOp, payload: ShippingPayload) => Promise<void>;
  /** Optional: called 900ms after the success mark so the sheet closes itself once the caller stops closing it early. */
  onClose?: () => void;
}) {
  const { colors, s } = useTheme();
  const still = useStill();
  const { prefs } = React.useContext(UiContext);
  const large = prefs.font === "large";

  // ---- the shipping company (a failed fetch no longer stays silent) ----
  const [companies, setCompanies] = useState<{ status: "loading" | "ok" | "error"; rows: Company[] }>({ status: "loading", rows: [] });
  const [attempt, setAttempt] = useState(0);
  const retryCompanies = () => { setCompanies((c) => ({ ...c, status: "loading" })); setAttempt((n) => n + 1); };
  useEffect(() => {
    let live = true;
    api.shippingCompanies()
      .then((rows) => live && setCompanies({ status: "ok", rows: rows as Company[] }))
      .catch(() => live && setCompanies({ status: "error", rows: [] }));
    return () => { live = false; };
  }, [attempt]);
  const company = companies.rows.find((c) => c.id === order.shipping_company_id);

  // ---- the journey of the sheet ----
  const [step, setStep] = useState<Step>("choose");
  const [op, setOp] = useState<ShippingOp | null>(null);
  const [waybill, setWaybill] = useState("");
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<Bearer | null>(null);
  const [loss, setLoss] = useState("0");
  const [phase, setPhase] = useState<Phase>("idle");
  const [issue, setIssue] = useState<StepIssue | null>(null);
  const [failure, setFailure] = useState("");
  const [slow, setSlow] = useState(false);
  const [doneLabel, setDoneLabel] = useState("");
  const bearer: Bearer = picked ?? defaultBearer(company);

  const available = isShipping(order) ? shippingOps(order) : [];
  const stage = order.shipping_stage ? shippingStages[order.shipping_stage] : null;
  const link = trackingLink(company?.tracking_url, order.waybill_no);
  const cod = Number(order.cod_amount ?? Number(order.items_total) + Number(order.delivery_fee));
  const rule = op ? shippingOpRules[op] : null;
  const saving = phase === "saving";

  const alive = useRef(true);
  const flight = useRef(false);
  const swapping = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { alive.current = false; timers.current.forEach(clearTimeout); }, []);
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
    Animated.timing(out, { toValue: 0, duration: 120, easing: ease.in, useNativeDriver: native }).start(({ finished }) => (finished ? swap() : (swapping.current = false)));
  };

  const choose = (next: ShippingOp) => { setOp(next); setIssue(null); setFailure(""); setPhase("idle"); go("form"); };
  const back = () => { if (saving) return; setIssue(null); setFailure(""); go(step === "confirm" ? "form" : "choose"); };

  // The sheet follows the server: if the chosen move is no longer allowed (the stage moved on), go back to the list.
  if (op && !available.includes(op) && phase !== "success" && phase !== "saving") { setOp(null); setStep("choose"); }

  // Android back goes one step back inside the sheet instead of leaving it; never while saving.
  useEffect(() => {
    if (step === "choose" || saving) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, saving, op]);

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

  const fail = (message: string, field?: StepIssue | null) => {
    setPhase("error"); setFailure(field ? "" : message); setIssue(field ?? null);
    buttonShake.run(); if (field) fieldShake.run(); buzz("error");
    AccessibilityInfo.announceForAccessibility?.(message);
    later(() => setPhase((p) => (p === "error" ? "idle" : p)), 1600);
  };

  async function save() {
    if (!op || flight.current || saving || readonly) return;
    const found = stepIssue(op, { waybill, note, loss });
    if (found) return fail(found.message, found);
    flight.current = true;
    setPhase("saving"); setSlow(false); setIssue(null); setFailure("");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const payload: ShippingPayload = { waybill: op === "handoff" ? normalizeWaybill(waybill) : undefined, note: note.trim(), bearer, loss: parseLoss(loss) ?? 0 };
      await Promise.race([
        onRun(op, payload),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("TIMEOUT")), shippingMotion.timeout); }),
      ]);
      if (!alive.current) return;
      setDoneLabel(`${shippingOpLabels[op]}: تم`);
      setPhase("success"); buzz("success");
      AccessibilityInfo.announceForAccessibility?.(`${shippingOpLabels[op]}: تم`);
      if (onClose) later(onClose, shippingMotion.closeAfterSuccess);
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
    const found = stepIssue(op, { waybill, note, loss });
    if (found) return fail(found.message, found);
    go("confirm");
  }

  // ---- views ----
  const fieldsLocked = saving;
  const cardH = large ? 64 : 56;

  const header = (
    <Card style={{ backgroundColor: colors.soft, gap: 10 }}>
      <View style={s.row}>
        <ShippingGlyph name={order.shipping_stage ? stageGlyph[order.shipping_stage] : "truck"} size={28} color={colors.primary} />
        <Text accessibilityRole="header" style={{ flex: 1, fontWeight: "700" }}>{order.customer_name} · #{order.order_no}</Text>
      </View>
      {stage ? (
        <View accessible accessibilityLabel={`مرحلة الشحنة: ${stage.label}`} accessibilityLiveRegion="polite" style={[s.row, { flexWrap: "wrap" }]}>
          <StatusBadge label={stage.label} tone={stage.tone} />
        </View>
      ) : null}
      {order.shipping_stage ? <ShippingJourney stage={order.shipping_stage} /> : null}
      {companies.status === "loading" ? (
        <CompanyLoading onRetry={retryCompanies} />
      ) : companies.status === "error" ? (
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
              style={[s.row, { minHeight: 44, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, justifyContent: "center", gap: 6 }]}>
              <Icon name="pin" size={18} />
              <Text style={{ fontWeight: "700", fontSize: 14, color: colors.primary }}>تتبّع الشحنة</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Card>
  );

  const amountText = money(cod, currency);
  const moneyBlock = (
    <Card style={{ gap: 2 }}>
      <Text style={s.muted}>يدفعه الزبون للشركة</Text>
      <Text accessibilityLabel={`المبلغ على الزبون للشركة ${amountText}`} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
        style={{ fontWeight: "700", fontSize: fitFont(amountText, 24), lineHeight: 34, fontVariant: ["tabular-nums"] }}>{amountText}</Text>
      <Text style={s.muted}>لا تستلم هذا المبلغ ولا يُسجَّل في عهدتك. تحصّله الشركة وتحوّله للإدارة.</Text>
    </Card>
  );

  const readonlyNotice = readonly ? (
    <View accessible accessibilityRole="alert" style={[s.row, { padding: 12, borderRadius: 14, backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.border }]}>
      <Icon name="lock" size={20} color={colors.muted} />
      <Text style={{ flex: 1, fontSize: 14 }}>للقراءة فقط (لا اتصال): الخطوات متوقفة حتى يعود الاتصال.</Text>
    </View>
  ) : null;

  const chooseView = !available.length ? (
    <View accessible accessibilityLiveRegion="polite" style={{ alignItems: "center", gap: 10, paddingVertical: 12 }} testID="shipping-no-ops">
      <StateGlyph meaning="info" size={44} />
      <Text style={{ fontWeight: "700", textAlign: "center" }}>لا إجراءات متاحة الآن</Text>
      <Text style={[s.muted, { textAlign: "center" }]}>{noOpsReason(order)}</Text>
      {onClose ? <ClosePill label="إغلاق" onPress={onClose} /> : null}
    </View>
  ) : (
    <ChooseList ops={available} height={cardH} disabled={readonly} onChoose={choose} />
  );

  const formView = op && rule ? (
    <View style={{ gap: 12 }}>
      <StepHeader title={shippingOpLabels[op]} glyph={rule.glyph} tone={rule.tone} onBack={back} disabled={saving} />
      <Text style={s.muted}>{rule.hint}</Text>
      <View pointerEvents={fieldsLocked ? "none" : "auto"} style={{ gap: 12, opacity: fieldsLocked ? 0.6 : 1 }}>
        {rule.form === "waybill" ? (
          <Animated.View style={{ transform: [{ translateX: fieldShake.x }] }}>
            <WaybillField value={waybill} onChange={(v) => { setWaybill(v); if (issue) setIssue(null); }} error={issue?.field === "waybill" ? issue.message : ""} locked={fieldsLocked} />
          </Animated.View>
        ) : null}
        {rule.form === "reason" ? (
          <Animated.View style={{ transform: [{ translateX: fieldShake.x }] }}>
            <ReasonField value={note} onChange={(v) => { setNote(v); if (issue) setIssue(null); }} error={issue?.field === "reason" ? issue.message : ""} locked={fieldsLocked} />
          </Animated.View>
        ) : null}
        {rule.form === "return" ? (
          <ReturnFields bearer={bearer} onBearer={(b) => { setPicked(b); buzz("select"); }} loss={loss} onLoss={(v) => { setLoss(latinDigits(v)); if (issue) setIssue(null); }}
            currency={currency} error={issue?.field === "loss" ? issue.message : ""} shake={fieldShake.x} locked={fieldsLocked} />
        ) : null}
        {rule.form !== "reason" ? <NoteField value={note} onChange={setNote} locked={fieldsLocked} /> : null}
      </View>
    </View>
  ) : null;

  const confirmView = op && rule ? (
    <View style={{ gap: 12 }}>
      <StepHeader title="راجع قبل التأكيد" glyph={rule.glyph} tone={rule.tone} onBack={back} disabled={saving} />
      <Card style={{ gap: 8, backgroundColor: colors.soft }}>
        <Text style={{ fontWeight: "700" }}>{shippingOpLabels[op]}</Text>
        {op === "handoff" ? <Line label="رقم البوليصة" value={normalizeWaybill(waybill)} ltr /> : null}
        {op === "delivery_failed" ? <Line label="السبب" value={note.trim()} /> : null}
        {op === "receive_return" ? (
          <>
            <Line label="الخسارة" value={bearer === "captain" ? "عليّ" : "على الشركة (تعوّضني الإدارة)"} />
            <Line label="المبلغ" value={money(parseLoss(loss) ?? 0, currency)} />
          </>
        ) : null}
        {op !== "delivery_failed" && note.trim() ? <Line label="ملاحظة" value={note.trim()} /> : null}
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

  const successView = (
    <ScreenTransition kind="pop" transitionKey="done" style={{ flex: 0 }}>
      <View accessible accessibilityLiveRegion="polite" accessibilityLabel={doneLabel} style={{ alignItems: "center", gap: 12, paddingVertical: 16 }} testID="shipping-success">
        <NatureLogoLoader variant="done" size={72} label="تم" />
        <Text style={{ fontWeight: "700", textAlign: "center" }}>{doneLabel}</Text>
      </View>
    </ScreenTransition>
  );

  const inStep = step !== "choose";
  const buttonLabel = readonly ? "للقراءة فقط (لا اتصال)" : step === "confirm" ? "تأكيد نهائي" : rule?.final ? "متابعة" : "حفظ الخطوة";
  const showFooter = phase !== "success" && inStep && !!op;

  return (
    <View testID="shipping-sheet" style={{ gap: 12 }}>
      {header}
      {moneyBlock}
      {readonlyNotice}
      {phase === "success" ? successView : (
        <Animated.View style={{ opacity: out }}>
          <ScreenTransition key={step} kind={kind} transitionKey={step} style={{ flex: 0 }}>
            {step === "choose" ? chooseView : step === "form" ? formView : confirmView}
          </ScreenTransition>
        </Animated.View>
      )}
      {showFooter ? (
        <View style={{ gap: 8 }}>
          {!!failure && (
            <Reveal kind="fade">
              <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.red, fontSize: 14 }}>{failure}</Text>
            </Reveal>
          )}
          <FooterButton label={buttonLabel} phase={phase} showLogo={showLogo} disabled={readonly} shakeX={buttonShake.x} onPress={step === "confirm" ? () => void save() : submitForm} />
          {saving && slow ? <Text accessibilityLiveRegion="polite" style={[s.muted, { textAlign: "center" }]}>الاتصال بطيء، ننتظر الخادم…</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------------------------

function ClosePill({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ minHeight: 48, paddingHorizontal: 24, borderRadius: 24, borderWidth: 1, borderColor: colors.border, justifyContent: "center" }}>
      <Text style={{ fontWeight: "700", color: colors.primary }}>{label}</Text>
    </Pressable>
  );
}

/** Back arrow in the sheet's own header (never at the bottom) + the title of the view. */
function StepHeader({ title, glyph, tone, onBack, disabled }: { title: string; glyph: ShippingGlyphName; tone: "info" | "success" | "warning" | "danger"; onBack: () => void; disabled?: boolean }) {
  const { colors, s } = useTheme();
  const t = toneColors(colors, tone);
  return (
    <View style={s.row}>
      <Pressable accessibilityRole="button" accessibilityLabel="رجوع" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onBack} hitSlop={4}
        style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft, opacity: disabled ? 0.5 : 1 }}>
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

function Line({ label, value, ltr }: { label: string; value: string; ltr?: boolean }) {
  const { s } = useTheme();
  return (
    <View style={[s.row, { alignItems: "flex-start" }]}>
      <Text style={[s.muted, { minWidth: 72 }]}>{label}</Text>
      <Text style={{ flex: 1, fontWeight: "700", ...(ltr ? { textAlign: "left", writingDirection: "ltr" as const } : {}) }}>{value}</Text>
    </View>
  );
}

/** The list of allowed steps as choice cards: the first (the main step) is filled, the others outlined; 5+ fold away. */
function ChooseList({ ops, height, disabled, onChoose }: { ops: ShippingOp[]; height: number; disabled: boolean; onChoose: (op: ShippingOp) => void }) {
  const { colors, s } = useTheme();
  const [main, ...others] = ops;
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
      <OpCard op={main} main height={height} disabled={disabled} onChoose={onChoose} />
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
    </View>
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
    const done = () => { busy.current = false; onChoose(op); };
    if (still) return done();
    if (!main) Animated.timing(fill, { toValue: 1, duration: shippingMotion.select, easing: ease.out, useNativeDriver: false }).start();
    timer.current = setTimeout(done, shippingMotion.select);
  };
  const ink = main ? "#fff" : colors.text;
  return (
    <Animated.View style={{ transform: still ? [] : [{ scale: press.scale }] }}>
      <Pressable testID={`shipping-op-${op}`} accessibilityRole="button" accessibilityLabel={`${shippingOpLabels[op]}. ${rule.hint}`} accessibilityState={{ disabled }} disabled={disabled}
        onPressIn={press.handlers.onPressIn} onPressOut={press.handlers.onPressOut} onPress={pick} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={({ pressed }) => [s.row, { minHeight: height, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, gap: 12, overflow: "hidden", borderWidth: 1,
          borderColor: main ? colors.action : colors.border, backgroundColor: main ? colors.action : colors.card, opacity: disabled ? 0.5 : still && pressed ? 0.85 : 1 }]}>
        {!main ? (
          <Animated.View pointerEvents="none" style={{ position: "absolute", right: 0, top: 0, bottom: 0, backgroundColor: tone.fill, width: fill.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }} />
        ) : null}
        <ShippingGlyph name={rule.glyph} size={28} color={main ? "#fff" : tone.ink} play={playing} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "700", fontSize: 15, color: ink }}>{shippingOpLabels[op]}</Text>
          <Text numberOfLines={2} style={{ fontSize: 12, lineHeight: 20, color: main ? "#ffffffd9" : colors.muted }}>{rule.hint}</Text>
        </View>
        <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="back" size={18} color={ink} /></View>
      </Pressable>
    </Animated.View>
  );
}

function FieldLabel({ children, optional }: { children: string; optional?: boolean }) {
  const { s } = useTheme();
  return <Text style={[s.muted, { fontWeight: "700", marginBottom: 4 }]}>{optional ? `${children} (اختياري)` : children}</Text>;
}

function FieldError({ message }: { message: string }) {
  const { colors } = useTheme();
  if (!message) return null;
  return (
    <Reveal kind="fade">
      <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.red, fontSize: 13, marginTop: 4 }}>{message}</Text>
    </Reveal>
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
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <AnimatedCheck progress={accept} color={colors.green} />
          </Svg>
        </Animated.View>
      </View>
      <FieldError message={error} />
    </View>
  );
}

const AnimatedInput = Animated.createAnimatedComponent(TextInput);
const AnimatedCheckPath = Animated.createAnimatedComponent(Path);
function AnimatedCheck({ progress, color }: { progress: Animated.Value; color: string }) {
  return (
    <AnimatedCheckPath d="M5 12.5L10 17.5L19 7" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="22 22"
      strokeDashoffset={progress.interpolate({ inputRange: [0, 1], outputRange: [22, 0] })} />
  );
}

/** The reason of a failed attempt: free text plus four quick chips that fill the field and stay editable. */
function ReasonField({ value, onChange, error, locked }: { value: string; onChange: (v: string) => void; error: string; locked: boolean }) {
  const { colors, s } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <FieldLabel>سبب فشل المحاولة</FieldLabel>
      <View style={[s.row, { flexWrap: "wrap" }]}>
        {failureReasons.map((r) => {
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
        accessibilityLabel="سبب فشل المحاولة"
        value={value}
        onChangeText={onChange}
        editable={!locked}
        multiline
        placeholder="سبب فشل المحاولة (مطلوب)"
        placeholderTextColor={colors.muted}
        style={[s.input, { minHeight: 80, textAlignVertical: "top", borderColor: error ? colors.red : colors.field, borderWidth: error ? 2 : 1 }]}
      />
      <FieldError message={error} />
    </View>
  );
}

function NoteField({ value, onChange, locked }: { value: string; onChange: (v: string) => void; locked: boolean }) {
  const { colors, s } = useTheme();
  return (
    <View>
      <FieldLabel optional>ملاحظة</FieldLabel>
      <TextInput testID="shipping-note" accessibilityLabel="ملاحظة (اختياري)" value={value} onChangeText={onChange} editable={!locked} multiline placeholder="ملاحظة"
        placeholderTextColor={colors.muted} style={[s.input, { minHeight: 80, maxHeight: 120, textAlignVertical: "top" }]} />
    </View>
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
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? t.ink : colors.border, alignItems: "center", justifyContent: "center" }}>
        <Animated.View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.ink, transform: [{ scale: dot }] }} />
      </View>
      <Text style={{ flex: 1, fontWeight: "700", fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

/**
 * The one main button of the sheet (52dp, the action colour). While saving it shows the label, then after 400ms the
 * pulsing NatureCare emblem (never a spinner); a failure shakes it and turns it red for a moment.
 */
function FooterButton({ label, phase, showLogo, disabled, shakeX, onPress }: { label: string; phase: Phase; showLogo: boolean; disabled: boolean; shakeX: Animated.Value; onPress: () => void }) {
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
          backgroundColor: failed ? colors.red : colors.action, opacity: disabled ? 0.5 : still && pressed ? 0.85 : 1 })}>
        <View style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}>
          {saving ? (showLogo ? <NatureLogoLoader variant="save" size={24} label="جارٍ حفظ الخطوة" /> : <Icon name="hourglass" size={20} color="#fff" />) : failed ? <Icon name="xc" size={20} color="#fff" /> : null}
        </View>
        <Text numberOfLines={2} style={{ fontWeight: "700", fontSize: 16, color: "#fff", flexShrink: 1, textAlign: "center" }}>{text}</Text>
      </Pressable>
    </Animated.View>
  );
}
