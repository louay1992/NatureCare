import { test } from "node:test";
import assert from "node:assert/strict";
import { availabilityLabel, etaWords, isShort, pieces, stockMessage, type StockItem } from "../src/live/storefront/stockWords.ts";

const item = (over: Partial<StockItem>): StockItem => ({
  product_id: "p", name: "كريم", requested: 2, available: 3, pending: 2, pending_orders: 1, free: 1, short: 1, state: "low",
  incoming: 0, eta: "2026-12-05T10:00:00Z", eta_basis: "lead", ...over,
});

test("expected time in Damascus days", () => {
  const now = Date.parse("2026-12-02T09:00:00Z");
  assert.equal(etaWords("2026-12-02T08:00:00Z", now), "خلال ساعات");
  assert.equal(etaWords("2026-12-02T15:00:00Z", now), "اليوم");
  assert.equal(etaWords("2026-12-03T09:00:00Z", now), "غداً");
  assert.equal(etaWords("2026-12-04T09:00:00Z", now), "خلال يومين");
  assert.equal(etaWords("2026-12-05T09:00:00Z", now), "خلال 3 أيام");
  assert.equal(etaWords("2026-12-31T09:00:00Z", now), "في 31/12");
  assert.equal(etaWords(null, now), "قريباً");
});

test("Arabic piece counts", () => {
  assert.deepEqual([1, 2, 3, 10, 11, 0].map(pieces), ["قطعة واحدة", "قطعتان", "3 قطع", "10 قطع", "11 قطعة", "0 قطعة"]);
});

test("the shortage message: out says when, low says what earlier orders hold", () => {
  const now = Date.parse("2026-12-02T09:00:00Z");
  assert.equal(stockMessage(item({ state: "out", available: 0, pending: 0, free: 0, short: 2, eta: "2026-12-03T09:00:00Z", eta_basis: "transit" }), now),
    "نفد من مستودع كابتن المنطقة. متوقع توفره غداً (شحنة في الطريق).");
  assert.equal(stockMessage(item({}), now), "المتوفر 3 قطع، و2 منها لطلبات أسبق تنتظر التوصيل، فيبقى لطلبك 1. ينقص 1 من 2. متوقع اكتمال الكمية خلال 3 أيام.");
  assert.equal(stockMessage(item({ pending: 0, available: 1, free: 1 }), now), "المتوفر قطعة واحدة فقط. ينقص 1 من 2. متوقع اكتمال الكمية خلال 3 أيام.");
  assert.equal(stockMessage(item({ state: "tight", short: 0, free: 2 }), now), "متوفر الآن، والكمية المتبقية قليلة (قطعتان).");
  assert.equal(stockMessage(item({ state: "ok", short: 0 }), now), "");
});

test("availability labels and the short test", () => {
  assert.equal(availabilityLabel({ state: "out", free: 0 }), "نفد");
  assert.equal(availabilityLabel({ state: "low", free: 1 }), "كمية غير كافية");
  assert.equal(availabilityLabel({ state: "tight", free: 2 }), "متوفر · 2 فقط");
  assert.equal(availabilityLabel({ state: "ok", free: 20 }), "متوفر · 20");
  assert.equal(isShort({ short: 1 }), true);
  assert.equal(isShort({ short: 0 }), false);
  assert.equal(isShort(null), false);
});
