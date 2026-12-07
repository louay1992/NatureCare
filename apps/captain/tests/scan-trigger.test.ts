import { test } from "node:test";
import assert from "node:assert/strict";
import { idleTrigger, pickNearest, placeInFrame, pressTrigger, readTrigger, releaseTrigger, triggerReading } from "../src/domain/scanTrigger.ts";

test("the camera reads nothing until the captain holds the scan button", () => {
  assert.equal(triggerReading(idleTrigger), false);
  assert.deepEqual(readTrigger(idleTrigger, "6291041500213"), idleTrigger, "a code seen without a press is ignored");
  assert.deepEqual(releaseTrigger(idleTrigger), { state: idleTrigger, code: null });
});

test("one press reads one code, and the product is checked when the finger lifts", () => {
  const held = pressTrigger(idleTrigger);
  assert.equal(triggerReading(held), true);
  const read = readTrigger(held, "6291041500213");
  assert.equal(read.code, "6291041500213");
  assert.equal(triggerReading(read), false, "the camera stops reading once a code is caught");
  assert.deepEqual(readTrigger(read, "4000000000001"), read, "a neighbouring pack seen afterwards does not replace it");
  assert.deepEqual(releaseTrigger(read), { state: idleTrigger, code: "6291041500213" });
});

test("releasing without a read checks nothing, and each press starts clean", () => {
  assert.deepEqual(releaseTrigger(pressTrigger(idleTrigger)), { state: idleTrigger, code: null });
  const again = pressTrigger(readTrigger(pressTrigger(idleTrigger), "6291041500213"));
  assert.equal(again.code, null, "a new press forgets the last code, so the same pack can be scanned twice on purpose");
  assert.equal(triggerReading(again), true);
});

test("blank reads are not codes", () => {
  const held = pressTrigger(idleTrigger);
  assert.deepEqual(readTrigger(held, "   "), held);
});

test("a code counts only when its middle sits inside the bright scan window", () => {
  const view = { width: 300, height: 200 };
  const at = (cx: number, cy: number) => ({ x: cx - 20, y: cy - 10, width: 40, height: 20 });
  assert.deepEqual(placeInFrame(at(150, 100), view), { inside: true, distance: 0 });
  assert.equal(placeInFrame(at(150, 30), view)?.inside, false, "above the window, under the dim edge");
  assert.equal(placeInFrame(at(10, 100), view)?.inside, false, "beside the window");
  assert.equal(placeInFrame(at(260, 140), view)?.inside, true, "inside, away from the middle");
  assert.equal(placeInFrame({ x: 0, y: 0, width: 0, height: 0 }, view), null, "an empty box says nothing about where the code is");
  assert.equal(placeInFrame(undefined, view), null);
  assert.equal(placeInFrame(at(150, 100), { width: 0, height: 0 }), null, "before the viewfinder is measured");
});

test("among the codes seen in one moment, the one nearest the middle wins and one outside never does", () => {
  const view = { width: 300, height: 200 };
  const at = (code: string, cx: number, cy: number) => ({ code, box: { x: cx - 20, y: cy - 10, width: 40, height: 20 } });
  assert.equal(pickNearest([at("side", 240, 120), at("middle", 155, 98)], view), "middle");
  assert.equal(pickNearest([at("outside", 150, 20), at("inside", 230, 130)], view), "inside");
  assert.equal(pickNearest([at("outside", 150, 20)], view), null);
  assert.equal(pickNearest([{ code: "unplaced" }, at("placed", 230, 130)], view), "placed", "a placed code beats one the camera could not place");
  assert.equal(pickNearest([{ code: "unplaced" }], view), "unplaced", "a camera that gives no box still reads");
  assert.equal(pickNearest([], view), null);
});
