import test from "node:test";
import assert from "node:assert/strict";
import { HELD, unseen } from "../src/domain/steady.ts";
import { LANDING_GRACE } from "../../../packages/naturecare-ui/src/readableFade.ts";

test("frames that come in time take nothing off the clock", () => {
  for (const gap of [8, 16, 33, 34]) assert.equal(unseen(1000, 1000 + gap, 0), 0);
});
test("after a wait the motion goes on by one frame from where it was seen last", () => {
  assert.equal(unseen(1000, 1100, 0), 84);
  assert.equal(unseen(1000, 1060, 50), 44);
});
test("a motion is never held back longer than its end can wait", () => {
  assert.equal(unseen(0, 900, 0), HELD);
  assert.equal(unseen(0, 900, HELD), 0);
  assert.ok(HELD < LANDING_GRACE, "or it would be put at its end before it arrives");
});
