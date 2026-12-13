// The captain's notification filters (owner's notification-centre audit, 6 December 2026): a return the administration
// recorded on one of his orders (server kind order_return, 20261205140000) belongs with «الطلبات», as do the other order
// events; anything unknown stays out of every category and shows under «الكل» only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { noticeCategory } from "../src/domain/notices.ts";

test("a return on his order is filed under «الطلبات» with the other order events", () => {
  assert.equal(noticeCategory("order_return"), "orders");
  for (const kind of ["new_order", "order_assigned", "order_edit", "order_removed", "staff_order"]) assert.equal(noticeCategory(kind), "orders");
});

test("the other families keep their own filters; an unknown kind joins none", () => {
  assert.equal(noticeCategory("status"), "status");
  assert.equal(noticeCategory("payment"), "payments");
  assert.equal(noticeCategory("invoice_rejected"), "invoices");
  assert.equal(noticeCategory("something_new"), undefined);
  for (const kind of ["incentive_cycle", "incentive_tier", "incentive_approved", "incentive_paid"]) assert.equal(noticeCategory(kind), "incentives");
});
