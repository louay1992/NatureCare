import { tasks, growthLabel } from "../src/live/supervisor/priorities.ts";
import type { InboxItem } from "../src/live/supervisor/data.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountReads } from "../src/live/supervisor/accountReads.ts";
const read = (file: string) => readFileSync(new URL("../src/live/" + file + ".tsx", import.meta.url), "utf8");

test("management reads only the visible section, and does not request money when changing a code", () => {
  for (const active of [true, false]) for (const section of ["settings", "finance"] as const) {
    const reads = accountReads({ team: "A", period: 7, refreshKey: 3, active, section });
    const enabled = Object.entries(reads).filter(([, r]) => r.enabled).map(([k]) => k);
    assert.deepEqual(enabled, !active || section === "settings" ? [] : ["earnings", "vouchers"]);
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

test("priorities in Damascus exclude tomorrow and distinguish decisions from reminders", () => {
  const now = Date.parse("2026-12-14T20:45:00Z");
  const order = (due_at: string) => ({ kind: "late_order", age_hours: 2, follow_up: { state: "waiting", due_at } } as InboxItem);
  const overdue = order("2026-12-14T20:00:00Z"), soon = order("2026-12-14T20:59:59Z"), tomorrow = order("2026-12-14T21:00:00Z");
  const applicant = { kind: "join_request", age_hours: 1 } as InboxItem;
  const rows = [tomorrow, soon, applicant, overdue];
  assert.deepEqual(tasks(rows, now, "all").rows, [overdue, applicant, soon, tomorrow]);
  assert.deepEqual(tasks(rows, now, "today").rows, [overdue, soon]);
  assert.deepEqual(tasks(rows, now, "decision").rows, [applicant]);
  assert.equal(tasks([tomorrow], now, "today").current, "all");
  assert.equal(rows[0], tomorrow);
  assert.doesNotMatch(growthLabel(300, 0), /%|Infinity/);
  assert.equal(growthLabel(0, 100), "انخفاض 100%");
});

test("choosing an overdue order changes only the first card and never promotes a future or stale reminder", () => {
  const now = Date.parse("2026-12-14T12:00:00Z");
  const task = (id: string, hour: number) => ({
    kind: "late_order", order_id: id, order_no: +id, age_hours: 5, name: "فريق",
    follow_up: { id, due_at: new Date(now + hour * 3600000).toISOString(), state: "waiting" },
  } as InboxItem);
  const a = task("1", -1), b = task("2", -2), next = task("3", 1);
  const items = [a, b, next];
  const view = tasks(items, now, "all", "2");
  assert.deepEqual(view.due, [a, b]);
  assert.deepEqual(view.rows, [b, a, next]);
  assert.deepEqual(tasks(items, now, "all", "3").rows, items);
  assert.deepEqual(tasks([a, next], now, "today", "2").rows, [a, next]);
});
