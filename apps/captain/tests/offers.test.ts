import { test } from "node:test";
import assert from "node:assert/strict";
import { cartProblem, cartTotals } from "../src/domain/operations.ts";
import { addedOfferPrice, cartSavings, editQtyMax, itemOffer, privateQtyMax, productOffer } from "../src/domain/offers.ts";
import { discountLabel, offerCountdown } from "../../../packages/naturecare-ui/src/offer.ts";
import type { CatalogProduct, Item, Order } from "../src/domain/types.ts";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const hours = (n: number) => new Date(NOW + n * 3_600_000).toISOString();
const offer = (extra: Record<string, unknown> = {}) => ({
  id: "of1", kind: "discount", title: "عرض الشتاء", description: "", discount_type: "percent", discount_value: 20,
  ends_at: hours(30), max_per_order: null, remaining: null, ...extra,
});
const product = (patch: Partial<CatalogProduct> = {}): CatalogProduct => ({
  id: "p1", name: "كريم", admin_price: 80000, regular_admin_price: 100000, profit_cap: 20, available: 9, max_order_qty: 6, offer: offer() as CatalogProduct["offer"], ...patch,
});
const order = (patch: Partial<Order> = {}): Order => ({
  id: "o1", order_no: 7, captain_id: "c1", status: "in_delivery", customer_name: "سارة", customer_phone: "0991234567",
  customer_address: "", total: 0, delivery_fee: 0, created_at: hours(-1), order_items: [], ...patch,
} as Order);

test("the captain reads a product's offer while it runs, with the regular administration price above today's", () => {
  assert.equal(productOffer(product(), NOW)?.offer.title, "عرض الشتاء");
  assert.equal(productOffer(product(), NOW)?.regular, 100000);
  assert.equal(productOffer(product({ offer: offer({ ends_at: hours(-1) }) as CatalogProduct["offer"] }), NOW), undefined);
  assert.equal(productOffer(product({ offer: null }), NOW), undefined);
  assert.equal(productOffer(product({ regular_admin_price: 80000 }), NOW)?.regular, undefined);
  assert.equal(discountLabel({ discount_type: "amount", discount_value: 10000 }), "خصم 10,000");
  assert.equal(offerCountdown(hours(30), NOW)?.text, "ينتهي خلال 30 س");
});

test("a private sale takes at most what is in stock, the product's limit, the offer's per-order limit and the pieces left", () => {
  assert.equal(privateQtyMax(product(), NOW), 6);
  assert.equal(privateQtyMax(product({ offer: offer({ max_per_order: 3 }) as CatalogProduct["offer"] }), NOW), 3);
  assert.equal(privateQtyMax(product({ offer: offer({ max_per_order: 3, remaining: 2 }) as CatalogProduct["offer"] }), NOW), 2);
  assert.equal(privateQtyMax(product({ available: 1, offer: offer({ max_per_order: 3 }) as CatalogProduct["offer"] }), NOW), 1);
  assert.equal(privateQtyMax(product({ max_order_qty: null, offer: null }), NOW), 9);
});

test("the cart refuses more than an offer allows, in the server's words, and caps the profit at the offer's price", () => {
  const limited = product({ offer: offer({ max_per_order: 2 }) as CatalogProduct["offer"] });
  assert.equal(cartProblem([{ product: limited, qty: 3, profit: 0 }], true, NOW), "حد العرض «عرض الشتاء» 2 قطع في الطلب الواحد");
  const scarce = product({ offer: offer({ remaining: 1 }) as CatalogProduct["offer"] });
  assert.equal(cartProblem([{ product: scarce, qty: 2, profit: 0 }], true, NOW), "بقي من العرض «عرض الشتاء» 1 قطع فقط");
  // trunc(80000 × 20 / 100, 2) = 16000 at the offer's price.
  assert.match(cartProblem([{ product: product(), qty: 1, profit: 16000.01 }], true, NOW) ?? "", /ربحك يتجاوز سقف كريم بسعر العرض \(16,000\)/);
  assert.equal(cartProblem([{ product: product(), qty: 1, profit: 16000 }], true, NOW), null);
});

test("the basket saves the customer the regular price less the offer's price, on the offer lines only", () => {
  const lines = [{ product: product(), qty: 2, profit: 1000 }, { product: product({ id: "p2", offer: null, regular_admin_price: undefined }), qty: 1, profit: 0 }];
  assert.equal(cartSavings(lines, NOW), 40000);
  assert.equal(cartTotals(lines, true).owed, 240000);
});

test("adding to a marketer's order shows her price with the regular one struck, and why a saved profit is missing", () => {
  const p = product({ marketer: { price: 80000, regular_price: 100000, max_profit: 16000, saved_profit: 5000 } });
  assert.deepEqual(addedOfferPrice(order({ order_source: "marketer_app" }), p, NOW), { unit: 85000, regular: 105000, note: "" });
  const above = product({ marketer: { price: 80000, regular_price: 100000, max_profit: 16000, saved_profit: null } });
  assert.deepEqual(addedOfferPrice(order({ order_source: "marketer_app" }), above, NOW),
    { unit: null, regular: undefined, note: "ربح المسوّقة المحفوظ غير محدد أو أعلى من سقف العرض (16,000)؛ تحدده عند موافقتها." });
  assert.deepEqual(addedOfferPrice(order(), p, NOW), { unit: 80000, regular: 100000, note: "" });
  assert.deepEqual(addedOfferPrice(order(), product({ offer: null }), NOW), { unit: 80000, regular: undefined, note: "" });
});

test("an order line keeps the offer it was sold with", () => {
  const item: Item = { id: "i1", product_id: "p1", qty: 1, unit_price: 85000, list_price: 85000, products: { name: "كريم" },
    offer: { id: "of1", kind: "discount", role: "discount", title: "عرض الشتاء", discount_type: "percent", discount_value: 20, ends_at: null, regular_unit_price: 105000 } };
  assert.equal(itemOffer(item)?.regular_unit_price, 105000);
  assert.equal(itemOffer({ ...item, offer: null }), undefined);
});

test("editing an order, an offer line reaches min(max per order, live remaining + its own pieces); a line without an offer is not capped here", () => {
  // The server's limit for an existing offer line leaves that line's own pieces out of «remaining».
  const live = (extra: Record<string, unknown>) => product({ max_order_qty: null, offer: offer(extra) as CatalogProduct["offer"] });
  assert.equal(editQtyMax(live({ max_per_order: 3, remaining: 10 }), 2, NOW), 3);
  assert.equal(editQtyMax(live({ max_per_order: 5, remaining: 1 }), 2, NOW), 3);
  assert.equal(editQtyMax(live({ max_per_order: null, remaining: 0 }), 2, NOW), 2);
  assert.equal(editQtyMax(live({ max_per_order: 4, remaining: null }), 0, NOW), 4);
  // A product added in the edit has no pieces of its own yet.
  assert.equal(editQtyMax(live({ max_per_order: null, remaining: 2 }), 0, NOW), 2);
  // The product's own limit still applies.
  assert.equal(editQtyMax(product({ max_order_qty: 2, offer: offer({ max_per_order: 5, remaining: 9 }) as CatalogProduct["offer"] }), 1, NOW), 2);
  // No live offer (none, ended, or an offer without limits): no cap from the offer.
  assert.equal(editQtyMax(product({ max_order_qty: null, offer: null }), 2, NOW), null);
  assert.equal(editQtyMax(live({ max_per_order: 3, ends_at: hours(-1) }), 2, NOW), null);
  assert.equal(editQtyMax(live({ max_per_order: null, remaining: null }), 2, NOW), null);
  assert.equal(editQtyMax(undefined, 2, NOW), null);
});
