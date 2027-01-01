import assert from "node:assert/strict";
import test from "node:test";
import { apart, between, gives, turns } from "../../../packages/naturecare-ui/src/leaf/pinch.ts";

test("drawn together the round becomes a statement, drawn apart the statement opens", () => {
  assert.equal(turns(0.95, false), false);
  assert.equal(turns(0.8, false), true);
  assert.equal(turns(1.4, false), false, "it is open already");
  assert.equal(turns(1.2, true), true);
  assert.equal(turns(0.5, true), false, "it is gathered already");
  assert.equal(turns(0.8, false, true), false, "without motion it wants a clear gesture");
  assert.equal(turns(0.7, false, true), true);
});
test("the page gives under the fingers, a little, and hardly where there is nothing", () => {
  assert.equal(gives(1, false), 1);
  assert.ok(gives(0.9, false) < 0.98 && gives(0.2, false) >= 0.95);
  assert.ok(gives(1.1, true) > 1.02 && gives(3, true) <= 1.05);
  assert.ok(gives(1.5, false) > 1 && gives(1.5, false) < 1.012 && gives(9, false) < 1.02);
});
test("two fingers", () => {
  const two = [{ pageX: 10, pageY: 20 }, { pageX: 40, pageY: 60 }];
  assert.equal(apart(two), 50);
  assert.deepEqual(between(two), { x: 25, y: 40 });
});
