// Basket-value gifts in the captain app (docs/offers-basket.ar.md, phase 6; server 20261207060000): the private sale
// counts its lines toward captain_catalog's tiers, and a cart with another offer is offered no gift and names the offers
// that keep it away (owner, 8 December 2026; captain_sale_submit since 20261208130000); an order's gift is a free line tagged «هدية» with the note «هدية السلة», never sent in «تعديل المنتجات», and the counted lines are
// bound by the tier's value on the server, not by a quantity here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cartTotals, editLines } from "../src/domain/operations.ts";
import { editMin, freeItemNote, isFreeItem, saleBasket, saleBlockers, saleCounted } from "../src/domain/offers.ts";
import { basketBlockedText, basketDroppedText, basketHeadline, readBasketTiers } from "../../../packages/naturecare-ui/src/basket.ts";
import { freeRoleTag, readFreeLineOffer } from "../../../packages/naturecare-ui/src/freeOffer.ts";
import type { CatalogProduct, Item, Order } from "../src/domain/types.ts";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const money = (n: number) => `${n.toLocaleString("en-US")} ل.س`;
const product = (id: string, price: number, patch: Partial<CatalogProduct> = {}): CatalogProduct =>
  ({ id, name: `منتج ${id}`, admin_price: price, profit_cap: 0, available: 20, max_order_qty: null, offer: null, free_offer: null, ...patch });
const discount = { id: "d", kind: "discount", title: "خصم", description: "", discount_type: "percent", discount_value: 20, ends_at: null, max_per_order: null, remaining: null };
const bundle = { id: "b", kind: "bundle", title: "1+1", description: "", buy_qty: 1, get_qty: 1, gift_product_id: null, gift_name: "", ends_at: null, max_per_order: null, remaining: null };
const tiers = readBasketTiers([
  { id: "t300", kind: "basket", title: "هدية 300", description: "", min_total: 300000, get_qty: 1, gift_product_id: "oil", gift_name: "زيت الأرغان", gift_image: null, ends_at: null, remaining: null },
  { id: "t500", kind: "basket", title: "هدية 500", description: "", min_total: 500000, get_qty: 2, gift_product_id: "oil", gift_name: "زيت الأرغان", gift_image: null, ends_at: null, remaining: 9 },
], NOW);

test("a private cart with another offer is offered no gift and names the offers; one without offers counts toward the next tier", () => {
  const lines = [
    { product: product("cream", 120000), qty: 1, profit: 0 },
    { product: product("sun", 48000, { regular_admin_price: 60000, offer: discount as never }), qty: 1, profit: 0 },
    { product: product("rose", 100000, { regular_admin_price: 100000, free_offer: bundle as never }), qty: 1, profit: 0 },
  ];
  assert.deepEqual(saleBlockers(lines, NOW).map((c) => c.title), ["خصم", "1+1"], "the offers in the cart, each once");
  const offered = saleBasket([...lines, { product: product("serum", 300000), qty: 1, profit: 0 }], tiers, NOW)!;
  assert.deepEqual([offered.reached, offered.next, offered.gifts, offered.blocked.map((c) => c.title)], [null, null, [], ["خصم", "1+1"]],
    "above the tier too, a cart with offers is offered no gift (owner, 8 December 2026)");
  assert.equal(basketBlockedText(offered.blocked), "هدية السلة لا تُجمع مع أي عرض آخر، وفي هذا الطلب عروض «خصم» و«1+1».");
  assert.equal(basketDroppedText(offered, "him"), "أُزيلت هدية السلة: لا تُجمع مع العروض التي في هذا الطلب.");
  const bundleBelow = [{ product: product("rose", 100000, { free_offer: { ...bundle, buy_qty: 2 } as never }), qty: 1, profit: 0 }];
  assert.deepEqual(saleBlockers(bundleBelow, NOW).map((c) => c.title), ["1+1"],
    "«عرض هدية السلة يضاف فقط لسلة منتجات لا تحتوي منتجات بعروض»: a product with an offer, below its condition too");
  assert.equal(saleCounted(bundleBelow, NOW), 100000, "a bundle below its condition sells plainly and is counted");
  const plain = [{ product: product("cream", 120000), qty: 2, profit: 0 }, { product: product("mask", 100000), qty: 1, profit: 0 }];
  const below = saleBasket(plain.slice(0, 1), tiers, NOW)!;
  assert.deepEqual([below.reached, below.next?.missing, below.gifts, below.blocked], [null, 60000, [], []]);
  assert.equal(basketHeadline(below, money, "him"), "بقي 60,000 ل.س للحصول على هدية مجانية مميزة");
  assert.equal(basketDroppedText(below, "him"), "لم تعد الهدية المختارة ضمن هدايا هذه السلة، فأُزيلت. اختر هدية أخرى.");
  const more = [...plain, { product: product("serum", 80000), qty: 1, profit: 5000 }];
  const reached = saleBasket(more, tiers, NOW)!;
  assert.deepEqual([reached.counted_total, reached.reached?.id, reached.next?.id, reached.next?.missing], [420000, "t300", "t500", 80000]);
  assert.equal(basketHeadline(reached, money, "him"), "بقي 80,000 ل.س لهدية مجانية أكبر");
  assert.deepEqual(reached.gifts.map((g) => [g.tier_id, g.product_id, g.get_qty]), [["t300", "oil", 1]], "the gifts he may pick, from the tiers reached");
  assert.deepEqual(cartTotals(more, true), { total: 425000, owed: 420000, profit: 5000, pieces: 4 }, "the gift changes nothing in the cart's totals");
  assert.equal(saleBasket([], tiers, NOW), undefined, "an empty cart shows no bar");
  assert.equal(saleBasket(lines, [], NOW), undefined, "no live tier, no bar");
});

const item = (patch: Partial<Item>): Item => ({ id: "i", product_id: "cream", qty: 1, unit_price: 120000, list_price: 120000, products: { name: "كريم الترطيب" }, ...patch });
const tierLine = { id: "t300", kind: "basket", title: "هدية 300", min_total: 300000 };
const order = {
  id: "o7", order_no: 711, captain_id: "c1", status: "assigned", customer_name: "ميرا", customer_phone: "0933111111", customer_address: "",
  total: 325000, items_total: 320000, delivery_fee: 5000, created_at: "2026-12-07T09:00:00Z",
  order_items: [
    item({ id: "c", qty: 2, offer: { ...tierLine, role: "basket", regular_unit_price: 120000 } as never }),
    item({ id: "s", product_id: "serum", qty: 1, unit_price: 80000, products: { name: "سيروم فيتامين سي" }, offer: { ...tierLine, role: "basket", regular_unit_price: 80000 } as never }),
    item({ id: "g", product_id: "oil", qty: 1, unit_price: 0, list_price: 0, products: { name: "زيت الأرغان" },
      offer: { ...tierLine, role: "free", get_qty: 1, gift_product_id: "oil", regular_unit_price: 0 } as never }),
  ],
} as unknown as Order;

test("an order's basket gift is tagged «هدية» with its tier in the note, stays out of «تعديل المنتجات», and binds no counted line to a quantity", () => {
  assert.equal(isFreeItem(order.order_items[2]), true);
  assert.equal(isFreeItem(order.order_items[0]), false);
  assert.equal(freeRoleTag(readFreeLineOffer(order.order_items[2].offer)!).label, "هدية");
  assert.equal(freeRoleTag(readFreeLineOffer(order.order_items[0].offer)!).label, "ضمن هدية السلة");
  assert.equal(freeItemNote(order, order.order_items[2]), "هدية السلة «هدية 300»");
  assert.deepEqual(editLines(order).map((l) => [l.product_id, l.qty, l.min ?? 1]), [["cream", 2, 1], ["serum", 1, 1]]);
  assert.equal(editMin(order.order_items[0]), 1, "the tier's value is the server's check (its Arabic message is shown as is)");
});
