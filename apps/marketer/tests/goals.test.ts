import assert from "node:assert/strict";
import test from "node:test";
import {
  activeGoals, addDays, archivedGoals, arrival, calendarDay, canAddGoal, controlRows, daysCount, draftProblem, goalBar, goalFigures, goalFit,
  deliveredCount, goalPace, goalReached, goalTimeLine, nextStep, ordersCount, periodPresets, primaryGoal, readGoal, readGoalDetails, readGoalsHome, rhythmLine,
  selfComparison, simulate, simulateExtra, storyText, suggestedTargets, typedNumber, type Baseline, type GoalDraft,
} from "../src/live/goals/model.ts";

const goal = (extra: Record<string, unknown> = {}) => readGoal({
  id: "g1", title: "قسط البيت", reason: "أول دفعة", icon: "home", metric: "profit", target: 600000, starts_on: "2026-12-01", ends_on: "2026-12-31",
  state: "active", is_primary: true, phase: "running", days_total: 31, days_left: 12, confirmed: 390000, orders: 19, expected: 90000, expected_orders: 2,
  remaining: 210000, percent: 65, reached_at: null, events: [], ...extra });
const baseline: Baseline = { days: 30, orders: 12, profit: 240000, mean_profit: 20000, previous: { orders: 9, profit: 150000 } };
const home = (extra: Record<string, unknown> = {}) => readGoalsHome({ enabled: true, challenges_enabled: false, role: "marketer", today: "2026-12-20",
  goals: [], limit: 5, balance: { yours: 0, customer: 0, delivery: 0, stock: 0, admin: 0 }, actions: [], baseline, profile: { path: null, rhythm: [] },
  plans: [], support: [], ...extra });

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
