import { test } from "node:test";
import assert from "node:assert/strict";
import { withRewardVoucher, usableReward, rewardTermsText, type RewardVoucher } from "../src/live/plus/rewardVoucherModel.ts";
import { readFreeLineOffer, soldLines } from "../../../packages/naturecare-ui/src/freeOffer.ts";
import { wheelAwardDestination } from "../src/live/plus/wheelAward.ts";
const now = Date.parse("2026-12-11T00:00:00Z");
const voucher: RewardVoucher = { id: "v1", kind: "product_credit", title: "هدية", value: 100, terms: { version: 1, channels: ["personal"], valid_days: 10 }, state: "active", issued_at: "2026-12-10T00:00:00Z", expires_at: "2026-12-20T00:00:00Z" };
test("a reward selection travels beside the basket choice without changing the paid lines or a retry packet", () => {
 const items = [{ product_id: "rose", qty: 2, profit: 10 }, { basket_gift: "oil" }];
 const packet = withRewardVoucher(items, "v1");
 assert.deepEqual(packet, [...items, { reward_voucher: "v1" }]);
 assert.deepEqual(withRewardVoucher(items, null), items);
 assert.equal(packet.length, 3); assert.equal(items.length, 2);
});
test("a restricted coupon stays outside customer orders and cannot be selected after use or expiry", () => {
 assert.equal(usableReward(voucher, "customer", now), false);
 assert.equal(usableReward(voucher, "personal", now), true);
 assert.equal(usableReward({ ...voucher, state: "used" }, "personal", now), false);
 assert.equal(usableReward({ ...voucher, expires_at: new Date(now).toISOString() }, "personal", now), false);
 assert.equal(usableReward({ ...voucher, kind: "product_delivery" }, "personal", now), false);
 assert.match(rewardTermsText(voucher, String), /وحدة واحدة/);
});
test("all six confirmed prize destinations lead to reward rights, keeping points and cash routes unchanged", () => {
 for (const kind of ["delivery_min", "gift_min", "product_delivery", "invoice_percent", "product_amount", "product_credit"]) assert.equal(wheelAwardDestination(kind).destination, "vouchers");
 assert.equal(wheelAwardDestination("cash").destination, "wallet");
 assert.equal(wheelAwardDestination("points").destination, "points");
});
test("a wheel gift displays as a free line; removing its coupon leaves the same product's paid line", () => {
 const paid = { product_id: "rose", qty: 1, unit_price: 110, offer: undefined };
 const free = { product_id: "rose", qty: 1, unit_price: 0, offer: { id: "v1", kind: "reward", reward_voucher: "v1", role: "free", title: "هدية القرص", min_total: 100, get_qty: 1, regular_unit_price: 100 } };
 assert.equal(readFreeLineOffer(free.offer)?.role, "free");
 assert.deepEqual(soldLines([paid, free]), [paid]);
 assert.deepEqual(soldLines([paid]), [paid]);
});
