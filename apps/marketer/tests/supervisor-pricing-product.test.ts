import assert from "node:assert/strict";
import test from "node:test";
import type { PricingBook, PricingRow } from "../src/live/supervisor/pricing.ts";
import { productPricing } from "../src/live/supervisor/pricingProductModel.ts";

const row: PricingRow = {
  id: "family", name: "زيت", category_id: "hair", category: "شعر", base: 600, before: 660,
  family: true, margin: 10, custom: true, locked: false,
};
const book: PricingBook = {
  team_id: "A", team: "فريق", min: 5, max: 15, margin: 8, revision: "r1", locked_categories: [],
  products: [row], templates: [], catalog: { products: [], categories: [], provinces: [], areas: [] },
};

test("a product's page reads its price and offers no way to type one", () => {
  const view = productPricing(book, row, false);
  assert.deepEqual([view.profit, view.rate, view.locked, view.lockNote, view.problem], [60, 10, false, "", ""]);
  assert.equal(productPricing(book, { ...row, base: 700, before: 762 }, false).rate, 8.9);
  for (const key of ["plan", "reset", "choices", "enabled"]) assert.equal(key in view, false);
});

test("a stopped price names its cause and where to fix it, and never becomes a selling price", () => {
  const free = productPricing(book, { ...row, before: null }, false);
  assert.equal(free.profit, null);
  assert.match(free.problem, /ساعدني/);
  const both = { ...book, locked_categories: ["hair"] };
  const pinned: PricingRow = { ...row, locked: true, pin_mode: "amount", pinned_amount: 110.25, before: null };
  const view = productPricing(both, pinned, false);
  assert.equal(view.pinned, 110.25);
  assert.match(view.lockNote, /مبلغ ثابت.*التصنيف/);
  assert.match(view.problem, /كسر ليرة/);
  assert.match(productPricing(both, { ...pinned, pinned_amount: 200 }, false).problem, /غير صالح/);
});

test("a category's pin protects its products and says so, and hidden amounts leave no figure", () => {
  const both = { ...book, locked_categories: ["hair"], category_modes: { hair: "rate" as const } };
  const view = productPricing(both, row, false);
  assert.deepEqual([view.locked, view.categoryLocked], [true, true]);
  assert.match(view.lockNote, /نسبة ثابتة ضمن هذا التصنيف/);
  const hidden = productPricing(book, { ...row, locked: true, pin_mode: "amount", pinned_amount: 60 }, true);
  assert.deepEqual([hidden.profit, hidden.rate, hidden.pinned], [null, null, null]);
  assert.doesNotMatch(JSON.stringify(hidden), /60|660/);
});
