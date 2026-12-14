import assert from "node:assert/strict";
import test from "node:test";
import { challengeGroups, phaseLabel, readChallenge, readChallengesPage } from "../src/live/goals/challenge.ts";
import { canJoin, teamPreview } from "../src/live/goals/teamPreview.ts";

const now = Date.parse("2026-12-13T10:00:00Z");
const live = {
  id: "c1", title: "نتقدّم معاً", team: "فريق الشام", team_id: "t1", mine: true, target: 20,
  state: "open", phase: "joining", members: [{ name: "ليلى" }], prize: 450000, percent: 30, total: 6,
  join_closes_at: "2026-12-15T10:00:00Z", starts_at: "2026-12-12T10:00:00Z", ends_at: "2026-12-20T10:00:00Z",
};
const sponsor = readChallengesPage({ enabled: true, role: "sponsor", challenges: [live,
  { ...live, id: "c2", team: "فريق حلب", team_id: "t2", mine: false },
  { ...live, id: "c3", state: "draft" }, { ...live, id: "c4", state: "settled" },
] });

test("the supervisor gallery separates open challenges, her drafts and the archive, and identifies an inherited prize", () => {
  const { live, drafts, past } = challengeGroups(sponsor);
  assert.deepEqual([live, drafts, past].map(group => group.map(c => c.id)), [["c1", "c2"], ["c3"], ["c4"]]);
  const [ours, inherited] = live.map(c => teamPreview(sponsor, c, now, false));
  assert.equal(ours.context, "فريق الشام · مسوّقة واحدة انضمت");
  assert.equal(inherited.context, "فريق حلب · من المشرفة السابقة");
  assert.equal(inherited.state, phaseLabel(live[1], now), "no closed-joining warning for the sponsor");
  assert.match(inherited.reward!, /450,000/);
  assert.equal(canJoin({ ...live[0], can_join: true }), false);
});

test("a marketer, including a team deputy, sees her own contribution and only joins while eligible", () => {
  const current = readChallenge({ ...live, mine: false, can_join: true });
  const member = readChallengesPage({ enabled: true, role: "member", my_team_id: "t1", challenges: [current] });
  assert.equal(canJoin(current), true);
  assert.equal(canJoin({ ...current, can_join: false }), false);
  assert.equal(canJoin({ ...current, phase: "running" }), false);
  assert.equal(teamPreview(member, current, now, false).context, undefined);
  const joined = readChallenge({ ...current, joined: true, my: { contribution: 3 } });
  assert.equal(canJoin(joined), false);
  assert.equal(teamPreview(member, joined, now, false).context, "مساهمتكِ 3 طلبات");
});

test("hidden sales, prizes and spoken descriptions do not leak through the gallery, and order counts remain visible", () => {
  const sales = readChallenge({ ...live, title: "جائزة 450,000 ل.س", metric: "sales_value", target: 2400000, total: 720000 });
  const hidden = teamPreview(sponsor, sales, now, true);
  assert.equal(hidden.meter, undefined);
  assert.equal(hidden.progressDetail, undefined);
  assert.doesNotMatch(JSON.stringify(hidden), /450,000|2,400,000|720,000|1,680,000/);
  assert.match(hidden.progressLabel!, /••••/);
  assert.equal(teamPreview(sponsor, sales, now, false).meter?.current, 720000);
  assert.equal(teamPreview(sponsor, readChallenge(live), now, true).meter?.current, 6);
});
