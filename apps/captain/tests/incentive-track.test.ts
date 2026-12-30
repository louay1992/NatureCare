// What the page of the incentives draws and says from the server's summary: where his ratio stands between the tiers of his own plan, what the
// late orders would bring (an estimate by the server's own formula), how long is left, and who the finished cycle waits for.
import assert from "node:assert/strict";
import { test } from "node:test";
import { afterLate, cycleLead, daysLeft, lateFor, ordersIn, trackAt, trackMarks, untilNext } from "../src/domain/incentive-track.ts";
import type { IncentiveHome, IncentiveSummary, Tier } from "../src/domain/incentives.ts";

const tiers: Tier[] = [
  { key: "bronze", name: "البرونزية", rank: 1, min: 0.7, min_percent: 70, per_order: 500, bonus: 0 },
  { key: "silver", name: "الفضية", rank: 2, min: 0.8, min_percent: 80, per_order: 1000, bonus: 25000 },
  { key: "gold", name: "الذهبية", rank: 3, min: 0.9, min_percent: 90, per_order: 1500, bonus: 50000 },
  { key: "platinum", name: "البلاتينية", rank: 4, min: 0.965, min_percent: 96.5, per_order: 2000, bonus: 100000 },
];
const sm: IncentiveSummary = {
  cycle_id: "c", cycle_no: 5, starts_at: "2026-12-13T09:00:00Z", ends_at: "2027-01-13T09:00:00Z", open: true, configured: true, enabled: true, currency: "ل.س",
  delivered: 47, cancelled: 3, late: 3, denominator: 53, on_time: 6, excluded: 2, needs_review: 0, objections: 0, state_reason: "qualified", ratio: 47 / 53, ratio_display: 88.6,
  cancel_ratio_display: 5.6, late_ratio_display: 5.6, tier: tiers[1], next_tier: tiers[2], per_order: 1000, bonus: 25000, orders_amount: 47000, expected: 72000, needed_next: 1, next_reachable: true, target_first: 0.7,
};

test("the marks stand apart evenly, whatever the plan's thresholds, and the fill reaches exactly the mark he reached", () => {
  const marks = trackMarks(tiers);
  assert.deepEqual(marks.map((m) => m.name), ["البرونزية", "الفضية", "الذهبية", "البلاتينية"]);
  assert.equal(marks[0].at, 0.15);
  assert.ok(Math.abs(marks[3].at - 0.94) < 1e-9);
  assert.ok(Math.abs(marks[1].at - marks[0].at - (marks[3].at - marks[2].at)) < 1e-9);
  for (const [i, m] of marks.entries()) assert.ok(Math.abs(trackAt(tiers[i].min, tiers) - m.at) < 1e-9);
  assert.ok(trackAt(0.899, tiers) < marks[2].at, "just under a tier never touches its mark");
  assert.ok(trackAt(0.85, tiers) > marks[1].at);
  assert.equal(trackAt(0, tiers), 0);
  assert.equal(trackAt(null, tiers), 0);
  assert.equal(trackAt(1, tiers), 1);
  assert.equal(trackMarks([tiers[1]])[0].at, 0.55, "a plan of one tier");
  assert.equal(trackAt(0.5, []), 0);
});
test("the late orders delivered: the ratio, the tier and the estimate by the server's own formula, and nothing beyond what is late", () => {
  assert.deepEqual(afterLate(sm, tiers, 1), { n: 1, ratio: 48 / 53, tier: tiers[2], amount: 48 * 1500 + 50000 });
  assert.equal(afterLate(sm, tiers, 0).amount, sm.expected);
  assert.equal(afterLate(sm, tiers, 9).n, 3);
  assert.equal(afterLate({ ...sm, delivered: 1, late: 1, denominator: 10 }, tiers, 1).amount, 0, "no tier, no amount");
});
test("the next step is said only when it is a real one", () => {
  assert.deepEqual(untilNext(sm), { tier: tiers[2], late: 1, title: "سلّم طلباً متأخراً واحداً تبلغ الذهبية" });
  assert.equal(untilNext({ ...sm, needed_next: 2 })!.title, "سلّم طلبين متأخرين تبلغ الذهبية");
  assert.equal(untilNext({ ...sm, needed_next: 3 })!.title, "سلّم 3 طلبات متأخرة تبلغ الذهبية");
  assert.deepEqual(untilNext({ ...sm, needed_next: 9, next_reachable: false }), { tier: tiers[2], late: 0, title: "الباقة التالية الذهبية، من \u206690%\u2069" });
  assert.equal(untilNext({ ...sm, next_tier: null }), null);
});
test("counts and days agree with their number", () => {
  assert.equal(ordersIn(1), "طلب محتسب واحد");
  assert.equal(ordersIn(53), "53 طلباً محتسباً");
  const at = Date.parse("2026-12-27T09:00:00Z");
  assert.equal(daysLeft("2027-01-13T09:00:00Z", at), "بقي 17 يوماً");
  assert.equal(daysLeft("2026-12-29T08:00:00Z", at), "بقي يومان");
  assert.equal(daysLeft("2026-12-30T08:00:00Z", at), "بقي 3 أيام");
  assert.equal(daysLeft("2026-12-27T19:00:00Z", at), "آخر يوم");
  assert.equal(daysLeft("", at), "آخر يوم");
});
test("a finished cycle says what became of its amount, from the server's statement and its payments", () => {
  const home = { cycle: null, tiers, history: [], objections: [], summary: { ...sm, open: false }, state: "review", statement: null, ledger: null } as unknown as IncentiveHome;
  assert.deepEqual(cycleLead(home), { label: "تراجعه الإدارة", value: 72000, left: 0, kind: "estimate" });
  assert.equal(cycleLead({ ...home, state: "ready" }).label, "ينتظر مراجعة الإدارة");
  const statement = { id: "s", statement_no: 4, status: "approved", tier: "silver", per_order: 1000, bonus: 25000, amount: 62000, approved_at: null, prepared_at: null } as IncentiveHome["statement"];
  const pay = (amount: number, reference: string | null = "خصم من العهدة") => ({ id: "p" + amount, amount, currency: "ل.س", reference, paid_on: "2026-12-14", created_at: "2026-12-14T10:00:00Z" });
  assert.deepEqual(cycleLead({ ...home, state: "approved", statement, ledger: { entitled: 62000, paid: 0, remaining: 62000, payments: [] } }), { label: "اعتمدته الإدارة", value: 62000, left: 62000, kind: "approved" });
  assert.deepEqual(cycleLead({ ...home, state: "approved", statement, ledger: { entitled: 62000, paid: 40000, remaining: 22000, payments: [pay(40000)] } }), { label: "صار لك جزء منه", value: 40000, left: 22000, kind: "part" });
  assert.deepEqual(cycleLead({ ...home, state: "paid", statement, ledger: { entitled: 62000, paid: 62000, remaining: 0, payments: [pay(62000)] } }), { label: "صار لك", value: 62000, left: 0, kind: "deducted" });
  assert.equal(cycleLead({ ...home, state: "paid", statement, ledger: { entitled: 62000, paid: 62000, remaining: 0, payments: [pay(62000, "حوالة 12")] } }).kind, "paid", "paid in another way than from his custody");
});
test("how late an order is: hours for two days, then days, and nothing before its time", () => {
  const due = "2026-12-27T09:00:00Z", at = Date.parse(due), hour = 3600_000;
  assert.equal(lateFor(due, at - hour), null);
  assert.equal(lateFor(null, at), null);
  assert.equal(lateFor(due, at + 0.4 * hour), "متأخر منذ أقل من ساعة");
  assert.equal(lateFor(due, at + 1.2 * hour), "متأخر منذ ساعة");
  assert.equal(lateFor(due, at + 2 * hour), "متأخر منذ ساعتين");
  assert.equal(lateFor(due, at + 28.9 * hour), "متأخر منذ 28 ساعة");
  assert.equal(lateFor(due, at + 49 * hour), "متأخر منذ يومين");
  assert.equal(lateFor(due, at + 4 * 24 * hour), "متأخر منذ 4 أيام");
});
