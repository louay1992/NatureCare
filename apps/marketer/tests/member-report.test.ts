import { test } from "node:test";
import assert from "node:assert/strict";
import { goalView, reportDate, reportTime } from "../src/live/supervisor/memberReport.ts";

test("goal and delivery rates distinguish unavailable, empty, incomplete and exceeded targets", () => {
  assert.equal(goalView(0, 0), null);
  assert.equal(goalView(1, -2), null);
  assert.equal(goalView(-2, 1), null);
  assert.equal(goalView(NaN, 1), null);
  assert.equal(goalView(1, Infinity), null);
  assert.deepEqual(goalView(0, 10), { percent: "0%", share: 0, left: 10, reached: false });
  assert.equal(goalView(1, 2000)?.percent, "<0.1%");
  assert.equal(goalView(19, 20)?.percent, "95%");
  assert.equal(goalView(9999, 10000)?.percent, "99.9%");
  assert.equal(goalView(99999999999999, 100000000000000)?.percent, "99.9%");
  assert.deepEqual(goalView(20, 20), { percent: "100%", share: 1, left: 0, reached: true });
  assert.deepEqual(goalView(22, 20), { percent: "110%", share: 1, left: 0, reached: true });
});

test("timeline groups on Damascus midnight independent of viewer time zone", () => {
  const stamp = "2026-12-13T21:15:00Z";
  assert.equal(reportDate(stamp), reportDate("2026-12-14T12:00:00Z"));
  assert.notEqual(reportDate(stamp), reportDate("2026-12-13T20:59:59Z"));
  assert.equal(reportTime(stamp), "00:15");
});
