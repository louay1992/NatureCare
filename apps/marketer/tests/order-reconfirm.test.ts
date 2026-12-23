// A price that moved between her review and her confirmation (owner, 22 December 2026, section 2): what she sees before
// and after, its effect on the total and on her profit, and when a price on her screen has to be checked again.
import assert from "node:assert/strict";
import test from "node:test";
import { agreedPrice, cartNames, chosenExpress, orderWatch, priceChange, priceStamp, pricedAgain, quoteRefused, requestKey, type Priced, type Request } from "../src/live/storefront/reconfirm.ts";
import { accepted, asksFirst, customerTotal, expressReview, newEntry, offlineEstimate, quoteChange, readOutbox, refusedPrice, retried } from "../src/live/storefront/outboxModel.ts";
import { expressGone, expressRefused, payerNow, serviceChoice, serviceNow, type Policy } from "../src/live/storefront/expressLive.ts";
import type { Catalog, Quote } from "../src/live/model.ts";

const quote = (over: Partial<Quote> = {}): Quote => ({ revision: "r1", items_total: 92000, delivery_fee: 5000, total: 97000,
  items: [{ product_id: "p1", name: "كريم", qty: 2, unit_price: 46000, profit: 1000 }], ...over });
const request = (over: Partial<Request> = {}): Request => ({ balance: false, province: "pr1", area: "a1", items: [{ product_id: "p1", qty: 2, profit: 1000 }],
  options: { delivery_mode: "street", payment_method: "cash" }, gift: null, voucher: null, ...over });

test("nothing she sees moved: no change, whatever the revision says", () => {
  assert.equal(priceChange(quote(), quote({ revision: "r2" })), null);
});

test("a price that rose: the piece before and after, the total and her profit", () => {
  const after = quote({ items_total: 96000, total: 101000, items: [{ product_id: "p1", name: "كريم", qty: 2, unit_price: 48000, profit: 1000 }] });
  assert.deepEqual(priceChange(quote(), after), {
    rows: [{ key: "p1:", label: "سعر القطعة · كريم", unit: "money", before: 46000, after: 48000 }],
    total: { before: 97000, after: 101000 }, profit: { before: 2000, after: 2000 },
  });
});

test("an offer that ended takes its free piece, the discount and the waived delivery away, each on its own row", () => {
  const free = { product_id: "g1", name: "هدية", qty: 1, unit_price: 0, profit: 0, offer: { role: "free" } as never };
  const before = quote({ items: [...quote().items, free], discount: 3000, delivery_discount: 5000, total: 89000 });
  const change = priceChange(before, quote());
  assert.deepEqual(change?.rows, [
    { key: "g1:free", label: "هدية (مجاناً)", unit: "count", before: 1, after: null },
    { key: "discount", label: "خصم العرض", unit: "money", before: 3000, after: null },
    { key: "delivery_discount", label: "توصيل مجاني", unit: "money", before: 5000, after: null },
  ]);
  assert.deepEqual(change?.total, { before: 89000, after: 97000 });
});

test("the half-price piece is its own line, and the fees of a shipping order are compared too", () => {
  const half = { product_id: "p1", name: "كريم", qty: 1, unit_price: 23500, profit: 1000, offer: { role: "half" } as never };
  const one = { ...quote().items[0], qty: 1 };
  const before = quote({ items: [one, half], items_total: 69500, collection_fee: 700, total: 75200 });
  const after = quote({ items: [{ ...one, qty: 2 }], items_total: 92000, delivery_fee: 6000, collection_fee: 900, total: 98900 });
  assert.deepEqual(priceChange(before, after)?.rows.map((r) => [r.key, r.before, r.after]), [
    ["p1:half", 23500, null], ["delivery", 5000, 6000], ["collection", 700, 900]]);
});

test("a purchase from the balance has no profit to show", () => {
  const paid = (unit: number): Priced => ({ items: [{ product_id: "p1", name: "كريم", qty: 1, unit_price: unit }], items_total: unit, delivery_fee: 5000, total: unit + 5000 });
  assert.equal(priceChange(paid(40000), paid(41000))?.profit, null);
});

// Express: the area's policy beside the price (express_areas), and what it adds to this order for whoever pays it.
const policy = (over: Partial<Policy> = {}): Policy => ({ updated: "2026-12-22T08:00:00Z", available: true, rural: false, minutes: 180, factor: 2, messages: false, ...over });
const now = (p: Policy | undefined, payer: "regular" | "customer" | "profit", q = quote(), margin = 2000) => serviceNow(p, payer, q, margin, false);

test("a dearer Express the customer pays: its difference and the total on the bill, before and after", () => {
  const before = { ...quote(), express: now(policy(), "customer") }, after = { ...quote(), express: now(policy({ factor: 3 }), "customer") };
  assert.deepEqual(priceChange(before, after), { rows: [{ key: "express-customer", label: "فرق Express على الزبون", unit: "money", before: 5000, after: 10000 }],
    total: { before: 102000, after: 107000 }, profit: { before: 2000, after: 2000 } });
  // The bill, the card and what is sent are one figure.
  const sent = serviceChoice(policy({ factor: 3 }), "customer", quote(), 2000, false);
  assert.deepEqual([sent.total, sent.selection?.total, sent.selection?.extra], [107000, 107000, 10000]);
});

test("a dearer Express she pays: the customer's total stands and her profit moves", () => {
  const hers = quote({ items: [{ ...quote().items[0], profit: 6000 }] });
  const before = { ...hers, express: now(policy(), "profit", hers, 12000) }, after = { ...hers, express: now(policy({ factor: 3 }), "profit", hers, 12000) };
  assert.deepEqual(priceChange(before, after), { rows: [{ key: "express-profit", label: "فرق Express من ربحك", unit: "money", before: 5000, after: 10000 }],
    total: { before: 97000, after: 97000 }, profit: { before: 7000, after: 2000 } });
});

test("a delivery fee that rose raises its Express difference with it", () => {
  const dearer = quote({ delivery_fee: 6000, total: 98000 });
  assert.deepEqual(priceChange({ ...quote(), express: now(policy(), "customer") }, { ...dearer, express: now(policy(), "customer", dearer) }), {
    rows: [{ key: "delivery", label: "أجرة التوصيل", unit: "money", before: 5000, after: 6000 },
      { key: "express-customer", label: "فرق Express على الزبون", unit: "money", before: 5000, after: 6000 }],
    total: { before: 102000, after: 104000 }, profit: { before: 2000, after: 2000 } });
});

test("Express switched off, the area out of it, or more than her profit: the order is regular again, and the card says what left it", () => {
  const before = { ...quote(), express: now(policy(), "customer") };
  for (const gone of [policy({ available: false, updated: "later" }), undefined]) {
    assert.deepEqual([now(gone, "customer").payer, now(gone, "customer").extra], ["regular", 0]);
    assert.deepEqual(priceChange(before, { ...quote(), express: now(gone, "customer") }), {
      rows: [{ key: "express-customer", label: "فرق Express على الزبون", unit: "money", before: 5000, after: null }],
      total: { before: 102000, after: 97000 }, profit: { before: 2000, after: 2000 } });
  }
  assert.equal(now(policy({ factor: 3 }), "profit", quote(), 6000).payer, "regular");
});

test("regular delivery: new Express terms move no amount of hers, and are still not «nothing changed»", () => {
  const was = now(policy(), "regular"), then = now(policy({ factor: 3 }), "regular");
  assert.equal(priceChange({ ...quote(), express: was }, { ...quote(), express: then }), null);
  assert.notEqual(was.terms, then.terms);
  for (const gone of [policy({ available: false }), undefined]) assert.notEqual(was.terms, now(gone, "regular").terms);
  assert.equal(was.terms, now(policy({ updated: "2026-12-22T09:00:00Z" }), "regular").terms, "saved again as it was: nothing differs for her");
});

test("the Express she agreed to stays with the price she agreed to, through a second question and a restart", () => {
  const key = requestKey(request()), express = now(policy(), "customer");
  const agreed = { ...pricedAgain(null, key, key, quote()), express };
  assert.deepEqual(pricedAgain(JSON.parse(JSON.stringify(agreed)), key, key, quote({ revision: "r2" })).express, express);
  assert.deepEqual(pricedAgain(agreed, key, key, quote({ delivery_fee: 6000, total: 98000 })).express, express);
  assert.equal(pricedAgain(agreed, "other", "other", quote()).express, undefined, "her own change starts afresh");
});

test("an Express no captain can take now is asked again like a price, and only it is taken as the reason", () => {
  for (const text of ["لا يوجد كابتن جاهز أو مخزون كافٍ، راجعي التوصيل", "التوصيل السريع غير متاح لهذا الطلب", "ربح الطلب لا يكفي لفرق الاستعجال"]) {
    assert.ok(expressRefused(text) && quoteRefused(text), text);
  }
  assert.equal(expressRefused("تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا"), false);
});

test("the same request is compared with the price she saw; a change of her own is a new request", () => {
  assert.equal(requestKey(request()), requestKey(request({ items: [{ product_id: "p1", qty: 2, profit: 1000, wait: { province_id: "pr1", area_id: "a1", qty: 2 } as never }] })), "her consent to wait is not a price");
  const mixed = [{ product_id: "p2", qty: 1, profit: 0 }, { product_id: "p1", qty: 2, profit: 1000 }];
  assert.equal(requestKey(request({ items: mixed })), requestKey(request({ items: [...mixed].reverse() })), "the order of the lines is not a change");
  for (const over of [{ area: "a2" }, { balance: true }, { gift: "g1" }, { voucher: "v1" }, { options: { delivery_mode: "door", payment_method: "cash" } as never },
    { items: [{ product_id: "p1", qty: 3, profit: 1000 }] }, { items: [{ product_id: "p1", qty: 2, profit: 900 }] }, { items: [{ product_id: "p1", qty: 2, profit: 1000, offer: false as const }] }])
    assert.notEqual(requestKey(request()), requestKey(request(over)), JSON.stringify(over));
});

test("the price she agreed to stays the reference until she agrees again, through a second change and a restart", () => {
  const key = requestKey(request());
  const dearer = quote({ total: 101000, items: [{ ...quote().items[0], unit_price: 48000 }] });
  const dearest = quote({ total: 103000, items: [{ ...quote().items[0], unit_price: 49000 }] });
  let seen = pricedAgain(null, key, key, quote());
  assert.equal(priceChange(seen.quote, quote()), null, "the first review asks nothing more");
  seen = pricedAgain(seen, key, key, dearer);
  assert.equal(seen.quote.total, 97000);
  seen = pricedAgain(JSON.parse(JSON.stringify(seen)), key, key, dearest);
  assert.deepEqual(priceChange(seen.quote, dearest)?.total, { before: 97000, after: 103000 });
  // Back at the first price: nothing is left to agree to.
  assert.equal(priceChange(pricedAgain(seen, key, key, quote()).quote, quote()), null);
  // Her own change (another quantity) starts from its own first price.
  assert.equal(pricedAgain(seen, "other", "other", dearest).quote, dearest);
});

test("a gift the server dropped is still a change to agree to on the next review, although her request lost it", () => {
  const withGift = requestKey(request({ gift: "g1" })), without = requestKey(request());
  const first = quote({ items: [...quote().items, { product_id: "g1", name: "هدية", qty: 1, unit_price: 0, profit: 0, offer: { role: "free" } as never }] });
  let seen = pricedAgain(null, withGift, withGift, first);
  seen = pricedAgain(seen, withGift, without, quote());
  assert.equal(priceChange(seen.quote, quote())?.rows[0].key, "g1:free");
  seen = pricedAgain(seen, without, without, quote());
  assert.equal(priceChange(seen.quote, quote())?.rows[0].key, "g1:free", "asked again without the gift: not forgotten");
});

test("the refusals that mean the price on her screen is no longer the price", () => {
  for (const text of ["تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا", "تغيّر السعر أو أجرة التوصيل أو فريقكِ الأساسي؛ راجعي الطلب من جديد",
    "تغيّر السعر أو الأجرة أو الحصص؛ راجعي الملخص مجدداً", "تغيّرت خيارات المنطقة، راجعي السعر مجدداً", "تغيّر المبلغ، أكّدي السعر مجدداً"])
    assert.ok(quoteRefused(text), text);
  for (const text of ["", "منتج غير متاح أو تسعيره يحتاج مراجعة", "أكمل اسم الزبون ورقمه وعنوانه", "تغيّر الحساب."]) assert.equal(quoteRefused(text), false, text);
});

const catalog = (over: object = {}, area: object = {}): Catalog => ({ categories: [], provinces: [{ id: "pr1", name: "دمشق" }],
  areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000, ...area }],
  products: [{ id: "p1", name: "كريم", category_id: "c", description: "", price: 45000, max_profit: 5000, max_order_qty: 5, media: [], ...over },
    { id: "p2", name: "شامبو", category_id: "c", description: "", price: 30000, max_profit: 3000, max_order_qty: null, media: [] }] });
const cart = [{ product_id: "p1", qty: 2, profit: 1000 }];

test("a synced change that touches her order asks for the price again; any other change does not", () => {
  const now = Date.parse("2026-12-22T09:00:00Z");
  const offer = { id: "o1", kind: "discount", title: "عرض", discount_type: "percent", discount_value: 10, ends_at: "2026-12-22T10:00:00Z" };
  const at = priceStamp(catalog(), cart, "a1", now);
  const other = catalog();
  other.products[1] = { ...other.products[1], price: 31000 };
  assert.equal(priceStamp(other, cart, "a1", now), at, "a product that is not in her order");
  assert.equal(priceStamp(catalog({ description: "وصف جديد" }), cart, "a1", now), at);
  for (const [what, moved] of Object.entries({ price: catalog({ price: 46000 }), offer: catalog({ offer }), fee: catalog({}, { delivery_fee: 6000 }),
    ceiling: catalog({ max_profit: 900 }), limit: catalog({ max_order_qty: 1 }), hidden: { ...catalog(), products: [] } }))
    assert.notEqual(priceStamp(moved, cart, "a1", now), at, what);
  assert.notEqual(priceStamp(catalog({ offer }), cart, "a1", now), priceStamp(catalog({ offer }), cart, "a1", now + 2 * 3600_000), "the offer ran out on her screen");
});

test("an order kept on the phone asks her about its total and her profit too, and shows the lines before and after", () => {
  const estimate = offlineEstimate(catalog(), cart, "pr1", "a1");
  const same = quote();
  assert.equal(quoteChange(estimate, same), null);
  assert.match(quoteChange(estimate, { ...same, collection_fee: 700, total: 97700 }) ?? "", /إجمالي الطلب/, "a fee the estimate did not hold");
  assert.match(quoteChange(estimate, { ...same, items: [{ ...same.items[0], profit: 900 }] }) ?? "", /ربحك/);
  const packet = { p_request: "req-1", p_revision: "", p_province: "pr1", p_area: "a1", p_customer: { name: "سلمى", phone: "0944000111", address: "المزة", note: "" }, p_items: cart };
  const entry = newEntry(packet, estimate, 1000);
  const after = quote({ items_total: 96000, total: 101000, items: [{ ...same.items[0], unit_price: 48000 }] });
  assert.deepEqual(priceChange(entry.priced!, after), { rows: [{ key: "p1:", label: "سعر القطعة · كريم", unit: "money", before: 46000, after: 48000 }],
    total: { before: 97000, after: 101000 }, profit: { before: 2000, after: 2000 } });
  // Refused for good (nothing was created): a new try asks for today's price instead of sending the refused one again.
  const failed = { ...entry, state: "failed" as const, attempts: 4, reached: true, error: "منتج غير متاح", packet: { ...packet, p_revision: "old" } };
  assert.deepEqual([retried(failed).state, retried(failed).packet.p_revision, retried(failed).packet.p_request, retried(failed).attempts], ["queued", "", "req-1", 0]);
  // Still waiting for an answer: the same packet, or a second order could be created.
  const waiting = { ...failed, state: "queued" as const };
  assert.equal(retried(waiting).packet.p_revision, "old");
});

test("a product the sync took out of the catalogue keeps its name in her cart, and only the lines of her cart are kept", () => {
  const lines = [{ product_id: "p1", qty: 3, profit: 1000 }];
  const held = cartNames({}, lines, catalog());
  assert.deepEqual(held, { p1: "كريم" });
  assert.equal(cartNames(held, lines, catalog()), held, "nothing new: the same object, no write to the draft");
  const gone = { ...catalog(), products: [] };
  assert.equal(cartNames(held, lines, gone), held);
  assert.deepEqual(cartNames(held, lines, catalog({ name: "كريم الليل" })), { p1: "كريم الليل" });
  assert.deepEqual(cartNames(held, [{ product_id: "p2", qty: 1, profit: 0 }], catalog()), { p2: "شامبو" });
});

// An order kept without a connection whose delivery she chose as Express: the server is the only one who knows the terms
// it can go on, so it waits for her once they are read, whoever pays the difference, and never leaves as regular by itself.
const keptWith = (payer: "customer" | "profit") => {
  const packet = { p_request: "req-9", p_revision: "", p_province: "pr1", p_area: "a1", p_customer: { name: "سلمى", phone: "0944000111", address: "المزة", note: "" },
    p_items: [{ product_id: "p1", qty: 2, profit: 4000 }] };
  return newEntry(packet, offlineEstimate(catalog(), packet.p_items, "pr1", "a1"), 1000, now(policy({ factor: 1.4 }), payer, quote(), 8000));
};
const today = (over: Partial<Quote> = {}) => quote({ items_total: 98000, total: 103000, items: [{ product_id: "p1", name: "كريم", qty: 2, unit_price: 49000, profit: 4000 }], ...over });

test("kept offline with her Express: the packet remembers it and who pays, through closing the app, and waits for her", () => {
  for (const [payer, total, profit] of [["customer", 105000, 8000], ["profit", 103000, 6000]] as const) {
    const entry = readOutbox(JSON.parse(JSON.stringify([keptWith(payer)])), 2000)[0];
    assert.deepEqual([entry.express?.payer, entry.express?.extra, asksFirst(entry), customerTotal(entry)], [payer, 2000, true, total]);
    const seen = expressReview(entry, today({ revision: "r7" }), policy({ factor: 1.4 }));
    assert.equal(seen.state, "review");
    // Nothing moved: she is still asked, with the same total and profit before and after.
    assert.deepEqual(seen.review?.change, { rows: [], total: { before: total, after: total }, profit: { before: profit, after: profit } });
    const yes = accepted({ ...entry, ...seen });
    assert.deepEqual([yes.state, yes.review, yes.packet?.p_revision, yes.packet?.p_request], ["queued", undefined, "r7", "req-9"]);
    assert.deepEqual(yes.packet?.p_service, { payer, updated: policy().updated, method: "seller", total, extra: 2000, whatsapp: false });
    const going = { ...entry, ...seen, ...yes };
    assert.equal(asksFirst(going), false, "confirmed: it goes, and an answer that is lost sends the same packet again");
    assert.equal(retried({ ...going, reached: true }).packet, going.packet);
  }
});

test("Express dearer on the return: what she kept beside what it is now, on the total or on her profit", () => {
  const customer = expressReview(keptWith("customer"), today(), policy({ factor: 1.8 })).review!.change!;
  assert.deepEqual([customer.rows.map((r) => [r.key, r.before, r.after]), customer.total, customer.profit],
    [[["express-customer", 2000, 4000]], { before: 105000, after: 107000 }, { before: 8000, after: 8000 }]);
  const profit = expressReview(keptWith("profit"), today(), policy({ factor: 1.8 })).review!.change!;
  assert.deepEqual([profit.rows.map((r) => [r.key, r.before, r.after]), profit.total, profit.profit],
    [[["express-profit", 2000, 4000]], { before: 103000, after: 103000 }, { before: 6000, after: 4000 }]);
});

test("she may choose regular delivery then: her word only, at its own total and profit, and without Express for good", () => {
  const entry = keptWith("profit"), held = { ...entry, ...expressReview(entry, today({ revision: "r7" }), policy({ factor: 1.4 })) };
  const plain = { ...held, ...accepted(held, true) };
  assert.deepEqual([plain.state, plain.express, "p_service" in plain.packet, plain.packet.p_revision, customerTotal(plain), plain.expected.profit, asksFirst(plain)],
    ["queued", undefined, false, "r7", 103000, 8000, false]);
});

test("no Express to be had on the return: the reason, and only regular delivery is offered", () => {
  for (const [terms, off, says] of [[policy({ available: false }), undefined, /لم يعد Express متاحاً/], [undefined, undefined, /لم يعد Express متاحاً/],
    [policy(), "لا يوجد كابتن جاهز أو مخزون كافٍ، راجعي التوصيل", /لا يوجد كابتن جاهز/]] as const) {
    const entry = { ...keptWith("customer"), ...(off ? { off } : {}) }, { review } = expressReview(entry, today(), terms);
    assert.match(review!.reason, says);
    assert.equal(review!.service, undefined);
    assert.deepEqual(review!.change?.total, { before: 105000, after: 103000 });
    // Even the main button cannot send an Express that is not there.
    assert.equal(accepted({ ...entry, review }).express, undefined);
  }
  assert.match(expressReview(keptWith("profit"), today(), policy({ factor: 3 })).review!.reason, /ربحك لا يغطي/);
  assert.doesNotMatch(expressGone("", policy(), "customer", false), /ربحك/, "her profit is not the reason when the customer pays, or when the order cannot take Express");
});

test("the server refuses the confirmed Express: nothing was created, so its price and terms are asked again, and she is", () => {
  const entry = keptWith("customer"), held = { ...entry, ...expressReview(entry, today(), policy({ factor: 1.4 })) }, sent = { ...held, ...accepted(held), attempts: 1, reached: true };
  for (const text of ["تغيّرت خيارات المنطقة، راجعي السعر مجدداً", "تغيّر المبلغ، أكّدي السعر مجدداً", "تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا"]) {
    const again = { ...sent, ...refusedPrice(sent, text) };
    assert.deepEqual([again.state, again.packet.p_revision, "p_service" in again.packet, again.packet.p_request, asksFirst(again), again.off], ["queued", "", false, "req-9", true, undefined], text);
  }
  assert.equal(refusedPrice(sent, "لا يوجد كابتن جاهز أو مخزون كافٍ، راجعي التوصيل")?.off, "لا يوجد كابتن جاهز أو مخزون كافٍ، راجعي التوصيل");
  assert.equal(refusedPrice(sent, "منتج غير متاح أو تسعيره يحتاج مراجعة"), null);
  const failed = retried({ ...sent, state: "failed" });
  assert.deepEqual([failed.packet.p_revision, "p_service" in failed.packet, asksFirst(failed)], ["", false, true]);
});

test("an order kept without Express is as it was: no question unless its price moved, and no Express on it", () => {
  const packet = { ...keptWith("customer").packet }, entry = newEntry(packet, offlineEstimate(catalog(), packet.p_items, "pr1", "a1"), 1000);
  assert.deepEqual([asksFirst(entry), "express" in entry, customerTotal(entry), quoteChange(entry.expected, today())], [false, false, 103000, null]);
  assert.equal(refusedPrice(entry, "لا يوجد كابتن جاهز"), null);
  assert.deepEqual(refusedPrice(entry, "تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا"), { packet, state: "queued", reached: false });
});

test("her Express in an area that has none is regular delivery she can send, once the areas were read", () => {
  const wished = now(policy(), "customer"), none = now(undefined, "customer");
  assert.equal(none.payer, "regular");
  assert.equal(payerNow({ read: true, policy: undefined, express: none, picked: "customer", changed: false }), "regular");
  assert.equal(payerNow({ read: true, policy: undefined, express: now(undefined, "profit"), picked: "profit", changed: false }), "regular");
  assert.equal(payerNow({ read: false, policy: undefined, express: wished, picked: "customer", changed: false }), "customer", "nothing is decided before the areas are read");
  assert.equal(payerNow({ read: true, policy: policy(), express: now(policy({ available: false }), "customer"), picked: "customer", changed: false }), "customer", "an area with Express keeps its own card");
  assert.equal(payerNow({ read: true, policy: policy(), express: now(policy({ available: false }), "customer"), picked: "customer", changed: true }), "regular");
  assert.equal(payerNow({ read: true, policy: undefined, express: undefined, picked: "customer", changed: false }), "customer");
});

test("the Express she chose is still known after her own change of the order, until she chooses regular delivery", () => {
  const key = requestKey(request()), express = now(policy(), "customer");
  const agreed = { ...pricedAgain(null, key, key, quote()), express }, edited = pricedAgain(agreed, "other", "other", quote());
  assert.deepEqual([chosenExpress(null), chosenExpress(agreed), chosenExpress(edited), chosenExpress(pricedAgain(JSON.parse(JSON.stringify(edited)), "third", "third", quote()))], [undefined, express, express, express]);
  assert.equal(chosenExpress({ ...edited, express: now(policy(), "regular") }), undefined);
});

// A price is asked over a slow network while her order stays open to her: the answer belongs to the order it was asked for.
const later = <T,>() => { let give!: (value: T) => void, fail!: (problem: Error) => void; const promise = new Promise<T>((yes, no) => { give = yes; fail = no; }); return { promise, give, fail }; };

test("an answer to an order she has changed since is not its price: neither a quote nor a refusal, and she is free at once", async () => {
  for (const land of [(ask: ReturnType<typeof later<string>>) => ask.give("99,000"), (ask: ReturnType<typeof later<string>>) => ask.fail(Error("تعذر الاتصال")), () => {}]) {
    const watch = orderWatch(), ask = later<string>(), written: string[] = [];
    const asked = watch.price(async (held) => {
      try { written.push(await held(ask.promise)); } catch (problem) { if ((problem as Error).message === "تعذر الاتصال") written.push("estimate"); throw problem; }
      return "priced";
    });
    watch.changed();
    // Before the old answer is in: nothing keeps her waiting for it.
    assert.equal(await Promise.race([asked, new Promise((next) => setTimeout(next, 50, "still waiting"))]), undefined);
    land(ask);
    await new Promise((next) => setTimeout(next, 0));
    assert.deepEqual(written, []);
  }
});

test("an answer in the very moment she changes the order is not its price either", async () => {
  for (const ends of ["give", "fail"] as const) {
    const watch = orderWatch(), ask = later<string>(), written: string[] = [];
    const asked = watch.price(async (held) => { try { written.push(await held(ask.promise)); } catch { written.push("problem"); } return "priced"; });
    if (ends === "give") ask.give("99,000"); else ask.fail(Error("x"));
    watch.changed();
    assert.equal(await asked, undefined, ends);
  }
});

test("the order she did not change keeps its answer and its refusal, and the next question is its own", async () => {
  const watch = orderWatch(), first = later<number>(), second = later<number>();
  const old = watch.price((held) => held(first.promise));
  watch.changed();
  const now = watch.price((held) => held(second.promise));
  first.give(99000); second.give(103000);
  assert.deepEqual([await old, await now], [undefined, 103000]);
  await assert.rejects(watch.price((held) => held(Promise.reject(Error("منتج غير متاح")))), /منتج غير متاح/);
});

test("«nothing changed» needs a price she agreed to for this very request", () => {
  const key = requestKey(request()), agreed = pricedAgain(null, key, key, quote());
  assert.equal(agreedPrice(agreed, key), agreed);
  assert.equal(agreedPrice(agreed, requestKey(request({ area: "a2" }))), null, "another area: nothing she agreed to");
  assert.equal(agreedPrice(null, key), null);
});

test("a price asked again while it is on her screen is compared with it, whatever the server made of the request", () => {
  // The administration took the payment choices away: her order is the same, only the request reads otherwise.
  const key = requestKey(request()), plain = requestKey(request({ options: null })), agreed = pricedAgain(null, key, key, quote());
  const dearer = quote({ delivery_fee: 9000, total: 101000 }), next = pricedAgain(agreed, plain, plain, dearer, true);
  assert.deepEqual(priceChange(next.quote, dearer)?.total, { before: 97000, after: 101000 });
  assert.equal(agreedPrice(agreed, plain, true), agreed);
  assert.deepEqual(priceChange(pricedAgain(next, plain, plain, dearer).quote, dearer)?.total, { before: 97000, after: 101000 }, "and it stays so when asked once more");
  assert.equal(pricedAgain(agreed, plain, plain, dearer).quote, dearer, "her own change starts from its own first price");
});

test("the difference of an Express she chose for one area is not added in another, and her choice is not forgotten", () => {
  const key = requestKey(request()), express = { ...now(policy(), "customer"), area: "a1" }, agreed = { ...pricedAgain(null, key, key, quote()), express };
  assert.deepEqual(chosenExpress(agreed, "a1"), express);
  assert.deepEqual(chosenExpress(agreed, "a2"), { ...express, extra: 0 });
  assert.deepEqual(chosenExpress(pricedAgain(agreed, "other", "other", quote()), "a1"), express, "the first area again: its difference is known");
  const packet = { ...keptWith("customer").packet, p_area: "a2" }, entry = newEntry(packet, offlineEstimate(catalog(), packet.p_items, "pr1", "a1"), 1000, chosenExpress(agreed, "a2"));
  assert.deepEqual([asksFirst(entry), customerTotal(entry)], [true, 103000], "kept: it still waits for her word, at the estimate alone");
});
