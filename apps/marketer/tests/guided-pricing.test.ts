import test from "node:test";
import assert from "node:assert/strict";
import type { Product } from "../src/live/model.ts";
import {
  analyse,
  batchSize,
  buildLine,
  decode,
  draftOf,
  drop,
  filterScope,
  impact,
  payload,
  plans,
  quote,
  recent,
  recommend,
  rounded,
  ruleSet,
  samples,
  scopeFor,
  split,
  validate,
  type Params,
  type Snapshot,
} from "../src/live/storefront/guidedPricing.ts";
import { saleUnits } from "../src/live/storefront/personalPricePlan.ts";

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
test("six independent comparisons, reverse targets, post-cap ties and a changed last plan", () => {
  const p = unit(1),
    all = plans(book);
  assert.deepEqual(
    all.map((v) => quote(p, v, 0).amount),
    [100, 200, 300, 50, 150, 400],
  );
  assert.equal(recommend(book, 3, [], 0, [{ product: p, gain: 300 }])?.choice.plan.values[1], 15);
  assert.equal(recommend(book, 0, [p], 0)?.choice.plan.name, "50");
  assert.equal(recommend(book, 2, [p], 0)?.choice.plan.name, "400");
  assert.equal(recommend(book, 1, [p], 0)?.gap, 25);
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
  assert.deepEqual(
    filterScope([...all, unit(600)], d, { ...scopeFor(), kind: "new" }).map((p) => p.id),
    ["600"],
  );
  a.allow = new Set(all.map((p) => p.id));
  assert.ok(payload(d, a, impact(all, d, a).apply).rows.every((r) => r.pinned && r.override));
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
  assert.equal(
    filterScope(saleUnits([...all, ...all]), d, { ...scopeFor(), kind: "items", ids: new Set(["0", "1", "2"]) }).length,
    3,
  );
  assert.equal(filterScope(all, d, { ...scopeFor(), kind: "categories", cats: new Set(["0", "1"]) }).length, 34);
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
test("shared fractional edge, Arabic values, invalid and inverted ranges and observed price reversal", () => {
  const { d, a } = setup();
  const x = validate({ name: "خطة", limits: ["١٠٠٠٫٢٥"], values: ["١٥", "10"] });
  assert.equal(x.error, "");
  assert.equal(quote(unit(1, 1000.25), { ...a.choice, plan: x.plan }, 0).index, 0);
  assert.equal(quote(unit(1, 1000.26), { ...a.choice, plan: x.plan }, 0).index, 1);
  for (const limits of [[""], ["-1"], ["0"], ["100", "99"], ["100", "100"]])
    assert.ok(validate({ name: "x", limits, values: ["1", "2", "3"].slice(0, limits.length + 1) }).error);
  const draft = draftOf(a.choice.plan);
  assert.deepEqual(drop(split(draft, 0), 0), draft);
  const stats = analyse([unit(1, 1000), unit(2, 1010)], d, a);
  assert.equal(stats.inversion?.before, 1150);
  assert.equal(stats.inversion?.after, 1111);
  assert.deepEqual(
    stats.tiers.map((t) => t.changed),
    [1, 1],
  );
});
test("5200 prices, disjoint 2000, 2000, 1200 confirmations and stale repeat protection", () => {
  const { d, a } = setup(),
    all = Array.from({ length: 5200 }, (_, i) => unit(i));
  const rows = impact(all, d, a).apply;
  assert.throws(() => payload(d, a, rows));
  const counts = [];
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = payload(d, a, rows.slice(i, i + batchSize));
    counts.push(batch.rows.length);
    for (const r of batch.rows) {
      assert.ok(!d.prefs[r.id]);
      d.prefs[r.id] = [r.amount!, false, "4"];
    }
  }
  assert.deepEqual(counts, [2000, 2000, 1200]);
  assert.equal(impact(all, d, a).apply.length, 0);
});
