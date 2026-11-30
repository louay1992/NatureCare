import React, { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Banner, Button, Card, Chip, Field, Row, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import { askForWithdrawal, loadWallet } from "../account";
import { ServerError } from "../api";
import { RollingAmount } from "../../design/RollingAmount";
import { localPhone, type Catalog } from "../model";
import { confirmOnDevice } from "../authProtection";
import { submitPickup, type PickupSubmission } from "../pickupApi";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";
import { netPickup, pickupAmount, suggestedArea, type PickupPreference } from "../storefront/fulfilment";
import { SlideConfirm } from "../storefront/SlideConfirm";
import type { WalletStatement, Withdrawal } from "../storefront/walletRecords";

export type PendingPickup = PickupSubmission;

export function WithdrawalForm({ statement, existing, catalog, preference, storageKey, hidden, close, onPending, done, onReview, requirePayout, editing }: {
  editing?: Withdrawal; statement: WalletStatement; existing: PendingPickup | null; requirePayout: boolean; catalog: Catalog; preference: PickupPreference; storageKey: string; hidden: boolean; close: () => void;
  onPending: (value: PendingPickup | null) => void; done: (statement: WalletStatement, item: Withdrawal | undefined) => void; onReview: (statement: WalletStatement) => void;
}) {
  const [value, setValue] = useState((existing?.amount ?? editing?.amount)?.toString() ?? "");
  const [fee, setFee] = useState(existing?.fee ?? editing?.fee ?? statement.settings?.fee ?? 0);
  const suggestion = suggestedArea(preference, catalog.areas, statement.last_area);
  const [area, setArea] = useState(existing?.area ?? editing?.area_id ?? suggestion?.id ?? "");
  const [province, setProvince] = useState(catalog.areas.find((place) => place.id === (existing?.area ?? editing?.area_id))?.province_id ?? suggestion?.province_id ?? "");
  const [search, setSearch] = useState("");
  const [step, setStep] = useState<"area" | "amount">(existing || statement.settings?.fee == null ? "amount" : "area");
  const modern = (statement.settings?.pickup_version ?? 0) >= 2;
  const [name, setName] = useState(existing?.recipient?.name ?? editing?.recipient_name ?? statement.recipient?.name ?? "");
  const [phone, setPhone] = useState(existing?.recipient?.phone ?? editing?.recipient_phone ?? statement.recipient?.phone ?? "");
  const [note, setNote] = useState(existing?.recipient?.note ?? editing?.recipient_note ?? "");
  const recipientValid = !modern || (name.trim().length >= 2 && name.trim().length <= 100 && /^09[0-9]{8}$/.test(localPhone(phone)) && note.length <= 300);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const needsArea = !existing && statement.settings?.fee != null;
  const editableBalance = Math.max(editing?.amount ?? 0, statement.balance + (editing?.amount ?? 0));
  const minimum = editing ? Math.min(statement.settings?.min ?? 0, editing.amount) : statement.settings?.min ?? 0;
  const amount = existing?.amount ?? pickupAmount(value, editableBalance, minimum, fee);
  const money = (n: number) => hidden ? "••••" : formatMoney(n);
  const areaName = catalog.areas.find((place) => place.id === area)?.name;
  const regions = catalog.areas.filter((place) => (!province || place.province_id === province) && place.name.includes(search.trim()));

  async function send() {
    if (running.current) return;
    if (amount == null || !recipientValid || (needsArea && !area)) {
      setError("اختاري المنطقة وأدخلي مبلغاً يغطي الأجرة وضمن رصيدك المتاح والحدّ الأدنى.");
      return;
    }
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
    <Sheet title={existing ? "التحقق من طلب القبض" : editing ? "تعديل طلب القبض" : "طلب قبض جديد"} onClose={close} busy={busy}>
      {step === "area" ? <View style={{ gap: space.md }}>
        <Txt kind="small" tone="soft">١ · المستلم والمنطقة</Txt>
        {modern && <>
          <Field label="اسم المستلم" error={name.length > 0 && name.trim().length < 2 ? "اكتبي اسم المستلم بحرفين على الأقل." : undefined} value={name} onChangeText={setName} maxLength={100} autoComplete="name" />
          <Field label="رقم التواصل" error={phone.length > 0 && !/^09[0-9]{8}$/.test(localPhone(phone)) ? "اكتبي رقم موبايل سورياً صالحاً." : undefined} value={phone} onChangeText={setPhone} maxLength={22} keyboardType="phone-pad" ltr autoComplete="tel" />
          <Field label="ملاحظة التسليم" value={note} onChangeText={setNote} maxLength={300} multiline />
        </>}
        <Txt kind="heading">اختاري منطقة التسليم</Txt>
        <View style={{ ...rtlRow, flexWrap: "wrap", gap: space.xs }}>
          <Chip title="كل المحافظات" active={!province} onPress={() => setProvince("")} />
          {catalog.provinces.map((place) => <Chip key={place.id} active={province === place.id}
            title={place.name} onPress={() => setProvince(place.id)} />)}
        </View>
        <Field label="البحث عن منطقة" value={search} onChangeText={setSearch} />
        <View style={{ ...rtlRow, flexWrap: "wrap", gap: space.xs }}>
          {regions.map((place) => <Chip key={place.id} title={place.name} active={place.id === area}
            onPress={() => { setArea(place.id); setProvince(place.province_id ?? ""); setFee(editing && place.id === editing.area_id ? editing.fee ?? 0 : statement.settings?.fee ?? 0); }} />)}
        </View>
        {!regions.length && <Txt tone="soft">لا توجد مناطق مطابقة.</Txt>}
        <Button title="متابعة إلى المبلغ" disabled={!area || !recipientValid} onPress={() => { setError(""); setStep("amount"); }} />
      </View> : <View style={{ gap: space.md }}>
        {modern && <Card>
          <Txt kind="small" tone="soft">٢ · المبلغ والتأكيد</Txt>
          <Row label="المستلم" value={name} />
          <Row label="رقم التواصل" value={phone} ltr />
          {!!note && <Txt kind="small" tone="soft">{note}</Txt>}
        </Card>}
        {areaName && <Card><Row label="منطقة التسليم" value={areaName} strong /></Card>}
        <Row label="الرصيد المتاح" value={money(statement.balance)} />
        <Row label="المحجوز" value={money(statement.held)} />
        {!!statement.settings?.note && <Txt kind="small" tone="soft">{statement.settings.note}</Txt>}
        <Field label="المبلغ بالليرة السورية" ltr value={value} onChangeText={setValue} keyboardType="decimal-pad"
          maxLength={24} editable={!existing && !busy}
          error={value.trim() && !existing && amount == null ? "راجعي الرصيد والحد الأدنى. يجب أن يغطي المبلغ أجرة التوصيل." : undefined}
          hint={!hidden && statement.settings?.min ? "الحد الأدنى " + formatMoney(statement.settings.min) : undefined} />
        {!existing && <Button title="كامل المتاح" variant="ghost" small disabled={busy} onPress={() => setValue(String(editableBalance))} />}
        <Card>
          <Row label="المبلغ الكامل" value={amount == null ? "—" : money(amount)} />
          <Row label="أجرة توصيل القبض" value={money(fee)} tone="soft" />
          <Txt kind="small" tone="soft">المبلغ الذي تستلمينه</Txt>
          {amount == null ? <Txt kind="display" tone="brand">—</Txt> : <RollingAmount value={netPickup(amount, fee)} hidden={hidden} />}
          {!existing && amount != null && <Row label="المتاح بعد الحجز" value={money(netPickup(statement.balance + (editing?.amount ?? 0), amount))} />}
        </Card>
        {!!error && <Banner tone="warning" message={error} animate={false} />}
        {!existing && needsArea && Platform.OS !== "web" && <SlideConfirm label="اسحبي لإرسال الطلب" disabled={busy || amount == null} confirm={() => void send()} />}
        <Button send title={existing ? "التحقق من الطلب السابق" : editing ? "حفظ تعديل طلب القبض" : "إرسال طلب القبض"} loading={busy}
          disabled={!existing && amount == null} onPress={() => void send()} />
        {!existing && needsArea && <Button title="تغيير منطقة التسليم" variant="ghost" disabled={busy} onPress={() => setStep("area")} />}
      </View>}
    </Sheet>
  );
}
