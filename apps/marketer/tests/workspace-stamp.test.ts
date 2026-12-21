// Review of PR 2: a light sync that finds nothing new no longer rewrites the copy on the phone (8.5 MB), so the copy's own
// time can be much older than the last time the server confirmed it. Offline, «طلباتي» shows that time
// as the last update. A tiny stamp beside the copy says when the server last confirmed it unchanged; it counts only for
// the very copy it names, and only once that copy was written.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { catalogueStart, confirmedKey, confirmedStamp, keptAt, keptCursor, nextChangeDelay, nextChangeTimer, NEXT_CHANGE_REARM, NEXT_CHANGE_SPREAD } from "../src/live/workspaceSync.ts";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("the stamp names the copy it confirms, and only a written copy is stamped", () => {
  assert.equal(confirmedKey("u1"), "workspace-confirmed.u1");
  assert.deepEqual(confirmedStamp({ at: 1_000, written: true }, 61_000), { copy: 1_000, at: 61_000 });
  assert.equal(confirmedStamp({ at: 1_000, written: false }, 61_000), null, "a copy whose write failed (the web's limit) or is still on its way");
  assert.equal(confirmedStamp(undefined, 61_000), null, "nothing written this launch");
});

test("an offline launch shows when the server last confirmed the copy", () => {
  const kept = { at: 1_000 };
  assert.equal(keptAt(kept, { copy: 1_000, at: 900_000 }), 900_000);
  assert.equal(keptAt(kept, { copy: 2_000, at: 900_000 }), 1_000, "a stamp of another copy is ignored");
  assert.equal(keptAt(kept, { copy: 1_000, at: 500 }), 1_000, "never older than the copy itself");
  for (const bad of [null, undefined, 5, "x", {}, { copy: "1000", at: 9 }, { copy: 1_000, at: Number.NaN }, { copy: 1_000, at: "9" }])
    assert.equal(keptAt(kept, bad), 1_000, JSON.stringify(bad));
});

test("App stamps an unchanged sync, reads the stamp with the copy and forgets it with the account", () => {
  const app = read("live/App.tsx");
  const save = app.slice(app.indexOf("const save = ("), app.indexOf("if (!keepLocal) {", app.indexOf("const save = (")));
  const unchanged = save.slice(save.indexOf("if (unchangedWorkspace("));
  assert.match(unchanged, /^if \(unchangedWorkspace\(saved\?\.record, record\)\) \{\s*const stamp = confirmedStamp\(saved, Date\.now\(\), [^)]*\);\s*if \(stamp\) void vault\.set\(confirmedKey\(user\), stamp\)/);
  assert.match(save, /\.then\(\(\) => \{ entry\.written = true; \}\)/, "a copy counts as written once the vault took it");
  assert.match(app, /keptAt\(kept, stamp\)/, "the copy read on the phone carries the confirmed time");
  const logout = app.slice(app.indexOf("async function logout()"), app.indexOf("async function loginWithBiometric()"));
  assert.ok(logout.includes("vault.remove(confirmedKey(current))"));
});

// Phase B of the change-only catalogue sync (catalogue-delta spec §10.2, §10.3): the cursor of her catalogue lives in the
// copy, and an unchanged sync (which writes no copy) moves it in the stamp, which names that very copy.
test("the stamp carries the cursor of an unchanged sync; the copy's cursor otherwise", () => {
  assert.deepEqual(confirmedStamp({ at: 1_000, written: true }, 61_000, "c1.b"), { copy: 1_000, at: 61_000, cursor: "c1.b" });
  assert.deepEqual(confirmedStamp({ at: 1_000, written: true }, 61_000, null), { copy: 1_000, at: 61_000 });
  const kept = { at: 1_000, catalogue: { cursor: "c1.a" } };
  assert.equal(keptCursor(kept, { copy: 1_000, at: 900_000, cursor: "c1.b" }), "c1.b");
  assert.equal(keptCursor(kept, { copy: 2_000, at: 900_000, cursor: "c1.b" }), "c1.a", "a stamp of another copy is ignored");
  assert.equal(keptCursor(kept, { copy: 1_000, at: 900_000 }), "c1.a");
  assert.equal(keptCursor({ at: 1_000 }, null), null, "a copy of an earlier version has none: a complete set follows");
  for (const bad of [{ copy: 1_000, at: 2_000, cursor: 5 }, "x", 0]) assert.equal(keptCursor(kept, bad), "c1.a", JSON.stringify(bad));
});

test("the foreground timer at next_change_at waits a random 0–5 minutes after it, never past a day", () => {
  const now = Date.UTC(2026, 11, 20, 10);
  const at = (ms: number) => new Date(now + ms).toISOString();
  assert.equal(NEXT_CHANGE_SPREAD, 300_000);
  assert.equal(nextChangeDelay(at(60_000), now, () => 0), 60_000);
  assert.equal(nextChangeDelay(at(60_000), now, () => 0.5), 60_000 + 150_000);
  assert.equal(nextChangeDelay(at(-60_000), now, () => 0.5), 150_000, "already past: within the spread");
  assert.equal(nextChangeDelay(at(25 * 3_600_000), now, () => 0), null, "more than a day away: the safety cycle comes first");
  assert.equal(nextChangeDelay(null, now, () => 0), null);
  assert.equal(nextChangeDelay("not a time", now, () => 0), null);
});

test("a relaunch starts the sync from the kept copy's cursor even when the copy is not shown (the supervisor's web too)", () => {
  const products = [{ id: "a", name: "أ", category_id: "c", description: "", price: 1, max_profit: 1, max_order_qty: null, media: [] }];
  const catalog = { categories: [], provinces: [], areas: [], products };
  const kept = { at: 1, supervisorSale: true, snapshot: { catalog }, cursor: "c1.k", catalogue: { cursor: "c1.old", labels: null, nextChangeAt: "2026-12-22T00:00:00Z" } };
  const start = catalogueStart({ held: null, onScreen: undefined, kept, supervisorSale: true });
  assert.equal(start.cursor, "c1.k", "the copy's cursor (its stamp's), so the server answers only what changed");
  assert.equal(start.catalog, catalog);
  assert.equal(start.nextChangeAt, "2026-12-22T00:00:00Z");
  assert.equal(catalogueStart({ held: null, onScreen: undefined, kept, supervisorSale: false }).cursor, null, "another storefront's copy");
  assert.equal(catalogueStart({ held: null, onScreen: catalog, kept: null, supervisorSale: true }).cursor, null);
  const app = read("live/App.tsx");
  const sync = app.slice(app.indexOf("const syncCatalog = async"), app.indexOf("const usableCache ="));
  assert.match(sync, /await getCache\(\)/, "the copy (shown or not) is read before the first sync");
  assert.match(sync, /catalogueStart\(/);
});

test("the next_change_at timer re-arms: a far boundary is looked at again within a day, a fired one again after a minute", () => {
  const now = Date.UTC(2026, 11, 20, 10);
  const at = (ms: number) => new Date(now + ms).toISOString();
  assert.deepEqual(nextChangeTimer(at(30 * 3_600_000), now, null, () => 0), { delay: 6 * 3_600_000, sync: false }, "more than a day away: a timer that only looks again");
  assert.deepEqual(nextChangeTimer(at(60_000), now, null, () => 0), { delay: 60_000, sync: true });
  // Fired already for this boundary and the sync answered the same one (the phone's clock ahead, or a load in flight
  // that the boundary's sync joined): asked again, not before NEXT_CHANGE_REARM.
  assert.deepEqual(nextChangeTimer(at(-1_000), now, at(-1_000), () => 0), { delay: NEXT_CHANGE_REARM, sync: true });
  assert.equal(nextChangeTimer(null, now, null, () => 0), null);
  const app = read("live/App.tsx");
  const effect = app.slice(app.indexOf("nextChangeTimer("), app.indexOf("nextChangeTimer(") + 900);
  assert.match(effect, /setChangeTick/, "every fire re-runs the effect, even when the sync answers the same boundary");
});

test("a boundary weeks away never overflows setTimeout: the look-again timer waits at most a day", () => {
  const now = Date.UTC(2026, 11, 20, 10);
  const day = 24 * 3_600_000;
  // 40 days away: when − now − 1 day is 3,369,600,000 ms, past 2^31−1, which a browser's setTimeout fires at once.
  const far = nextChangeTimer(new Date(now + 40 * day).toISOString(), now, null, () => 0);
  assert.deepEqual(far, { delay: day, sync: false });
  assert.ok(far!.delay <= 2 ** 31 - 1);
  assert.deepEqual(nextChangeTimer(new Date(now + 30 * 3_600_000).toISOString(), now, null, () => 0), { delay: 6 * 3_600_000, sync: false });
});

test("the next_change_at timer plans on the server's clock: a phone ahead of the server does not sync every minute", () => {
  const server0 = Date.UTC(2026, 11, 21, 9);
  const offset = -2 * 3_600_000; // the phone runs two hours ahead (the last sync's server_time)
  const phone = server0 - offset;
  const at = new Date(server0 + 3_600_000).toISOString();
  // On the phone's own clock the boundary is past: a sync now, then again every NEXT_CHANGE_REARM while the server
  // still answers it. On the server's clock it is an hour away.
  assert.deepEqual(nextChangeTimer(at, phone + offset, null, () => 0), { delay: 3_600_000, sync: true });
  const app = read("live/App.tsx");
  assert.match(app, /nextChangeTimer\(nextChangeAt, Date\.now\(\) \+ clockOffset\.current,/, "the App plans with the last answer's offset");
  const sync = app.slice(app.indexOf("const syncCatalog = async"), app.indexOf("const usableCache ="));
  assert.match(sync, /clockOffset\.current = out\.clockOffset/, "each sync's answer sets the offset");
});

test("a wide event's wait asks the catalogue again after the hint, in the foreground only, and stops at sign-out", () => {
  const app = read("live/App.tsx");
  const sync = app.slice(app.indexOf("const syncCatalog = async"), app.indexOf("const usableCache ="));
  assert.match(sync, /out\.mode === "wait" \? waitRetry\(/, "a wait outcome plans the next try (bounded), any other clears it");
  const effect = app.slice(app.indexOf("if (!waitPlan) return;") - 200, app.indexOf("if (!waitPlan) return;") + 1200);
  assert.match(effect, /AppState\.currentState === "active"/, "armed only in the foreground");
  assert.match(effect, /clearTimeout/, "the background stops the timer");
  assert.match(effect, /reload\(\{ background: true, light: true, catalogue: true \}\)/);
  const signOut = app.slice(app.indexOf("catalogueSync.current = null;\n        setNextChangeAt(null);"), app.indexOf("catalogueSync.current = null;\n        setNextChangeAt(null);") + 200);
  assert.match(signOut, /setWaitPlan\(null\)/, "another account or a sign-out drops the pending try");
});
