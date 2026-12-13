// NC355-18 on pull request #355: a code drafted on team A was checked and applied to team B after she switched teams,
// and with the session refresh delayed or failed the success banner showed while the visible code and its share still
// carried the code the server had just retired. Drafts and notes are scoped to the team they were typed on, and the
// code the server returns is shown and shared at once, until the session catches up or moves past it.
import assert from "node:assert/strict";
import test from "node:test";
import { draftFor, joinCodeChange, shownJoinCode, type TeamDraft } from "../src/live/supervisor/joinCode.ts";

const A = { id: "team-a", join_code: "ROSE1" };
const B = { id: "team-b", join_code: "LILY2" };

test("a draft typed on one team is empty on another and back when she returns", () => {
  const draft: TeamDraft = { team: A.id, value: "NEW9" };
  assert.equal(draftFor(draft, A.id), "NEW9");
  assert.equal(draftFor(draft, B.id), "");
  assert.equal(draftFor(undefined, A.id), "");
});

test("the returned code shows at once while the session still has the retired one (delayed or failed refresh)", () => {
  const change = joinCodeChange(A.id, A.join_code, { join_code: "NEW9", previous: "ROSE1" });
  assert.equal(shownJoinCode(A, change), "NEW9");
  // The refresh succeeds: the session and the change agree.
  assert.equal(shownJoinCode({ ...A, join_code: "NEW9" }, change), "NEW9");
  // A later change elsewhere (the console) wins over the remembered one.
  assert.equal(shownJoinCode({ ...A, join_code: "ADMIN7" }, change), "ADMIN7");
});

test("a change made on one team never shows on another", () => {
  const change = joinCodeChange(A.id, A.join_code, { join_code: "NEW9", previous: "ROSE1" });
  assert.equal(shownJoinCode(B, change), "LILY2");
  assert.equal(shownJoinCode(B, undefined), "LILY2");
});

test("the server's normalised code is used, and the code she saw stands in when the server sends no previous", () => {
  const change = joinCodeChange(A.id, "ROSE1", { join_code: "ROSE1" });
  assert.deepEqual(change, { team: A.id, code: "ROSE1", previous: "ROSE1" });
  assert.equal(joinCodeChange(A.id, "ROSE1", {}), undefined);
  assert.equal(joinCodeChange(A.id, "ROSE1", null), undefined);
});
