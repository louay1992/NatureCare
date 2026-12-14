import assert from "node:assert/strict";
import test from "node:test";
import { daysLeft, expiryPhrase, freshVoucherIds, validityLeft, goalVoucher, sortedVouchers, voucherBadges, voucherCredit, voucherDetail, voucherHeadline, voucherOrders, voucherStatus, voucherValue } from "../src/live/storefront/vouchers.ts";
import type { Goal, GoalVoucher, VoucherOrder } from "../src/live/programme.ts";

const now = Date.parse("2026-12-10T12:00:00Z"), day = 86400000;
const iso = (offset: number) => new Date(now + offset).toISOString();
const voucher = (patch: Partial<GoalVoucher> = {}): GoalVoucher => ({ id: "v", code: "NC-7A2F-19C4", goal_id: "g", title: "هدف العيد", kind: "percent",
  value: "10.00", cap: "20000.00", issued_at: iso(-2 * day), expires_at: iso(10 * day), state: "active", status: "active", ...patch });
const order = (id: string, created: number, base: number | string, order_no = 100): VoucherOrder => ({ id, order_no, created_at: iso(created), delivered_at: iso(created + 3600000), base });

test("status follows the server and the clock: active, soon in the last three days, used, expired", () => {
  assert.equal(voucherStatus(voucher(), now), "active");
  assert.equal(voucherStatus(voucher({ expires_at: iso(2 * day) }), now), "soon");
  assert.equal(voucherStatus(voucher({ expires_at: iso(-1) }), now), "expired", "expired on the device clock before the next refresh");
  assert.equal(voucherStatus(voucher({ status: "expired" }), now), "expired");
  assert.equal(voucherStatus(voucher({ state: "used", status: "used", expires_at: iso(-day) }), now), "used", "a used voucher stays used after expiry");
  assert.equal(voucherStatus(voucher({ expires_at: "invalid" }), now), "expired");
  assert.ok(Object.values(voucherBadges).every((b) => ["attention", "done", "info", "problem"].includes(b.meaning)), "the four shared meanings only");
  assert.equal(voucherBadges.used.meaning, "done", "a used voucher is done (palette green), not information");
  assert.equal(voucherStatus(voucher({ state: "cancelled", status: "cancelled" }), now), "cancelled", "a cancelled voucher is never usable");
  assert.equal(voucherStatus(voucher({ status: "cancelled" }), now), "cancelled");
  assert.equal(daysLeft(voucher({ expires_at: iso(2.5 * day) }), now), 3);
});

test("percent credit matches the server: share of the marketer price, rounded to cents, capped; fixed is its value", () => {
  assert.equal(voucherCredit(voucher(), order("a", day, "33333.33")), 3333.33);
  assert.equal(voucherCredit(voucher(), order("b", day, 500000)), 20000, "capped");
  assert.equal(voucherCredit(voucher(), null), 0);
  assert.equal(voucherCredit(voucher({ kind: "fixed", value: "5000.00", cap: null }), null), 5000);
  assert.equal(voucherCredit(voucher({ cap: null }), order("c", day, 500000)), 50000, "an admin voucher may have no cap");
});

test("only orders placed after the issue and before the expiry are offered, best value first", () => {
  const v = voucher();
  const offered = voucherOrders(v, [order("before", -3 * day, 90000), order("small", -day, 10000, 101), order("big", day, 150000, 102), order("late", 11 * day, 90000), order("empty", 0, 0)]);
  assert.deepEqual(offered.map((o) => o.id), ["big", "small"]);
  assert.deepEqual(voucherOrders(voucher({ kind: "fixed" }), [order("x", day, 1)]), [], "a fixed voucher takes no order");
  assert.deepEqual(voucherOrders(voucher({ min_order: "50000" }), [order("small", day, 10000, 101), order("big", day, 150000, 102)]).map((o) => o.id), ["big"], "below the minimum order is not offered");
});

test("labels for a voucher and for the goal that will issue one", () => {
  assert.equal(voucherValue({ kind: "fixed", value: "5000.00" }), "5,000 ل.س إلى رصيدك");
  assert.equal(voucherValue(voucher()), "10% من سعر المسوّقة على طلب، حتى 20,000 ل.س");
  assert.equal(voucherValue(null), "");
  assert.equal(voucherValue(voucher({ cap: null, min_order: "30000" })), "10% من سعر المسوّقة على طلب، لطلب من 30,000 ل.س");
  assert.equal(voucherDetail(voucher({ cap: null })), "على طلب مسلَّم واحد");
  assert.deepEqual([voucherHeadline(voucher()), voucherDetail(voucher())], ["10% من سعر المسوّقة", "على طلب مسلَّم واحد، حتى 20,000 ل.س"]);
  assert.deepEqual([voucherHeadline({ kind: "fixed", value: 5000 }), voucherDetail({ kind: "fixed" })], ["5,000 ل.س", "تُضاف إلى رصيدكِ"]);
  const goal: Goal = { id: "g", title: "هدف", reward: "x", target: 5, progress: 1, ends_at: iso(day), voucher_kind: "fixed", voucher_value: "2500.00", voucher_days: 14 };
  assert.deepEqual(goalVoucher(goal), { kind: "fixed", value: "2500.00", cap: undefined, days: 14 });
  assert.equal(goalVoucher({ ...goal, voucher_kind: null }), null);
});

test("usable vouchers come first by nearest expiry, then used, then expired", () => {
  const list = sortedVouchers({ vouchers: [
    voucher({ id: "expired", expires_at: iso(-day) }),
    voucher({ id: "used", state: "used", status: "used", used_at: iso(-day) }),
    voucher({ id: "later", expires_at: iso(9 * day) }),
    voucher({ id: "soon", expires_at: iso(day) }),
  ] }, now);
  assert.deepEqual(list.map((v) => v.id), ["soon", "later", "used", "expired"]);
  assert.deepEqual(sortedVouchers(null, now), []);
});

test("new vouchers: unseen usable ones, or the last three days before the first visit; expiry phrases count in Arabic", () => {
  const list = [voucher({ id: "seen" }), voucher({ id: "unseen" }), voucher({ id: "gone", state: "cancelled", status: "cancelled" }),
    voucher({ id: "old", issued_at: iso(-5 * day) })];
  assert.deepEqual([...freshVoucherIds(list, ["seen"], now)], ["unseen", "old"]);
  assert.deepEqual([...freshVoucherIds(list, null, now)].sort(), ["seen", "unseen"], "first visit: issued in the last three days");
  assert.deepEqual([1.5, 2, 5, 12].map((d) => expiryPhrase(voucher({ expires_at: iso(d * day) }), now)),
    ["تنتهي خلال يومين", "تنتهي خلال يومين", "تنتهي خلال 5 أيام", "تنتهي خلال 12 يوماً"]);
  assert.equal(expiryPhrase(voucher({ expires_at: iso(day / 2) }), now), "تنتهي اليوم");
  assert.equal(validityLeft(voucher({ issued_at: iso(-day), expires_at: iso(day) }), now), 0.5);
});

test("the voucher and estimate use a supervisor's recorded administration price without changing the marketer's base", () => {
  const personal = voucher({ seller_role: "supervisor" });
  assert.equal(voucherHeadline(personal), "10% من سعر الإدارة");
  assert.equal(voucherValue(personal), "10% من سعر الإدارة على طلب، حتى 20,000 ل.س");
  const terms = goalVoucher({ id: "g", title: "المبيعات", target: 4, progress: 1, ends_at: iso(day), reward: "قسيمة",
    seller_role: "supervisor", voucher_kind: "percent", voucher_value: 10 });
  assert.ok(terms);
  assert.equal(voucherHeadline(terms), "10% من سعر الإدارة");
  assert.equal(voucherHeadline(voucher()), "10% من سعر المسوّقة");
  assert.equal(voucherHeadline(voucher({ seller_role: "supervisor", kind: "fixed" })), voucherHeadline(voucher({ kind: "fixed" })));
});
