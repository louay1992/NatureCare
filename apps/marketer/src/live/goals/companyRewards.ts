import type { Goal, GoalVoucher, Programme } from "../programme.ts";
import { goalClaimAction, maskMoney } from "../storefront/club.ts";
import { usableStatus, voucherStatus } from "../storefront/vouchers.ts";

/** Keep the full programme for claims and the wallet. Only the carousel/list has a hard end. */
export function currentCompanyGoals(goals: Goal[], now: number) {
  return goals.filter((goal) => Date.parse(goal.ends_at) > now);
}

export function prizeDeadline(goal: Goal) {
  const end = Date.parse(goal.ends_at) + 14 * 86400000;
  return goal.prize?.ends_at ? Math.min(end, Date.parse(goal.prize.ends_at)) : end;
}

/** Wake the existing minute clock earlier if a goal, prize or voucher ends between ticks. */
export function nextCompanyTick(data: Programme | null | undefined, now: number) {
  let next = now + 60000;
  const consider = (at: number) => { if (at > now && at < next) next = at; };
  for (const goal of data?.goals ?? []) {
    if (goal.starts_at) consider(Date.parse(goal.starts_at));
    consider(Date.parse(goal.ends_at));
    if (goal.prize) {
      consider(prizeDeadline(goal));
    }
  }
  for (const voucher of data?.vouchers ?? []) consider(Date.parse(voucher.expires_at));
  return next;
}

/** Do not infer the prize or its currency from a free-text label (even a bare number). */
export function goalDescription(value: string, hidden: boolean) {
  return hidden && /^[\s\d٠-٩۰-۹٬٫,.]+$/.test(value) ? "••••" : maskMoney(value, hidden);
}

export function giftAvailable(goal: Goal | undefined, now: number) {
  const reward = goal?.prize;
  return !!reward && (!goal.starts_at || Date.parse(goal.starts_at) <= now) && reward.kind !== "cash" && reward.quantity > 0 && reward.eligible !== false && reward.available_now !== false &&
    (!reward.ends_at || Date.parse(reward.ends_at) > now) && goalClaimAction(goal, now) === "claim";
}

/** A receipt records acknowledgement, not a reservation. Keep it visible when another
 * seller takes the last slot. After a successful request the claim history takes over. */
export function showGoalGift(goal: Goal, now: number) {
  return giftAvailable(goal, now) || (!!goal.prize_received_at && !!goal.prize && !goal.claim_id);
}

export function giftUnavailableReason(goal: Goal, now: number) {
  if (giftAvailable(goal, now)) return;
  if (goal.winner_available === false) return "اكتمل عدد الفائزات قبل تأكيد طلب هديتكِ.";
  if (prizeDeadline(goal) <= now) return "انتهت مهلة طلب الهدية.";
  if (goal.prize && goal.prize.quantity <= 0) return "نفدت الكمية المتاحة من هذه الهدية.";
  if (goal.eligible === false || goal.prize?.eligible === false || goal.progress < goal.target)
    return "لم تعد شروط استحقاق الهدية مكتملة.";
  return "الهدية غير متاحة للطلب حالياً.";
}

export function voucherAvailable(voucher: GoalVoucher | undefined, now: number) {
  return !!voucher && voucher.state === "active" && usableStatus(voucherStatus(voucher, now));
}

/** A missing order or an unconfirmed state is not evidence that a different order was credited. */
export function otherVoucherOrder(data: Pick<Programme, "vouchers">, id: string, order: string | null) {
  const receipt = data.vouchers?.find((v) => v.id === id);
  return !!order && receipt?.kind === "percent" && receipt.state === "used" && !!receipt.order_id && receipt.order_id !== order;
}

/** A null receipt is an explicit server capability. Older responses omit the field. */
export function tearable(voucher: GoalVoucher) {
  return !!voucher.goal_id && voucher.source !== "manual" && voucher.received_at !== undefined;
}

export type PrizeTarget =
  | { goalId: string; voucherId: string; received: boolean }
  | { goalId: string; rewardId: string; received: boolean };

/** A voucher survives the end of the goal and its removal from the 14-day list. A gift
 * instead depends on the exact reward still linked to that goal, including on resume. */
export function livePrize(data: Pick<Programme, "goals" | "vouchers">, target: PrizeTarget) {
  const goal = data.goals.find((g) => g.id === target.goalId);
  const voucher = "voucherId" in target ? data.vouchers?.find((v) =>
    v.id === target.voucherId && v.goal_id === target.goalId && tearable(v)) : undefined;
  const gift = "rewardId" in target && goal?.prize?.id === target.rewardId ? goal.prize : undefined;
  return { goal, voucher, gift, received: !!(voucher?.received_at || (gift && goal?.prize_received_at)) };
}

export function companyNotice(goal: Goal, issued: GoalVoucher | undefined, now: number) {
  if (goal.claim_id) return;
  if (goal.winner_available === false && !issued) return "اكتمل عدد المستحقّات لهذا الهدف.";
  if (!(goal.target > 0 && goal.progress >= goal.target)) return;
  if (goal.eligible === false) return "بلغتِ العدد المطلوب، وبقي شرط المساهمة الشخصية.";
  if (goal.prize?.kind === "cash" && !issued) return "تحتاج طريقة تسليم الجائزة إلى مراجعة الإدارة.";
  if (goal.prize && !giftAvailable(goal, now)) return "جائزة المتجر غير متاحة للطلب حالياً.";
  if (goal.voucher_kind && !issued) return "بلغتِ الهدف. ستظهر القسيمة هنا فور صدورها بعد التحقق من الشروط.";
  if (!issued && !goal.prize) return "أكملتِ الهدف. لم تحدّد الإدارة طريقة استلام الجائزة بعد.";
}
