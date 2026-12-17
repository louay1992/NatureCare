import test from "node:test";
import assert from "node:assert/strict";
import { relatedOf, replacementIds, type Product } from "../src/live/model.ts";
import { saleRelations } from "../src/live/storefront/needs.ts";

function item(id: string, price = 100, extra: Partial<Product> = {}): Product {
  return { id, price, name: id, category_id: "one", max_profit: 20, max_order_qty: null, description: "", media: [], ...extra };
}
const source = item("p", 100, { alternatives: ["a", "b", "a", "p", "gone"], complements: ["c", "c"] });
const products = [source, item("unrelated", 1), item("c", 2), item("a", 90), item("b", 50)];
const catalog = { products, categories: [], provinces: [], areas: [] };
const index = new Map(products.map(p => [p.id, p]));
const ids = (list: Product[]) => list.map(p => p.id);

test("cheaper means an approved, available alternative, never a cheaper complement or category peer", () => {
  const rel = relatedOf(catalog, source);
  const result = saleRelations(source, rel, 0);
  assert.deepEqual(ids(result.alternatives), ["a", "b"]);
  assert.deepEqual(ids(result.complements), ["c"]);
  assert.equal(result.cheaper?.id, "b");
  const filtered = saleRelations(source, rel, 0, { products: { b: { state: "out" }, c: { state: "soon" } }, multi_provinces: [] });
  assert.equal(filtered.cheaper?.id, "a");
  assert.deepEqual(filtered.complements, []);
  assert.equal(saleRelations(item("p", 50), rel, 0).cheaper, undefined);
  assert.equal(saleRelations(source, { alternatives: [], complements: [products[2]] }, 0).cheaper, undefined);
});

test("ambiguous pairs in either direction and the same family are suppressed", () => {
  const bad = item("p", 100, { alternatives: ["a","b","c"], complements: ["a","d"] });
  const others = [item("a"), item("b", 90, { complements:["p"] }), item("c", 100, { family:{ id:"p", name:"p", option_name:"color" } }), item("d", 30, { alternatives:["p"] })];
  assert.deepEqual(relatedOf({ ...catalog, products: [bad, ...others] }, bad), { alternatives: [], complements: [] });
});

test("cart respects an empty server answer and never substitutes an arbitrary option", () => {
  assert.deepEqual(replacementIds(source, index, []), []);
  assert.deepEqual(replacementIds(source, index, null), []);
  assert.deepEqual(replacementIds(source, index), ["a","b"]);
  assert.deepEqual(replacementIds(item("unrelated"), index), []);
  assert.deepEqual(replacementIds(undefined, index, ["a"]), []);
  const family = item("f", 70, { family: { id: "f", name: "colors", option_name: "color" } });
  const all = new Map(index).set("f", family).set("d", item("d", 30, { complements: ["p"] }));
  assert.deepEqual(replacementIds(source, all, ["c","a","p","gone","a","f","d","b"]), ["a","b"]);
});
