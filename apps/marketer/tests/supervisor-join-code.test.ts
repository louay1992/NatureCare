// NC355-18 on pull request #355: a code drafted on team A was checked and applied to team B after she switched teams,
// and with the session refresh delayed or failed the success banner showed while the visible code and its share still
// carried the code the server had just retired. Drafts and notes are scoped to the team they were typed on, and the
// code the server returns is shown and shared at once, until the session is read again after the save.
// Round at bdfa547b: one remembered change for all teams let B's save replace A's. Round at b4c33a32: only the team on
// screen settled, and a restored code counted as stale, so after a save on A finished while B was on screen, a change
// elsewhere that gave A its old code back and B the released one made A show and share B's code. Every save now
// remembers the session read it was made on (`basis`); the first read after it (the app reads the session again right
// after every save, and drops answers to reads started earlier) is authoritative for every team.
import assert from "node:assert/strict";
import test from "node:test";
import { draftFor, recordJoinCodeChange, settleJoinCodes, shownJoinCode, type JoinCodeChanges, type TeamDraft } from "../src/live/supervisor/joinCode.ts";

const read1 = [{ id: "team-a", join_code: "111111" }, { id: "team-b", join_code: "222222" }];
const [A, B] = read1;

test("a draft typed on one team is empty on another and back when she returns", () => {
  const draft: TeamDraft = { team: A.id, value: "333333" };
  assert.equal(draftFor(draft, A.id), "333333");
  assert.equal(draftFor(draft, B.id), "");
  assert.equal(draftFor(undefined, A.id), "");
});

test("the returned code shows at once while no read follows the save (delayed or failed refresh)", () => {
  const changes = settleJoinCodes(recordJoinCodeChange({}, A.id, { join_code: "333333" }, read1), read1);
  assert.equal(shownJoinCode(A, changes), "333333");
  assert.equal(shownJoinCode(B, changes), "222222");
});

test("the first read after the save is authoritative for every team, not only the one on screen", () => {
  // The save on A answers while B is on screen; the session is read again (A = 333333).
  let changes = recordJoinCodeChange({}, A.id, { join_code: "333333" }, read1);
  const read2 = [{ ...A, join_code: "333333" }, B];
  changes = settleJoinCodes(changes, read2);
  assert.deepEqual(changes, {});
  // Elsewhere A gets 111111 back and B takes 333333: the next read shows exactly that, on both teams.
  const read3 = [{ ...A, join_code: "111111" }, { ...B, join_code: "333333" }];
  assert.equal(shownJoinCode(read3[0], settleJoinCodes(changes, read3)), "111111");
  assert.equal(shownJoinCode(read3[1], settleJoinCodes(changes, read3)), "333333");
});

test("a restored code read after the save is shown as the server has it", () => {
  // No read showed A's new code: the first read after the save already has A back on 111111.
  let changes = recordJoinCodeChange({}, A.id, { join_code: "333333" }, read1);
  const read2 = [A, { ...B, join_code: "333333" }];
  changes = settleJoinCodes(changes, read2);
  assert.equal(shownJoinCode(read2[0], changes), "111111");
  assert.equal(shownJoinCode(read2[1], changes), "333333");
});

test("A's released code taken by B never shows on A while no read has followed", () => {
  let changes: JoinCodeChanges = {};
  changes = recordJoinCodeChange(changes, A.id, { join_code: "333333" }, read1);
  changes = recordJoinCodeChange(changes, B.id, { join_code: "111111" }, read1);
  assert.equal(shownJoinCode(A, settleJoinCodes(changes, read1)), "333333");
  assert.equal(shownJoinCode(B, settleJoinCodes(changes, read1)), "111111");
});

test("two saves in a row on A before a read show the latest", () => {
  let changes: JoinCodeChanges = {};
  changes = recordJoinCodeChange(changes, A.id, { join_code: "333333" }, read1);
  changes = recordJoinCodeChange(changes, A.id, { join_code: "444444" }, read1);
  assert.equal(shownJoinCode(A, settleJoinCodes(changes, read1)), "444444");
});

test("nothing is remembered without a code from the server", () => {
  assert.deepEqual(recordJoinCodeChange({}, A.id, {}, read1), {});
  assert.deepEqual(recordJoinCodeChange({}, A.id, null, read1), {});
  const same = recordJoinCodeChange({}, A.id, { join_code: "111111" }, read1);
  assert.equal(shownJoinCode(A, same), "111111");
});
