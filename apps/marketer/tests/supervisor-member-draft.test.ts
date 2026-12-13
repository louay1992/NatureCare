// Review round of PR #355 at 903a51d3 (NC355-87/88): a decision on her file is sent on what she saw when she opened it,
// and her refreshed file closes any form it no longer allows, so the normal actions come back.
import assert from "node:assert/strict";
import test from "node:test";
import { decisionTarget, modeAfterRefresh, modeAfterRefusal, moveSeen, openDecision, openMove, quoteOnFile, refusalNotice } from "../src/live/supervisor/memberDraft.ts";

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
  assert.deepEqual(modeAfterRefresh(openMove(file(), "k"), file({ status: "suspended" })).mode, { k: "view" });
  assert.deepEqual(modeAfterRefresh({ k: "view" }, file()), { mode: { k: "view" }, dropped: false });
});

test("NC355-91: a move keeps the team, appointment and revision she reviewed, and a newer file drops it", () => {
  const move = openMove(file({ deputy: null }), "k1");
  assert.deepEqual(moveSeen(move), { from: "tA", term: null, revision: 7 });
  assert.equal(move.key, "k1", "the move keeps its own key through retries");
  assert.notEqual(openMove(file({ deputy: null, revision: 9 }), "k2").key, move.key, "NC355-93: a move reviewed again gets its own key");
  assert.equal(modeAfterRefresh(move, file({ deputy: null })).mode, move, "nothing changed: the move stays open");
  assert.deepEqual(modeAfterRefresh(move, file({ team_id: "tB", deputy: { id: "dB", state: "pending", kind: "promote" }, revision: 8 })),
    { mode: { k: "view" }, dropped: true }, "moved to B and promoted there");
  assert.equal(modeAfterRefresh(move, file({ deputy: { id: "dA", state: "pending", kind: "promote" } })).dropped, true,
    "promoted on the same team since");
});

test("NC355-92: a refusal for a changed file closes the form so the next action starts on her refreshed file", () => {
  const stop = openDecision("stop", file());
  assert.deepEqual(modeAfterRefusal(stop, "تغيّر ملفها منذ فتحتِ القرار؛ حدّثي الملف وراجعيه ثم أعيدي القرار"), { k: "view" });
  assert.deepEqual(modeAfterRefusal(openMove(file(), "k"), "تغيّر ملفها منذ فتحتِ النقل؛ حدّثي الملف وراجعيه ثم أعيدي النقل"), { k: "view" });
  assert.deepEqual(modeAfterRefusal(stop, "انتقلت هذه المسوّقة إلى فريق آخر منذ المعاينة؛ حدّثي ملفها واعرضي المعاينة من جديد"), { k: "view" });
  assert.equal(modeAfterRefusal(stop, "اكتبي السبب"), stop, "any other refusal keeps what she typed");
  // Completion is said only once her file was read again (NC355-92 wording, review of 107d290b).
  const changed = "تغيّر ملفها منذ فتحتِ النقل؛ حدّثي الملف وراجعيه ثم أعيدي النقل";
  assert.equal(refusalNotice(changed, { loading: true, error: "" }), "تغيّر ملفها منذ فتحتِ النموذج، فأُغلق دون إرسال. جارٍ تحميله من جديد…");
  assert.equal(refusalNotice(changed, { loading: false, error: "" }),
    "تغيّر ملفها منذ فتحتِ النموذج، فأُغلق دون إرسال وأُعيد تحميله. راجعيه ثم ابدئي من جديد.");
  assert.equal(refusalNotice(changed, { loading: false, error: "تعذّر الاتصال" }), "تغيّر ملفها منذ فتحتِ النموذج، فأُغلق دون إرسال.",
    "a failed read never reads as reloaded");
  assert.equal(refusalNotice("الفريق الهدف مكتمل", { loading: false, error: "" }), "الفريق الهدف مكتمل");
});

test("NC355-94: a reward or voucher quote counts only for the file on screen", () => {
  const seen = { team: "tA", revision: 7 };
  assert.equal(quoteOnFile({ team_id: "tA", revision: 7 }, seen), true);
  assert.equal(quoteOnFile({ team_id: "tB", revision: 8 }, seen), false, "moved since the quote");
  assert.equal(quoteOnFile({ team_id: "tA", revision: 9 }, seen), false, "stopped and restarted since");
  assert.equal(quoteOnFile(undefined, seen), false, "no quote yet");
});
