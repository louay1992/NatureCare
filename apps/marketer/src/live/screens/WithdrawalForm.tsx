import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import { commitNow } from "../web/flush";
import { randomUUID } from "expo-crypto";
import { Banner, Button, Card, Chip, Field, Row, Txt } from "../../design/kit";
import { formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { RollingAmount } from "../../design/RollingAmount";
import { themedStyles, usePalette, useTextScale } from "../../design/Theme";
import { font, radius, shadow, space, touch } from "../../design/tokens";
import { askForWithdrawal, loadWallet } from "../account";
import { ServerError } from "../api";
import { localPhone, type Catalog } from "../model";
import { confirmOnDevice } from "../authProtection";
import { submitPickup, type PickupSubmission } from "../pickupApi";
import { vault } from "../vault";
import { rtlRow } from "../storefront/controls";
import { LinearGradient } from "expo-linear-gradient";
import { PlacePicker, PumpCounter, PumpMeter, SlideToConfirm, focusNow, pumpMeterModel, useToast, type HapticHandler, type MeterMark, type PlacePickerHandle, type PlaceSuggestion } from "@naturecare/ui";
import { composerBack, draftKeyFor, draftWorthKeeping, forgetDraft, readDraft, resumeStep, writeDraft, type ComposerStep, type PickupDraft } from "./wallet/memory";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKitHaptics } from "../../design/Feedback";
import { ComposerFrame, ExpandedOnly, UndockedAccessory, useComposerCompact, type ComposerHandle, type Rect } from "./wallet/ComposerFrame";
import { composerStrip, deliveryGap, nextDeliveryField } from "./wallet/composerKeyboard";
import { amountTyping, formatAmountText, rawAmountText } from "./wallet/amountInput";
import { netPickup, pickupAmount, pickupAmountProblem, pickupPresets, suggestedArea, typedAmount, type PickupAmountProblem, type PickupPreference } from "../storefront/fulfilment";
import type { WalletStatement, Withdrawal } from "../storefront/walletRecords";

export type PendingPickup = PickupSubmission;

function PickupAction({ title, disabled, onPress }: {
  title: string; disabled?: boolean; onPress: () => void;
}) {
  const styles = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled}
    accessibilityState={{ disabled }} onPress={onPress}
    style={({ pressed }) => [styles.action, (pressed || disabled) && styles.dimmed]}>
    <Txt kind="small" tone="brand" style={styles.actionLabel}>{title}</Txt>
  </Pressable>;
}

/** «عدّاد الكازية» above the amount field: what stays available to take while she types. While the keyboard is open
 * the composer's strip is the meter, so this one folds away (and stops rolling: one live counter on screen). */
function AmountMeter({ available, requested, marks, hidden, still, enterDelay, onHaptic }: {
  available: number; requested: number | null; marks: MeterMark[]; hidden: boolean; still: boolean; enterDelay: number; onHaptic: HapticHandler;
}) {
  const compact = useComposerCompact();
  const label = requested != null && requested > 0 ? "المتاح بعد الطلب" : "المتاح للقبض";
  return <ExpandedOnly gap={space.md} bleed={12} testID="pump-meter-fold">
    <PumpMeter testID="pump-meter" available={available} requested={requested} marks={marks} hidden={hidden} still={still || compact}
      label={label} enterDelay={enterDelay} onHaptic={onHaptic} style={shadow.card} />
  </ExpandedOnly>;
}

/** The hero's counter: it rolls only while the hero is on screen (the delivery step, keyboard closed). */
function HeroCounter({ value, hidden, locked }: { value: number; hidden: boolean; locked: boolean }) {
  const palette = usePalette();
  const compact = useComposerCompact();
  return <PumpCounter value={value} hidden={hidden} color={palette.onHero} size={44} still={locked || compact} />;
}

/** What is wrong with the typed amount, in her words, one cause at a time. Over the balance says by how much (unless
 *  the balance is hidden); the meter above only changes colour. */
function amountProblemText(problem: PickupAmountProblem | null, hidden: boolean): string | undefined {
  if (!problem) return undefined;
  if (problem.kind === "over") return hidden ? "أكثر من المتاح" : `أكثر من المتاح بـ ${formatMoney(problem.by)}`;
  if (problem.kind === "minimum") return `أقل من الحد الأدنى للقبض (${formatMoney(problem.minimum)})`;
  if (problem.kind === "fee") return `يجب أن يزيد المبلغ على أجرة التوصيل (${formatMoney(problem.fee)})`;
  return "اكتبي المبلغ بالأرقام فقط.";
}

type InputNode = { setSelection?: (start: number, end: number) => void; setSelectionRange?: (start: number, end: number) => void };

/** The amount as she types it, grouped by thousands with «ل.س» at the box's end; the form keeps the plain figure. The
 *  caret stays after the digit she typed (or where she deleted) when the separators move. */
function AmountField({ raw, onRaw, inputRef, error, editable, onSubmit }: {
  raw: string; onRaw: (raw: string) => void; inputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  error?: string; editable: boolean; onSubmit: () => void;
}) {
  const textScale = useTextScale();
  const [shown, setShown] = useState(() => ({ text: formatAmountText(rawAmountText(raw)), caret: null as number | null }));
  // A change from outside (a quick pick) shows the new figure, formatted; the caret goes to its end.
  if (rawAmountText(shown.text) !== rawAmountText(raw)) setShown({ text: formatAmountText(rawAmountText(raw)), caret: null });
  useEffect(() => {
    if (shown.caret == null) return;
    const node = inputRef.current as unknown as InputNode | null;
    if (node?.setSelection) node.setSelection(shown.caret, shown.caret);
    else node?.setSelectionRange?.(shown.caret, shown.caret);
  }, [shown, inputRef]);
  return <Field label="المبلغ بالليرة السورية" ltr suffix="ل.س" value={shown.text} keyboardType="decimal-pad" inputRef={inputRef}
    onChangeText={(next) => { const typed = amountTyping(shown.text, next); setShown({ text: typed.text, caret: typed.caret }); onRaw(typed.raw); }}
    returnKeyType="done" submitBehavior="submit" onSubmitEditing={onSubmit} maxLength={24} editable={editable}
    style={{ fontSize: Math.round(28 * textScale), fontWeight: "700", textAlign: "right" }} error={error} />;
}

/** A summary row whose label keeps its whole line: the value moves under it instead of squeezing or cutting it. */
function WrapRow({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return <View style={styles.wrapRow}>
    <Txt kind="body" style={styles.wrapLabel}>{label}</Txt>
    <Txt kind="body" style={styles.wrapValue}>{value}</Txt>
  </View>;
}

// The close's «احتفظنا…» notice outlives the form: the next opening takes it down, since its banner says the same in place.
const keptNotice = { id: 0 };

export function WithdrawalForm({ statement, existing, catalog, preference, storageKey, hidden, close, onPending, done, onReview, requirePayout, editing, origin, front: frontFace, registerClose }: {
  registerClose?: (close: (() => void) | null) => void; front?: React.ReactNode; origin?: Rect | null; editing?: Withdrawal; statement: WalletStatement; existing: PendingPickup | null; requirePayout: boolean; catalog: Catalog; preference: PickupPreference; storageKey: string; hidden: boolean; close: () => void;
  onPending: (value: PendingPickup | null) => void; done: (statement: WalletStatement, item: Withdrawal | undefined) => void; onReview: (statement: WalletStatement) => void;
}) {
  const styles = useStyles();
  const suggestion = suggestedArea(preference, catalog.areas, statement.last_area);
  const needsArea = statement.settings?.fee != null;
  const modern = (statement.settings?.pickup_version ?? 0) >= 2;
  const accountPhone = statement.recipient?.phone ?? "";
  const editableBalance = Math.max(editing?.amount ?? 0, statement.balance + (editing?.amount ?? 0));
  const minimum = editing ? Math.min(statement.settings?.min ?? 0, editing.amount) : statement.settings?.min ?? 0;
  // What she wrote before closing the composer without sending (kept in memory per account and per request, memory.ts):
  // it comes back after a request being verified and before the request being edited and the statement's defaults, on
  // the furthest step it can honestly show. `defaults` is the form as it would open without it.
  const draftKey = draftKeyFor(storageKey, editing?.id);
  const [openedWith] = useState(() => {
    const formFrom = (kept?: PickupDraft): PickupDraft => {
      const keptArea = kept?.area && catalog.areas.some((place) => place.id === kept.area) ? kept.area : undefined;
      const area = existing?.area ?? keptArea ?? editing?.area_id ?? suggestion?.id ?? "";
      const phone = existing?.recipient?.phone ?? kept?.phone ?? editing?.recipient_phone ?? accountPhone;
      const name = existing?.recipient?.name ?? kept?.name ?? editing?.recipient_name ?? statement.recipient?.name ?? "";
      const note = existing?.recipient?.note ?? kept?.note ?? editing?.recipient_note ?? "";
      const value = kept && !existing ? kept.value : rawAmountText((existing?.amount ?? editing?.amount)?.toString() ?? "");
      const province = catalog.areas.find((place) => place.id === area)?.province_id ?? (area ? "" : kept?.province ?? "");
      const alternatePhone = !!kept?.alternatePhone || !/^09[0-9]{8}$/.test(localPhone(accountPhone)) || localPhone(phone) !== localPhone(accountPhone);
      const first = existing ? "confirm" : needsArea ? "delivery" : "amount";
      if (!kept) return { value, area, province, name, phone, alternatePhone, note, step: first };
      const fee = editing && area === editing.area_id ? editing.fee ?? 0 : statement.settings?.fee ?? 0;
      const recipientReady = !modern || (name.trim().length >= 2 && name.trim().length <= 100 && /^09[0-9]{8}$/.test(localPhone(phone)) && note.length <= 300);
      const step = resumeStep(kept.step, { needsArea, retry: false, deliveryReady: recipientReady && (!needsArea || catalog.areas.some((place) => place.id === area)),
        amountReady: pickupAmount(value, editableBalance, minimum, fee) != null });
      return { value, area, province, name, phone, alternatePhone, note, step };
    };
    const kept = existing ? undefined : readDraft(draftKey);
    const defaults = formFrom();
    return { defaults, form: kept ? formFrom(kept) : defaults, restored: !!kept };
  });
  // The amount as a plain figure (the field shows it grouped).
  const [value, setValue] = useState(openedWith.form.value);
  const initialArea = openedWith.form.area;
  const [fee, setFee] = useState(existing?.fee ?? (editing && initialArea === editing.area_id ? editing.fee : undefined) ?? statement.settings?.fee ?? 0);
  const [area, setArea] = useState(initialArea);
  const [province, setProvince] = useState(openedWith.form.province);
  const [step, setStep] = useState<ComposerStep>(openedWith.form.step);
  // «أكملي من حيث توقفتِ»: shown on the step the kept draft reopened on, until she moves on or starts afresh.
  const [restored, setRestored] = useState(openedWith.restored);
  if (restored && step !== openedWith.form.step) setRestored(false);
  // The step shown before this one: the amount step's meter rises once the hero has folded away (from delivery), after
  // the card has turned (on opening), or at once (back from the confirm step).
  const [trail, setTrail] = useState<{ step: typeof step; previous: typeof step | null }>({ step, previous: null });
  if (trail.step !== step) setTrail({ step, previous: trail.step });
  const meterDelay = trail.previous === "delivery" ? 220 : trail.previous == null ? 400 : 60;
  const [visible, setVisible] = useState(true);
  const [success, setSuccess] = useState(false);
  const exit = useRef<"close" | "done">("close");
  const finished = useRef<{ next: WalletStatement; item: Withdrawal | undefined } | null>(null);
  const palette = usePalette();
  const [name, setName] = useState(openedWith.form.name);
  const [phone, setPhone] = useState(openedWith.form.phone);
  const [alternatePhone, setAlternatePhone] = useState(openedWith.form.alternatePhone);
  const [note, setNote] = useState(openedWith.form.note);
  const phoneValid = /^09[0-9]{8}$/.test(localPhone(phone));
  const recipientValid = !modern || (name.trim().length >= 2 && name.trim().length <= 100 && phoneValid && note.length <= 300);
  const [busy, setBusy] = useState(false);
  // The checks before sending (the device check, the current fee): the button waits, the slide shows its own launch.
  const [checking, setChecking] = useState(false);
  const [retryAtOpen] = useState(!!existing);
  const [error, setError] = useState("");
  const running = useRef(false);
  // Sent: the kept draft is forgotten and never written again.
  const sent = useRef(false);
  const amount = existing?.amount ?? pickupAmount(value, editableBalance, minimum, fee);
  const money = (n: number) => hidden ? "••••" : formatMoney(n);
  const place = catalog.areas.find((region) => region.id === area);
  const provinceName = catalog.provinces.find((region) => region.id === province)?.name;
  const destination = [provinceName, place?.name ?? editing?.area].filter(Boolean).join(" · ");
  const canSend = amount != null && (!!existing || (recipientValid && (!needsArea || !!place)));
  // Keyboard mode: the composer folds its hero while typing; the fields chain with the keyboard's next and done keys.
  const composer = useRef<ComposerHandle>(null);
  const places = useRef<PlacePickerHandle>(null);
  const insets = useSafeAreaInsets();
  // Offered in the picker, never chosen for her: her saved pickup area, then the last one.
  const placeIdeas = useMemo<PlaceSuggestion[]>(() => [
    ...(preference.mode === "fixed" && preference.area ? [{ area: preference.area, tag: "منطقتك المحفوظة", tone: "gold" as const }] : []),
    ...(statement.last_area ? [{ area: statement.last_area.id, tag: "سابقاً" }] : []),
  ], [preference.mode, preference.area, statement.last_area]);
  const nameInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const phoneInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const noteInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const amountInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const focusPhone = useRef(false);
  // The place sheet puts the keyboard away and folds the hero while it is up.
  const openPicker = (kind: "province" | "region") => places.current?.open(kind === "region" ? "area" : "province");
  const switchToAlternatePhone = () => { focusPhone.current = true; setAlternatePhone(true); };
  useEffect(() => {
    if (!alternatePhone || !focusPhone.current) return;
    focusPhone.current = false;
    phoneInput.current?.focus();
  }, [alternatePhone]);
  // The note's «تم»: on to the amount when the step is complete, otherwise to the first field that still needs her.
  const finishDelivery = () => {
    const gap = deliveryGap({ needsName: modern, nameValid: name.trim().length >= 2 && name.trim().length <= 100,
      needsProvince: !!catalog.provinces.length, provinceChosen: !!province, placeChosen: !!place,
      needsPhone: modern, phoneValid, noteValid: note.length <= 300 });
    if (gap === "ready") { setError(""); toAmount(); return; }
    if (gap === "name") nameInput.current?.focus();
    else if (gap === "phone") { if (alternatePhone) phoneInput.current?.focus(); else switchToAlternatePhone(); }
    else if (gap === "note") noteInput.current?.focus();
    else openPicker(gap);
  };
  // The amount step opens with its field focused: right away when the keyboard is already up (no flicker), otherwise
  // after the step has arrived (or, when the composer opens on it, after the card has turned). In the browser the step
  // is committed and the field focused inside the tap itself (toAmount): Safari on iPhone raises the keyboard only for a
  // focus made during a gesture, and a timer's focus there leaves a caret with no keyboard.
  const opening = useRef(true);
  useEffect(() => { const timer = setTimeout(() => { opening.current = false; }, 520); return () => clearTimeout(timer); }, []);
  useEffect(() => {
    if (step !== "amount" || existing) return;
    const state = TextInput.State as typeof TextInput.State & { currentlyFocusedField?: () => unknown };
    const typing = !!(state.currentlyFocusedInput?.() ?? state.currentlyFocusedField?.());
    const timer = setTimeout(() => amountInput.current?.focus(), typing ? 0 : opening.current ? 560 : 260);
    return () => clearTimeout(timer);
  }, [step, existing]);
  const toAmount = () => {
    if (Platform.OS !== "web") { setStep("amount"); return; }
    commitNow(() => setStep("amount"));
    focusNow(amountInput.current);
  };
  const retry = !!existing && (retryAtOpen || !busy);
  const useSlide = !retry && !editing && needsArea;
  const haptic = useKitHaptics();
  const presets = pickupPresets(editableBalance, minimum, fee);
  const marks = presets.map((preset) => ({ amount: preset.amount, label: preset.mark }));
  // What she asks for as typed (a request being verified keeps its own amount), read before any check of the balance.
  const requested = existing?.amount ?? typedAmount(value);
  const meter = pumpMeterModel({ available: editableBalance, requested, marks });
  const amountError = existing ? undefined : amountProblemText(pickupAmountProblem(value, editableBalance, minimum, fee), hidden);

  // The checks that can stop a request (the device check, the fee changed, pickups switched off) run before sending
  // starts: they say why in the form, and the slide goes home quietly instead of reporting a failed send.
  async function send() {
    if (running.current || !canSend || amount == null) return;
    Keyboard.dismiss();
    running.current = true;
    setChecking(true);
    setError("");
    let draft = existing;
    let sending = false;
    try {
      if (requirePayout && !await confirmOnDevice("تأكيد إرسال طلب القبض")) {
        setError("أُلغي التحقق.");
        return;
      }
      if (!draft) {
        const current = await loadWallet();
        if (!current || (!editing && !current.settings?.enabled)) { setError("طلب القبض غير متاح حالياً."); return; }
        const currentFee = editing && area === editing.area_id ? editing.fee ?? 0 : current.settings.fee ?? 0;
        if (currentFee !== fee) {
          setFee(currentFee);
          onReview(current);
          setError("تغيّرت أجرة التوصيل. راجعي الصافي ثم أكّدي المبلغ.");
          return;
        }
      }
      sending = true;
      setBusy(true);
      if (!draft) {
        draft = { id: editing?.id ?? randomUUID(), amount, area: needsArea ? area : undefined, fee,
          recipient: modern ? { name: name.trim(), phone: localPhone(phone), note: note.trim() } : undefined,
          edit: editing ? { operation: randomUUID(), revision: editing.revision ?? 0, heldAmount: editing.amount } : undefined };
        await vault.set(storageKey, draft);
        onPending(draft);
      }
      const next = draft.recipient ? await submitPickup(draft) : await askForWithdrawal(draft.id, draft.amount, draft.area, draft.fee);
      sent.current = true;
      forgetDraft(draftKey);
      await vault.remove(storageKey).catch(() => {});
      onPending(null);
      finished.current = { next, item: next.withdrawals.find(({ id }) => id === draft?.id) };
      exit.current = "done";
      setSuccess(true);
      setTimeout(() => setVisible(false), 900);
    } catch (problem) {
      if (draft && problem instanceof ServerError && problem.definitive) {
        await vault.remove(storageKey).catch(() => {});
        onPending(null);
      }
      setError((problem as Error).message || "تعذّر التحقق من طلب القبض. أعيدي المحاولة.");
    } finally {
      running.current = false;
      setChecking(false);
      if (sending) setBusy(false);
    }
  }

  const steps = needsArea && !retry ? ["بيانات التسليم", "المبلغ", "التأكيد"] : retry ? ["التأكيد"] : ["المبلغ", "التأكيد"];
  const stepIndex = Math.max(0, steps.indexOf(step === "delivery" ? "بيانات التسليم" : step === "amount" ? "المبلغ" : "التأكيد"));
  const remaining = statement.balance + (editing?.amount ?? 0) - (amount ?? 0);
  // The unsent form is kept as she writes (never for a request being verified, which has its own record, and never once
  // sent); the form as it opened, or merely moved through, is not a draft.
  useEffect(() => {
    if (existing || success || sent.current) return;
    const draft: PickupDraft = { value, area, province, name, phone, alternatePhone, note, step };
    if (draftWorthKeeping(draft, openedWith.defaults)) writeDraft(draftKey, draft);
    else forgetDraft(draftKey);
  }, [existing, success, value, area, province, name, phone, alternatePhone, note, step, draftKey, openedWith.defaults]);
  const toasts = useToast();
  // The X: closes and keeps what she wrote, and says so (it comes back when she opens the composer again).
  const requestClose = useCallback(() => {
    if (busy || checking) return;
    exit.current = "close";
    setVisible(false);
    if (!existing && !success && readDraft(draftKey)) {
      keptNotice.id = toasts.show({ title: editing ? "احتفظنا بتعديلك، ويعود عند تعديل الطلب مجدداً." : "احتفظنا بما كتبتِه، ويعود عند فتح طلب قبض جديد.", meaning: "info", durationMs: 3200 });
    }
  }, [busy, checking, existing, success, draftKey, editing, toasts]);
  useEffect(() => {
    if (!keptNotice.id) return;
    toasts.dismiss(keptNotice.id);
    keptNotice.id = 0;
  }, [toasts]);
  // Back (Android's, the browser's and the app header's arrow) steps back through the composer, and closes it only from
  // its first step. The keyboard goes away when the step it served leaves; the amount step focuses its own field.
  const stepBack = useCallback(() => {
    if (busy || checking || success) return;
    const previous = composerBack(step, { needsArea, retry });
    if (!previous) { requestClose(); return; }
    if (previous === "delivery") Keyboard.dismiss();
    setError("");
    setStep(previous);
  }, [busy, checking, success, step, needsArea, retry, requestClose]);
  useEffect(() => { registerClose?.(stepBack); return () => registerClose?.(null); }, [registerClose, stepBack]);
  // «بدء طلب جديد»: the kept draft is dropped and the form opens as new.
  const startAfresh = () => {
    forgetDraft(draftKey);
    const fresh = openedWith.defaults;
    setValue(fresh.value); setArea(fresh.area); setProvince(fresh.province); setName(fresh.name); setPhone(fresh.phone);
    setAlternatePhone(fresh.alternatePhone); setNote(fresh.note); setError(""); setRestored(false);
    setFee(editing && fresh.area === editing.area_id ? editing.fee ?? 0 : statement.settings?.fee ?? 0);
    setStep(fresh.step);
  };
  const restoredBanner = restored && <Banner tone="info" animate={false} message="أكملي من حيث توقفتِ: احتفظنا بما كتبتِه في المرة السابقة."
    action={{ title: "بدء طلب جديد", onPress: startAfresh }} />;
  const exited = useCallback(() => {
    if (exit.current === "done" && finished.current) done(finished.current.next, finished.current.item);
    else close();
  }, [close, done]);
  // The hero belongs to the delivery step: the balance until there is an amount, then what stays available after it
  // (the same words as the meter, the strip and the summary). Three chips side by side leave about 88 px each on a narrow
  // screen: with larger text, or under 360 px, they become three full-width rows so no amount is ever cut.
  const textScale = useTextScale();
  const screenWidth = useWindowDimensions().width;
  const stackChips = textScale > 1.05 || screenWidth < 360;
  const hero = <View style={styles.hero}>
    <Txt kind="caption" tone="onHero" style={styles.heroCaption}>{retry ? "طلب سابق بانتظار التحقق" : amount != null ? "المتاح بعد الطلب" : "رصيدك المتاح"}</Txt>
    <HeroCounter value={Math.max(0, remaining)} hidden={hidden} locked={!!existing || step !== "delivery"} />
    <View style={[styles.heroChips, stackChips && styles.heroChipsStacked]}>
      <HeroChip label="المبلغ" value={amount == null ? "—" : money(amount)} stacked={stackChips} />
      <HeroChip label="الأجرة" value={money(fee)} stacked={stackChips} />
      <HeroChip label="الصافي" value={amount == null ? "—" : money(netPickup(amount, fee))} strong stacked={stackChips} />
    </View>
  </View>;
  const front = frontFace ?? <LinearGradient colors={[palette.heroFrom, palette.heroTo]} style={styles.front}>
    <Txt kind="small" tone="onHero">رصيدك المتاح</Txt>
    <PumpCounter value={statement.balance} hidden={hidden} color={palette.onHero} size={38} />
  </LinearGradient>;
  const doneNote = <Txt kind="small" tone="brand" accessibilityLiveRegion="polite" style={styles.doneNote}>حُجز المبلغ من رصيدك. نعرض لك الإيصال الآن…</Txt>;
  // The slide floats over the confirm step (no footer bar of its own) and stays to draw its check when the request is sent.
  // Why a request could not start shows right above it, where her eyes are. Its outer edge keeps 32dp from the screen's
  // edge, clear of Android's back gesture.
  const floatSlide = step === "confirm" && useSlide;
  const errorBanner = !!error && <Banner tone="warning" message={error} animate={false} />;
  const footer = floatSlide ? <>
      {errorBanner}
      <View style={styles.slideRoom}>
        <SlideToConfirm label="اسحبي لإرسال الطلب" accessibilityLabel="إرسال طلب القبض" accessibilityHint="اسحبي الزر إلى اليسار أو انقري مرتين للإرسال"
          disabled={!canSend} busy={busy} done={success} onConfirm={send} onHaptic={haptic}
          testID="pickup-slide" thumbTestID="pickup-slide-thumb" style={shadow.raised} />
      </View>
      {success && doneNote}
    </>
    : success ? doneNote
    : step === "delivery" ? <Button title="متابعة إلى المبلغ" disabled={!place || !recipientValid} onPress={() => {
      // The keyboard stays as it is: the amount field takes the focus on arrival.
      setError(""); toAmount();
    }} />
    : step === "amount" ? <Button title="مراجعة وتأكيد" disabled={amount == null} onPress={() => { Keyboard.dismiss(); setError(""); setStep("confirm"); }} />
    : <Button send title={retry ? "التحقق من الطلب السابق" : editing ? "حفظ تعديل طلب القبض" : "إرسال طلب القبض"} loading={busy || checking}
      disabled={!canSend} onPress={() => void send()} />;
  // One row that never wraps: the quarter, the half and all of it, in equal parts.
  const all = rawAmountText(String(editableBalance));
  const quick = <View style={styles.quick}>
    {presets.map((preset) => <Chip key={preset.share} grow title={preset.label} active={value === String(preset.amount)} disabled={busy || !!existing}
      onPress={() => setValue(String(preset.amount))} />)}
    <Chip grow title="كل المتاح" active={value === all} disabled={busy || !!existing} onPress={() => setValue(all)} />
  </View>;
  const strip = composerStrip(step, { available: editableBalance, requested, net: amount == null ? null : netPickup(amount, fee),
    gauge: { ratio: meter.ratio, ticks: meter.ticks } });
  return (
    <ComposerFrame visible={visible} origin={origin ?? null} onExited={exited} onClose={requestClose} onBack={stepBack} busy={busy || checking || success}
      title={retry ? "التحقق من طلب القبض" : editing ? "تعديل طلب القبض" : "طلب قبض جديد"} hero={hero} steps={steps} step={stepIndex} front={front} footer={footer}
      handle={composer} strip={{ ...strip, hidden, over: meter.isOver }}
      heroAway={step !== "delivery"} floatFooter={floatSlide}
      accessory={step === "amount" && !success ? quick : undefined}>
      {restoredBanner}
      {step === "delivery" && <>
        {modern && <Field label="اسم المستلم" error={name.length > 0 && name.trim().length < 2 ? "اكتبي اسم المستلم بحرفين على الأقل." : undefined}
          value={name} onChangeText={setName} maxLength={100} autoComplete="name" inputRef={nameInput}
          returnKeyType="next" submitBehavior="submit"
          onSubmitEditing={() => (nextDeliveryField("name", { alternatePhone }) === "phone" ? phoneInput : noteInput).current?.focus()} />}
        {/* The checkout's place sheet (owner, 3 December 2026): search over every area, the governorates, «غرس الدبوس». */}
        <PlacePicker ref={places} provinces={catalog.provinces} areas={catalog.areas} province={province} area={area} suggestions={placeIdeas}
          labels={{ area: "منطقة التسليم", chooseArea: "اختاري منطقة التسليم", title: "أين تستلمين المبلغ؟" }} onHaptic={haptic} bottomInset={insets.bottom}
          onOpen={() => composer.current?.hideKeyboard()}
          onChange={(nextProvince, nextArea) => {
            setProvince(nextProvince);
            setArea(nextArea);
            setFee(editing && nextArea === editing.area_id ? editing.fee ?? 0 : statement.settings?.fee ?? 0);
          }} />
        {modern && <>
          {alternatePhone
            ? <>
              <Field label="رقم التواصل" error={phone.length > 0 && !phoneValid ? "اكتبي رقم موبايل سورياً صالحاً." : undefined}
                value={phone} onChangeText={setPhone} maxLength={22} keyboardType="phone-pad" ltr autoComplete="tel" inputRef={phoneInput}
                returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => noteInput.current?.focus()} />
              {/^09[0-9]{8}$/.test(localPhone(accountPhone)) && <PickupAction title="استخدام رقم الحساب" onPress={() => { setPhone(accountPhone); setAlternatePhone(false); }} />}
            </>
            : <View style={styles.fieldGroup}>
              <Txt kind="small" tone="soft">رقم التواصل</Txt>
              <View style={styles.fieldBox}>
                <Txt kind="small" style={styles.flexText}>{isolateLtr(formatPhone(localPhone(phone)))}</Txt>
                <PickupAction title="استخدام رقم بديل" onPress={switchToAlternatePhone} />
              </View>
            </View>}
          <Field label="ملاحظة التسليم" placeholder="أضيفي ملاحظة للكابتن (اختيارية)" value={note} onChangeText={setNote} maxLength={300} multiline
            inputRef={noteInput} returnKeyType="done" submitBehavior="submit" onSubmitEditing={finishDelivery} />
        </>}
      </>}
      {step === "amount" && <>
        {!!destination && <View style={styles.destination}>
          <View style={styles.flexText}>
            <Txt kind="small" tone="soft">منطقة التسليم</Txt>
            <Txt kind="body" style={styles.bold}>{destination}</Txt>
          </View>
          {needsArea && <PickupAction title="تعديل" disabled={busy} onPress={() => { Keyboard.dismiss(); setStep("delivery"); }} />}
        </View>}
        <AmountMeter available={editableBalance} requested={requested} marks={marks} hidden={hidden} still={!!existing}
          enterDelay={meterDelay} onHaptic={haptic} />
        <AmountField raw={value} onRaw={setValue} inputRef={amountInput} error={amountError} editable={!existing && !busy}
          onSubmit={() => { if (amount != null) { Keyboard.dismiss(); setError(""); setStep("confirm"); } }} />
        {/* The rules of the amount stay in view even with the balance hidden (they reveal nothing of it). */}
        {(minimum > 0 || fee > 0) && <Txt kind="small" tone="soft">
          {[minimum > 0 ? `الحد الأدنى ${formatMoney(minimum)}` : "", fee > 0 ? `الأجرة ${formatMoney(fee)}` : ""].filter(Boolean).join(" · ")}
        </Txt>}
        {/* While typing, the quick picks ride on the footer above the keyboard when there is room for them there. */}
        <UndockedAccessory>{quick}</UndockedAccessory>
        {/* The net stays beside the field (still: the meter is the one figure that rolls). */}
        <View style={styles.net}>
          <Txt kind="small" tone="brand" style={styles.bold}>صافي ما تستلمينه</Txt>
          <Txt kind="heading" tone="brand">{amount == null ? "—" : money(netPickup(amount, fee))}</Txt>
        </View>
        {!!statement.settings?.note && <Txt kind="small" tone="soft">{statement.settings.note}</Txt>}
      </>}
      {step === "confirm" && <>
        <Card style={styles.summary}>
          {modern && !!name.trim() && <Row selectable label="المستلم" value={name.trim()} />}
          {modern && phoneValid && <Row selectable label="رقم التواصل" value={formatPhone(localPhone(phone))} ltr />}
          {!!destination && <Row selectable label="منطقة التسليم" value={destination} />}
          {modern && !!note.trim() && <Row selectable label="ملاحظة التسليم" value={note.trim()} />}
          <View style={styles.divider} />
          <Row selectable label="المبلغ المطلوب" value={amount == null ? "—" : money(amount)} />
          <Row selectable label="أجرة توصيل القبض" value={money(fee)} tone="soft" />
          <View style={styles.net}>
            <Txt kind="small" tone="brand" style={styles.bold}>صافي ما تستلمينه</Txt>
            {amount == null ? <Txt kind="display" tone="brand">—</Txt> : <RollingAmount value={netPickup(amount, fee)} hidden={hidden} />}
          </View>
          {!retry && amount != null && <WrapRow label="المتاح بعد الطلب" value={money(netPickup(statement.balance + (editing?.amount ?? 0), amount))} />}
        </Card>
        {!retry && <View style={styles.edits}>
          {needsArea && <PickupAction title="تعديل بيانات التسليم" disabled={busy || success} onPress={() => setStep("delivery")} />}
          <PickupAction title="تعديل المبلغ" disabled={busy || success || !!existing} onPress={toAmount} />
        </View>}
        <Txt kind="small" tone="soft">يُحجز المبلغ من رصيدك حتى التسليم، ويمكنك إلغاء الطلب قبل أن يبدأ الكابتن.</Txt>
      </>}
      {!floatSlide && errorBanner}
    </ComposerFrame>
  );
}

/** One of the hero's figures. The value wraps rather than ending in an ellipsis; stacked, label and value share a row. */
function HeroChip({ label, value, strong, stacked }: { label: string; value: string; strong?: boolean; stacked: boolean }) {
  const styles = useStyles();
  return <View style={[styles.heroChip, stacked && styles.heroChipRow, strong && styles.heroChipStrong]}>
    <Txt kind="caption" tone="onHero" style={styles.heroChipLabel}>{label}</Txt>
    <Txt kind="small" tone="onHero" numeric selectable style={[styles.bold, styles.heroChipValue]}>{value}</Txt>
  </View>;
}

const useStyles = themedStyles((color) => StyleSheet.create({
  form: { gap: space.md },
  steps: { ...rtlRow, gap: space.xs, padding: space.xs, borderRadius: radius.md, backgroundColor: color.surfaceAlt },
  step: { flex: 1, padding: space.sm, borderRadius: radius.sm },
  activeStep: { backgroundColor: color.surface },
  stepText: { fontFamily: font.bold, textAlign: "center" },
  fieldGroup: { gap: space.xs },
  fieldBox: { ...rtlRow, minHeight: touch, gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.md,
    borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.surface },
  action: { minHeight: touch, minWidth: touch, justifyContent: "center", paddingHorizontal: space.xs },
  actionLabel: { fontFamily: font.bold, textAlign: "center" },
  dimmed: { opacity: 0.55 },
  flexText: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  destination: { ...rtlRow, gap: space.sm, borderRadius: radius.md, padding: space.sm, paddingHorizontal: space.md,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.surfaceAlt },
  balance: { flex: 1, minWidth: 0, padding: space.sm, borderRadius: radius.sm, backgroundColor: color.surfaceAlt },
  amountOptions: { ...rtlRow, justifyContent: "space-between", gap: space.sm, marginVertical: -space.sm },
  summary: { backgroundColor: color.surfaceAlt, padding: space.md },
  net: { ...rtlRow, justifyContent: "space-between", flexWrap: "wrap", gap: space.sm, padding: space.sm,
    borderRadius: radius.sm, backgroundColor: color.brandSoft },
  wrapRow: { ...rtlRow, flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", columnGap: space.md, rowGap: 2 },
  wrapLabel: { flexShrink: 0, maxWidth: "100%" },
  wrapValue: { flexGrow: 1, textAlign: "left" },
  hero: { alignItems: "center", gap: space.xs },
  heroCaption: { opacity: 0.85 },
  successRow: { ...rtlRow, gap: space.sm },
  heroChips: { ...rtlRow, gap: space.xs, marginTop: space.xs, alignSelf: "stretch" },
  heroChipsStacked: { flexDirection: "column", alignItems: "stretch" },
  heroChip: { flex: 1, minWidth: 0, alignItems: "center", paddingVertical: space.xs, paddingHorizontal: 4, borderRadius: radius.md, borderCurve: "continuous", backgroundColor: "rgba(255,250,240,0.1)" },
  heroChipRow: { ...rtlRow, flex: 0, justifyContent: "space-between", flexWrap: "wrap", columnGap: space.sm, paddingHorizontal: space.md },
  heroChipStrong: { backgroundColor: "rgba(212,170,92,0.28)" },
  heroChipLabel: { opacity: 0.8 },
  heroChipValue: { textAlign: "center" },
  front: { flex: 1, borderRadius: radius.xl, padding: space.lg, gap: space.sm, alignItems: "flex-end", justifyContent: "center" },
  doneNote: { textAlign: "center", fontFamily: font.bold, paddingVertical: space.sm },
  quick: { ...rtlRow, gap: space.xs },
  // With the footer's own padding, the thumb's outer edge sits 32dp in from the screen's edge.
  slideRoom: { paddingHorizontal: 12 },
  divider: { height: 1, backgroundColor: color.line, marginVertical: space.xs },
  edits: { ...rtlRow, justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" },
}));
