import assert from "node:assert/strict";
import test from "node:test";
import { decimal, validRule } from "../src/live/storefront/personalPricePlan.ts";

test("a rule kept on an older device is read as it was typed, or refused whole", () => {
  assert.equal(decimal("١٠٫٢٥"), 10.25);
  assert.ok(Number.isNaN(decimal("")));
  assert.ok(Number.isNaN(decimal("-3")));
  assert.equal(validRule({ kind: "bands", rates: [10] }), false);
  assert.equal(validRule({ kind: "bands", rates: [10, 9, 8, 7, 6, 5] }), true);
  assert.equal(validRule({ kind: "smart", plan: "balanced" }), true);
  assert.equal(validRule({ kind: "amount", value: 60.255 }), false);
});
