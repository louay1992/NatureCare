import React, { useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, View } from "react-native";
import { ChevronDown } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { Banner, Button, Card, Chip, Field, Row, Txt } from "../../design/kit";
import { formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { RollingAmount } from "../../design/RollingAmount";
import { themedStyles, usePalette, useTextScale } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { askForWithdrawal, loadWallet } from "../account";
import { ServerError } from "../api";
import { localPhone, type Catalog } from "../model";
import { confirmOnDevice } from "../authProtection";
import { submitPickup, type PickupSubmission } from "../pickupApi";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";
import { netPickup, pickupAmount, suggestedArea, type PickupPreference } from "../storefront/fulfilment";
import { SlideConfirm } from "../storefront/SlideConfirm";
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

export function WithdrawalForm({ statement, existing, catalog, preference, storageKey, hidden, close, onPending, done, onReview, requirePayout, editing }: {
  editing?: Withdrawal; statement: WalletStatement; existing: PendingPickup | null; requirePayout: boolean; catalog: Catalog; preference: PickupPreference; storageKey: string; hidden: boolean; close: () => void;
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
  const [step, setStep] = useState<"delivery" | "amount">(existing || statement.settings?.fee == null ? "amount" : "delivery");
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
  const retry = !!existing && (retryAtOpen || !busy);
  const useSlide = !retry && !editing && needsArea;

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
      done(next, next.withdrawals.find(({ id }) => id === draft?.id));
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

  return (
    <Sheet expanded title={retry ? "التحقق من طلب القبض" : editing ? "تعديل طلب القبض" : "طلب قبض جديد"} onClose={close} busy={busy} footer={step === "amount" ? <>
        {useSlide ? <>
          <SlideConfirm label="اسحبي لإرسال الطلب" disabled={busy || !canSend} busy={busy} confirm={() => void send()} />
          <View style={styles.confirm}>
            <PickupAction title="تأكيد بالضغط" disabled={busy || !canSend} onPress={() => void send()} />
          </View>
        </> : <Button send title={retry ? "التحقق من الطلب السابق" : editing ? "حفظ تعديل طلب القبض" : "إرسال طلب القبض"} loading={busy}
          disabled={!canSend} onPress={() => void send()} />}
      </> : undefined}>
      {needsArea && !retry && <View style={styles.steps} accessible
        accessibilityLabel={step === "delivery" ? "الخطوة الأولى، بيانات التسليم" : "الخطوة الثانية، المبلغ والتأكيد"}>
        {(["delivery", "amount"] as const).map((part) => <View key={part} style={[styles.step, step === part && styles.activeStep]}>
          <Txt kind="small" tone={step === part ? "brand" : "soft"} style={styles.stepText}>{part === "delivery" ? "بيانات التسليم" : "المبلغ والتأكيد"}</Txt>
        </View>)}
      </View>}
      {step === "delivery" ? <View style={styles.form}>
        {modern && <Field label="اسم المستلم" error={name.length > 0 && name.trim().length < 2 ? "اكتبي اسم المستلم بحرفين على الأقل." : undefined}
          value={name} onChangeText={setName} maxLength={100} autoComplete="name" />}
        <View style={styles.places}>
          {!!catalog.provinces.length && <PlaceField label="المحافظة" value={provinceName} expanded={picker === "province"}
            onPress={() => setPicker(picker === "province" ? null : "province")} />}
          <PlaceField label="منطقة التسليم" value={place?.name} expanded={picker === "region"} disabled={!!catalog.provinces.length && !province}
            onPress={() => setPicker(picker === "region" ? null : "region")} />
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
                value={phone} onChangeText={setPhone} maxLength={22} keyboardType="phone-pad" ltr autoComplete="tel" />
              {/^09[0-9]{8}$/.test(localPhone(accountPhone)) && <PickupAction title="استخدام رقم الحساب" onPress={() => { setPhone(accountPhone); setAlternatePhone(false); }} />}
            </>
            : <View style={styles.fieldGroup}>
              <Txt kind="small" tone="soft">رقم التواصل</Txt>
              <View style={styles.fieldBox}>
                <Txt kind="small" style={styles.flexText}>{isolateLtr(formatPhone(localPhone(phone)))}</Txt>
                <PickupAction title="استخدام رقم بديل" onPress={() => setAlternatePhone(true)} />
              </View>
            </View>}
          <Field label="ملاحظة التسليم" placeholder="أضيفي ملاحظة للكابتن (اختيارية)" value={note} onChangeText={setNote} maxLength={300} multiline />
        </>}
        <Button title="متابعة إلى المبلغ" disabled={!place || !recipientValid} onPress={() => {
          Keyboard.dismiss();
          setError("");
          setPicker(null);
          setStep("amount");
        }} />
      </View> : <View style={styles.form}>
        {!!destination && <View style={styles.destination}>
          <View style={styles.flexText}>
            <Txt kind="small" tone="soft">منطقة التسليم</Txt>
            <Txt kind="body" style={styles.bold}>{destination}</Txt>
          </View>
          {!retry && needsArea && <PickupAction title="تعديل" disabled={busy} onPress={() => setStep("delivery")} />}
        </View>}
        <View style={styles.places}>
          <View style={styles.balance}>
            <Txt kind="small" tone="soft">الرصيد المتاح</Txt>
            <Txt kind="small" style={styles.bold}>{money(statement.balance)}</Txt>
          </View>
          <View style={styles.balance}>
            <Txt kind="small" tone="soft">المحجوز حالياً</Txt>
            <Txt kind="small" style={styles.bold}>{money(statement.held)}</Txt>
          </View>
        </View>
        {!!statement.settings?.note && <Txt kind="small" tone="soft">{statement.settings.note}</Txt>}
        <Field label="المبلغ بالليرة السورية" ltr value={value} onChangeText={setValue} keyboardType="decimal-pad"
          maxLength={24} editable={!existing && !busy} style={{ fontSize: Math.round(24 * textScale), fontWeight: "700", textAlign: "right" }}
          error={value.trim() && !existing && amount == null ? "راجعي الرصيد والحد الأدنى. يجب أن يغطي المبلغ أجرة التوصيل." : undefined} />
        <View style={styles.amountOptions}>
          {!hidden && minimum > 0 && <Txt kind="small" tone="soft" style={styles.flexText}>الحد الأدنى {formatMoney(minimum)}</Txt>}
          {!retry && <PickupAction title="كامل المتاح" disabled={busy} onPress={() => setValue(String(editableBalance))} />}
        </View>
        <Card style={styles.summary}>
          <Row label="المبلغ المطلوب" value={amount == null ? "—" : money(amount)} />
          <Row label="أجرة توصيل القبض" value={money(fee)} tone="soft" />
          <View style={styles.net}>
            <Txt kind="small" tone="brand" style={styles.bold}>صافي ما تستلمينه</Txt>
            {amount == null ? <Txt kind="display" tone="brand">—</Txt> : <RollingAmount value={netPickup(amount, fee)} hidden={hidden} />}
          </View>
          {!retry && amount != null && <Row label="المتاح بعد الحجز" value={money(netPickup(statement.balance + (editing?.amount ?? 0), amount))} />}
        </Card>
        {!!error && <Banner tone="warning" message={error} animate={false} />}

      </View>}
    </Sheet>
  );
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
  confirm: { alignItems: "center", marginTop: -space.md },
}));
