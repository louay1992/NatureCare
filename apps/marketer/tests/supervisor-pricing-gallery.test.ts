import test from "node:test";
import assert from "node:assert/strict";
import type { Product } from "../src/live/model.ts";
import type { PricingBook, PricingRow } from "../src/live/supervisor/pricing.ts";
import { galleryModel, pricingId } from "../src/live/supervisor/pricingGalleryModel.ts";
import { categoryRow, homeBanner, homeProducts, homeRails, searchScope } from "../src/live/storefront/productsHome.ts";
import { catalogueResults, defaultFilters } from "../src/live/storefront/catalogue.ts";

const item = (id: string, name: string, category_id: string, price: number): Product => ({
  id, name, category_id, price, max_profit: 900, max_order_qty: null, description: "", media: [{ kind: "image", url: `https://cdn.test/${id}.jpg` }],
});
const option = item("published", "سيروم", "skin", 200);
const family: Product = {
  ...option, family: { id: "hidden-root", name: "سيروم", option_name: "الحجم" },
  options: [{ ...option, option_value: "صغير" }, { ...option, id: "large", option_value: "كبير" }],
  fresh: true,
};
const cream = { ...item("cream", "كريم", "face", 205.75), popular_rank: 1 };
const row = (id: string, product: Product, before: number | null): PricingRow => ({
  id, name: product.name, category_id: product.category_id, category: product.category_id,
  family: !!product.family, custom: true, base: product.price, before, margin: 13.5, locked: false,
});
const book: PricingBook = {
  team_id: "A", team: "فريق أ", min: 5, max: 15, margin: 10, revision: "r1", locked_categories: ["skin"], templates: [],
  products: [row("hidden-root", family, 227), { ...row(cream.id, cream, 216), margin: 5 }],
  catalog: {
    team_id: "A", team: "فريق أ", areas: [], provinces: [],
    categories: [{ id: "skin", name: "البشرة" }, { id: "face", name: "الوجه" }],
    products: [family, cream],
    collections: [{ id: "pick", name: "مختارات", kind: "curated", product_ids: [cream.id] }],
  },
};

test("team gallery keeps the original banner, rails, category circles, media and full-catalog search", () => {
  const snapshot = structuredClone(book);
  const model = galleryModel(book, false);
  assert.equal(model.complete, true);
  assert.deepEqual(homeBanner(model.catalog), homeBanner(book.catalog));
  assert.deepEqual(categoryRow(model.catalog, "skin"), categoryRow(book.catalog, "skin"));
  assert.deepEqual(homeRails(model.catalog).map(r => [r.key, r.items[0].id]), [["new", "published"], ["popular", "cream"]]);
  assert.deepEqual(homeProducts(model.catalog, "", "").map(p => p.id), ["cream"], "featured collection at entry");
  assert.deepEqual(homeProducts(model.catalog, "", "سيروم").map(p => p.id), ["published"], "search extends past the featured collection");
  assert.equal(homeProducts(model.catalog, "face", "سيروم").length, 0);
  assert.equal(searchScope(model.catalog, "skin").placeholder, "ابحثي في البشرة");
  assert.equal(model.catalog.products[0].media, family.media);
  assert.deepEqual(book, snapshot);
});

test("hidden family roots, pin scope and prices in the full list and option search", () => {
  const { rows, cards, catalog } = galleryModel(book, false);
  const card = catalogueResults(catalog, "", "كبير", defaultFilters, "default", new Set())[0];
  assert.equal(pricingId(card), "hidden-root");
  assert.equal(rows.get(pricingId(card)), book.products[0]);
  assert.deepEqual(cards.get(card.id), {
    id: "hidden-root", pinLabel: "نسبة ثابتة",
    lines: { label: "للمسوّقة", amount: "227 ل.س", note: "ربحكِ 27 ل.س", noteTone: "success" },
  });
  assert.equal(cards.get("cream")?.pinLabel, null);
  assert.equal(cards.get("cream")?.lines.amount, "216 ل.س");
  assert.equal(cards.get("cream")?.lines.note, "ربحكِ 10.25 ل.س");
  const ordered = catalogueResults(catalog, "", "", defaultFilters, "low", new Set());
  assert.deepEqual(ordered.map(p => p.id), ["cream", "published"], "sorted by team price, not base price");
  const filtered = catalogueResults(catalog, "", "", { onlyFavorites: false, minimum: 220 }, "default", new Set());
  assert.deepEqual(filtered.map(p => p.id), ["published"]);
  assert.deepEqual(catalogueResults(catalog, "", "", { onlyFavorites: true }, "default", new Set(["cream"])).map(p => p.id), ["cream"]);
});

test("refresh preserves pin labels, masks every amount and flags an invalid price without fabricating a quote", () => {
  const refreshed = { ...book, locked_categories: [], products: [book.products[0], { ...book.products[1], locked: true, before: null }] };
  const hidden = galleryModel(refreshed, true);
  assert.equal(hidden.cards.get("cream")?.pinLabel, "نسبة ثابتة");
  assert.equal(hidden.cards.get("published")?.pinLabel, null);
  for (const tile of hidden.cards.values()) {
    assert.equal(tile.lines.amount, tile.unavailable ? "السعر موقوف" : "السعر مخفي");
    assert.doesNotMatch(JSON.stringify(tile.lines), /[0-9٠-٩]|ل\.س/);
  }
  assert.equal(galleryModel(refreshed, false).cards.get("cream")?.lines.noteTone, "warning");
  assert.equal(galleryModel({ ...book, team_id: "B" }, false).complete, false);
  assert.equal(galleryModel({ ...book, products: [book.products[0]] }, false).complete, false);
  assert.equal(galleryModel({ ...book, products: [...book.products, book.products[1]] }, false).complete, false);
  assert.equal(galleryModel({ ...book, catalog: { ...book.catalog, products: [family, { ...family, id: "another" }] } }, false).complete, false);
});

test("suspended fixed profit is labelled as saved, never shown as a sale price, and masked on request", () => {
  const pinned: PricingRow = { ...book.products[0], before: null, pin_mode: "amount", pinned_amount: 44.25 };
  const suspended = { ...book, products: [pinned, book.products[1]] };
  const tile = galleryModel(suspended, false).cards.get("published");
  assert.deepEqual(tile, {
    id: "hidden-root", pinLabel: "مبلغ ثابت", unavailable: true,
    lines: { label: "", amount: "السعر موقوف", note: "ربح مثبّت 44.25 ل.س", noteTone: "warning" },
  });
  const hidden = galleryModel(suspended, true).cards.get("published");
  assert.equal(hidden?.lines.amount, "السعر موقوف");
  assert.equal(hidden?.lines.note, "راجعي التثبيت");
  assert.doesNotMatch(JSON.stringify(hidden?.lines), /[0-9٠-٩]|ل\.س/);
  const unlocked = galleryModel({ ...suspended, locked_categories: [] }, false).cards.get("published");
  assert.equal(unlocked?.lines.note, "راجعي الهامش");
  const fixedRate = galleryModel({ ...suspended, products: [{ ...pinned, pin_mode: "rate" }, book.products[1]] }, false);
  assert.equal(fixedRate.cards.get("published")?.lines.note, "راجعي التثبيت");
});

test("category pin mode is visible, and an independent product pin keeps its own mode", () => {
  const category: PricingBook = { ...book, category_modes: { skin: "amount" } };
  assert.equal(galleryModel(category, false).cards.get("published")?.pinLabel, "مبلغ ثابت");
  const product: PricingBook = { ...category, products: [{ ...book.products[0], locked: true, pin_mode: "rate" }, book.products[1]] };
  assert.equal(galleryModel(product, false).cards.get("published")?.pinLabel, "نسبة ثابتة");
  const released = { ...product, locked_categories: [], category_modes: {} };
  assert.equal(galleryModel(released, true).cards.get("published")?.pinLabel, "نسبة ثابتة");
  assert.equal(galleryModel(released, true).cards.get("cream")?.pinLabel, null);
});

test("suspended prices stay searchable, sort last both ways and never match a price filter", () => {
  const suspended = { ...book, products: [{ ...book.products[0], before: null }, book.products[1]] };
  const { catalog, cards } = galleryModel(suspended, false);
  const quote = (product: Product) => cards.get(product.id)!;
  const bounds = { ...defaultFilters, minimum: 190, maximum: 210 };
  const direct = catalogueResults(book.catalog, "", "", bounds, "default", new Set());
  assert.deepEqual(direct.map(p => p.id), ["published", "cream"], "personal filters still use the personal price");
  assert.deepEqual(catalogueResults(catalog, "", "", bounds, "default", new Set(), 0, quote), []);
  const found = catalogueResults(catalog, "", "سيروم", defaultFilters, "default", new Set(), 0, quote);
  assert.deepEqual(found.map(p => p.id), ["published"]);
  for (const sort of ["low", "high"] as const) {
    const ordered = catalogueResults(catalog, "", "", defaultFilters, sort, new Set(), 0, quote);
    assert.deepEqual(ordered.map(p => p.id), ["cream", "published"]);
  }
});
