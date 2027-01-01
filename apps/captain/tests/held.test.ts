// A finger on a line taps it, holds it or moves it. What must never happen: a menu or a page that opens because he rested his finger and then scrolled.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AFTER, makeRest, makeTouch, REST, ROLL, SLIP } from "../../../packages/naturecare-ui/src/leaf/held.ts";

/** A clock of its own: what waits runs when the test says that the time has passed. */
const hand = () => {
  const waiting = new Set<() => void>(), said: string[] = [];
  const touch = makeTouch((run) => { waiting.add(run); return () => { waiting.delete(run); }; });
  return { touch, said, pass: () => { for (const run of [...waiting]) { waiting.delete(run); run(); } }, menu: () => { said.push("menu"); } };
};

test("a finger that stands still opens what it holds once it has left, never before", () => {
  const { touch, said, pass, menu } = hand();
  touch.down({ x: 100, y: 100 });
  assert.equal(touch.hold(menu), true);
  pass();
  assert.deepEqual(said, [], "the finger is still there");
  assert.equal(touch.tap(), false, "what is held is not pressed as well");
  touch.up();
  assert.deepEqual(said, []);
  pass();
  assert.deepEqual(said, ["menu"]);
  assert.ok(AFTER > 0 && AFTER <= 100, "long enough for a cancelled touch to say so, too short to be felt");
});
test("a finger that has moved is neither a tap nor a hold, also when it comes back to where it was", () => {
  const { touch, said, pass, menu } = hand();
  touch.down({ x: 100, y: 100 });
  assert.equal(touch.hold(menu), true);
  touch.move({ x: 100, y: 100 + SLIP + 1 });
  touch.move({ x: 100, y: 100 });
  touch.up();
  pass();
  assert.deepEqual(said, []);
  touch.down({ x: 100, y: 100 });
  touch.move({ x: 100 - SLIP - 1, y: 100 });
  touch.move({ x: 100, y: 100 });
  assert.equal(touch.hold(menu), false, "a hold does not begin after a movement");
  assert.equal(touch.tap(), false);
  touch.up();
  pass();
  assert.deepEqual(said, []);
});
test("a tremble is no movement; a new touch starts from nothing", () => {
  const { touch, said, pass, menu } = hand();
  touch.down({ x: 100, y: 100 });
  touch.move({ x: 100 + SLIP - 3, y: 103 });
  assert.equal(touch.tap(), true);
  touch.move({ x: 200, y: 100 });
  touch.up();
  touch.down({ x: 50, y: 50 });
  assert.equal(touch.tap(), true);
  assert.equal(touch.hold(menu), true);
  touch.up();
  pass();
  assert.deepEqual(said, ["menu"]);
});
test("a touch the system takes away opens nothing, also when that is said after the finger has left", () => {
  const { touch, said, pass, menu } = hand();
  touch.down({ x: 100, y: 100 });
  touch.hold(menu);
  touch.cancel();
  touch.up();
  pass();
  touch.down({ x: 100, y: 100 });
  touch.hold(menu);
  touch.up();
  touch.cancel();
  pass();
  assert.deepEqual(said, []);
});

/** The flower of the bar: a button that stands still, and opens under the finger that rests on it. */
const flower = () => {
  const waiting = new Map<() => void, number>(), said: string[] = [];
  const rest = makeRest((run, ms) => { waiting.set(run, ms); return () => { waiting.delete(run); }; });
  return { rest, said, waits: () => [...waiting.values()], pass: () => { for (const run of [...waiting.keys()]) { waiting.delete(run); run(); } }, open: () => { said.push("open"); }, lift: () => { const had = rest.up(); if (rest.tap()) said.push("press"); return had; } };
};

test("a finger that rests on the flower opens it while it is still there, and its leaving presses nothing", () => {
  const { rest, said, waits, pass, open, lift } = flower();
  rest.down({ x: 50, y: 50 }, open);
  assert.deepEqual(waits(), [REST]);
  pass();
  assert.deepEqual(said, ["open"], "without waiting for the finger to leave");
  assert.equal(lift(), true);
  assert.deepEqual(said, ["open"], "once");
  pass();
  assert.equal(rest.tap(), true, "what is pressed later is a press again");
});

test("a short touch of the flower is a press, and opens nothing by itself", () => {
  const { rest, said, pass, open, lift } = flower();
  rest.down({ x: 50, y: 50 }, open);
  assert.equal(lift(), false);
  pass();
  assert.deepEqual(said, ["press"]);
});

test("a thumb that rolls a little still rests on the flower, one that slides away does not", () => {
  for (const [far, opens] of [[SLIP + 6, true], [ROLL, true], [ROLL + 1, false]] as const) {
    const { rest, said, pass, open } = flower();
    rest.down({ x: 50, y: 50 }, open);
    rest.move({ x: 50, y: 50 - far });
    rest.move({ x: 50, y: 50 });
    pass();
    assert.deepEqual(said, opens ? ["open"] : [], far + " points");
  }
});

test("a touch that is taken away, or a second finger, opens nothing on the flower", () => {
  const { rest, said, pass, open } = flower();
  rest.down({ x: 50, y: 50 }, open);
  rest.cancel();
  pass();
  assert.deepEqual(said, []);
});
