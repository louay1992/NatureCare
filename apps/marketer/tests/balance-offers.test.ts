// The balance purchase estimate follows the offers engine (docs/offers-basket.ar.md, «عروض الشراء من الرصيد في المحرك»;
// server 20261207140000 personal_benefit): a line carrying another offer (a time-limited discount, a free piece or a
// reached quantity discount) is left out of the order threshold, the order tier's discount is taken off the counted lines
// only, an amount never passes them, and the next tier is measured from them. The server stays authoritative.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyOffers, balanceEstimate, type Offer } from "../src/live/balance.ts";

const tier: Offer = { label: "خصم 400", scope: "order", kind: "percent", value: 10, free_delivery: true, min: 400 };
const quantity: Offer = { label: "كمية", scope: "product", kind: "amount", value: 10, free_delivery: false, product_id: "b", product_name: "ب", min_qty: 2 };

test("a line with another offer does not count toward the order tier, and the next tier is measured without it", () => {
  const r = applyOffers([tier], [{ product_id: "a", qty: 1, price: 300 }, { product_id: "b", qty: 1, price: 200, offered: true }], 30);
  assert.deepEqual([r.items, r.counted, r.discount, r.deliveryDiscount, r.applied.length], [500, 300, 0, 0, 0]);
});

test("a reached quantity discount keeps its line out of the threshold; the order tier takes its share off the rest", () => {
  const r = applyOffers([tier, quantity], [{ product_id: "a", qty: 1, price: 450 }, { product_id: "b", qty: 2, price: 100 }], 30);
  assert.deepEqual([r.items, r.counted, r.discount, r.deliveryDiscount], [650, 450, 45 + 20, 30]);
  assert.deepEqual(r.applied.map((a) => [a.offer.label, a.discount, a.deliveryDiscount]), [["خصم 400", 45, 30], ["كمية", 20, 0]]);
  const below = applyOffers([tier, quantity], [{ product_id: "a", qty: 1, price: 450 }, { product_id: "b", qty: 1, price: 100 }], 30);
  assert.deepEqual([below.counted, below.discount], [550, 55], "below its quantity the line counts like any other");
});

test("an amount tier never passes the counted lines", () => {
  const r = applyOffers([{ scope: "order", kind: "amount", value: 500, free_delivery: false, min: 100 }],
    [{ product_id: "a", qty: 1, price: 300 }, { product_id: "b", qty: 1, price: 200, offered: true }], null);
  assert.deepEqual([r.counted, r.discount], [300, 300]);
});

test("the estimate marks the products that carry an offer and measures the next tier from the counted lines", () => {
  const context = {
    available: 1000, offers: [tier],
    areas: [{ id: "x", name: "س", province_id: "p", delivery_fee: 30 }],
    products: [
      { id: "a", name: "أ", description: "", price: 300, image: null, max_order_qty: null },
      { id: "b", name: "ب", description: "", price: 200, image: null, max_order_qty: null, regular_price: 250, offer: { kind: "discount" } as never },
    ],
  };
  const e = balanceEstimate(context, [{ product_id: "a", qty: 1 }, { product_id: "b", qty: 1 }], "x");
  assert.deepEqual([e.items, e.counted, e.fee, e.total, e.next?.min], [500, 300, 30, 530, 400]);
});

test("the gift tiers of the balance purchase name the buyer's price, not the board's", async () => {
  const { basketCountedText, basketPriceWord, basketSpoken, basketTierText } = await import("../../../packages/naturecare-ui/src/basket.ts");
  const money = (n: number) => `${n} ل.س`;
  const tier = { min_total: 500, get_qty: 1, gift_name: "زيت الأرغان" };
  const progress = { counted_total: 350, next: { id: "t", min_total: 500, get_qty: 1, gift_name: "زيت الأرغان", gift_product_id: "g" }, reached: null, gifts: [], chosen: null } as never;
  assert.equal(basketPriceWord("board"), "بأسعار اللوحة");
  assert.equal(basketPriceWord("buyer"), "بسعر شرائك");
  assert.equal(basketTierText(tier, money, "buyer"), "زيت الأرغان هدية عند بلوغ المنتجات 500 ل.س بسعر شرائك");
  assert.equal(basketCountedText(progress, money, "buyer"), "350 ل.س من 500 ل.س بسعر شرائك");
  assert.match(basketSpoken(progress, money, "her", "buyer"), /350 ل.س من 500 ل.س بسعر شرائك/);
  assert.equal(basketTierText(tier, money), "زيت الأرغان هدية عند بلوغ المنتجات 500 ل.س بأسعار اللوحة", "customer orders keep the board's prices");
});
