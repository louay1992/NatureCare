import { test } from "node:test";
import assert from "node:assert/strict";
import { personalMissing, personalShopOpen, personalUnavailable } from "../src/live/personalAccess.ts";

test("personal purchases are offered only while enabled, or while a held purchase needs follow-up", () => {
  assert.equal(personalShopOpen({ enabled: true, held: 0 }), true);
  assert.equal(personalShopOpen({ enabled: false, held: 0 }), false, "switched off hides the entry");
  assert.equal(personalShopOpen({ enabled: false, held: "227.00" }), true, "a held purchase can still be cancelled");
  assert.equal(personalShopOpen({ enabled: null, held: null }), false);
  assert.equal(personalShopOpen(undefined), false, "unknown until the server answers");
});

test("a server without the personal-order functions reads as unavailable in Arabic", () => {
  assert.equal(personalMissing({ code: "PGRST202", status: 404 }), true);
  assert.equal(personalMissing({ status: 404 }), true);
  assert.equal(personalMissing({ code: "P0001", status: 400 }), false);
  assert.equal(personalMissing(null), false);
  assert.match(personalUnavailable, /غير متاح حالياً/);
});
