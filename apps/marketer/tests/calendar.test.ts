import assert from "node:assert/strict";
import test from "node:test";
import { damascusDay, monthDays, moveMonth, parseDay, recentDays } from "../src/live/storefront/calendar.ts";

test("calendar rejects impossible dates and accepts leap day", () => {
  assert.equal(parseDay("2026-02-29"), null);
  assert.equal(parseDay("2026-13-01"), null);
  assert.equal(parseDay("2026-01-32"), null);
  assert.equal(parseDay("2026-2-01"), null);
  assert.ok(parseDay("2028-02-29"));
});
test("calendar weeks start Saturday and cover month boundaries", () => {
  const days = monthDays("2026-12");
  assert.equal(days.length, 42);
  assert.equal(parseDay(days[0].key)!.getUTCDay(), 6);
  assert.equal(new Set(days.map(day => day.key)).size, 42);
  assert.equal(days.filter(day => day.current).length, 31);
  assert.equal(monthDays("2028-02").filter(day => day.current).length, 29);
  assert.equal(moveMonth("2026-12", 1), "2027-01");
  assert.equal(moveMonth("2026-01", -1), "2025-12");
});
test("quick date periods use Damascus midnight and include today once", () => {
  const nearMidnight = new Date("2026-12-31T21:30:00Z");
  assert.equal(damascusDay(nearMidnight), "2027-01-01");
  assert.deepEqual(recentDays(1, nearMidnight), { from: "2027-01-01", until: "2027-01-01" });
  assert.deepEqual(recentDays(7, nearMidnight), { from: "2026-12-26", until: "2027-01-01" });
});
