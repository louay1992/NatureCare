// Shipping orders in the captain app: which moves each stage offers, the card's main label, the tracking link, and
// that the cash this captain collects never includes an amount the shipping company collects.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultBearer, isReturnPath, isShipping, journeyPoint, journeyTone, latinDigits, noOpsReason, normalizeWaybill, parseLoss, shippingActionLabel, shippingOpLabels,
  shippingOpRules, shippingOps, shippingStages, stepIssue, trackingLink, waybillOk, type ShippingOp,
} from "../src/domain/shipping.ts";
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

test("the journey bar has four points and a failed attempt stays on the road", () => {
  const expected = { awaiting_handoff: 0, handed_to_carrier: 0, in_transit: 1, delivery_failed: 1, delivered_by_carrier: 2, return_started: 2, return_received: 3 } as const;
  for (const [stage, point] of Object.entries(expected)) assert.equal(journeyPoint(stage as keyof typeof expected), point, stage);
  assert.equal(Object.keys(expected).length, Object.keys(shippingStages).length);
  assert.equal(journeyTone("delivery_failed"), "warning");
  assert.equal(journeyTone("return_started"), "warning");
  assert.equal(journeyTone("delivered_by_carrier"), "success");
  assert.equal(journeyTone("in_transit"), "info");
  assert.equal(isReturnPath("return_started"), true);
  assert.equal(isReturnPath("delivery_failed"), false);
});

test("Arabic-Indic digits are normalised before the amount and the waybill are validated", () => {
  assert.equal(latinDigits("١٢٣٫٥٠"), "123.50");
  assert.equal(latinDigits("۴۵"), "45");
  assert.equal(parseLoss("٢٥٠٠"), 2500);
  assert.equal(parseLoss("12.5"), 12.5);
  assert.equal(parseLoss(""), 0);
  assert.equal(parseLoss("  "), 0);
  assert.equal(parseLoss("-5"), null);
  assert.equal(parseLoss("1e5"), null);
  assert.equal(parseLoss("12.345"), null);
  assert.equal(parseLoss("abc"), null);
  assert.equal(normalizeWaybill(" zj-١٢٣ "), "ZJ-123");
  assert.equal(waybillOk("ab"), false);
  assert.equal(waybillOk("abc"), true);
  assert.equal(waybillOk("x".repeat(61)), false);
});

test("each move validates only what it needs, with the designed Arabic messages", () => {
  const f = { waybill: "", note: "", loss: "0" };
  assert.equal(stepIssue("handoff", f)?.message, "اكتب رقم البوليصة (3 خانات على الأقل).");
  assert.equal(stepIssue("handoff", { ...f, waybill: "ZJ1" }), null);
  assert.equal(stepIssue("delivery_failed", f)?.field, "reason");
  assert.equal(stepIssue("delivery_failed", { ...f, note: "لا رد" }), null);
  assert.equal(stepIssue("receive_return", { ...f, loss: "-1" })?.message, "مبلغ الخسارة غير صالح.");
  assert.equal(stepIssue("receive_return", { ...f, loss: "٠" }), null);
  for (const op of ["in_transit", "deliver", "start_return"] as ShippingOp[]) assert.equal(stepIssue(op, f), null, op);
});

test("final steps are the ones that cannot be corrected, and every move has a rule and a label", () => {
  const finals = (Object.keys(shippingOpRules) as ShippingOp[]).filter((op) => shippingOpRules[op].final);
  assert.deepEqual(finals.sort(), ["deliver", "receive_return"]);
  for (const op of Object.keys(shippingOpLabels) as ShippingOp[]) assert.ok(shippingOpRules[op].hint, op);
});

test("the company's loss rule is the default, then NatureCare; and the empty state says why", () => {
  assert.equal(defaultBearer({ return_loss_bearer: "captain" }), "captain");
  assert.equal(defaultBearer({}), "naturecare");
  assert.equal(defaultBearer(null), "naturecare");
  assert.match(noOpsReason({ fulfillment_type: "delivery", shipping_stage: null, status: "assigned" }), /ليس طلب شحن/);
  assert.match(noOpsReason({ fulfillment_type: "shipping", shipping_stage: "return_received", status: "cancelled" }), /الأخيرة/);
  assert.match(noOpsReason({ fulfillment_type: "shipping", shipping_stage: "in_transit", status: "assigned" }), /قيد التوصيل/);
});
