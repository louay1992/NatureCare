// «خطوتكِ الأقرب» and «منذ زيارتكِ» in «مكافآتي» (owner's brief 1.2 §7): one action from her real reward data, and
// only the real events since her last visit, each dated. Nothing is invented: no data, no card.
import test from "node:test";
import assert from "node:assert/strict";
import { nearestStep, sinceVisit, plusVisitKey, readVisit } from "../src/live/plus/summary.ts";

const NOW = Date.parse("2026-12-03T10:00:00Z");
const ago = (h: number) => new Date(NOW - h * 3600_000).toISOString();
const ahead = (d: number) => new Date(NOW + d * 24 * 3600_000).toISOString();
const reward = (id: string, points: number, over: Record<string, unknown> = {}) => ({
  id, name: "مكافأة " + id, description: "", kind: "gift" as const, points, cash: 0, quantity: 5, ...over,
});
const base = () => ({
  club_schema: 1, available: 100, expiring: 0, debt: 0, reserved: 0, expected: 0,
  rewards: [reward("a", 300), reward("b", 150)], goals: [] as never[], claims: [] as never[], lots: [] as never[],
  target: null as never, vouchers: [] as never[], tiers: [{ id: 1, title: "بداية", threshold: 0, benefits: "" }, { id: 2, title: "متألقة", threshold: 500, benefits: "" }],
});

test("a goal prize waiting to be claimed comes first", () => {
  const data = { ...base(), goals: [{ id: "g1", title: "هدف العناية", reward: "منتج", target: 5, progress: 5, ends_at: ahead(3), eligible: true, prize: reward("p", 0), claim_id: null }] };
  const step = nearestStep(data as never, NOW, false);
  assert.equal(step?.key, "goal:g1");
  assert.deepEqual(step?.action, { type: "claimGoal", goal: "g1" });
  assert.match(step!.body, /هدف العناية/);
});

test("her next reward ready to redeem, then a voucher about to expire", () => {
  const ready = { ...base(), available: 200, target: { ...reward("b", 150), available_now: true } };
  assert.deepEqual(nearestStep(ready as never, NOW, false)?.action, { type: "review", reward: "b" });
  assert.equal(nearestStep(ready as never, NOW, false)?.title, "مكافأتكِ القادمة جاهزة");
  const voucher = { ...base(), voucher_schema: 1, vouchers: [{ id: "v1", code: "NC-1", title: "قسيمة تعويض", kind: "fixed", value: "5000.00", issued_at: ago(48), expires_at: ahead(2), state: "active", status: "active" }] };
  const step = nearestStep(voucher as never, NOW, false);
  assert.deepEqual(step?.action, { type: "section", section: "vouchers" });
  assert.equal(step?.title, "قسيمة تنتهي قريباً");
  // A voucher with a week or more left is not urgent: the next rule takes its turn.
  const later = { ...voucher, vouchers: [{ ...voucher.vouchers[0], expires_at: ahead(20) }] };
  assert.notEqual(nearestStep(later as never, NOW, false)?.key, "voucher:v1");
});

test("what she can redeem now, else how far the nearest reward is, with cash names masked when hidden", () => {
  const affordable = { ...base(), available: 160 };
  const now = nearestStep(affordable as never, NOW, false);
  assert.equal(now?.title, "يمكنكِ الاستبدال الآن");
  assert.deepEqual(now?.action, { type: "review", reward: "b" });
  const short = nearestStep(base() as never, NOW, false);
  assert.equal(short?.title, "أقرب مكافأة إليكِ");
  assert.match(short!.body, /باقي 50 نقطة/);
  const cash = { ...base(), rewards: [reward("c", 400, { kind: "cash", name: "رصيد 25,000 ل.س", cash: 25000 })] };
  const masked = nearestStep(cash as never, NOW, true);
  assert.match(masked!.body, /رصيد للمحفظة/);
  assert.doesNotMatch(masked!.body, /25,000/);
  // Her chosen reward leads over a cheaper one when it is not ready yet.
  const target = { ...base(), target: { ...reward("a", 300), available_now: true } };
  assert.equal(nearestStep(target as never, NOW, false)?.title, "خطوتكِ نحو مكافأتكِ القادمة");
});

test("no card without a real step: no rewards, out of stock or stopped", () => {
  assert.equal(nearestStep({ ...base(), rewards: [] } as never, NOW, false), null);
  assert.equal(nearestStep({ ...base(), rewards: [reward("x", 10, { quantity: 0 }), reward("y", 10, { available_now: false })] } as never, NOW, false), null);
  assert.equal(nearestStep(null, NOW, false), null);
});

test("since her last visit: points earned, admin changes, vouchers, reward requests and a new level, newest first", () => {
  const since = NOW - 30 * 3600_000;
  const data = {
    ...base(),
    lots: [{ order_id: "o1", order_no: 103, earned: 45, remaining: 45, earned_at: ago(5), expires_at: ahead(200) }, { order_id: "o0", order_no: 90, earned: 10, remaining: 10, earned_at: ago(40), expires_at: ahead(200) }],
    point_adjustments: [{ id: "adj", points: -20, reason: "تسوية", created_at: ago(3), expires_at: null, remaining: 0, applied: 0, debt_added: 0 }],
    vouchers: [{ id: "v1", code: "NC-1", title: "قسيمة تعويض", kind: "fixed", value: "5000.00", issued_at: ago(1), expires_at: ahead(10), state: "active", status: "active" }],
    claims: [{ id: "c1", request_no: 42, reward_name: "سيروم", cost: 180, state: "pending", stage: "preparing", created_at: ago(50), events: [{ stage: "pending", at: ago(50) }, { stage: "preparing", at: ago(6) }] }],
    tier_up: { id: 7, tier_id: 2, at: ago(4) },
  };
  const events = sinceVisit(data as never, since, NOW);
  assert.deepEqual(events.map((e) => e.kind), ["voucher", "adjust", "level", "points"]);
  assert.equal(events.length, 4, "at most four rows");
  assert.match(events[0].text, /قسيمة جديدة/);
  assert.match(events[1].text, /20/);
  assert.match(events[2].text, /متألقة/);
  assert.match(events[3].text, /45/);
  assert.ok(events.every((e) => e.day.length > 0), "every row is dated");
  const all = sinceVisit(data as never, since, NOW, 10);
  assert.ok(all.some((e) => e.kind === "claim" && /#42/.test(e.text) && /قيد التجهيز/.test(e.text)));
  assert.ok(!all.some((e) => /90/.test(e.text)), "nothing from before the visit");
});

test("no first-visit summary, nothing from a request she just made herself, and nothing without data", () => {
  const data = { ...base(), lots: [{ order_id: "o1", order_no: 103, earned: 45, remaining: 45, earned_at: ago(1), expires_at: ahead(200) }],
    claims: [{ id: "c1", request_no: 50, reward_name: "مشط", cost: 20, state: "pending", stage: "pending", created_at: ago(1), events: [{ stage: "pending", at: ago(1) }] }] };
  assert.deepEqual(sinceVisit(data as never, null, NOW), []);
  assert.deepEqual(sinceVisit(null, NOW - 3600_000 * 5, NOW), []);
  assert.deepEqual(sinceVisit(data as never, NOW - 3600_000 * 5, NOW, 10).map((e) => e.kind), ["points"]);
});

test("the last visit is kept per account and a damaged value reads as none", () => {
  assert.equal(plusVisitKey("acc-1"), "plus.visit.acc-1");
  assert.equal(readVisit(NOW), NOW);
  assert.equal(readVisit("x"), null);
  assert.equal(readVisit(-5), null);
  assert.equal(readVisit(NOW + 10 * 24 * 3600_000, NOW), null, "a time in the future is not a visit");
});
