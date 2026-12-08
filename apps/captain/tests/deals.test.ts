// The owner's new offers in the captain app (8 December 2026; server 20261208110000 and 20261208120000): an order's
// reduced pieces and bundle lines follow their product in «تعديل المنتجات», a half-price offer's lines are not read as a
// discount, and the catalogue's free delivery, clearance and 24-hour offer are read from the product.
import { test } from "node:test";
import assert from "node:assert/strict";
import { editLines, editSummary } from "../src/domain/operations.ts";
import { followItems, itemDeal, itemOffer, productClearance, productDelivery } from "../src/domain/offers.ts";
import type { CatalogProduct, Item, Order } from "../src/domain/types.ts";

const m = { id: "m1", kind: "multibuy", title: "الثالثة بنصف السعر", buy_qty: 2, get_qty: 1, discount_type: "percent", discount_value: 50, ends_at: null };
const c = { id: "c1", kind: "combo", title: "باقة العناية", ends_at: null };
const item = (patch: Partial<Item>): Item => ({ id: "i", product_id: "argan", qty: 1, unit_price: 100, list_price: 100, products: { name: "زيت الأرغان" }, ...patch });
const order = {
  id: "o1", order_no: 7, captain_id: "c1", status: "in_delivery", customer_name: "ميرا", customer_phone: "0933111111", customer_address: "",
  total: 0, items_total: 0, delivery_fee: 7, created_at: "2026-12-08T09:00:00Z",
  order_items: [
    item({ id: "paid", qty: 2, unit_price: 120, offer: { ...m, role: "paid", regular_unit_price: 120 } as never }),
    item({ id: "half", qty: 1, unit_price: 60, offer: { ...m, role: "half", regular_unit_price: 120, for_product: "argan" } as never }),
    item({ id: "rose", product_id: "rose", qty: 1, unit_price: 100, products: { name: "ماء الورد" }, offer: null }),
    item({ id: "rose-combo", product_id: "rose", qty: 1, unit_price: 80, products: { name: "ماء الورد" }, offer: { ...c, role: "combo", for_product: "rose", regular_unit_price: 100 } as never }),
    item({ id: "musk", product_id: "musk", qty: 1, unit_price: 70, products: { name: "مسك" }, offer: { ...c, role: "combo", for_product: "musk", regular_unit_price: 90 } as never }),
  ],
} as unknown as Order;

test("an edit names the full-price pieces: the reduced piece and a bundle's line beside its product follow it", () => {
  assert.deepEqual(editLines(order).map((l) => [l.product_id, l.qty]), [["argan", 2], ["rose", 1], ["musk", 1]],
    "the reduced piece is not added to its product's quantity (the server keeps it with them)");
  assert.deepEqual(followItems(order).map((i) => [i.id, itemDeal(i)?.label]), [["half", "نصف السعر"], ["rose-combo", "باقة"]]);
  const summary = editSummary(order, editLines(order).map((l) => (l.product_id === "argan" ? { ...l, qty: 1 } : l)));
  assert.equal(summary.recount, true, "a change makes the server price the reduced pieces and the bundles again");
});

test("a half-price offer's lines carry no discount tag; a bundle's line has its own", () => {
  assert.equal(itemOffer(order.order_items[0]), undefined);
  assert.equal(itemOffer(order.order_items[1]), undefined);
  assert.equal(itemDeal(order.order_items[0]), undefined, "the full-price pieces have no tag");
  assert.equal(itemDeal(order.order_items[1])?.label, "نصف السعر");
});

test("the catalogue's free delivery and clearance are read from the product", () => {
  const product = (patch: Partial<CatalogProduct>) => ({ id: "rose", name: "ماء الورد", admin_price: 100, available: 5, ...patch }) as CatalogProduct;
  assert.equal(productDelivery(product({ delivery_offer: { id: "d1", kind: "delivery", title: "توصيل مجاني", ends_at: null } }))?.id, "d1");
  assert.equal(productDelivery(product({})), undefined);
  const clearance = productClearance(product({ offer: { id: "o", kind: "discount", title: "تصفية", ends_at: null, discount_type: "percent", discount_value: 30,
    style: "clearance", remaining: 12, total_limit: 40, provinces: ["حلب"] } as never }));
  assert.deepEqual([clearance?.remaining, clearance?.provinces], [12, ["حلب"]]);
  assert.equal(productClearance(product({})), undefined);
});
