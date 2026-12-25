import { test } from "node:test";
import assert from "node:assert/strict";
import { amountRange, priceAt, profitAt, savedBandRule, type BandRule, type PricingBook } from "../src/live/supervisor/pricing.ts";
import { teamDesk, tierOf, TEAM_LIMITS, type TeamBook } from "../src/live/pricing/desk.ts";

const bounds = { min: 5, max: 15 };
const book = {
  ...bounds, team_id: "A", team: "فريق", margin: 10, revision: "book-1", locked_categories: ["extra"],
  products: [300, 1499.99, 1500, 1600, 1750, 1900, 2000, 2000.01, 6000].map((base, n) => ({
    id: String(n), name: "منتج " + n, category_id: n === 5 ? "extra" : "skin", category: "عناية", family: false,
    base, margin: n === 3 ? 5 : 10, custom: false, locked: n === 2, before: priceAt(base, n === 3 ? 5 : 10),
  })),
  templates: [], catalog: { products: [], categories: [], provinces: [], areas: [] },
} satisfies PricingBook;

test("the marketer price rounds once on each unit, includes ties, and never double-rounds", () => {
  for (const [base, rate, result] of [[100, 8.499999, 108], [100, 8.5, 109], [100, 8.500001, 109],
    [50, 15, 58], [50, 14.999, 57], [1750, 6.5, 1864], [1500, 6.8, 1602],
    [1000.5, 0, 1001], [600, 8.333333333333, 650], [9000000000, 1.23, 9110700000]]) {
    assert.equal(priceAt(base, rate), result);
    assert.equal(profitAt(base, rate), result - base);
  }
  assert.equal(3 * priceAt(50, 15), 174);
  assert.deepEqual(amountRange(600.25, bounds), { min: 30.75, max: 89.75 });
});

test("six whole-lira bands cover all fractional boundaries, changing the admin presets never silently reprices a saved package", () => {
  const rates = [12, 10, 9, 8, 7, 6];
  const preset: BandRule = { kind: "bands", preset: "balanced", rates };
  assert.equal(tierOf(TEAM_LIMITS, 0.01), 0);
  assert.equal(tierOf(TEAM_LIMITS, 7000), 5);
  for (let n = 1; n <= 6; n++) {
    for (const v of [1000 * n - 0.01, 1000 * n, 1000 * n + 0.01, 1000 * n + 1]) {
      const expected = Math.min(5, v > n * 1000 ? n : n - 1);
      assert.equal(tierOf(TEAM_LIMITS, v), expected);
    }
  }
  const presets = { balanced: rates, smart: [10, 8, 7, 6.5, 6, 5], high: [14, 12, 11, 10, 9, 8] };
  assert.equal(savedBandRule(preset, { ...book, presets }).preset, "balanced");
  assert.deepEqual(savedBandRule(preset, { ...book, presets: { ...presets, balanced: presets.high } }), { ...preset, preset: "custom" });
  const team: TeamBook = { ...book, presets, library: [], applied: {} };
  const desk = teamDesk(team, "skin"), out = desk.outcome({ limits: TEAM_LIMITS, values: rates });
  assert.deepEqual([out.count + out.kept.same, out.kept.pinned], [7, 1]);
});
