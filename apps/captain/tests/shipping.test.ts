// Shipping orders in the captain app: which moves each stage offers, the card's main label, the tracking link, and
// that the cash this captain collects never includes an amount the shipping company collects.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isShipping, shippingActionLabel, shippingOps, shippingStages, trackingLink } from "../src/domain/shipping.ts";
import { cashDue } from "../src/domain/model.ts";

test("a stage offers only the moves the server allows", () => {
  assert.deepEqual(shippingOps({ shipping_stage: "awaiting_handoff", status: "assigned" }), ["handoff"]);
  assert.deepEqual(shippingOps({ shipping_stage: "awaiting_handoff", status: "cancelled" }), []);
  assert.deepEqual(shippingOps({ shipping_stage: "handed_to_carrier", status: "in_delivery" }), ["deliver", "in_transit", "delivery_failed", "start_return", "receive_return"]);
  assert.deepEqual(shippingOps({ shipping_stage: "delivery_failed", status: "in_delivery" }).includes("deliver"), true);
  assert.deepEqual(shippingOps({ shipping_stage: "return_started", status: "in_delivery" }), ["receive_return"]);
  assert.deepEqual(shippingOps({ shipping_stage: "delivered_by_carrier", status: "delivered" }), []);
  assert.deepEqual(shippingOps({ shipping_stage: "return_received", status: "cancelled" }), []);
  for (const stage of Object.keys(shippingStages)) assert.ok(shippingStages[stage as keyof typeof shippingStages].label);
});

test("the card's main button says what happens next", () => {
  assert.equal(shippingActionLabel({ shipping_stage: "awaiting_handoff", status: "assigned" }), "تسليم الشحنة للشركة");
  assert.equal(shippingActionLabel({ shipping_stage: "in_transit", status: "in_delivery" }), "إجراءات الشحنة");
  assert.equal(shippingActionLabel({ shipping_stage: "delivered_by_carrier", status: "delivered" }), null);
});

test("the tracking link puts the encoded waybill in the company's template", () => {
  assert.equal(trackingLink("https://z.example/t/{waybill}", "ZJ 1/2"), "https://z.example/t/ZJ%201%2F2");
  assert.equal(trackingLink(null, "ZJ-1"), null);
  assert.equal(trackingLink("https://z.example/t/{waybill}", null), null);
});

test("the cash a captain collects excludes a shipping order, and a delivery order is unchanged", () => {
  assert.equal(isShipping({ fulfillment_type: "shipping" }), true);
  assert.equal(isShipping({}), false);
  assert.equal(cashDue({ order_source: "marketer_app", total: 150000, fulfillment_type: "shipping" }), 0);
  assert.equal(cashDue({ order_source: "marketer_app", total: 150000, fulfillment_type: "delivery" }), 150000);
  assert.equal(cashDue({ order_source: "marketer_app", total: 150000 }), 150000);
});
