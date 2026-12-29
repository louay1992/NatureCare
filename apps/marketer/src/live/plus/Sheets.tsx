// The sheets of «مكافآتي»: a reward before redeeming it (cost, balance after or what is missing, stock, delivery, terms,
// the recipient for a product), and the journey of a reward request. Both are the app Sheet: keyboard-safe (the frame
// follows the keyboard and the focused field scrolls into view), closed by Back, the scrim or ✕. Money (and any amount in
// a reward's name) is masked when amounts are hidden or the wallet is locked. Nothing here confirms anything before the
// server answered.
import { rewardTermsText, rewardVoucherLabels } from "./rewardVoucherModel";
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View, type TextInput } from "react-native";
import { Gift, Hourglass } from "lucide-react-native";
import { OfferTag, PlacePicker } from "@naturecare/ui";
import { Banner, Button, Field, Row, Txt } from "../../design/kit";
import { SuccessCheck } from "../../design/SuccessCheck";
import { formatMoney, keepUnit, pointsCount } from "../../design/format";
import { digits } from "../model";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { rewardDeliveryContext, type Programme, type Reward, type RewardRecipient, type RewardDeliveryContext } from "../programme";
import { rtlRow, Sheet } from "../storefront/controls";
import { RewardArt, RewardTag, tabular } from "../storefront/ClubParts";
import { maskMoney, offerBadge, rewardLabel, rewardStages, stockLine } from "../storefront/club";
import { programmeDate } from "../storefront/pointsHistory";
import { claimStage } from "./RewardsTab";

type Claim = Programme["claims"][number];
const STAGES = ["pending", "preparing", "with_captain", "fulfilled"] as const;

/** Her number as the server reads it: Arabic-Indic and Eastern Arabic-Indic digits as Latin ones, without spaces,
 * brackets or dashes, so the same number passes whatever keyboard wrote it (review NC355-124). */
export const recipientPhone = (text: string) => digits(text).replace(/[\s()-]/g, "");

/** What is missing in the recipient form, field by field, in the order of the form (the same rules as validRecipient). */
export function recipientProblems(r: RewardRecipient) {
  const name = r.name.trim(), address = r.address.trim();
  return {
    name: name.length < 2 || name.length > 120 ? "اكتبي اسم مستلمة الجائزة (حرفان على الأقل)." : "",
    phone: /^\+?[0-9]{8,15}$/.test(recipientPhone(r.phone)) ? "" : "اكتبي رقماً من 8 إلى 15 خانة، مثل 0933123456.",
    address: address.length < 5 || address.length > 500 ? "اكتبي عنواناً واضحاً للاستلام (5 أحرف على الأقل)." : "",
  };
}

/** A label/value row in the warning tone: what her balance is still missing for this reward. */
function MissingRow({ points }: { points: number }) {
  const c = usePalette();
  return (
    <View accessible accessibilityLabel={`ينقصكِ ${pointsCount(points)} لهذه المكافأة`}
      style={{ ...rtlRow, gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: 12, borderCurve: "continuous", backgroundColor: c.warningSoft }}>
      <Hourglass size={16} color={c.warning} strokeWidth={1.8} aria-hidden />
      <Txt kind="small" tone="warning" style={{ flex: 1 }}>ينقصكِ</Txt>
      <Txt kind="small" tone="warning" style={[tabular, { fontFamily: "ArabicBold" }]}>{keepUnit(pointsCount(points))}</Txt>
    </View>
  );
}

export function RewardSheet({ offer, data, hasClub, pending, retry, goal, busy, redeeming, targeting, error, hidden, recipient, setRecipient, largeText, onClose, onRedeem, onTarget,
  deliveryContext = rewardDeliveryContext, canTarget = true }: {
  /** Only her available points and her target are read (a supervisor passes her own points, without a target). */
  offer: Reward; data: (Pick<Programme, "available"> & { preferences?: Programme["preferences"] }) | null | undefined; hasClub: boolean; pending: boolean; retry?: boolean; goal: boolean; busy: boolean; error: string; hidden: boolean;
  /** Which action runs: only its button spins; the other waits disabled (busy alone holds the sheet open). */
  redeeming: boolean; targeting: boolean;
  recipient: RewardRecipient; setRecipient: (change: (current: RewardRecipient) => RewardRecipient) => void; largeText: boolean;
  onClose: () => void; onRedeem: () => void; onTarget: (reward: string | null) => void;
  /** Where a product reward can be delivered; a supervisor reads her own list (supervisor_reward_delivery_context). */
  deliveryContext?: () => Promise<RewardDeliveryContext>;
  /** «هذه مكافأتي القادمة» is a preference of the marketer club; false hides it. */
  canTarget?: boolean;
}) {
  const c = usePalette();
  // An unknown balance stays unknown: no «0 نقطة», no affordability claimed either way.
  const available = data ? data.available : null;
  const soldOut = offer.quantity <= 0;
  const isTarget = data?.preferences?.target_reward === offer.id;
  const badge = offerBadge(offer);
  const name = rewardLabel(offer.name, offer.kind, hidden);
  const missing = goal ? 0 : available == null ? null : Math.max(0, offer.points - available);
  const needsRecipient = hasClub && !["cash","voucher"].includes(offer.kind) && !soldOut;
  const problems = recipientProblems(recipient);
  const needsRoute = needsRecipient && offer.kind === "product";
  const [delivery, setDelivery] = useState<RewardDeliveryContext>();
  const [deliveryError, setDeliveryError] = useState("");
  const [deliveryTurn, setDeliveryTurn] = useState(0);
  useEffect(() => {
    if (!needsRoute) return;
    let live = true;
    deliveryContext().then((data) => { if (live) { setDelivery(data); setDeliveryError(""); } })
      .catch(() => { if (live) setDeliveryError("تعذّر تحميل مناطق توصيل الجوائز. أعيدي المحاولة."); });
    return () => { live = false; };
  }, [needsRoute, deliveryTurn, deliveryContext]);
  const routed = !needsRoute || !!delivery?.areas.some((a) => a.id === recipient.area_id && a.province_id === recipient.province_id);
  const incomplete = needsRecipient && (!!(problems.name || problems.phone || problems.address) || !routed);
  // The form says what is missing once she tried to confirm; then each line clears as she fixes it.
  const [tried, setTried] = useState(false);
  type Input = React.ComponentRef<typeof TextInput>;
  const nameRef = useRef<Input>(null), phoneRef = useRef<Input>(null), addressRef = useRef<Input>(null);
  const placeRef = useRef<import("@naturecare/ui").PlacePickerHandle>(null);
  const completeForm = () => {
    setTried(true);
    const first = problems.name ? nameRef : problems.phone ? phoneRef : problems.address ? addressRef : null;
    if (first) first.current?.focus();
    else if (!routed) placeRef.current?.open();
  };
  let action: React.ReactNode;
  if (soldOut && !pending && hasClub && !goal && canTarget) {
    // Sold out: the useful action is to aim for it; the unavailable state is said once, in the banner.
    action = <Button title={isTarget ? "إزالة من هدفي" : "هذه مكافأتي القادمة"} loading={targeting} disabled={redeeming} onPress={() => onTarget(isTarget ? null : offer.id)} />;
  } else if (pending) {
    action = <Button send title={retry ? "تأكيد إعادة إرسال الاستبدال" : "التحقق من الاستبدال السابق"} loading={redeeming} disabled={targeting} onPress={onRedeem} />;
  } else if (soldOut) {
    action = <Button send title="نفدت الكمية" disabled onPress={() => {}} />;
  } else if (missing == null) {
    action = <Button send title="تعذّر التحقق من رصيدكِ" disabled onPress={() => {}} />;
  } else if (missing > 0) {
    action = <Button send title="تحتاجين نقاطاً إضافية" disabled onPress={() => {}} />;
  } else if (incomplete) {
    // Never a silent disabled button: it says what is missing and takes her to the first field to complete.
    action = <Button send title="أكملي بيانات الاستلام" onPress={completeForm} />;
  } else if (goal) {
    action = <Button send title="تأكيد طلب الجائزة" loading={redeeming} disabled={targeting} onPress={onRedeem} />;
  } else {
    action = <Button send title="تأكيد الاستبدال" loading={redeeming} disabled={targeting} onPress={onRedeem} />;
  }
  return (
    <Sheet title={goal ? "طلب جائزة الهدف" : "مكافأتكِ"} busy={busy} onClose={onClose} footer={action}>
      <View style={{ opacity: soldOut ? 0.5 : 1 }}><RewardArt reward={offer} label={name} featured={badge === "featured" && !soldOut} /></View>
      {soldOut ? <OfferTag label="نفدت" tone="attention" accessibilityLabel="نفدت الكمية" /> : !!badge && <RewardTag badge={badge} />}
      <Txt kind="title">{name}</Txt>
      {/* The subtitle would repeat the status of a sold-out or limited reward; the tag and the stock line say it. */}
      {!soldOut && badge !== "limited" && !!offer.description && <Txt kind="small" tone="soft">{maskMoney(offer.description, hidden)}</Txt>}
      {soldOut && !pending && (
        <Banner tone="warning" animate={false} message="نفدت الكمية حالياً، فلا يمكن استبدالها الآن. اجعليها مكافأتكِ القادمة لتجديها أولاً حين تعود." />
      )}
      {goal ? <Txt kind="small" tone="brand">لا تُخصم نقاط عند طلب جائزة الهدف. يمكنكِ متابعة الطلب في «جوائز الأهداف».</Txt> : <Row label="النقاط المطلوبة" value={keepUnit(pointsCount(offer.points))} strong stacked={largeText} />}
      {!goal && !soldOut && missing === 0 && available != null && (
        <Row label="رصيدكِ بعد الاستبدال" value={keepUnit(pointsCount(available - offer.points))} stacked={largeText} />
      )}
      {!soldOut && !!missing && <MissingRow points={missing} />}
      {badge === "limited" && !soldOut && (
        <View style={{ ...rtlRow, gap: space.xs }}>
          <Hourglass size={16} color={c.warning} strokeWidth={1.8} aria-hidden />
          <Txt kind="small" tone="warning" style={[tabular, { fontFamily: "ArabicBold" }]}>{keepUnit(stockLine(offer.quantity))}</Txt>
        </View>
      )}
      {offer.kind === "voucher" && offer.voucher_kind && offer.voucher_terms && <View style={{gap:8}}><Txt kind="heading">{rewardVoucherLabels[offer.voucher_kind]}</Txt><Txt kind="small">{rewardTermsText({id:offer.id,title:offer.name,kind:offer.voucher_kind,value:offer.voucher_value??0,terms:offer.voucher_terms,issued_at:"",expires_at:"",state:"active"},n=>hidden?"••••":formatMoney(n))}</Txt><Txt kind="caption">صلاحية الاستخدام {offer.voucher_terms.valid_days} يوم من إصدار القسيمة.</Txt></View>}
      {offer.kind === "cash" && <Row label="المبلغ المضاف لمحفظتكِ" value={maskMoney(formatMoney(offer.cash), hidden)} />}
      <Txt kind="small">{maskMoney((offer.kind === "voucher" ? goal ? "تصدر القسيمة بعد اعتماد طلب الجائزة" : "تصدر القسيمة بعد اعتماد استبدال النقاط" : offer.delivery_method) || (offer.kind === "cash" ? "إضافة فورية إلى محفظتكِ بعد التأكيد" : "تنسيق الاستلام مع الإدارة"), hidden)}</Txt>
      {!!offer.terms && <Txt kind="small" tone="soft">{maskMoney(offer.terms, hidden)}</Txt>}
      {/* Nothing to deliver while it is sold out: no recipient form. */}
      {needsRecipient && !pending && (
        <>
          <Field label="اسم مستلمة الجائزة" value={recipient.name} maxLength={120} inputRef={nameRef} error={tried ? problems.name : ""}
            onChangeText={(v) => setRecipient((r) => ({ ...r, name: v }))} />
          <Field label="رقم التواصل" value={recipient.phone} maxLength={16} keyboardType="phone-pad" ltr inputRef={phoneRef} error={tried ? problems.phone : ""}
            onChangeText={(v) => setRecipient((r) => ({ ...r, phone: recipientPhone(v) }))} />
          {needsRoute && delivery && <PlacePicker ref={placeRef} provinces={delivery.provinces} areas={delivery.areas}
            province={recipient.province_id ?? ""} area={recipient.area_id ?? ""}
            provinceError={tried && !recipient.province_id ? "اختاري المحافظة" : undefined}
            areaError={tried && !routed ? "اختاري منطقة توصيل متاحة" : undefined}
            onChange={(province_id, area_id) => setRecipient((r) => ({ ...r, province_id, area_id }))} />}
          {needsRoute && !delivery && !deliveryError && <Txt kind="small" tone="soft">جارٍ تحميل مناطق التوصيل…</Txt>}
          {!!deliveryError && <><Banner tone="warning" message={deliveryError} /><Button title="إعادة تحميل المناطق" variant="secondary" onPress={() => setDeliveryTurn((n) => n + 1)} /></>}
          <Field label="عنوان استلام الجائزة" value={recipient.address} maxLength={500} multiline inputRef={addressRef} error={tried ? problems.address : ""}
            onChangeText={(v) => setRecipient((r) => ({ ...r, address: v }))} />
          {needsRoute && <>
            <Field label="ملاحظة الطلب (اختياري)" value={recipient.note ?? ""} maxLength={500} multiline
              onChangeText={(note) => setRecipient((r) => ({ ...r, note }))} />
            <Banner tone="info" animate={false} message="تصلكِ الجائزة دون تحصيل نقدي. تتحمّل NatureCare أجرة التوصيل، ويُسند الطلب تلقائياً لكابتن المنطقة." />
          </>}
        </>
      )}
      {pending && !retry && <Txt kind="small" tone="soft">لم يصلنا ردّ على استبدالكِ الأخير. التحقق يسأل عن العملية نفسها بمعرّفها، فلا تُخصم النقاط مرتين.</Txt>}
      {!!error && <Banner tone="warning" message={error} />}
      {hasClub && !goal && !soldOut && canTarget && (
        <Button title={isTarget ? "إزالة من هدفي" : "هذه مكافأتي القادمة"} variant="secondary" loading={targeting} disabled={redeeming} onPress={() => onTarget(isTarget ? null : offer.id)} />
      )}
      <Txt kind="caption" tone="soft">{canTarget ? "اختيار هدف لا يحجز نقاطاً أو مخزوناً. " : ""}تُحجز النقاط عند الاستبدال؛ إعادتها عند الإلغاء تخضع لصلاحية دفعاتها.</Txt>
    </Sheet>
  );
}

/** The journey of one reward request: its name with its icon, the numbered steps (with the time each was reached, when
 * known), the points, the date, the recipient, the admin's note and the reference to quote (its request number). */
export function ClaimSheet({ claim, hidden, onClose }: { claim: Claim; hidden: boolean; onClose: () => void }) {
  const c = usePalette();
  const stage = claim.stage ?? claim.state;
  const reached = STAGES.indexOf(stage as (typeof STAGES)[number]);
  const when = (step: string) => claim.events?.filter((e) => e.stage === step).at(-1)?.at;
  const tone = claim.state === "rejected" ? "danger" : claim.state === "fulfilled" ? "success" : "brand";
  const showSteps = claim.state !== "rejected" && !["cash","voucher"].includes(claim.kind??"");
  return (
    <Sheet title={`رحلة جائزتكِ${claim.request_no ? ` #${claim.request_no}` : ""}`} onClose={onClose}>
      <View style={{ ...rtlRow, gap: space.md }}>
        <View style={[styles.icon, { backgroundColor: claim.state === "rejected" ? c.surfaceAlt : c.brandSoft }]}>
          {claim.state === "fulfilled" ? <SuccessCheck size={30} /> : <Gift size={22} color={claim.state === "rejected" ? c.inkSoft : c.brand} aria-hidden />}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt kind="heading" numberOfLines={2}>{rewardLabel(claim.reward_name, claim.kind, hidden)}</Txt>
          {/* The stage in words; the numbered steps below show where it stands (not repeated at heading size). */}
          <Txt kind="small" tone={tone} style={{ fontFamily: "ArabicBold" }}>{claimStage(claim)}</Txt>
        </View>
      </View>
      {showSteps && (
        <View accessibilityRole="list" style={{ gap: 0 }}>
          {STAGES.map((step, index) => {
            const done = index <= reached;
            const at = when(step);
            return (
              <View key={step} accessible accessibilityLabel={`${index + 1}. ${rewardStages[step]}${done ? "، تمّت" : ""}${at ? `، ${programmeDate(at)}` : ""}`}
                style={{ ...rtlRow, gap: space.md, alignItems: "stretch" }}>
                {/* The step's number on the rail; the rail runs to the next step whatever the height of the text. */}
                <View style={{ alignItems: "center", width: 22 }}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center",
                    backgroundColor: done ? c.brand : c.surface, borderWidth: done ? 0 : 1.5, borderColor: c.lineStrong }}>
                    <Txt kind="caption" style={[tabular, { fontFamily: "ArabicBold", fontSize: 11, lineHeight: 16, color: done ? c.onBrand : c.inkSoft, textAlign: "center" }]}>{index + 1}</Txt>
                  </View>
                  {index < STAGES.length - 1 && <View style={{ width: 2, flex: 1, minHeight: 14, backgroundColor: index < reached ? c.brand : c.line }} />}
                </View>
                <View style={{ flex: 1, minWidth: 0, paddingTop: 1, paddingBottom: index < STAGES.length - 1 ? space.sm : 0 }}>
                  <Txt kind="small" tone={done ? "ink" : "soft"} style={done ? { fontFamily: "ArabicBold" } : undefined}>{rewardStages[step]}</Txt>
                  {!!at && <Txt kind="caption" tone="soft" style={tabular}>{programmeDate(at)}</Txt>}
                </View>
              </View>
            );
          })}
        </View>
      )}
      <Row label="النقاط" value={claim.cost ? keepUnit(pointsCount(claim.cost)) : "دون خصم نقاط"} />
      <Row label="تاريخ الطلب" value={programmeDate(claim.created_at)} />
      {!!claim.address && <Txt kind="small" selectable>{claim.recipient_name} · {claim.phone}{"\n"}{claim.address}</Txt>}
      {!!claim.province && <Row label="وجهة الاستلام" value={[claim.province, claim.area].filter(Boolean).join(" · ")} />}
      {!!claim.recipient_note && <Txt kind="small">ملاحظة الطلب: {claim.recipient_note}</Txt>}
      {!!claim.note && <Txt kind="small">{maskMoney(claim.note, hidden)}</Txt>}
      <Txt kind="caption" tone="soft" selectable>مرجع الاستبدال {claim.request_no ? `#${claim.request_no}` : claim.id}</Txt>
      <Button title="تم" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  icon: { width: 48, height: 48, borderRadius: 14, borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
});
