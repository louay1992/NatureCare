import { WheelStockPanel } from "./WheelStockPanel";
import { isWheelStock, wheelStockRows } from "./wheelStock";
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { PlacePicker } from "@naturecare/ui";
import { Banner, Button, Card, Field, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import { rpc } from "../api";
import { rewardDeliveryContext, type RewardDeliveryContext, type RewardRecipient } from "../programme";
import { SteadyWhilePressed, usePressHeld } from "../SteadyWhilePressed";
import { Sheet } from "../storefront/controls";
import { SyrianMobileField } from "../SyrianMobileField";
import { validateSyrianMobile } from "../syrianMobile";
import { programmeDate } from "../storefront/pointsHistory";
import { isSupervisorVoucher, prizeVouchersEmptyText, rewardTermsText, rewardVoucherLabels, usableReward, type RewardVoucher } from "./rewardVoucherModel";
import { SupervisorVouchers } from "./SupervisorVouchers";
export type RewardVoucherProps = { onWheelSale?: (line: { product_id: string; qty: number; profit: number }, selection: string) => void; channel?: "customer" | "personal"; selected?: string | null; onSelect?: (id: string | null) => void; disabled?: boolean; hidden?: boolean; onClaimed?: () => void };
export function RewardVouchers({ onWheelSale, channel, selected, onSelect, disabled = false, hidden = false, onClaimed }: RewardVoucherProps) {
 const [now, setNow] = useState(Date.now);
 useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
 const [rows, setRows] = useState<RewardVoucher[]>();
 const [error, setError] = useState("");
 const [attempt, setAttempt] = useState(0);
 const [claim, setClaim] = useState<RewardVoucher>();
 const money = (n: number) => hidden ? "••••" : formatMoney(n);
 // Her goal vouchers come under these: an answer, or its failure, never moves them under her finger.
 const pressHeld = usePressHeld();
 useEffect(() => {
  let live = true;
  rpc<RewardVoucher[]>("marketer_reward_vouchers").then((data) => { if (live) { setRows(data); setError(""); } }).catch(() => { if (live) setError("تعذّر تحميل قسائم الجوائز. تحققي من الاتصال وأعيدي المحاولة."); });
  return () => { live = false; };
 }, [attempt]);
 const stock = wheelStockRows(rows ?? [], channel, now);
 const ordinary = rows?.filter(v => !isWheelStock(v) && (!channel || usableReward(v, channel, now)));
 // Do not show an empty coupon message when the stock panel offers an action.
 const shown = stock.length && !ordinary?.length ? undefined : ordinary;
 return <View style={{ gap: space.sm }} testID="reward-vouchers">
  <SteadyWhilePressed held={pressHeld}>
  <Txt kind="heading">قسائمي</Txt>
  {channel && <Txt kind="caption" tone="soft">قسيمة واحدة لكل طلب. السعر والربح والتوصيل والشروط يتحقق منها النظام عند المراجعة والتأكيد.</Txt>}
  {!!selected && onSelect && !stock.some(v => selected === v.id + ":sale" || selected === v.id + ":gift") && <Button title={isSupervisorVoucher(selected) ? "إزالة قسيمة المشرفة" : "إزالة قسيمة الجائزة"} variant="ghost" small disabled={disabled} onPress={() => onSelect(null)} />}
  <SupervisorVouchers channel={channel} selected={selected} onSelect={onSelect} disabled={disabled} hidden={hidden} now={now} />
  <WheelStockPanel stock={stock} now={now} money={money} claim={setClaim} selected={selected}
    disabled={disabled} onWheelSale={onWheelSale} channel={channel} onSelect={onSelect} />
  {!!error && <Banner tone="warning" message={error} action={{ title: "إعادة المحاولة", onPress: () => setAttempt((n) => n + 1) }} />}
  {!rows && !error && <Txt kind="small" accessibilityLiveRegion="polite">جارٍ تحميل القسائم…</Txt>}
  {shown?.length === 0 && <Txt kind="small" tone="soft">{prizeVouchersEmptyText(channel)}</Txt>}
  {shown?.map((v) => {
   const active = v.state === "active" && Date.parse(v.expires_at) > now;
   return <Card key={v.id} tone={selected === v.id ? "gold" : undefined} style={{ gap: space.sm }}>
    <Txt kind="heading">{hidden ? rewardVoucherLabels[v.kind] : v.title}</Txt>
    <Txt kind="caption" tone="brand">{rewardVoucherLabels[v.kind]} · {active ? "متاحة" : v.state === "used" ? "مستخدمة" : "منتهية"}</Txt>
    <Txt kind="caption" tone="soft">{v.source==="monthly"?"من النشاط الشهري":v.source==="store"?"من متجر النقاط":"من قرص الجوائز"}</Txt>
    <Txt kind="small">{rewardTermsText(v, money)}</Txt>
    <Txt kind="caption" tone="soft">{v.terms.channels.length === 2 ? "طلب زبون أو من الرصيد · استخدام واحد" : v.terms.channels[0] === "personal" ? "من الرصيد" : "طلب زبون"} · حتى {programmeDate(v.expires_at)}</Txt>
    <Txt kind="caption" tone="soft">الحدود بالسعر الإداري دون ربحك أو التوصيل. لا يمكن استخدامها في طلب يحتوي على عروض منتجات. المرتجع بصافي المدفوع؛ لا رصيد نقدي عن الجائزة.</Txt>
    {active && channel && onSelect && <Button title={selected === v.id ? "القسيمة محددة" : "اختيار هذه القسيمة"} small variant="secondary" disabled={disabled || selected === v.id} onPress={() => onSelect(v.id)} />}
    {active && !channel && v.kind === "product_delivery" && <Button title="اطلبي استلام الجائزة" small disabled={disabled} onPress={() => setClaim(v)} />}
    {active && !channel && v.kind !== "product_delivery" && <Txt kind="small" tone="brand">اختاري هذه القسيمة من «استخدام قسيمة جائزة» داخل إنشاء الطلب.</Txt>}
    {!!v.claim_id && <Txt kind="small" tone="brand">طلب الاستلام مسجل في «استبدالاتي».</Txt>}
   </Card>;
  })}
  </SteadyWhilePressed>
  {claim && <ProductClaim voucher={claim} onClose={() => setClaim(undefined)} onDone={() => { setClaim(undefined); setAttempt((n) => n + 1); onClaimed?.(); }} />}
 </View>;
}
function ProductClaim({ voucher, onClose, onDone }: { voucher: RewardVoucher; onClose: () => void; onDone: () => void }) {
 const [recipient, setRecipient] = useState<RewardRecipient>({ name: "", phone: "", address: "", province_id: "", area_id: "", note: "" });
 const [context, setContext] = useState<RewardDeliveryContext>();
 const [error, setError] = useState("");
 const [loadError, setLoadError] = useState(false);
 const [attempt, setAttempt] = useState(0);
 const [busy, setBusy] = useState(false);
 useEffect(() => {
  let live = true;
  rewardDeliveryContext().then((c) => { if (live) { setContext(c); setLoadError(false); } }).catch(() => { if (live) setLoadError(true); });
  return () => { live = false; };
 }, [attempt]);
 const provinces = context?.provinces.filter((p) => voucher.terms.provinces?.includes(p.id)) ?? [];
 const areas = context?.areas.filter((a) => provinces.some((p) => p.id === a.province_id)) ?? [];
 const complete = recipient.name.trim().length >= 2 && recipient.address.trim().length >= 5 && validateSyrianMobile(recipient.phone).valid && areas.some((a) => a.id === recipient.area_id && a.province_id === recipient.province_id);
 async function submit() {
  if (busy) return;
  if (!complete) { setError("أكملي اسم المستلمة والموبايل الصحيح والمحافظة والمنطقة والعنوان."); return; }
  setBusy(true);setError("");
  try { await rpc("marketer_reward_product_claim", { p_voucher: voucher.id, p_recipient: { ...recipient, claim_turn: voucher.claim_turn } }); onDone(); }
  catch (e) { setError(e instanceof Error ? e.message : "تعذّر تأكيد الاستلام. أعيدي المحاولة؛ لن تنشأ جائزة ثانية."); }
  finally { setBusy(false); }
 }
 return <Sheet title="استلام منتج الجائزة" onClose={onClose} busy={busy} footer={<Button title="تأكيد طلب الاستلام المجاني" loading={busy} onPress={() => void submit()} />}>
  <Txt>{rewardTermsText(voucher, formatMoney)}</Txt>
  <Banner tone="info" message="التحصيل صفر. تتحمل الشركة تكلفة المنتج وأجرة الكابتن؛ لا يشترط طلب شراء." />
  <Field label="اسم المستلمة" value={recipient.name} maxLength={120} onChangeText={(name) => setRecipient((r) => ({ ...r, name }))} />
  <SyrianMobileField label="رقم موبايل المستلمة" value={recipient.phone} onChangeText={(phone) => setRecipient((r) => ({ ...r, phone }))} />
  {context && <PlacePicker provinces={provinces} areas={areas} province={recipient.province_id ?? ""} area={recipient.area_id ?? ""} onChange={(province_id, area_id) => setRecipient((r) => ({ ...r, province_id, area_id }))} />}
  {!context && !loadError && <Txt kind="small">جارٍ تحميل مناطق التغطية…</Txt>}
  {loadError && <Banner tone="warning" message="تعذّر تحميل مناطق الجائزة." action={{ title: "إعادة المحاولة", onPress: () => setAttempt((n) => n + 1) }} />}
  {context && !areas.length && <Banner tone="warning" message="لا توجد منطقة توصيل متاحة ضمن تغطية الجائزة حالياً؛ راجعي الإدارة." />}
  <Field label="عنوان الاستلام" multiline maxLength={500} value={recipient.address} onChangeText={(address) => setRecipient((r) => ({ ...r, address }))} />
  <Field label="ملاحظة (اختياري)" multiline maxLength={500} value={recipient.note ?? ""} onChangeText={(note) => setRecipient((r) => ({ ...r, note }))} />
  {!!error && <Banner tone="warning" message={error} />}
 </Sheet>;
}
