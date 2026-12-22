// A price that moved between her review and her confirmation (owner, 22 December 2026, section 2): what she sees before
// and after, its effect on the total and on her profit, and when a price on her screen has to be checked again.
import assert from "node:assert/strict";
import test from "node:test";
import { cartNames, priceChange, priceStamp, pricedAgain, quoteRefused, requestKey, type Priced, type Request } from "../src/live/storefront/reconfirm.ts";
import { newEntry, offlineEstimate, quoteChange, retried } from "../src/live/storefront/outboxModel.ts";
import { expressRefused, serviceChoice, serviceNow, type Policy } from "../src/live/storefront/expressLive.ts";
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
