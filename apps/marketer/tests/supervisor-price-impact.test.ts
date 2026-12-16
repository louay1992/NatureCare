import test from "node:test";
import assert from "node:assert/strict";
import type { PriceImpact } from "../src/live/supervisor/pricing.ts";
import { impactView } from "../src/live/supervisor/priceImpact.ts";

const book = { products: [{ id: "rose", name: "ورد" }, { id: "oil", name: "زيت" }] } as never;
const none = { products: 0, members: 0, rising: 0, withdrawn: 0, withdrawn_members: 0, partial: 0 };
const impact = (over: Partial<PriceImpact> = {}): PriceImpact => ({
  warn: 10,
  products: [
    { id: "rose", before: 110, after: 105, members: 2, withdrawn: 1, partial: 1, customer_before: { min: 115, max: 132 },
      customer_after: { min: 110, max: 110 }, rise: -4.35, warn: false },
    { id: "oil", before: 55, after: 60, members: 1, withdrawn: 0, partial: 0, customer_before: { min: 58, max: 58 },
      customer_after: { min: 63, max: 63 }, rise: 8.62, warn: true },
  ],
  summary: { products: 2, members: 2, rising: 1, withdrawn: 1, withdrawn_members: 1, partial: 1 },
  draft: { products: [], summary: none },
  ...over,
});

test("the review names what customers will pay, the rise above the limit and what leaves the showcases", () => {
  const view = impactView(impact(), book, false);
  assert.equal(view.headline, "يتغيّر سعر الزبون في المعارض المنشورة لفريقكِ · منتجات 2 · مسوّقات 2");
  assert.match(view.rising, /أكثر من 10٪ · منتجات 1/);
  assert.match(view.withdrawn, /السقف الجديد · منتجات 1 · مسوّقات 1$/);
  const [rose, oil] = view.lines;
  assert.equal(rose.name, "ورد");
  assert.equal(rose.tone, "danger");
  assert.match(rose.note, /يخرج من معارض 1 من 2 · يخرج خيار منه في معرض 1 · ينخفض 4\.35٪$/);
  assert.equal(oil.tone, "warning");
  assert.match(oil.note, /يرتفع 8\.62٪/);
});

test("hidden amounts hide the prices and the percentages, never the counts", () => {
  const view = impactView(impact(), book, true);
  assert.equal(view.lines[0].from, "••••");
  assert.doesNotMatch(view.lines[1].note, /٪/);
  assert.match(view.lines[1].note, /في معارض 1/);
});

test("a plan that touches no published price says so and stays quiet", () => {
  const view = impactView(impact({ products: [], summary: none }), book, false);
  assert.equal(view.quiet, true);
  assert.equal(view.rising, "");
  assert.equal(view.withdrawn, "");
  assert.equal(view.pending, "");
  assert.match(view.headline, /لا يتغيّر سعر أي زبون في المعارض المنشورة/);
});

test("profits saved but not yet published are named apart: they reach customers only with the next publish", () => {
  const draft = { products: [], summary: { ...none, products: 1, members: 3, withdrawn: 2, withdrawn_members: 2 } };
  const view = impactView(impact({ products: [], summary: none, draft }), book, false);
  assert.equal(view.quiet, true);
  assert.equal(view.pending, "أرباح محفوظة لم تُنشر بعد يتغيّر سعرها مع النشر التالي · منتجات 1 · مسوّقات 3 · يخرج منها 2 عند النشر");
});
