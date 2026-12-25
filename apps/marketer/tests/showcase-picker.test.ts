// The one product picker of the store (owner's brief, 25 December 2026): an offer's product, a gift, a collection, a step.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Product } from "../src/live/model.ts";
import { findRows, giftRow, giftRows, offerRow, pickRows, placeRow, toggleChoice } from "../src/live/showcase/pickerModel.ts";
import type { ShowcaseLine } from "../../../packages/naturecare-ui/src/showcase.ts";

const card = (id: string, name: string, extra: Partial<Product> = {}): Product =>
  ({ id, name, price: 100, max_profit: 50, category_id: "care", description: "", media: [], max_order_qty: 5, ...extra }) as Product;
const line = (id: string, price: number, profit: number | null, extra: Partial<ShowcaseLine> = {}): ShowcaseLine => ({
  id, category_id: "care", status: profit == null ? "no_profit" : "ready", live: true, price, max_profit: 500, profit,
  customer_price: profit == null ? null : price + profit, published_profit: null, live_price: null, offer: false, skus: [], ...extra });
const sizes = card("sizes", "شامبو", { family: { id: "fam", name: "شامبو", option_name: "الحجم" }, options: [
  { id: "sizes", option_value: "250 مل" }, { id: "s2", option_value: "500 مل" }] as never });
const catalog = { products: [card("bare", "زيت الأرگان"), card("rose", "ماء الورد"), sizes, card("oil", "زيت اللوز", { category_id: "oils", available: false } as never), card("soap", "صابون الغار")] };
const lines = [line("bare", 10, null), line("rose", 100, 20), line("fam", 30, 5, { skus: [{ id: "a" }, { id: "b" }] as never }), line("oil", 40, 5), line("soap", 15, 5)];
const rows = pickRows(catalog, lines);
const at = (id: string) => rows.find((r) => r.id === id)!;

test("one row per product or family, what her customers see first, in the catalogue's order", () => {
  assert.deepEqual(rows.map((r) => r.id), ["rose", "fam", "oil", "soap", "bare"]);
  assert.deepEqual([at("fam").options, at("rose").options, at("oil").inStock, at("bare").shown], ["خياران", "", false, false]);
});

test("the search reads Arabic the way it is typed, inside the category she chose, and keeps the order", () => {
  const find = (q: string, c = "") => findRows(rows, c, q).map((r) => r.id);
  assert.deepEqual(find("ماء الوَرد"), ["rose"]);
  assert.deepEqual(find("ارگان"), ["bare"]);
  assert.deepEqual(find("٥٠٠"), ["fam"]);
  assert.deepEqual(find("زيت"), ["oil", "bare"]);
  assert.deepEqual(find("زيت", "oils"), ["oil"]);
  assert.deepEqual(find("لا شيء"), []);
  assert.equal(findRows(rows, "", "  "), rows);
});

test("each use says why a product cannot be chosen", () => {
  assert.deepEqual(offerRow(at("bare"), new Set()), { note: "بحاجة لتسعير", warn: true, off: true });
  assert.deepEqual(offerRow(at("rose"), new Set(["rose"])), { note: "عليه عرض منكِ", off: true });
  assert.deepEqual(offerRow(at("rose"), new Set()), {});
  assert.deepEqual(placeRow(at("bare")), { note: "بحاجة لتسعير", warn: true });
  const paid = line("rose", 100, 20);
  assert.equal(giftRow(at("rose"), paid, 1).off, true);
  assert.equal(giftRow(at("fam"), paid, 3).off, true);
  assert.equal(giftRow(at("oil"), paid, 3).note, "نفد حالياً");
  assert.deepEqual(giftRow(at("soap"), paid, 1), { note: "يغطيها ربحكِ" });
  assert.deepEqual(giftRow(at("soap"), line("rose", 100, 8), 1), { note: "تحتاج قطعتين مدفوعتين", warn: true });
  assert.equal(giftRow(at("soap"), line("rose", 100, 4), 1).off, true);
  assert.equal(giftRows(rows, paid, 1)[0].id, "soap");
});

test("fast taps never add a product twice nor pass the room that is left", () => {
  const already = new Set(["a"]);
  let chosen: string[] = [];
  for (const id of ["a", "b", "c", "d"]) chosen = toggleChoice(chosen, id, already, 2);
  assert.deepEqual(chosen, ["b", "c"]);
  assert.deepEqual(toggleChoice(chosen, "b", already, 2), ["c"]);
});
