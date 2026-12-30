// «حوافز التوصيل» as the captain reads it: the words for each cycle state, the floored percentage, the progress to the
// next tier with its amount per order and one-time bonus, «غير مصنف» below the first tier, the celebration text that
// names the tier and hides the amounts on request, and the calm moment to show it.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  amount, calmMoment, celebrationText, count, cycleSpan, dayName, groupTitle, headline, incentiveState, itemActions, percent, progress,
  type IncentiveCelebration, type IncentiveItem, type IncentiveSummary, type Tier,
} from "../src/domain/incentives.ts";

const tiers: Tier[] = [
  { key: "bronze", name: "البرونزية", rank: 1, min: 0.8, min_percent: 80, per_order: 1000, bonus: 0 },
  { key: "silver", name: "الفضية", rank: 2, min: 0.85, min_percent: 85, per_order: 1500, bonus: 0 },
  { key: "gold", name: "الذهبية", rank: 3, min: 0.9, min_percent: 90, per_order: 2000, bonus: 10000 },
  { key: "platinum", name: "البلاتينية", rank: 4, min: 0.965, min_percent: 96.5, per_order: 2500, bonus: 25000 },
];
const base: IncentiveSummary = {
  cycle_id: "c", cycle_no: 4, starts_at: "2026-12-13T09:00:00Z", ends_at: "2027-01-13T09:00:00Z", open: true, configured: true, enabled: true,
  currency: "ل.س", delivered: 88, cancelled: 4, late: 8, denominator: 100, on_time: 3, excluded: 1, needs_review: 0, objections: 0,
  state_reason: "qualified", ratio: 0.88, ratio_display: 88, cancel_ratio_display: 4, late_ratio_display: 8, tier: tiers[1], next_tier: tiers[2],
  per_order: 1500, bonus: 0, orders_amount: 132000, expected: 132000, needed_next: 2, next_reachable: true, target_first: 0.8,
};

test("the cycle states, the percentage floored as sent, the cycle's days and the money mask", () => {
  assert.equal(incentiveState("paid").label, "مدفوع");
  assert.equal(incentiveState("approved").label, "معتمد");
  assert.equal(incentiveState("open").label, "تقدير الدورة الجارية");
  assert.equal(incentiveState("inactive").label, "غير مفعّلة");
  assert.equal(percent(89.9), "89.9%");
  assert.equal(percent(90), "90%");
  assert.equal(percent(null), "—");
  assert.equal(amount(132000, "ل.س"), "132,000 ل.س");
  assert.equal(amount(132000, "ل.س", true), "•••• ل.س");
  assert.equal(dayName("2026-12-13T09:00:00Z"), "13 كانون الأول");
  assert.equal(dayName("2026-12-31T22:30:00Z"), "1 كانون الثاني", "in Damascus time");
  assert.equal(cycleSpan(base), "13 كانون الأول – 13 كانون الثاني");
  assert.equal(count(5, "تسليمات", "تسليماً"), "5 تسليمات");
  assert.equal(count(12, "تسليمات", "تسليماً"), "12 تسليماً");
  assert.equal(groupTitle("affecting"), "الطلبات المؤثرة");
});

test("the headline names the tier and the next real step, and never shows 0% or 100% without orders", () => {
  assert.deepEqual(headline(base), { title: "الباقة الفضية",
    body: "تسليمان من طلباتك المتأخرة يوصلك إلى الباقة الذهبية (2,000 ل.س للطلب + 10,000 ل.س مرة واحدة)." });
  assert.match(headline(base, true).body, /•••• ل\.س للطلب \+ •••• ل\.س مرة واحدة/);
  const none = headline({ ...base, state_reason: "no_orders", ratio: null, ratio_display: null, tier: null, denominator: 0, delivered: 0 });
  assert.equal(none.title, "لا توجد طلبات محتسبة في هذه الدورة");
  assert.doesNotMatch(none.title + none.body, /%/);
  const below = headline({ ...base, state_reason: "below_first", tier: null, next_tier: tiers[0], ratio: 0.7, needed_next: 20, next_reachable: false });
  assert.equal(below.title, "غير مصنف");
  assert.match(below.body, /الباقة البرونزية من 80%/);
  assert.match(headline({ ...base, tier: tiers[3], next_tier: null, needed_next: null }).body, /أعلى باقة/);
  assert.ok(Math.abs(progress(base) - 0.6) < 1e-9);
  assert.equal(progress({ ...base, tier: tiers[3], next_tier: null }), 1);
  assert.equal(progress({ ...base, ratio: null }), 0);
});

test("the celebration names its tier, shows the gain on a climb, and hides every amount when asked", () => {
  const gold: IncentiveCelebration = { cycle_id: "c", tier: tiers[2], first: false, ratio_display: 90, delivered: 90, denominator: 100, per_order: 2000,
    bonus: 10000, previous_per_order: 1500, expected: 190000, currency: "ل.س", ends_at: "2027-01-13T09:00:00Z" };
  const text = celebrationText(gold);
  assert.equal(text.title, "بلغت الباقة الذهبية");
  assert.match(text.body, /90% \(90 من 100\)/);
  assert.match(text.body, /بزيادة 500 ل\.س/);
  assert.match(text.body, /10,000 ل\.س حافزاً إضافياً مرة واحدة/);
  assert.match(text.note, /190,000 ل\.س/);
  assert.match(text.note, /13 كانون الثاني/);
  const hidden = celebrationText(gold, true);
  assert.doesNotMatch(hidden.body + hidden.note, /2,000|500|10,000|190,000|•/, "no row of dots either: it says that they are hidden");
  assert.match(hidden.body, /ارتفع حافزك عن كل طلب/);
  assert.match(hidden.body, /حافز إضافي مرة واحدة/);
  assert.match(hidden.note, /المبالغ مخفية/);
  assert.equal(celebrationText({ ...gold, first: true, previous_per_order: null }).eyebrow, "أول باقة في هذه الدورة");
  assert.doesNotMatch(celebrationText({ ...gold, bonus: 0 }).body, /إضافي/);
});

test("the celebration waits for a calm moment and the cards offer the right actions", () => {
  const calm = { loaded: true, readonly: false, gated: false, locked: false, busy: false, overlay: false, confirmation: false, updatePrompt: false, arranging: false, screen: "home" };
  assert.equal(calmMoment(calm), true);
  for (const k of ["readonly", "gated", "locked", "busy", "overlay", "confirmation", "updatePrompt", "arranging"] as const) assert.equal(calmMoment({ ...calm, [k]: true }), false, k);
  assert.equal(calmMoment({ ...calm, loaded: false }), false);
  assert.equal(calmMoment({ ...calm, screen: "sale" }), false, "a draft is never interrupted");
  const item: IncentiveItem = { order_id: "o", order_no: 7, class: "late", reason: "", section: "act", ref_at: null, due_at: null, area: null, status: "no_answer", last_status: null, last_note: null, last_at: null, reviewed: false, objection: null };
  assert.deepEqual(itemActions(item, true), ["call", "whatsapp", "remind", "postpone", "decision", "details", "objection"], "a late order may be asked about while the cycle runs, as the server allows");
  assert.deepEqual(itemActions({ ...item, objection: "open" }, true), ["call", "whatsapp", "remind", "postpone", "decision", "details"]);
  assert.deepEqual(itemActions({ ...item, class: "on_time" }, true), ["call", "whatsapp", "remind", "postpone", "decision", "details"], "nothing counts against him: nothing to ask");
  assert.deepEqual(itemActions({ ...item, section: "waiting" }, true), ["details", "call"]);
  assert.deepEqual(itemActions(item, false), ["details", "objection"]);
  assert.deepEqual(itemActions({ ...item, objection: "open" }, false), ["details"]);
  assert.deepEqual(itemActions({ ...item, class: "delivered" }, false), ["details"]);
  assert.deepEqual(itemActions({ ...item, class: "cancel_counted", section: null }, true), ["details", "objection"]);
  assert.deepEqual(itemActions({ ...item, class: "on_time", section: null }, true), ["details"]);
});
