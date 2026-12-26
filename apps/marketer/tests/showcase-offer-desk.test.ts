// «عروضي» (owner's brief, 25 December 2026): where each offer stands, what it costs and leaves, and what to do when her
// profit does not cover it.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buysCovering, copyOffer, discountRoom, emptyForm, formOf, formProblem, giftIdeas, offerFigures, offerOf, offerStanding, timeLeft, whyNot,
} from "../src/live/showcase/offersModel.ts";
import { saveOffer, type ShowcaseDraft, type ShowcaseLine, type ShowcaseOffer, type ShowcaseOfferCheck } from "../../../packages/naturecare-ui/src/showcase.ts";

const NOW = Date.parse("2026-12-25T12:00:00Z");
const later = (hours: number) => new Date(NOW + hours * 3600000).toISOString();
const line = (id: string, price: number, profit: number | null, extra: Partial<ShowcaseLine> = {}): ShowcaseLine => ({
  id, category_id: "c1", status: profit == null ? "no_profit" : "ready", live: true, price, max_profit: 500, profit,
  customer_price: profit == null ? null : price + profit, published_profit: null, live_price: null, offer: false, skus: [], ...extra });
const offer = (extra: Partial<ShowcaseOffer> = {}): ShowcaseOffer =>
  ({ id: "o-1", kind: "discount", product_id: "rose", discount_type: "percent", discount_value: 10, ends_at: null, ...extra });
const check = (extra: Partial<ShowcaseOfferCheck> = {}): ShowcaseOfferCheck =>
  ({ id: "o-1", kind: "discount", product_id: "rose", customer_price: 120, profit: 20, status: "ok", ...extra });
const stands = (o: ShowcaseOffer, at: Partial<Parameters<typeof offerStanding>[1]> = {}) => {
  const s = offerStanding(o, { check: check(), now: NOW, ...at });
  return [s.key, s.label, !!s.edited];
};

test("an offer reads as what it really is for her customers now", () => {
  assert.deepEqual(stands(offer()), ["ready", "جاهز للنشر", false]);
  assert.deepEqual(stands(offer({ draft: true })), ["draft", "مسوّدة", false]);
  assert.deepEqual(stands(offer(), { published: offer(), publishedCheck: check() }), ["live", "منشور", false]);
  assert.deepEqual(stands(offer({ discount_value: 5 }), { published: offer(), publishedCheck: check() }), ["live", "منشور", true]);
  assert.deepEqual(stands(offer({ paused: true }), { published: offer({ paused: true }), publishedCheck: check({ status: "not_visible", reason: "paused" }) }), ["stopped", "متوقف", false]);
  assert.deepEqual(stands(offer({ ends_at: later(-1), paused: true }), { published: offer() }), ["ended", "منتهٍ", false]);
  // Its numbers do not hold: published, it stopped; never published, it is not ready.
  const deep = check({ status: "too_deep" });
  assert.deepEqual(stands(offer(), { check: deep, published: offer(), publishedCheck: deep }), ["stopped", "متوقف", false]);
  assert.deepEqual(stands(offer(), { check: deep }), ["draft", "مسوّدة", false]);
  // Her edit fixes what stopped it: she is told to publish it.
  assert.match(offerStanding(offer({ discount_value: 5 }), { check: check(), published: offer(), publishedCheck: deep, now: NOW }).note!, /نشر التغييرات/);
  // The server's way of writing the same end is not an edit.
  assert.deepEqual(stands(offer({ ends_at: "2027-01-01T00:00:00.000Z" }), { published: offer({ ends_at: "2027-01-01T00:00:00+00:00" }), publishedCheck: check() }), ["live", "منشور", false]);
});

test("each reason says how to fix it and none tells her to raise a price for an offer", () => {
  const all = [whyNot("too_deep"), whyNot("gift_over_profit"), whyNot("free_over_profit"), whyNot("not_visible"), whyNot("ended"),
    ...(["gift_not_visible", "gift_out", "paused", "draft"] as const).map((r) => whyNot("not_visible", r))];
  for (const text of all) { assert.ok(text.length > 10); assert.doesNotMatch(text, /ارفعي|زيدي/); }
  assert.equal(new Set(all).size, all.length);
});

test("the time left is said in words she uses", () => {
  assert.deepEqual([null, later(0.5), later(1), later(2.5), later(5), later(12), later(25), later(49), later(24 * 5), later(24 * 30), later(-3)].map((e) => timeLeft(e, NOW)),
    ["", "ينتهي خلال ساعة", "ينتهي بعد ساعة", "ينتهي بعد ساعتين", "ينتهي بعد 5 ساعات", "ينتهي بعد 12 ساعة", "ينتهي بعد يوم", "ينتهي بعد يومين", "ينتهي بعد 5 أيام", "ينتهي بعد 30 يوماً", ""]);
});

test("the deepest discount her saved profit covers, on every option she sells", () => {
  assert.deepEqual(discountRoom(line("rose", 100, 20)), { percent: 16, amount: 20 });
  assert.equal(discountRoom(line("rose", 100, null)), null);
  const sku = (id: string, price: number, profit: number) => ({ id, price, max_profit: 90, profit, customer_price: price + profit, published_profit: null, live_price: null, ok: true, live: true });
  assert.deepEqual(discountRoom(line("rose", 100, 20, { skus: [sku("a", 100, 20), sku("b", 190, 10)] })), { percent: 5, amount: 10 });
  // What it promises holds, and one more does not.
  for (const [price, profit] of [[3313, 217], [100, 1], [87.5, 12.25]]) {
    const l = line("x", price, profit), room = discountRoom(l)!;
    const status = (p: number) => offerFigures(offer({ product_id: "x", discount_value: p }), l, undefined, NOW).check.status;
    if (room.percent) assert.equal(status(room.percent), "ok");
    assert.equal(status(room.percent + 1), "too_deep");
  }
});

test("gifts come from what her profit on the paid pieces covers, in stock and on her store", () => {
  const rose = line("rose", 100, 20);
  const lines = [rose, line("oil", 40, 5), line("soap", 15, 5), line("cream", 60, 5), line("bare", 10, null), line("gone", 12, 5),
    line("sizes", 10, 5, { skus: [{ id: "a" }, { id: "b" }] as never })];
  const stock = (id: string) => id !== "gone";
  assert.deepEqual(giftIdeas(lines, rose, 1, stock).map((l) => l.id), ["soap"]);
  assert.deepEqual(giftIdeas(lines, rose, 3, stock).map((l) => l.id), ["cream", "oil", "soap"]);
  assert.deepEqual(buysCovering(rose, 40), [2, 3]);
  assert.deepEqual(buysCovering(rose, 61), []);
});

test("changing the kind keeps what she wrote and sends only the chosen kind's fields", () => {
  const form = { ...emptyForm(null), product: "rose", percent: "10", gift: "oil", giftBuy: 2 };
  assert.deepEqual(offerOf(form, "o"), { id: "o", kind: "discount", product_id: "rose", ends_at: null, discount_type: "percent", discount_value: 10 });
  assert.deepEqual(offerOf({ ...form, kind: "gift" }, "o"), { id: "o", kind: "gift", product_id: "rose", ends_at: null, buy_qty: 2, gift_product_id: "oil" });
  assert.deepEqual(offerOf({ ...form, kind: "b3" }, "o"), { id: "o", kind: "bundle", product_id: "rose", ends_at: null, buy_qty: 3 });
  for (const o of [offer(), offer({ discount_type: "amount", discount_value: 7 }), offerOf({ ...form, kind: "gift" }, "o")!, offerOf({ ...form, kind: "b2" }, "o")!])
    assert.deepEqual(offerOf(formOf(o), o.id), o);
  assert.deepEqual([emptyForm(null), { ...form, percent: "" }, { ...form, percent: "91" }, { ...form, type: "amount" as const, amount: "0" }, { ...form, kind: "gift" as const, gift: "" },
    { ...form, kind: "gift" as const, gift: "rose" }, form].map((f) => formProblem(f)?.field), ["product", "value", "value", "value", "gift", "gift", undefined]);
});

test("a copy starts as a draft of its own beside the offer it came from", () => {
  const copy = copyOffer(offer({ paused: true, ends_at: later(48) }), ["o-1"], NOW, 0.5);
  assert.equal(copy.draft, true);
  assert.equal(copy.paused, undefined);
  assert.notEqual(copy.id, "o-1");
  assert.equal(copy.ends_at, later(48));
  assert.equal(copyOffer(offer({ ends_at: later(-2) }), [], NOW).ends_at, null);
  const draft = { offers: [offer()] } as unknown as ShowcaseDraft;
  const both = saveOffer(draft, copy);
  assert.equal(both.refused, undefined);
  const { draft: _, ...ready } = copy;
  assert.match(saveOffer(both.draft, ready).refused!, /على هذا المنتج عرض منكِ/);
});

test("she sees what the customer pays and what is left to her, for a piece or the whole deal", () => {
  const rose = line("rose", 100, 60), oil = line("oil", 44, 4);
  const f = offerFigures(offer(), rose, undefined, NOW);
  assert.deepEqual([f.per, f.was, f.pays, f.left], ["piece", 160, 144, 44]);
  const g = offerFigures({ id: "g", kind: "gift", product_id: "rose", buy_qty: 2, gift_product_id: "oil", ends_at: null }, rose, oil, NOW);
  assert.deepEqual([g.per, g.paid, g.pays, g.free, g.left], ["deal", 2, 320, 44, 76]);
});
