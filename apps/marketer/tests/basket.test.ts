// Basket-value gifts in the marketer app (docs/offers-basket.ar.md, phase 6; server 20261207060000): the catalogue's
// live tiers, the quote's `basket` as the bar says it (in the server's console-price amounts, never worked out here),
// the gift line among the free lines, the counted lines' tag, and the edit that keeps the gift read-only.
// Figures follow the document's example and tests/offers-basket.test.cjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  basketCountedText, basketEditNote, basketGift, basketGiftImage, basketHeadline, basketMissingText, basketProgressFor, basketReachedText, basketShare, basketSpoken,
  basketTierText, readBasket, readBasketTiers,
} from "../../../packages/naturecare-ui/src/basket.ts";
import { freeEditMin, freeLineNote, freeLinesOf, freeRoleTag, isFreeLine, readFreeLineOffer, soldLines } from "../../../packages/naturecare-ui/src/freeOffer.ts";
import { editDraft, editPayload, freeEditLines } from "../src/live/storefront/orderEdit.ts";
import type { Order } from "../src/live/model.ts";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const hours = (n: number) => new Date(NOW + n * 3_600_000).toISOString();
const money = (n: number) => `${n.toLocaleString("en-US")} ل.س`;
const tier = (id: string, min: number, extra: Record<string, unknown> = {}) => ({
  id, kind: "basket", title: `هدية ${min}`, description: "", min_total: min, get_qty: 1, gift_product_id: "oil", gift_name: "زيت الأرغان",
  gift_image: `https://img.test/${id}.png`, starts_at: hours(-5), ends_at: null, remaining: null, ...extra,
});

test("the catalogue's tiers: live ones only, lowest first, whole or left out", () => {
  const tiers = readBasketTiers([
    tier("t500", 500000, { get_qty: 2, gift_image: "" }),
    tier("t300", 300000, { ends_at: hours(30), remaining: 12 }),
    tier("ended", 100000, { ends_at: hours(-1) }),
    tier("spent", 200000, { remaining: 0 }),
    { id: "broken", min_total: 0, get_qty: 1, gift_product_id: "oil", gift_name: "زيت" },
    { ...tier("nogift", 400000), gift_name: "" },
  ], NOW);
  assert.deepEqual(tiers.map((t) => [t.id, t.min_total, t.get_qty, t.gift_image, t.remaining]), [
    ["t300", 300000, 1, "https://img.test/t300.png", 12], ["t500", 500000, 2, null, null]]);
  assert.deepEqual(readBasketTiers(undefined), [], "an older server sends none");
  assert.deepEqual(readBasketTiers({}), []);
  assert.equal(basketTierText(tiers[1], money), "قطعتان من زيت الأرغان هدية عند بلوغ المنتجات 500,000 ل.س بأسعار اللوحة");
});

// The document's example: counted 350, the 300 tier reached, the 500 tier next with 150 missing.
const quoteBasket = {
  counted_total: 350,
  reached: { id: "t300", title: "هدية 300", min_total: 300, get_qty: 1, gift_product_id: "oil", gift_name: "Oil" },
  next: { id: "t500", title: "هدية 500", min_total: 500, get_qty: 2, gift_product_id: "oil", gift_name: "Oil", missing: 150 },
};

test("the quote's basket is read as sent, and the bar says it in the server's amounts", () => {
  const progress = readBasket(quoteBasket)!;
  assert.equal(progress.counted_total, 350);
  assert.equal(progress.reached?.id, "t300");
  assert.equal(progress.next?.missing, 150, "the missing amount is the server's, not worked out");
  assert.equal(basketShare(progress), 0.7);
  assert.equal(basketHeadline(progress, money), "بقي 150 ل.س لهدية أكبر: قطعتان من Oil", "a tier reached, a higher one ahead");
  assert.equal(basketCountedText(progress, money), "350 ل.س من 500 ل.س بأسعار اللوحة");
  assert.equal(basketSpoken(progress, money), "بقي 150 ل.س لهدية أكبر: قطعتان من Oil، 350 ل.س من 500 ل.س بأسعار اللوحة، منتجات العروض لا تُحسب في الحد.");
  const below = readBasket({ ...quoteBasket, counted_total: 120, reached: null, next: { ...quoteBasket.reached, missing: 180 } })!;
  assert.equal(basketHeadline(below, money), "بقي 180 ل.س لتحصلي على هدية: Oil");
  assert.equal(basketShare(below), 0.4);
  assert.equal(basketMissingText({ ...quoteBasket.next }, money, "him"), "بقي 150 ل.س ليحصل الزبون على هدية: قطعتان من Oil");
  const top = readBasket({ counted_total: 620, reached: quoteBasket.next, next: null })!;
  assert.equal(basketHeadline(top, money), "بلغتِ هدية السلة: قطعتان من Oil");
  assert.equal(basketShare(top), 1);
  assert.equal(basketCountedText(top, money), "620 ل.س من 500 ل.س بأسعار اللوحة");
  assert.equal(basketReachedText(quoteBasket.reached, "him"), "بلغ الطلب هدية السلة: Oil");
  assert.equal(readBasket(undefined), undefined, "no live tier, or an edit's quote");
  assert.equal(readBasket({ counted_total: 10, reached: null, next: null }), undefined);
  assert.equal(readBasket({ counted_total: "x" }), undefined);
  assert.equal(basketGift({ get_qty: 11, gift_name: "زيت" }), "11 قطعة من زيت");
  assert.equal(basketGift({ get_qty: 4, gift_name: "زيت" }), "4 قطع من زيت");
});

test("the gift's picture comes from the catalogue's tier of the same id, else of the same gift", () => {
  const tiers = readBasketTiers([tier("t300", 300), tier("t500", 500, { gift_product_id: "rose", gift_image: "https://img.test/rose.png" })], NOW);
  assert.equal(basketGiftImage(tiers, { id: "t500", gift_product_id: "rose" }), "https://img.test/rose.png");
  assert.equal(basketGiftImage(tiers, { id: "gone", gift_product_id: "oil" }), "https://img.test/t300.png");
  assert.equal(basketGiftImage(tiers, { id: "gone", gift_product_id: "none" }), null);
  assert.equal(basketGiftImage(tiers, null), null);
});

test("the server's own prediction rule (for a sale without a quote): the highest tier reached, then the next with what it misses", () => {
  const tiers = readBasketTiers([tier("t300", 300), tier("t500", 500, { get_qty: 2 })], NOW);
  assert.deepEqual(basketProgressFor(tiers, 299.99)?.next, { id: "t300", title: "هدية 300", min_total: 300, get_qty: 1, gift_product_id: "oil", gift_name: "زيت الأرغان", missing: 0.01 });
  assert.equal(basketProgressFor(tiers, 300)?.reached?.id, "t300", "reaching the threshold exactly counts");
  assert.equal(basketProgressFor(tiers, 800)?.reached?.id, "t500");
  assert.equal(basketProgressFor(tiers, 800)?.next, null);
  assert.equal(basketProgressFor([], 800), undefined);
});

// An order with a basket tier reached: two counted lines, one on a discount (not counted), then the gift.
const counted = (unit: number) => ({ id: "t300", kind: "basket", role: "basket", title: "هدية 300", min_total: 300000, regular_unit_price: unit });
const giftOffer = { id: "t300", kind: "basket", role: "free", title: "هدية 300", min_total: 300000, get_qty: 1, gift_product_id: "oil", regular_unit_price: 0 };
const order: Order = {
  id: "o9", order_no: 610, status: "new", customer_name: "ميرا", customer_address: "المزة", customer_phone: "0933111111", created_at: "2026-12-07T10:00:00Z",
  delivery_fee: 5000, total: 405000, assignment_reason: null, items_total: 400000,
  items: [
    { product_id: "cream", name: "كريم الترطيب", qty: 2, unit_price: 120000, profit: 10000, offer: counted(120000) as never },
    { product_id: "serum", name: "سيروم فيتامين سي", qty: 1, unit_price: 100000, profit: 8000, offer: counted(100000) as never },
    { product_id: "sun", name: "واقي الشمس", qty: 1, unit_price: 60000, profit: 2000, offer: { id: "d", kind: "discount", role: "discount", title: "صيف", discount_type: "percent", discount_value: 20, ends_at: null } as never },
    { product_id: "oil", name: "زيت الأرغان", qty: 1, unit_price: 0, profit: 0, offer: giftOffer as never },
  ],
};

test("an order's basket lines: the gift is a free line without a product behind it, the counted lines keep their place", () => {
  const gift = readFreeLineOffer(giftOffer)!;
  assert.deepEqual([gift.kind, gift.role, gift.get_qty, gift.buy_qty, gift.min_total, gift.for_product], ["basket", "free", 1, 0, 300000, undefined]);
  const line = readFreeLineOffer(counted(120000))!;
  assert.deepEqual([line.kind, line.role, line.min_total], ["basket", "basket", 300000], "a counted line has no gift count of its own");
  assert.equal(readFreeLineOffer({ ...giftOffer, get_qty: null }), undefined, "a gift without its count is not whole");
  assert.equal(readFreeLineOffer({ ...giftOffer, min_total: 0 }), undefined);
  assert.equal(isFreeLine(order.items[3]), true);
  assert.equal(isFreeLine(order.items[0]), false);
  assert.deepEqual(soldLines(order.items).map((i) => i.product_id), ["cream", "serum", "sun"]);
  assert.deepEqual(freeRoleTag(gift), { label: "هدية", spoken: "هدية السلة «هدية 300»، مجاناً", tone: "gold" }, "the same «هدية» tag as every free piece");
  assert.deepEqual(freeRoleTag(line), { label: "ضمن هدية السلة", spoken: "محسوب في حد هدية السلة «هدية 300»", tone: "brand" });
  assert.equal(freeLineNote(gift), "هدية السلة «هدية 300»");
  const lines = freeLinesOf(order.items);
  assert.deepEqual(lines.map((l) => [l.line.name, l.note, l.message, l.forName]), [["زيت الأرغان", "هدية السلة «هدية 300»", "أُضيفت هدية السلة: زيت الأرغان", undefined]]);
});

test("the edit names the sold lines, keeps the gift read-only with the tier's rule, and binds no counted line to a minimum", () => {
  const draft = editDraft(order);
  assert.deepEqual(draft.lines.map((l) => [l.product_id, l.qty, l.min]), [["cream", 2, 1], ["serum", 1, 1], ["sun", 1, 1]]);
  assert.deepEqual(editPayload(draft).items.map((i) => i.product_id), ["cream", "serum", "sun"], "the gift is never sent");
  assert.deepEqual(freeEditLines(order).map((l) => [l.name, l.qty, l.note, l.offer.kind]), [["زيت الأرغان", 1, "هدية السلة «هدية 300»", "basket"]]);
  // The gift's picture in the edit comes from the catalogue's tier, found by the line's product when the tier is gone.
  const [gift] = freeEditLines(order);
  assert.equal(basketGiftImage([{ id: "other", gift_product_id: gift.product_id ?? "", gift_image: "https://img.test/argan.png" }],
    { id: gift.offer.id, gift_product_id: gift.offer.gift_product_id ?? gift.product_id ?? "" }), "https://img.test/argan.png");
  assert.equal(freeEditMin(order.items[0]), 1);
  assert.equal(basketEditNote(300000, money),
    "تبقى هدية السلة ما بقيت قيمة منتجاتها المحسوبة عند حدها (300,000 ل.س بأسعار اللوحة)؛ لإزالة الهدية أزيلي منتجاتها كلها. المنتج المضاف بالتعديل لا يدخل في الحد.");
  assert.match(basketEditNote(undefined, money, "him"), /^تبقى هدية السلة ما بقيت قيمة منتجاتها المحسوبة عند حدها؛ لإزالة الهدية أزل منتجاتها كلها\./);
});
