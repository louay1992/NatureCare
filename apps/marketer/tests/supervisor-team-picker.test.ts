import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { describeTeam, matchingTeams, searchable } from "../src/live/supervisor/teamChoice.ts";

const teams = ["فريق دمشق", "فريق حلب", "فريق حمص", "فريق درعا", "فريق الشام", "فريق الأمل للعناية بالصحة والجمال والعطور والمستحضرات الطبيعية"]
  .map((name, i) => ({ id: String(i), name }));

test("team search uses the local allowed list, normalizes Arabic and returns original identities", () => {
  assert.equal(searchable(teams.slice(0, 5)), false);
  assert.equal(searchable(teams), true);
  assert.equal(matchingTeams(teams, "   "), teams);
  assert.deepEqual(matchingTeams(teams, " الأَمَـل "), [teams[5]]);
  assert.deepEqual(matchingTeams(teams, "الامل"), [teams[5]]);
  assert.deepEqual(matchingTeams(teams, "غير موجود"), []);
  assert.deepEqual(matchingTeams([teams[0], { ...teams[0], id: "another" }], "دمشق").map(t => t.id), ["0", "another"]);
});

test("primary, pending and active counts stay separate, with no invented membership counts for other contexts", () => {
  assert.equal(describeTeam({ ...teams[0], primary: true, active_members: 0, pending_members: 3, capacity: 50 }),
    "الأساسي · المفعّلات 0 من 50 · طلبات انضمام 3");
  assert.equal(describeTeam({ ...teams[1], detail: "مسوّقتان" }), "مسوّقتان");
  assert.equal(describeTeam(teams[2]), "");
});

test("all team switchers use the same accessible list without changing the owner of the selection", () => {
  const src = (file: string) => readFileSync(new URL("../src/live/" + file + ".tsx", import.meta.url), "utf8");
  for (const file of ["supervisor/SupervisorApp", "supervisor/EarningsScreen", "screens/PersonalShop"]) assert.match(src(file), /<TeamPicker /);
  for (const file of ["supervisor/MemberScreen", "goals/ChallengeEditor"]) assert.match(src(file), /<TeamChoices /);
  assert.match(src("supervisor/TeamPicker"), /accessibilityRole="radio"[\s\S]*checked: selected/);
  assert.match(src("supervisor/MemberScreen"), /onChange=\{loadCheck\}/);
  assert.match(src("screens/PersonalShop"), /<TeamPicker [\s\S]+?setQuote\(undefined\);\s+await refresh\(id\)/);
});
