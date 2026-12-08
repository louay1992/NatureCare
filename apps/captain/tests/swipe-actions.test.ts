import { test } from "node:test";
import assert from "node:assert/strict";
import { swipeOffset, swipeRelease, swipeRules } from "../../../packages/naturecare-ui/src/swipeActions.ts";

// Right to left: a finger moving left is a negative dx and reveals the action on the left edge ("forward"); moving
// right reveals the action on the right edge ("back").

test("the card follows the finger up to the reveal and resists past it", () => {
  assert.equal(swipeOffset(-40, 360, { forward: true, back: true }), -40);
  assert.equal(swipeOffset(40, 360, { forward: true, back: true }), 40);
  const far = swipeOffset(-400, 360, { forward: true, back: true });
  assert.ok(far > -(360 * swipeRules.max + swipeRules.stretch) && far < -360 * swipeRules.max, "past the end it gives less and less");
});

test("a side without an action barely moves", () => {
  assert.ok(Math.abs(swipeOffset(120, 360, { forward: true, back: false })) <= swipeRules.deadStretch);
  assert.ok(Math.abs(swipeOffset(-120, 360, { forward: false, back: true })) <= swipeRules.deadStretch);
});

test("letting go past the threshold, or flinging, commits; anything else returns home", () => {
  const sides = { forward: true, back: true };
  assert.equal(swipeRelease(-150, 0, 360, sides), "forward");
  assert.equal(swipeRelease(150, 0, 360, sides), "back");
  assert.equal(swipeRelease(-60, 0, 360, sides), null);
  assert.equal(swipeRelease(-70, -1.2, 360, sides), "forward", "a fast fling commits from a shorter pull");
  assert.equal(swipeRelease(-70, 1.2, 360, sides), null, "a fling back the other way cancels");
  assert.equal(swipeRelease(150, 0, 360, { forward: true, back: false }), null, "no action on that side");
});
