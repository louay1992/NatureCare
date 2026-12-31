import test from "node:test";
import assert from "node:assert/strict";
import { atChallengeTime, reviewSchedule, nextBoundary, calendarRows } from "../src/live/goals/challengeWindow.ts";
import { readChallenge, readChallengeCheck, switchFrom, joinedElsewhere, joinBlockedLine } from "../src/live/goals/challenge.ts";
import { canJoin } from "../src/live/goals/teamPreview.ts";

const t = Date.parse("2026-12-30T00:00:00Z");
const h = 3600000;
const at = (hours: number) => new Date(t + hours * h).toISOString();
const c = readChallenge({
  id: "row",
  state: "open",
  phase: "joining",
  can_join: true,
  can_leave: true,
  starts_at: at(1),
  join_closes_at: at(4),
  ends_at: at(7),
  terms: { version: 2 },
});
test("advance on boundaries without granting eligibility or inferring payouts", () => {
  assert.equal(nextBoundary([c], t + h - 320), t + h);
  assert.equal(canJoin(atChallengeTime(c, t + 4 * h - 1)), true);
  const closed = atChallengeTime(c, t + 4 * h);
  assert.equal(canJoin(closed), false);
  assert.equal(closed.can_leave, false);
  assert.equal(closed.phase, "running");
  assert.equal(atChallengeTime(c, t + 7 * h).phase, "closing");
  assert.equal(atChallengeTime(c, t + 7 * h).state, "open");
  assert.equal(atChallengeTime({ ...c, can_join: false }, t).can_join, false);
  assert.equal(atChallengeTime({ ...c, state: "reached", phase: "settling" }, t + 10 * h).phase, "settling");
});
test("chronological rows separate the three dates from settlement including early registration", () => {
  assert.deepEqual(
    calendarRows(c, t).rows.map((r) => r.key),
    ["start", "join", "end"],
  );
  const early = { ...c, join_closes_at: at(0.5) };
  assert.deepEqual(
    calendarRows(early, t).rows.map((r) => r.key),
    ["join", "start", "end"],
  );
  assert.equal(atChallengeTime(early, t + 0.5 * h).phase, "waiting");
  assert.equal(atChallengeTime(early, t + h).phase, "running");
  assert.equal(reviewSchedule(early, t, 31), null);
});
test("reject screenshot inversion, late publication and joining after midpoint", () => {
  assert.equal(reviewSchedule(c, t, 31), null);
  assert.ok(reviewSchedule(c, t + h, 31));
  assert.ok(reviewSchedule({ ...c, ends_at: at(-4), join_closes_at: at(-2) }, t, 31));
  assert.ok(reviewSchedule({ ...c, join_closes_at: at(4 + 1 / 60) }, t, 31));
  assert.ok(reviewSchedule({ ...c, ends_at: "" }, t, 31));
});

test("review revision remains opaque at sub-millisecond precision; invalid values never select legacy publish", () => {
  const revision = "2026-12-30T12:15:00.123456+00:00";
  assert.equal(readChallengeCheck({ revision }).revision, revision);
  assert.equal(readChallengeCheck({ revision: null }).revision, "");
  assert.equal(readChallengeCheck({}).revision, undefined);
});

test("live membership prevents joining again, but completed challenges do not", () => {
  const next = { ...c, id:"new", team_id:"C", can_join:true };
  for (const state of ["open","reached","failed","cancelled","settled","draft"] as const) {
    const current = { ...c, team_id:"B", joined:true, state };
    const page = { myTeamId:"C", switchEnabled:true, challenges:[current, next] };
    const blocked = state === "open" || state === "reached";
    assert.equal(joinedElsewhere(page, next), blocked);
    assert.equal(!!joinBlockedLine(page, next), blocked, "a stale invitation never overrides a live membership");
    assert.equal(joinedElsewhere(page, current), false);
    assert.equal(joinedElsewhere({ challenges: [{ ...current, joined:false }] }, next), false);
    assert.equal(switchFrom(page, next)?.id, state === "open" ? current.id : undefined);
  }
});
test("switches need both windows, the approved destination team and one atomic RPC", () => {
  const next = { ...c, id:"new", team_id:"C", can_join:false };
  const current = { ...c, team_id:"C", joined:true };
  const page = { myTeamId:"C", switchEnabled:true, challenges:[current, next] };
  assert.equal(switchFrom(page,next),current);
  assert.equal(switchFrom({...page,switchEnabled:false},next),undefined);
  assert.equal(switchFrom({...page,myTeamId:"Z"},next),undefined);
  assert.equal(switchFrom(page,{...next,mine:true}),undefined);
  assert.equal(switchFrom(page,atChallengeTime(next,t+4*h)),undefined);
  assert.equal(switchFrom({...page,challenges:[{...current,can_leave:false},next]},next),undefined);
  assert.equal(switchFrom({...page,challenges:[atChallengeTime(current,t+4*h),next]},next),undefined);
});
