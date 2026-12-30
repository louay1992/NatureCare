import assert from "node:assert/strict";
import test from "node:test";
import type { Goal, GoalVoucher, Programme, Reward } from "../src/live/programme.ts";
import {
  companyNotice, currentCompanyGoals, giftAvailable, giftUnavailableReason, showGoalGift, goalDescription, livePrize,
  nextCompanyTick, otherVoucherOrder, prizeDeadline, tearable, voucherAvailable,
} from "../src/live/goals/companyRewards.ts";
import { companyPreview } from "../src/live/goals/goalViews.ts";

const now = Date.parse("2026-12-30T12:15:00+03:00");
const day = 86400000;
const date = (delta: number) => new Date(now + delta).toISOString();
const reward: Reward = { id: "gift", name: "هدية ورد", description: "", quantity: 1, points: 15, kind: "product", cash: 0 };
const goal: Goal = { id: "goal", title: "الورد", target: 10, progress: 10, ends_at: date(day), reward: "20000",
  prize: reward, prize_received_at: null };
const voucher: GoalVoucher = { id: "voucher", title: goal.title, code: "NC-TEST", kind: "fixed", value: 25000, goal_id: goal.id,
  state: "active", status: "active", issued_at: date(-day), expires_at: date(day), received_at: null, source: "goal" };

test("only the list drops a goal at the exact end, including when a voucher or a prize remains available", () => {
  const ended = { ...goal, id: "finished", ends_at: date(0) };
  const goals = [ended, goal, { ...goal, id: "invalid", ends_at: "invalid" }];
  assert.deepEqual(currentCompanyGoals(goals, now), [goal]);
  assert.equal(goals.length, 3);
  assert.equal(giftAvailable(ended, now), true);
  assert.equal(giftAvailable(ended, now + 14 * day), false);
  assert.equal(giftAvailable(ended, now + 14 * day - 1), true);
  assert.equal(prizeDeadline({ ...ended, prize: { ...reward, ends_at: date(4000) } }), now + 4000);
});

test("programme clock wakes at sub-minute boundaries, then moves on", () => {
  const data = { goals: [{ ...goal, ends_at: date(850) }, { ...goal, ends_at: date(2300 - 14 * day) }],
    vouchers: [{ ...voucher, expires_at: date(3100) }] } as Programme;
  assert.equal(nextCompanyTick(data, now), now + 850);
  assert.equal(nextCompanyTick(data, now + 850), now + 2300);
  assert.equal(nextCompanyTick(data, now + 2300), now + 3100);
  assert.equal(nextCompanyTick(data, now + 3100), now + 63100);
});

test("no receipt action for unavailable, already requested or ineligible gifts, or a label alone", () => {
  for (const patch of [{ prize: undefined }, { progress: 9 }, { target: 0 }, { eligible: false },
    { winner_available: false }, { starts_at: date(500) }, { claim_id: "claim" }]) {
    assert.equal(giftAvailable({ ...goal, ...patch }, now), false);
  }
  for (const patch of [{ quantity: 0 }, { kind: "cash" } as const, { eligible: false },
    { available_now: false }, { ends_at: date(0) }, { ends_at: "invalid" }]) {
    assert.equal(giftAvailable({ ...goal, prize: { ...reward, ...patch } }, now), false);
  }
  assert.match(companyNotice({ ...goal, prize: undefined }, undefined, now)!, /طريقة/);
  assert.match(companyNotice({ ...goal, prize: undefined, voucher_kind: "fixed" }, undefined, now)!, /صدورها/);
  assert.match(companyNotice({ ...goal, winner_available: false }, undefined, now)!, /اكتمل/);
  assert.equal(companyNotice(goal, voucher, now), undefined);
});

test("acknowledging a gift does not reserve a winner slot, hide its loss or allow a second request", () => {
  const saved = { ...goal, max_winners: 1, prize_received_at: date(-1000) };
  assert.equal(showGoalGift(goal, now), true);
  assert.equal(giftUnavailableReason(saved, now), undefined);
  const full = { ...saved, winner_available: false };
  assert.equal(giftAvailable(full, now), false);
  assert.equal(showGoalGift(full, now), true);
  assert.match(giftUnavailableReason(full, now)!, /اكتمل عدد/);
  assert.equal(showGoalGift({ ...full, prize_received_at: null }, now), false);
  assert.equal(showGoalGift({ ...saved, claim_id: "claim" }, now), false);
  assert.equal(showGoalGift({ ...saved, prize: null }, now), false);
  const soldOut = { ...saved, prize: { ...reward, quantity: 0 } };
  assert.equal(showGoalGift(soldOut, now), true);
  assert.match(giftUnavailableReason(soldOut, now)!, /نفدت/);
  assert.match(giftUnavailableReason({ ...saved, eligible: false }, now)!, /شروط/);
  assert.match(giftUnavailableReason(saved, now + 15 * day)!, /انتهت/);
});

test("an issued voucher and a linked store prize retain independent receipts", () => {
  const paper = { goalId: goal.id, voucherId: voucher.id, received: false };
  const gift = { goalId: goal.id, rewardId: reward.id, received: false };
  const delivered = { ...voucher, received_at: date(0) };
  const data = { goals: [goal], vouchers: [delivered] };
  assert.equal(livePrize(data, paper).received, true);
  assert.equal(livePrize(data, gift).received, false);
  assert.equal(livePrize({ ...data, goals: [] }, paper).voucher, delivered);
  assert.equal(livePrize(data, { ...paper, goalId: "other" }).voucher, undefined);
  const saved = { goals: [{ ...goal, prize_received_at: date(0) }], vouchers: [voucher] };
  assert.equal(livePrize(saved, gift).received, true);
  assert.equal(livePrize(saved, paper).received, false);
  assert.equal(livePrize(saved, { ...gift, rewardId: "replacement" }).gift, undefined);
});

test("manual and older vouchers bypass the tear, used/expired/cancelled vouchers cannot be spent", () => {
  assert.equal(tearable(voucher), true);
  assert.equal(tearable({ ...voucher, source: "manual" }), false);
  assert.equal(tearable({ ...voucher, goal_id: null }), false);
  assert.equal(tearable({ ...voucher, received_at: undefined }), false);
  assert.equal(voucherAvailable(voucher, now), true);
  assert.equal(voucherAvailable({ ...voucher, state: "used" }, now), false);
  assert.equal(voucherAvailable({ ...voucher, status: "cancelled" }, now), false);
  assert.equal(voucherAvailable(voucher, now + day), false);
});

test("only a confirmed, different order on this percentage voucher can explain a failed attempt", () => {
  const spent: GoalVoucher = { ...voucher, kind: "percent", state: "used", status: "used", order_id: "other" };
  const check = (v: GoalVoucher) => otherVoucherOrder({ vouchers: [v] }, voucher.id, "requested");
  assert.equal(check(spent), true);
  assert.equal(check({ ...spent, id: "another" }), false);
  assert.equal(check({ ...spent, state: "active" }), false);
  assert.equal(check({ ...spent, order_id: "requested" }), false);
  assert.equal(check({ ...spent, order_id: null }), false);
  assert.equal(check({ ...spent, kind: "fixed" }), false);
  assert.equal(otherVoucherOrder({}, voucher.id, "requested"), false);
  assert.equal(otherVoucherOrder({ vouchers: [spent] }, voucher.id, null), false);
});

test("the card shows actual issued terms and masks cash, including bare Arabic figures in a label", () => {
  const g: Goal = { ...goal, prize: undefined, voucher_kind: "fixed", voucher_value: 20000, seller_role: "supervisor" };
  assert.match(companyPreview(g, voucher, now, false).reward!, /25,000/);
  assert.doesNotMatch(companyPreview(g, voucher, now, true).reward!, /25,000/);
  assert.equal(goalDescription("٢٠٬٠٠٠", true), "••••");
  assert.equal(goalDescription("20000", false), "20000");
  assert.equal(companyPreview(g, { ...voucher, received_at: date(0) }, now, false).state, "قسيمتكِ محفوظة");
});
