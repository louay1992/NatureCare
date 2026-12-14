import test from "node:test";
import assert from "node:assert/strict";
import type { Product } from "../src/live/model.ts";
import { offerPrefill } from "../src/live/storefront/offers.ts";
import { customerPriceRange, priceLines, profitChoices, purchasePreview } from "../src/live/storefront/pricing.ts";
import { boundedProfit, suggestedCap } from "../src/live/storefront/suggestedProfit.ts";

const item: Product = {
  id: "s", category_id: "skin", name: "سيروم", description: "", price: 1864, max_profit: 410.08, max_order_qty: 9, media: [],
};

test("a whole unit and a percentage limit give whole customer prices in the gallery, helpers and cart", () => {
  assert.equal(customerPriceRange(item), "\u202A1,864 – 2,274\u202C ل.س");
  assert.equal(priceLines(item, "piece", false).note, "+ ربح حتى 410 ل.س");
  assert.deepEqual(profitChoices(item.max_profit, undefined, item.price).map(c => c.amount), [0, 205, 410]);
  assert.equal(purchasePreview(item, 3, "0").total, 5592);
  assert.equal(purchasePreview(item, 3, "410").total, 6822);
  assert.equal(purchasePreview(item, 3, "411").line, undefined);
  assert.equal(boundedProfit(item, 450), 410);
  assert.equal(boundedProfit(item, 27), 27);
});

test("nearest whole suggestion, half up and no rounding above the actual limit, including a sub-lira cap", () => {
  for (const [cap, half, max] of [[0, 0, 0], [0.98, 0, 0], [1, 1, 1], [41, 21, 41], [40.94, 20, 40], [45.99, 23, 45]]) {
    const product = { ...item, max_profit: cap };
    assert.equal(suggestedCap(product), max);
    assert.deepEqual(profitChoices(cap, undefined, item.price).map(c => c.amount), [0, half, max]);
    for (const choice of profitChoices(cap, undefined, item.price)) {
      const result = purchasePreview(product, 3, String(choice.amount));
      assert.ok(Number.isInteger(result.unit));
      assert.equal(result.total, (item.price + choice.amount) * 3);
    }
  }
});

test("saved and manually entered amounts retain their value, even between the highest whole choice and the cap", () => {
  assert.equal(suggestedCap({ price: 75.34, max_profit: 12.06 }), 12.06);
  assert.equal(boundedProfit(item, 410.05), 410.05);
  assert.equal(purchasePreview(item, 1, "410.05").unit, 2274.05);
  assert.equal(profitChoices(item.max_profit, 410.05, item.price)[3].disabled, false);
  assert.equal(profitChoices(item.max_profit, 410.09, item.price)[3].disabled, true);
  const deal = { ...item, regular_price: 2400, offer: { id: "x", title: "عرض", kind: "discount", discount_type: "percent",
    description: "", discount_value: 10, starts_at: "2026-01-01T00:00:00Z", ends_at: null, max_per_order: null, remaining: null } } as Product;
  const now = Date.parse("2026-12-10T00:00:00Z");
  assert.deepEqual(offerPrefill(deal, 410.05, now), { amount: 410.05, note: "" });
  assert.equal(offerPrefill(deal, 415, now).amount, 410);
  assert.ok(!offerPrefill(deal, 415, now).note.includes("410.08"));
});
