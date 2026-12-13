// «حسابي» names its period with the right Arabic count, in Latin digits like the rest of the supervisor app
// (the other session at d2d2a6c: the 7-day period read «أرباحي من الفريق — 7 يوماً»).
import assert from "node:assert/strict";
import test from "node:test";
import { earningsHeading } from "../src/live/supervisor/accountReads.ts";

test("the earnings heading counts its days in correct Arabic for every period", () => {
  assert.equal(earningsHeading(7), "أرباحي من الفريق — 7 أيام");
  assert.equal(earningsHeading(30), "أرباحي من الفريق — 30 يوماً");
  assert.equal(earningsHeading(90), "أرباحي من الفريق — 90 يوماً");
});
