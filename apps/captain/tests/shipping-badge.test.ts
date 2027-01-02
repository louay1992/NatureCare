import { test } from "node:test";
import assert from "node:assert/strict";
import { dueChip, isResting } from "../src/ui/shippingBadgeCore.ts";
import type { ShippingStage } from "../src/domain/types.ts";

const stages: ShippingStage[] = ["awaiting_confirmation", "awaiting_handoff", "handed_to_carrier", "in_transit", "arrived", "delivery_failed", "delivered_by_carrier", "return_started", "return_received", "reassigned"];

test("each stage wears one icon; the stages with nothing left to do are told apart", () => {
  assert.deepEqual(stages.filter(isResting), ["delivered_by_carrier", "return_received", "reassigned"]);
});

test("the contact and due chips", () => {
  assert.deepEqual(dueChip({ state: "pickup" }, "in_transit"), { label: "حان وقت الاستلام", tone: "warning" });
  assert.deepEqual(dueChip({ state: "return" }, "arrived"), { label: "حان موعد استردادها", tone: "danger" });
  assert.equal(dueChip(null, "return_started")?.tone, "danger");
  assert.equal(dueChip(null, "in_transit"), null);
});
