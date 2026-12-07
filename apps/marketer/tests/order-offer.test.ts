// The order discount and free delivery of a basket tier in the marketer app (docs/offers-basket.ar.md, stage C2; server
// 20261207150000): the catalogue's tiers, the quote's offer and next tier as the screens say them, the rows under the
// delivery fee, and the edit that leaves a recounted total to the server. Figures follow tests/offers-order-discount.test.cjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  orderOfferBenefit, orderOfferNextText, orderOfferNote, orderOfferRows, orderOfferSaved, orderTierText, readOrderOffer, readOrderOfferNext, readOrderTiers,
} from "../../../packages/naturecare-ui/src/orderOffer.ts";
import { editDraft, editTotals } from "../src/live/storefront/orderEdit.ts";
import type { Order } from "../src/live/model.ts";

const money = (n: number) => `${n} ل.س`;
const raw = {
  id: "t10", title: "خصم 400", min_total: "400", discount_type: "percent", discount_value: "10", free_delivery: true, ends_at: null,
};

test("the catalogue's tiers: lowest first; a tier that gives nothing or has ended is left out", () => {
  const now = Date.parse("2026-12-07T10:00:00Z");
  const tiers = readOrderTiers([
    raw,
    { id: "ship", title: "توصيل 300", min_total: 300, discount_type: null, discount_value: null, free_delivery: true, ends_at: "2026-12-08T00:00:00Z" },
    { id: "none", title: "لا شيء", min_total: 100, discount_type: null, discount_value: null, free_delivery: false },
    { id: "old", title: "انتهى", min_total: 50, discount_type: "amount", discount_value: 5, free_delivery: false, ends_at: "2026-12-06T00:00:00Z" },
  ], now);
  assert.deepEqual(tiers.map((t) => [t.id, t.min_total, t.kind, t.value, t.free_delivery]), [["ship", 300, "none", 0, true], ["t10", 400, "percent", 10, true]]);
  assert.deepEqual(readOrderTiers(undefined), [], "an older server sends none");
  assert.equal(orderOfferBenefit(tiers[1], money), "خصم 10% + توصيل مجاني");
  assert.equal(orderOfferBenefit({ kind: "amount", value: 5000, free_delivery: false }, money), "خصم 5000 ل.س");
  assert.equal(orderTierText(tiers[0], money), "عند بلوغ المنتجات 300 ل.س بأسعار اللوحة");
});

test("a quote that took a tier: its rows under the delivery fee and what the customer saved", () => {
  const quote = { items_total: 560, delivery_fee: 7, discount: 50, delivery_discount: 7, total: 510,
    offer: { id: "t10", title: "خصم 400", label: "خصم 400", scope: "order", min: 400, kind: "percent", value: 10, free_delivery: true, discount: 50, delivery_discount: 7 } };
  const taken = readOrderOffer(quote);
  assert.deepEqual(taken.offer, { id: "t10", title: "خصم 400", min: 400, kind: "percent", value: 10, free_delivery: true });
  assert.deepEqual(orderOfferRows(taken), [
    { key: "discount", label: "عرض الإدارة · خصم 400", amount: 50 },
    { key: "delivery", label: "توصيل مجاني (عرض الإدارة)", amount: 7 },
  ]);
  assert.equal(orderOfferSaved(taken), 57);
  assert.deepEqual(orderOfferRows(readOrderOffer({ discount: 0, delivery_discount: 0, offer: null })), [], "no tier, no rows");
  assert.deepEqual(readOrderOffer({ total: 231 }), { offer: null, discount: 0, delivery_discount: 0 }, "an older server sends none");
});

test("a shipping order takes the discount, never a waived shipping fee", () => {
  const shipped = readOrderOffer({ discount: 50, delivery_discount: 0, offer: { id: "t10", title: "خصم 400", kind: "percent", value: 10, free_delivery: true } });
  assert.deepEqual(orderOfferRows(shipped).map((r) => r.key), ["discount"]);
});

test("the next tier: what is missing and what it gives; nothing once nothing is missing", () => {
  const next = readOrderOfferNext({ id: "t10", title: "خصم 400", min_total: 400, missing: 100, discount_type: "percent", discount_value: 10, free_delivery: true });
  assert.ok(next);
  assert.equal(orderOfferNextText(next, money), "بقي 100 ل.س للحصول على خصم 10% + توصيل مجاني");
  assert.equal(readOrderOfferNext({ id: "t10", min_total: 400, missing: 0, discount_type: "percent", discount_value: 10 }), null);
  assert.equal(readOrderOfferNext(null), null);
});

test("the note names who bears the offer, in each app's voice", () => {
  assert.match(orderOfferNote("her"), /ويبقى ربحك وأجرة الكابتن كما هما/);
  assert.match(orderOfferNote("him"), /وتبقى أجرتك وربحك كما هما/);
});

test("an edit keeps the net total while the lines stay; once they change the server recounts the tier", () => {
  const order = {
    id: "o", order_no: 1, status: "new", customer_name: "Adel", customer_address: "Mazza", customer_phone: "0933111111", created_at: "2026-12-07T10:00:00Z",
    items_total: 560, delivery_fee: 7, total: 510, discount: 50, delivery_discount: 7, assignment_reason: null,
    offer: { id: "t10", title: "خصم 400", kind: "percent", value: 10, free_delivery: true },
    items: [{ product_id: "rose", name: "Rose", qty: 5, unit_price: 112, profit: 2 }],
  } as Order;
  const draft = editDraft(order);
  assert.deepEqual(editTotals(order, draft), { items_total: 560, total: 510, profit: 10, pieces: 5 }, "before the edit: the order's net total");
  const fewer = { ...draft, lines: draft.lines.map((l) => ({ ...l, qty: 4 })) };
  assert.equal(editTotals(order, fewer).total, null, "4 roses may keep or lose the tier: the server says");
  const plain = { ...order, discount: 0, delivery_discount: 0, offer: null } as Order;
  assert.equal(editTotals(plain, { ...editDraft(plain), lines: fewer.lines }).total, 455, "without a tier the total is the products and the delivery");
});
