// What the home shows and in which order (src/home.ts), on a full store and on a bare one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogOf } from "../src/catalog.ts";
import { homeShelves, sectionEntries } from "../src/home.ts";
import type { OpenStore, StoreProduct } from "../src/model.ts";
import { OIL, ROSE, SOAP, store } from "./fixture.ts";

const shelves = (s: OpenStore, over: Partial<Parameters<typeof homeShelves>[2]> = {}) => homeShelves(s, catalogOf(s.products), { columns: 2, recent: [], returning: false, ...over });
const many = (count: number, more: (i: number) => Partial<StoreProduct> = () => ({})): StoreProduct[] =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `منتج رقم ${i}`, price: 100 + i, media: [], tags: [], options: [], available: true, category_id: i % 2 ? "a" : "b", ...more(i) }));
const bare = (products: StoreProduct[]): OpenStore => store({ pins: [], picks: [], collections: [], routines: [], offers: [], sections: ["picks", "routines", "collections", "offers", "categories"], category_order: [],
  categories: [{ id: "a", name: "وجه" }, { id: "b", name: "شعر" }], products });

test("her own words lead, and a product appears on one shelf only", () => {
  const out = shelves(store()), ids = out.flatMap((s) => (s.kind === "shelf" ? s.entries.map((e) => e.product.id) : s.kind === "pins" ? s.pins.map((p) => p.entry.product.id) : []));
  assert.equal(out[0].kind, "pins");
  assert.deepEqual(ids.sort(), [ROSE, OIL, SOAP].sort(), "each once");
  assert.ok(out.some((s) => s.kind === "routine"));
});

test("a shelf is two whole rows, and says how many there are in all", () => {
  const out = shelves(bare(many(21))), face = out.find((s) => s.key === "category:a");
  assert.ok(face && face.kind === "shelf");
  assert.equal(face.entries.length, 4);
  assert.equal(face.total, 10);
  assert.deepEqual(face.all, { cat: "a" });
  const three = shelves(bare(many(3, () => ({ category_id: "a" }))))[0];
  assert.ok(three.kind === "shelf" && three.entries.length === 2, "never half a row while there is more");
  const one = shelves(bare(many(1, () => ({ category_id: "a" }))))[0];
  assert.ok(one.kind === "shelf" && one.entries.length === 1, "a category of one product still shows it");
});

test("a bare store is its categories; nothing is invented for it", () => {
  assert.deepEqual(shelves(bare(many(8))).map((s) => s.key), ["category:a", "category:b"]);
  assert.deepEqual(shelves(bare([])), []);
});

test("categories of one product each share a shelf instead of a column of half-empty rows", () => {
  const five = bare(many(5, (i) => ({ category_id: `c${i}` })));
  const small = { ...five, categories: Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, name: `قسم ${i}` })) };
  const [only, ...rest] = shelves(small);
  assert.deepEqual(rest, []);
  assert.ok(only.kind === "shelf" && only.title === "كل المنتجات" && only.entries.length === 4 && only.total === 5);
  assert.deepEqual(only.all, { sec: "all" });
  const mixed = shelves({ ...small, products: [...small.products, ...many(4, (i) => ({ id: `x${i}`, category_id: "c0" }))] });
  assert.deepEqual(mixed.map((s) => s.key), ["category:c0", "alone"]);
  assert.equal(mixed[1].title, "من بقية الأقسام");
});

test("the server's ranking and what is new come before the categories, only when they are real", () => {
  const s = bare(many(12, (i) => ({ ...(i < 3 ? { popular_rank: 3 - i } : {}), ...(i === 11 ? { fresh: true } : {}) })));
  const out = shelves(s);
  assert.equal(out[0].key, "popular");
  assert.deepEqual(out[0].kind === "shelf" && out[0].entries.map((e) => e.product.id), ["p2", "p1"], "by rank");
  assert.ok(!out.some((x) => x.key === "fresh"), "one new product is not a shelf");
  assert.deepEqual(sectionEntries(s, catalogOf(s.products), "fresh")?.entries.map((e) => e.product.id), ["p11"]);
});

test("someone who has been here before starts from what she looked at", () => {
  const s = bare(many(8));
  assert.equal(shelves(s, { recent: ["p3", "p5", "gone"], returning: true })[0].key, "recent");
  assert.ok(!shelves(s, { recent: ["p3", "p5"], returning: false }).some((x) => x.key === "recent"), "not while she is still on her first visit");
  assert.ok(!shelves(s, { recent: ["p3"], returning: true }).some((x) => x.key === "recent"), "one product is not a shelf");
});

test("a collection she gave a cover opens with that product's photo, one without a cover keeps its title", () => {
  const with_ = (cover?: string) => shelves(store({ pins: [], picks: [], routines: [], offers: [], sections: ["collections"], collections: [{ id: "c1", name: "للبشرة", product_ids: [ROSE, SOAP], ...(cover ? { cover } : {}) }] })).find((s) => s.key === "collection:c1");
  const covered = with_(SOAP), plain = with_();
  assert.ok(covered?.kind === "shelf" && covered.cover?.product.id === SOAP);
  assert.ok(plain?.kind === "shelf" && !plain.cover);
  const shown = shelves(store({ picks: [ROSE, SOAP, OIL], routines: [], offers: [], sections: ["picks", "collections"], collections: [{ id: "c1", name: "للبشرة", product_ids: [ROSE], cover: ROSE }] })).find((s) => s.key === "collection:c1");
  assert.ok(shown?.kind === "shelf" && shown.entries.length === 0 && shown.total === 1, "its products are already on the page: the cover alone opens it");
  const hidden = with_(OIL + "-withdrawn");
  assert.ok(hidden?.kind === "shelf" && !hidden.cover, "a cover the store no longer shows is left out");
});
