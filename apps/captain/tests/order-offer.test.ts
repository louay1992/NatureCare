// The order discount and free delivery of a basket tier in the captain app (docs/offers-basket.ar.md, stage C2; server
// 20261207150000): the private sale counts its lines without an offer at the console price toward captain_catalog's
// order_offers as captain_sale_submit does (a sale has no delivery, so only a discount counts; a gift binds its tier),
// the discount comes off what the customer pays and what he owes, never his profit; a customer order's card, delivery
// and receipt say what the tier took off and that his wage stays; the price request's floor and the edit follow it.
// Figures follow tests/offers-order-discount.test.cjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cartTotals, editLines, editSummary } from "../src/domain/operations.ts";
import { orderOfferLine, orderOfferWage, saleOrderNext, saleOrderOffer } from "../src/domain/offers.ts";
import { validatePriceRequest } from "../src/domain/model.ts";
import { readOrderTiers } from "../../../packages/naturecare-ui/src/orderOffer.ts";
import type { CatalogProduct, Order } from "../src/domain/types.ts";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const product = (id: string, price: number, patch: Partial<CatalogProduct> = {}): CatalogProduct =>
  ({ id, name: `منتج ${id}`, admin_price: price, profit_cap: 0, available: 20, max_order_qty: null, offer: null, free_offer: null, ...patch });
const discount = { id: "d", kind: "discount", title: "خصم", description: "", discount_type: "percent", discount_value: 20, ends_at: null, max_per_order: null, remaining: null };
const tiers = readOrderTiers([
  { id: "ship", title: "توصيل 300", min_total: 300, discount_type: null, discount_value: null, free_delivery: true, ends_at: null },
  { id: "t400", title: "خصم 400", min_total: 400, discount_type: "percent", discount_value: 10, free_delivery: true, ends_at: null },
  { id: "t600", title: "خصم 600", min_total: 600, discount_type: "amount", discount_value: 100, free_delivery: false, ends_at: null },
], NOW);

test("the private sale takes the reached tier with the largest discount off the customer and what he owes, never his profit", () => {
  const lines = [{ product: product("rose", 100), qty: 5, profit: 4 }];
  const off = saleOrderOffer(lines, tiers, null, NOW);
  assert.deepEqual([off?.tier.id, off?.discount], ["t400", 50], "500 at console prices: 10% beats a free delivery that a sale does not have");
  const totals = cartTotals(lines, true);
  assert.deepEqual([totals.total - 50, totals.owed - 50, totals.profit], [470, 450, 20], "as captain_sale_submit returns: total 470, owed 450, profit 20");
  const next = saleOrderNext(lines, tiers, null, NOW);
  assert.deepEqual([next?.id, next?.missing], ["t600", 100], "100 more reaches 100 off, more than 50");
});

test("offer lines stay out of the count, and a free delivery alone gives a sale nothing", () => {
  const lines = [{ product: product("rose", 100), qty: 3, profit: 0 }, { product: product("sun", 40, { regular_admin_price: 50, offer: discount as never }), qty: 4, profit: 0 }];
  assert.equal(saleOrderOffer(lines, tiers, null, NOW), null, "300 counted reaches only the delivery tier, worth nothing on a sale");
  assert.deepEqual([saleOrderNext(lines, tiers, null, NOW)?.id, saleOrderNext(lines, tiers, null, NOW)?.missing], ["t400", 100]);
});

test("a basket gift binds the sale to its own tier", () => {
  const lines = [{ product: product("rose", 100), qty: 7, profit: 0 }];
  assert.equal(saleOrderOffer(lines, tiers, null, NOW)?.tier.id, "t600", "without a gift: 100 off beats 70");
  assert.deepEqual([saleOrderOffer(lines, tiers, "t400", NOW)?.tier.id, saleOrderOffer(lines, tiers, "t400", NOW)?.discount], ["t400", 70]);
  assert.equal(saleOrderOffer(lines, tiers, "gift-only", NOW), null, "a gift tier without a discount takes nothing off");
  assert.equal(saleOrderNext(lines, tiers, "t400", NOW), null, "with a gift there is no next tier to chase");
});

const order = (patch: Partial<Order> = {}): Order => ({
  id: "o1", order_no: 12, status: "assigned", customer_name: "Adel", customer_phone: "0933111111", items_total: 560, delivery_fee: 7, total: 510,
  discount: 50, delivery_discount: 7, offer: { id: "t400", title: "خصم 400", kind: "percent", value: 10, free_delivery: true }, created_at: "2026-12-07T10:00:00Z",
  order_source: "marketer_app", order_items: [{ id: "i1", product_id: "rose", qty: 5, unit_price: 112, products: { name: "Rose" } }], ...patch,
} as Order);

test("a customer order says what the tier took off and that his wage stays", () => {
  assert.equal(orderOfferLine(order(), "ل.س"), "عرض الإدارة «خصم 400»: خصم 50 ل.س + توصيل مجاني (7 ل.س)");
  assert.match(orderOfferWage(order(), "ل.س") ?? "", /أجرتك 7 ل.س تدفعها الإدارة/);
  assert.match(orderOfferWage(order({ delivery_discount: 0 }), "ل.س") ?? "", /وأجرتك كما هي/);
  assert.equal(orderOfferLine(order({ discount: 0, delivery_discount: 0, offer: null }), "ل.س"), null);
});

test("the price request's floor leaves out a waived delivery", () => {
  assert.deepEqual(validatePriceRequest(order(), "505", "الزبون اتفق على أقل"), { p_order: "o1", p_new_total: 505, p_reason: "الزبون اتفق على أقل" });
  assert.doesNotThrow(() => validatePriceRequest(order(), "3", "سبب"), "a free delivery: nothing of the fee is the customer's");
  assert.throws(() => validatePriceRequest(order({ delivery_discount: 0, discount: 0, offer: null }), "3", "سبب"), /أقل من أجرة التوصيل/);
});

test("an edit keeps the net total until it changes a line; then the server recounts the tier", () => {
  const o = order();
  const same = editSummary(o, editLines(o));
  assert.deepEqual([same.total, same.recount], [510, false]);
  const fewer = editSummary(o, editLines(o).map((l) => ({ ...l, qty: 4 })));
  assert.equal(fewer.recount, true);
});
