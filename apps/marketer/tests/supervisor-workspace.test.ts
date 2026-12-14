import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountReads } from "../src/live/supervisor/accountReads.ts";
const read = (file: string) => readFileSync(new URL("../src/live/" + file + ".tsx", import.meta.url), "utf8");

test("management reads only the visible section, and does not request money when changing a code", () => {
  for (const active of [true, false]) for (const section of ["settings", "finance", "notices"] as const) {
    const reads = accountReads({ team: "A", period: 7, refreshKey: 3, active, section });
    const enabled = Object.entries(reads).filter(([, r]) => r.enabled).map(([k]) => k);
    assert.deepEqual(enabled, !active || section === "settings" ? [] : section === "finance" ? ["earnings", "vouchers"] : ["notices"]);
    assert.equal(reads.earnings.key, "A:7");
    assert.equal(reads.vouchers.key, "A");
  }
});

test("the shop owns the supervisor theme, even after returning from the embedded leader screen", () => {
  assert.match(read("Shell"), /<ThemeProvider value=\{active\}>[\s\S]*?<Workspace/);
  const team = read("supervisor/SupervisorApp");
  assert.match(team, /<KitTheme>[\s\S]*?backgroundColor: palette.ivory[\s\S]*?<TeamWorkspace/);
  assert.doesNotMatch(team, /<ThemeProvider|defaultAppearance/);
  assert.match(read("goals/LeaderHome"), /if \(embedded\) return;[\s\S]*?chrome\(page,[\s\S]*?useLeaderChrome\(seller\)/);
});
