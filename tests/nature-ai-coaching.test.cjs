const { test } = require("node:test");
const assert = require("node:assert/strict");
const { answer, newChat } = require("../apps/marketer/src/live/natureAi/conversation.ts");
const { projectQuestion } = require("../apps/marketer/src/live/natureAi/interpret.ts");
const { orderResult, reviewPlan } = require("../apps/marketer/src/live/natureAi/agentReview.ts");
const { catalogSearch } = require("../apps/marketer/src/live/natureAi/catalogSearch.ts");
const index = new Map();
const env = {
  privateAgent: true,
  index,
  catalog: { categories: [], products: [] },
  search: catalogSearch(index, []),
  warda: false,
};
const from = "2026-12-15T21:00:00Z",
  at = "2026-12-22T09:00:00Z";
const report = { days: 7, from, at, total: 0, previous: 2, counts: {}, highlights: [] };

test("a private daily sales plan reads personal orders, not loyalty points or another team", () => {
  for (const q of [
    "حللي أدائي",
    "كيف مبيعاتي هالأسبوع؟",
    "بدي خطة بيع يومية",
    "شو خطة البيع لليوم؟",
    "حللي مبيعاتي واعطيني خطة اليوم",
  ]) {
    const r = answer(q, newChat(), env);
    assert.equal(r.group, "orders", q);
    assert.equal(r.state.review.coach, true, q);
    assert.equal(r.state.review.days, 7, q);
    assert.equal(projectQuestion(q, newChat(), r, ""), undefined);
    assert.equal(answer(q, newChat(), { ...env, disabled: ["orders"] }).tool, undefined);
    assert.equal(answer(q, newChat(), { ...env, privateAgent: false }).state.review, undefined);
  }
  assert.equal(answer("قيّمي أداء فريقي", newChat(), env).tool, undefined);
  assert.equal(answer("قارني أداء فريقي", newChat(), { ...env, warda: true }).tool, "team");
  assert.equal(reviewPlan("حلّلي مبيعاتي هالشهر").days, 30);
  assert.equal(reviewPlan("حللي أدائي اليوم").days, 1);
  assert.equal(reviewPlan("اختصري", reviewPlan("حلّلي مبيعاتي")).coach, true);
  assert.equal(reviewPlan("راجعي طلباتي", reviewPlan("حلّلي مبيعاتي")).coach, undefined);
  assert.equal(reviewPlan("خطة تسعير المنتجات")?.coach, undefined);
});

test("unsupported dates are clarified and never replaced with rolling numbers", () => {
  for (const q of ["حللي أدائي الشهر الماضي", "حللي مبيعاتي خلال ٤٥ يوم", "شو مبيعاتي مبارح"]) {
    const r = answer(q, newChat(), env);
    assert.equal(r.kind, "clarify", q);
    assert.equal(r.state.review, undefined);
    assert.equal(projectQuestion(q, newChat(), r, ""), undefined);
  }
  for (const q of ["قارني أداء فريقي اليوم", "حلّلي أداء فريقي الشهر الماضي"]) {
    const r = answer(q, newChat(), { ...env, warda: true });
    assert.equal(r.kind, "clarify", q);
    assert.equal(r.tool, undefined);
  }
});

test("sales advice differentiates current order status, incomplete period and no sales", () => {
  const plan = reviewPlan("حللي أدائي");
  const empty = orderResult(plan, report);
  assert.match(empty.text, /استقبال الطلبات/);
  assert.match(empty.text, /اليوم لسه ما خلص/);
  assert.equal(empty.cards.length, 0);
  const two = {
    ...report,
    total: 2,
    counts: { no_answer: 1, delivered: 1 },
    highlights: [
      { id: "x", order_no: 1, created_at: from, status: "no_answer", reason: "contact" },
      { id: "y", order_no: 2, created_at: from, status: "delivered" },
    ],
  };
  const result = orderResult(plan, two);
  assert.match(result.text, /بحالة التسليم|حالته.*مسلّم/);
  assert.match(result.text, /إذن|موافقة/);
  assert.match(result.text, /نهاية اليوم/);
  assert.doesNotMatch(result.text, /100%|تراجع|ربحك|نسبة التحويل/);
  assert.equal(result.cards.length, 2);
  assert.equal(orderResult(reviewPlan("اختصري", plan), two).cards.length, 0);
});

const team = {
  teamId: "A",
  period: 7,
  at,
  start: "2026-12-14T21:00:00Z",
  end: "2026-12-21T21:00:00Z",
  summary: {
    active: 10,
    members: 20,
    delivered: 22,
    late: 3,
    newcomers: 0,
    orders: 30,
    leaders: [{ name: "private_name", units: 10 }],
  },
  previous: {
    active: 13,
    members: 20,
    orders: 36,
    start: "2026-12-07T21:00:00Z",
    end: "2026-12-14T21:00:00Z",
  },
};
const coach = (data = team, days = 7, id = "A", now = Date.parse(at)) =>
  require("../apps/marketer/src/live/natureAi/salesCoach.ts").teamCoaching(data, days, id, now);

test("team comparisons use complete adjacent Damascus windows, changes in percentage points and no names", () => {
  const r = coach();
  assert.match(r.text, /انخفضت.*15 نقطة مئوية/);
  assert.match(r.text, /22/);
  assert.match(r.text, /3/);
  assert.match(r.text, /إذن|موافقة/);
  assert.match(r.source, /دمشق/);
  assert.doesNotMatch(JSON.stringify(r), /private_name|سبب|profit|اسم المسوّقة/);
  const up = coach({ ...team, previous: { ...team.previous, active: 3, members: 10 } });
  assert.match(up.text, /ارتفعت.*20 نقطة مئوية/);
  assert.match(up.text, /العضوات/);
  assert.match(coach({ ...team, previous: null }).text, /ما في مقارنة/);
  assert.doesNotMatch(
    coach({ ...team, previous: { ...team.previous, members: 4, active: 2 } }).text,
    /نقطة مئوية|36/,
  );
});

test("team coaching rejects mixed teams, stale, shifted or inconsistent reads and masks small teams", () => {
  for (const data of [
    { teamId: "B" },
    { period: 30 },
    { end: at },
    { at: "unknown" },
    { start: "2026-12-13T21:00:00Z" },
    { summary: { ...team.summary, late: 9 } },
    { summary: { ...team.summary, active: -1 } },
    { summary: { ...team.summary, active: 21 } },
  ])
    assert.throws(() => coach({ ...team, ...data }));
  assert.throws(() => coach(team, 7, "A", Date.parse(at) + 3600000));
  assert.doesNotMatch(
    coach({ ...team, previous: { ...team.previous, end: team.end } }).text,
    /نقطة مئوية|36/,
  );
  assert.doesNotMatch(coach({ ...team, suppressed: true }).text, /\d/);
  assert.doesNotMatch(coach({ ...team, summary: { ...team.summary, members: 4 } }).text, /\d/);
});
