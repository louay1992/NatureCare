// NC355-18 on pull request #355: a code drafted on team A was checked and applied to team B after she switched teams,
// and with the session refresh delayed or failed the success banner showed while the visible code and its share still
// carried the code the server had just retired. Drafts and notes are scoped to the team they were typed on, and the
// code the server returns is shown and shared at once, until the session catches up or moves past it.
// Round at bdfa547b: one remembered change for all teams let B's save replace A's, so A showed and shared the code A
// had released and B then took (registration with it prepared a ticket for B); and a second save on A brought back A's
// original code. Confirmed codes are now kept per team, with every code each team retired since the session read it.
import assert from "node:assert/strict";
import test from "node:test";
import { draftFor, recordJoinCodeChange, settleJoinCodes, shownJoinCode, type JoinCodeChanges, type TeamDraft } from "../src/live/supervisor/joinCode.ts";

const A = { id: "team-a", join_code: "111111" };
const B = { id: "team-b", join_code: "222222" };

test("a draft typed on one team is empty on another and back when she returns", () => {
  const draft: TeamDraft = { team: A.id, value: "333333" };
  assert.equal(draftFor(draft, A.id), "333333");
  assert.equal(draftFor(draft, B.id), "");
  assert.equal(draftFor(undefined, A.id), "");
});

test("the returned code shows at once while the session still has the retired one (delayed or failed refresh)", () => {
  const changes = recordJoinCodeChange({}, A.id, A.join_code, { join_code: "333333", previous: "111111" });
  assert.equal(shownJoinCode(A, changes), "333333");
  // The refresh succeeds: the session and the change agree.
  assert.equal(shownJoinCode({ ...A, join_code: "333333" }, changes), "333333");
  // A later change elsewhere (the console) wins over the remembered one.
  assert.equal(shownJoinCode({ ...A, join_code: "777777" }, changes), "777777");
});

test("A's released code taken by B never shows or shares on A while the session is stale", () => {
  let changes: JoinCodeChanges = {};
  changes = recordJoinCodeChange(changes, A.id, "111111", { join_code: "333333", previous: "111111" });
  // B takes the code A released; the session (stale) still has A = 111111 and B = 222222.
  changes = recordJoinCodeChange(changes, B.id, "222222", { join_code: "111111", previous: "222222" });
  assert.equal(shownJoinCode(A, changes), "333333", "A shows its own new code, not the one B now holds");
  assert.equal(shownJoinCode(B, changes), "111111");
});

test("two saves in a row on A with a stale session show the latest, never A's original code", () => {
  let changes: JoinCodeChanges = {};
  changes = recordJoinCodeChange(changes, A.id, "111111", { join_code: "333333", previous: "111111" });
  changes = recordJoinCodeChange(changes, A.id, shownJoinCode(A, changes), { join_code: "444444", previous: "333333" });
  assert.equal(shownJoinCode(A, changes), "444444");
  // The session catches up only to the first save: still a retired code.
  assert.equal(shownJoinCode({ ...A, join_code: "333333" }, changes), "444444");
});

test("once a fresh read shows the confirmed code, the remembered change is dropped", () => {
  let changes = recordJoinCodeChange({}, A.id, "111111", { join_code: "333333", previous: "111111" });
  assert.equal(settleJoinCodes(changes, A), changes, "nothing to drop while the session is stale");
  changes = settleJoinCodes(changes, { ...A, join_code: "333333" });
  assert.deepEqual(changes, {});
  // A later change elsewhere back to the old code then shows as the server has it.
  assert.equal(shownJoinCode(A, changes), "111111");
});

test("the server's normalised code is used, and nothing is remembered without one", () => {
  const changes = recordJoinCodeChange({}, A.id, "111111", { join_code: "111111" });
  assert.equal(shownJoinCode(A, changes), "111111");
  assert.deepEqual(recordJoinCodeChange({}, A.id, "111111", {}), {});
  assert.deepEqual(recordJoinCodeChange({}, A.id, "111111", null), {});
});
