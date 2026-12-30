import { test } from "node:test";
import assert from "node:assert/strict";
import { dayChips, dayOffset, monthOf, otherHalf, pickAt, sayTime, startPick, turnHour, turnMinute, windowSay } from "../src/domain/pick-time.ts";

const NOW = Date.parse("2026-12-30T13:20:00Z"); // Wednesday, 4:20 in the afternoon in Damascus

test("a time he chooses starts at the next whole hour, or at the time it already has", () => {
  assert.deepEqual(startPick(NOW), { day: 0, hour: 17, minute: 0 });
  assert.deepEqual(startPick(Date.parse("2026-12-30T20:40:00Z")), { day: 1, hour: 0, minute: 0 }, "the hour after 23 belongs to tomorrow");
  assert.deepEqual(startPick(NOW, "2027-01-02T06:07:00Z"), { day: 3, hour: 9, minute: 5 }, "to the nearest five minutes");
  assert.deepEqual(startPick(NOW, "2026-12-29T06:00:00Z"), { day: 0, hour: 9, minute: 0 }, "a day that has gone is not offered");
});

test("the moment is read in Damascus, whatever the phone's own zone", () => {
  assert.equal(pickAt({ day: 0, hour: 17, minute: 0 }, NOW).toISOString(), "2026-12-30T14:00:00.000Z");
  assert.equal(pickAt({ day: 2, hour: 0, minute: 30 }, NOW).toISOString(), "2026-12-31T21:30:00.000Z", "over the end of the year");
});

test("hours and minutes turn round without changing the day", () => {
  assert.deepEqual(turnHour({ day: 1, hour: 23, minute: 5 }, 1), { day: 1, hour: 0, minute: 5 });
  assert.deepEqual(turnHour({ day: 1, hour: 0, minute: 5 }, -1), { day: 1, hour: 23, minute: 5 });
  assert.deepEqual(turnMinute({ day: 0, hour: 4, minute: 55 }, 1), { day: 0, hour: 4, minute: 0 });
  assert.deepEqual(turnMinute({ day: 0, hour: 4, minute: 0 }, -1), { day: 0, hour: 4, minute: 55 });
  assert.deepEqual(otherHalf({ day: 0, hour: 4, minute: 0 }), { day: 0, hour: 16, minute: 0 });
  assert.deepEqual(otherHalf({ day: 0, hour: 12, minute: 0 }), { day: 0, hour: 0, minute: 0 });
});

test("days are named as he says them", () => {
  assert.deepEqual(dayChips(NOW, 4).map((d) => d.label), ["اليوم", "غداً", "الجمعة 1", "السبت 2"]);
  assert.equal(dayOffset("2027-01-05T22:00:00Z", NOW), 7, "after midnight in Damascus");
  assert.equal(sayTime(pickAt({ day: 0, hour: 16, minute: 45 }, NOW), NOW), "اليوم 4:45 م");
  assert.equal(sayTime(pickAt({ day: 1, hour: 9, minute: 0 }, NOW), NOW), "غداً 9:00 ص");
  assert.equal(sayTime(pickAt({ day: 3, hour: 9, minute: 0 }, NOW), NOW), "السبت 2/1 9:00 ص");
});

test("a delivery window says its day once", () => {
  assert.equal(windowSay(new Date("2026-12-31T06:00:00Z"), new Date("2026-12-31T09:00:00Z"), NOW), "غداً، من 9:00 ص إلى 12:00 م");
});

test("a month shows the days that can still be chosen", () => {
  const now = Date.parse("2026-12-10T09:00:00Z"), here = monthOf(now, 0, 60);
  assert.equal(here.title, "كانون الأول 2026");
  assert.equal(here.blanks, 3, "1 December 2026 is a Tuesday, in a week that begins on Saturday");
  assert.equal(here.days.length, 31);
  assert.deepEqual(here.days[8], { n: 9, day: -1, off: true });
  assert.deepEqual(here.days[9], { n: 10, day: 0, off: false });
  assert.equal(here.less, false);
  assert.equal(here.more, true);
  const last = monthOf(now, 2, 60);
  assert.equal(last.title, "شباط 2027");
  assert.deepEqual(last.days.filter((d) => !d.off).at(-1), { n: 8, day: 60, off: false });
  assert.equal(last.more, false);
});
