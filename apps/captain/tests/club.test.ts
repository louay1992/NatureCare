import { test } from "node:test";
import assert from "node:assert/strict";
import { clubBucket, clubChanges, clubCounts, clubFieldNames, clubRefusal, clubRows, clubStages, clubTimeline, deliveryOutcome, rewardKind, type ClubRewardTask } from "../src/domain/club.ts";

const task = (no: number, stage: ClubRewardTask["stage"], updated: string, extra: Partial<ClubRewardTask> = {}): ClubRewardTask => ({
  claim_id: "c" + no, request_no: no, revision: 1, stage, reward_name: "هدية " + no, recipient_name: "ليلى", phone: "0933", address: "المزة",
  updated_at: updated, ...extra,
});

test("NatureCare Plus rewards: waiting lists what he can hand over now first, then what the console prepares", () => {
  const all = [
    task(1, "preparing", "2026-12-03T10:00:00Z"), task(2, "with_captain", "2026-12-03T08:00:00Z"), task(3, "with_captain", "2026-12-03T09:00:00Z"),
    task(4, "fulfilled", "2026-12-02T09:00:00Z"), task(5, "fulfilled", "2026-12-03T09:00:00Z"), task(6, "rejected", "2026-12-01T09:00:00Z"),
  ];
  assert.deepEqual(clubRows(all, "waiting").map((t) => t.request_no), [3, 2, 1]);
  assert.deepEqual(clubRows(all, "delivered").map((t) => t.request_no), [5, 4]);
  assert.deepEqual(clubRows(all, "cancelled").map((t) => t.request_no), [6]);
  assert.deepEqual(clubCounts(all), { ready: 2, preparing: 1, waiting: 3, delivered: 2, cancelled: 1 });
  assert.equal(clubBucket({ stage: "pending" }), "pending");
  // Every stage the server sends has a label (the database suite checks the same against captain_club_rewards).
  for (const stage of ["pending", "preparing", "with_captain", "fulfilled", "rejected"] as const) assert.ok(clubStages[stage]);
});

test("NatureCare Plus rewards: the kind comes from what the server sends", () => {
  assert.equal(rewardKind({ product_id: "p1", cash: 0 }), "product");
  assert.equal(rewardKind({ product_id: null, cash: "2500" }), "cash");
  assert.equal(rewardKind({}), "gift");
});

test("NatureCare Plus rewards: the timeline uses the server's events and marks the current step", () => {
  const steps = clubTimeline(task(9, "with_captain", "2026-12-03T12:00:00Z", {
    events: [{ stage: "pending", at: "2026-12-01T08:00:00Z" }, { stage: "preparing", at: "2026-12-02T08:00:00Z" }],
  }));
  assert.deepEqual(steps.map((s) => [s.stage, s.done, s.current]), [["pending", true, false], ["preparing", true, false], ["with_captain", true, true], ["fulfilled", false, false]]);
  assert.equal(steps[0].at, "2026-12-01T08:00:00Z");
  assert.equal(steps[2].at, "2026-12-03T12:00:00Z", "a step without its event takes the task's last update");
  assert.equal(steps[3].at, "");
  assert.ok(clubTimeline(task(9, "rejected", "2026-12-03T12:00:00Z")).every((s) => !s.done));
});

test("NatureCare Plus rewards: refusals are explained in the captain's words with the retry that fits", () => {
  // The server's own messages (20261201002000_club_review_fixes.sql), written for the console.
  assert.deepEqual([clubRefusal("طلب الجائزة ليس معك").kind, clubRefusal("طلب الجائزة ليس معك").retry], ["reassigned", "refresh"]);
  assert.deepEqual([clubRefusal("تغير طلب الجائزة؛ حدّثي البيانات وراجعيه مجدداً").kind, clubRefusal("تغير طلب الجائزة؛ حدّثي البيانات وراجعيه مجدداً").retry], ["stale", "review"]);
  assert.equal(clubRefusal("تغير استحقاق جائزة التحدي بعد المرتجعات؛ راجعي الإدارة").kind, "eligibility");
  assert.equal(clubRefusal("الإجراء غير متاح في حالة الجائزة الحالية").kind, "state");
  assert.equal(clubRefusal("تعذر مطابقة مخزون الجائزة").kind, "stock");
  assert.equal(clubRefusal("غير مسموح").retry, null);
  const lost = clubRefusal("تعذّر الاتصال بالخادم", true);
  assert.deepEqual([lost.kind, lost.retry], ["network", "resend"]);
  assert.match(lost.detail, /مرتين/, "a resend is safe: the server never records it twice");
  for (const r of [clubRefusal("طلب الجائزة ليس معك"), clubRefusal("تغير طلب الجائزة")])
    assert.doesNotMatch(r.title + r.detail, /حدّثي|راجعي/, "never the console's feminine imperative");
  assert.equal(clubRefusal("خطأ غير معروف").detail, "خطأ غير معروف");
});

test("NatureCare Plus rewards: only a `fulfilled` answer is a delivery", () => {
  assert.equal(deliveryOutcome({ stage: "fulfilled" }), "delivered");
  const cancelled = deliveryOutcome({ stage: "rejected" });
  assert.ok(cancelled !== "delivered" && cancelled.kind === "cancelled");
  const odd = deliveryOutcome({ stage: "with_captain" });
  assert.ok(odd !== "delivered" && odd.kind === "state");
  assert.notEqual(deliveryOutcome(null), "delivered");
});

test("NatureCare Plus rewards: a stale refusal names what the console changed", () => {
  const before = { reward_name: "هدية", recipient_name: "ليلى", phone: "0933", address: "المزة", delivery_method: "باليد" };
  assert.deepEqual(clubChanges(before, { ...before, address: "المزة، شارع الجلاء", phone: "0944" }), ["phone", "address"]);
  assert.deepEqual(clubChanges(before, { ...before }), []);
  assert.equal(clubFieldNames.address, "عنوان التسليم");
  assert.deepEqual(clubChanges({ delivery_fee: 10, recipient_note: "قديم" }, { delivery_fee: 20, recipient_note: "جديد" }), ["recipient_note", "delivery_fee"]);
  assert.match(clubRefusal("تغير طلب الجائزة").detail, /حُدّثت البيانات أمامك/);
  assert.doesNotMatch(clubRefusal("تغير استحقاق جائزة التحدي").title, /التحدي/, "the title says what it means, not the console's term");
});
