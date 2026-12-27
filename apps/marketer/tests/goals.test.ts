import assert from "node:assert/strict";
import test from "node:test";
import { companyPreview, personalPreview, teamGoalMeter } from "../src/live/goals/goalViews.ts";
import type { Goal } from "../src/live/programme.ts";
import {
  activeGoals, addDays, archivedGoals, arrival, calendarDay, canAddGoal, controlRows, daysCount, draftProblem, goalBar, goalFigures, goalFit,
  deliveredCount, goalPace, goalReached, goalTimeLine, nextStep, ordersCount, periodPresets, primaryGoal, readGoal, readGoalDetails, readGoalsHome, rhythmLine,
  selfComparison, simulate, simulateExtra, storyText, suggestedTargets, typedNumber, type Baseline, type GoalDraft,
  cardState, changeLine, draftInput, editDraft, endedLine, instantDay, markSeen, pathStart, plansSummary, renewDraft, ROW_STATE, storyLines, supportSummary,
} from "../src/live/goals/model.ts";

const goal = (extra: Record<string, unknown> = {}) => readGoal({
  id: "g1", title: "قسط البيت", reason: "أول دفعة", icon: "home", metric: "profit", target: 600000, starts_on: "2026-12-01", ends_on: "2026-12-31",
  state: "active", is_primary: true, phase: "running", days_total: 31, days_left: 12, confirmed: 390000, orders: 19, expected: 90000, expected_orders: 2,
  remaining: 210000, percent: 65, reached_at: null, events: [], ...extra });
const baseline: Baseline = { days: 30, orders: 12, profit: 240000, mean_profit: 20000, previous: { orders: 9, profit: 150000 } };
const home = (extra: Record<string, unknown> = {}) => readGoalsHome({ enabled: true, challenges_enabled: false, role: "marketer", today: "2026-12-20",
  goals: [], limit: 5, balance: { yours: 0, customer: 0, delivery: 0, stock: 0, admin: 0 }, actions: [], baseline, profile: { path: null, rhythm: [] },
  plans: [], support: [], ...extra });

test("company cards expose numeric drums without replacing their spoken figures or showing ended goals' remaining count", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const published: Goal = { id: "orders", title: "هدف المجتهدين", metric: "orders", target: 10, progress: 7, ends_at: "2026-12-20T12:00:00Z", reward: "قسيمة" };
  const active = companyPreview(published, undefined, now, false);
  assert.deepEqual(active.meter, { current: 7, target: 10, remaining: 3, remainingUnit: "طلبات" });
  assert.equal(active.fraction, 0.7);
  assert.equal(active.coverLine, "سلّمي 10 طلبات خلال الفترة");
  assert.equal(companyPreview({ ...published, target: 2 }, undefined, now, false).coverLine, "سلّمي طلبين خلال الفترة");
  assert.equal(companyPreview({ ...published, metric: "points" }, undefined, now, false).coverLine, undefined);
  assert.equal(companyPreview({ ...published, target: Number.NaN }, undefined, now, false).coverLine, undefined);
  assert.equal(active.progress, "7 من 10 · طلبات مسلَّمة");
  assert.equal(active.remaining, "المتبقي 3 طلبات");
  assert.equal(companyPreview({ ...published, progress: 8 }, undefined, now, false).remaining, "المتبقي طلبان");
  assert.equal(companyPreview({ ...published, metric: "points", progress: 9 }, undefined, now, false).remaining, "المتبقي نقطة واحدة");
  assert.deepEqual(companyPreview({ ...published, progress: 11 }, undefined, now, false).meter, { current: 11, target: 10 });
  assert.deepEqual(companyPreview({ ...published, ends_at: "2026-12-10T11:00:00Z" }, undefined, now, false).meter, { current: 7, target: 10 });
  assert.equal(companyPreview({ ...published, progress: Number.NaN }, undefined, now, false).meter, undefined);
});

test("personal and team goal drums preserve count units and omit hidden or unsupported amounts", () => {
  const today = "2026-12-20";
  assert.deepEqual(personalPreview(goal(), today, false).meter,
    { current: 390000, target: 600000, remaining: 210000, currency: true, remainingUnit: "ل.س" });
  const hidden = personalPreview(goal(), today, true);
  assert.equal(hidden.meter, undefined);
  assert.equal(hidden.fraction, 0.65);
  assert.equal(personalPreview(goal({ confirmed: -200 }), today, false).meter, undefined);
  assert.deepEqual(personalPreview(goal({ metric: "orders", confirmed: 5, target: 7, remaining: 2 }), today, true).meter,
    { current: 5, target: 7, remaining: 2, remainingUnit: "طلب" });
  assert.deepEqual(teamGoalMeter({ metric: "product_units", total: 7, target: 10 }, true),
    { current: 7, target: 10, remaining: 3, remainingUnit: "قطع" });
  assert.equal(teamGoalMeter({ metric: "sales_value", total: 80000, target: 110000 }, true), undefined);
  assert.equal(teamGoalMeter({ metric: "orders", total: 4, target: Infinity }, false), undefined);
});

test("the owner's example: 390,000 of 600,000 is 65%, 90,000 expected stands apart, 210,000 remain; after delivery 480,000 is 80%", () => {
  const g = goal(), f = goalFigures(g);
  assert.deepEqual([f.achieved, f.of, f.percent, f.remaining], ["390,000", "600,000 ل.س", "65%", "بقي 210,000 ل.س"]);
  assert.equal(f.expected, "90,000 ل.س متوقعة من طلبين بعد التسليم");
  assert.match(f.spoken, /65 بالمئة/); assert.match(f.spoken, /لا تدخل في النسبة/);
  assert.deepEqual(goalBar(g), { confirmed: 0.65, expected: 0.15 });
  const after = goal({ confirmed: 480000, expected: 0, expected_orders: 0, remaining: 120000, percent: 80 });
  assert.deepEqual([goalFigures(after).percent, goalFigures(after).remaining, goalFigures(after).expected, goalBar(after).expected], ["80%", "بقي 120,000 ل.س", null, 0]);
});

test("expected is clipped in the drawing only, never added to the percentage; a missing percentage is rounded down", () => {
  const g = goal({ confirmed: 590000, expected: 90000, remaining: 10000, percent: 98 });
  const bar = goalBar(g);
  assert.ok(Math.abs(bar.confirmed + bar.expected - 1) < 1e-9);
  assert.equal(goalFigures(g).percent, "98%");
  assert.equal(readGoal({ id: "x", target: 1000, confirmed: 996 }).percent, 99, "99.6% never reads as reached");
  assert.equal(goalReached(readGoal({ id: "x", target: 1000, confirmed: 996 })), false);
  assert.equal(goalReached(goal({ percent: 100, remaining: 0 })), true);
  assert.deepEqual(goalBar(readGoal({ id: "x", target: 0, confirmed: 5 })), { confirmed: 0, expected: 0 });
});

test("the simulator: 210,000 ÷ 20,000 = 10.5 reads «نحو 11 طلباً», says it is an estimate, and refuses to guess without data", () => {
  const s = simulate(goal(), baseline);
  assert.equal(s.kind, "estimate");
  if (s.kind !== "estimate") return;
  assert.equal(s.orders, 11);
  assert.equal(s.line, "يكتمل الهدف بتسليم نحو 11 طلباً");
  assert.match(s.basis, /20,000 ل\.س للطلب/); assert.match(s.basis, /تقدير لا وعد/);
  assert.equal(simulate(goal(), { ...baseline, orders: 2 }).kind, "unknown");
  assert.equal(simulate(goal(), { ...baseline, mean_profit: null }).kind, "unknown");
  assert.equal(simulate(goal({ remaining: 0, percent: 100 }), baseline).kind, "done");
  const orders = simulate(goal({ metric: "orders", target: 40, confirmed: 27, remaining: 13, percent: 67 }), baseline);
  assert.deepEqual([orders.kind, orders.kind === "exact" && orders.line], ["exact", "بقي تسليم 13 طلباً"]);
  assert.deepEqual(simulateExtra(goal(), baseline, 3), { value: 450000, percent: 75, remaining: 150000 });
  assert.equal(simulateExtra(goal(), { ...baseline, mean_profit: null }, 3), null);
  assert.equal(simulateExtra(goal(), baseline, 50)?.percent, 100);
});

test("Arabic counts follow the number", () => {
  assert.deepEqual([0, 1, 2, 3, 10, 11, 40, 100, 103, 111].map((n) => ordersCount(n)),
    ["لا طلبات", "طلب واحد", "طلبان", "3 طلبات", "10 طلبات", "11 طلباً", "40 طلباً", "100 طلب", "103 طلبات", "111 طلباً"]);
  assert.deepEqual([1, 2, 7, 25, 100].map((n) => deliveredCount(n)), ["طلب واحد مسلَّم", "طلبان مسلَّمان", "7 طلبات مسلَّمة", "25 طلباً مسلَّماً", "100 طلب مسلَّم"]);
  assert.deepEqual([ordersCount(2, true), deliveredCount(2, true)], ["طلبين", "طلبين مسلَّمين"]);
  assert.deepEqual([1, 2, 5, 12, 30].map((n) => daysCount(n)), ["يوم واحد", "يومان", "5 أيام", "12 يوماً", "30 يوماً"]);
});

test("time is read on Damascus calendar days from the server's today", () => {
  assert.equal(calendarDay("2026-12-31", "2026-12-20"), "31 كانون الأول");
  assert.equal(calendarDay("2027-01-05", "2026-12-20"), "5 كانون الثاني 2027");
  assert.equal(calendarDay("nonsense"), "");
  assert.equal(addDays("2026-12-20", 29), "2027-01-18");
  assert.equal(goalTimeLine(goal(), "2026-12-20"), "بقي 12 يوماً · حتى 31 كانون الأول");
  assert.equal(goalTimeLine(goal({ days_left: 1 }), "2026-12-31"), "اليوم آخر يوم · حتى 31 كانون الأول");
  assert.equal(goalTimeLine(goal({ phase: "upcoming", starts_on: "2026-12-23" }), "2026-12-20"), "يبدأ بعد 3 أيام · 23 كانون الأول");
  assert.equal(goalTimeLine(goal({ phase: "upcoming", starts_on: "2026-12-21" }), "2026-12-20"), "يبدأ غداً · 21 كانون الأول");
  assert.equal(goalTimeLine(goal({ phase: "ended" }), "2027-01-02"), "انتهت الفترة في 31 كانون الأول 2026");
  assert.match(goalTimeLine(goal({ state: "paused" }), "2026-12-20"), /متوقف مؤقتاً/);
  assert.equal(goalPace(goal()), "نحو 17,500 ل.س يومياً");
  assert.equal(goalPace(goal({ state: "paused" })), null);
  assert.equal(goalPace(goal({ remaining: 0 })), null);
  assert.equal(goalPace(goal({ metric: "orders", remaining: 24, days_left: 12 })), "نحو طلبين يومياً");
  assert.equal(goalPace(goal({ metric: "orders", remaining: 3, days_left: 12 })), "طلب كل 4 أيام يكفي");
});

test("fit compares the target with her own last thirty days and never forbids", () => {
  assert.equal(goalFit("profit", 240000, 30, baseline).level, "near");
  assert.equal(goalFit("profit", 330000, 30, baseline).level, "stretch");
  assert.match(goalFit("profit", 330000, 30, baseline).body, /38%/);
  assert.equal(goalFit("profit", 600000, 30, baseline).level, "far");
  assert.equal(goalFit("orders", 12, 30, baseline).level, "near");
  const blank = goalFit("profit", 100000, 30, { ...baseline, orders: 0, profit: 0, mean_profit: null });
  assert.deepEqual([blank.level, blank.title], ["unknown", "بداية جديدة"]);
  assert.equal(goalFit("profit", 0, 30, baseline).title, "");
  assert.deepEqual(suggestedTargets("profit", 30, baseline).map((s) => s.value), [240000, 280000, 340000]);
  assert.deepEqual(suggestedTargets("orders", 30, baseline).map((s) => s.value), [12, 14, 17]);
  assert.deepEqual(suggestedTargets("profit", 30, { ...baseline, profit: 0 }), []);
  assert.equal(suggestedTargets("orders", 3, { ...baseline, orders: 1 }).length, 1, "equal suggestions are shown once");
});

test("she is compared with herself only, and a lower period carries no blame", () => {
  assert.deepEqual(selfComparison(baseline)?.direction, "up");
  assert.match(selfComparison(baseline)!.line, /12 طلباً مسلَّماً · الفترة التي قبلها: 9 طلبات مسلَّمة/);
  const lower = selfComparison({ ...baseline, orders: 4 })!;
  assert.equal(lower.direction, "down"); assert.match(lower.note, /كل فترة تبدأ من جديد/);
  assert.equal(selfComparison({ ...baseline, orders: 0, previous: { orders: 0, profit: 0 } }), null);
});

test("several milestones passed while she was away are one arrival, the reached goal first, with a key that never repeats", () => {
  const e = (kind: string, value: number, seen = false) => ({ kind, at: "2026-12-10T10:00:00Z", value, target: 600000, seen });
  assert.equal(arrival([goal()]), null);
  assert.equal(arrival([goal({ events: [e("quarter", 150000, true)] })]), null, "seen events are never replayed");
  const one = arrival([goal({ events: [e("quarter", 150000), e("half", 300000), e("three_quarters", 450000)] })])!;
  assert.equal(one.reached, false);
  assert.equal(one.title, "ثلاثة أرباع الطريق في «قسط البيت»");
  assert.match(one.body, /بقي 150,000 ل\.س/);
  assert.deepEqual(one.seen, [{ goal: "g1", kinds: ["three_quarters", "half", "quarter"] }], "all three are marked seen by the one moment");
  const two = arrival([goal({ events: [e("half", 300000)] }), goal({ id: "g2", title: "هاتف جديد", is_primary: false, events: [e("reached", 600000)] })])!;
  assert.equal(two.reached, true); assert.equal(two.title, "اكتمل «هاتف جديد»"); assert.match(two.body, /هدف آخر/);
  assert.equal(two.seen.length, 2);
  assert.equal(two.key, arrival([goal({ id: "g2", title: "هاتف جديد", is_primary: false, events: [e("reached", 600000)] }), goal({ events: [e("half", 300000)] })])!.key);
  assert.notEqual(one.key, two.key);
});

test("the next step comes from records: her decision first, waiting named as outside her hands, otherwise a new order", () => {
  const followup = home({ balance: { yours: 2, customer: 0, delivery: 1, stock: 0, admin: 0 }, actions: [
    { id: "order_followup:a", kind: "decision", control: "yours", order_id: "o1", order_no: 1042, source: "order_followup", at: "2026-12-19T08:00:00Z" },
    { id: "order_followup:b", kind: "decision", control: "yours", order_id: "o2", order_no: 1050, source: "order_followup", at: "2026-12-19T09:00:00Z" },
    { id: "stock_hold:c", kind: "stock", control: "stock", order_id: "o3", order_no: 1051, source: "stock_hold", at: "2026-12-21T09:00:00Z" }] });
  const step = nextStep(followup, goal());
  assert.equal(step.kind, "followup");
  assert.equal(step.title, "تابعي طلب رقم 1042"); assert.match(step.reason, /طلب آخر/);
  const waiting = nextStep(home({ balance: { yours: 0, customer: 1, delivery: 3, stock: 1, admin: 0 } }), goal());
  assert.equal(waiting.kind, "waiting"); assert.equal(waiting.title, "طلباتكِ المفتوحة (5) تسير في طريقها");
  assert.match(waiting.reason, /3 مع الكابتن · 1 بانتظار موعد العميل · 1 بانتظار المخزون/); assert.match(waiting.reason, /لا شيء منها ينتظر منكِ/);
  const fresh = nextStep(home(), null);
  assert.deepEqual([fresh.kind, fresh.cta], ["new_order", "طلب جديد"]);
  assert.deepEqual(controlRows({ yours: 2, customer: 0, delivery: 3, stock: 0, admin: 1 }).map((r) => [r.key, r.count, r.hers]),
    [["yours", 2, true], ["delivery", 3, false], ["admin", 1, false]]);
});

test("a goals page from an older or odd server never crashes and never shows what it was not given", () => {
  const off = readGoalsHome({ enabled: false });
  assert.deepEqual([off.enabled, off.goals, off.limit, off.plans.length, off.baseline.mean_profit], [false, [], 5, 3, null]);
  assert.equal(readGoalsHome(null).enabled, false);
  const h = home({ goals: [{ id: "a", state: "active" }, { id: "b", state: "archived" }, { title: "no id" }, { id: "c", state: "paused", is_primary: true }] });
  assert.deepEqual([activeGoals(h).map((g) => g.id), archivedGoals(h).map((g) => g.id), primaryGoal(h)?.id], [["a", "c"], ["b"], "c"]);
  assert.equal(canAddGoal(h), true); assert.equal(canAddGoal({ ...h, limit: 2 }), false);
  assert.equal(primaryGoal(home()), null);
  const d = readGoalDetails({ goal: { id: "a" }, rows: [{ order_no: 7, amount: 20000, state: "partly_reversed", reversal: { amount: -5000, at: "x", reason: "مرتجع جزئي" } }, { state: "odd" }], waiting: [{ order_no: 9, amount: 10000 }] });
  assert.deepEqual([d.rows[0].reversal?.amount, d.rows[1].state, d.rows[1].reversal, d.waiting[0].amount, d.changes], [-5000, "confirmed", null, 10000, []]);
});

test("the editor accepts any digits, says the first problem in her words, and offers periods that make sense", () => {
  assert.deepEqual(["٦٠٠٬٠٠٠", "600,000", "۶۰۰ ۰۰۰", "ل.س", ""].map(typedNumber).map((n) => (Number.isNaN(n) ? "nan" : n)), [600000, 600000, 600000, "nan", "nan"]);
  const draft: GoalDraft = { title: "قسط البيت", reason: "", icon: "home", metric: "profit", target: "600,000", starts_on: "2026-12-20", ends_on: "2027-01-18" };
  assert.equal(draftProblem(draft, "2026-12-20", false), null);
  assert.equal(draftProblem({ ...draft, title: "  " }, "2026-12-20", false), "اكتبي اسماً قصيراً لهدفكِ");
  assert.equal(draftProblem({ ...draft, target: "0" }, "2026-12-20", false), "اكتبي قيمة الهدف برقم أكبر من صفر");
  assert.equal(draftProblem({ ...draft, ends_on: "2026-12-10" }, "2026-12-20", false), "نهاية الفترة قبل بدايتها");
  assert.equal(draftProblem({ ...draft, starts_on: "2026-11-01", ends_on: "2026-12-10" }, "2026-12-20", false), "نهاية الفترة مضت");
  assert.equal(draftProblem({ ...draft, starts_on: "2026-11-01", ends_on: "2026-12-10" }, "2026-12-20", true), null, "an old goal can still be renamed");
  assert.equal(draftProblem({ ...draft, ends_on: "2028-01-18" }, "2026-12-20", false), "الفترة سنة واحدة على الأكثر");
  assert.equal(draftProblem({ ...draft, reason: "س".repeat(141) }, "2026-12-20", false), "سبب الهدف حتى 140 حرفاً");
  assert.deepEqual(periodPresets("2026-12-20").map((p) => [p.key, p.ends_on]), [["month", "2026-12-31"], ["30", "2027-01-18"], ["90", "2027-03-19"]]);
  assert.deepEqual(periodPresets("2026-12-28").map((p) => p.key), ["30", "90"], "two days to the end of the month is not a month goal");
  assert.deepEqual(periodPresets("bad"), []);
});

test("the story carries no figure of her income unless she chooses, and her rhythm has no chain to break", () => {
  const g = goal({ confirmed: 600000, remaining: 0, percent: 100, reached_at: "2026-12-24T09:00:00Z" });
  assert.equal(storyText(g, false), "حققتُ هدفي «قسط البيت» مع NatureCare 🌿");
  assert.match(storyText(g, true), /600,000 ل\.س/);
  assert.equal(rhythmLine([]), "لم تختاري أياماً بعد؛ كل يوم تعملين فيه يُحسب.");
  assert.equal(rhythmLine([4, 0, 2, 2]), "أيامكِ: الأحد، الثلاثاء، الخميس");
  assert.equal(rhythmLine([0, 1, 2, 3, 4, 5, 6]), "كل أيام الأسبوع");
});

test("the server's change log (one record per save, the private reason left out) reads as one line per changed field", () => {
  const d = readGoalDetails({ goal: { id: "a", metric: "profit" }, changes: [
    { at: "2026-12-12T21:30:00Z", before: { title: "قسط البيت", icon: "home", target: 600000, ends_on: "2026-12-31" }, after: { title: "قسط البيت", icon: "home", target: 800000, ends_on: "2027-01-15" } },
    { at: "2026-12-05T08:00:00Z", before: { title: "بيت", icon: "target", target: 600000, ends_on: "2026-12-31" }, after: { title: "قسط البيت", icon: "home", target: 600000, ends_on: "2026-12-31" } },
    { at: "2026-12-02T08:00:00Z", before: { title: "بيت", icon: "target", target: 600000, ends_on: "2026-12-31" }, after: { title: "بيت", icon: "target", target: 600000, ends_on: "2026-12-31" } },
    "odd"] });
  assert.deepEqual(d.changes.map((c) => [c.field, c.before, c.after]), [["target", "600000", "800000"], ["ends_on", "2026-12-31", "2027-01-15"],
    ["title", "بيت", "قسط البيت"], ["icon", "target", "home"], ["reason", null, null]]);
  const lines = d.changes.map((c) => changeLine(c, "profit", "2026-12-20"));
  assert.deepEqual(lines, ["القيمة: من 600,000 ل.س إلى 800,000 ل.س", "نهاية الفترة: من 31 كانون الأول إلى 15 كانون الثاني 2027",
    "الاسم: من «بيت» إلى «قسط البيت»", "تغيّر رمز الهدف", "عُدّل سبب الهدف (يبقى خاصاً بكِ)"]);
  assert.equal(changeLine({ at: "", field: "target", before: "40", after: "50" }, "orders", "2026-12-20"), "القيمة: من 40 طلباً إلى 50 طلباً");
  assert.equal(instantDay("2026-12-12T21:30:00Z"), "2026-12-13", "a late evening in UTC is the next day in Damascus");
  assert.equal(instantDay("nonsense"), "");
  // The older flat form still reads.
  assert.deepEqual(readGoalDetails({ goal: { id: "a" }, changes: [{ at: "x", field: "target", before: "1", after: "2" }] }).changes, [{ at: "x", field: "target", before: "1", after: "2" }]);
});

test("the card names one state: upcoming, running, paused, reached, or ended kindly at its percentage", () => {
  assert.equal(cardState(goal()), "running");
  assert.equal(cardState(goal({ phase: "upcoming" })), "upcoming");
  assert.equal(cardState(goal({ state: "paused" })), "paused");
  assert.equal(cardState(goal({ phase: "ended", percent: 80 })), "ended");
  assert.equal(cardState(goal({ phase: "ended", percent: 100, reached_at: "2026-12-24T09:00:00Z" })), "reached", "a reached goal stays reached after its period");
  assert.equal(cardState(goal({ state: "paused", percent: 100, reached_at: "2026-12-24T09:00:00Z" })), "reached");
  assert.equal(endedLine(goal({ phase: "ended", percent: 80 })), "انتهت الفترة عند 80%");
  assert.deepEqual([ROW_STATE.confirmed, ROW_STATE.partly_reversed, ROW_STATE.reversed], ["مؤكد", "مرتجع جزئياً", "مرتجع"]);
});

test("a path only pre-fills the editor from her own last thirty days, and suggests no figure when she has none", () => {
  const start = pathStart("start", "2026-12-20", baseline);
  assert.deepEqual([start.metric, start.starts_on, start.ends_on, start.target], ["profit", "2026-12-20", "2027-01-18", "240,000"]);
  assert.equal(pathStart("growth", "2026-12-20", baseline).target, "280,000", "a step above her rhythm");
  assert.equal(pathStart("returning", "2026-12-20", baseline).target, "240,000");
  const empty = pathStart("growth", "2026-12-20", { ...baseline, orders: 0, profit: 0, mean_profit: null });
  assert.deepEqual([empty.target, empty.title], ["", ""], "nothing invented without a baseline");
  const g = goal({ reason: "أول دفعة" });
  assert.deepEqual(editDraft(g), { title: "قسط البيت", reason: "أول دفعة", icon: "home", metric: "profit", target: "600,000", starts_on: "2026-12-01", ends_on: "2026-12-31" });
  const again = renewDraft(g, "2027-01-02");
  assert.deepEqual([again.title, again.target, again.starts_on, again.ends_on], ["قسط البيت", "600,000", "2027-01-02", "2027-02-01"], "the same length of period, from today");
  assert.deepEqual(draftInput({ ...editDraft(g), title: "  قسط البيت ", target: "٦٠٠٬٠٠٠" }), { title: "قسط البيت", reason: "أول دفعة", icon: "home", metric: "profit", target: 600000, starts_on: "2026-12-01", ends_on: "2026-12-31" });
});

test("what was shown is marked seen in the copy, and the tools say where they stand in a few words", () => {
  const e = (kind: string, seen = false) => ({ kind, at: "2026-12-10T10:00:00Z", value: 1, target: 2, seen });
  const h = home({ goals: [{ id: "g1", state: "active", events: [e("quarter"), e("half")] }, { id: "g2", state: "active", events: [e("quarter")] }] });
  const after = markSeen(h, [{ goal: "g1", kinds: ["quarter", "half"] }]);
  assert.deepEqual(after.goals.map((x) => x.events.map((v) => v.seen)), [[true, true], [false]]);
  assert.equal(arrival(after.goals)?.seen.length, 1);
  const plans = (on: number) => home({ plans: ["followup_due", "postpone_day", "stock_wait"].map((rule, i) => ({ rule, enabled: i < on })) }).plans;
  assert.deepEqual([0, 1, 2, 3].map((n) => plansSummary(plans(n))), ["لا خطة مفعّلة بعد", "خطة واحدة مفعّلة", "خطتان مفعّلتان", "3 خطط مفعّلة"]);
  const req = (closed: boolean) => ({ id: String(Math.random()), reason: "stock", created_at: "2026-12-10T10:00:00Z", closed_at: closed ? "2026-12-11T10:00:00Z" : null });
  assert.equal(supportSummary(home().support), "مشرفتكِ تقرأ السبب وملاحظتكِ فقط");
  assert.equal(supportSummary(home({ support: [req(false), req(true)] }).support), "طلب واحد مفتوح");
  assert.equal(supportSummary(home({ support: [req(true)] }).support), "لا طلب مفتوح الآن");
  const reached = goal({ confirmed: 600000, remaining: 0, percent: 100, reached_at: "2026-12-24T22:30:00Z" });
  assert.match(storyLines(reached, "2026-12-26")[0], /وصلتِ في 25 كانون الأول: 25 يوماً/, "the day she arrived is a Damascus day");
});

test("company goals count only the supervisor's own deliveries and distinguish a filled winner quota from a shortfall", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const goal: Goal = { id: "sales", title: "أسبوع المبيعات", metric: "team_orders", progress: 10, target: 10, contribution: 10,
    eligible: true, ends_at: "2026-12-20T12:00:00Z", reward: "هدية", minimum_contribution: 4, seller_role: "supervisor" };
  const entry = companyPreview(goal, undefined, now, false);
  assert.equal(entry.progressDetail?.unit, "طلباتكِ المسلَّمة");
  assert.match(entry.rule!, /طلباتكِ الشخصية وحدها/);
  assert.match(entry.context!, /الحد الأدنى/);
  assert.match(companyPreview({ ...goal, seller_role: undefined }, undefined, now, false).rule!, /مجموع طلبات الفريق/);
  const closed = companyPreview({ ...goal, winner_available: false }, undefined, now, false);
  assert.deepEqual([closed.state, closed.meaning], ["اكتمل عدد الفائزات", "info"]);
  assert.equal(companyPreview({ ...goal, winner_available: false, claim_id: "already" }, undefined, now, false).state, "طُلِبت الجائزة");
});
