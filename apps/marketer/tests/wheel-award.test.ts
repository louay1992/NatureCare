import assert from "node:assert/strict";
import test from "node:test";
import { wheelAwardDestination } from "../src/live/plus/wheelAward.ts";

test("cash and points prizes open the corresponding real balance", () => {
  assert.equal(wheelAwardDestination("cash").destination, "wallet");
  assert.equal(wheelAwardDestination("points").destination, "points");
});

test("physical awards lead to receipt tracking and coupons to vouchers", () => {
  assert.equal(wheelAwardDestination("product").destination, "claims");
  for (const kind of ["voucher", "free_delivery", "free_product", "personal_discount", "customer_discount"]) {
    assert.equal(wheelAwardDestination(kind).destination, "vouchers");
  }
});

test("an unknown future prize never masquerades as a cash credit", () => {
  const action = wheelAwardDestination("future-kind");
  assert.equal(action.destination, "history");
  assert.doesNotMatch(action.receipt, /رصيدكِ المالي/);
});
