// «أسعاري»: which products wait for a price, which are pinned and which need her eye.
import test from "node:test";
import assert from "node:assert/strict";
import type { Catalog, Product } from "../src/live/model.ts";
import type { SellerDesk } from "../src/live/pricing/desk.ts";
import { priceGroups } from "../src/live/pricing/priceGroups.ts";
import { agoText, minutesLeft, restoredText } from "../src/live/pricing/words.ts";

const item = (id: string, price: number, extra: object = {}) => ({ id, name: id, price, max_profit: price * 0.2, category_id: "skin", media: [], ...extra }) as unknown as Product;
const desk = (prefs: SellerDesk["prefs"]): SellerDesk => ({ book: { revision: 1, percent: [] }, guidance: { revision: 1, enabled: true, bands: [[null, 10, 15]], skip: [], categories: [], open: [] },
  prefs, undo: null, templates: [], applied: {} });
const groups = (prefs: SellerDesk["prefs"], ...products: Product[]) => {
  const g = priceGroups(desk(prefs), { products } as Pick<Catalog, "products">);
  return Object.fromEntries(Object.entries(g).map(([k, rows]) => [k, rows.map(r => r.card.id)]));
};

test("a saved zero is her price, a missing one waits, and a pin or a price past its limit is listed for her", () => {
  assert.deepEqual(groups({ zero: [0, false, "1"], pin: [100, true, "1"], over: [300, false, "1"] },
    item("zero", 1000), item("none", 1000), item("pin", 1000), item("over", 1000)),
    { waiting: ["none"], pinned: ["pin"], high: ["over"], priced: ["zero", "pin", "over"] });
});

test("a product with options is one row, waiting while any option has no price", () => {
  const family = { id: "f", name: "سيروم", option_name: "الحجم", option_count: 2 };
  const f = item("a", 900, { family, options: [item("a", 900, { option_value: "50", available: true }), item("b", 2500, { option_value: "100", available: true })] });
  assert.deepEqual(groups({ a: [90, false, "1"] }, f).waiting, ["a"]);
  const all = priceGroups(desk({ a: [90, false, "1"], b: [250, true, "1"] }), { products: [f] });
  assert.equal(all.waiting.length, 0);
  assert.deepEqual([all.priced[0].low, all.priced[0].high, all.priced[0].from, all.priced[0].to, all.pinned.length], [90, 250, 900, 2500, 1]);
});

test("a company offer's product waits for a price like any other; a profit saved before the offer is left out", () => {
  const deal = (id: string) => item(id, 1000, { offer: { id: "o" } });
  assert.deepEqual(groups({ during: [100, false, "1", 1000], before: [300, false, "1", 2000] }, deal("none"), deal("during"), deal("before")),
    { waiting: ["none"], pinned: [], high: [], priced: ["during"] });
});

test("the time to undo and the last use are said in plain Arabic", () => {
  assert.deepEqual([600, 61, 60, 1, 0].map(minutesLeft), ["10 دقائق", "دقيقتان", "دقيقة واحدة", "دقيقة واحدة", ""]);
  const now = Date.parse("2026-12-25T12:00:00Z");
  assert.match(agoText(null, now), /لم يُستخدم/);
  assert.match(agoText("2026-12-25T11:59:50Z", now), /الآن/);
  assert.match(restoredText(38, 2), /رجع سعر 38 منتجاً، وبقي منتجان/);
});
