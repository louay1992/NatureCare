import assert from "node:assert/strict";
import test from "node:test";
import { fallOf, petalIn } from "../../../packages/naturecare-ui/src/leaf/falls.ts";

const flower = { x: 100, y: 80, width: 200, height: 200 };
test("a petal points away from the heart, and its leaf is as long as it is", () => {
  const right = petalIn(flower, [0.6, 0.45, 0.3, 0.1]);
  assert.equal(Math.round(right.angle), 0);
  assert.deepEqual([Math.round(right.x), Math.round(right.y)], [250, 180]);
  assert.ok(Math.abs(right.side * Math.SQRT2 - 60) < 0.01);
  assert.equal(Math.round(petalIn(flower, [0.45, 0.1, 0.1, 0.3]).angle), -90);
});
test("the leaf sets out from where it lies and lands as the petal", () => {
  const from = { x: 0, y: 0, width: 390, height: 360 }, to = petalIn(flower, [0.6, 0.45, 0.3, 0.1]), { leaf, petal, square } = fallOf(from, to), first = (t: { outputRange: readonly (number | string)[] }) => t.outputRange[0], last = (t: { outputRange: readonly (number | string)[] }) => t.outputRange.at(-1);
  assert.deepEqual([leaf.x, leaf.y, leaf.turn, leaf.wide, leaf.high, leaf.seen, square].map(first), [0, 0, "0.00deg", 1, 1, 0, 1]);
  assert.ok(Math.abs(Number(last(leaf.x)) - 55) < 0.01 && Number(last(leaf.y)) === 0);
  assert.ok(Math.abs(390 * Number(last(leaf.wide)) - to.side) < 0.01 && Math.abs(360 * Number(last(leaf.high)) - to.side) < 0.01);
  assert.equal(leaf.seen.outputRange[2], 1);
  assert.equal(last(leaf.seen), 0);
  assert.deepEqual([last(petal.size), last(petal.seen)], [1, 1]);
  assert.ok(Math.abs(Number(last(petal.x))) < 0.01 && Math.abs(Number(last(petal.y))) < 0.01 && Math.abs(parseFloat(String(last(petal.turn)))) < 0.01);
  for (const table of [leaf.turn, petal.turn]) for (const turn of table.outputRange) assert.ok(Math.abs(parseFloat(turn)) <= 110);
});
