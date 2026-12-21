const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  stepFor,
  displayDay,
  displayDuration,
  destination,
  fundingDecision,
  prioritiesFor,
  pricingChange,
  sameStep,
} = require("../apps/marketer/src/live/natureAi/initiative.ts");
const time = Date.parse("2026-12-21T09:00:00Z");
const base = {
  level: "balanced",
  night: true,
  sleeping: false,
  revision: 1,
  muted: [],
  at: new Date(time).toISOString(),
  until: new Date(time + 600000).toISOString(),
};
const order = { kind: "order", id: "A", no: 101, at: base.at, tag: "A1" };
const goal = {
  kind: "goal",
  id: "G",
  confirmed: 8,
  pending: 2,
  target: 10,
  days: 2,
  metric: "orders",
  primary: true,
  tag: "G1",
  end: "2026-12-22",
  before: null,
};
const price = { kind: "price", id: "B", tag: "B1", price: 90, base: 80, cap: 25, profit: 20, locked: false };
const products = new Map([["B", { id: "B", name: "خيار", price: 90, max_profit: 25 }]]);
const steps = (events, change = {}, home = true) =>
  prioritiesFor({ ...base, ...change, events }, products, time, home);
test("ط١ · one urgent callback takes priority, with an editable safe service sentence", () => {
  const cards = steps([goal, price, { ...order, note: "private" }, order]);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].event.tag, order.tag);
  assert.doesNotMatch(cards[0].message, /private|101/);
  assert.match(cards[0].message, /وقت/);
});
test("ط٢ · no implied assignment, while muted or without an open callback", () => {
  assert.deepEqual(steps([]), []);
  assert.deepEqual(steps([order], { muted: ["order"] }), []);
  assert.equal(steps([price, goal], { level: "quiet" }).length, 0);
});
test("ط٣ · preparing a handoff alone cannot close a task", () => {
  const f = { ...base, events: [order] };
  const copied = structuredClone(f);
  assert.ok(stepFor(order, products, time).message);
  assert.ok(sameStep(order, f, 1));
  assert.deepEqual(f, copied);
});
test("ط٤ · closing a case or changing recipient invalidates the previous handoff", () => {
  assert.equal(sameStep(order, { ...base, events: [] }, 1), false);
  assert.equal(sameStep(order, { ...base, events: [{ ...order, tag: "A2" }] }, 1), false);
});
test("ر١ · genuine 80 to 90 comparison including caps and loss", () => {
  assert.deepEqual(pricingChange(80, 20, 90, 25), { old: 100, margin: 10, keepPrice: true, keepMargin: 110 });
  assert.equal(pricingChange(80, 20, 90, 12).keepMargin, null);
  assert.equal(pricingChange(80, 20, 101, 20).keepPrice, false);
  assert.equal(pricingChange(80, 0.2, 80.1, 10).margin, 0.1);
});
test("ر٢ · a pin stays a pin, old design gets a warning", () => {
  const pinned = Object.freeze({ ...price, locked: true });
  assert.match(steps([pinned])[0].why, /مثبّت/);
  assert.match(steps([pinned])[0].title, /التصميم/);
});
test("ر٣ · timestamp and selected SKU govern offer visibility", () => {
  const product = { ...products.get("B"), offer: {} };
  const map = new Map([["B", product]]);
  const offer = { ...price, kind: "offer", end: base.until };
  assert.ok(stepFor(offer, map, time));
  assert.ok(!stepFor(offer, map, Date.parse(base.until)));
  assert.ok(!stepFor({ ...offer, id: "other" }, map, time));
  assert.ok(!stepFor(price, map, time));
});
test("ر٤ · deny stale prices or sessions and malformed numbers", () => {
  assert.deepEqual(steps([{ ...price, cap: 99 }]), []);
  assert.deepEqual(steps([price], { until: base.at }), []);
  assert.equal(pricingChange(80, 20, NaN, 25), undefined);
});
test("هـ١ · pending items do not count as deliveries", () => {
  const step = steps([goal])[0];
  assert.match(step.title, /٢|2|طلبين/);
  assert.match(step.why, /المعلّق/);
  assert.match(step.details, /المتابعات/);
});
test("هـ٢ · corrected progress changes the plan without inventing a return reason", () => {
  const step = steps([{ ...goal, confirmed: 7, before: 8, days: 1 }])[0];
  assert.match(step.title, /3/);
  assert.match(step.details, /المهلة/);
  assert.match(step.why, /نزل/);
  assert.doesNotMatch(step.why, /مرتجع/);
});
test("هـ٣ · reached is not an issued reward or another nudge", () => {
  const done = { ...goal, confirmed: 10 };
  assert.deepEqual(steps([done]), []);
  assert.match(steps([done], {}, false)[0].details, /تأكيد إصدارها/);
});
test("هـ٤ · stale team or settings cannot replay a selected step", () => {
  assert.equal(sameStep(goal, { ...base, events: [{ ...goal, id: "T2" }] }, 1), false);
  assert.equal(sameStep(goal, { ...base, events: [goal] }, 2), false);
});
test("manual, quiet window, explicit review and three priorities", () => {
  const events = [goal, order, order, price];
  assert.deepEqual(steps(events, { level: "manual" }), []);
  assert.deepEqual(steps(events, { sleeping: true }), []);
  assert.deepEqual(
    steps(events, { level: "manual" }, false).map((s) => s.event.tag),
    ["A1", "B1", "G1"],
  );
});
test("Syrian directions clarify profits, normalize Arabic order digits and never accept a raw route", () => {
  assert.deepEqual(destination("فرجيني الطلب ٤٨٢١"), { ref: 4821 });
  assert.equal(destination("وين أرباحي"), "gain");
  assert.equal(destination("ودّيني لأهدافي"), "goal");
  assert.equal(destination("https://example.test"), "unknown");
});
test("funding screen checks evidence, combined demand and net margin per delivered order", () => {
  assert.match(fundingDecision(30, 12, 14, "ready"), /18/);
  assert.match(fundingDecision(30, 12, 22, "ready"), /ما بيحافظ/);
  assert.match(fundingDecision(30, 12, 14, "busy"), /أجّلي/);
  assert.match(fundingDecision(30, 12, 14, "unknown"), /ناقصة/);
});
test("weekly training checks for an outage and does not infer a seller's motives", () => {
  const { teamFocus } = require("../apps/marketer/src/live/natureAi/initiative.ts");
  const sample = { members: 5, active: 0, orders: 0, late: 0, newcomers: 0 };
  assert.equal(teamFocus({ ...sample, members: 4 }), undefined);
  assert.match(teamFocus(sample).lesson, /استقبال الطلبات/);
  assert.match(teamFocus({ ...sample, newcomers: 2 }).invite, /أول طلب/);
  assert.match(teamFocus({ ...sample, newcomers: 2, late: 1 }).lesson, /العطل/);
});
test("editorial idea uses a real rank, drops unavailable options and makes no stock claim", () => {
  const { sellingIdea } = require("../apps/marketer/src/live/natureAi/initiative.ts");
  const p = { id: "X", name: "عبوة", price: 40, description: "لا تكرري هذا" };
  assert.equal(sellingIdea(new Map([["X", p]]), time), undefined);
  const idea = sellingIdea(
    new Map([
      ["X", { ...p, popular_rank: 2 }],
      ["Y", { ...p, id: "Y", available: false, popular_rank: 1 }],
    ]),
    time,
  );
  assert.equal(idea.id, "X");
  assert.doesNotMatch(idea.story, /متوفر|تكرري/);
});

test("a repeat cannot reset the one-hour clock, mask a new event or reuse stale data", () => {
  const end = time + 86400000;
  const first = displayDay([], order.tag, time, end);
  assert.equal(first.compact, false);
  const again = displayDay(first.recent, order.tag, time + 40000, end);
  assert.equal(again.compact, true);
  assert.deepEqual(again.recent, first.recent);
  assert.equal(displayDay(first.recent, "new", time + 1, end).compact, false);
  assert.equal(displayDay(first.recent, order.tag, time + 3600000, end).compact, false);
  assert.equal(displayDay(first.recent, order.tag, time + 5, time + 6).compact, false);
  const limited = displayDay(
    [null, ...Array(80).fill({ ...first.recent[0], name: "private" })],
    "new",
    time,
    end,
  );
  assert.equal(limited.recent.length, 24);
  assert.doesNotMatch(JSON.stringify(limited), /private/);
});
test("an active card ends at quiet time, goal deadline, offer deadline or consent expiry", () => {
  const at = "2026-12-21T17:59:54Z",
    now = Date.parse(at);
  const f = { ...base, at, until: new Date(now + 3600000).toISOString() };
  assert.equal(displayDuration(f, order, now), 6000);
  assert.equal(displayDuration({ ...f, night: false }, order, now), 120000);
  assert.equal(displayDuration({ ...f, at: "2026-12-21T18:00:00Z" }, order, now + 6000), 0);
  assert.equal(displayDuration({ ...f, until: new Date(now + 4000).toISOString() }, order, now), 4000);
  assert.equal(displayDuration(f, { kind: "offer", end: new Date(now + 3000).toISOString() }, now), 3000);
  assert.equal(
    displayDuration(
      { ...base, night: false, until: "2026-12-23T00:00:00Z" },
      goal,
      Date.parse("2026-12-22T20:59:55Z"),
    ),
    5000,
  );
});
