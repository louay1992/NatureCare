import test from "node:test";
import assert from "node:assert/strict";
import type { Product } from "../src/live/model.ts";
import {
  buildLine,
  decode,
  impact,
  plans,
  quote,
  recent,
  recommend,
  rounded,
  ruleSet,
  samples,
  type Params,
  type Snapshot,
} from "../src/live/storefront/guidedPricing.ts";

const tier = (x: number) => ({ name: String(x), limits: [1000], values: [x + 5, x] });
const book = { revision: 3, percent: [5, 10, 15].map(tier), amount: [50, 150, 400].map(tier) };
const unit = (i: number, price = 2000) =>
  ({ id: String(i), name: "قطعة " + i, price, max_profit: 1000, category_id: String(i % 3) }) as Product;
function setup() {
  const d: Snapshot = decode({
    book,
    guidance: { revision: 1, enabled: false, skip: [], open: [], categories: [], bands: [] },
    prefs: {},
  });
  const a: Params = {
    policy: ruleSet(d, []),
    step: 0,
    choice: plans(book)[1],
    op: "plan",
    allow: new Set(),
    avoidLoss: false,
    decision: "keep",
  };
  return { d, a };
}
test("only the three rate plans, never a flat amount: comparisons, reverse targets, post-cap ties and a changed last plan", () => {
  const p = unit(1),
    all = plans(book);
  assert.deepEqual(
    all.map((v) => quote(p, v, 0).amount),
    [100, 200, 300],
  );
  assert.equal(recommend(book, 3, [], 0, [{ product: p, gain: 300 }])?.choice.plan.values[1], 15);
  assert.equal(recommend(book, 0, [p], 0)?.choice.plan.name, "5");
  assert.equal(recommend(book, 2, [p], 0)?.choice.plan.name, "15");
  assert.equal(recommend(book, 1, [p], 0)?.choice.plan.name, "10");
  assert.equal(recommend(book, 3, [], 50, [{ product: { ...p, max_profit: 80 }, gain: 80 }])?.gap, 0);
  assert.deepEqual(
    samples([unit(2, 2000), unit(3, 5000), unit(1, 500)]).map((x) => x.price),
    [500, 2000, 5000],
  );
  const { d } = setup();
  d.last = { ...all[0], revision: 2, rounding: 50 };
  assert.equal(recent(d)?.changed, false);
  d.last.plan = tier(9);
  assert.equal(recent(d)?.changed, true);
});
test("zero is priced, all 588 locked still have proposed prices and remain selectable", () => {
  const { d, a } = setup(),
    all = Array.from({ length: 588 }, (_, i) => unit(i));
  for (const p of all) d.prefs[p.id] = [0, true, "3"];
  const result = impact(all, d, a);
  assert.equal(result.frozen.length, 588);
  assert.ok(result.rows.every((r) => r.amount === 200 && r.prev === 0));
  assert.equal(result.apply.length, 0);
  a.allow = new Set(all.map((p) => p.id));
  assert.equal(impact(all, d, a).apply.length, 588);
  assert.equal(buildLine(all[0], d, { ...a, op: "free" }).amount, 0);
  assert.equal(buildLine(all[0], d, { ...a, op: "remove" }).amount, null);
});
test("50 includes two offers and eight pins, only three overrides, exclusive effect groups, avoid loss", () => {
  const { d, a } = setup(),
    all = Array.from({ length: 50 }, (_, i) => unit(i));
  for (let i = 0; i < 8; i++) d.prefs[i] = [0, true, "1"];
  for (let i = 8; i < 10; i++) all[i].offer = {} as Product["offer"];
  d.prefs[21] = [400, false, "3"];
  const initial = impact(all, d, a);
  assert.equal(initial.apply.length, 40);
  assert.equal(initial.apply[0].group, "down");
  a.allow = new Set(["1", "2", "3"]);
  const result = impact(all, d, a);
  assert.equal(result.apply.length, 43);
  assert.equal(result.counts.locked, 5);
  assert.equal(result.counts.offer, 2);
  assert.equal(
    Object.values(result.counts).reduce((x, y) => x + y, 0),
    50,
  );
  assert.equal(impact(all, d, { ...a, avoidLoss: true }).apply.length, 42);
});
test("nearest allowed customer total and correct fractional gain", () => {
  for (const [before, after] of [
    [1473, 1450],
    [2186, 2200],
    [3942, 3950],
  ])
    assert.equal(rounded(1000, before - 1000, 5000, 50).amount + 1000, after);
  for (const step of [0, 10, 25, 50, 100]) assert.equal(rounded(990.5, 9.5, 10, step).amount, 9.5);
  assert.deepEqual(rounded(1000, 80, 80, 100), { amount: 80, blocked: true });
  assert.deepEqual(rounded(1010, 3, 100, 50), { amount: 3, blocked: true });
});
