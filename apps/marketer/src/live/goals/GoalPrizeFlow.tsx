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
import { giftAvailable, goalDescription, livePrize, prizeDeadline, voucherAvailable, type PrizeTarget } from "./companyRewards";
import { companyPreview } from "./goalViews";
import { GoalTear } from "./GoalTear";

type Props = {
  data: Programme; target: PrizeTarget; now: number; hidden: boolean; busy: boolean;
  onClose: () => void; onSave: () => void; onOrder: (v: GoalVoucher) => void; onGift: (goal: Goal) => void;
  write: (run: () => Promise<Programme>, confirm: (next: Programme) => boolean) => Promise<boolean>;
};

export function GoalPrizeFlow({ data, target, now, hidden, busy, onClose, onSave, onOrder, onGift, write }: Props) {
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState(false);
  const { goal, voucher, gift, received } = livePrize(data, target);
  const usable = voucher ? voucherAvailable(voucher, now) : !!gift && giftAvailable(goal, now);
  const spent = voucher && voucherStatus(voucher, now) === "used";
  const amount = spent && voucher.amount != null && Number.isFinite(Number(voucher.amount))
    ? maskMoney(formatMoney(Number(voucher.amount)), hidden) : "";
  const result = spent ? (amount ? `أُضيف ${amount} إلى رصيدكِ` : "استُخدمت القسيمة") : undefined;
  if (spent && voucher && (receipt || !received)) {
    return <Sheet title="إيصال استلام الجائزة" onClose={onClose} footer={<Button title="تم" onPress={onClose} />}>
      <Txt kind="heading">{maskMoney(voucher.title, hidden)}</Txt>
      <Row label="أُضيف إلى رصيدكِ" value={amount || "—"} strong />
      {voucher.used_at && <Row label="تاريخ الاستخدام" value={damascusMoment(voucher.used_at)} />}
      <Txt selectable kind="small">رمز القسيمة {voucher.code}</Txt>
    </Sheet>;
  }
  if (!usable && !spent) {
    return <Sheet title="استلام الجائزة" onClose={onClose} footer={<Button title="تم" onPress={onClose} />}>
      <Banner tone="warning" message={error || "تغيّرت حالة الجائزة. راجعي صلاحيتها وشروط الاستحقاق."} />
    </Sheet>;
  }
  const title = maskMoney(goal?.title || voucher?.title || "أهداف الشركة", hidden);
  const progress = goal ? companyPreview(goal, voucher, now, hidden).progress ?? "" : "قسيمة هدف";
  const fixed = voucher?.kind === "fixed";
  const value = voucher ? fixed ? maskMoney(formatMoney(Number(voucher.value)), hidden) : formatQty(Number(voucher.value)) + "%"
    : goalDescription(gift?.name ?? "", hidden);
  const validity = voucher ? "صالحة حتى " + damascusMoment(voucher.expires_at) : goal ? "اطلبيها قبل " + damascusMoment(new Date(prizeDeadline(goal)).toISOString()) : "";
  const run = async (operation: () => Promise<Programme>, confirm: (next: Programme) => boolean) => {
    setError("");
    try {
      const ok = await write(operation, confirm);
      // Let the surface read the committed receipt amount and current action from the new props.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      return ok;
    } catch (e) {
      setError(maskMoney((e as Error).message, hidden));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      return false;
    }
  };
  const receive = async () => {
    if (busy || !usable) return false;
    if (received) return true;
    return run(() => receiveGoalPrize(target.goalId, voucher?.id ?? null, gift?.id ?? null),
      (next) => livePrize(next, target).received);
  };
  const usePrize = async () => {
    if (busy || !usable || !received) return false;
    // The existing sheets own the eligible order, the recipient and their explicit confirmations.
    if (gift && goal) { onGift(goal); return true; }
    if (!voucher) return false;
    if (!fixed) { onOrder(voucher); return true; }
    return run(() => redeemGoalVoucher(voucher.id), (next) => livePrize(next, target).voucher?.state === "used");
  };
  return <GoalTear title={title} progress={progress} label={fixed ? "قسيمة رصيد" : gift ? "قسيمة هدية" : "قسيمة نسبة"}
    kind={fixed ? "credit" : gift ? "gift" : "discount"} value={value} validity={validity}
    received={target.received} busy={busy} error={error} onReceive={receive}
    actionLabel={gift ? "اطلبي هديتكِ الآن" : fixed ? hidden ? "أضيفي القيمة إلى رصيدي الآن" : `إضافة ${value} إلى رصيدي الآن` : "اختاري طلباً مؤهّلاً"}
    onUse={usePrize} onClose={onClose} onSave={onSave} result={result} onReceipt={() => setReceipt(true)} />;
}

export function GoalGifts({ goals, disabled, hidden, onClaim }: {
  goals: Goal[]; disabled: boolean; hidden: boolean; onClaim: (g: Goal) => void;
}) {
  return <>{goals.map((goal) =>
    <Card key={goal.id} style={{ gap: space.sm }}>
      <Txt kind="caption" tone="brand">{maskMoney(goal.title, hidden)} · {goal.prize_received_at ? "هدية محفوظة" : "هدية هدف"}</Txt>
      <Txt kind="heading">{goalDescription(goal.prize!.name, hidden)}</Txt>
      <Txt kind="small" tone="soft">آخر مهلة للطلب {damascusMoment(new Date(prizeDeadline(goal)).toISOString())} بتوقيت دمشق</Txt>
      <Txt kind="caption" tone="soft">نراجع الشروط وتوفّر الهدية عند تأكيد طلبها.</Txt>
      <Button testID={"available-goal-prize-" + goal.id} title={goal.prize_received_at ? "اطلبي هديتكِ الآن" : "استلمي هديتكِ"} icon={Gift}
        disabled={disabled} onPress={() => onClaim(goal)} />
    </Card>
  )}</>;
}
