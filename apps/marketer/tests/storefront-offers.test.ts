import assert from "node:assert/strict";
import test from "node:test";
import type { Catalog, Product } from "../src/live/model.ts";
import { catalogueResults, sorts, sortsFor } from "../src/live/storefront/catalogue.ts";
import { homeRails } from "../src/live/storefront/productsHome.ts";
import { cartOfferSavings, expiredPriceKeys, liveOffer, nextOfferEnd, offerLimitNote, offerPrefill, offerProducts, offerQty } from "../src/live/storefront/offers.ts";
import { lineFor } from "../src/live/model.ts";
import { offerPriceLines, purchasePreview } from "../src/live/storefront/pricing.ts";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const hours = (n: number) => new Date(NOW + n * 3_600_000).toISOString();
const offer = (id: string, ends: string | null, extra: Record<string, unknown> = {}) => ({
  id, kind: "discount", title: `عرض ${id}`, description: "", discount_type: "percent", discount_value: 20,
  starts_at: hours(-5), ends_at: ends, max_per_order: null, remaining: null, ...extra,
});
const product = (id: string, extra: Omit<Partial<Product>, "offer"> & { offer?: unknown } = {}): Product =>
  ({ id, name: `منتج ${id}`, category_id: "c", description: "", price: 80000, max_profit: 16000, max_order_qty: 10, media: [], ...extra }) as Product;

const catalog: Catalog = {
  categories: [{ id: "c", name: "التصنيف" }], provinces: [], areas: [],
  products: [
    product("plain", { price: 50000 }),
    product("late", { regular_price: 100000, offer: offer("late", hours(100)) }),
    product("open", { regular_price: 100000, offer: offer("open", null) }),
    product("soon", { regular_price: 100000, offer: offer("soon", hours(5)) }),
    product("gone", { regular_price: 100000, offer: offer("gone", hours(-1)) }),
    product("broken", { regular_price: 100000, offer: { id: "x" } }),
  ],
};

test("a live offer needs a whole offer that has not ended and a regular price above today's price", () => {
  assert.equal(liveOffer(catalog.products[0], NOW), undefined);
  assert.equal(liveOffer(catalog.products[1], NOW)?.offer.id, "late");
  assert.equal(liveOffer(catalog.products[1], NOW)?.regular, 100000);
  assert.equal(liveOffer(catalog.products[2], NOW)?.offer.ends_at, null);
  assert.equal(liveOffer(catalog.products[4], NOW), undefined, "ended on the phone's clock");
  assert.equal(liveOffer(catalog.products[5], NOW), undefined, "malformed");
  // A regular price missing or not above the price: the tag stays (the server applied a discount) but nothing is struck.
  const unpriced = liveOffer(product("u", { offer: offer("u", hours(5)) }), NOW);
  assert.equal(unpriced?.offer.id, "u");
  assert.equal(unpriced?.regular, undefined);
});

test("the offers rail holds the live offers, the soonest ending first and those without an end last, ahead of the other rails", () => {
  assert.deepEqual(offerProducts(catalog, NOW).map((item) => item.id), ["soon", "late", "open"]);
  const rails = homeRails(catalog, 10, NOW);
  assert.equal(rails[0].key, "offers");
  assert.equal(rails[0].title, "عروض محدودة");
  assert.equal(rails[0].sort, "offers");
  assert.deepEqual(rails[0].items.map((item) => item.id), ["soon", "late", "open"]);
  assert.equal(rails[0].total, 3);
  assert.deepEqual(homeRails({ ...catalog, products: [product("plain")] }, 10, NOW), []);
});

test("«العروض أولاً» is offered only when the catalogue holds an offer, and keeps the catalogue order after the offers", () => {
  assert.ok(sorts.some((sort) => sort.key === "offers" && sort.label === "العروض أولاً"));
  assert.ok(sortsFor(catalog, "default", NOW).some((sort) => sort.key === "offers"));
  const bare = { ...catalog, products: [product("plain"), product("gone", { regular_price: 100000, offer: offer("gone", hours(-1)) })] };
  assert.ok(!sortsFor(bare, "default", NOW).some((sort) => sort.key === "offers"));
  // Her saved sort stays offered even when the offers are gone.
  assert.ok(sortsFor(bare, "offers", NOW).some((sort) => sort.key === "offers"));
  const results = catalogueResults(catalog, "", "", { onlyFavorites: false }, "offers", new Set(), NOW);
  assert.deepEqual(results.map((item) => item.id), ["soon", "late", "open", "plain", "gone", "broken"]);
});

test("the stepper's maximum is the smallest of the product's limit, the offer's per-order limit and the pieces left", () => {
  assert.deepEqual(offerQty(product("a", { max_order_qty: 10 }), NOW), { max: 10, by: "product" });
  assert.deepEqual(offerQty(product("b", { max_order_qty: 10, regular_price: 1e5, offer: offer("b", hours(5), { max_per_order: 3 }) }), NOW), { max: 3, by: "offer" });
  assert.deepEqual(offerQty(product("c", { max_order_qty: 10, regular_price: 1e5, offer: offer("c", hours(5), { max_per_order: 3, remaining: 2 }) }), NOW), { max: 2, by: "remaining" });
  // An ended offer no longer bounds the quantity.
  assert.deepEqual(offerQty(product("d", { max_order_qty: 10, regular_price: 1e5, offer: offer("d", hours(-1), { max_per_order: 1 }) }), NOW), { max: 10, by: "product" });
  assert.equal(offerLimitNote({ max: 3, by: "offer" }), "حد العرض: حتى 3 قطع في الطلب الواحد");
  assert.equal(offerLimitNote({ max: 2, by: "remaining" }), "بقيت قطعتان من العرض");
  assert.equal(offerLimitNote({ max: 10, by: "product" }), "");
});

test("a line on an offer product refuses more than the offer allows, in the server's own words", () => {
  const capped = product("b", { max_order_qty: 10, regular_price: 1e5, offer: offer("b", hours(5), { max_per_order: 3, title: "عرض الشتاء" }) });
  assert.throws(() => lineFor(capped, "4", "0", NOW), /حد العرض «عرض الشتاء» 3 قطع في الطلب الواحد/);
  const scarce = product("c", { max_order_qty: 10, regular_price: 1e5, offer: offer("c", hours(5), { remaining: 2, title: "عرض الربيع" }) });
  assert.throws(() => lineFor(scarce, "3", "0", NOW), /بقي من العرض «عرض الربيع» 2 قطع فقط/);
  assert.throws(() => lineFor(capped, "1", "16000.5", NOW), /بسعر العرض/);
  assert.deepEqual(lineFor(capped, "3", "1000", NOW), { product_id: "b", qty: 3, profit: 1000 });
});

test("a saved profit above the offer's lower cap starts at the cap and says why", () => {
  const item = product("b", { max_profit: 16000, regular_price: 1e5, offer: offer("b", hours(5)) });
  assert.deepEqual(offerPrefill(item, 20000, NOW), { amount: 16000, note: "خُفّض ربحك المحفوظ إلى سقف العرض 16,000 ل.س" });
  assert.deepEqual(offerPrefill(item, 9000, NOW), { amount: 9000, note: "" });
  assert.deepEqual(offerPrefill(item, undefined, NOW), { amount: null, note: "" });
  // No offer: the saved profit is left to the usual rule (the field warns that it is above the cap).
  assert.deepEqual(offerPrefill(product("plain"), 20000, NOW), { amount: null, note: "" });
});

test("the cart's estimate of what the customer saves counts the offer lines only", () => {
  const items = [{ product_id: "soon", qty: 2, profit: 1000 }, { product_id: "plain", qty: 1, profit: 0 }, { product_id: "gone", qty: 1, profit: 0 }];
  assert.equal(cartOfferSavings(items, catalog, NOW), 40000);
});

test("a card prices an offer with the regular price struck, and no points", () => {
  const item = catalog.products[3];
  assert.deepEqual(offerPriceLines(item, "piece", false, undefined, NOW), { regular: "100,000" });
  // The customer's price with a valid saved profit strikes the regular price with that profit on top.
  assert.deepEqual(offerPriceLines(item, "customer", false, 5000, NOW), { regular: "105,000" });
  // A range shows no struck price; hidden amounts hide it too.
  assert.deepEqual(offerPriceLines(item, "customer", false, undefined, NOW), { regular: undefined });
  assert.deepEqual(offerPriceLines(item, "piece", true, undefined, NOW), { regular: undefined });
  assert.deepEqual(offerPriceLines(catalog.products[0], "piece", false, undefined, NOW), { regular: undefined });
});

test("a free-piece offer (1+1, 2+1, a gift) joins «عروض محدودة» and «العروض أولاً» by the sooner of its two ends", () => {
  const free = (id: string, ends: string | null) => ({ id, kind: "bundle", title: `1+1 ${id}`, description: "", buy_qty: 1, get_qty: 1,
    gift_product_id: null, gift_name: "", starts_at: hours(-5), ends_at: ends, max_per_order: null, remaining: null, unit_price: 70000 });
  const withFree = { ...catalog, products: [...catalog.products,
    product("bundle", { free_offer: free("bundle", hours(2)) as never }),
    product("bundleOpen", { free_offer: free("bundleOpen", null) as never }),
    product("ended", { free_offer: free("ended", hours(-2)) as never }),
    product("both", { regular_price: 100000, offer: offer("both", hours(50)), free_offer: free("both", hours(1)) as never }),
  ] };
  assert.deepEqual(offerProducts(withFree, NOW).map((item) => item.id), ["both", "bundle", "soon", "late", "open", "bundleOpen"]);
  assert.deepEqual(homeRails(withFree, 10, NOW)[0].items.map((item) => item.id), ["both", "bundle", "soon", "late", "open", "bundleOpen"]);
  const onlyFree = { ...catalog, products: [product("plain"), product("bundle", { free_offer: free("bundle", null) as never })] };
  assert.ok(sortsFor(onlyFree, "default", NOW).some((sort) => sort.key === "offers"), "a catalogue with only a 1+1 still offers «العروض أولاً»");
});


test("the visible rails wake at the next discount or gift end and stop scheduling when no timed offer remains", () => {
  assert.equal(nextOfferEnd(catalog, NOW), NOW + 5 * 3_600_000);
  assert.equal(nextOfferEnd(catalog, NOW + 5 * 3_600_000), NOW + 100 * 3_600_000);
  assert.equal(nextOfferEnd(catalog, NOW + 101 * 3_600_000), undefined, "an open-ended offer needs no timer");
  assert.equal(nextOfferEnd({ ...catalog, products: [] }, NOW), undefined);
  const dual = { ...catalog, products: [product("both", {
    offer: offer("discount", hours(5)),
    free_offer: { id: "gift", kind: "bundle", title: "1+1", description: "", buy_qty: 1, get_qty: 1,
      gift_product_id: null, gift_name: "", starts_at: hours(-5), ends_at: hours(1), max_per_order: null, remaining: null, unit_price: 80000 } as never,
  })] };
  assert.equal(nextOfferEnd(dual, NOW), NOW + 3_600_000, "a gift ending before its discount is the next wake-up");
  assert.equal(nextOfferEnd(dual, NOW + 3_600_000), NOW + 5 * 3_600_000);
  assert.equal(nextOfferEnd(dual, NOW + 5 * 3_600_000), undefined);
  assert.equal(homeRails(dual, 10, NOW + 5 * 3_600_000).length, 0, "no empty rail remains after the last offer ends");
});

test("the rail and sorting include half-price and delivery offers, with available family options", () => {
  const half = product("half", { deal_offer: { id: "h", kind: "multibuy", title: "نصف السعر", buy_qty: 1, get_qty: 1, discount_value: 50, ends_at: hours(1) } });
  const delivery = { id: "d", title: "توصيل مجاني", ends_at: hours(2) };
  const family = product("family", {
    family: { id: "f", name: "عائلة", option_name: "الحجم" },
    options: [
      { ...product("large", { delivery_offer: delivery }), option_value: "كبير", available: true },
      { ...half, id: "small", option_value: "صغير", available: false },
    ],
  });
  const stock = { ...catalog, products: [product("plain"), family, half] };
  assert.deepEqual(offerProducts(stock, NOW).map((item) => item.id), ["half", "family"]);
  assert.ok(sortsFor(stock, "default", NOW).some((sort) => sort.key === "offers"));
  assert.equal(nextOfferEnd(stock, NOW), Date.parse(hours(1)));
  assert.deepEqual(catalogueResults(stock, "", "", { onlyFavorites: false }, "offers", new Set(), Date.parse(hours(1))).map((item) => item.id),
    ["family", "plain", "half"]);
  assert.equal(nextOfferEnd(stock, Date.parse(hours(1))), Date.parse(hours(2)));
  assert.deepEqual(offerProducts(stock, Date.parse(hours(2))), []);
});

test("a cached discount stops lending its price and profit ceiling when it ends", () => {
  const discounted = product("priced", { regular_price: 100000, offer: offer("pending", hours(1)) });
  const stock = { ...catalog, products: [discounted] };
  const end = Date.parse(hours(1));
  assert.equal(purchasePreview(discounted, 1, "1000", end - 1).total, 81000);
  assert.deepEqual(purchasePreview(discounted, 1, "1000", end), { problem: "السعر بحاجة إلى تحديث" });
  assert.equal(expiredPriceKeys(stock, end).size, 1);
  assert.equal(expiredPriceKeys(stock, end - 1).size, 0);
  assert.deepEqual(catalogueResults(stock, "", "", { onlyFavorites: false, maximum: 90000 }, "default", new Set(), end), []);
  const refreshed = product("priced", { price: 100000, max_profit: 21000 });
  assert.equal(purchasePreview(refreshed, 1, "20000", end).total, 120000);
  assert.equal(expiredPriceKeys({ ...stock, products: [refreshed] }, end).size, 0);
});
