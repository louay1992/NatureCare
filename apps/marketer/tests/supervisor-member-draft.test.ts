// Review round of PR #355 at 903a51d3 (NC355-87/88): a decision on her file is sent on what she saw when she opened it,
// and her refreshed file closes any form it no longer allows, so the normal actions come back.
import assert from "node:assert/strict";
import test from "node:test";
import { decisionTarget, modeAfterRefresh, openDecision } from "../src/live/supervisor/memberDraft.ts";

const file = (over: Partial<{ team_id: string; status: string; deputy: { id: string; state: string; kind: string } | null; revision: number | null }> = {}) =>
  ({ team_id: "tA", status: "approved", deputy: { id: "dA", state: "active", kind: "promote" }, revision: 7, ...over });

test("NC355-87: the end of a post is sent on the team and appointment she saw when she opened it", () => {
  const draft = openDecision("removeDeputy", file());
  assert.deepEqual(decisionTarget(draft, "m1"), { id: "m1", team_id: "tA", deputy: { id: "dA" }, revision: 7 });
  const moved = file({ team_id: "tB", deputy: { id: "dB", state: "pending", kind: "promote" } });
  assert.deepEqual(modeAfterRefresh(draft, moved), { mode: { k: "view" }, dropped: true }, "moved and promoted in B: the draft is dropped");
  assert.deepEqual(modeAfterRefresh(draft, file({ deputy: { id: "dR", state: "pending", kind: "rate" } })).dropped, true,
    "another appointment or change on the same team: a new action is needed");
  assert.equal(modeAfterRefresh(draft, file()).mode, draft, "nothing changed: the same draft stays open");
  const stop = openDecision("stop", file({ deputy: null }));
  assert.equal(modeAfterRefresh(stop, file({ deputy: null, status: "suspended" })).dropped, true, "stopped elsewhere meanwhile");
});

test("NC355-89/90: a stop or restart is sent on the revision she saw, and a newer one drops the draft", () => {
  const restart = openDecision("restart", file({ status: "suspended", deputy: null, revision: 12 }));
  assert.deepEqual(decisionTarget(restart, "m1"), { id: "m1", team_id: "tA", deputy: null, revision: 12 });
  assert.equal(modeAfterRefresh(restart, file({ status: "suspended", deputy: null, revision: 12 })).mode, restart, "same stop: stays open");
  assert.deepEqual(modeAfterRefresh(restart, file({ status: "suspended", deputy: null, revision: 14 })), { mode: { k: "view" }, dropped: true },
    "restarted and stopped again elsewhere: same status, a newer stop, a new review");
  const none = openDecision("stop", file({ deputy: null, revision: null }));
  assert.deepEqual(decisionTarget(none, "m1").revision, null, "a file with no event yet is sent as none");
});

test("NC355-88: a form her refreshed file no longer allows closes, so the normal actions return", () => {
  assert.deepEqual(modeAfterRefresh({ k: "rate" }, file({ deputy: null })), { mode: { k: "view" }, dropped: false });
  assert.deepEqual(modeAfterRefresh({ k: "rate" }, file({ deputy: { id: "dR", state: "pending", kind: "rate" } })).mode, { k: "view" });
  assert.deepEqual(modeAfterRefresh({ k: "rate" }, file()).mode, { k: "rate" });
  assert.deepEqual(modeAfterRefresh({ k: "promote" }, file()).mode, { k: "view" }, "she became deputy meanwhile");
  assert.deepEqual(modeAfterRefresh({ k: "promote" }, file({ deputy: null })).mode, { k: "promote" });
  assert.deepEqual(modeAfterRefresh({ k: "move" }, file({ status: "suspended" })).mode, { k: "view" });
  assert.deepEqual(modeAfterRefresh({ k: "view" }, file()), { mode: { k: "view" }, dropped: false });
});
