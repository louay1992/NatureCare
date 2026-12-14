import assert from "node:assert/strict";
import test from "node:test";
import { teamChoice } from "../src/live/supervisor/teamChoice.ts";

const teams = ["فريق دمشق", "فريق حلب", "فريق حمص", "فريق درعا"].map(name => ({ name }));

test("the pinned header keeps its radio switch for two or three short Arabic names", () => {
  assert.equal(teamChoice([], 358, 1), "none");
  assert.equal(teamChoice(teams.slice(0, 1), 358, 1), "none");
  assert.equal(teamChoice(teams.slice(0, 2), 288, 1), "track");
  assert.equal(teamChoice(teams.slice(0, 3), 358, 1), "track");
});

test("the full name is read in a scrollable sheet when the track cannot hold every name", () => {
  const long = { name: "فريق دمشق وريفها للعناية بالصحة والجمال والعطور والمستحضرات الطبيعية" };
  assert.equal(teamChoice([long, teams[1]], 288, 1), "sheet");
  assert.equal(teamChoice([teams[0], long], 760, 1), "sheet");
  assert.equal(teamChoice(teams, 358, 1), "sheet");
  assert.equal(teamChoice(teams.slice(0, 2), 358, 1.5), "sheet");
  assert.equal(teamChoice([{ name: "فريق الياسمين" }, ...teams.slice(0, 2)], 288, 1), "sheet");
});
