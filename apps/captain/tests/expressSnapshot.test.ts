import { test } from "node:test";
import assert from "node:assert/strict";
import { checkExpressSnapshot } from "../src/domain/expressSnapshot.ts";

test("only complete express snapshots may replace the captain's current state", () => {
  const valid = { now: "2026-12-16T19:00:00Z", areas: [], jobs: [], shift: null, earned: 0 };
  assert.equal(checkExpressSnapshot(valid), valid);
  for (const bad of [null, [], {}, { ...valid, jobs: null }, { ...valid, areas: {} },
    { ...valid, now: "" }, { ...valid, shift: {} }, { ...valid, jobs: [null] },
    { ...valid, jobs: [{id:"x"}] }, { ...valid, areas: [null] }]) {
    assert.throws(() => checkExpressSnapshot(bad));
  }
});
