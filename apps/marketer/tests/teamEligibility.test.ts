import test from "node:test";
import assert from "node:assert/strict";
import { eligibilityIssue, fetchEligibility, readEligibility } from "../src/live/goals/teamEligibility.ts";
import { readChallengeCheck, sharingLines } from "../src/live/goals/challenge.ts";

test("the supervisor sees only the available count and names in her selected team, keeping distinct members with the same name", () => {
  const result = readEligibility({ eligible: 2, blocked: [" رنا ", "رنا"], private: { otherTeam: "فريق آخر" } });
  assert.deepEqual(result, { eligible: 2, blocked: ["رنا", "رنا"] });
  assert.equal(eligibilityIssue({ eligibility: result }), null);
});

test("no available marketers prevents publication with or without active participants", () => {
  for (const blocked of [[], ["رنا", "مريم"]]) {
    const eligibility = readEligibility({ eligible: 0, blocked });
    assert.ok(eligibility);
    assert.match(eligibilityIssue({ eligibility })!, /لا توجد مسوّقة/);
  }
});

test("malformed counts or lists never count as a successful review. Older checks omit the key entirely", () => {
  assert.equal(eligibilityIssue(readChallengeCheck({ can_publish: true })), null);
  for (const raw of [null, [], {}, false, { eligible: 1 }, { eligible: 2, blocked: null },
    ...[NaN, Infinity, -1, 0.5, "1", true].map((eligible) => ({ eligible, blocked: [] })),
    ...[null, 1, {}, " "].map((name) => ({ eligible: 1, blocked: [name] }))]) {
    const eligibility = readEligibility(raw);
    assert.equal(eligibility, undefined);
    assert.match(eligibilityIssue(readChallengeCheck({ can_publish: true, eligibility: raw }))!, /أعيدي الفحص/);
  }
});

test("the review uses the server's eligible group for its equal-share example", () => {
  const check = readChallengeCheck({
    eligibility: { eligible: 3, blocked: ["مريم"] },
    sharing: { marketers: 3, if_equal: 10000, if_one: 30000 },
    can_publish: true,
  });
  assert.equal(eligibilityIssue(check), null);
  assert.equal(check.eligibility?.eligible, check.sharing.marketers);
  assert.ok(sharingLines(check.sharing).some((line) => /3 مسوّقات.*10,000/.test(line)));
});

test("switching teams forgets a late response from the previous team even if the transport ignores cancellation", async () => {
  const previous = new AbortController();
  let deliver!: (value: unknown) => void;
  const late = fetchEligibility(async (_name, _args, signal) => {
    assert.equal(signal, previous.signal);
    return new Promise((resolve) => { deliver = resolve; });
  }, "old", previous.signal);
  previous.abort();
  const next = new AbortController();
  const fresh = await fetchEligibility(async (name, args, signal) => {
    assert.equal(name, "team_challenge_eligibility");
    assert.deepEqual(args, { p_team_id: "new" });
    assert.equal(signal, next.signal);
    return { eligible: 1, blocked: ["مريم"] };
  }, "new", next.signal);
  deliver({ eligible: 0, blocked: ["رنا"] });
  assert.equal(await late, undefined);
  assert.deepEqual(fresh, { eligible: 1, blocked: ["مريم"] });
});

test("a failed eligibility read can be retried without caching member names", async () => {
  const { signal } = new AbortController();
  await assert.rejects(fetchEligibility(async () => { throw Error("offline"); }, "team", signal));
  const result = await fetchEligibility(async () => ({ eligible: 3, blocked: [] }), "team", signal);
  assert.deepEqual(result, { eligible: 3, blocked: [] });
});
