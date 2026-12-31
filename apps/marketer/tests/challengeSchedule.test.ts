import test from "node:test";
import assert from "node:assert/strict";
import { challengeDraftProblem, challengePayload, draftOf, newChallengeDraft, readChallenge } from "../src/live/goals/challenge.ts";
import {
  appointment, chooseAppointment, clockText, damascusDayOf, damascusInstant, damascusMoment, hoursOn, hourWindow,
  scheduleProblem,
} from "../src/live/goals/challengeSchedule.ts";

const now = Date.parse("2026-12-30T10:15:00Z");
const base = { ...newChallengeDraft(now, "t1"), title: "هدف", target: "3", prize: "20000" };
const policy = { max_days: 31, max_prize: null };
const body = (d: typeof base) => challengeDraftProblem(d, now, policy);

test("Damascus 12-hour labels distinguish both 12s and retain UTC dates across the year", () => {
  assert.equal(clockText(0), "12:00 منتصف الليل");
  assert.equal(clockText(12), "12:00 ظهراً");
  assert.equal(clockText(13), "1:00 بعد الظهر");
  assert.equal(clockText(23), "11:00 ليلاً");
  assert.equal(clockText(0, 30), "12:30 صباحاً");
  assert.equal(damascusInstant("2027-01-01", 0), "2026-12-31T21:00:00.000Z");
  assert.equal(damascusMoment(damascusInstant("2027-01-01", 12)), "الجمعة 1 كانون الثاني · 12:00 ظهراً");
  for (let h = 0; h < 24; h++) {
    assert.equal(damascusDayOf(damascusInstant("2027-01-01", h)), "2027-01-01");
    assert.ok(clockText(h).startsWith(String(h % 12 || 12) + ":"));
  }
});

test("December 31 cannot end on December 26 or accept an expired December 28 close, even before submit", () => {
  assert.equal(base.startDay, "2026-12-31");
  assert.equal(chooseAppointment(base, "end", "2026-12-26", 18, now, 31), null);
  assert.equal(chooseAppointment(base, "join", "2026-12-28", 18, now, 31), null);
  assert.equal(chooseAppointment(base, "start", "2026-12-28", 18, now, 31), null);
  assert.equal(chooseAppointment(base, "start", "2026-12-30", 13, now, 31), null);
  assert.ok(chooseAppointment(base, "start", "2026-12-30", 14, now, 31));
  assert.deepEqual(hoursOn("2026-12-26", hourWindow(base, "end", now, 31)!), []);
  assert.equal(body({ ...base, endDay: "2026-12-26", joinDay: "2026-12-28" }), "موعد إغلاق الانضمام يجب أن يكون في المستقبل");
});

test("invalid calendar days and fabricated hours are never rolled over into other moments", () => {
  for (const date of ["", "2026-11-31", "2027-02-29", "2026-12-32", "x"]) assert.equal(damascusInstant(date, 18), "");
  for (const hour of [NaN, Infinity, -1, 24, 5.5]) assert.equal(damascusInstant(base.startDay, hour), "");
  assert.equal(body({ ...base, endHour: 24 }), "اختاري المواعيد الثلاثة");
  assert.notEqual(damascusInstant("2028-02-29", 18), "");
});

test("same-day closing is strictly later. An odd run floors the selectable midpoint without extending registration", () => {
  const endHours = hourWindow(base, "end", now, 31)!;
  assert.deepEqual(hoursOn(base.startDay, endHours), [19, 20, 21, 22, 23]);
  assert.equal(chooseAppointment(base, "end", base.startDay, 18, now, 31), null);
  const next = chooseAppointment(base, "end", base.startDay, 21, now, 31)!;
  assert.deepEqual([next.joinDay, next.joinHour], [base.startDay, 19]);
  assert.equal(chooseAppointment(next, "join", base.startDay, 20, now, 31), null);
  assert.ok(chooseAppointment(next, "join", base.startDay, 19, now, 31));
  assert.ok(chooseAppointment(next, "join", base.startDay, 17, now, 31), "advance registration");
  assert.equal(base.endDay, "2027-01-07", "a preview never mutates the draft");
});

test("moving the start moves the complete window, and shorter policy limits shape the initial draft", () => {
  for (const maxDays of [1, 2, 3, 5, 7, 31, 92]) {
    const d = newChallengeDraft(now, "t1", maxDays);
    assert.equal(scheduleProblem(d, now, maxDays), null);
    const range = hourWindow(d, "end", now, maxDays)!;
    assert.equal(range.last, Date.parse(appointment(d, "start")) + maxDays * 86400000);
    assert.equal(chooseAppointment(d, "end", damascusDayOf(new Date(range.last).toISOString()), 19, now, maxDays), null);
  }
  const moved = chooseAppointment(base, "start", "2027-02-27", 0, now, 31)!;
  assert.deepEqual([moved.startDay, moved.joinDay, moved.endDay], ["2027-02-27", "2027-03-02", "2027-03-06"]);
  assert.deepEqual([moved.startHour, moved.joinHour, moved.endHour], [0, 0, 0]);
  assert.equal(scheduleProblem(moved, now, 31), null);
});

test("expired drafts are flagged and only repaired by a confirmed choice. A changed server hour invalidates the stale selection", () => {
  const later = Date.parse(appointment(base, "start"));
  assert.match(scheduleProblem(base, later, 31)!, /مضى موعد بداية/);
  assert.equal(hourWindow(base, "join", later, 31), null);
  assert.equal(hourWindow(base, "end", later, 31), null);
  assert.equal(chooseAppointment(base, "start", base.startDay, base.startHour, later, 31), null);
  const repaired = chooseAppointment(base, "start", "2027-01-01", 13, later, 31)!;
  assert.equal(scheduleProblem(repaired, later, 31), null);
  assert.equal(base.startDay, "2026-12-31");
});

test("unrelated edits to legacy drafts never round the three instants down", () => {
  const times = { starts_at: "2027-01-01T04:30:00.000Z", join_closes_at: "2027-01-01T05:10:00.000Z", ends_at: "2027-01-01T09:59:18.000Z" };
  const draft = draftOf(readChallenge({ ...times, state: "draft" }));
  const payload = challengePayload({ ...draft, title: "اسم جديد" });
  assert.deepEqual([payload.starts_at, payload.join_closes_at, payload.ends_at], [times.starts_at, times.join_closes_at, times.ends_at]);
});

test("shortening a legacy draft with minutes keeps a valid closing time available", () => {
  const start = "2026-12-30T10:45:00Z";
  const draft = draftOf(readChallenge({ state: "draft", starts_at: start, join_closes_at: "2026-12-30T11:00:00Z", ends_at: "2026-12-30T12:00:00Z" }));
  assert.equal(hoursOn(draft.startDay, hourWindow(draft, "end", now, 31)!)[0], 15);
  assert.equal(chooseAppointment(draft, "end", draft.startDay, 14, now, 31), null);
  const early = { ...draft, joinHour: 13, joinRest: 45 * 60000 };
  assert.equal(hoursOn(early.startDay, hourWindow(early, "end", now, 31)!)[0], 14);
  assert.ok(chooseAppointment(early, "end", early.startDay, 14, now, 31));
});

test("every offered hour near each boundary can actually be committed, including year and leap-day changes", () => {
  const hour = 3600000;
  for (const iso of ["2026-12-30T20:59Z", "2027-01-31T21:00Z", "2028-02-28T20:59Z", "2028-02-29T21:00Z"]) {
    const clock = Date.parse(iso);
    for (const limit of [1, 2, 7, 31, 92]) {
      const draft = newChallengeDraft(clock, "t1", limit);
      for (const slot of ["start", "join", "end"] as const) {
        const range = hourWindow(draft, slot, clock, limit)!;
        for (const at of [range.first - hour, range.first, range.last, range.last + hour]) {
          const day = damascusDayOf(new Date(at).toISOString());
          const offered = hoursOn(day, range);
          for (let h = 0; h < 24; h++) {
            const instant = Date.parse(day + "T00:00:00+03:00") + h * hour;
            const valid = instant >= range.first && instant <= range.last;
            assert.equal(offered.includes(h), valid);
            const next = chooseAppointment(draft, slot, day, h, clock, limit);
            if (!valid) assert.equal(next, null);
            else {
              assert.ok(next);
              assert.equal(scheduleProblem(next, clock, limit), null);
              assert.equal(Date.parse(appointment(next, slot)), instant);
            }
          }
        }
      }
    }
  }
});
