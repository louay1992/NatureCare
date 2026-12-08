// Basket-value gifts in the marketer app (docs/offers-basket.ar.md, phase 6; server 20261207060000, 20261207130000): the
// catalogue's live tiers and their gifts, the quote's `basket` as the bar says it (in the server's console-price amounts,
// never worked out here), the gifts she may pick and the one she picked (the gift is her choice since 7 December 2026),
// the gift line among the free lines, the counted lines' tag, and the edit that keeps the gift read-only.
// Figures follow the document's example and tests/offers-basket.test.cjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  basketChoices, basketChosen, basketCountedText, basketEditNote, basketGift, basketGiftImage, basketGiftsText, basketHeadline, basketMissingText, basketNudge,
  basketOfferCopy, basketOfferLine, basketProgressFor, basketReachedText, basketShare, basketSpoken, basketTierText, readBasket, readBasketTiers, withBasketGift,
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
  assert.deepEqual(tiers[1].gifts, [{ product_id: "oil", name: "زيت الأرغان", image: null }], "an older server's single gift is the list");
  assert.equal(basketTierText(tiers[1], money), "قطعتان من زيت الأرغان هدية عند بلوغ المنتجات 500,000 ل.س بأسعار اللوحة");
});

test("a tier lists its gifts in the administration's order, and the cart says it is a choice", () => {
  const [t] = readBasketTiers([tier("t300", 300000, { gift_product_id: "rose", gift_name: "ماء الورد", gifts: [
    { product_id: "rose", name: "ماء الورد", image: "https://img.test/rose.png" }, { product_id: "oil", name: "زيت الأرغان", image: null },
    { product_id: "", name: "بلا معرّف" }, { product_id: "soap", name: "صابون الغار", image: "https://img.test/soap.png" }] })], NOW);
  assert.deepEqual(t.gifts.map((g) => [g.product_id, g.image]), [["rose", "https://img.test/rose.png"], ["oil", null], ["soap", "https://img.test/soap.png"]]);
  assert.equal(basketGiftsText(t), "هدية تُختار من 3 هدايا");
  assert.equal(basketGiftsText({ ...t, get_qty: 2, gifts: t.gifts.slice(0, 2) }), "قطعتان من هدية تُختار من هديتين");
  assert.equal(basketTierText(t, money), "هدية تُختار من 3 هدايا عند بلوغ المنتجات 300,000 ل.س بأسعار اللوحة");
  assert.equal(basketGiftImage([t], { id: "other", gift_product_id: "soap" }), "https://img.test/soap.png", "each gift has its own picture");
  assert.equal(basketGiftImage([t], { id: "t300", gift_product_id: "oil" }), null, "never another gift's picture");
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
  assert.equal(basketHeadline(progress, money), "بقي 150 ل.س لهدية مجانية أكبر", "a tier reached, a higher one ahead");
  assert.equal(basketCountedText(progress, money), "350 ل.س من 500 ل.س بأسعار اللوحة");
  assert.equal(basketSpoken(progress, money), "بقي 150 ل.س لهدية مجانية أكبر، 350 ل.س من 500 ل.س بأسعار اللوحة، هدية السلة لا تُجمع مع العروض: تظهر للسلة التي ليس فيها منتج عليه عرض.");
  const below = readBasket({ ...quoteBasket, counted_total: 120, reached: null, next: { ...quoteBasket.reached, missing: 180 } })!;
  assert.equal(basketHeadline(below, money), "بقي 180 ل.س للحصول على هدية مجانية مميزة", "the owner's words");
  assert.equal(basketShare(below), 0.4);
  assert.equal(basketMissingText({ ...quoteBasket.next }, money, "him"), "بقي 150 ل.س للحصول على هدية مجانية مميزة");
  const top = readBasket({ counted_total: 620, reached: quoteBasket.next, next: null })!;
  assert.equal(basketHeadline(top, money), "قيمة السلة مؤهلة للحصول على هدية مجانية مميزة");
  assert.equal(basketShare(top), 1);
  assert.equal(basketCountedText(top, money), "620 ل.س من 500 ل.س بأسعار اللوحة");
  assert.equal(basketReachedText(quoteBasket.reached, "him"), "قيمة السلة مؤهلة للحصول على هدية مجانية مميزة");
  assert.equal(readBasket(undefined), undefined, "no live tier, or an edit's quote");
  assert.equal(readBasket({ counted_total: 10, reached: null, next: null }), undefined);
  assert.equal(readBasket({ counted_total: "x" }), undefined);
  assert.equal(basketGift({ get_qty: 11, gift_name: "زيت" }), "11 قطعة من زيت");
  assert.equal(basketGift({ get_qty: 4, gift_name: "زيت" }), "4 قطع من زيت");
});

test("the quote offers the gifts of every tier reached; she picks one or none; the pick travels as an item", () => {
  const gifts = [
    { tier_id: "t500", title: "هدية 500", min_total: 500, get_qty: 2, product_id: "oil", name: "Oil", image: "https://img.test/oil.png" },
    { tier_id: "t300", title: "هدية 300", min_total: 300, get_qty: 1, product_id: "rose", name: "Rose" },
    { tier_id: "t300", min_total: 0, get_qty: 1, product_id: "bad", name: "Bad" },
  ];
  const open = readBasket({ counted_total: 520, reached: quoteBasket.next, next: null, gifts, chosen: null })!;
  assert.deepEqual(open.gifts.map((g) => [g.tier_id, g.product_id, g.get_qty, g.image]), [["t500", "oil", 2, "https://img.test/oil.png"], ["t300", "rose", 1, null]]);
  assert.deepEqual([open.chosen, open.dropped, basketChosen(open)], [null, false, null]);
  const picked = readBasket({ counted_total: 520, reached: quoteBasket.next, next: null, gifts, chosen: "rose" })!;
  assert.equal(basketChosen(picked)?.tier_id, "t300", "a lower tier's gift");
  const dropped = readBasket({ counted_total: 120, reached: null, next: { ...quoteBasket.reached, missing: 180 }, gifts: [], chosen: null, dropped: true })!;
  assert.deepEqual([dropped.gifts, dropped.dropped], [[], true]);
  assert.deepEqual(readBasket({ ...quoteBasket })!.gifts, [], "an older server offers no list");
  const items = [{ product_id: "cream", qty: 2, profit: 1 }];
  assert.deepEqual(withBasketGift(items, "rose"), [...items, { basket_gift: "rose" }]);
  assert.deepEqual(withBasketGift(items, null), items);
  assert.notEqual(withBasketGift(items, null), items, "a copy, never the cart itself");
});

test("the suggestion's words, the gift list's, and the nudge before an order with no free piece", () => {
  const her = basketOfferCopy("her"), him = basketOfferCopy("him");
  assert.equal(her.title, "قيمة السلة مؤهلة للحصول على هدية مجانية مميزة", "the owner's words");
  assert.deepEqual([her.add, him.add, her.pickerTitle, him.pickerTitle, her.change, her.remove], ["أضيفي هدية", "أضف هدية", "اختاري هدية", "اختر هدية", "تغيير الهدية", "إزالة الهدية"]);
  const rose = { name: "ماء الورد", get_qty: 1 }, oil = { name: "زيت الأرغان", get_qty: 2 };
  assert.equal(basketOfferLine([rose, oil], null, "0 ل.س"), "اختاري هدية من هديتين، بقيمة 0 ل.س");
  assert.equal(basketOfferLine([rose, oil, rose], null, "0 ل.س", "him"), "اختر هدية من 3 هدايا، بقيمة 0 ل.س");
  assert.equal(basketOfferLine([oil], null, "0 ل.س"), "قطعتان من زيت الأرغان بقيمة 0 ل.س");
  assert.equal(basketOfferLine([rose, oil], rose, "0 ل.س"), "هديتك: ماء الورد بقيمة 0 ل.س");
  const below = readBasket({ counted_total: 120, reached: null, next: { ...quoteBasket.reached, missing: 100000 } })!;
  assert.equal(basketMissingText(basketNudge(below, false)!, money), "بقي 100,000 ل.س للحصول على هدية مجانية مميزة");
  assert.equal(basketNudge(below, true), null, "an order holding a free piece is not nudged");
  assert.equal(basketNudge(readBasket(quoteBasket), false), null, "a tier reached: the suggestion speaks instead");
  assert.equal(basketNudge(undefined, false), null);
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
  assert.deepEqual(basketProgressFor(tiers, 299.99)?.gifts, [], "below every tier there is nothing to pick");
});

test("the gifts a basket may pick, as the server lists them: every tier reached, each gift from the highest, the highest first", () => {
  const tiers = readBasketTiers([
    tier("t300", 300, { gift_product_id: "oil", gifts: [{ product_id: "oil", name: "Oil" }, { product_id: "rose", name: "Rose" }] }),
    tier("t500", 500, { get_qty: 2, gifts: [{ product_id: "oil", name: "Oil" }] }),
  ], NOW);
  assert.deepEqual(basketChoices(tiers, 400).map((g) => [g.tier_id, g.product_id, g.get_qty]), [["t300", "oil", 1], ["t300", "rose", 1]]);
  assert.deepEqual(basketChoices(tiers, 500).map((g) => [g.tier_id, g.product_id, g.get_qty]), [["t500", "oil", 2], ["t300", "rose", 1]]);
  assert.deepEqual(basketChoices(tiers, 299), []);
  assert.deepEqual(basketProgressFor(tiers, 500)?.gifts.map((g) => g.product_id), ["oil", "rose"]);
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
