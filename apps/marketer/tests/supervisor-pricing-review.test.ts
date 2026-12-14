import test from "node:test";
import assert from "node:assert/strict";
import { pricingExamples, type PricingBook, type PricingPlan, type PricingPreview } from "../src/live/supervisor/pricing.ts";
import { reviewedPrices } from "../src/live/supervisor/pricingReviewModel.ts";

const common = { category_id: "skin", category: "عناية", family: false, name: "منتج", locked: false, custom: false, margin: 10 };
const book: PricingBook = {
  team: "فريق", team_id: "team", min: 5, max: 15, margin: 10, revision: "book", templates: [],
  catalog: { products: [], categories: [], provinces: [], areas: [] }, locked_categories: ["care"],
  products: [
    { ...common, id: "cream", base: 50, before: 55 },
    { ...common, id: "serum", base: 600, before: 672, margin: 12, custom: true, family: true },
    { ...common, id: "pin", base: 1800, before: 1980, locked: true, custom: true },
    { ...common, id: "blocked", base: 1950.35, before: null, category_id: "care", pin_mode: "amount" },
  ],
};
const plan: PricingPlan = { kind: "percent", rate: 11, category: null };
const preview: PricingPreview = {
  team_id: "team", revision: "server-plan", rows: [
    { id: "cream", before: 55, margin: 11, after: 56, protected: false },
    { id: "serum", before: 672, margin: 11, after: 666, protected: false },
    { id: "pin", before: 1980, margin: 10, after: 1980, protected: true },
    { id: "blocked", before: null, margin: 10, after: null, protected: true },
  ],
};

test("a whole-team percent plan counts unlocked overrides once and keeps suspended pins and family roots", () => {
  const view = reviewedPrices(book, plan, preview);
  assert.equal(view.valid, true);
  assert.deepEqual(view.counts, { all: 4, up: 1, down: 1, pinned: 2, same: 0, new: 0, custom: 1 });
  assert.equal(pricingExamples(book, "", plan).custom, view.counts.custom);
  assert.equal(view.rows[1].product.family, true);
  assert.equal(view.rows[3].change.after, null);
});

test("incomplete, stale, out-of-scope, misrounded, duplicated and unlocked reviews never enable confirmation", () => {
  const [cream, serum, pin, blocked] = preview.rows;
  for (const rows of [[cream], [cream, cream, pin, blocked], [cream, serum, { ...pin, after: 1998 }, blocked],
    [{ ...cream, after: 55 }, serum, pin, blocked], [cream, serum, pin, { ...blocked, protected: false }],
    [cream, { ...serum, margin: 11.01 }, pin, blocked], [cream, { ...serum, before: 670 }, pin, blocked]]) {
    assert.equal(reviewedPrices(book, plan, { ...preview, rows }).valid, false);
  }
  assert.equal(reviewedPrices(book, plan, { ...preview, team_id: "other" }).valid, false);
  assert.equal(reviewedPrices(book, plan, { ...preview, revision: "" }).valid, false);
  const scope = { ...plan, category: "skin" } as PricingPlan;
  assert.equal(reviewedPrices(book, scope, { ...preview, rows: [cream, serum, pin] }).valid, true);
  assert.equal(reviewedPrices(book, scope, { ...preview, rows: [cream, serum, blocked] }).valid, false);
});

test("a precise profit converts to a repeating rate, and inheritance restores only a real override", () => {
  const row = { ...preview.rows[1], after: 650, margin: 8.333333333333 };
  const doc = { ...preview, rows: [row] };
  const amount: PricingPlan = { kind: "amount", amount: 50, product: "serum" };
  assert.equal(reviewedPrices(book, amount, doc).valid, true);
  assert.equal(reviewedPrices(book, { ...amount, amount: 49 }, doc).valid, false);
  assert.equal(reviewedPrices(book, amount, { ...doc, rows: [{ ...row, margin: 8.33 }] }).valid, false);
  assert.equal(reviewedPrices(book, { kind: "inherit", product: "serum" },
    { ...doc, rows: [{ ...row, after: 660, margin: 10 }] }).valid, true);
  assert.equal(reviewedPrices(book, { kind: "inherit", product: "cream" },
    { ...doc, rows: [{ ...preview.rows[0], after: 55, margin: 10 }] }).valid, false);
});

test("a reductions-only plan keeps pinned rows, omits unchanged prices and includes real reductions", () => {
  const bands: PricingPlan = { kind: "bands", category: null, preset: "custom", rates: [10, 9, 8, 7, 6, 5], lowerOnly: true };
  const rows = [{ ...preview.rows[1], margin: 10, after: 660 }, ...preview.rows.slice(2)];
  const result = reviewedPrices(book, bands, { ...preview, rows });
  assert.equal(result.valid, true);
  assert.deepEqual([result.counts.pinned, result.counts.down, result.counts.custom], [2, 1, 1]);
  assert.equal(reviewedPrices(book, bands, { ...preview, rows: [
    { ...preview.rows[0], after: 55, margin: 10 }, ...rows.slice(1)] }).valid, false);
});
