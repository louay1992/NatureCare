// Coming back to the app (performance plan, PR 2): App.tsx reloaded the whole workspace (9.5 MB with the catalogue) on
// every return to the foreground, even after 5 s away. Now it syncs, lightly, only when she was away for at least 60 s
// or the last successful sync is a whole safety cycle (15 minutes) old.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { RESUME_MIN_AWAY, createResumeGate, resumeSyncDue } from "../src/live/workspaceSync.ts";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("5 s away gives no sync; 90 s away gives one light sync", () => {
  let now = 1_000_000;
  const gate = createResumeGate(() => now);
  const lastSync = now;
  // 5 s away right after a sync.
  gate.left();
  now += 5_000;
  assert.equal(gate.back(lastSync), false);
  // 90 s away.
  gate.left();
  now += 90_000;
  assert.equal(gate.back(lastSync), true);
  // Back twice without leaving (iOS inactive → active, a second listener): one sync at most.
  assert.equal(gate.back(now), false);
});

test("a short trip syncs only when the last successful sync is a whole safety cycle old", () => {
  // Owner, 19 December 2026: the safety cycle is 15 minutes (it was 60 s, and a return synced once the last sync was 60 s old).
  assert.equal(resumeSyncDue({ leftAt: 0, now: 5_000, lastSyncAt: 0 }), false);
  assert.equal(resumeSyncDue({ leftAt: 100_000, now: 105_000, lastSyncAt: 45_000 }), false, "a 60 s old sync is no reason any more");
  assert.equal(resumeSyncDue({ leftAt: 15 * 60_000, now: 15 * 60_000 + 5_000, lastSyncAt: 5_000 }), true);
  assert.equal(resumeSyncDue({ leftAt: 15 * 60_000, now: 15 * 60_000 + 5_000, lastSyncAt: 5_001 }), false);
  assert.equal(resumeSyncDue({ leftAt: 0, now: RESUME_MIN_AWAY, lastSyncAt: RESUME_MIN_AWAY }), true);
  assert.equal(resumeSyncDue({ leftAt: 0, now: 5_000, lastSyncAt: undefined }), true, "never synced: sync");
  assert.equal(resumeSyncDue({ leftAt: undefined, now: 5_000, lastSyncAt: 0 }), false, "never left: nothing to resume");
  // A clock moved back counts as stale rather than fresh.
  assert.equal(resumeSyncDue({ leftAt: 10_000, now: 5_000, lastSyncAt: 9_000 }), true);
});

test("App asks the gate before syncing on resume, and the resume sync is light", () => {
  const app = read("live/App.tsx");
  const resume = app.slice(app.indexOf('AppState.addEventListener("change", (st) => {'), app.indexOf("return () => {", app.indexOf('AppState.addEventListener("change", (st) => {')));
  assert.ok(resume.includes("resumeGate.back("), "the return asks the gate");
  assert.ok(resume.includes("resumeGate.left()"), "leaving is noted");
  assert.match(resume, /reload\(\{ background: true, light: true \}\)/);
  assert.ok(!/reload\(\{ background: true \}\)/.test(resume), "no full reload on every return");
});
