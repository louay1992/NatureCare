import { test } from "node:test";
import assert from "node:assert/strict";
import { flagStep, remainingVisible, shakeTotal, shippingMotion } from "../src/ui/shippingMotionCore.ts";

test("shipping motion constants follow the spec (section 3)", () => {
  assert.equal(shippingMotion.saveDelay, 400);
  assert.equal(shippingMotion.saveMin, 600);
  assert.equal(shippingMotion.slowHint, 8000);
  assert.equal(shippingMotion.timeout, 20000);
  assert.equal(shippingMotion.closeAfterSuccess, 900);
  assert.deepEqual([...shippingMotion.shakeOffsets], [-6, 6, -4, 4, 0]);
  assert.equal(shippingMotion.shakeStep, 55);
  assert.equal(shakeTotal, 275);
  assert.ok(shippingMotion.stage.out < shippingMotion.stage.in, "exits are shorter than entrances");
  assert.ok(shippingMotion.press <= 120, "press feedback is at most 120ms");
  assert.ok(shippingMotion.success <= 480 && shippingMotion.journey <= 480, "direct responses stay within 480ms");
  assert.ok(shippingMotion.slowHint < shippingMotion.timeout);
});

test("delayed flag: shows after the delay, never for a request that ended sooner", () => {
  assert.deepEqual(flagStep(true, false, 0, 0, 400, 600), { kind: "wait-show", ms: 400 });
  assert.deepEqual(flagStep(true, true, 0, 0, 400, 600), { kind: "none" });
  assert.deepEqual(flagStep(false, false, 0, 100, 400, 600), { kind: "cancel" });
});

test("delayed flag: once visible it stays for the minimum time", () => {
  assert.equal(remainingVisible(1000, 1100, 600), 500);
  assert.equal(remainingVisible(1000, 1600, 600), 0);
  assert.equal(remainingVisible(1000, 5000, 600), 0);
  assert.deepEqual(flagStep(false, true, 1000, 1200, 400, 600), { kind: "wait-hide", ms: 400 });
  assert.deepEqual(flagStep(false, true, 1000, 2000, 400, 600), { kind: "wait-hide", ms: 0 });
  assert.deepEqual(flagStep(true, false, 0, 0, -5, 600), { kind: "wait-show", ms: 0 });
});
