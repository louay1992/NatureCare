import test from "node:test";
import assert from "node:assert/strict";
import type { PricingBook, PricingRow } from "../src/live/supervisor/pricing.ts";
import { categoryName, pinDetails, pinExample, priceScope } from "../src/live/supervisor/pricingWorkspace.ts";

const item: PricingRow = {
  id: "p1", category: "عناية", category_id: "skin", name: "مرطّب", base: 1750, before: 1943,
  family: false, margin: 11, custom: false, locked: false,
};
const book: PricingBook = {
  team_id: "team", team: "دمشق", min: 5, max: 15, margin: 11, revision: "initial",
  products: [item, { ...item, id: "p2", family: true, locked: true }, { ...item, id: "p3", category_id: "hair" }],
  locked_categories: ["hair"], templates: [],
  catalog: { products: [], categories: [{ id: "skin", name: "عناية" }, { id: "hair", name: "عناية" }], provinces: [], areas: [] },
};

test("the pricing toolbar counts a pinned family once and keeps two identically named categories separate", () => {
  assert.deepEqual(priceScope(book, ""), { name: "كل المنتجات", pinned: false, count: 3, editable: 1, protectedCount: 2 });
  assert.deepEqual(priceScope(book, "skin"), { name: "عناية", pinned: false, count: 2, editable: 1, protectedCount: 1 });
  assert.deepEqual(priceScope(book, "hair"), { name: "عناية", pinned: true, count: 1, editable: 0, protectedCount: 1 });
  const both = { ...book, locked_categories: ["skin", "hair"] };
  assert.equal(priceScope(both, "skin").protectedCount, 2);
  assert.equal(categoryName({ ...book, catalog: { ...book.catalog, categories: [] } }, "skin"), item.category);
  assert.equal(priceScope(book, "deleted").count, 0);
  assert.notEqual(categoryName(book, "deleted"), categoryName(book, ""));
});

test("pin confirmations distinguish product and category locks and allow releasing a stale pin", () => {
  const locked = { ...book, locked_categories: ["skin"] };
  const release = pinDetails(locked, { kind: "category", id: "skin", locked: false });
  assert.equal(release.scope?.count, 2);
  assert.match(release.note, /منفردة/);
  const also = pinDetails(locked, { kind: "product", id: "p2", locked: false });
  assert.equal(also.product?.family, true);
  assert.match(also.note, /تصنيفه/);
  const outside = { ...book, products: [{ ...item, before: null }] };
  for (const [kind, id] of [["product", "p1"], ["category", "skin"]] as const) {
    assert.equal(pinDetails(outside, { kind, id, locked: true }).invalid, true);
    assert.equal(pinDetails(outside, { kind, id, locked: false }).invalid, false);
  }
  assert.equal(pinDetails(book, { kind: "product", id: "p1", locked: true }).invalid, false);
});

test("the default pin preserves a rate and an amount snapshot uses the current rounded unit profit", () => {
  const product = { kind: "product" as const, id: "p1", locked: true };
  const percentage = pinDetails(book, product);
  assert.equal(percentage.mode, "rate");
  const amount = pinDetails(book, { ...product, mode: "amount" });
  assert.equal(amount.mode, "amount");
  assert.equal(amount.amount, 193);
  assert.equal(amount.invalid, false);
  assert.equal(pinDetails(book, { kind: "category", id: "skin", locked: true, mode: "amount" }).invalid, false);
});

test("the product example compares a 50 SYP pin on a 600 SYP base when the base rises to 900", () => {
  const product = { ...item, base: 600, before: 650, margin: 50 / 600 * 100 };
  assert.deepEqual(pinExample(book, product, "amount"), { base: 900, current: 50, profit: 50, available: true, whole: true });
  assert.deepEqual(pinExample(book, product, "rate"), { base: 900, current: 50, profit: 75, available: true, whole: true });
  assert.deepEqual(pinExample({ ...book, min: 6 }, product, "amount"), { base: 900, current: 50, profit: 50, available: false, whole: true });
  assert.equal(pinExample(book, { ...product, before: null }, "rate"), null);
});

test("an amount pin requires a valid exact profit with a whole price on every row including independent product locks", () => {
  const category = { kind: "category" as const, id: "skin", locked: true };
  const pin = { ...category, mode: "amount" as const };
  const rounded = { ...item, id: "small", locked: true, base: 101, margin: 5, before: 106 };
  const small = { ...book, products: [item, rounded] };
  assert.equal(pinDetails(small, category).invalid, false);
  assert.equal(pinDetails(small, pin).invalid, true);
  assert.equal(pinDetails({ ...book, products: [{ ...item, base: 0, before: 0 }] }, pin).invalid, true);
  assert.equal(pinDetails({ ...book, products: [item, { ...rounded, before: null }] }, category).invalid, true);
  assert.equal(pinDetails({ ...book, products: [] }, category).invalid, true);
  assert.equal(pinDetails({ ...book, products: [] }, { ...category, locked: false }).invalid, false);
});

test("the profit can complement a fractional base but the marketer price must always be whole", () => {
  const product = { ...item, base: 600.25, before: 650 };
  const change = { kind: "product" as const, mode: "amount" as const, locked: true, id: "p1" };
  const pin = pinDetails({ ...book, products: [product] }, change);
  assert.equal(pin.invalid, false);
  assert.equal(pin.amount, 49.75);
  const old = { ...product, before: 650.25 };
  assert.equal(pinDetails({ ...book, products: [old] }, change).invalid, true);
  assert.deepEqual(pinExample(book, product, "amount"), { base: 900.38, current: 49.75, profit: 49.75, available: false, whole: false });
  const slow = { ...item, margin: 6.5, before: 1864 };
  assert.equal(pinDetails({ ...book, products: [slow] }, change).amount, 114);
});

test("releasing an invalid amount pin shows its original value and the underlying category's mode", () => {
  const pinned: PricingBook = {
    ...book, locked_categories: ["skin"], category_modes: { skin: "rate" },
    products: [{ ...item, before: null, locked: true, pin_mode: "amount", pinned_amount: 51.27 }],
  };
  const detail = pinDetails(pinned, { kind: "product", id: "p1", locked: false });
  assert.equal(detail.mode, "amount");
  assert.equal(detail.categoryMode, "rate");
  assert.equal(detail.amount, 51.27);
  assert.equal(detail.blocked, 1);
  assert.equal(detail.invalid, false);
  assert.match(detail.note, /سيعود المنتج/);
  assert.doesNotMatch(detail.warning, /هامش الفريق/);
  const last = pinDetails({ ...pinned, locked_categories: [] }, { kind: "product", id: "p1", locked: false });
  assert.match(last.warning, /هامش الفريق/);
  assert.equal(last.invalid, false);
  const category = pinDetails({ ...pinned, category_modes: { skin: "amount" } }, { kind: "category", id: "skin", locked: false });
  assert.equal(category.mode, "amount");
  assert.equal(category.invalid, false);
});
