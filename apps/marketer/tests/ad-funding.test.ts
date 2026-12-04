import { test } from "node:test";
import assert from "node:assert/strict";
import { metaLink, quoteValid, type AdQuote } from "../src/live/ads/model.ts";

test("the advertiser opens only the selected platform's HTTPS asset links", () => {
  assert.equal(metaLink(" https://www.facebook.com/layla/posts/7 ", "facebook"), "https://www.facebook.com/layla/posts/7");
  assert.equal(metaLink("https://www.instagram.com/layla.care/", "instagram"), "https://www.instagram.com/layla.care/");
  assert.equal(metaLink("https://www.facebook.com/layla/", "instagram"), null);
  assert.equal(metaLink("https://facebook.com/", "facebook"), null);
  assert.equal(metaLink("https://www.facebook.com.fake.test/layla", "facebook"), null);
  assert.equal(metaLink("https://facebook.com@fake.test/layla", "facebook"), null);
  assert.equal(metaLink("https://fake.test@facebook.com/layla", "facebook"), null);
  assert.equal(metaLink("http://facebook.com/layla", "facebook"), null);
  assert.equal(metaLink("https://facebook.com:999/layla", "facebook"), null);
  assert.equal(metaLink("https://facebook.com\\@fake.test/layla", "facebook"), null);
});

test("the quote stops being eligible exactly at the expiry instant", () => {
  const expiry = "2026-12-05T00:00:00Z";
  const quote: AdQuote = { id: "quote", version: 1, media_budget: 100, fee: 0, tax: 0, total: 100, currency: "SYP", expires_at: expiry };
  assert.equal(quoteValid(quote, Date.parse(expiry) - 1), true);
  assert.equal(quoteValid(quote, Date.parse(expiry)), false);
  assert.equal(quoteValid({ ...quote, expires_at: "invalid" }, 0), false);
});
