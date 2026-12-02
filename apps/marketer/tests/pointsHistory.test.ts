import assert from "node:assert/strict";
import test from "node:test";
import type { Programme } from "../src/live/programme.ts";
import { goalProgress, historyDays, nearestReward, pointsHistory, programmeDate, programmeDay, programmeTime, recordAmountLabel, recordTone } from "../src/live/storefront/pointsHistory.ts";

const now = Date.parse("2026-11-30T12:00:00Z");
const programme: Programme = { available: 20, expiring: 0, debt: 0, goals: [], rewards: [],
  lots: [
    { order_id: "active", order_no: 1, earned: 50, remaining: 20, earned_at: "2026-11-29T12:00:00Z", expires_at: "2026-12-30T12:00:00Z" },
    { order_id: "expired", order_no: 2, earned: 30, remaining: 10, earned_at: "2026-10-30T12:00:00Z", expires_at: "2026-11-30T12:00:00Z" },
    { order_id: "reversed", order_no: 3, earned: 40, remaining: 0, earned_at: "2026-10-30T12:00:00Z", expires_at: "2026-11-30T12:00:00Z", reversed_at: "2026-11-29T10:00:00Z" },
  ], claims: [{ id: "claim", reward_name: "هدية", cost: 30, state: "rejected", created_at: "2026-11-29T11:00:00Z" }],
};

test("points history separates original acquisition, expiry of unused points, reversals and rejected claim records", () => {
  const records = pointsHistory(programme, now);
  assert.equal(records.filter((record) => record.kind === "earned").length, 3);
  assert.deepEqual(records.filter((record) => record.kind === "expired").map((record) => record.points), [10]);
  assert.deepEqual(records.filter((record) => record.kind === "reversed").map((record) => record.points), [40]);
  assert.equal(records.filter((record) => record.claim).length, 1);
  assert.equal(records.find((record) => record.claim)?.detail, "أُلغي طلب الاستبدال");
  assert.equal(records[0].kind, "expired");
  assert.equal(pointsHistory(programme, now - 1).some((record) => record.kind === "expired"), false);
});

test("closest reward ignores depleted stock and programme progress clamps supported values", () => {
  const reward = { id: "reward", name: "هدية", description: "", kind: "gift" as const, points: 20, cash: 0, quantity: 1 };
  assert.equal(nearestReward([{ ...reward, id: "expensive", points: 30 }, { ...reward, id: "empty", points: 1, quantity: 0 }, reward])?.id, "reward");
  assert.equal(nearestReward([]), undefined);
  assert.equal(goalProgress(5, 0), 0);
  assert.equal(goalProgress(-1, 5), 0);
  assert.equal(goalProgress(6, 5), 100);
  assert.equal(goalProgress(2, 5), 40);
  assert.equal(programmeDate("2026-11-30T22:30:00Z", now).replace(/\u00A0/g, " ").replace(/\u2060/g, ""), "1 كانون الأول · 01:30", "Damascus is UTC+3");
  assert.ok(!programmeDate("2025-06-01T09:05:00Z", now).includes(" "), "date and time never break apart");
  assert.equal(programmeDate("2025-06-01T09:05:00Z", now).replace(/\u00A0/g, " ").replace(/\u2060/g, ""), "1 حزيران 2025 · 12:05");
});

test("admin adjustments appear with their sign and reason, and unused added points expire like any lot", () => {
  const records = pointsHistory({ ...programme, point_adjustments: [
    { id: "add", points: 40, reason: "تعويض", created_at: "2026-11-01T12:00:00Z", expires_at: "2026-11-30T11:00:00Z", remaining: 15 },
    { id: "cut", points: -25, reason: "تصحيح", created_at: "2026-11-29T13:00:00Z" },
  ] }, now);
  const adjusted = records.filter((record) => record.kind === "adjusted");
  assert.deepEqual(adjusted.map((record) => [record.points, record.gain, record.detail]), [[25, false, "تصحيح"], [40, true, "تعويض"]]);
  assert.ok(records.some((record) => record.id === "expired.add" && record.points === 15 && !record.gain));
});

test("history groups consecutive records by Damascus day in one pass, with today, yesterday and dated headers", () => {
  const at = Date.parse("2026-12-02T09:00:00Z");
  const records = pointsHistory({ ...programme, lots: [], claims: [], point_adjustments: [
    { id: "late", points: 10, reason: "مكافأة", created_at: "2026-12-01T22:30:00Z" }, // 01:30 on 2 Dec in Damascus
    { id: "morning", points: -5, reason: "تصحيح", created_at: "2026-12-01T06:00:00Z" },
    { id: "old", points: 7, reason: "تعويض", created_at: "2026-11-23T10:00:00Z" },
    { id: "older", points: 3, reason: "تعويض", created_at: "2025-11-20T10:00:00Z" },
  ] }, at);
  const days = historyDays(records, at);
  assert.deepEqual(days.map((d) => [d.label, d.records.length]), [["اليوم", 1], ["أمس", 1], ["الاثنين 23 تشرين الثاني", 1], ["الخميس 20 تشرين الثاني 2025", 1]]);
  assert.equal(programmeTime("2026-12-01T22:30:00Z").replace(/\u2060/g, ""), "01:30", "word joiners keep the time from breaking at its colon");
  assert.equal(programmeDay("invalid", at), "—");
});

test("adjustment amounts read with colour and words, never a bare number", () => {
  assert.equal(recordTone({ kind: "adjusted", gain: true }), "success");
  assert.equal(recordTone({ kind: "adjusted", gain: false }), "danger");
  assert.equal(recordTone({ kind: "redeemed", gain: false }), "ink");
  assert.equal(recordAmountLabel({ kind: "adjusted", gain: true, points: 40 }), "أُضيفت 40 نقطة");
  assert.equal(recordAmountLabel({ kind: "adjusted", gain: false, points: 1 }), "خُصمت نقطة واحدة");
  assert.equal(recordAmountLabel({ kind: "released", gain: true, points: 30 }), "أُعيدت 30 نقطة");
  assert.equal(recordAmountLabel({ kind: "expired", gain: false, points: 10 }), "انتهت 10 نقاط");
  assert.equal(recordAmountLabel({ kind: "adjusted", gain: true, points: 2 }), "أُضيفت نقطتان");
});
