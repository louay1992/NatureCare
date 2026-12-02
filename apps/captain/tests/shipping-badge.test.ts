import { test } from "node:test";
import assert from "node:assert/strict";
import { contactChip, dueChip, badgeLabel, badgeSpec, createLoopPool, glyphFor, isResting, isWarningStage, segmentHalf, segmentsFilled, stagePoint } from "../src/ui/shippingBadgeCore.ts";
import type { ShippingStage } from "../src/domain/types.ts";

const stages: ShippingStage[] = ["awaiting_confirmation", "awaiting_handoff", "handed_to_carrier", "in_transit", "arrived", "delivery_failed", "delivered_by_carrier", "return_started", "return_received", "reassigned"];

test("the ten stages map onto five journey points", () => {
  assert.deepEqual(stages.map(stagePoint), [0, 0, 1, 2, 3, 2, 4, 2, 4, 4]);
  assert.deepEqual(segmentsFilled("in_transit"), [true, true, true, false, false]);
  assert.deepEqual(segmentsFilled("return_received"), [true, true, true, true, true]);
  assert.equal(segmentHalf("awaiting_confirmation"), true);
  assert.equal(segmentHalf("awaiting_handoff"), false);
  assert.equal(segmentHalf("handed_to_carrier"), false);
});

test("each stage wears one glyph; resting and warning stages are told apart", () => {
  assert.deepEqual(stages.map(glyphFor), ["parcel", "parcel", "parcel", "truck", "parcel", "fail", "check", "return", "return", "return"]);
  assert.deepEqual(stages.filter(isResting), ["delivered_by_carrier", "return_received", "reassigned"]);
  assert.deepEqual(stages.filter(isWarningStage), ["delivery_failed", "return_started"]);
});

test("the badge lays out per density and room", () => {
  const c = badgeSpec("comfortable", 400), m = badgeSpec("compact", 400), d = badgeSpec("dense", 340), w = badgeSpec("dense", 360);
  assert.deepEqual([c.glyph, m.glyph, d.glyph], [18, 16, 14]);
  assert.equal(c.bar, 4); assert.equal(m.bar, 3); assert.equal(d.bar, 0);
  assert.equal(c.toggle, false); assert.equal(m.toggle, true); assert.equal(d.toggle, true);
  assert.equal(m.waybillInline, true); assert.equal(d.waybillInline, false); assert.equal(m.companyInline, false);
  assert.equal(d.labelLines, 1); assert.equal(w.labelLines, undefined);
});

test("the spoken label carries stage, company and waybill", () => {
  assert.equal(badgeLabel("في الطريق", "AB123", "الشركة"), "مرحلة الشحنة: في الطريق · الشركة · بوليصة AB123");
  assert.equal(badgeLabel("في الطريق"), "مرحلة الشحنة: في الطريق");
});

test("only three truck loops run at once and slots come back", () => {
  const pool = createLoopPool(3);
  assert.deepEqual([pool.claim(), pool.claim(), pool.claim(), pool.claim()], [true, true, true, false]);
  pool.release();
  assert.equal(pool.claim(), true);
  for (let i = 0; i < 10; i++) pool.release();
  assert.equal(pool.used, 0);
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
