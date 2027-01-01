import assert from "node:assert/strict";
import test from "node:test";
import { AT_REST, goesBack, heldAt, holdOf, unheld } from "../src/domain/holdBack.ts";

const phone = { width: 390, onLeaf: false };
test("only a finger from an edge, or down from the leaf, takes the page back", () => {
  assert.equal(holdOf({ ...phone, at: 5, dx: 14, dy: 2 }), "right");
  assert.equal(holdOf({ ...phone, at: 386, dx: -14, dy: 2 }), "left");
  assert.equal(holdOf({ ...phone, at: 5, dx: -14, dy: 2 }), null, "out of the phone");
  assert.equal(holdOf({ ...phone, at: 5, dx: 14, dy: 14 }), null, "it may be a scroll");
  assert.equal(holdOf({ ...phone, at: 200, dx: 40, dy: 0 }), null, "in the middle a row is swiped");
  assert.equal(holdOf({ ...phone, at: 200, dx: 2, dy: 14 }), null, "on the paper, or scrolled: it scrolls");
  assert.equal(holdOf({ ...phone, at: 200, dx: 2, dy: 14, onLeaf: true }), "down");
  assert.equal(holdOf({ ...phone, at: 200, dx: 2, dy: 6, onLeaf: true }), null, "not before it has really moved");
});
test("the page gets smaller, and what he took hold of stays under the finger", () => {
  for (const [how, dx, dy] of [["down", 20, 240], ["right", 200, 30], ["left", -200, -12]] as const) {
    const from = { x: 120, y: 160 }, hold = heldAt(how, from, dx, dy);
    assert.ok(hold.s < 0.9 && hold.s > 0.58);
    assert.ok(Math.abs(hold.x + from.x * hold.s - (from.x + dx)) < 1e-9 && Math.abs(hold.y + from.y * hold.s - (from.y + dy)) < 1e-9);
    const box = { x: 30, y: 90, width: 100, height: 40 }, seen = { x: hold.x + 30 * hold.s, y: hold.y + 90 * hold.s, width: 100 * hold.s, height: 40 * hold.s }, real = unheld(seen, hold);
    for (const side of ["x", "y", "width", "height"] as const) assert.ok(Math.abs(real[side] - box[side]) < 1e-9);
  }
  assert.deepEqual(heldAt("down", { x: 9, y: 9 }, 30, -40), AT_REST, "pushed up past where he took it, it stands");
});
test("let go: far enough, or thrown, it goes back", () => {
  const way = { how: "down" as const, width: 390 };
  assert.equal(goesBack({ ...way, d: 160, speed: 0 }), true);
  assert.equal(goesBack({ ...way, d: 60, speed: 0 }), false);
  assert.equal(goesBack({ ...way, d: 60, speed: 1 }), true, "a throw");
  assert.equal(goesBack({ ...way, d: 20, speed: 3 }), false, "a slip of the finger");
  assert.equal(goesBack({ ...way, d: 200, speed: -1 }), false, "he brought it back");
  assert.equal(goesBack({ how: "left", width: 390, d: 150, speed: 0 }), false);
  assert.equal(goesBack({ how: "left", width: 390, d: 160, speed: 0 }), true);
});
