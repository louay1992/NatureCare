import { test } from "node:test";
import assert from "node:assert/strict";
import { amountRange, bandIndex, bandInversion, ruleRate, savedBandRule, validBands, type BandRule, priceAt, pricingExamples, pricingService, profitAt, readAmount, strategies,
  suggestedRate, unitsForSameProfit, type PricingBook, type PricingPreview, type PricingRule, type Strategy } from "../src/live/supervisor/pricing.ts";

const bounds = { min: 5, max: 15 };
const samples: [number, number, number, number][] = [
  [300, 12, 10, 8], [1000, 11, 9, 7.25], [1500, 10.4, 8.4, 6.8],
  [1750, 10, 8, 6.5], [2000, 9.6, 7.6, 6.2],
  [3000, 9, 7, 5.75], [6000, 8, 6, 5],
];
const keys: Strategy[] = ["balanced", "boost", "fast"];

test("team pricing targets are fixed at the intended prices, with live bounds and steady endpoints", () => {
  assert.deepEqual(strategies.map(s => s.key), keys);
  for (const [price, ...expected] of samples) {
    assert.deepEqual(keys.map((k) => suggestedRate(price, k, bounds)), expected);
    assert.deepEqual(keys.map((k) => suggestedRate(price, k, { min: 9, max: 11 })), expected.map(n => Math.max(9, Math.min(11, n))));
    assert.deepEqual(keys.map((k) => suggestedRate(price, k, { min: 7.23, max: 7.23 })), [7.23, 7.23, 7.23]);
  }
  assert.equal(suggestedRate(250, "balanced", bounds), 12);
  assert.equal(suggestedRate(6200, "boost", bounds), 6);
  assert.deepEqual(keys.map(k => profitAt(1750, suggestedRate(1750, k, bounds))), [175, 140, 114]);
});

test("each cent from 300 to 6000 keeps rates non-increasing, prices whole and non-decreasing", () => {
  for (const key of keys) {
    let last = Infinity, prior = 0, priorPrice = 0;
    for (let cents = 30000; cents <= 600000; cents++) {
      const base = cents / 100;
      const rate = suggestedRate(base, key, bounds);
      const profit = profitAt(base, rate), price = priceAt(base, rate);
      if (!(rate <= last && (cents % 100 !== 0 || profit >= prior) && price >= priorPrice && Number.isInteger(price))) assert.fail([key, base, rate, profit, prior].join("/"));
      last = rate; if (cents % 100 === 0) prior = profit; priorPrice = price;
    }
  }
});

test("amounts do not silently round into a limit and the break-even example never rounds down", () => {
  const limits = { min: 7.5, max: 12.5 };
  assert.deepEqual(amountRange(333, limits), { min: 25, max: 41 });
  assert.equal(readAmount("۲۵", 333, limits), 25);
  assert.equal(readAmount("٤١,٠٠", 333, limits), 41);
  for (const x of ["24.97", "41.63", "30.5", "25.001", "-25", "1e2", "25%"]) assert.equal(readAmount(x, 333, limits), null);
  assert.equal(readAmount("٥٠", 600, bounds), 50);
  assert.equal(priceAt(600, 50 * 100 / 600), 650);
  assert.equal(unitsForSameProfit(175, 140), 13);
  assert.equal(unitsForSameProfit(175, 114), 16);
  assert.equal(unitsForSameProfit(175, 210), 9);
  assert.equal(unitsForSameProfit(175, 0), null);
});

const book = {
  ...bounds, team_id: "A", team: "فريق", margin: 10, revision: "book-1", locked_categories: ["extra"],
  products: [300, 1499.99, 1500, 1600, 1750, 1900, 2000, 2000.01, 6000].map((base, n) => ({
    id: String(n), name: "منتج " + n, category_id: n === 5 ? "extra" : "skin", category: "عناية", family: false,
    base, margin: n === 3 ? 5 : 10, custom: false, locked: n === 2, before: priceAt(base, n === 3 ? 5 : 10),
  })),
  templates: [], catalog: { products: [], categories: [], provinces: [], areas: [] },
} satisfies PricingBook;
const rule: PricingRule = { kind: "strategy", strategy: "boost", coreOnly: true, lowerOnly: true };

test("the middle band and reductions-only compose with pins, categories and a real middle example", () => {
  const summary = pricingExamples(book, "");
  assert.equal(summary.coreCount, 5);
  assert.equal(summary.samples[1].base, 1750);
  assert.deepEqual(pricingExamples(book, "", rule).samples.map(x => x.base), [1750, 2000]);
  assert.equal(pricingExamples(book, "", rule).pinned, 2);
  assert.equal(pricingExamples(book, "skin", rule).pinned, 1);
  assert.equal(pricingExamples(book, "skin", rule).excluded, 1);
  assert.equal(pricingExamples(book, "missing", rule).unlocked, 0);
  assert.equal(pricingExamples({ ...book, min: 9 }, "", rule).clamped, 2);
});

test("preview, template and confirmation requests preserve the category, rules, team and correct revision", async () => {
  const plan = { ...rule, category: "skin" };
  const change = { kind: "save" as const, category: "skin", name: "منتصف الشهر", rule };
  const preview: PricingPreview = { team_id: "A", revision: "preview", rows: [{ id: "4", before: 1925, after: 1890, margin: 8, protected: false }] };
  const log: unknown[] = [];
  const service = pricingService(async <T>(name: string, args?: Record<string, unknown>) => {
    log.push([name, args]);
    return (name === "supervisor_price_plan" ? preview : book) as T;
  });
  const doc = await service.book("A");
  await service.preference(doc, change);
  await service.apply(await service.preview(doc, plan), plan);
  assert.deepEqual(log, [
    ["supervisor_pricing_book", { p_team: "A" }],
    ["supervisor_pricing_preference", { p_team: "A", p_change: change, p_revision: "book-1" }],
    ["supervisor_price_plan", { p_team: "A", p_plan: plan, p_revision: "book-1" }],
    ["supervisor_price_apply", { p_team: "A", p_plan: plan, p_revision: "preview" }],
  ]);
  const bad = (data: unknown) => pricingService(async <T>() => data as T);
  await assert.rejects(bad(book).book("B"), /التحقق/);
  await assert.rejects(bad({ ...book, catalog: null }).book("A"), /المعرض|معرض/);
  await assert.rejects(bad({ ...preview, rows: [] }).preview(doc, plan), /لا توجد/);
});

test("the marketer price rounds once on each unit, includes ties, and never double-rounds", () => {
  for (const [base, rate, result] of [[100, 8.499999, 108], [100, 8.5, 109], [100, 8.500001, 109],
    [50, 15, 58], [50, 14.999, 57], [1750, 6.5, 1864], [1500, 6.8, 1602],
    [1000.5, 0, 1001], [600, 8.333333333333, 650], [9000000000, 1.23, 9110700000]]) {
    assert.equal(priceAt(base, rate), result);
    assert.equal(profitAt(base, rate), result - base);
  }
  assert.equal(3 * priceAt(50, 15), 174);
  assert.equal(readAmount("٣١٫٧٥", 600.25, bounds), 31.75);
  assert.equal(readAmount("٣١", 600.25, bounds), null);
  assert.deepEqual(amountRange(600.25, bounds), { min: 30.75, max: 89.75 });
});

test("six whole-lira bands cover all fractional boundaries, changing the admin presets never silently reprices a saved package", () => {
  const rates = [12, 10, 9, 8, 7, 6];
  const preset: BandRule = { kind: "bands", preset: "balanced", rates };
  assert.equal(bandIndex(0.01), 0);
  assert.equal(bandIndex(7000), 5);
  for (let n = 1; n <= 6; n++) {
    for (const v of [1000 * n - 0.01, 1000 * n, 1000 * n + 0.01, 1000 * n + 1]) {
      const expected = Math.min(5, v > n * 1000 ? n : n - 1);
      assert.equal(bandIndex(v), expected);
      assert.equal(ruleRate(v, preset, book), rates[expected]);
    }
  }
  const presets = { balanced: rates, smart: [10, 8, 7, 6.5, 6, 5], high: [14, 12, 11, 10, 9, 8] };
  assert.equal(validBands(rates, book), true);
  assert.equal(savedBandRule(preset, { ...book, presets }).preset, "balanced");
  assert.deepEqual(savedBandRule(preset, { ...book, presets: { ...presets, balanced: presets.high } }), { ...preset, preset: "custom" });
  for (const data of [[...rates, 1], rates.slice(0, 5), null, new Array(6), ...[4.99, "8", 15.01, 8.123, NaN].map(x => [x, ...rates.slice(1)])]) {
    assert.equal(validBands(data, book), false);
  }
  const draft: BandRule = { kind: "bands", preset: "smart", rates: presets.smart, lowerOnly: true, coreOnly: true };
  assert.deepEqual(pricingExamples(book, "", draft).samples.map(x => x.base), [1750, 2000]);
  const pair = { ...book, products: [1000, 1001].map((base, n) => ({ ...book.products[n], base, before: 1100 + n })) };
  const alert = bandInversion(pair, "", preset);
  assert.deepEqual([alert?.earlier.price, alert?.later.price], [1120, 1101]);
  assert.equal(bandInversion(pair, "", { ...preset, lowerOnly: true }), null);
  assert.equal(bandInversion(pair, "", { ...preset, coreOnly: true }), null);
});

test("band counts exclude zero, while a rounded loss blocks the whole proposal unless it is skipped by reductions-only", () => {
  const values = [0, 0.1, 1500, 1800];
  const set = { ...book, products: values.map((base, n) => ({ ...book.products[0], base, id: String(n), before: Math.ceil(base * 1.15) })) };
  const proposal: BandRule = { kind: "bands", preset: "custom", rates: [10, 8, 7, 6.5, 6, 5] };
  const full = pricingExamples(set, "", proposal);
  assert.deepEqual([full.total, full.blocked, full.excluded, full.unlocked], [3, 1, 0, 2]);
  const lower = pricingExamples(set, "", { ...proposal, lowerOnly: true });
  assert.deepEqual([lower.total, lower.blocked, lower.excluded, lower.unlocked], [3, 0, 1, 2]);
  assert.deepEqual(lower.samples.map(s => s.base), [1500, 1800]);
});
