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
const open = { hidden: false, busy: false };

test("the family editor sends one exact SYP amount, keeps zero valid where allowed and reports the unit difference", () => {
  const view = productPricing(book, row, { ...open, draft: "٥٠" });
  assert.deepEqual(view.plan, { kind: "amount", product: "family", amount: 50 });
  assert.equal(view.unit, 650);
  assert.equal(view.difference, -10);
  assert.equal(view.needed, 12);
  assert.equal(view.inherited, 648);
  assert.deepEqual(view.reset, { kind: "inherit", product: "family" });
  assert.equal(productPricing(book, row, { ...open, draft: "60.00" }).plan, null);
  const zero = productPricing({ ...book, min: 0 }, row, { ...open, draft: "۰" });
  assert.deepEqual(zero.plan, { kind: "amount", product: "family", amount: 0 });
  assert.equal(zero.unit, row.base);
  assert.equal(zero.needed, null);
  for (const draft of ["", "29.99", "90.01", "-1", "60.001", "12%", "60.01", "٤٠٫٥"]) {
    const invalid = productPricing(book, row, { ...open, draft });
    assert.ok(invalid.problem);
    assert.equal(invalid.plan, null);
    assert.equal(invalid.unit, null);
    assert.equal(invalid.difference, null);
  }
  assert.equal(productPricing(book, { ...row, custom: false }, open).reset, null);
  assert.equal(productPricing({ ...book, margin: 18 }, row, open).reset, null);
});

test("the three suggestions sell in whole SYP and manual amounts respect nominal bounds even at the rounding edges", () => {
  const core = { ...row, base: 1750, before: 1900 };
  const presets = productPricing(book, core, open).choices;
  assert.deepEqual(presets.map(({ key, value }) => [key, value]),
    [["balanced", 175], ["boost", 140], ["fast", 114]]);
  for (const { value } of presets) {
    const view = productPricing(book, core, { ...open, draft: String(value) });
    assert.deepEqual(view.plan, { kind: "amount", product: row.id, amount: value });
    assert.equal(view.unit, 1750 + value);
  }
  const constrained = productPricing({ ...book, min: 8, max: 9.5 }, core, open);
  assert.match(constrained.choices.find(c => c.key === "fast")?.note ?? "", /الأدنى/);
  assert.match(constrained.choices.find(c => c.key === "balanced")?.note ?? "", /الأعلى/);
  assert.equal(constrained.choices.find(c => c.key === "boost")?.note, "");
  const limits = { ...book, min: 7.5, max: 9.5 };
  const item = { ...row, base: 333, margin: 9.5, before: 365 };
  const exact = productPricing(limits, item, open);
  assert.equal(exact.unit, 365);
  assert.equal(exact.amount, 32);
  assert.deepEqual(exact.range, { min: 25, max: 31 });
  assert.equal(exact.choices.find(c => c.key === "balanced")?.value, 31);
  assert.equal(productPricing(limits, item, { ...open, draft: "32" }).plan, null);
  const narrow = productPricing({ ...limits, max: 7.5 }, item, open);
  assert.equal(narrow.enabled, false);
  assert.deepEqual(narrow.choices, []);
  assert.match(narrow.problem, /الكاملة/);
  assert.equal(productPricing(book, { ...row, base: 0 }, open).enabled, false);
});

test("a fractional base needs a complementary amount in one-lira steps, including every preset", () => {
  const item = { ...row, base: 600.25 };
  const initial = productPricing(book, item, open);
  assert.deepEqual(initial.range, { min: 30.75, max: 89.75 });
  assert.equal(initial.raw, "59.75");
  assert.equal(initial.whole, false);
  assert.match(initial.hint ?? "", /30\.75.*89\.75.*ليرة/);
  assert.equal(productPricing(book, item, { ...open, draft: "٣١٫٧٥" }).unit, 632);
  for (const draft of ["30.74", "31.50", "٣١", "89.76", "90.75"]) {
    const invalid = productPricing(book, item, { ...open, draft });
    assert.match(invalid.problem, /30\.75/);
    assert.equal(invalid.plan, null);
    assert.equal(invalid.unit, null);
  }
  for (const { value } of initial.choices) {
    const view = productPricing(book, item, { ...open, draft: String(value) });
    assert.equal(view.problem, "");
    assert.ok(Number.isInteger(view.unit));
    assert.equal(view.unit, item.base + value);
  }
  const tiny = { ...row, base: 1.25, before: null };
  const belowBase = productPricing({ ...book, margin: 0, min: 0 }, tiny, open);
  assert.equal(belowBase.inherited, null);
  assert.equal(belowBase.reset, null);
  assert.equal(productPricing(book, { ...row, base: 9999999999, before: null }, open).reset, null);
});

test("a stale amount pin shows the stored amount and no selling price, including under another category pin", () => {
  const both = { ...book, locked_categories: ["hair"], category_modes: { hair: "rate" as const } };
  const blocked: PricingRow = { ...row, locked: true, pin_mode: "amount", pinned_amount: 110.25, before: null };
  const view = productPricing(both, blocked, { ...open, draft: "35" });
  assert.equal(view.pinned, 110.25);
  assert.equal(view.raw, "110.25");
  assert.equal(view.unit, null);
  assert.equal(view.difference, null);
  assert.equal(view.enabled, false);
  assert.equal(view.plan, null);
  assert.equal(view.reset, null);
  assert.deepEqual(view.choices, []);
  assert.match(view.lockNote, /مبلغ ثابت.*المنتج والتصنيف/);
  assert.match(view.problem, /السعر موقوف/);
  const category = productPricing(both, row, open);
  assert.match(category.lockNote, /نسبة ثابتة/);
  assert.equal(category.enabled, false);
  assert.equal(category.unit, row.before);
  const fractionalPin = productPricing(both, { ...blocked, base: 600.25, pinned_amount: 50 }, open);
  assert.equal(fractionalPin.raw, "50");
  assert.match(fractionalPin.problem, /كسر ليرة/);
  const corrected = productPricing(book, { ...row, before: null }, { ...open, draft: "42" });
  assert.equal(corrected.enabled, true);
  assert.deepEqual(corrected.plan, { kind: "amount", product: row.id, amount: 42 });
  assert.equal(corrected.unit, 642);
  assert.equal(corrected.difference, null);
});

test("hiding amounts removes the draft, any stored pin and suggestions, and submitting blocks double actions", () => {
  const fixed: PricingRow = { ...row, locked: true, pin_mode: "amount", pinned_amount: 60 };
  for (const item of [row, fixed, { ...fixed, before: null }]) {
    const hidden = productPricing(book, item, { ...open, draft: "33", hidden: true });
    assert.equal(hidden.raw, "");
    assert.equal(hidden.hint, undefined);
    assert.equal(hidden.pinned, null);
    assert.equal(hidden.unit, null);
    assert.equal(hidden.plan, null);
    assert.equal(hidden.reset, null);
    assert.deepEqual(hidden.choices, []);
  }
  const busy = productPricing(book, row, { ...open, draft: "33", busy: true });
  assert.equal(busy.raw, "33");
  assert.equal(busy.enabled, false);
  assert.equal(busy.plan, null);
  assert.equal(busy.reset, null);
});
