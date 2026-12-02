import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, TextInput, View } from "react-native";
import { ChevronDown } from "lucide-react-native";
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
import { SuccessCheck } from "../../design/SuccessCheck";
import { PumpCounter, PumpMeter, SlideToConfirm, type HapticHandler } from "@naturecare/ui";
import { useKitHaptics } from "../../design/Feedback";
import { ComposerFrame, ComposerLead, UndockedAccessory, useComposerCompact, type ComposerHandle, type Rect } from "./wallet/ComposerFrame";
import { composerStrip, deliveryGap, nextDeliveryField } from "./wallet/composerKeyboard";
import { netPickup, pickupAmount, pickupPresets, suggestedArea, typedAmount, type PickupPreference } from "../storefront/fulfilment";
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

/** «عدّاد الكازية» above the amount field: what stays available to take while she types. One row while the keyboard is
 * open, kept in view above the field by the composer (ComposerLead). */
function AmountMeter({ available, requested, marks, hidden, still, onHaptic }: {
  available: number; requested: number | null; marks: number[]; hidden: boolean; still: boolean; onHaptic: HapticHandler;
}) {
  const compact = useComposerCompact();
  return <ComposerLead>
    <PumpMeter testID="pump-meter" available={available} requested={requested} marks={marks} hidden={hidden} still={still}
      compact={compact} onHaptic={onHaptic} style={shadow.card} />
  </ComposerLead>;
}

/** A summary row whose label keeps its whole line: the value moves under it instead of squeezing or cutting it. */
function WrapRow({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return <View style={styles.wrapRow}>
    <Txt kind="body" style={styles.wrapLabel}>{label}</Txt>
    <Txt kind="body" style={styles.wrapValue}>{value}</Txt>
  </View>;
}

function PlaceField({ label, value, expanded, disabled, onPress }: {
  label: string; value?: string; expanded: boolean; disabled?: boolean; onPress: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  return <View style={styles.placeField}>
    <Txt kind="small" tone="soft">{label}</Txt>
    <Pressable accessibilityRole="button" accessibilityLabel={`اختاري ${label}`} accessibilityValue={{ text: value ?? "اختاري" }}
      accessibilityState={{ expanded, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.fieldBox, expanded && styles.focused, (pressed || disabled) && styles.dimmed]}>
      <Txt kind="small" tone={value ? "ink" : "soft"} style={styles.flexText}>{value ?? "اختاري"}</Txt>
      <ChevronDown size={16} color={color.inkSoft} aria-hidden />
    </Pressable>
  </View>;
}

export function WithdrawalForm({ statement, existing, catalog, preference, storageKey, hidden, close, onPending, done, onReview, requirePayout, editing, origin, front: frontFace, registerClose }: {
  registerClose?: (close: (() => void) | null) => void; front?: React.ReactNode; origin?: Rect | null; editing?: Withdrawal; statement: WalletStatement; existing: PendingPickup | null; requirePayout: boolean; catalog: Catalog; preference: PickupPreference; storageKey: string; hidden: boolean; close: () => void;
  onPending: (value: PendingPickup | null) => void; done: (statement: WalletStatement, item: Withdrawal | undefined) => void; onReview: (statement: WalletStatement) => void;
}) {
  const styles = useStyles();
  const textScale = useTextScale();
  const [value, setValue] = useState((existing?.amount ?? editing?.amount)?.toString() ?? "");
  const [fee, setFee] = useState(existing?.fee ?? editing?.fee ?? statement.settings?.fee ?? 0);
  const suggestion = suggestedArea(preference, catalog.areas, statement.last_area);
  const initialArea = existing?.area ?? editing?.area_id ?? suggestion?.id;
  const [area, setArea] = useState(initialArea ?? "");
  const [province, setProvince] = useState(catalog.areas.find((place) => place.id === initialArea)?.province_id ?? "");
  const [search, setSearch] = useState("");
  const [picker, setPicker] = useState<"province" | "region" | null>(null);
  const [step, setStep] = useState<"delivery" | "amount" | "confirm">(existing ? "confirm" : statement.settings?.fee == null ? "amount" : "delivery");
  const [visible, setVisible] = useState(true);
  const [success, setSuccess] = useState(false);
  const exit = useRef<"close" | "done">("close");
  const finished = useRef<{ next: WalletStatement; item: Withdrawal | undefined } | null>(null);
  const palette = usePalette();
  const modern = (statement.settings?.pickup_version ?? 0) >= 2;
  const accountPhone = statement.recipient?.phone ?? "";
  const [name, setName] = useState(existing?.recipient?.name ?? editing?.recipient_name ?? statement.recipient?.name ?? "");
  const [phone, setPhone] = useState(existing?.recipient?.phone ?? editing?.recipient_phone ?? accountPhone);
  const [alternatePhone, setAlternatePhone] = useState(() => !/^09[0-9]{8}$/.test(localPhone(accountPhone))
    || localPhone(phone) !== localPhone(accountPhone));
  const [note, setNote] = useState(existing?.recipient?.note ?? editing?.recipient_note ?? "");
  const phoneValid = /^09[0-9]{8}$/.test(localPhone(phone));
  const recipientValid = !modern || (name.trim().length >= 2 && name.trim().length <= 100 && phoneValid && note.length <= 300);
  const [busy, setBusy] = useState(false);
  const [retryAtOpen] = useState(!!existing);
  const [error, setError] = useState("");
  const running = useRef(false);
  const needsArea = statement.settings?.fee != null;
  const editableBalance = Math.max(editing?.amount ?? 0, statement.balance + (editing?.amount ?? 0));
  const minimum = editing ? Math.min(statement.settings?.min ?? 0, editing.amount) : statement.settings?.min ?? 0;
  const amount = existing?.amount ?? pickupAmount(value, editableBalance, minimum, fee);
  const money = (n: number) => hidden ? "••••" : formatMoney(n);
  const place = catalog.areas.find((region) => region.id === area);
  const provinceName = catalog.provinces.find((region) => region.id === province)?.name;
  const destination = [provinceName, place?.name ?? editing?.area].filter(Boolean).join(" · ");
  const regions = catalog.areas.filter((region) => (!province || region.province_id === province) && region.name.includes(search.trim()));
  const canSend = amount != null && (!!existing || (recipientValid && (!needsArea || !!place)));
  // Keyboard mode: the composer folds its hero while typing; the fields chain with the keyboard's next and done keys.
  const composer = useRef<ComposerHandle>(null);
  const places = useRef<React.ComponentRef<typeof View>>(null);
  const nameInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const phoneInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const noteInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const amountInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const focusPhone = useRef(false);
  // A select puts the keyboard away and opens its choices, brought into view once the hero has unfolded.
  const openPicker = (kind: "province" | "region" | null) => {
    if (kind) composer.current?.hideKeyboard();
    setPicker(kind);
    if (kind) composer.current?.reveal(places.current);
  };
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
    if (gap === "ready") { setError(""); setPicker(null); setStep("amount"); return; }
    if (gap === "name") nameInput.current?.focus();
    else if (gap === "phone") { if (alternatePhone) phoneInput.current?.focus(); else switchToAlternatePhone(); }
    else if (gap === "note") noteInput.current?.focus();
    else openPicker(gap);
  };
  // The amount step opens with its field focused: right away when the keyboard is already up (no flicker), otherwise
  // after the step has arrived (or, when the composer opens on it, after the card has turned).
  const opening = useRef(true);
  useEffect(() => { const timer = setTimeout(() => { opening.current = false; }, 520); return () => clearTimeout(timer); }, []);
  useEffect(() => {
    if (step !== "amount" || existing) return;
    const state = TextInput.State as typeof TextInput.State & { currentlyFocusedField?: () => unknown };
    const typing = !!(state.currentlyFocusedInput?.() ?? state.currentlyFocusedField?.());
    const timer = setTimeout(() => amountInput.current?.focus(), typing ? 0 : opening.current ? 560 : 260);
    return () => clearTimeout(timer);
  }, [step, existing]);
  const retry = !!existing && (retryAtOpen || !busy);
  const useSlide = !retry && !editing && needsArea;
  const haptic = useKitHaptics();
  const presets = pickupPresets(editableBalance, minimum, fee);

  async function send() {
    if (running.current || !canSend || amount == null) return;
    Keyboard.dismiss();
    running.current = true;
    setBusy(true);
    setError("");
    let draft = existing;
    try {
      if (requirePayout && !await confirmOnDevice("تأكيد إرسال طلب القبض")) {
        setError("أُلغي التحقق.");
        return;
      }
      if (!draft) {
        const current = await loadWallet();
        if (!current || (!editing && !current.settings?.enabled)) throw Error("طلب القبض غير متاح حالياً.");
        const currentFee = editing && area === editing.area_id ? editing.fee ?? 0 : current.settings.fee ?? 0;
        if (currentFee !== fee) {
          setFee(currentFee);
          onReview(current);
          setError("تغيّرت أجرة التوصيل. راجعي الصافي ثم أكّدي المبلغ.");
          return;
        }
        draft = { id: editing?.id ?? randomUUID(), amount, area: needsArea ? area : undefined, fee,
          recipient: modern ? { name: name.trim(), phone: localPhone(phone), note: note.trim() } : undefined,
          edit: editing ? { operation: randomUUID(), revision: editing.revision ?? 0, heldAmount: editing.amount } : undefined };
        await vault.set(storageKey, draft);
        onPending(draft);
      }
      const next = draft.recipient ? await submitPickup(draft) : await askForWithdrawal(draft.id, draft.amount, draft.area, draft.fee);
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
      setBusy(false);
    }
  }

  const steps = needsArea && !retry ? ["بيانات التسليم", "المبلغ", "التأكيد"] : retry ? ["التأكيد"] : ["المبلغ", "التأكيد"];
  const stepIndex = Math.max(0, steps.indexOf(step === "delivery" ? "بيانات التسليم" : step === "amount" ? "المبلغ" : "التأكيد"));
  const remaining = statement.balance + (editing?.amount ?? 0) - (amount ?? 0);
  const requestClose = useCallback(() => { if (!busy) { exit.current = "close"; setVisible(false); } }, [busy]);
  // The app header's back arrow closes the composer the same way its own close does (and is refused while sending).
  useEffect(() => { registerClose?.(requestClose); return () => registerClose?.(null); }, [registerClose, requestClose]);
  const exited = useCallback(() => {
    if (exit.current === "done" && finished.current) done(finished.current.next, finished.current.item);
    else close();
  }, [close, done]);
  const hero = <View style={styles.hero}>
    {success ? <View style={styles.successRow}><SuccessCheck size={34} ink={palette.onHero} /><Txt kind="heading" tone="onHero">أُرسل طلب القبض</Txt></View>
      : <Txt kind="caption" tone="onHero" style={styles.heroCaption}>{retry ? "طلب سابق بانتظار التحقق" : "رصيدك بعد الطلب"}</Txt>}
    <PumpCounter value={Math.max(0, remaining)} hidden={hidden} color={palette.onHero} size={44} still={!!existing} />
    <View style={styles.heroChips}>
      <HeroChip label="المبلغ" value={amount == null ? "—" : money(amount)} />
      <HeroChip label="الأجرة" value={money(fee)} />
      <HeroChip label="الصافي" value={amount == null ? "—" : money(netPickup(amount, fee))} strong />
    </View>
  </View>;
  const front = frontFace ?? <LinearGradient colors={[palette.heroFrom, palette.heroTo]} style={styles.front}>
    <Txt kind="small" tone="onHero">رصيدك المتاح</Txt>
    <PumpCounter value={statement.balance} hidden={hidden} color={palette.onHero} size={38} />
  </LinearGradient>;
  const doneNote = <Txt kind="small" tone="brand" accessibilityLiveRegion="polite" style={styles.doneNote}>حُجز المبلغ من رصيدك. نعرض لك الإيصال الآن…</Txt>;
  // The slide floats over the confirm step (no footer bar of its own) and stays to draw its check when the request is sent.
  const floatSlide = step === "confirm" && useSlide;
  const footer = floatSlide ? <>
      <SlideToConfirm label="اسحبي لإرسال الطلب" accessibilityLabel="إرسال طلب القبض" accessibilityHint="اسحبي الزر إلى اليسار أو انقري مرتين للإرسال"
        disabled={!canSend} busy={busy} done={success} onConfirm={() => void send()} onHaptic={haptic}
        testID="pickup-slide" thumbTestID="pickup-slide-thumb" style={shadow.raised} />
      {success && doneNote}
    </>
    : success ? doneNote
    : step === "delivery" ? <Button title="متابعة إلى المبلغ" disabled={!place || !recipientValid} onPress={() => {
      // The keyboard stays as it is: the amount field takes the focus on arrival.
      setError(""); setPicker(null); setStep("amount");
    }} />
    : step === "amount" ? <Button title="مراجعة وتأكيد" disabled={amount == null} onPress={() => { Keyboard.dismiss(); setError(""); setStep("confirm"); }} />
    : <Button send title={retry ? "التحقق من الطلب السابق" : editing ? "حفظ تعديل طلب القبض" : "إرسال طلب القبض"} loading={busy}
      disabled={!canSend} onPress={() => void send()} />;
  const quick = <View style={styles.quick}>
    {presets.map((preset) => <Chip key={preset.share} title={preset.label} active={value === String(preset.amount)} disabled={busy || !!existing}
      onPress={() => setValue(String(preset.amount))} />)}
    <Chip title="كامل المتاح" active={value === String(editableBalance)} disabled={busy || !!existing} onPress={() => setValue(String(editableBalance))} />
  </View>;
  return (
    <ComposerFrame visible={visible} origin={origin ?? null} onExited={exited} onClose={requestClose} busy={busy || success}
      title={retry ? "التحقق من طلب القبض" : editing ? "تعديل طلب القبض" : "طلب قبض جديد"} hero={hero} steps={steps} step={stepIndex} front={front} footer={footer}
      handle={composer} strip={{ ...composerStrip(step, { remaining, net: amount == null ? null : netPickup(amount, fee), fee }), hidden }}
      heroAway={step === "amount" && !success} floatFooter={floatSlide}
      accessory={step === "amount" && !success ? quick : undefined}>
      {step === "delivery" && <>
        {modern && <Field label="اسم المستلم" error={name.length > 0 && name.trim().length < 2 ? "اكتبي اسم المستلم بحرفين على الأقل." : undefined}
          value={name} onChangeText={setName} maxLength={100} autoComplete="name" inputRef={nameInput}
          returnKeyType="next" submitBehavior="submit"
          onSubmitEditing={() => (nextDeliveryField("name", { alternatePhone }) === "phone" ? phoneInput : noteInput).current?.focus()} />}
        <View ref={places} collapsable={false} style={styles.places}>
          {!!catalog.provinces.length && <PlaceField label="المحافظة" value={provinceName} expanded={picker === "province"}
            onPress={() => openPicker(picker === "province" ? null : "province")} />}
          <PlaceField label="منطقة التسليم" value={place?.name} expanded={picker === "region"} disabled={!!catalog.provinces.length && !province}
            onPress={() => openPicker(picker === "region" ? null : "region")} />
        </View>
        {picker === "province" && <View style={styles.choices}>
          {catalog.provinces.map((region) => <Chip key={region.id} active={province === region.id} title={region.name}
            onPress={() => {
              if (province !== region.id) setArea("");
              setProvince(region.id);
              setSearch("");
              setPicker("region");
            }} />)}
        </View>}
        {picker === "region" && <>
          {regions.length > 6 || search ? <Field label="البحث عن منطقة" value={search} onChangeText={setSearch} /> : null}
          <View style={styles.choices}>
            {regions.map((region) => <Chip key={region.id} title={region.name} active={region.id === area}
              onPress={() => {
                setArea(region.id);
                setProvince(region.province_id ?? "");
                setFee(editing && region.id === editing.area_id ? editing.fee ?? 0 : statement.settings?.fee ?? 0);
                setSearch("");
                setPicker(null);
                Keyboard.dismiss();
              }} />)}
          </View>
          {!regions.length && <Txt kind="small" tone="soft">لا توجد مناطق مطابقة.</Txt>}
        </>}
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
        <AmountMeter available={editableBalance} requested={typedAmount(value)} marks={presets.map((preset) => preset.amount)}
          hidden={hidden} still={!!existing} onHaptic={haptic} />
        <Field label="المبلغ بالليرة السورية" ltr value={value} onChangeText={setValue} keyboardType="decimal-pad" inputRef={amountInput}
          returnKeyType="done" submitBehavior="submit" onSubmitEditing={() => { if (amount != null) { Keyboard.dismiss(); setError(""); setStep("confirm"); } }}
          maxLength={24} editable={!existing && !busy} style={{ fontSize: Math.round(24 * textScale), fontWeight: "700", textAlign: "right" }}
          error={value.trim() && !existing && amount == null ? "راجعي الرصيد والحد الأدنى. يجب أن يغطي المبلغ أجرة التوصيل." : undefined} />
        {/* While typing, the quick picks ride on the footer above the keyboard when there is room for them there. */}
        <UndockedAccessory>{quick}</UndockedAccessory>
        {!hidden && minimum > 0 && <Txt kind="small" tone="soft">الحد الأدنى {formatMoney(minimum)} · تُخصم أجرة التوصيل من المبلغ.</Txt>}
        {/* The net stays beside the field while typing (the counter above scrolls away on a short screen). */}
        <View style={styles.net}>
          <Txt kind="small" tone="brand" style={styles.bold}>صافي ما تستلمينه</Txt>
          {amount == null ? <Txt kind="heading" tone="brand">—</Txt> : <RollingAmount value={netPickup(amount, fee)} hidden={hidden} kind="heading" />}
        </View>
        {!!statement.settings?.note && <Txt kind="small" tone="soft">{statement.settings.note}</Txt>}
      </>}
      {step === "confirm" && <>
        <Card style={styles.summary}>
          {modern && !!name.trim() && <Row label="المستلم" value={name.trim()} />}
          {modern && phoneValid && <Row label="رقم التواصل" value={formatPhone(localPhone(phone))} ltr />}
          {!!destination && <Row label="منطقة التسليم" value={destination} />}
          {modern && !!note.trim() && <Row label="ملاحظة التسليم" value={note.trim()} />}
          <View style={styles.divider} />
          <Row label="المبلغ المطلوب" value={amount == null ? "—" : money(amount)} />
          <Row label="أجرة توصيل القبض" value={money(fee)} tone="soft" />
          <View style={styles.net}>
            <Txt kind="small" tone="brand" style={styles.bold}>صافي ما تستلمينه</Txt>
            {amount == null ? <Txt kind="display" tone="brand">—</Txt> : <RollingAmount value={netPickup(amount, fee)} hidden={hidden} />}
          </View>
          {!retry && amount != null && <WrapRow label="المتاح للقبض بعد الطلب" value={money(netPickup(statement.balance + (editing?.amount ?? 0), amount))} />}
        </Card>
        {!retry && <View style={styles.edits}>
          {needsArea && <PickupAction title="تعديل بيانات التسليم" disabled={busy || success} onPress={() => setStep("delivery")} />}
          <PickupAction title="تعديل المبلغ" disabled={busy || success || !!existing} onPress={() => setStep("amount")} />
        </View>}
        <Txt kind="small" tone="soft">يُحجز المبلغ من رصيدك حتى التسليم، ويمكنك إلغاء الطلب قبل أن يبدأ الكابتن.</Txt>
      </>}
      {!!error && <Banner tone="warning" message={error} animate={false} />}
    </ComposerFrame>
  );
}

function HeroChip({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const styles = useStyles();
  return <View style={[styles.heroChip, strong && styles.heroChipStrong]}>
    <Txt kind="caption" tone="onHero" style={styles.heroChipLabel}>{label}</Txt>
    <Txt kind="small" tone="onHero" style={styles.bold} numberOfLines={1}>{value}</Txt>
  </View>;
}

const useStyles = themedStyles((color) => StyleSheet.create({
  form: { gap: space.md },
  steps: { ...rtlRow, gap: space.xs, padding: space.xs, borderRadius: radius.md, backgroundColor: color.surfaceAlt },
  step: { flex: 1, padding: space.sm, borderRadius: radius.sm },
  activeStep: { backgroundColor: color.surface },
  stepText: { fontFamily: font.bold, textAlign: "center" },
  places: { ...rtlRow, alignItems: "stretch", gap: space.sm },
  choices: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  fieldGroup: { gap: space.xs },
  placeField: { flex: 1, minWidth: 0, gap: space.xs },
  fieldBox: { ...rtlRow, minHeight: touch, gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.md,
    borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.surface },
  focused: { borderColor: color.brand, backgroundColor: color.brandSoft },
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
  heroChip: { flex: 1, minWidth: 0, alignItems: "center", paddingVertical: space.xs, paddingHorizontal: 4, borderRadius: radius.md, backgroundColor: "rgba(255,250,240,0.1)" },
  heroChipStrong: { backgroundColor: "rgba(212,170,92,0.28)" },
  heroChipLabel: { opacity: 0.8 },
  front: { flex: 1, borderRadius: radius.xl, padding: space.lg, gap: space.sm, alignItems: "flex-end", justifyContent: "center" },
  doneNote: { textAlign: "center", fontFamily: font.bold, paddingVertical: space.sm },
  quick: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  divider: { height: 1, backgroundColor: color.line, marginVertical: space.xs },
  edits: { ...rtlRow, justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" },
}));
