import test from "node:test";
import assert from "node:assert/strict";
import type { Product } from "../src/live/model.ts";
import { cardAmounts, cardHeight, cardName, cardPhotos, initialCardFrame } from "../src/live/storefront/cardPresentation.ts";

const p: Product = {
  id: "p", name: "سيروم", category_id: "c", description: "", price: 1200, max_profit: 700, max_order_qty: 6, media: [],
};

test("a missing or obsolete saved price is distinct from an explicit zero", () => {
  assert.deepEqual(cardAmounts(p, undefined), { customer: undefined, profit: undefined, share: 0, limited: false, stale: false });
  assert.deepEqual(cardAmounts(p, 0), { customer: 1200, profit: 0, share: 0, limited: false, stale: false });
  assert.deepEqual(cardAmounts(p, 216), { customer: 1416, profit: 216, share: 216 / 1416, limited: false, stale: false });
  for (const invalid of [-1, 701, NaN, Infinity]) {
    const prices = cardAmounts(p, invalid);
    assert.equal(prices?.stale, true);
    assert.equal(prices?.customer, undefined);
    assert.equal(prices?.profit, undefined);
  }
  assert.equal(cardAmounts({ ...p, price: 0 }, 0)?.share, 0);
});

test("customer display and share use the same live offer cap, and both stop on expiry", () => {
  const discount = {
    ...p, regular_price: 1500, max_profit: 216.99,
    offer: { id: "d", kind: "discount", title: "عرض", description: "", discount_type: "percent", discount_value: 20,
      starts_at: "2026-11-30T00:00:00Z", ends_at: "2026-12-29T00:00:00Z", max_per_order: null, remaining: null },
  } as Product;
  const end = Date.parse(discount.offer!.ends_at!);
  assert.deepEqual(cardAmounts(discount, 300, end - 1), { customer: 1416, profit: 216, share: 216 / 1416, limited: true, stale: false });
  assert.equal(cardAmounts(discount, 300, end), null);
  assert.equal(cardAmounts({ ...p, price: 10.1 }, 0.2)?.customer, 10.3);
});

test("brand and package size only come from the supplied item name", () => {
  assert.deepEqual(cardName("امبول السانتيلا و ملح الهيمالايا الوردي 100 مل من skin1004"),
    { title: "أمبول الملح الوردي", brand: "SKIN1004", unit: "100 مل" });
  assert.deepEqual(cardName("غسول من CeraVe ١٢٥ مل"), { title: "غسول", brand: "CeraVe", unit: "١٢٥ مل" });
  for (const name of ["واقي الشمس SPF 50", "كريم الترطيب العميق", "لون الصبغة · أحمر", "مجموعة X من ياسمين · عرض مؤقت"]) {
    assert.deepEqual(cardName(name), { title: name, brand: "", unit: "" });
  }
});

test("photo dots share indexes with full media, without replacing an original by a card cover", () => {
  const origin = "https://example.supabase.co";
  const gallery = origin + "/storage/v1/object/public/catalogue-media/e2864432-39a4-4828-aa21-b320c4e049c4.webp";
  const product = { media: [
    { kind: "image", url: "https://example.test/a.jpg", thumb: "https://example.test/thumb.jpg", gallery },
    { kind: "video", url: "https://example.test/b.mp4" },
    { kind: "image", url: "javascript:alert(1)" },
    { kind: "image", url: "https://example.test/c.jpg", gallery: "https://example.test/not-catalogue.webp" },
  ] };
  assert.deepEqual(cardPhotos(product, origin), [
    { frame: 0, uri: gallery, fallback: "https://example.test/thumb.jpg" },
    { frame: 2, uri: "https://example.test/c.jpg", fallback: "https://example.test/c.jpg" },
  ]);
  assert.equal(product.media[0].url, "https://example.test/a.jpg");
  assert.equal(initialCardFrame(product, origin), 0);
  assert.equal(initialCardFrame({ media: [product.media[3], product.media[1], product.media[0]] }, origin), 2);
  assert.equal(initialCardFrame({ media: [product.media[1], product.media[3]] }, origin), 1);
  assert.equal(initialCardFrame({ media: [] }, origin), 0);
});

test("card photos reproduce approved phone heights, respecting text size and larger screens", () => {
  assert.equal(cardHeight(320, 640, false), 97);
  assert.equal(cardHeight(320, 640, true), 120);
  assert.equal(Math.round(cardHeight(390, 844, false)), 141);
  assert.equal(cardHeight(360, 800, false), 134);
  assert.equal(cardHeight(430, 932, false), 163.4);
  assert.equal(cardHeight(768, 1024, true), 192);
});
