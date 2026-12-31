import React, { useState } from "react";
import { Gift } from "lucide-react-native";
import { Banner, Button, Card, Row, Txt } from "../../design/kit";
import { formatMoney, formatQty } from "../../design/format";
import { space } from "../../design/tokens";
import { receiveGoalPrize, redeemGoalVoucher, type Goal, type GoalVoucher, type Programme } from "../programme";
import { maskMoney } from "../storefront/club";
import { Sheet } from "../storefront/controls";
import { voucherStatus } from "../storefront/vouchers";
import { damascusMoment } from "./challenge";
import { giftAvailable, giftUnavailableReason, goalDescription, livePrize, prizeDeadline, voucherAvailable, type PrizeTarget } from "./companyRewards";
import { companyPreview } from "./goalViews";
import { GoalTear } from "./GoalTear";
import type { PrizeOutcome } from "./tear/protocol";

type Props = {
  data: Programme; target: PrizeTarget; now: number; hidden: boolean; busy: boolean;
  onClose: () => void; onSave: () => void; onOrder: (v: GoalVoucher) => void; onGift: (goal: Goal) => void;
  write: (run: () => Promise<Programme>, confirm: (next: Programme) => boolean) => Promise<Programme | false>;
};

function creditedAmount(voucher: GoalVoucher | undefined, hidden: boolean) {
  return voucher?.state === "used" && voucher.amount != null && Number.isFinite(Number(voucher.amount))
    ? maskMoney(formatMoney(Number(voucher.amount)), hidden) : "";
}

export function GoalPrizeFlow({ data, target, now, hidden, busy, onClose, onSave, onOrder, onGift, write }: Props) {
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const { goal, voucher, gift, received } = livePrize(data, target);
  const usable = voucher ? voucherAvailable(voucher, now) : !!gift && giftAvailable(goal, now);
  const spent = voucher && voucherStatus(voucher, now) === "used";
  const amount = creditedAmount(voucher, hidden);
  if (spent && voucher && (receipt || !redeeming)) {
    return <Sheet title="إيصال استلام الجائزة" onClose={onClose} footer={<Button title="تم" onPress={onClose} />}>
      <Txt kind="heading">{maskMoney(voucher.title, hidden)}</Txt>
      <Row label="أُضيف إلى رصيدكِ" value={amount || "—"} strong />
      {voucher.used_at && <Row label="تاريخ الاستخدام" value={damascusMoment(voucher.used_at)} />}
      <Txt selectable kind="small">رمز القسيمة {voucher.code}</Txt>
    </Sheet>;
  }
  if (!usable && !spent) {
    return <Sheet title="استلام الجائزة" onClose={onClose} footer={<Button title="تم" onPress={onClose} />}>
      <Banner tone="warning" message={(gift && goal && giftUnavailableReason(goal, now)) || error || "تغيّرت حالة الجائزة. راجعي صلاحيتها وشروط الاستحقاق."} />
    </Sheet>;
  }
  const title = maskMoney(goal?.title || voucher?.title || "أهداف الشركة", hidden);
  const progress = goal ? companyPreview(goal, voucher, now, hidden).progress ?? "" : "قسيمة هدف";
  const fixed = voucher?.kind === "fixed";
  const value = voucher ? fixed ? maskMoney(formatMoney(Number(voucher.value)), hidden) : formatQty(Number(voucher.value)) + "%"
    : goalDescription(gift?.name ?? "", hidden);
  const validity = voucher ? "صالحة حتى " + damascusMoment(voucher.expires_at) : goal ? "اطلبيها قبل " + damascusMoment(new Date(prizeDeadline(goal)).toISOString()) : "";
  const run = async (
    operation: () => Promise<Programme>,
    confirm: (next: Programme) => boolean,
    redeem = false,
  ): Promise<PrizeOutcome> => {
    setError("");
    try {
      const next = await write(operation, confirm);
      if (!next) return { ok: false };
      if (!redeem) return { ok: true };
      // The confirmed operation owns the amount, regardless of when React paints the next snapshot.
      const credit = creditedAmount(livePrize(next, target).voucher, hidden);
      return { ok: true, result: credit ? `أُضيف ${credit} إلى رصيدكِ` : "استُخدمت القسيمة" };
    } catch (e) {
      const message = maskMoney((e as Error).message, hidden);
      setError(message);
      return { ok: false, error: message };
    }
  };
  const receive = async (): Promise<PrizeOutcome> => {
    if (busy || !usable) return { ok: false };
    if (received) return { ok: true };
    return run(() => receiveGoalPrize(target.goalId, voucher?.id ?? null, gift?.id ?? null),
      (next) => livePrize(next, target).received);
  };
  const usePrize = async (): Promise<PrizeOutcome> => {
    if (busy || !usable || !received) return { ok: false };
    // The existing sheets own the eligible order, the recipient and their explicit confirmations.
    if (gift && goal) { onGift(goal); return { ok: true }; }
    if (!voucher) return { ok: false };
    if (!fixed) { onOrder(voucher); return { ok: true }; }
    setRedeeming(true);
    const outcome = await run(() => redeemGoalVoucher(voucher.id), (next) => livePrize(next, target).voucher?.state === "used", true);
    if (!outcome.ok) setRedeeming(false);
    return outcome;
  };
  return <GoalTear title={title} progress={progress} label={fixed ? "قسيمة رصيد" : gift ? "قسيمة هدية" : "قسيمة نسبة"}
    kind={fixed ? "credit" : gift ? "gift" : "discount"} value={value} validity={validity}
    received={target.received} busy={busy} onReceive={receive}
    actionLabel={gift ? "اطلبي هديتكِ الآن" : fixed ? hidden ? "أضيفي القيمة إلى رصيدي الآن" : `إضافة ${value} إلى رصيدي الآن` : "اختاري طلباً مؤهّلاً"}
    onUse={usePrize} onClose={onClose} onSave={onSave} onReceipt={() => setReceipt(true)} />;
}

export function GoalGifts({ goals, now, disabled, hidden, onClaim }: {
  goals: Goal[]; now: number; disabled: boolean; hidden: boolean; onClaim: (g: Goal) => void;
}) {
  return <>{goals.map((goal) => {
    const reason = giftUnavailableReason(goal, now);
    const deadline = prizeDeadline(goal);
    return <Card key={goal.id} style={{ gap: space.sm }}>
      <Txt kind="caption" tone="brand">{maskMoney(goal.title, hidden)} · {goal.prize_received_at ? "قسيمة هدية مستلمة" : "هدية هدف"}</Txt>
      <Txt kind="heading">{goalDescription(goal.prize!.name, hidden)}</Txt>
      {Number.isFinite(deadline) && <Txt kind="small" tone="soft">آخر مهلة للطلب {damascusMoment(new Date(deadline).toISOString())} بتوقيت دمشق</Txt>}
      {reason ? <Banner tone="warning" message={reason} /> : <>
        <Txt kind="small" tone="soft">تُحجز الهدية عند تأكيد طلبها فقط، حسب التوفّر وعدد الفائزات.</Txt>
        <Button testID={"available-goal-prize-" + goal.id} title={goal.prize_received_at ? "اطلبي هديتكِ الآن" : "استلمي هديتكِ"} icon={Gift}
          disabled={disabled} onPress={() => onClaim(goal)} />
      </>}
    </Card>;
  })}</>;
}
