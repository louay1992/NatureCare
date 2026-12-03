// The sheets of «مكافآتي»: a reward before redeeming it (cost, balance after, stock, delivery, terms, the recipient for a
// product), and the journey of a reward request. Both are the app Sheet: keyboard-safe (the frame follows the keyboard
// and the focused field scrolls into view), closed by Back, the scrim or ✕. Money is masked when amounts are hidden or
// the wallet is locked. Nothing here confirms anything before the server answered.
import React from "react";
import { View } from "react-native";
import { Gift, Hourglass } from "lucide-react-native";
import { OfferTag } from "@naturecare/ui";
import { Banner, Button, Field, Row, Txt } from "../../design/kit";
import { SuccessCheck } from "../../design/SuccessCheck";
import { formatMoney, keepUnit, pointsCount } from "../../design/format";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import type { Programme, Reward, RewardRecipient } from "../programme";
import { rtlRow, Sheet } from "../storefront/controls";
import { RewardArt, RewardTag, tabular } from "../storefront/ClubParts";
import { offerBadge, rewardStages, stockLine, validRecipient } from "../storefront/club";
import { programmeDate } from "../storefront/pointsHistory";
import { claimStage } from "./RewardsTab";

type Claim = Programme["claims"][number];
const STAGES = ["pending", "preparing", "with_captain", "fulfilled"] as const;

export function RewardSheet({ offer, data, hasClub, pending, goal, busy, error, hidden, recipient, setRecipient, largeText, onClose, onRedeem, onTarget }: {
  offer: Reward; data: Programme | null | undefined; hasClub: boolean; pending: boolean; goal: boolean; busy: boolean; error: string; hidden: boolean;
  recipient: RewardRecipient; setRecipient: (change: (current: RewardRecipient) => RewardRecipient) => void; largeText: boolean;
  onClose: () => void; onRedeem: () => void; onTarget: (reward: string | null) => void;
}) {
  const c = usePalette();
  const available = data?.available ?? 0;
  const soldOut = offer.quantity <= 0;
  const isTarget = data?.preferences?.target_reward === offer.id;
  const badge = offerBadge(offer);
  return (
    <Sheet title="مكافأتك" busy={busy} onClose={onClose}
      footer={soldOut && !pending && hasClub && !goal ? (
        // Sold out: the useful action is to aim for it; the unavailable state is said once, in the banner.
        <Button title={isTarget ? "إزالة من هدفي" : "هذه مكافأتي القادمة"} loading={busy} onPress={() => onTarget(isTarget ? null : offer.id)} />
      ) : (
        <Button send loading={busy} onPress={onRedeem}
          title={pending ? "التحقق من الاستبدال السابق" : soldOut ? "نفدت الكمية" : offer.points > available ? "تحتاجين نقاطاً إضافية" : "تأكيد الاستبدال"}
          disabled={!pending && (soldOut || offer.points > available || (hasClub && offer.kind !== "cash" && !validRecipient(recipient.name, recipient.phone, recipient.address)))} />
      )}>
      <View style={{ opacity: soldOut ? 0.5 : 1 }}><RewardArt reward={offer} featured={badge === "featured" && !soldOut} /></View>
      {soldOut ? <OfferTag label="نفدت" tone="attention" accessibilityLabel="نفدت الكمية" /> : !!badge && <RewardTag badge={badge} />}
      <Txt kind="title">{offer.name}</Txt>
      {/* The subtitle would repeat the status of a sold-out or limited reward; the tag and the stock line say it. */}
      {!soldOut && badge !== "limited" && !!offer.description && <Txt kind="small" tone="soft">{offer.description}</Txt>}
      {soldOut && !pending && (
        <Banner tone="warning" animate={false} message="نفدت الكمية حالياً، فلا يمكن استبدالها الآن. اجعليها مكافأتكِ القادمة لتجديها أولاً حين تعود." />
      )}
      <Row label="النقاط المطلوبة" value={keepUnit(pointsCount(offer.points))} strong stacked={largeText} />
      {!soldOut && <Row label="رصيدكِ بعد الاستبدال" value={keepUnit(pointsCount(Math.max(0, available - offer.points)))} stacked={largeText} />}
      {badge === "limited" && !soldOut && (
        <View style={{ ...rtlRow, gap: space.xs }}>
          <Hourglass size={16} color={c.warning} strokeWidth={1.8} aria-hidden />
          <Txt kind="small" tone="warning" style={[tabular, { fontFamily: "ArabicBold" }]}>{keepUnit(stockLine(offer.quantity))}</Txt>
        </View>
      )}
      {offer.kind === "cash" && <Row label="المبلغ المضاف للمحفظة" value={hidden ? "••••" : formatMoney(offer.cash)} />}
      <Txt kind="small">{offer.delivery_method || (offer.kind === "cash" ? "إضافة فورية إلى المحفظة بعد التأكيد" : "تنسيق الاستلام مع الإدارة")}</Txt>
      {!!offer.terms && <Txt kind="small" tone="soft">{offer.terms}</Txt>}
      {/* Nothing to deliver while it is sold out: no recipient form. */}
      {hasClub && offer.kind !== "cash" && !soldOut && (
        <>
          <Field label="اسم مستلمة الجائزة" value={recipient.name} maxLength={120} onChangeText={(v) => setRecipient((r) => ({ ...r, name: v }))} />
          <Field label="رقم التواصل" value={recipient.phone} maxLength={16} keyboardType="phone-pad" ltr
            onChangeText={(v) => setRecipient((r) => ({ ...r, phone: v.replace(/[\s()-]/g, "") }))} />
          <Field label="عنوان استلام الجائزة" value={recipient.address} maxLength={500} multiline onChangeText={(v) => setRecipient((r) => ({ ...r, address: v }))} />
        </>
      )}
      {!!error && <Banner tone="warning" message={error} />}
      {hasClub && !goal && !soldOut && (
        <Button title={isTarget ? "إزالة من هدفي" : "هذه مكافأتي القادمة"} variant="secondary" loading={busy} onPress={() => onTarget(isTarget ? null : offer.id)} />
      )}
      <Txt kind="caption" tone="soft">اختيار هدف لا يحجز نقاطاً أو مخزوناً. تُحجز النقاط عند الاستبدال؛ إعادتها عند الإلغاء تخضع لصلاحية دفعاتها.</Txt>
    </Sheet>
  );
}

/** The journey of one reward request: its stage on the numbered steps (with the time each was reached, when known), the
 * points, the date, the recipient, the admin's note and the reference to quote. */
export function ClaimSheet({ claim, onClose }: { claim: Claim; onClose: () => void }) {
  const c = usePalette();
  const stage = claim.stage ?? claim.state;
  const reached = STAGES.indexOf(stage as (typeof STAGES)[number]);
  const when = (step: string) => claim.events?.filter((e) => e.stage === step).at(-1)?.at;
  return (
    <Sheet title={`رحلة جائزتك${claim.request_no ? ` #${claim.request_no}` : ""}`} onClose={onClose}>
      {claim.state === "fulfilled" ? <SuccessCheck size={48} /> : <Gift size={36} color={claim.state === "rejected" ? c.inkSoft : c.brand} />}
      <Txt kind="title">{claim.reward_name}</Txt>
      <Row label="الحالة" value={claimStage(claim)} strong tone={claim.state === "rejected" ? "danger" : claim.state === "fulfilled" ? "success" : "ink"} />
      {claim.state !== "rejected" && claim.kind !== "cash" && (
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
      {!!claim.address && <Txt kind="small">{claim.recipient_name} · {claim.phone}{"\n"}{claim.address}</Txt>}
      {!!claim.note && <Txt kind="small">{claim.note}</Txt>}
      <Txt kind="caption" tone="soft" selectable>مرجع الاستبدال {claim.id}</Txt>
      <Button title="تم" onPress={onClose} />
    </Sheet>
  );
}
