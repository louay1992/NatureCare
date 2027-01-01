import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanProductName } from "../../../packages/naturecare-ui/src/productName.ts";
import { activeRead } from "../src/activeRead.ts";
import { cartReducer, emptyCart, lineFor, lineKey, orderLimit, reconcile, type CartLine } from "../src/cart.ts";
import { lineOffers, earned } from "../src/lineOffers.ts";
import { quoteCart } from "../src/cartQuote.ts";
import { cartSummary } from "../src/cartOptions.ts";
import { mergeCarts } from "../src/checkout.ts";
import { atDestination, publicNames, type StockRead } from "../src/storeStock.ts";
import type { OpenStore } from "../src/model.ts";
import { store, OIL, ROSE, SOAP } from "./fixture.ts";

const area = "area-a";
const raw = { status: "ok" as const, revision: 3, area, limits: { red: 1, pink: 3, [SOAP]: 4, [OIL]: 3 } };
const line = (shop: OpenStore, id: string, qty = 1, opt: string | null = null) =>
  lineFor(shop, shop.products.find(p => p.id === id)!, opt, qty)!;
const cart = (...lines: CartLine[]) => ({ ...emptyCart("SARA25"), lines });

test("name cleanup removes only old market labels and leaves formulas, provenance and shade untouched", () => {
  for (const tail of [" / حماة ساحل دير", " / الساحل , حماة , حمص. دير الزور", " - غير متوفر في حماة", " (متوفر)", " غير متوفر", " / غير متوفر حلبC", " / دمشق وريفها فقط"])
    assert.equal(cleanProductName("AHA/BHA ٣٠ مل" + tail), "AHA/BHA ٣٠ مل");
  for (const title of ["صابون حلب", "AHA/BHA", "ملمع / وردي", "كريم متوفر بحجمين", "عبوة (عدد ٢)"])
    assert.equal(cleanProductName(title), title);
  const before = store();
  before.products[0].name += " / دمشق فقط";
  before.products[1].name = "كريم الورد / حمص";
  const after = publicNames(before);
  assert.equal(after.products[0].name, after.products[1].name);
  assert.notEqual(after.products[0].id, after.products[1].id);
  assert.notEqual(after.products[0].name, before.products[0].name);
});

test("a warehouse reply is complete and limited to an exact destination and revision, and never mutates the cache", () => {
  const source = store(), scoped = atDestination(source, area, raw)!;
  assert.equal(orderLimit(scoped.products[0], "red"), 1);
  assert.equal(orderLimit(scoped.products[0], "pink"), 3);
  assert.equal(orderLimit(scoped.products[0], "missing"), 0);
  assert.equal(orderLimit(source.products[0], "pink"), 0);
  assert.equal(source.stockArea, undefined);
  for (const invalid of [{ ...raw, area: "other" }, { ...raw, revision: 99 },
    { ...raw, limits: {} }, { ...raw, limits: { ...raw.limits, [OIL]: 4 } }, { status: "no_coverage" as const }])
    assert.equal(atDestination(source, area, invalid), null);
  assert.equal(quoteCart(source, cart(line(source, OIL)), 0).pending, true);
});

test("quantity lost during refresh is reviewed explicitly, even after merging another tab's cart", () => {
  const scoped = atDestination(store(), area, raw)!;
  const first = line(scoped, ROSE, 3, "red"), c = cart(first);
  assert.equal(reconcile(c, scoped).cart.lines[0].qty, 3);
  assert.equal(mergeCarts(cart(), [{ product_id: ROSE, option_id: "red", qty: 3 }], scoped).lines[0].qty, 3);
  assert.equal(cartReducer(c, { type: "add", line: first, max: 1 }), c);
  assert.equal(cartReducer(c, { type: "set", key: lineKey(first), qty: 3, max: 0 }), c);
  assert.deepEqual(quoteCart(scoped, c, 7).blocked, [lineKey(first)]);
  assert.equal(cartSummary(c, [], scoped).total, 0);
  const next = cartReducer(c, { type: "set", key: lineKey(first), qty: 1, max: 1 });
  assert.equal(quoteCart(scoped, next, 7).total, 122);
  assert.equal(c.lines[0].qty, 3);
});

test("bundle eligibility and gift attribution are per SKU, never pooled across colors", () => {
  const scoped = atDestination(store({ offers: [{ id: "sale", product_id: ROSE, kind: "bundle", buy_qty: 2 }] }), area, raw)!;
  const red = line(scoped, ROSE, 1, "red"), pink = line(scoped, ROSE, 1, "pink");
  assert.equal(quoteCart(scoped, cart(red,pink), 7).gifts.length, 0);
  const estimate = quoteCart(scoped, cart(red,{ ...pink, qty: 2 }), 7);
  assert.equal(estimate.gifts.length, 1);
  assert.equal(estimate.gifts[0].optionId, "pink");
  assert.equal(estimate.total, 115 + 120 * 2 + 7);
  assert.ok(estimate.valid && !estimate.pending);
});

test("paid demand for the same gift is counted once, and the wider company cap is respected", () => {
  const shop = store({ offers: [] });
  shop.products[1].deals = [{ kind: "gift", id: "g", title: "هدية", gift_name: "صابونة", buy_qty: 1, get_qty: 2 }];
  const scoped = atDestination(shop, area, { ...raw, terms: { [OIL]: { gift: { id: "g", gift: SOAP, pieces: 3 } } } })!;
  const paid = line(scoped, OIL, 2), gift = line(scoped, SOAP);
  const exact = quoteCart(scoped, cart(paid, gift), 7);
  assert.ok(exact.valid && !exact.pending);
  assert.equal(exact.gifts[0].qty, 3);
  assert.equal(exact.total, 153);
  const short = quoteCart(scoped, cart(paid, { ...gift, qty: 2 }), 7);
  assert.equal(short.valid, false);
  assert.deepEqual(short.blocked.sort(), [lineKey(paid),lineKey(gift)].sort());
});

test("a quantity reduction uses the quoted public retail units, excluding the seller's own margin from the cut", () => {
  const shop = store({ offers: [] });
  shop.products[1].deals = [{ kind: "multibuy", id: "m", title: "الثالثة", buy_qty: 2, get_qty: 1, discount_value: 50 }];
  const scoped = atDestination(shop, area, { ...raw, terms: { [OIL]: { multibuy: { id: "m", pieces: 1, ordinary: 58, reduced: 32 } } } })!;
  const basket = cart(line(scoped,OIL,3)), q = quoteCart(scoped, basket, 7);
  assert.deepEqual([q.pending, q.subtotal, q.discount, q.total], [false,174,26,155]);
  assert.equal(quoteCart({ ...scoped, stockTerms: undefined }, basket, 7).pending, true);
});

test("threshold and delivery offers waive the area fee once and never waive the shipping or the door charge", () => {
  const shop = store({ offers: [], thresholds: [
    { title:"شحن", min:50, kind:"none", value:0, free_delivery:true },
    { title:"خصم", min:50, kind:"percent", value:10, free_delivery:false }
  ] });
  const scoped = atDestination(shop, area, raw)!;
  const oil = line(scoped,OIL), order = cart(oil);
  assert.equal(quoteCart(scoped, order, 100, 5).total, 63);
  assert.equal(quoteCart(scoped, order, 2, 5).total, 59);
  assert.equal(quoteCart(scoped, order, 100, 5, Date.now(), true).total, 152);
  scoped.products[2].deals = [{kind:"delivery",id:"d",title:"توصيل"}];
  const both = cart(oil, line(scoped,SOAP)), together = quoteCart(scoped, both, 100, 5);
  assert.deepEqual([together.total, together.discount, together.delivery], [87,6,0]);
  const summary = cartSummary(both, [], scoped, "دمشق", 100);
  assert.deepEqual([summary.free,summary.total,summary.subtotal,summary.discount], [true,82,88,6]);
});

test("a late read cannot redefine a new visit to the same shop or leak out of its destination", async () => {
  const checks = activeRead<StockRead>(() => false);
  const late = Promise.withResolvers<StockRead>();
  let calls = 0, cancelled = false;
  const load = (signal: AbortSignal) => {
    signal.addEventListener("abort", () => { cancelled = true; });
    calls += 1;
    return late.promise;
  };
  const a = checks.subscribe("shop:a", load, () => {}), b = checks.subscribe("shop:a", load, () => {});
  checks.refresh("shop:a");
  assert.equal(calls, 1);
  a(); b();
  assert.ok(cancelled);
  const release = checks.subscribe("shop:a", async () => ({ ...raw, revision:4 }), () => {});
  late.resolve(raw);
  await Promise.resolve();
  const snap = checks.snapshot("shop:a");
  assert.ok(snap.phase === "ready" && snap.value.status === "ok");
  assert.equal(snap.value.revision, 4);
  assert.equal(checks.snapshot("shop:b").phase, "loading");
  release();
});

test("the card, item stepper, cart and invoice use the chosen SKU, cap, delivery and gift value", () => {
  const local = store({ offers: [{ id: "b", product_id: ROSE, kind: "bundle", buy_qty: 2 }] });
  local.products[1].deals = [{ kind: "gift", id: "g", title: "هدية", gift_name: "صابونة", buy_qty: 1, get_qty: 2 },
    {kind: "delivery", id: "d", title: "مجاني"}];
  const scoped = atDestination(local, area, { ...raw, terms: { [OIL]: { gift: { id: "g", gift: SOAP, pieces: 3 } } } })!;
  const red = lineOffers(scoped, scoped.products[0], "red")[0];
  assert.equal(earned(red, 1).next, null);
  assert.equal(earned(red, 2).won, false);
  const pink = lineOffers(scoped, scoped.products[0], "pink")[0];
  assert.equal(earned(pink, 2).saving, 120);
  assert.equal(earned(pink, 1).next?.missing, 1);
  const offers = lineOffers(scoped, scoped.products[1], null, true);
  assert.equal(offers.length, 1);
  const reward = earned(offers[0], 2);
  assert.deepEqual([reward.reached,reward.next,reward.saving], [3,null,90]);
  const view = cartSummary(cart(line(scoped, OIL, 2)), [], scoped, "دمشق", 50);
  assert.deepEqual([view.saved,view.gifts[0].qty,view.free], [0,3,true]);
});

test("the multibuy meter uses the quoted portion and withholds savings while deferred", () => {
  const shop = store({ offers: [] });
  shop.products[1].deals = [{ kind: "multibuy", id: "m", title: "الثالثة", buy_qty: 2, get_qty: 1, discount_value: 50 }];
  const scoped = atDestination(shop, area, { ...raw, terms: { [OIL]: { multibuy: { id: "m", pieces: 1, ordinary: 58, reduced: 32 } } } })!;
  const offer = lineOffers(scoped, scoped.products[1])[0];
  assert.equal(earned(offer,3).saving, 26);
  assert.equal(earned(offer,2).next?.missing, 1);
  assert.equal(earned(lineOffers(shop, shop.products[1])[0],3).saving, 0);
});
