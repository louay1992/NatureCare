import { test } from "node:test";
import assert from "node:assert/strict";
import { idleTrigger, pressTrigger, readTrigger, releaseTrigger, triggerReading } from "../src/domain/scanTrigger.ts";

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
