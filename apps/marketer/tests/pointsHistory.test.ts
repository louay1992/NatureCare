import assert from "node:assert/strict";
import test from "node:test";
import type { Programme } from "../src/live/programme.ts";
import { goalProgress, nearestReward, pointsHistory, programmeDate } from "../src/live/storefront/pointsHistory.ts";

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
  assert.match(programmeDate("2026-11-30T22:30:00Z"), /01\/12\/2026/);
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
