// The two automatic catalogue rankings (docs/offers-variants-plan.ar.md, phase 1): «وصل حديثاً» from each product's
// `fresh` flag and «الأكثر طلباً» from its `popular_rank`, both sent by commerce_catalog (20261207010000). The server sends
// no sales figures; an older cached catalogue has neither field, and then nothing is ranked, tagged or offered.
import assert from "node:assert/strict";
import test from "node:test";
import type { Catalog, Product } from "../src/live/model.ts";
import { catalogueResults, isFresh, popularRank, rankingTags, sorts, sortsFor } from "../src/live/storefront/catalogue.ts";
import { bestSellers, homeRails, newArrivals, railCardWidth, railEntrance, rankingWindow } from "../src/live/storefront/productsHome.ts";

const product = (id: string, extra: Partial<Product> = {}): Product =>
  ({ id, name: `منتج ${id}`, category_id: "skin", description: "", price: 100000, max_profit: 30000, max_order_qty: 5, media: [], ...extra });

const catalog: Catalog = {
  provinces: [], areas: [], categories: [{ id: "skin", name: "العناية بالبشرة" }, { id: "hair", name: "العناية بالشعر" }],
  rankings: { new_days: 30, popular_days: 30, popular_count: 12 },
  products: [
    product("a", { popular_rank: 3 }),
    product("b", { fresh: true }),
    product("c", { popular_rank: 1, fresh: true }),
    product("d"),
    product("e", { fresh: true, category_id: "hair" }),
    product("f", { popular_rank: 2 }),
    product("g", { popular_rank: null, fresh: false }),
  ],
};
const ids = (items: Product[]) => items.map((item) => item.id);

test("a missing, empty or malformed ranking is no ranking (an older cached catalogue has neither field)", () => {
  assert.equal(popularRank(product("x")), undefined);
  assert.equal(popularRank(product("x", { popular_rank: null })), undefined);
  for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "2" as unknown as number]) {
    assert.equal(popularRank(product("x", { popular_rank: bad })), undefined, `rank ${String(bad)}`);
  }
  assert.equal(popularRank(product("x", { popular_rank: 4 })), 4);
  assert.equal(isFresh(product("x")), false);
  assert.equal(isFresh(product("x", { fresh: "true" as unknown as boolean })), false, "only a real true is fresh");
  assert.equal(isFresh(product("x", { fresh: true })), true);
});

test("«وصل حديثاً» keeps the catalogue's order (the app is never told when a product arrived)", () => {
  assert.deepEqual(ids(newArrivals(catalog)), ["b", "c", "e"]);
  assert.deepEqual(newArrivals({ ...catalog, products: catalog.products.map(({ fresh: _fresh, ...rest }) => rest) }), []);
});

test("«الأكثر طلباً» lists the ranked products by rank, first first; equal ranks keep the catalogue's order", () => {
  assert.deepEqual(ids(bestSellers(catalog)), ["c", "f", "a"]);
  const tie: Catalog = { ...catalog, products: [product("p", { popular_rank: 2 }), product("q", { popular_rank: 1 }), product("r", { popular_rank: 2 })] };
  assert.deepEqual(ids(bestSellers(tie)), ["q", "p", "r"]);
  assert.deepEqual(bestSellers({ ...catalog, products: [product("z")] }), []);
});

test("the catalogue's sort offers «الأحدث» and «الأكثر طلباً» (and phase 2's «العروض أولاً») beside the old four, which keep their places", () => {
  assert.deepEqual(sorts.map((sort) => sort.key), ["default", "new", "popular", "offers", "low", "high", "name"]);
  assert.equal(sorts.find((sort) => sort.key === "new")?.label, "الأحدث");
  assert.equal(sorts.find((sort) => sort.key === "popular")?.label, "الأكثر طلباً");
});

test("«الأحدث» puts the new products first and «الأكثر طلباً» the ranked ones by rank; the rest follow in catalogue order", () => {
  const all = (sort: "new" | "popular" | "default") => ids(catalogueResults(catalog, "", "", { onlyFavorites: false }, sort, new Set()));
  assert.deepEqual(all("new"), ["b", "c", "e", "a", "d", "f", "g"]);
  assert.deepEqual(all("popular"), ["c", "f", "a", "b", "d", "e", "g"]);
  assert.deepEqual(all("default"), ["a", "b", "c", "d", "e", "f", "g"]);
  // The sort works inside a category and a search like the others.
  assert.deepEqual(ids(catalogueResults(catalog, "hair", "", { onlyFavorites: false }, "new", new Set())), ["e"]);
  // Nothing ranked (an older catalogue): the catalogue's own order, unchanged.
  const bare: Catalog = { ...catalog, products: [product("m"), product("n"), product("o")] };
  assert.deepEqual(ids(catalogueResults(bare, "", "", { onlyFavorites: false }, "popular", new Set())), ["m", "n", "o"]);
  assert.deepEqual(ids(catalogueResults(bare, "", "", { onlyFavorites: false }, "new", new Set())), ["m", "n", "o"]);
});

test("the sheet offers a ranking sort only when the catalogue holds it, and never hides the one in use", () => {
  assert.deepEqual(sortsFor(catalog, "default").map((sort) => sort.key), ["default", "new", "popular", "low", "high", "name"]);
  const bare: Catalog = { ...catalog, products: [product("m"), product("n")] };
  assert.deepEqual(sortsFor(bare, "default").map((sort) => sort.key), ["default", "low", "high", "name"]);
  assert.deepEqual(sortsFor(bare, "popular").map((sort) => sort.key), ["default", "popular", "low", "high", "name"]);
  const onlyNew: Catalog = { ...catalog, products: [product("m", { fresh: true })] };
  assert.deepEqual(sortsFor(onlyNew, "default").map((sort) => sort.key), ["default", "new", "low", "high", "name"]);
});

test("a card's tags: the best seller (gold) before «جديد» (green); a compact row shows one, and the best seller wins", () => {
  const both = product("c", { popular_rank: 1, fresh: true });
  assert.deepEqual(rankingTags(both), [
    { kind: "popular", label: "الأكثر طلباً", tone: "gold", rank: 1, accessibilityLabel: "الأكثر طلباً، المرتبة الأولى" },
    { kind: "new", label: "جديد", tone: "brand", accessibilityLabel: "منتج جديد" },
  ]);
  assert.deepEqual(rankingTags(both, { compact: true }).map((tag) => tag.kind), ["popular"]);
  assert.deepEqual(rankingTags(product("b", { fresh: true }), { compact: true }).map((tag) => tag.kind), ["new"]);
  assert.deepEqual(rankingTags(product("d")), []);
  // The place is shown for the first three only; further down it is «من الأكثر طلباً» for a screen reader.
  assert.equal(rankingTags(product("x", { popular_rank: 2 }))[0].accessibilityLabel, "الأكثر طلباً، المرتبة الثانية");
  assert.equal(rankingTags(product("x", { popular_rank: 3 }))[0].rank, 3);
  assert.deepEqual(rankingTags(product("x", { popular_rank: 7 }))[0], { kind: "popular", label: "الأكثر طلباً", tone: "gold", accessibilityLabel: "من الأكثر طلباً" });
});

test("inside a rail the card leaves out the tag its rail already says", () => {
  const both = product("c", { popular_rank: 1, fresh: true });
  assert.deepEqual(rankingTags(both, { omit: "new" }).map((tag) => tag.kind), ["popular"]);
  assert.deepEqual(rankingTags(both, { omit: "popular" }).map((tag) => tag.kind), ["new"]);
  assert.deepEqual(rankingTags(product("b", { fresh: true }), { omit: "new" }), []);
});

test("the entry's rails: «وصل حديثاً» then «الأكثر طلباً», each opening the list with its own sort; an empty one is left out", () => {
  const rails = homeRails(catalog);
  assert.deepEqual(rails.map((rail) => [rail.key, rail.title, rail.sort, ids(rail.items), rail.total]), [
    ["new", "وصل حديثاً", "new", ["b", "c", "e"], 3],
    ["popular", "الأكثر طلباً", "popular", ["c", "f", "a"], 3],
  ]);
  assert.equal(rails[0].window, "آخر 30 يوماً");
  assert.deepEqual(homeRails({ ...catalog, products: [product("a", { popular_rank: 1 })] }).map((rail) => rail.key), ["popular"]);
  assert.deepEqual(homeRails({ ...catalog, products: [product("m"), product("n")] }), []);
  // A rail is a preview: at most `limit` products, the full count kept for its label.
  const many: Catalog = { ...catalog, products: Array.from({ length: 14 }, (_, index) => product(`n${index}`, { fresh: true })) };
  const [rail] = homeRails(many, 10);
  assert.equal(rail.items.length, 10);
  assert.equal(rail.total, 14);
  // An older catalogue without the windows: the rails still show, without a window to name.
  const { rankings: _rankings, ...unnamed } = catalog;
  assert.equal(homeRails(unnamed)[0].window, undefined);
});

test("the window under a rail's title is counted in Arabic («آخر يوم»، «آخر يومين»، «آخر 7 أيام»، «آخر 30 يوماً»)", () => {
  assert.equal(rankingWindow(1), "آخر يوم");
  assert.equal(rankingWindow(2), "آخر يومين");
  assert.equal(rankingWindow(7), "آخر 7 أيام");
  assert.equal(rankingWindow(10), "آخر 10 أيام");
  assert.equal(rankingWindow(30), "آخر 30 يوماً");
  assert.equal(rankingWindow(100), "آخر 100 يوم");
  assert.equal(rankingWindow(365), "آخر 365 يوماً");
  assert.equal(rankingWindow(undefined), undefined);
  assert.equal(rankingWindow(0), undefined);
});

test("a rail's card shows the next one peeking at the edge, so the row reads as one to swipe", () => {
  // 390 wide, two grid columns: two cards and part of a third.
  const phone = railCardWidth(390, 2, 12);
  assert.ok(phone > 130 && phone < 160, `phone card ${phone}`);
  assert.ok(2 * phone + 10 * 2 < 390 - 24 && 3 * phone + 10 * 2 > 390 - 24, "two whole cards and part of a third");
  // One grid column (a narrow window or large text): one card and a clear part of the next.
  const narrow = railCardWidth(320, 1, 10);
  assert.ok(narrow + 10 < 300 && narrow > 150, `narrow card ${narrow}`);
  // A tablet keeps its cards close to the grid's own width.
  const tablet = railCardWidth(820, 3, 16);
  assert.ok(tablet > 190 && tablet < 240, `tablet card ${tablet}`);
  assert.equal(Number.isInteger(phone) && Number.isInteger(narrow) && Number.isInteger(tablet), true);
});

test("the rails arrive as one wave: right to left, shrinking gaps, the second rail just behind, all within the product-UI budget", () => {
  // Kit tokens: duration.enter 280ms for the lead, duration.stagger 45ms.
  const first = [0, 1, 2, 3, 4, 7].map((card) => railEntrance(0, card));
  const second = [0, 1, 2, 3].map((card) => railEntrance(1, card));
  assert.deepEqual(first[0], { delay: 0, duration: 280, rise: 10 }, "the first card of the first rail leads");
  const gaps = first.slice(0, 4).map((step, index, all) => (index ? step.delay - all[index - 1].delay : 0)).slice(1);
  assert.ok(gaps.every((gap, index) => gap >= 25 && gap <= 45 && (!index || gap < gaps[index - 1])), `shrinking gaps ${gaps}`);
  // Only the first four cards move apart; the rest arrive with the fourth.
  assert.deepEqual(first[4], first[3]);
  assert.deepEqual(first[5], first[3]);
  // The later cards travel less and settle sooner.
  assert.ok(first.slice(0, 4).every((step, index, all) => !index || (step.rise < all[index - 1].rise && step.duration < all[index - 1].duration)));
  // The second rail overlaps the first by one stagger and rises less.
  assert.equal(second[0].delay, 45);
  assert.ok(second[0].rise < first[0].rise);
  const end = Math.max(...[...first, ...second].map((step) => step.delay + step.duration));
  assert.ok(end <= 380, `the whole wave is done in ${end}ms`);
});

test("the arrivals rail, its full list and the home preview use the server rank without duplicating 5,200 cards", async () => {
  const { arrivalsOnly, byFresh } = await import("../src/live/storefront/catalogue.ts");
  const { arrivals } = await import("../src/live/storefront/homeStage.ts");
  const large = { ...catalog, products: Array.from({ length: 5200 }, (_, i) =>
    product(String(i), { fresh: i < 17, fresh_rank: i < 17 ? 17 - i : null })) };
  const full = arrivalsOnly(large);
  assert.equal(full.products.length, 17);
  assert.equal(homeRails(large)[0].items.length, 10);
  assert.deepEqual(ids(arrivals(large)), ["16","15","14"]);
  assert.deepEqual(ids(full.products.slice(0, 10)), ids(homeRails(large)[0].items));
  assert.equal(byFresh(large.products).length, 5200);
  assert.equal(large.products[0].id, "0");
});
