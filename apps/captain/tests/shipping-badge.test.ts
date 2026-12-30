import { test } from "node:test";
import assert from "node:assert/strict";
import { contactChip, dueChip, badgeLabel, badgeSpec, isResting, stageIcon } from "../src/ui/shippingBadgeCore.ts";
import type { ShippingStage } from "../src/domain/types.ts";

const stages: ShippingStage[] = ["awaiting_confirmation", "awaiting_handoff", "handed_to_carrier", "in_transit", "arrived", "delivery_failed", "delivered_by_carrier", "return_started", "return_received", "reassigned"];

test("each stage wears one icon; the stages with nothing left to do are told apart", () => {
  assert.deepEqual(stages.map(stageIcon), ["phone", "box", "store", "truck", "pin", "unavailable", "checkc", "undo", "unpack", "swap"]);
  assert.deepEqual(stages.filter(isResting), ["delivered_by_carrier", "return_received", "reassigned"]);
});

test("the badge says more where the card has more room", () => {
  assert.deepEqual(badgeSpec("comfortable"), { waybillInline: true, companyInline: true, toggle: false });
  assert.deepEqual(badgeSpec("compact"), { waybillInline: true, companyInline: false, toggle: true });
  assert.deepEqual(badgeSpec("dense"), { waybillInline: false, companyInline: false, toggle: true });
});

test("the spoken label carries stage, company and waybill", () => {
  assert.equal(badgeLabel("في الطريق", "AB123", "الشركة"), "مرحلة الشحنة: في الطريق، الشركة، بوليصة AB123");
  assert.equal(badgeLabel("في الطريق"), "مرحلة الشحنة: في الطريق");
});

test("the contact and due chips", () => {
  assert.deepEqual(contactChip("no_answer"), { label: "لم يرد", tone: "warning" });
  assert.equal(contactChip("closed")?.label, "مغلق");
  assert.equal(contactChip("other")?.label, "ملاحظة");
  assert.equal(contactChip(null), null);
  assert.deepEqual(dueChip({ state: "pickup" }, "in_transit"), { label: "حان وقت الاستلام", tone: "warning" });
  assert.deepEqual(dueChip({ state: "return" }, "arrived"), { label: "حان موعد استردادها", tone: "danger" });
  assert.equal(dueChip(null, "return_started")?.tone, "danger");
  assert.equal(dueChip(null, "in_transit"), null);
});
