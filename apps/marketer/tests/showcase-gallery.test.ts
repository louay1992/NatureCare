// «معرض الزبائن» on the products gallery (owner, 15 December 2026): the catalogue her customers see, her prices on the
// cards, her picks and collections as rails, her category order, and the bulk pricing of a category.
import { test } from "node:test";
import { customerPreview } from "../src/live/showcase/customerPreview.ts";
import type { ShowcaseState } from "../../../packages/naturecare-ui/src/showcase.ts";
import assert from "node:assert/strict";
import type { Catalog, Product } from "../src/live/model.ts";
import { moveCategory, showcaseGallery } from "../src/live/showcase/showcaseGalleryModel.ts";
import { categoryRow, homeBanner, homeProducts, railCollection, sectionTitle } from "../src/live/storefront/productsHome.ts";
import type { ShowcaseDraft, ShowcaseLine } from "../../../packages/naturecare-ui/src/showcase.ts";

const item = (id: string, category_id: string, price = 100): Product => ({
  id, name: id, category_id, price, max_profit: 30, max_order_qty: null, description: "", media: [{ kind: "image", url: `https://cdn.test/${id}.jpg` }],
});
const catalog: Catalog = {
  areas: [], provinces: [],
  categories: [{ id: "skin", name: "البشرة" }, { id: "oil", name: "الزيوت" }, { id: "empty", name: "فارغ" }],
  products: [item("rose", "skin"), item("musk", "skin"), { ...item("argan", "oil", 90), regular_price: 100 }, item("soap", "skin")],
  collections: [{ id: "admin", name: "حملة الإدارة", kind: "campaign", product_ids: ["rose"] }],
};
const line = (id: string, over: Partial<ShowcaseLine> = {}): ShowcaseLine => ({
  id, category_id: "skin", status: "ready", live: true, price: 100, max_profit: 30, profit: 10, customer_price: 110,
  published_profit: 10, live_price: 110, offer: false, skus: [], ...over,
});
const lines = [
  line("rose"), line("musk", { status: "hidden" }), line("argan", { category_id: "oil", price: 90, customer_price: 100, live_price: 100, offer: true }),
  line("soap", { status: "no_profit", profit: null, customer_price: null, live: false }),
];
const draft: ShowcaseDraft = {
  identity: { display_name: "معرض ميرا", bio: "", welcome: "", cover: "leaf", reply_hours: {} },
  picks: ["argan", "soap", "rose"], hidden: ["musk"], collections: [{ id: "c1", name: "روتين", product_ids: ["musk", "rose"] }],
  category_order: ["oil"], sections: ["collections", "picks", "offers", "categories"],
};

test("the customer's view: only what she will publish, at the customer's price, her categories in her order", () => {
  const view = showcaseGallery(catalog, lines, draft, "customer", "all", false);
  assert.deepEqual(view.home.products.map((p) => [p.id, p.price]), [["rose", 110], ["argan", 100]]);
  assert.deepEqual(view.home.categories.map((c) => c.id), ["oil", "skin"]);
  assert.deepEqual(categoryRow(view.home).items.map((c) => [c.id, c.count]), [["oil", 1], ["skin", 1]]);
  // Never the administration's featured collection: the grid is every product of hers.
  assert.equal(homeBanner(view.home)?.kind, "product");
  assert.equal(sectionTitle(view.home, "").collection, undefined);
  assert.deepEqual(homeProducts(view.home, "", "").map((p) => p.id), ["rose", "argan"]);
  const argan = view.tiles.get("argan")!;
  assert.deepEqual([argan.lines.amount.replace(/\D/g, ""), argan.lines.note.replace(/\D/g, ""), argan.action?.icon, argan.favorite], ["100", "110", "view", "مختاراتي"]);
  assert.equal(view.tiles.get("rose")!.lines.note, "");
});

test("her rails follow her sections, skip what a customer cannot see, and open whole in the list", () => {
  const view = showcaseGallery(catalog, lines, draft, "customer", "all", false);
  assert.deepEqual(view.rails.map((r) => [r.key, r.id, r.title, r.items.map((p) => p.id)]), [
    ["own", "collection:c1", "روتين", ["rose"]],
    ["own", "picks", "مختاراتي", ["argan", "rose"]],
  ]);
  assert.deepEqual(view.list.collections?.map((c) => [c.id, c.product_ids]), [
    [railCollection("collection:c1"), ["rose"]], [railCollection("picks"), ["argan", "rose"]],
  ]);
});

test("«تحرير» keeps every product with what to do on its card, and its filter narrows them", () => {
  const edit = showcaseGallery(catalog, lines, draft, "edit", "all", false);
  assert.deepEqual(edit.home.products.map((p) => p.id), ["rose", "musk", "argan", "soap"]);
  assert.deepEqual(edit.rails.map((r) => r.items.map((p) => p.id)), [["musk", "rose"], ["argan", "soap", "rose"]]);
  const soap = edit.tiles.get("soap")!;
  assert.deepEqual([soap.unavailable, soap.action?.label, soap.action?.icon, soap.lines.amount], [true, "سعّريه", "price", "بحاجة لتسعير"]);
  assert.equal(edit.tiles.get("musk")!.lines.note, "مخفي عن الزبائن");
  assert.match(edit.tiles.get("rose")!.lines.note, /^ربحكِ/);
  const unpublished = showcaseGallery(catalog, lines, draft, "edit", "unpublished", false);
  assert.deepEqual(unpublished.home.products.map((p) => p.id), ["soap"]);
  assert.deepEqual(unpublished.home.categories.map((c) => c.id), ["skin"]);
  const masked = showcaseGallery(catalog, lines, draft, "edit", "all", true);
  assert.equal(masked.tiles.get("rose")!.lines.amount, "••••");
  assert.equal(masked.tiles.get("rose")!.lines.note, "ربحكِ ••••");
});

test("a family's card finds its line through the family, and the catalogue it came from is untouched", () => {
  const family: Product = { ...item("small", "skin"), family: { id: "serum", name: "سيروم", option_name: "الحجم" } };
  const before = structuredClone(catalog);
  const view = showcaseGallery({ ...catalog, products: [family] }, [line("serum")], { ...draft, picks: ["serum"], collections: [] }, "customer", "all", false);
  assert.deepEqual(view.home.products.map((p) => p.id), ["small"]);
  assert.deepEqual(view.rails[0].items.map((p) => p.id), ["small"]);
  assert.deepEqual(catalog, before);
});

test("a category moves one place in the order she sees, and stays put at either end", () => {
  const all = catalog.categories;
  assert.deepEqual(moveCategory([], all, "oil", -1), ["oil", "skin", "empty"]);
  assert.deepEqual(moveCategory(["oil"], all, "oil", -1), ["oil"]);
  assert.deepEqual(moveCategory(["oil"], all, "empty", 1), ["oil"]);
  assert.deepEqual(moveCategory(["oil"], all, "skin", 1), ["oil", "empty", "skin"]);
});

test("the interactive preview contains only visible products, customer prices and permitted offers", () => {
  const snapshot = { products: lines, draft_revision: 9, offer_checks: [{ id: "valid", status: "ok" }, { id: "paused", status: "ok" }],
    draft: { ...draft, offers: [
      { id: "valid", kind: "discount", product_id: "rose", discount_type: "amount", discount_value: 5, ends_at: null },
      { id: "paused", kind: "bundle", product_id: "argan", paused: true, buy_qty: 2, ends_at: null },
    ] } } as unknown as ShowcaseState;
  const data = customerPreview(catalog, snapshot, false, "avatar", "cover");
  assert.equal(data.avatar, "avatar");
  assert.equal(data.coverPhoto, "cover");
  assert.equal(data.store.store.code, "PREVIEW");
  assert.equal(data.edit, false);
  assert.deepEqual(data.store.products.map(p => [p.id, p.price]), [["rose", 110], ["argan", 100]]);
  assert.deepEqual(data.store.categories.map(c => c.id), ["oil", "skin"]);
  assert.deepEqual(data.store.offers.map(o => o.id), ["valid"]);
  assert.deepEqual(data.store.collections[0].product_ids, ["rose"]);
  assert.doesNotMatch(JSON.stringify(data), /profit|musk|soap|offer_checks|session|published_revision/);
});
