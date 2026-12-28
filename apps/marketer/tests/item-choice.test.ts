import test from "node:test";
import assert from "node:assert/strict";
import { itemRates, hasEdit, indexForX } from "../src/live/pricing/itemChoice.ts";

test("the four RTL stops include both edges, clamp a drag, and keep a manual zero distinct", () => {
  assert.deepEqual(
    [330, 280, 240, 200, 120, 40, -1].map((x) => indexForX(x, 320)),
    [0, 0, 1, 1, 2, 3, 3],
  );
  assert.equal(hasEdit(undefined, 0, undefined), false);
  assert.equal(hasEdit("zero", 0, undefined), true);
  assert.equal(hasEdit("zero", 0, [0, false, "4", 100, "zero"]), false);
  assert.equal(hasEdit("custom", 0, [0, false, "4", 100, "zero"]), true);
  assert.equal(hasEdit("1", 10, [10, false, "4", 100, "1"]), false);
  assert.equal(hasEdit("custom", 10, [10, false, "4", 100, "1"]), true);
  assert.equal(hasEdit("custom", null, [10, false, "4", 100, "custom"]), true);
});

test("use the live plans on the whole piece, include the upper bound, respect the limit and never fabricate a rate", () => {
  const book = {
    revision: 2,
    percent: ["بيع أسرع", "توازن", "ربح أعلى"].map((name, i) => ({ name, limits: [1000], values: [10 + i, 5 + i] })),
  };
  assert.deepEqual(itemRates(undefined, 1000, 500), []);
  const rates = itemRates(book, 1000, 115);
  assert.deepEqual(
    rates.map((x) => x.amount),
    [100, 110, 115],
  );
  assert.deepEqual(
    rates.map((x) => x.name),
    ["بيع سريع", "متوازن", "ربح أعلى"],
  );
  assert.deepEqual(
    rates.map((x) => x.capped),
    [false, false, true],
  );
  assert.deepEqual(
    itemRates(book, 2000, 200).map((x) => x.amount),
    [100, 120, 140],
  );
});

test("the fifth custom stop only participates while editing or dragging a manual amount", () => {
  assert.deepEqual([330, 288, 224, 160, 96, 32, -5].map(x => indexForX(x, 320, 5)), [0,0,1,2,3,4,4]);
  assert.equal(indexForX(32,320),3);
});
