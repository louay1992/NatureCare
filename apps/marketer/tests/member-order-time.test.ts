import test from "node:test";
import assert from "node:assert/strict";
import { recentOrderTime } from "../src/live/supervisor/memberOrderTime.ts";

test("the directory and profile compare last order dates against midnight in Damascus", () => {
  const now = Date.parse("2026-12-14T21:05:00Z");
  assert.equal(recentOrderTime("2026-12-14T21:00:00Z", 1, now), "آخر طلب اليوم · 00:00");
  assert.equal(recentOrderTime("2026-12-14T20:59:00Z", 1, now), "آخر طلب أمس · 23:59");
  assert.equal(recentOrderTime("2026-12-10T18:35:00Z", 0, now), "آخر طلب 2026/12/10 · 21:35");
});

test("lack of history differs from an unavailable last-order time", () => {
  assert.equal(recentOrderTime(null), "لم تطلب بعد");
  assert.equal(recentOrderTime(null, 2), "تاريخ آخر طلب غير متاح");
  assert.equal(recentOrderTime("not a time"), "تاريخ آخر طلب غير متاح");
});
