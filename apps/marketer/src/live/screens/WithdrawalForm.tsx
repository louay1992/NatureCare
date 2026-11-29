import React, { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { randomUUID } from "expo-crypto";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Card, Chip, Field, Row, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import { askForWithdrawal, loadWallet } from "../account";
import { ServerError } from "../api";
import type { Catalog } from "../model";
import { confirmOnDevice } from "../authProtection";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";
import { netPickup, pickupAmount, suggestedArea, type PickupPreference } from "../storefront/fulfilment";
import { SlideConfirm } from "../storefront/SlideConfirm";
import type { WalletStatement, Withdrawal } from "../storefront/walletRecords";

export type PendingPickup = { id: string; amount: number; area?: string; fee?: number };

export function WithdrawalForm({ statement, existing, catalog, preference, storageKey, hidden, close, onPending, done, onReview, requirePayout }: {
  statement: WalletStatement; existing: PendingPickup | null; requirePayout: boolean; catalog: Catalog; preference: PickupPreference; storageKey: string; hidden: boolean; close: () => void;
  onPending: (value: PendingPickup | null) => void; done: (statement: WalletStatement, item: Withdrawal | undefined) => void; onReview: (statement: WalletStatement) => void;
}) {
  const [value, setValue] = useState(existing?.amount.toString() ?? "");
  const [fee, setFee] = useState(existing?.fee ?? statement.settings?.fee ?? 0);
  const suggestion = suggestedArea(preference, catalog.areas, statement.last_area);
  const [area, setArea] = useState(existing?.area ?? suggestion?.id ?? "");
  const [province, setProvince] = useState(catalog.areas.find((place) => place.id === existing?.area)?.province_id ?? suggestion?.province_id ?? "");
  const [search, setSearch] = useState("");
  const [step, setStep] = useState<"area" | "amount">(existing || statement.settings?.fee == null ? "amount" : "area");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const needsArea = !existing && statement.settings?.fee != null;
  const amount = existing?.amount ?? pickupAmount(value, statement.balance, statement.settings?.min ?? 0, fee);
  const money = (n: number) => hidden ? "••••" : formatMoney(n);
  const areaName = catalog.areas.find((place) => place.id === area)?.name;
  const regions = catalog.areas.filter((place) => (!province || place.province_id === province) && place.name.includes(search.trim()));

  async function send() {
    if (running.current) return;
    if (amount == null || (needsArea && !area)) {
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
        if (!current?.settings?.enabled) throw Error("طلب القبض غير متاح حالياً.");
        const currentFee = current.settings.fee ?? 0;
        if (currentFee !== fee) {
          setFee(currentFee);
          onReview(current);
          setError("تغيّرت أجرة التوصيل. راجعي الصافي ثم أكّدي المبلغ.");
          return;
        }
        draft = { id: randomUUID(), amount, area: needsArea ? area : undefined, fee };
        await vault.set(storageKey, draft);
        onPending(draft);
      }
      const next = await askForWithdrawal(draft.id, draft.amount, draft.area, draft.fee);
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
    <Sheet title={existing ? "التحقق من طلب القبض" : "طلب قبض جديد"} onClose={close} busy={busy}>
      {step === "area" ? <Animated.View entering={FadeInUp.duration(190).reduceMotion(ReduceMotion.System)} style={{ gap: space.md }}>
        <Txt kind="heading">اختاري منطقة التسليم</Txt>
        <View style={{ ...rtlRow, flexWrap: "wrap", gap: space.xs }}>
          <Chip title="كل المحافظات" active={!province} onPress={() => setProvince("")} />
          {catalog.provinces.map((place) => <Chip key={place.id} active={province === place.id}
            title={place.name} onPress={() => setProvince(place.id)} />)}
        </View>
        <Field label="البحث عن منطقة" value={search} onChangeText={setSearch} />
        <View style={{ ...rtlRow, flexWrap: "wrap", gap: space.xs }}>
          {regions.map((place) => <Chip key={place.id} title={place.name} active={place.id === area}
            onPress={() => { setArea(place.id); setProvince(place.province_id ?? ""); }} />)}
        </View>
        {!regions.length && <Txt tone="soft">لا توجد مناطق مطابقة.</Txt>}
        <Button title="متابعة إلى المبلغ" disabled={!area} onPress={() => { setError(""); setStep("amount"); }} />
      </Animated.View> : <Animated.View entering={FadeInUp.duration(190).reduceMotion(ReduceMotion.System)} style={{ gap: space.md }}>
        {areaName && <Card><Row label="منطقة التسليم" value={areaName} strong /></Card>}
        <Row label="الرصيد المتاح" value={money(statement.balance)} />
        {!!statement.settings?.note && <Txt kind="small" tone="soft">{statement.settings.note}</Txt>}
        <Field label="المبلغ بالليرة السورية" ltr value={value} onChangeText={setValue} keyboardType="decimal-pad"
          maxLength={24} editable={!existing && !busy}
          error={value.trim() && !existing && amount == null ? "راجعي الرصيد والحد الأدنى. يجب أن يغطي المبلغ أجرة التوصيل." : undefined}
          hint={!hidden && statement.settings?.min ? "الحد الأدنى " + formatMoney(statement.settings.min) : undefined} />
        {!existing && <Button title="كامل المتاح" variant="ghost" small disabled={busy} onPress={() => setValue(String(statement.balance))} />}
        <Card>
          <Row label="المبلغ الكامل" value={amount == null ? "—" : money(amount)} />
          <Row label="أجرة توصيل القبض" value={money(fee)} tone="soft" />
          <Txt kind="small" tone="soft">المبلغ الذي تستلمينه</Txt>
          <Txt kind="display" tone="brand" accessibilityLiveRegion="polite">{amount == null ? "—" : money(netPickup(amount, fee))}</Txt>
          {!existing && amount != null && <Row label="المتاح بعد الحجز" value={money(netPickup(statement.balance, amount))} />}
        </Card>
        {!!error && <Banner tone="warning" message={error} />}
        {!existing && needsArea && Platform.OS !== "web" && <SlideConfirm label="اسحبي لإرسال الطلب" disabled={busy || amount == null} confirm={() => void send()} />}
        <Button send title={existing ? "التحقق من الطلب السابق" : "إرسال طلب القبض"} loading={busy}
          disabled={!existing && amount == null} onPress={() => void send()} />
        {!existing && needsArea && <Button title="تغيير منطقة التسليم" variant="ghost" disabled={busy} onPress={() => setStep("area")} />}
      </Animated.View>}
    </Sheet>
  );
}
