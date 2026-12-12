import assert from "node:assert/strict";
import test from "node:test";
import type { RewardVoucher } from "../src/live/plus/rewardVoucherModel.ts";
import { isWheelStock, available, voucherSelection, wheelSaleBonus, wheelStockRows } from "../src/live/plus/wheelStock.ts";

const now = Date.parse("2026-12-12T12:00:00Z");
const prize = {
  id: "example", kind: "product_delivery", title: "كريم ورد", value: 1, state: "active",
  issued_at: new Date(now - 2000).toISOString(), expires_at: new Date(now + 3600_000).toISOString(),
  terms: { version: 1, channels: ["personal"] as ("personal" | "customer")[], valid_days: 1, product_id: "rose", units: 3, wheel_stock: true, sale_profit: 10.23 },
} as const;
const expired: RewardVoucher = { ...prize, expires_at: new Date(now).toISOString() };
const used: RewardVoucher = { ...prize, state: "used" };
test("wheel stock is separate from ordinary gifts and only offered for customer checkout while available", () => {
  const rows = [expired, used, prize, { ...prize, terms: { ...prize.terms, wheel_stock: false } }];
  assert.equal(isWheelStock(prize), true);
  assert.equal(available(prize, now), true);
  assert.deepEqual(wheelStockRows(rows, "personal", now), []);
  assert.deepEqual(wheelStockRows(rows, "customer", now), [prize]);
  assert.deepEqual(wheelStockRows(rows, undefined, now), [prize, expired, used]);
});
test("review and retry preserve the exact route and add the server bonus to sold quantities only", () => {
  const ordinary = { ...prize, discount: 0, delivery_discount: 0, basis: 100 };
  const sale = { ...ordinary, wheel_use: "sale" as const };
  const gift = { ...ordinary, wheel_use: "gift" as const };
  assert.equal(voucherSelection(ordinary), "example");
  assert.equal(voucherSelection(sale), "example:sale");
  assert.equal(voucherSelection(gift), "example:gift");
  assert.equal(wheelSaleBonus(sale), 30.69);
  assert.equal(wheelSaleBonus(gift), 0);
  assert.equal(wheelSaleBonus(ordinary), 0);
});
