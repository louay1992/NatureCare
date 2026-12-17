import { test } from "node:test";
import assert from "node:assert/strict";
import { thresholdProgress, thresholdBenefit, thresholdNextText, thresholdReachedText } from "../src/threshold.ts";
import type { OpenStore, StoreProduct, StoreThreshold } from "../src/model.ts";
import { money } from "../src/format.ts";

// The customers' own thresholds (server 20261217130000): the cart's bar is an estimate on the lines without any offer;
// the quote stays the measure.

const product = (id: string, price: number, extra: Partial<StoreProduct> = {}) =>
  ({ id, name: id, price, options: [], media: [], available: true, ...extra }) as unknown as StoreProduct;
const store = (thresholds: OpenStore["thresholds"], offers: OpenStore["offers"] = []) => ({
  status: "open", products: [product("rose", 100), product("oil", 50), product("soap", 40, { regular_price: 60 } as Partial<StoreProduct>)],
  offers, thresholds,
}) as unknown as OpenStore;
const line = (product_id: string, qty: number, price: number) => ({ product_id, option_id: null, qty, price, name: product_id });
const cart = (...lines: ReturnType<typeof line>[]) => ({ lines }) as never;

const T: StoreThreshold[] = [
  { title: "توصيل مجاني", min: 150, kind: "none", value: 0, free_delivery: true },
  { title: "خصم الزبائن", min: 300, kind: "percent", value: 10, free_delivery: false },
];

test("a line with an offer (hers or NatureCare's) does not count; the rest does", () => {
  const s = store(T, [{ id: "o", kind: "discount", product_id: "oil", discount_type: "amount", discount_value: 5 } as never]);
  const p = thresholdProgress(cart(line("rose", 2, 100), line("oil", 1, 45), line("soap", 1, 40)), [], s);
  assert.equal(p.counted, 200);
  assert.equal(p.excluded, 2);
});

test("the best reached threshold and the next one with what is missing", () => {
  const p = thresholdProgress(cart(line("rose", 2, 100)), [], store(T));
  assert.equal(p.reached?.title, "توصيل مجاني");
  assert.deepEqual([p.next?.threshold.title, p.next?.missing], ["خصم الزبائن", 100]);
  assert.equal(thresholdProgress(cart(line("rose", 3, 100)), [], store(T)).next, null);
  assert.equal(thresholdProgress(cart(line("rose", 3, 100)), [], store(T)).reached?.title, "خصم الزبائن");
  const none = thresholdProgress(cart(line("rose", 1, 100)), [], store(T));
  assert.deepEqual([none.reached, none.next?.threshold.title, none.next?.missing], [null, "توصيل مجاني", 50]);
});

test("a sold-out line and a store without thresholds give no bar", () => {
  // A sold-out line is named by its cart key (product and option).
  assert.equal(thresholdProgress(cart(line("rose", 2, 100)), ["rose:"], store(T)).counted, 0);
  const p = thresholdProgress(cart(line("rose", 2, 100)), [], store(undefined));
  assert.deepEqual([p.reached, p.next], [null, null]);
});

test("the customer reads what she gets, in her words", () => {
  assert.equal(thresholdBenefit(T[0]), "توصيل مجاني");
  assert.equal(thresholdBenefit(T[1]), "خصم ١٠٪", "the same digits as the amounts beside it");
  assert.equal(thresholdBenefit({ title: "x", min: 500, kind: "amount", value: 50, free_delivery: true } as StoreThreshold), `خصم ${money(50)} وتوصيل مجاني`);
  assert.equal(thresholdNextText({ threshold: T[1], missing: 100 }), `أضف منتجات بقيمة ${money(100)} لتحصل على خصم ١٠٪.`);
  assert.equal(thresholdReachedText(T[0]), "سلتك تستحق توصيل مجاني، ويُطبَّق عند تأكيد الطلب.");
});
