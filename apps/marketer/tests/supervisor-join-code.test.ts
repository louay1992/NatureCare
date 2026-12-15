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
import { draftFor, joinCodeView, normalizeJoinCode, recordJoinCodeChange, recordJoinCodeUnsure, settleJoinCodes, shownJoinCode, type JoinCodeChanges, type TeamDraft } from "../src/live/supervisor/joinCode.ts";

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

test("a reply without a code leaves the save unresolved (not shared) until the next read", () => {
  assert.deepEqual(joinCodeView(A, recordJoinCodeChange({}, A.id, {}, read1)), { code: "111111", shareable: false });
  assert.deepEqual(joinCodeView(A, recordJoinCodeChange({}, A.id, null, read1)), { code: "111111", shareable: false });
  const same = recordJoinCodeChange({}, A.id, { join_code: "111111" }, read1);
  assert.equal(shownJoinCode(A, same), "111111");
});

// Round at 99709862: A's change committed but its reply was lost, B then took A's old code and B's refresh failed, so A
// showed and shared the code B owned. A save whose reply is lost is unresolved, and a code another team confirmed is
// not offered for sharing on any other team, until the session is read again.
test("a save whose reply was lost withholds sharing on that team until the next read", () => {
  let changes = recordJoinCodeUnsure({}, A.id, read1);
  assert.deepEqual(joinCodeView(A, settleJoinCodes(changes, read1)), { code: "111111", shareable: false });
  assert.deepEqual(joinCodeView(B, settleJoinCodes(changes, read1)), { code: "222222", shareable: true });
  // B takes A's old code and its refresh fails: A still shares nothing, B shares its confirmed code.
  changes = recordJoinCodeChange(changes, B.id, { join_code: "111111" }, read1);
  assert.deepEqual(joinCodeView(A, settleJoinCodes(changes, read1)), { code: "111111", shareable: false });
  assert.deepEqual(joinCodeView(B, settleJoinCodes(changes, read1)), { code: "111111", shareable: true });
  // The next read settles both, as the server has them.
  const read2 = [{ ...A, join_code: "333333" }, { ...B, join_code: "111111" }];
  changes = settleJoinCodes(changes, read2);
  assert.deepEqual(joinCodeView(read2[0], changes), { code: "333333", shareable: true });
  assert.deepEqual(joinCodeView(read2[1], changes), { code: "111111", shareable: true });
});

test("a code another team confirmed is never shared on a team the stale read still gives it to", () => {
  // B took 111111 and its refresh failed; the stale read still shows A (whose own save this screen never saw) and a third
  // team C on 111111. Neither offers it for sharing; B, which confirmed it, does.
  const C = { id: "team-c", join_code: "111111" };
  const changes = recordJoinCodeChange({}, B.id, { join_code: "111111" }, read1);
  assert.equal(joinCodeView(C, changes).shareable, false);
  assert.equal(joinCodeView(A, changes).shareable, false);
  assert.deepEqual(joinCodeView(B, changes), { code: "111111", shareable: true });
});

test("a failed read after a confirmed save keeps both teams right", () => {
  let changes = recordJoinCodeChange({}, A.id, { join_code: "333333" }, read1);
  changes = recordJoinCodeChange(changes, B.id, { join_code: "111111" }, read1);
  assert.deepEqual(joinCodeView(A, settleJoinCodes(changes, read1)), { code: "333333", shareable: true });
  assert.deepEqual(joinCodeView(B, settleJoinCodes(changes, read1)), { code: "111111", shareable: true });
});

test("a later confirmed save on the same team resolves a lost one", () => {
  let changes = recordJoinCodeUnsure({}, A.id, read1);
  changes = recordJoinCodeChange(changes, A.id, { join_code: "444444" }, read1);
  assert.deepEqual(joinCodeView(A, changes), { code: "444444", shareable: true });
});

// Round at b1da90a4: A saved 333333; elsewhere A got 111111 back; B then saved and confirmed 333333; both refreshes
// failed. A's older confirmation still showed and shared 333333, which B now owns (a registration with it went to B).
// A newer confirmation of a code makes any older one of the same code on another team unresolved until the next read.
test("a code confirmed by B later withdraws A's older confirmation of it, before and after a recheck", () => {
  let changes = recordJoinCodeChange({}, A.id, { join_code: "333333" }, read1);
  changes = recordJoinCodeChange(changes, B.id, { join_code: "333333" }, read1);
  assert.deepEqual(joinCodeView(A, settleJoinCodes(changes, read1)), { code: "111111", shareable: false });
  assert.deepEqual(joinCodeView(B, settleJoinCodes(changes, read1)), { code: "333333", shareable: true });
  // The recheck reads the session: A on 111111 (restored), B on 333333, both as the server has them.
  const read2 = [{ ...A, join_code: "111111" }, { ...B, join_code: "333333" }];
  changes = settleJoinCodes(changes, read2);
  assert.deepEqual(joinCodeView(read2[0], changes), { code: "111111", shareable: true });
  assert.deepEqual(joinCodeView(read2[1], changes), { code: "333333", shareable: true });
});

// Round at 3e03bde5: the lost reply was on B, the team taking A's released code (typed in Arabic digits). B stopped
// sharing, but A still showed and shared the code B may now own. A lost save keeps the normalised code it tried, and
// that code is withheld on every team until the session is read, also after a later edit on B.
test("the code is normalised as the server does (Arabic and Persian digits, spaces, marks, dashes, case)", () => {
  assert.equal(normalizeJoinCode("١١١ ١١١"), "111111");
  assert.equal(normalizeJoinCode("۱۲۳-۴۵۶"), "123456");
  assert.equal(normalizeJoinCode("\u200f12 34\u200e56"), "123456");
  assert.equal(normalizeJoinCode("ab12"), "AB12");
});

test("a lost save on the acquiring team withholds the code it tried on every team", () => {
  // A's code changed elsewhere; the stale read still gives A 111111. B tries 111111 (typed ١١١١١١) and loses the reply.
  let changes = recordJoinCodeUnsure({}, B.id, read1, "١١١١١١");
  assert.deepEqual(joinCodeView(A, settleJoinCodes(changes, read1)), { code: "111111", shareable: false });
  assert.deepEqual(joinCodeView(B, settleJoinCodes(changes, read1)), { code: "222222", shareable: false });
  // With an earlier confirmation on A of the same code (cached), A still shares nothing.
  changes = recordJoinCodeUnsure(recordJoinCodeChange({}, A.id, { join_code: "111111" }, read1), B.id, read1, "111111");
  assert.equal(joinCodeView(A, changes).shareable, false);
});

test("a later confirmed edit on B keeps the code its lost save tried withheld on A", () => {
  let changes = recordJoinCodeUnsure({}, B.id, read1, "111111");
  changes = recordJoinCodeChange(changes, B.id, { join_code: "555555" }, read1);
  assert.deepEqual(joinCodeView(B, changes), { code: "555555", shareable: true });
  assert.deepEqual(joinCodeView(A, changes), { code: "111111", shareable: false });
  // The next read settles both.
  const read2 = [{ ...A, join_code: "777777" }, { ...B, join_code: "555555" }];
  changes = settleJoinCodes(changes, read2);
  assert.deepEqual(joinCodeView(read2[0], changes), { code: "777777", shareable: true });
});

test("a lost save on the releasing team still withholds only that team", () => {
  const changes = recordJoinCodeUnsure({}, A.id, read1, "333333");
  assert.equal(joinCodeView(A, changes).shareable, false);
  assert.deepEqual(joinCodeView(B, changes), { code: "222222", shareable: true });
});

// Round at 3293eb2e: A's code changed elsewhere; B confirmed A's released code, then confirmed another one, with the
// session reads offline. B's second save overwrote the first, so A shared its obsolete code again (a dead invitation).
// Every code a team confirmed or tried since the read stays withheld on the other teams until the next read.
test("two confirmed saves on B keep the first code withheld on A until the next read", () => {
  let changes = recordJoinCodeChange({}, B.id, { join_code: "111111" }, read1);
  assert.equal(joinCodeView(A, changes).shareable, false);
  changes = recordJoinCodeChange(changes, B.id, { join_code: "555555" }, read1);
  assert.deepEqual(joinCodeView(B, changes), { code: "555555", shareable: true });
  assert.deepEqual(joinCodeView(A, changes), { code: "111111", shareable: false });
  const read2 = [{ ...A, join_code: "777777" }, { ...B, join_code: "555555" }];
  changes = settleJoinCodes(changes, read2);
  assert.deepEqual(joinCodeView(read2[0], changes), { code: "777777", shareable: true });
  assert.deepEqual(joinCodeView(read2[1], changes), { code: "555555", shareable: true });
});

test("a code withdrawn from A by B's newer confirmation stays withheld after A edits again", () => {
  let changes = recordJoinCodeChange({}, A.id, { join_code: "333333" }, read1);
  changes = recordJoinCodeChange(changes, B.id, { join_code: "333333" }, read1);
  changes = recordJoinCodeChange(changes, B.id, { join_code: "555555" }, read1);
  // B moved off 333333; whether anyone holds it now is unknown until the read: A shares nothing it cannot vouch for.
  assert.equal(joinCodeView(A, changes).shareable, false);
});
