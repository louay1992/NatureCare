import test from "node:test";
import assert from "node:assert/strict";
import { CORNER, OUTSIDE, STEPS, along, grown, inView, meets, openingAt, openingMoves, sameFigures } from "../../../packages/naturecare-ui/src/leaf/travel.ts";

const room = { width: 390, height: 844 }, from = { x: 318, y: 300, width: 58, height: 50 };

test("an order opens out of its number, wide before high, and ends as the whole page", () => {
  const start = openingAt(0, from, room), middle = openingAt(0.5, from, room), end = openingAt(1, from, room);
  assert.deepEqual(start, { left: 318, right: 376, top: 300, bottom: 350 });
  assert.deepEqual(end, { left: -OUTSIDE, right: 390 + OUTSIDE, top: -OUTSIDE, bottom: 844 + OUTSIDE });
  assert.ok(middle.left < 1 && middle.top > 100, "the line is uncovered before what is above and under it");
  let before = start;
  for (const p of STEPS.slice(1)) { const now = openingAt(p, from, room); assert.ok(now.left <= before.left && now.right >= before.right && now.top <= before.top && now.bottom >= before.bottom, "it only grows"); before = now; }
  assert.ok(OUTSIDE >= CORNER * (1 - Math.SQRT1_2), "no round corner is left in the corners of the page");
});

test("the two windows cut exactly the opening, and the page in them never moves", () => {
  const moves = openingMoves(from, room), w = room.width + OUTSIDE * 2, h = room.height + OUTSIDE * 2;
  STEPS.forEach((p, i) => {
    const o = openingAt(p, from, room), v = (k: "outer" | "inner" | "page", axis: "x" | "y") => moves[k][axis].outputRange[i], near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
    near(-OUTSIDE + v("outer", "x"), o.left); near(-OUTSIDE + v("outer", "y"), o.top);
    near(-OUTSIDE + v("outer", "x") + v("inner", "x") + w, o.right); near(-OUTSIDE + v("outer", "y") + v("inner", "y") + h, o.bottom);
    near(v("outer", "x") + v("inner", "x") + v("page", "x"), 0); near(v("outer", "y") + v("inner", "y") + v("page", "y"), 0);
  });
});

test("what stands still at the end of the way has no move left", () => {
  const moves = openingMoves(from, room);
  for (const k of ["outer", "inner", "page"] as const) for (const axis of ["x", "y"] as const) assert.ok(Math.abs(moves[k][axis].outputRange.at(-1)!) < 1e-9);
  assert.equal(along(-40, 0, grown).outputRange.at(-1), 0);
  assert.equal(along(-40, 0, grown).outputRange[0], -40);
});

test("a line that is cut by the head or the bar is not grown out of, and no amount turns into another", () => {
  const view = { top: 100, bottom: 700 };
  assert.equal(inView({ x: 300, y: 120, width: 58, height: 50 }, view), true);
  assert.equal(inView({ x: 300, y: 80, width: 58, height: 50 }, view), false);
  assert.equal(inView({ x: 300, y: 680, width: 58, height: 50 }, view), false);
  assert.equal(inView({ x: 0, y: 0, width: 0, height: 0 }, { top: 0, bottom: 700 }), false);
  assert.equal(inView(null, view), false);
  assert.equal(sameFigures("215,000", "215,000"), true);
  assert.equal(sameFigures("215,000", "205,000"), false);
  assert.equal(sameFigures("•••••", "•••••"), false);
});

test("a piece that walks from the leaf to the paper changes its ink where it meets the edge, which moves too", () => {
  const met = meets({ y: 200, edge: 560 }, { y: 530, edge: 420 });
  const y = 200 + (530 - 200) * met, edge = 560 + (420 - 560) * met;
  assert.ok(Math.abs(y - edge) < 0.01, "there both are in the same place");
  assert.equal(meets({ y: 530, edge: 420 }, { y: 200, edge: 560 }), 1 - met, "and on the way back in the same place");
  assert.equal(meets({ y: 500, edge: 420 }, { y: 600, edge: 420 }), 0.5, "what never meets it changes half way");
});
