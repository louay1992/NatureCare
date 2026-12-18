// The owner's new offers (8 December 2026) as both apps read and say them (packages/naturecare-ui/src/deals.ts): the
// half-price piece (commerce_catalog's `deal_offer`, kind «multibuy»), the bundle (`combos`), free delivery for a product
// (`delivery_offer`), the 24-hour offer with its countdown and tomorrow's (`daily_deals`), a clearance's counter and
// governorates (the product offer's `style`, `remaining` and `provinces`), and the basket gift, offered only to orders
// without offers (the quote's `basket.blocked`). Figures follow tests/offers-deals.test.cjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clearanceLeftText, comboItems, comboPartsText, comboSavingRate, comboSets, dailyClock, dailyNextText, dealHint, dealLabel, dealLineTag, dealNext, dealPieces, dealReached,
  dealTerms, deliveryNote, editableLines, provincesText, readCombos, readDailyDeals, readDealOffer, readDeliveryOffer, readOfferStyle,
} from "../../../packages/naturecare-ui/src/deals.ts";
import { basketBlockedText, basketDroppedText, basketNote, readBasket } from "../../../packages/naturecare-ui/src/basket.ts";

const NOW = Date.parse("2026-12-08T10:00:00Z");
const hours = (n: number) => new Date(NOW + n * 3_600_000).toISOString();
const money = (n: number) => `${n.toLocaleString("en-US")} ل.س`;
const LRI = "⁦", PDI = "⁩";

const deal = (extra: Record<string, unknown> = {}) => ({ id: "m1", kind: "multibuy", title: "الثالثة بنصف السعر", description: "", buy_qty: 2, get_qty: 1,
  discount_type: "percent", discount_value: 50, starts_at: hours(-3), ends_at: null, max_per_order: null, remaining: null, ...extra });

test("the half-price piece: read whole or left out, its tag and its terms in words", () => {
  const d = readDealOffer(deal())!;
  assert.deepEqual([d.buy_qty, d.get_qty, d.discount_value], [2, 1, 50]);
  assert.equal(readDealOffer(deal({ kind: "discount" })), undefined);
  assert.equal(readDealOffer(deal({ buy_qty: 0 })), undefined);
  assert.equal(readDealOffer(deal({ discount_value: 95 })), undefined);
  assert.equal(readDealOffer(deal({ ends_at: hours(-1) }), NOW), undefined, "an ended offer is not drawn");
  assert.equal(dealLabel(d), `${LRI}2+1${PDI} بنصف السعر`);
  assert.equal(dealLabel(readDealOffer(deal({ discount_value: 30 }))!), `${LRI}2+1${PDI} بخصم 30%`);
  assert.equal(dealTerms(d), "اشترِ قطعتين وخذ الثالثة بنصف السعر");
  assert.equal(dealTerms(readDealOffer(deal({ buy_qty: 1 }))!), "اشترِ قطعة وخذ الثانية بنصف السعر");
  assert.equal(dealTerms(readDealOffer(deal({ buy_qty: 3, get_qty: 2 }))!), "كل 5 قطع: 3 بسعرها وقطعتان بنصف السعر");
});

test("the half-price piece in a quantity: how many sell reduced, what one more brings, within the offer's limits", () => {
  const d = readDealOffer(deal())!;
  assert.deepEqual([1, 2, 3, 5, 6, 7].map((q) => dealPieces(d, q)), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual(dealNext(d, 2), { missing: 1, gain: 1 });
  assert.deepEqual(dealNext(d, 1), { missing: 2, gain: 1 });
  assert.equal(dealNext(d, 3), null, "a whole group asks for nothing more");
  assert.equal(dealNext(d, 0), null);
  const capped = readDealOffer(deal({ max_per_order: 1 }))!;
  assert.equal(dealPieces(capped, 9), 1);
  assert.equal(dealNext(capped, 5), null, "at the per-order limit more pieces bring nothing");
  assert.equal(dealPieces(readDealOffer(deal({ remaining: 0 }))!, 6), 0);
  assert.equal(dealHint(d, 2, "her"), "أضيفي قطعة واحدة لتأخذ الثالثة بنصف السعر");
  assert.equal(dealHint(d, 2, "him"), "أضف قطعة واحدة لتأخذ الثالثة بنصف السعر");
  assert.equal(dealHint(d, 1, "her"), "أضيفي قطعتين لتأخذ الثالثة بنصف السعر");
  assert.equal(dealHint(d, 3, "her"), "قطعة واحدة بنصف السعر في هذا الطلب");
  assert.equal(dealHint(d, 6, "her"), "قطعتان بنصف السعر في هذا الطلب");
});

test("the half-price line is reached when its quantity closes a group and takes a reduced piece, exactly when the hint says «في هذا الطلب»", () => {
  const d = readDealOffer(deal())!;
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((q) => dealReached(d, q)), [false, false, false, true, false, false, true]);
  const capped = readDealOffer(deal({ max_per_order: 1 }))!;
  assert.equal(dealReached(capped, 4), true, "at the per-order limit the line stays reached");
  assert.equal(dealReached(readDealOffer(deal({ remaining: 0 }))!, 6), false, "nothing left reduces nothing");
  for (const o of [d, capped, readDealOffer(deal({ buy_qty: 1 }))!, readDealOffer(deal({ buy_qty: 3, get_qty: 2 }))!])
    for (let q = 0; q <= 12; q++) assert.equal(dealReached(o, q), dealHint(o, q, "her").endsWith("في هذا الطلب"), `qty ${q}`);
});

test("the lines of an order: the reduced piece and a bundle's lines carry their own tag; an edit sends neither the reduced piece nor a bundle line beside its product", () => {
  const half = { id: "m1", kind: "multibuy", role: "half", title: "الثالثة بنصف السعر", discount_type: "percent", discount_value: 50, buy_qty: 2, get_qty: 1 };
  assert.deepEqual(dealLineTag(half), { label: "نصف السعر", spoken: "قطعة بنصف السعر بعرض «الثالثة بنصف السعر»" });
  assert.deepEqual(dealLineTag({ ...half, discount_value: 30 })?.label, `${LRI}−30%${PDI}`);
  assert.deepEqual(dealLineTag({ id: "c1", kind: "combo", role: "combo", title: "باقة العناية" }), { label: "باقة", spoken: "من الباقة «باقة العناية»" });
  assert.equal(dealLineTag({ ...half, role: "paid" }), undefined, "the full-price pieces sell as usual");
  assert.equal(dealLineTag({ id: "x", kind: "discount", role: "discount", title: "خصم" }), undefined);
  const lines = [
    { product_id: "rose", qty: 2, offer: { ...half, role: "paid" } },
    { product_id: "rose", qty: 1, offer: half },
    { product_id: "oil", qty: 3, offer: null },
    { product_id: "oil", qty: 2, offer: { id: "c1", kind: "combo", role: "combo", title: "باقة العناية" } },
    { product_id: "musk", qty: 1, offer: { id: "c1", kind: "combo", role: "combo", title: "باقة العناية" } },
    { product_id: "musk", qty: 1, offer: { id: "b1", kind: "bundle", role: "free", title: "1+1", buy_qty: 1, get_qty: 1 } },
  ];
  assert.deepEqual(editableLines(lines).map((l) => [l.product_id, l.qty]), [["rose", 2], ["oil", 3], ["musk", 1]],
    "the reduced piece follows its product; a bundle line stays with its product sold apart, and alone it is the product's line");
});

test("free delivery for a product: read, and said once", () => {
  assert.deepEqual(readDeliveryOffer({ id: "d1", kind: "delivery", title: "توصيل مجاني مع الزيت", ends_at: null }), { id: "d1", title: "توصيل مجاني مع الزيت", ends_at: null });
  assert.equal(readDeliveryOffer({ id: "d1", title: "x", ends_at: hours(-1) }, NOW), undefined);
  assert.equal(readDeliveryOffer(null), undefined);
  assert.equal(deliveryNote(), "توصيل مجاني لكل طلب زبون فيه هذا المنتج");
});

test("a bundle: its parts, price and saving; what one bundle adds to the cart and how many whole bundles a cart holds", () => {
  const raw = [{ id: "c1", kind: "combo", title: "باقة العناية", description: "", ends_at: null, remaining: null, price: 176, regular_price: 220, saving: 44,
    parts: [{ product_id: "rose", name: "ماء الورد", image: null, qty: 1, price: 88, regular_price: 110 }, { product_id: "oil", name: "زيت الأرغان", image: "i.png", qty: 2, price: 44, regular_price: 55 }] },
    { id: "bad", title: "ناقصة", price: 10, regular_price: 20, parts: [{ product_id: "rose", name: "ورد", qty: 1, price: 10, regular_price: 20 }] },
    { id: "gone", title: "منتهية", price: 1, regular_price: 2, saving: 1, ends_at: hours(-1), parts: [{ product_id: "a", name: "a", qty: 1, price: 1, regular_price: 1 }, { product_id: "b", name: "b", qty: 1, price: 0, regular_price: 1 }] }];
  const combos = readCombos(raw, NOW);
  assert.deepEqual(combos.map((c) => c.id), ["c1"], "a bundle has two products or more, and an ended one is not drawn");
  const c = combos[0];
  assert.deepEqual([c.price, c.regular_price, c.saving, comboSavingRate(c)], [176, 220, 44, 20]);
  assert.equal(comboPartsText(c), "ماء الورد + زيت الأرغان ×2");
  assert.deepEqual(comboItems(c), [{ product_id: "rose", qty: 1 }, { product_id: "oil", qty: 2 }]);
  assert.deepEqual(comboItems(c, 2), [{ product_id: "rose", qty: 2 }, { product_id: "oil", qty: 4 }]);
  assert.equal(comboSets(c, [{ product_id: "rose", qty: 3 }, { product_id: "oil", qty: 4 }]), 2);
  assert.equal(comboSets(c, [{ product_id: "rose", qty: 3 }]), 0);
  assert.equal(money(c.saving), "44 ل.س");
});

test("the 24-hour offer: today's with a countdown to Damascus midnight, tomorrow's by name", () => {
  const raw = { live: { id: "a", title: "عرض اليوم", product_id: "rose", name: "ماء الورد", image: null, discount_type: "percent", discount_value: 20,
    starts_at: hours(-7), ends_at: hours(5.2525), total_limit: 12, remaining: 9 },
    next: { id: "b", title: "عرض الغد", product_id: "oil", name: "زيت الأرغان", image: null, starts_at: hours(5.2525) } };
  const d = readDailyDeals(raw, NOW);
  assert.deepEqual([d.live?.id, d.live?.remaining, d.next?.name], ["a", 9, "زيت الأرغان"]);
  const clock = dailyClock(d.live!.ends_at, NOW);
  assert.deepEqual([clock.text, clock.ended], ["05:15:09", false]);
  assert.equal(clock.spoken, "ينتهي عرض اليوم بعد 5 ساعات و15 دقيقة");
  assert.deepEqual(dailyClock(hours(-1), NOW), { text: "00:00:00", spoken: "انتهى عرض اليوم", ended: true, tick: null });
  assert.equal(dailyClock(d.live!.ends_at, NOW).tick, 1000, "the clock moves every second");
  assert.equal(dailyNextText(d.next!), "غداً: زيت الأرغان");
  assert.deepEqual(readDailyDeals({ live: { ...raw.live, ends_at: hours(-1) }, next: null }, NOW), { live: null, next: null }, "an ended day is not drawn");
  assert.deepEqual(readDailyDeals(undefined, NOW), { live: null, next: null });
});

test("a clearance: its style, the pieces left in words and the governorates where it is found", () => {
  assert.deepEqual(readOfferStyle({ style: "clearance", remaining: 12, total_limit: 12, provinces: ["دمشق", "حلب"] }), { style: "clearance", remaining: 12, total_limit: 12, provinces: ["دمشق", "حلب"] });
  assert.deepEqual(readOfferStyle({ id: "x" }), { style: "regular", remaining: null, total_limit: null, provinces: [] });
  assert.deepEqual([0, 1, 2, 7, 12].map(clearanceLeftText), ["نفدت الكمية", "بقيت قطعة واحدة", "بقيت قطعتان", "باقي 7 قطع", "باقي 12 قطعة"]);
  assert.equal(provincesText([]), "");
  assert.equal(provincesText(["دمشق"]), "متوفر في دمشق");
  assert.equal(provincesText(["دمشق", "حلب"]), "متوفر في دمشق وحلب");
  assert.equal(provincesText(["دمشق", "حلب", "اللاذقية"]), "متوفر في دمشق، حلب واللاذقية");
});

test("an order with offers is offered no basket gift: the quote names the offers, and the card says why", () => {
  const progress = readBasket({ counted_total: 300, reached: null, next: null, gifts: [], chosen: null, dropped: true,
    blocked: [{ id: "m1", title: "الثالثة بنصف السعر" }, { id: "d1", title: "توصيل مجاني مع الزيت" }] })!;
  assert.deepEqual([progress.reached, progress.next, progress.gifts, progress.chosen, progress.dropped], [null, null, [], null, true]);
  assert.deepEqual(progress.blocked, [{ id: "m1", title: "الثالثة بنصف السعر" }, { id: "d1", title: "توصيل مجاني مع الزيت" }]);
  assert.equal(basketBlockedText(progress.blocked), "هدية السلة لا تُجمع مع أي عرض آخر، وفي هذا الطلب عروض «الثالثة بنصف السعر» و«توصيل مجاني مع الزيت».");
  assert.equal(basketBlockedText([{ title: "خصم الزيت" }, { title: "1+1" }, { title: "باقة" }]), "هدية السلة لا تُجمع مع أي عرض آخر، وفي هذا الطلب عروض «خصم الزيت»، «1+1» و«باقة».");
  assert.equal(basketBlockedText([{ title: "خصم الزيت" }]), "هدية السلة لا تُجمع مع أي عرض آخر، وفي هذا الطلب عرض «خصم الزيت».");
  assert.equal(basketBlockedText([]), "");
  assert.equal(basketDroppedText(progress), "أُزيلت هدية السلة: لا تُجمع مع العروض التي في هذا الطلب.");
  const plain = readBasket({ counted_total: 10, reached: null, next: { id: "t", title: "هدية", min_total: 200, get_qty: 1, gift_product_id: "oil", gift_name: "زيت", missing: 190 } })!;
  assert.deepEqual(plain.blocked, []);
  assert.equal(basketDroppedText(plain), "لم تعد الهدية المختارة ضمن هدايا هذه السلة، فأُزيلت. اختاري هدية أخرى.");
  assert.equal(basketNote, "هدية السلة لا تُجمع مع العروض: تظهر للسلة التي ليس فيها منتج عليه عرض.");
});

// ---- The storefront finds the offers on a product or a family's card (src/live/storefront/dealOffers.ts) ---------------
import { cardDelivery, cardHalf, clearanceOf, isDaily } from "../src/live/storefront/dealOffers.ts";
import type { Product as StoreProduct } from "../src/live/model.ts";

const storeProduct = (over: Partial<StoreProduct> = {}): StoreProduct => ({
  id: "rose", name: "ماء الورد", category_id: "c", description: "", price: 110, max_profit: 10, max_order_qty: null, media: [], ...over,
});
const multibuy = { id: "m1", kind: "multibuy", title: "الثالثة بنصف السعر", description: "", buy_qty: 2, get_qty: 1, discount_value: 50, ends_at: null, max_per_order: null, remaining: null };

test("a card shows its own half-price offer and free delivery, else the first option's", () => {
  assert.equal(cardHalf(storeProduct({ deal_offer: multibuy }))?.id, "m1");
  assert.equal(cardHalf(storeProduct()), undefined);
  assert.equal(cardHalf(storeProduct({ deal_offer: { ...multibuy, ends_at: "2026-01-01T00:00:00Z" } }), Date.parse("2026-12-08T00:00:00Z")), undefined, "an ended offer is not shown");
  const option = (id: string, over: Partial<StoreProduct> = {}) => ({ ...storeProduct({ id, ...over }), option_value: id });
  const family = storeProduct({ family: { id: "fam", name: "ماء الورد", option_name: "الحجم" }, options: [option("s"), option("l", { deal_offer: multibuy, delivery_offer: { id: "d1", kind: "delivery", title: "توصيل مجاني", ends_at: null } })] });
  assert.equal(cardHalf(family)?.id, "m1");
  assert.equal(cardDelivery(family)?.id, "d1");
  assert.equal(cardDelivery(storeProduct()), undefined);
});

test("a clearance is read from the product's discount with the pieces left; today's offer is told apart", () => {
  const offer = (over: Record<string, unknown>) => ({ id: "o1", kind: "discount", title: "تصفية", description: "", ends_at: null, max_per_order: null, remaining: 12,
    discount_type: "percent", discount_value: 30, ...over }) as StoreProduct["offer"];
  const c = clearanceOf(storeProduct({ offer: offer({ style: "clearance", total_limit: 40, provinces: ["دمشق", "حلب"] }) }))!;
  assert.deepEqual([c.remaining, c.total_limit, c.provinces], [12, 40, ["دمشق", "حلب"]]);
  assert.equal(clearanceOf(storeProduct({ offer: offer({}) })), undefined, "a regular discount is no clearance");
  assert.equal(clearanceOf(storeProduct({ offer: offer({ style: "clearance", remaining: null }) })), undefined, "a clearance without a count shows none");
  assert.equal(isDaily(storeProduct({ offer: offer({ style: "daily" }) })), true);
  assert.equal(isDaily(storeProduct()), false);
});

import { addCombo } from "../src/live/storefront/dealOffers.ts";
test("adding a bundle adds each part's pieces to the cart, keeping her profit", () => {
  const combo = { parts: [{ product_id: "rose", name: "ماء الورد", image: null, qty: 1, price: 100, regular_price: 110 }, { product_id: "argan", name: "زيت الأرغان", image: null, qty: 2, price: 50, regular_price: 60 }] };
  const all = () => true;
  assert.deepEqual(addCombo([{ product_id: "rose", qty: 2, profit: 7 }], combo, all, { argan: 4 }),
    [{ product_id: "rose", qty: 3, profit: 7 }, { product_id: "argan", qty: 2, profit: 4 }]);
  assert.deepEqual(addCombo([], combo, all), [{ product_id: "rose", qty: 1, profit: 0 }, { product_id: "argan", qty: 2, profit: 0 }], "no profit chosen yet: none");
  assert.equal(addCombo([], combo, (id) => id !== "argan"), undefined, "a part no longer in the catalogue: nothing is added");
  assert.equal(addCombo([], { parts: [] }, all), undefined);
});

import { readLineOffer } from "../../../packages/naturecare-ui/src/offer.ts";
test("a half-price offer's lines are not read as a discount: the full-price pieces carry no discount tag", () => {
  const line = (role: string) => ({ id: "m1", kind: "multibuy", role, title: "الثالثة بنصف السعر", discount_type: "percent", discount_value: 50, ends_at: null, regular_unit_price: 120 });
  assert.equal(readLineOffer(line("paid")), undefined);
  assert.equal(readLineOffer(line("half")), undefined, "the reduced piece has its own tag (dealLineTag)");
  assert.equal(dealLineTag(line("paid")), undefined);
  assert.equal(dealLineTag(line("half"))?.label, "نصف السعر");
  assert.equal(readLineOffer({ ...line("discount"), kind: "discount" })?.discount_value, 50, "a discount's line is still read");
});

import { dealLineRegular } from "../../../packages/naturecare-ui/src/deals.ts";
test("a half or bundle line's regular unit price, to strike beside its price", () => {
  assert.equal(dealLineRegular({ kind: "multibuy", role: "half", title: "x", regular_unit_price: 120 }), 120);
  assert.equal(dealLineRegular({ kind: "combo", role: "combo", title: "x", regular_unit_price: "80" }), 80);
  assert.equal(dealLineRegular({ kind: "multibuy", role: "paid", title: "x", regular_unit_price: 120 }), undefined, "the full-price pieces strike nothing");
  assert.equal(dealLineRegular({ kind: "combo", role: "combo", title: "x" }), undefined);
});

import { editDraft, editPayload, editTotals, followEditLines } from "../src/live/storefront/orderEdit.ts";
import type { Order as StoreOrder } from "../src/live/model.ts";
test("an order edit names the full-price pieces only: the reduced piece and a bundle beside its product follow them", () => {
  const m = { id: "m1", kind: "multibuy", title: "الثالثة بنصف السعر", discount_type: "percent", discount_value: 50, ends_at: null };
  const c = { id: "c1", kind: "combo", title: "باقة العناية", ends_at: null, for_product: "rose" };
  const order = {
    id: "o1", order_no: 1, status: "new", customer_name: "سلمى", customer_address: "دمشق", customer_phone: "0999", created_at: "2026-12-08T10:00:00Z",
    delivery_fee: 5000, total: 0, assignment_reason: null,
    items: [
      { product_id: "argan", name: "زيت الأرغان", qty: 2, unit_price: 120, profit: 10, offer: { ...m, role: "paid" } },
      { product_id: "argan", name: "زيت الأرغان", qty: 1, unit_price: 60, profit: 10, offer: { ...m, role: "half", regular_unit_price: 120 } },
      { product_id: "rose", name: "ماء الورد", qty: 1, unit_price: 100, profit: 5 },
      { product_id: "rose", name: "ماء الورد", qty: 1, unit_price: 80, profit: 5, offer: { ...c, role: "combo" } },
      { product_id: "musk", name: "مسك", qty: 1, unit_price: 70, profit: 5, offer: { ...c, role: "combo", for_product: "musk" } },
    ],
  } as unknown as StoreOrder;
  const draft = editDraft(order);
  assert.deepEqual(draft.lines.map((l) => [l.product_id, l.qty]), [["argan", 2], ["rose", 1], ["musk", 1]], "a bundle's line alone is its product's line");
  assert.deepEqual(followEditLines(order).map((l) => [l.name, l.qty, l.tag]), [["زيت الأرغان", 1, "نصف السعر"], ["ماء الورد", 1, "باقة"]]);
  assert.deepEqual(editPayload(draft).items, [{ product_id: "argan", qty: 2 }, { product_id: "rose", qty: 1 }, { product_id: "musk", qty: 1 }]);
  const same = editTotals(order, draft);
  assert.equal(same.items_total, 550, "unchanged, the following lines count at their price");
  assert.equal(same.profit, 45);
  assert.equal(same.total, 5550);
  const fewer = editTotals(order, { ...draft, lines: draft.lines.map((l) => (l.product_id === "argan" ? { ...l, qty: 1 } : l)) });
  assert.equal(fewer.total, null, "changed, the server prices the reduced pieces and the bundles again");
});
