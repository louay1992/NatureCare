import test from "node:test";
import assert from "node:assert/strict";
import { rewardProgress, quantityColumns } from "../src/design/interaction/values.ts";
import { markerProgress } from "../src/design/interaction/trajectory.ts";
import { stageIntent } from "../src/live/home/stageIntent.ts";
import { rowDisplacement } from "../src/live/plus/portal/rowFlow.ts";

test("reward geometry follows live points and disappears entirely for private or unavailable targets", () => {
  assert.equal(rewardProgress(320, 450, true)?.percent, 71);
  for (const have of [-10, 0, 320, 450, 900, NaN]) assert.equal(rewardProgress(have, 450, false), null);
  for (const want of [0, -1, Infinity, NaN]) assert.equal(rewardProgress(320, want, true), null);
  assert.equal(rewardProgress(NaN, 450, true), null);
  assert.equal(rewardProgress(480, 450, true)?.ratio, 1);
  assert.equal(rewardProgress(-1, 450, true)?.ratio, 0);
});
test("only changed places roll through a carry or undo", () => {
  assert.deepEqual(
    quantityColumns(9, 10).map((v) => v.changed),
    [true, true],
  );
  assert.deepEqual(
    quantityColumns(10, 9).map((v) => v.prev),
    ["0"],
  );
  assert.deepEqual(
    quantityColumns(111, 112).map((v) => v.changed),
    [false, false, true],
  );
  assert.deepEqual(
    quantityColumns(100, 100).map((v) => v.changed),
    [false, false, false],
  );
});
test("sales tab indicator lands without accumulated drift", () => {
  assert.equal(markerProgress(0), 0);
  assert.equal(markerProgress(1), 1);
  for (let i = 0; i <= 100; i++) assert.ok(markerProgress(i / 100) >= 0 && markerProgress(i / 100) < 1.009);
});
test("a tap, cancelled direction or short pull never turns a card", () => {
  for (const sign of [-1, 1]) {
    assert.equal(stageIntent(0.028 * sign, 0.028 * sign, 2 * sign, 320), 0);
    assert.equal(stageIntent(0.21 * sign, 0.21 * sign, 0, 320), 0);
    assert.equal(stageIntent(0.1 * sign, 0.1 * sign, -0.8 * sign, 320), 0);
    assert.equal(stageIntent(0.1 * sign, 0.1 * sign, 0.8 * sign, 320), sign);
    assert.equal(stageIntent(0.3 * sign, 0.3 * sign, 0, 390), sign);
  }
});
test("the row reverses and re-pins with no lag or hard edge clamp", () => {
  assert.equal(rowDisplacement(), 0);
  for (const base of [0, 112.5, 310]) {
    for (const scrollTop of [0, 53, 406.25, 310, 56, 0]) {
      const flow = { base, above: 60, below: 0, sc: { scrollTop } as HTMLElement };
      assert.equal(450 - base + rowDisplacement(flow), 450 - scrollTop);
    }
  }
});
