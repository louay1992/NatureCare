// Review round of PR #355 (NC355-83/84/60/62): a deputy decision is bound to what she reviewed, and what the screen says
// after it matches the term the server returned; the preview's figures read as estimates, never as money received.
import assert from "node:assert/strict";
import test from "node:test";
import { supervisorClient } from "../src/live/supervisor/client.ts";
import { confirmDecision } from "../src/live/supervisor/memberActions.ts";
import { deputyConfirmBlock, deputyOutcome, removalOutcome } from "../src/live/supervisor/deputyDecision.ts";
import { deputyEstimateLines } from "../src/live/supervisor/ratePreview.ts";
import type { DeputyTerm } from "../src/live/supervisor/data";

function recording() {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const client = supervisorClient(async <T,>(name: string, args?: Record<string, unknown>) => {
    calls.push({ name, args: args ?? {} });
    return { status: "ok" } as T;
  });
  return { client, calls };
}

const at = (iso: string) => `[${iso}]`;
const term = (over: Partial<DeputyTerm> = {}): DeputyTerm => ({
  id: "d1", team_id: "tA", team: "فريق النور", member_id: "m1", name: "لينا", kind: "promote", rate: 20,
  effective_at: "2026-12-14T10:00:00Z", created_at: "2026-12-13T10:00:00Z", state: "pending", ...over,
});

test("NC355-83/60: the promotion carries the previewed team and the removal the term she saw", async () => {
  const { client, calls } = recording();
  await client.deputyPromote("k1", "m1", 20, "tA");
  await confirmDecision(client, "removeDeputy", { id: "m1", team_id: "tA", deputy: { id: "d1" } }, "");
  assert.deepEqual(calls, [
    { name: "supervisor_deputy_promote", args: { p_key: "k1", p_member: "m1", p_rate: 20, p_team: "tA" } },
    { name: "supervisor_deputy_remove", args: { p_team: "tA", p_reason: null, p_term: "d1" } },
  ]);
  await assert.rejects(confirmDecision(client, "removeDeputy", { id: "m1", team_id: "tA", deputy: null }, ""), /حدّثي/);
  assert.equal(calls.length, 2, "no removal without the term she saw");
});

test("NC355-83: a preview of another team or another deputy cannot be confirmed; a new preview is asked for", () => {
  const member = { id: "m1", team_id: "tB" };
  assert.match(deputyConfirmBlock({ team_id: "tA", member_id: "m1" }, member), /انتقلت إلى فريق آخر منذ المعاينة/);
  assert.equal(deputyConfirmBlock({ team_id: "tB", member_id: "m1" }, member), "");
  assert.match(deputyConfirmBlock({ team_id: "tB", member_id: "m2" }, member), /المعاينة/);
  assert.equal(deputyConfirmBlock(undefined, member), "", "no preview yet: the slide waits for it anyway");
});

test("NC355-84: success is announced only for a waiting or active term on the reviewed team, at the server's time", () => {
  const reviewed = { team_id: "tA", member_id: "m1" };
  assert.deepEqual(deputyOutcome("promote", term(), reviewed, at), { ok: true, message: "حُفظت الترقية؛ تسري [2026-12-14T10:00:00Z]." });
  assert.deepEqual(deputyOutcome("rate", term({ kind: "rate", rate: 30 }), reviewed, at),
    { ok: true, message: "حُفظت النسبة 30%؛ تسري [2026-12-14T10:00:00Z]." });
  const moved = deputyOutcome("promote", term({ state: "cancelled", close_reason: "transferred", cancelled_at: "2026-12-13T11:00:00Z" }), reviewed, at);
  assert.equal(moved.ok, false);
  assert.match(moved.message, /لم تعد الترقية سارية: أُلغيت بنقلها من فريق النور/);
  assert.doesNotMatch(moved.message, /حُفظت/);
  const elsewhere = deputyOutcome("promote", term({ team_id: "tB" }), reviewed, at);
  assert.equal(elsewhere.ok, false);
  assert.match(elsewhere.message, /حدّثي الملف/);
  assert.equal(deputyOutcome("rate", term({ kind: "rate", member_id: "m2" }), reviewed, at).ok, false, "another deputy's term");
});

test("NC355-60 (rate): the rate change carries the term in force its preview was made on", async () => {
  const { client, calls } = recording();
  await client.deputyRate("k2", "tA", 30, "d1");
  assert.deepEqual(calls, [{ name: "supervisor_deputy_rate", args: { p_key: "k2", p_team: "tA", p_rate: 30, p_term: "d1" } }]);
});

test("NC355-86: the end of a post is announced only when her post no longer earns", () => {
  const state = (current: Partial<DeputyTerm> | null, pending: Partial<DeputyTerm> | null = null) =>
    ({ team_id: "tA", team: "فريق النور", current: current && term(current), pending: pending && term(pending), history: [] });
  assert.deepEqual(removalOutcome(state(null), "m1"), { ok: true, message: "انتهت النيابة." });
  assert.deepEqual(removalOutcome(state(null, { member_id: "m2" }), "m1"), { ok: true, message: "انتهت النيابة." },
    "a replacement appointed since is not her post");
  const still = removalOutcome(state({ member_id: "m1", state: "active" }), "m1");
  assert.equal(still.ok, false);
  assert.match(still.message, /ما زالت النيابة سارية/);
  assert.equal(removalOutcome(state(null, { member_id: "m1", kind: "promote" }), "m1").ok, false, "her own waiting promotion is a post too");
});

test("NC355-62: the preview's figures are estimates on the last 30 days, never money she received", () => {
  const rate = deputyEstimateLines({ rate: 30, current_rate: 20, last_30_days_share: 12, last_30_days_current_share: 8 });
  assert.deepEqual(rate.map((l) => l.label), ["بالنسبة الجديدة 30% كانت ستأخذ", "وبالنسبة الحالية 20% كانت ستأخذ"]);
  assert.deepEqual(rate.map((l) => l.value), [12, 8]);
  const promote = deputyEstimateLines({ rate: 20, last_30_days_share: 8 });
  assert.deepEqual(promote, [{ label: "بنسبة 20% كانت ستأخذ", value: 8 }]);
  for (const line of [...rate, ...promote]) assert.doesNotMatch(line.label, /(^|\s)أخذت/);
});
