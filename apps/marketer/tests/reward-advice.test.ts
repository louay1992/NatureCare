import { test } from "node:test";
import assert from "node:assert/strict";
import { adviceRequest, currentAdvice, rewardSaleLine, type Advice } from "../src/live/plus/rewardAdvice.ts";

const now = Date.parse("2026-12-11T00:00:00Z");
const active: Advice = {
  status: "provisional", missing: 0, voucher: {
    id: "coupon", title: "توصيل", kind: "delivery_min", value: 1,
    state: "active", issued_at: "2026-12-10T00:00:00Z", expires_at: "2026-12-20T00:00:00Z",
    terms: { version: 1, valid_days: 10, channels: ["customer"], min_products: 100 },
  },
};
const rose = { product_id: "rose", qty: 2, profit: 500, offer: false as const };

test("advice sends paid quantities and explicit basket choice but no wallet profit or buyer data", () => {
  const items = [rose];
  assert.deepEqual(adviceRequest({ items, channel: "personal", area: "area", team: "team", gift: "gift" }), {
    p_channel: "personal", p_area: "area", p_province: null, p_team: "team", p_selected: null,
    p_items: [{ product_id: "rose", qty: 2, offer: false }, { basket_gift: "gift" }],
  });
  assert.deepEqual(adviceRequest({ items, channel: "customer", selected: "coupon" })?.p_items, [rose]);
  assert.equal(items.length, 1);
});
test("empty cart and explicit stock uses never trigger a second voucher", () => {
  for (const use of ["sale", "gift"]) {
    assert.equal(adviceRequest({ items: [rose], channel: "customer", selected: "id:" + use }), null);
  }
  assert.equal(adviceRequest({ items: [], channel: "customer" }), null);
});
test("an obsolete response cannot replace a selection, cross a channel, or remain usable at expiry", () => {
  assert.equal(currentAdvice(active, "customer", null, now), active);
  assert.equal(currentAdvice(active, "personal", null, now), null);
  assert.equal(currentAdvice(active, "customer", "another", now), null);
  assert.equal(currentAdvice(active, "customer", null, Date.parse(active.voucher.expires_at)), null);
  assert.deepEqual(currentAdvice(active, "customer", "coupon", Date.parse(active.voucher.expires_at)), { status: "unavailable" });
  assert.deepEqual(currentAdvice({ status: "offer" }, "customer", null, now), { status: "offer" });
});
test("stock sale never changes quantities, profit, or an existing sale line's offer", () => {
  const item = { product_id: "rose", qty: 2, profit: 0 };
  assert.equal(rewardSaleLine([rose], item).status, "existing");
  assert.equal(rewardSaleLine([rose], { ...item, qty: 1 }).status, "adjust");
  assert.equal(rewardSaleLine([rose], { ...item, qty: 3 }).status, "adjust");
  assert.equal(rewardSaleLine([], item).status, "add");
  assert.equal(rose.profit, 500);
  assert.equal(rose.offer, false);
});
