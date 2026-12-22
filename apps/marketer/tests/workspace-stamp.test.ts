// Review of PR 2: a light sync that finds nothing new no longer rewrites the copy on the phone (8.5 MB), so the copy's own
// time can be much older than the last time the server confirmed it. Offline, «طلباتي» shows that time
// as the last update. A tiny stamp beside the copy says when the server last confirmed it unchanged; it counts only for
// the very copy it names, and only once that copy was written.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { boundaryFired, catalogueStart, confirmedKey, confirmedStamp, keptAt, keptCursor, nextChangeDelay, nextChangeTimer, NEXT_CHANGE_SPREAD } from "../src/live/workspaceSync.ts";
import { createCopyFollowUp } from "../src/live/workspaceLoad.ts";
import { failedWaitPlan, nextWaitPlan, WAIT, type SyncOutcome } from "../src/live/catalogueSync/sync.ts";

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
  assert.match(app, /\.then\(\(\) => \{ entry\.written = true; \}\)/, "a copy counts as written once the vault took it");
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

test("the next_change_at timer: a far boundary is looked at again within a day; a boundary fires once, never again", () => {
  const now = Date.UTC(2026, 11, 20, 10);
  const at = (ms: number) => new Date(now + ms).toISOString();
  assert.deepEqual(nextChangeTimer(at(30 * 3_600_000), now, null, () => 0), { delay: 6 * 3_600_000, sync: false }, "more than a day away: a timer that only looks again");
  assert.deepEqual(nextChangeTimer(at(60_000), now, null, () => 0), { delay: 60_000, sync: true });
  // Fired already for this boundary and the sync still answers the same one (a wait answer keeps it, a sync that keeps
  // failing, the phone's clock ahead): no timer at all. The next event or the 15-minute safety check asks instead
  // (owner, 19 December 2026: events plus one foreground safety check, no periodic sync).
  assert.equal(nextChangeTimer(at(-1_000), now, at(-1_000), () => 0), null);
  assert.equal(nextChangeTimer(at(-10 * 60_000), now + 3_600_000, at(-10 * 60_000), () => 0.5), null);
  assert.equal(nextChangeTimer(null, now, null, () => 0), null);
  const app = read("live/App.tsx");
  const effect = app.slice(app.indexOf("nextChangeTimer("), app.indexOf("nextChangeTimer(") + 1500);
  assert.doesNotMatch(effect, /\.finally\(\(\) => setChangeTick\(/, "a fire does not re-run the effect on its own");
  assert.match(effect, /workspaceRequests\.busy\(\)/, "a fire that joined a load already in flight is not counted: it is asked again once that load ends");
  assert.match(effect, /AppState\.addEventListener\("change"/, "a boundary that came due in the background fires on the return");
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
  // On the phone's own clock the boundary is past: a sync now, an hour before the change it waits for. On the server's
  // clock it is an hour away.
  assert.deepEqual(nextChangeTimer(at, phone + offset, null, () => 0), { delay: 3_600_000, sync: true });
  const app = read("live/App.tsx");
  assert.match(app, /nextChangeTimer\(nextChangeAt, Date\.now\(\) \+ clockOffset\.current,/, "the App plans with the last answer's offset");
  const sync = app.slice(app.indexOf("const syncCatalog = async"), app.indexOf("const usableCache ="));
  assert.match(sync, /clockOffset\.current = out\.clockOffset/, "each sync's answer sets the offset");
});

test("a wide event's wait asks the catalogue again after the hint, in the foreground only, and stops at sign-out", () => {
  // The timer itself (createWaitRetries: foreground only, a retry through the requests' `side`, never stalled after a
  // joined load) is driven in wait-retry.test.ts; here, App's wiring of it.
  const app = read("live/App.tsx");
  const sync = app.slice(app.indexOf("const syncCatalog = async"), app.indexOf("const usableCache ="));
  assert.match(sync, /waitPlan\.current = nextWaitPlan\(waitPlan\.current, out, retry, Math\.random, copied\);\s+waitRetries\.current\?\.plan\(waitPlan\.current \? waitPlan\.current\.delay : null\)/,
    "a wait outcome plans the next try (bounded), any other clears it");
  const effect = app.slice(app.indexOf("const waits = createWaitRetries({") - 200, app.indexOf("const waits = createWaitRetries({") + 1000);
  assert.match(effect, /active: \(\) => AppState\.currentState === "active"/, "armed only in the foreground");
  assert.match(effect, /if \(next === "active"\) waits\.resume\(\);\s+else waits\.pause\(\);/, "the background stops the timer, the return arms it");
  assert.match(effect, /requests: workspaceRequests/);
  assert.match(effect, /retry: \(signal\) => \(owner\.current \? loadWorkspace\(signal, \{ waitRetry: true \}\)/, "a retry is the catalogue sync alone, never a workspace reload");
  assert.match(effect, /waits\.stop\(\)/, "unmounted: no timer left");
  assert.doesNotMatch(effect, /reload\(/);
  assert.doesNotMatch(app, /useState<\{ delay: number; tries: number; waited: number \}/, "the plan is not React state: a retry that brings nothing re-renders nothing");
  const signOut = app.slice(app.indexOf("catalogueSync.current = null;\n        setNextChangeAt(null);"), app.indexOf("catalogueSync.current = null;\n        setNextChangeAt(null);") + 200);
  assert.match(signOut, /waitPlan\.current = null;\s+waitRetries\.current\?\.stop\(\)/, "another account or a sign-out drops the pending try");
});

test("a wait retry reads the catalogue sync alone: no session check, profile, orders, cursors or copy on the phone", () => {
  const app = read("live/App.tsx");
  const load = app.slice(app.indexOf("const loadWorkspace = useCallback("), app.indexOf("const reload = useCallback("));
  const start = load.indexOf("if (options?.waitRetry) {");
  assert.ok(start > 0, "the retry branch");
  const branch = load.slice(start, load.indexOf("\n    }\n", start));
  assert.ok(start < load.indexOf("await checkGate()"), "before the session check");
  assert.ok(start < load.indexOf("service.profile("), "before the profile");
  assert.ok(start < load.indexOf("if (downloadRef.current) { setDownloadProof(undefined)"), "and before the download path's reset");
  assert.match(branch, /await syncCatalog\(true, [^,]+, true\)/, "the light catalogue sync, as a retry");
  for (const other of [/service\./, /rpc\(/, /sessionCheck|checkGate/, /readWorkspace/, /syncCursors/, /save\(/, /getCache\(/, /orderPage|orders\(/])
    assert.doesNotMatch(branch, other, String(other));
  // And syncCatalog itself asks the server only through the catalogue sync (catalogue-sync-driver.test.ts: a wait
  // retry from the state held is one RPC); the copy on the phone is read only when nothing is held, which the retry
  // never runs without.
  const sync = load.slice(load.indexOf("const syncCatalog = async"), start);
  assert.deepEqual([...new Set(sync.match(/service\.\w+/g))], ["service.catalogueSync"]);
  assert.doesNotMatch(sync, /\brpc\(/);
  assert.match(sync, /const kept = !known\(\) && !onScreen\(\) \? await getCache\(\)/);
  assert.match(branch, /if \(!held \|\|/, "no retry without a state held");
});

test("a passed boundary fires once; a wide event that never converges is asked for one wait budget, then not until the next event", () => {
  // Verifier, round 3: the boundary timer re-armed every 1–5 minutes while the sync answered the same next_change_at (a
  // wait answer keeps it), and each fire started a fresh wait budget: 1,395 light reloads in an hour. The App's timers,
  // run on the real functions against a server that answers `wait` to every call (or a sync that keeps failing).
  const B = Date.UTC(2026, 11, 21, 9);
  const iso = new Date(B).toISOString();
  let seed = 7;
  const random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const wait: Pick<SyncOutcome, "mode" | "retryMs"> = { mode: "wait", retryMs: 2_000 };
  for (const failing of [false, true]) {
    let t = B + 1, fired: string | null = null, plan: ReturnType<typeof nextWaitPlan> = null;
    let boundaryFires = 0, retries = 0, last = t;
    const queue: { at: number; kind: "boundary" | "retry" }[] = [];
    // One timer of each kind at a time, as the App's effects clear the one they replace.
    const set = (kind: "boundary" | "retry", at: number | null) => {
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].kind === kind) queue.splice(i, 1);
      if (at !== null) queue.push({ at, kind });
    };
    const arm = () => { const p = nextChangeTimer(iso, t, fired, random); set("boundary", p ? t + p.delay : null); };
    arm();
    while (queue.length) {
      queue.sort((a, b) => a.at - b.at);
      const e = queue.shift()!;
      if (e.at > B + 3_600_000) break;
      t = e.at; last = t;
      if (e.kind === "boundary") {
        boundaryFires++;
        fired = iso;
        if (!failing) plan = nextWaitPlan(plan, wait, false, random);
      } else {
        retries++;
        plan = nextWaitPlan(plan, wait, true, random);
      }
      set("retry", plan ? t + plan.delay : null);
      arm(); // the effect may run again after any sync: the timer must stay quiet for a boundary already fired
    }
    assert.equal(boundaryFires, 1, `one fire for the boundary (${failing ? "a sync that keeps failing" : "wait answers"})`);
    if (failing) { assert.equal(retries, 0); continue; }
    assert.ok(retries >= Math.floor(WAIT.budget / 2_500) && retries <= Math.ceil(WAIT.budget / 1_500), `one budget of retries: ${retries}`);
    assert.ok(last - B <= NEXT_CHANGE_SPREAD + WAIT.budget + WAIT.max, "then nothing until the next event");
  }
  // A retry never starts a budget of its own; an event continues the one running, or starts one once it was spent.
  assert.equal(nextWaitPlan(null, wait, true, () => 0.5), null);
  assert.deepEqual(nextWaitPlan({ delay: 2_000, tries: 3, waited: 6_000 }, wait, false, () => 0.5), { delay: 2_000, tries: 4, waited: 8_000 });
  assert.deepEqual(nextWaitPlan(null, wait, false, () => 0.5), { delay: 2_000, tries: 1, waited: 2_000 });
  assert.equal(nextWaitPlan({ delay: 2_000, tries: 3, waited: 6_000 }, { mode: "delta" }, true, () => 0.5), null, "any other answer ends the wait");
  // The normal case: a boundary ahead fires once, on time (within the spread), and the next boundary is armed afresh.
  const next = new Date(B + 600_000).toISOString();
  const ahead = nextChangeTimer(next, B, null, () => 0.5)!;
  assert.equal(ahead.sync, true);
  assert.ok(ahead.delay >= 600_000 && ahead.delay < 600_000 + NEXT_CHANGE_SPREAD);
  assert.equal(nextChangeTimer(next, B + ahead.delay, next, () => 0.5), null);
  assert.ok(nextChangeTimer(new Date(B + 7_200_000).toISOString(), B + ahead.delay, next, () => 0.5));
});

// Review of the app (acceptance round 5, nit): a boundary fire that reached the server before its boundary (the phone's
// clock changed after the last answer set the offset) was counted as fired, and nothing asked again until the next event
// or the safety check. After the fire's sync, the boundary counts as fired only once the server's clock (the offset that
// sync just set) has reached it; otherwise the timer is armed again, on the corrected clock.
test("a boundary fire that reached the server early is not counted as fired; one on time or late is", () => {
  const at = "2026-12-21T10:00:00.000Z";
  const B = Date.parse(at);
  assert.equal(boundaryFired(at, B - 3_600_000), null, "an hour early: the timer is armed again for the boundary");
  assert.equal(boundaryFired(at, B), at);
  assert.equal(boundaryFired(at, B + 120_000), at);
  assert.equal(boundaryFired(null, B), null);
  assert.equal(boundaryFired("not a time", B), "not a time", "nothing to wait for: never armed again");
  // Armed again on the server's clock: one fire at the boundary, then none (the loop of round 3 stays closed).
  const again = nextChangeTimer(at, B - 3_600_000, boundaryFired(at, B - 3_600_000), () => 0)!;
  assert.deepEqual(again, { delay: 3_600_000, sync: true });
  assert.equal(nextChangeTimer(at, B + again.delay - 3_600_000, boundaryFired(at, B), () => 0), null);
  const app = read("live/App.tsx");
  const effect = app.slice(app.indexOf("nextChangeTimer("), app.indexOf("nextChangeTimer(") + 1500);
  assert.match(effect, /boundaryFired\(nextChangeAt, Date\.now\(\) \+ clockOffset\.current\)/, "the fire's sync decides, on the offset it set");
});

test("the copy of several pages, once written, is followed by one ask unless a sync that started later covers it", () => {
  // Alone: the copy ended, nothing asks: one ask. Its own pages are the only ones that count, once.
  const alone = createCopyFollowUp();
  alone.started();
  assert.equal(alone.landed(true), false);
  const copy = alone.writing();
  assert.equal(alone.writing(), false, "the next copies (a small change) ask for nothing");
  assert.equal(alone.ended(copy), true);
  assert.equal(alone.ended(false), false);
  // The copy ended while a sync was out: its landing says that one more is owed.
  const out = createCopyFollowUp();
  out.started(); out.landed(true);
  const second = out.writing();
  out.started();
  assert.equal(out.ended(second), false, "the sync that is out plans it");
  assert.equal(out.landed(false), true);
  out.started();
  assert.equal(out.landed(false), false, "one, never a loop");
  // A sync that starts after the copy ended has read everything.
  const later = createCopyFollowUp();
  later.started(); later.landed(true);
  const third = later.writing();
  later.started();
  later.ended(third);
  later.failed();
  later.started();
  assert.equal(later.landed(false), false, "the lost ask was asked again after the copy");
  // Pages that needed no new copy.
  const same = createCopyFollowUp();
  same.started(); same.landed(true); same.unchanged();
  assert.equal(same.writing(), false);
  const app = read("live/App.tsx");
  assert.match(app, /const several = out\.mode !== "wait" && out\.stats\.pages > 1;/);
  assert.match(app, /setUnconfirmedAt\(out\.mode === "wait" \|\| several \? catalogueSync\.current\.at : undefined\);/, "an ask still owed: the prices do not read as final");
});

test("a wait retry whose answer was lost is asked again, later each time, within the wait's one budget", () => {
  // The scenarios test (tests/catalogue-event-interruptions.test.cjs): one lost answer with the network up ended the
  // retries, and a hide, a price or a sold-out option waited for the 15-minute safety check.
  const middle = () => 0.5;
  const first = failedWaitPlan({ delay: 2_000, tries: 3, waited: 8_000 }, { connection: true }, middle);
  assert.deepEqual(first, { delay: 4_000, tries: 4, waited: 12_000, failed: true });
  assert.equal(failedWaitPlan({ delay: 9_000, tries: 3, waited: 8_000 }, { connection: true }, middle)?.delay, WAIT.max, "never slower than the longest wait");
  assert.equal(failedWaitPlan({ delay: 2_000, tries: 9, waited: WAIT.budget }, { connection: true }, middle), null, "the budget ends them");
  assert.equal(failedWaitPlan(null, { connection: true }, middle), null, "no wait, no retry");
  // The server stayed busy through the driver's own tries (sync.ts BUSY): asked again at the longest wait, not sooner.
  for (const code of ["55P03", "57014"])
    assert.equal(failedWaitPlan({ delay: 2_000, tries: 3, waited: 8_000 }, { connection: false, code }, middle)?.delay, WAIT.max, code);
  for (const problem of [{ connection: false }, Error("x"), null, undefined, "x"])
    assert.equal(failedWaitPlan({ delay: 2_000, tries: 3, waited: 8_000 }, problem, middle), null, "a refusal ends the wait");
  const app = read("live/App.tsx");
  const branch = app.slice(app.indexOf("if (options?.waitRetry) {"), app.indexOf("if (options?.waitRetry) {") + 2600);
  assert.match(branch, /waitPlan\.current = failedWaitPlan\(waitPlan\.current, problem, Math\.random\);\s+waitRetries\.current\?\.plan\(waitPlan\.current \? waitPlan\.current\.delay : null\)/);
});

test("a load that ends in a wide event's wait keeps the copy at its cursor, and stamps nothing as confirmed", () => {
  const app = read("live/App.tsx");
  const save = app.slice(app.indexOf("const save = (catalog: Catalog, orders: Order[]) => {"), app.indexOf("if (!keepLocal) {"));
  assert.match(save, /const held = synced \? copyAtCursor\(synced\) : null;/);
  assert.match(save, /const meta = held \? catalogueMeta\(held\) : null;/);
  assert.match(app, /const catalogueMeta = \(state: CatalogueState\): CatalogueMeta => \(\{ cursor: state\.cursor, labels: state\.labels, nextChangeAt: state\.nextChangeAt \}\);/);
  assert.match(save, /const record = \{ catalog: held\?\.catalog \?\? catalog, /);
  assert.match(save, /if \(held !== synced && unchangedWorkspace\(saved\?\.record, record\)\) return;/);
  assert.match(save, /keepCopy\(record, meta, held !== synced \? catalogueSync\.current!\.at : Date\.now\(\)\);/, "a copy at the cursor is as old as its catalogue");
  assert.match(app, /snapshot: \{ profile: \{ \.\.\.record\.profile, supervision: undefined \}, catalog: record\.catalog, orders: record\.orders \}/, "the copy written is the record compared");
});

test("the retry that ends a wait keeps the profile she has now with its catalogue", () => {
  // Her team changed during the wait and that load lost its parts: the last record still named the team before.
  const app = read("live/App.tsx");
  const from = app.indexOf("if (options?.waitRetry) {"), branch = app.slice(from, app.indexOf("if (downloadRef.current) { setDownloadProof", from));
  assert.match(branch, /keepCopy\(\{ \.\.\.saved\.record, profile, catalog, labels: ended\.state\.labels \}/);
});

test("tries that failed without an answer leave the next event a budget of its own", () => {
  // Review of the combined version: five minutes offline with the screen on spent the wait's budget on failed tries, and
  // the load of the returning connection, answered `wait`, then planned nothing: the change came 13 to 18 minutes later.
  const middle = () => 0.5, wait = { mode: "wait" as const, retryMs: 2_000 };
  let plan = nextWaitPlan(null, wait, false, middle);
  while (plan) { const next = failedWaitPlan(plan, { connection: true }, middle); if (!next) break; plan = next; }
  assert.ok(plan && plan.waited >= WAIT.budget - WAIT.max, "the failed tries spent it");
  assert.deepEqual(nextWaitPlan(plan, wait, false, middle), { delay: 2_000, tries: 1, waited: 2_000 }, "the connection back: a new wait");
  const retried = nextWaitPlan({ delay: 4_000, tries: 4, waited: 12_000, failed: true as const }, wait, true, middle);
  assert.deepEqual(retried, { delay: 2_000, tries: 5, waited: 14_000, failed: true }, "a retry that got through goes on in the same budget");
  // The retry due first after the loss can get through before the load of the returning connection: that load still
  // starts a wait of its own (found in the review of #527), once.
  const spent = nextWaitPlan({ delay: 10_000, tries: 40, waited: 295_000, failed: true }, wait, true, middle);
  const back = nextWaitPlan(spent, wait, false, middle);
  assert.deepEqual(back, { delay: 2_000, tries: 1, waited: 2_000 }, "a retry that got through first does not hide the loss");
  assert.equal(nextWaitPlan(back, wait, false, middle)?.waited, 4_000, "the next event goes on in that budget");
  const answered = { delay: 2_000, tries: 9, waited: 100_000 };
  assert.equal(nextWaitPlan(answered, wait, false, middle)?.waited, 102_000, "a wait that was answered is one budget, as before");
});

test("a complete answer of several pages is followed by one more ask, also when it was itself a catch-up; one page ends it", () => {
  // Each page is read at its own moment and the cursor is the first page's: a price changed meanwhile on a page that had
  // arrived stayed old until the next event, up to the 15-minute safety check (review of 22 December 2026). The catch-up of
  // a store-wide event is several pages too, so what holds for the first download holds for it.
  const middle = () => 0.5;
  const pages = (n: number) => ({ pages: n } as SyncOutcome["stats"]);
  const several = { mode: "delta" as const, stats: pages(4) };
  const now = { delay: 0, tries: 0, waited: 0, catchUp: true };
  assert.deepEqual(nextWaitPlan(null, { mode: "full", stats: pages(16) }, false, middle), now, "the first download");
  assert.deepEqual(nextWaitPlan({ delay: 2_000, tries: 3, waited: 6_000 }, { mode: "delta", stats: pages(16) }, true, middle), now, "the pages of a store-wide event");
  for (const mode of ["full", "delta"] as const) assert.equal(nextWaitPlan(null, { mode, stats: pages(1) }, false, middle), null, "one page is one moment");
  assert.equal(nextWaitPlan(null, { mode: "legacy", stats: pages(0) }, false, middle), null, "the old full read has no cursor to ask from");
  assert.equal(nextWaitPlan(now as never, { mode: "delta", stats: pages(1) }, true, middle), null, "a one-page answer ends it");
  // The catch-up was itself several pages: asked again, at once.
  const second = nextWaitPlan(now as never, several, true, middle)!;
  assert.deepEqual(second, { delay: 0, tries: 1, waited: 0, catchUp: true });
  assert.equal(nextWaitPlan(second, { mode: "delta", stats: pages(1) }, true, middle), null);
  // Its answer lost: the rules of a wait retry (later each time, one budget); it is owed until it is answered.
  const lost = failedWaitPlan(now as never, { connection: true }, middle)!;
  assert.deepEqual(lost, { delay: WAIT.min, tries: 1, waited: WAIT.min, failed: true, catchUp: true });
  assert.equal(nextWaitPlan(lost, several, true, middle)?.catchUp, true, "answered in several pages, one more");
  assert.equal(nextWaitPlan(lost, { mode: "delta", stats: pages(1) }, true, middle), null);
  assert.equal(failedWaitPlan(now as never, { connection: false }, middle), null, "a refusal ends it");
  // A store-wide event it meets is waited for as any other.
  assert.deepEqual(nextWaitPlan(now as never, { mode: "wait", retryMs: 2_000 }, true, middle), { delay: 2_000, tries: 1, waited: 2_000 });
});

test("store-wide events that follow one another never make a tight loop: the asks space out and end with the budget of a wait", () => {
  for (const random of [() => 0, () => 0.5, () => 0.99999]) {
    let plan = nextWaitPlan(null, { mode: "full", stats: { pages: 4 } as SyncOutcome["stats"] }, false, random), asks = 0, time = 0;
    const delays: number[] = [];
    while (plan) {
      asks++; time += plan.delay; delays.push(plan.delay);
      assert.ok(asks < 60, "it ends");
      plan = nextWaitPlan(plan, { mode: "delta", stats: { pages: 4 } as SyncOutcome["stats"] }, true, random);
    }
    assert.deepEqual(delays.slice(0, 2), [0, 0], "a download and the event that started during it: both at once");
    assert.ok(delays.slice(2).every((ms) => ms >= WAIT.min), `then never closer than ${WAIT.min} ms: ${delays}`);
    assert.ok(delays.slice(8).every((ms) => ms >= 7_000), `and about ten seconds apart: ${delays}`);
    assert.ok(time >= WAIT.budget && time <= WAIT.budget + WAIT.max, `${asks} asks in ${time} ms`);
    // The next event, not a retry, starts again.
  }
  const spent = { delay: 10_000, tries: 40, waited: WAIT.budget, catchUp: true as const };
  assert.equal(nextWaitPlan(spent, { mode: "delta", stats: { pages: 4 } as SyncOutcome["stats"] }, true, () => 0.5), null);
  assert.equal(nextWaitPlan(spent, { mode: "delta", stats: { pages: 4 } as SyncOutcome["stats"] }, false, () => 0.5)?.delay, 0, "an event's own sync has its own");
});

test("once the budget of the asks is spent, the copy of their pages does not start them again; an event does", () => {
  // Second review of the catch-up: with a store-wide change at every ask, each chain that ended was started again by its
  // own copy, and the app asked for as long as the changes went on (388 syncs in an hour).
  const several = { mode: "delta" as const, stats: { pages: 4 } as SyncOutcome["stats"] };
  const follow = createCopyFollowUp();
  const ask = (plan: ReturnType<typeof nextWaitPlan>, retry: boolean) => {
    follow.started();
    const next = nextWaitPlan(plan, several, retry, () => 0.5, follow.landed(true));
    if (!next) follow.spent();
    return next;
  };
  let plan = ask(null, false), asks = 0;
  const slow = follow.writing();
  while (plan) { assert.ok(asks++ < 60, "it ends"); plan = ask(plan, true); }
  assert.equal(follow.ended(slow), false, "a copy that was still being written");
  assert.equal(follow.ended(follow.writing()), false, "and the copy of the last pages");
  // The next event asks, and its copy too.
  plan = ask(null, false);
  assert.equal(plan?.delay, 0);
  assert.equal(follow.ended(follow.writing()), true);
  const app = read("live/App.tsx");
  assert.match(app, /if \(several && !waitPlan\.current\) follow\.spent\(\);/);
});

test("a copy of several pages written after the last ask asks once more; one asked after it does not", () => {
  const one = { mode: "delta" as const, stats: { pages: 1 } as SyncOutcome["stats"] }, middle = () => 0.5;
  assert.deepEqual(nextWaitPlan(null, one, true, middle, true), { delay: 0, tries: 0, waited: 0, catchUp: true });
  assert.equal(nextWaitPlan(null, one, true, middle, false), null);
  assert.equal(nextWaitPlan(null, { mode: "wait", retryMs: 2_000 }, false, middle, true)?.delay, 2_000, "a wait asks later anyway");
});

test("the first retry to get through cannot consume a delayed reconnect event", () => {
  const middle = () => 0.5, wait = { mode: "wait" as const, retryMs: 2_000 };
  const lost = { connection: true };
  const first = failedWaitPlan({ delay: 5000, tries: 30, waited: WAIT.budget - 26_000 }, lost, middle);
  const offline = failedWaitPlan(first, lost, middle);
  // A retry gets the first answer before the connection scheduler's delayed refresh.
  const early = nextWaitPlan(offline, wait, true, middle);
  const earlierThanReconnect = nextWaitPlan(early, wait, true, middle);
  assert.equal(earlierThanReconnect?.waited, WAIT.budget - 2_000, "retries alone cannot renew the budget");
  const back = nextWaitPlan(earlierThanReconnect, wait, false, middle);
  assert.equal(back?.waited, 2_000, "the separately scheduled reconnect has its own budget");
  assert.equal(nextWaitPlan(back, wait, false, middle)?.waited, 4_000, "the interruption is consumed once");
  const last = nextWaitPlan(earlierThanReconnect, wait, true, middle);
  assert.equal(nextWaitPlan(last, wait, true, middle), null, "uninterrupted retries still stop");
});
