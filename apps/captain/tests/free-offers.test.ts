// Free-piece offers in the captain app (docs/offers-free-pieces.ar.md, phase 5; server 20261207050000): a line's role
// (paid, free, trigger) in the order, delivery and private lists; «تعديل المنتجات» names the sold lines only and never
// takes an offer below its condition; the private sale predicts the free pieces when the catalogue sends the offer, and
// prices a bundle's paid pieces as a normal sale: the regular console price (no discount) with his profit, within the cap
// of that price (owner, 7 December 2026). Figures follow tests/offers-bundles.test.cjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cartProblem, cartTotals, editChangeList, editLines, editSummary, freeItemsLabel } from "../src/domain/operations.ts";
import { cartSavings, editMin, freeItemNote, isFreeItem, itemFree, saleFree, saleLine } from "../src/domain/offers.ts";
import { freeHint, freeRoleTag, soldLines } from "../../../packages/naturecare-ui/src/freeOffer.ts";
import type { CatalogProduct, Item, Order } from "../src/domain/types.ts";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const LRI = "⁦", PDI = "⁩";
const terms = { id: "f1", kind: "bundle", title: "2+1 ماء الورد", buy_qty: 2, get_qty: 1, gift_product_id: "rose", gift_name: "ماء الورد", ends_at: null };
const item = (patch: Partial<Item>): Item => ({ id: "i", product_id: "rose", qty: 1, unit_price: 100, list_price: 100, products: { name: "ماء الورد" }, ...patch });
// working_orders after placing four roses on 2+1 and one oil: the paid roses, the oil, then two... one free rose.
const order = {
  id: "o1", order_no: 521, captain_id: "c1", status: "in_delivery", customer_name: "ميرا", customer_phone: "0933111111", customer_address: "",
  total: 407, items_total: 400, delivery_fee: 7, created_at: "2026-12-07T09:00:00Z",
  order_items: [
    item({ id: "paid", qty: 4, unit_price: 100, offer: { ...terms, role: "paid", regular_unit_price: 110 } as never }),
    item({ id: "oil", product_id: "oil", qty: 1, unit_price: 57, products: { name: "زيت الأرغان" }, offer: null }),
    item({ id: "free", qty: 2, unit_price: 0, list_price: 0, offer: { ...terms, role: "free", regular_unit_price: 0, for_product: "rose" } as never }),
  ],
} as unknown as Order;

test("each line says what it sells with: the paid pieces, the free piece, the product that brings a gift", () => {
  assert.equal(itemFree(order.order_items[0])?.role, "paid");
  assert.equal(isFreeItem(order.order_items[2]), true);
  assert.equal(isFreeItem(order.order_items[1]), false);
  assert.equal(freeRoleTag(itemFree(order.order_items[0])!).label, "2+1 ماء الورد");
  assert.equal(freeRoleTag(itemFree(order.order_items[2])!).label, "هدية");
  assert.equal(freeItemNote(order, order.order_items[2]), "بعرض «2+1 ماء الورد»");
  const gift = { ...order, order_items: [
    item({ id: "t", product_id: "oil", qty: 2, products: { name: "زيت الأرغان · 250 مل" }, offer: { ...terms, kind: "gift", title: "هدية الزيت", role: "trigger" } as never }),
    item({ id: "g", qty: 1, unit_price: 0, offer: { ...terms, kind: "gift", title: "هدية الزيت", role: "free", for_product: "oil" } as never }),
  ] } as Order;
  assert.equal(freeItemNote(gift, gift.order_items[1]), "هدية مع زيت الأرغان · 250 مل", "the option by its full name");
  assert.equal(freeRoleTag(itemFree(gift.order_items[0])!).label, "يجلب هدية · هدية الزيت");
  assert.equal(freeItemNote(gift, gift.order_items[0]), "");
});

test("«تعديل المنتجات» sends the sold lines only, keeps the offer's condition, and the free pieces add nothing", () => {
  const lines = editLines(order);
  assert.deepEqual(lines.map((l) => [l.product_id, l.qty, l.min ?? 1]), [["rose", 4, 2], ["oil", 1, 1]], "the free roses are not added to the paid four");
  assert.equal(editMin(order.order_items[0]), 2);
  assert.equal(editMin(order.order_items[1]), 1);
  assert.equal(editMin(item({ qty: 1, offer: { ...terms, role: "paid" } as never })), 1, "never above what the line holds");
  const draft = lines.map((l) => (l.product_id === "rose" ? { ...l, qty: 6 } : l));
  assert.deepEqual(editChangeList(order, draft).map((c) => [c.label, c.before, c.after]), [["ماء الورد", "× 4", "× 6"]]);
  assert.equal(editSummary(order, lines).itemsTotal, 457);
  assert.deepEqual(soldLines(order.order_items).map((i) => i.id), ["paid", "oil"]);
});

const cream = (patch: Partial<CatalogProduct> = {}): CatalogProduct => ({
  id: "rose", name: "ماء الورد", admin_price: 80, regular_admin_price: 100, profit_cap: 20, available: 9, max_order_qty: null,
  offer: { id: "d", kind: "discount", title: "خصم", description: "", discount_type: "percent", discount_value: 20, ends_at: null, max_per_order: 2, remaining: null },
  free_offer: { ...terms, description: "", max_per_order: null, remaining: null } as never, ...patch,
});

test("the private sale reads the free offer when the catalogue sends it, and sells a bundle's paid pieces at the regular price with his profit", () => {
  assert.equal(saleFree(cream({ free_offer: null })), undefined, "captain_catalog does not send it yet");
  const below = saleLine(cream(), 1, 5, NOW);
  assert.deepEqual([below.pieces, below.bundle, below.unit, below.profit], [0, false, 80, 5], "below the condition the discount and the profit stay");
  assert.equal(below.hint, `أضف قطعة ليحصل الزبون على قطعة مجانية بعرض ${LRI}2+1${PDI}`);
  assert.equal(freeHint(saleFree(cream())!, 1, "him"), below.hint);
  const at = saleLine(cream(), 5, 5, NOW);
  assert.deepEqual([at.pieces, at.bundle, at.unit, at.profit, at.line], [2, true, 100, 5, { product_id: "rose", name: "ماء الورد", qty: 2 }]);
  assert.equal(at.message, `أُضيفت قطعتان مجانيتان بعرض ${LRI}2+1${PDI}`);
  assert.deepEqual(cartTotals([{ product: cream(), qty: 5, profit: 5 }], true), { total: 525, owed: 500, profit: 25, pieces: 5 });
  assert.equal(cartProblem([{ product: cream(), qty: 5, profit: 5 }], true, NOW), null, "the discount's per-order limit does not bind a bundle");
  assert.equal(cartProblem([{ product: cream(), qty: 5, profit: 18 }], true, NOW), null, "his cap is the regular price's (20), not the discount's (16)");
  assert.equal(cartProblem([{ product: cream(), qty: 5, profit: 21 }], true, NOW), "ربحك يتجاوز سقف ماء الورد");
  assert.equal(cartSavings([{ product: cream(), qty: 5 }], NOW), 0, "no discount on a bundle");
  assert.equal(cartSavings([{ product: cream(), qty: 1 }], NOW), 20);
  const gift = saleLine(cream({ offer: null, admin_price: 100, free_offer: { ...terms, kind: "gift", gift_product_id: "oil", gift_name: "زيت الأرغان", description: "", max_per_order: null, remaining: null, unit_price: null } as never }), 2, 5, NOW);
  assert.deepEqual([gift.bundle, gift.unit, gift.profit, gift.line], [false, 100, 5, { product_id: "oil", name: "زيت الأرغان", qty: 1 }], "a gift's product keeps its price and profit");
});

// «إزالة الهدية» (owner, 7 December 2026; server 20261207110000): one change in the edit removes every free piece of the
// order; the paid lines keep their price and come back marked "gift_removed", with no condition left on them.
test("«إزالة الهدية» is one reviewed change, and a line whose gift was removed says so and keeps no condition", () => {
  const lines = editLines(order);
  assert.deepEqual(editChangeList(order, lines, true).map((c) => [c.key, c.label, c.before, c.after]), [["gifts", "القطع المجانية", "ماء الورد ×2", "تُزال"]]);
  assert.deepEqual(editChangeList(order, lines, false), [], "nothing to review without it");
  assert.equal(freeItemsLabel(order), "ماء الورد ×2");
  const removed = item({ id: "paid", qty: 4, offer: { ...terms, role: "paid", regular_unit_price: 110, gift_removed: true } as never });
  assert.equal(itemFree(removed)?.gift_removed, true);
  assert.equal(isFreeItem(removed), false);
  assert.equal(editMin(removed), 1, "the condition no longer binds a line whose gift was removed");
  assert.deepEqual(freeRoleTag(itemFree(removed)!), { label: "أُزيلت الهدية · 2+1 ماء الورد", spoken: "أُزيلت القطع المجانية من عرض «2+1 ماء الورد»", tone: "attention" });
  const counted = item({ offer: { id: "b", kind: "basket", role: "basket", title: "هدية 300", min_total: 300, gift_removed: true } as never });
  assert.deepEqual(freeRoleTag(itemFree(counted)!), { label: "أُزيلت هدية السلة", spoken: "أُزيلت هدية السلة «هدية 300» من الطلب", tone: "attention" });
});

test("a seller's own gift is a free piece too: tagged, kept out of an edit, and named when he hands the order over", () => {
  const hers = { ...order, order_items: [
    item({ id: "paid", qty: 2, unit_price: 115000, offer: { kind: "seller_gift", title: "عرض معرض سارة" } as never }),
    item({ id: "g", product_id: "soap", qty: 1, unit_price: 0, list_price: 0, products: { name: "عيّنة صابون الورد" },
      offer: { seller_offer_id: "o-1", kind: "seller_gift", title: "عرض معرض سارة", role: "free", for_product: "rose", buy_qty: 2, get_qty: 1,
        funded_by: "seller", regular_unit_price: 4000 } as never }),
  ] } as Order;
  assert.equal(isFreeItem(hers.order_items[1]), true);
  assert.equal(freeRoleTag(itemFree(hers.order_items[1])!).label, "هدية");
  assert.deepEqual(editLines(hers).map((l) => l.product_id), ["rose"], "the gift is not sent");
  assert.equal(freeItemsLabel(hers), "عيّنة صابون الورد ×1");
});
