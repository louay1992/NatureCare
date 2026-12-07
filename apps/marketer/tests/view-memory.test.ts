import assert from "node:assert/strict";
import test from "node:test";
import { productViewKey, restingOffset } from "../src/live/storefront/viewMemory.ts";

test("the offset kept for her return is never above the top: a bounce past it, or no number, is the top", () => {
  assert.equal(restingOffset(420.5), 420.5);
  assert.equal(restingOffset(0), 0);
  assert.equal(restingOffset(-36), 0);
  assert.equal(restingOffset(Number.NaN), 0);
  assert.equal(restingOffset(Number.POSITIVE_INFINITY), 0);
});

test("the last report before she leaves is the place she comes back to, whatever bounce came before it", () => {
  // The reports a list sends while she scrolls down, back past the top (iOS bounce) and down again, folded as Shell does.
  let kept = 0;
  for (const y of [120, 640, 200, -18, -4, 0, 90, 310]) kept = restingOffset(y);
  assert.equal(kept, 310);
  kept = 0;
  for (const y of [300, 40, -25]) kept = restingOffset(y);
  assert.equal(kept, 0);
});

test("each marketer has her own memory of a product page", () => {
  assert.equal(productViewKey("m1", "p9"), "m1:p9");
  assert.notEqual(productViewKey("m1", "p9"), productViewKey("m2", "p9"));
});
