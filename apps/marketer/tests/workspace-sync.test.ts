// The light workspace sync (performance plan, PR 2): a background sync reads her session, her profile and the first page
// of her orders, and reads the catalogue only on pull to refresh or «إعادة المحاولة» and at an offer boundary (no max age
// since the owner's decision of 19 December 2026). Each part of the screen follows its own lane (orders, notices, wallet, club) instead of one
// `updatedAt` that re-read everything every 30 s. The decisions are pure (workspaceSync.ts) and App/Shell carry them out;
// App's reads themselves (readWorkspace) are counted in workspace-read.test.ts.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  LABELS_COPY_EVERY, ORDERS_FULL_EVERY, afterWorkspaceRead, createSyncCursors, initialLanes, installationDue,
  installationKey, labelsDue, lanesAfterSync, notificationSync, ordersLaneChanged, planWorkspaceRead, settleLabels, unchangedWorkspace, utcDay,
  type ReadPlan, type SyncCursors,
} from "../src/live/workspaceSync.ts";
import { labelLifetime } from "../src/live/storefront/availabilityRefresh.ts";
import type { Order } from "../src/live/model.ts";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const MIN = 60_000;
const shown = { catalog: true, orders: true };

test("the plan: only a light sync of a workspace already on screen can keep the catalogue", () => {
  const fresh: SyncCursors = { ordersAt: 0 };
  const light = { light: true };
  const on = (cursors: SyncCursors, now: number, request: object = light, state = shown, hasSnapshot = true) =>
    planWorkspaceRead(request, { cursors, shown: state, hasSnapshot }, now);
  assert.deepEqual(on(fresh, 5 * MIN), { catalogue: "sync", orders: "page" });
  assert.deepEqual(on(fresh, ORDERS_FULL_EVERY - 1), { catalogue: "sync", orders: "page" });
  assert.deepEqual(on(fresh, ORDERS_FULL_EVERY), { catalogue: "sync", orders: "full" }, "the full history is read again every hour");
  assert.deepEqual(on(fresh, 24 * ORDERS_FULL_EVERY), { catalogue: "sync", orders: "full" }, "the catalogue never on its own (owner, 19 December 2026)");
  // Pull to refresh, «إعادة المحاولة», sign-in and every other explicit reload read everything.
  assert.deepEqual(on(fresh, 1, {}), { catalogue: "read", orders: "full" });
  assert.deepEqual(on(fresh, 1, { keepSnapshot: true }), { catalogue: "read", orders: "full" });
  // An offer boundary reads the catalogue, and the orders stay light.
  assert.deepEqual(on(fresh, 1, { light: true, catalogue: true }), { catalogue: "read", orders: "page" });
  // Nothing on screen yet, a part still from the copy kept on the phone, or no snapshot: a full read.
  assert.deepEqual(on(fresh, 1, light, { catalog: false, orders: true }), { catalogue: "read", orders: "full" });
  assert.deepEqual(on(fresh, 1, light, { catalog: true, orders: false }), { catalogue: "read", orders: "full" });
  assert.deepEqual(on(fresh, 1, light, { ...shown, kept: 123 } as never), { catalogue: "read", orders: "full" });
  assert.deepEqual(on(fresh, 1, light, shown, false), { catalogue: "read", orders: "full" });
  // No cursor yet, or a clock that went back: the full history (the catalogue on screen came from a full read).
  assert.deepEqual(on({}, 1), { catalogue: "sync", orders: "full" });
  assert.deepEqual(on({ ordersAt: 10 * MIN }, 5 * MIN), { catalogue: "sync", orders: "full" });
});

test("the cursors move only for a part that was read and arrived", () => {
  const plan: ReadPlan = { catalogue: "read", orders: "full" };
  assert.deepEqual(afterWorkspaceRead({}, plan, { catalogue: true, orders: true }, 7), { ordersAt: 7 });
  assert.deepEqual(afterWorkspaceRead({ ordersAt: 2 }, plan, { catalogue: false, orders: true }, 7), { ordersAt: 7 });
  assert.deepEqual(afterWorkspaceRead({ ordersAt: 2 }, plan, { catalogue: true, orders: false }, 7), { ordersAt: 2 }, "the orders did not arrive");
  assert.deepEqual(afterWorkspaceRead({ ordersAt: 2 }, { catalogue: "sync", orders: "page" }, { catalogue: true, orders: true }, 7),
    { ordersAt: 2 }, "a first page moves nothing");
});

// The catalogue and order reads per sync (light, max age, pull, offer boundary, a notified order) are driven through
// readWorkspace itself in workspace-read.test.ts.

test("lanes: every sync, light or full, re-reads every lane; a notification's lane alone moves only that lane", () => {
  // Owner, 19 December 2026: the side panels have no 5- or 10-minute timers; they follow the syncs (events and the
  // 15-minute safety cycle) and their screen opening.
  const start = initialLanes(0);
  assert.deepEqual(start, { ordersAt: 0, noticesAt: 0, walletAt: 0, clubAt: 0 });
  const tick = lanesAfterSync(start, { kind: "light" }, MIN);
  assert.deepEqual(tick, { ordersAt: MIN, noticesAt: MIN, walletAt: MIN, clubAt: MIN });
  assert.deepEqual(lanesAfterSync(start, { kind: "full" }, 9), { ordersAt: 9, noticesAt: 9, walletAt: 9, clubAt: 9 });
  assert.deepEqual(lanesAfterSync(start, { kind: "light", lanes: ["wallet"] }, 9), { ordersAt: 9, noticesAt: 9, walletAt: 9, clubAt: 9 });
  assert.deepEqual(lanesAfterSync(start, { kind: "lanes", lanes: ["club"] }, 9), { ordersAt: 0, noticesAt: 0, walletAt: 0, clubAt: 9 }, "a lane alone moves nothing else");
  assert.deepEqual(ordersLaneChanged(tick, 77), { ...tick, ordersAt: 77 });
});

test("a notification touches only its lane", () => {
  assert.deepEqual(notificationSync({ kind: "order", id: "x" }), { workspace: true, lanes: ["notices"], order: "x" });
  assert.deepEqual(notificationSync({ kind: "pickup", id: "x" }), { workspace: false, lanes: ["notices", "wallet"] });
  assert.deepEqual(notificationSync({ kind: "invest" }), { workspace: false, lanes: ["notices", "wallet"] });
  assert.deepEqual(notificationSync({ kind: "club", tab: "goals" }), { workspace: false, lanes: ["notices", "club"] });
  assert.deepEqual(notificationSync({ kind: "company-goal", id: "g" }), { workspace: false, lanes: ["notices", "club"] });
  assert.deepEqual(notificationSync({ kind: "product", id: "p" }), { workspace: false, lanes: ["notices"] });
  assert.deepEqual(notificationSync({ kind: "activity" }), { workspace: false, lanes: ["notices"] });
  // A notification that arrives while the app is open, without a known destination: the orders and the notices, light.
  assert.deepEqual(notificationSync(undefined), { workspace: true, lanes: ["notices"] });
  // Shell: no notification path asks for the whole workspace (catalogue and full history) any more.
  const shell = read("live/Shell.tsx");
  const follow = shell.slice(shell.indexOf("const followNotification = useCallback("), shell.indexOf("// Back: the phone's button"));
  assert.ok(follow.includes("notificationSync("), "the notification listener decides its lane with notificationSync");
  const listener = follow.slice(follow.indexOf("notifications.listenDestinations("));
  assert.ok(listener.includes("followNotification(target);") && listener.includes("(target) => followNotification(target)"), "taps and arrivals both follow their lane");
  assert.ok(!/void refresh\(\)/.test(follow), "no full refresh from a notification");
});

test("a light sync still goes through the session check and the profile, so a revoked session ends the same way", () => {
  const app = read("live/App.tsx");
  const body = app.slice(app.indexOf("const loadWorkspace = useCallback("), app.indexOf("const reload = useCallback("));
  // The check goes through checkGate() (#497), which runs sessionCheck(signal) unless an app download asked for its
  // stricter session RPC.
  const gate = body.slice(body.indexOf("const checkGate = async () => {"), body.indexOf("let sessionVerified"));
  assert.match(gate, /return sessionCheck\(signal\)/);
  const check = body.indexOf("await checkGate()");
  const profile = body.indexOf("await service.profile(signal)");
  const plan = body.indexOf("await readWorkspace(");
  assert.ok(check > 0 && profile > check && plan > profile, "session check, then profile, then the reads (readWorkspace)");
  // Nothing returns early for a light sync before the profile: the definitive-error path (vault cleared, message shown) is unchanged.
  assert.ok(!/options\?\.light[^;]*return/.test(body.slice(0, plan)));
  assert.match(body, /if \(e instanceof ServerError && e\.definitive\) \{[^}]*void vault\.remove\(cacheKey\(user\)\)/);
});

test("an account switch and sign-out clear the cursors and the labels", async () => {
  const store = new Map<string, unknown>();
  const storage = {
    get: async <T>(key: string) => (store.has(key) ? store.get(key) as T : null),
    set: async (key: string, value: unknown) => { store.set(key, value); },
    remove: async (key: string) => { store.delete(key); },
  };
  const cursors = createSyncCursors(storage);
  cursors.update("a", { ordersAt: 6 });
  await cursors.markInstalled("a", { key: "k", day: "2026-12-19" });
  assert.deepEqual(cursors.current("a"), { ordersAt: 6, installed: { key: "k", day: "2026-12-19" } });
  assert.deepEqual(store.get("sync.a"), { installed: { key: "k", day: "2026-12-19" } }, "only the once-a-day report is written");
  assert.deepEqual(cursors.current("b"), {}, "another account starts without cursors");
  await cursors.forget("a");
  assert.deepEqual(cursors.current("a"), {});
  assert.equal(store.has("sync.a"), false);
  // The saved report day comes back for the same account on the next launch.
  await createSyncCursors(storage).markInstalled("c", { key: "k", day: "d" });
  const relaunched = createSyncCursors(storage);
  assert.deepEqual(await relaunched.load("c"), { installed: { key: "k", day: "d" } });
  // App: the owner change and sign-out forget the cursors and the availability labels.
  const app = read("live/App.tsx");
  const authChange = app.slice(app.indexOf("client.auth.onAuthStateChange("), app.indexOf("// A saved session that cannot be restored"));
  assert.ok(authChange.includes("syncCursors.forget(") && authChange.includes("forgetAvailabilityCatalogue()"));
  const logout = app.slice(app.indexOf("async function logout()"), app.indexOf("async function loginWithBiometric()"));
  assert.ok(logout.includes("syncCursors.forget(") && logout.includes("forgetAvailabilityCatalogue()"));
  // What forgetting the labels does (an in-flight read dropped, the refresh state reset) is driven in label-catalogue.test.ts.
});

test("the report made at sign-in is seen by the next sync of the same launch, so it is not made again", async () => {
  // Measured with scripts/perf/h2.cjs: the first idle tick reported the installation a second time, because load()
  // answered every later call with the record it had read before markInstalled.
  const store = new Map<string, unknown>();
  const storage = {
    get: async <T>(key: string) => (store.has(key) ? store.get(key) as T : null),
    set: async (key: string, value: unknown) => { store.set(key, value); },
    remove: async (key: string) => { store.delete(key); },
  };
  const cursors = createSyncCursors(storage);
  assert.deepEqual(await cursors.load("a"), {}, "a first launch has nothing saved");
  await cursors.markInstalled("a", { key: "k", day: "2026-12-19" });
  cursors.update("a", { ordersAt: 7 });
  assert.deepEqual(await cursors.load("a"), { installed: { key: "k", day: "2026-12-19" }, ordersAt: 7 });
  assert.equal(installationDue((await cursors.load("a")).installed, "k", "2026-12-19"), false);
});

test("the installation report runs once per app version per day", () => {
  const key = installationKey({ rpc: "marketer_report_installation", params: { p_version: "1.9.3", p_build: 10903 } });
  const day = utcDay(Date.UTC(2026, 11, 19, 23, 59));
  assert.equal(day, "2026-12-19");
  assert.equal(installationDue(undefined, key, day), true);
  assert.equal(installationDue({ key, day }, key, day), false);
  assert.equal(installationDue({ key, day }, key, utcDay(Date.UTC(2026, 11, 20, 0, 1))), true, "a new day");
  const newer = installationKey({ rpc: "marketer_report_installation", params: { p_version: "1.9.4", p_build: 10904 } });
  assert.equal(installationDue({ key, day }, newer, day), true, "a new version");
});

test("unchanged data writes nothing to the phone", () => {
  const catalog = { categories: [], products: [], provinces: [], areas: [] };
  const orders: Order[] = [];
  const profile = { name: "ليلى" };
  const saved = { catalog, orders, profile, sessionId: "s1" };
  assert.equal(unchangedWorkspace(undefined, saved), false);
  assert.equal(unchangedWorkspace(saved, { catalog, orders, profile, sessionId: "s1" }), true);
  assert.equal(unchangedWorkspace(saved, { catalog: { ...catalog }, orders, profile, sessionId: "s1" }), false, "a catalogue read again");
  assert.equal(unchangedWorkspace(saved, { catalog, orders: [...orders], profile, sessionId: "s1" }), false, "orders that changed");
  assert.equal(unchangedWorkspace(saved, { catalog, orders, profile: { ...profile }, sessionId: "s1" }), false, "a profile that changed");
  assert.equal(unchangedWorkspace(saved, { catalog, orders, profile, sessionId: "s2" }), false, "a new session");
  assert.equal(unchangedWorkspace(saved, { catalog, orders, profile }), false, "a field that went away");
  // App: the write to the phone is skipped when nothing changed, and the installation report runs once a day.
  const app = read("live/App.tsx");
  const save = app.slice(app.indexOf("const save = ("), app.indexOf("if (!keepLocal) {", app.indexOf("const save = (")));
  assert.ok(save.includes("unchangedWorkspace("), "save compares before writing");
  assert.ok(save.indexOf("unchangedWorkspace(") < save.indexOf("vault.set(cacheKey(user)"));
  assert.ok(save.includes("reportInstallationOnce(user, syncCursors)") && !/reportInstallation\(\)/.test(save));
});

test("the availability labels reload after a sync once their lifetime passed and «المنتجات» or «الرئيسية» is visible", () => {
  const status = { at: 1_000, loading: false, failures: 0 };
  const synced = 2_000;
  assert.equal(labelsDue(status, 1_000, true, synced), false, "younger than their lifetime");
  assert.equal(labelsDue(status, 1_000 + labelLifetime, true, synced), true);
  assert.equal(labelsDue(status, 1_000 + labelLifetime + 5, true, synced), true);
  assert.equal(labelsDue(status, 1_000 + labelLifetime, true, 1_000), false, "no sync since: no timer of their own");
  assert.equal(labelsDue(status, 1_000 + labelLifetime, false, synced), false, "not visible");
  assert.equal(labelsDue({ ...status, loading: true }, 1_000 + labelLifetime, true, synced), false, "a read in flight");
  assert.equal(labelsDue({ ...status, failures: 1 }, 1_000 + labelLifetime, true, synced), false, "a failure has its own retry (useLabelRetry)");
  assert.equal(labelsDue({ ...status, at: 0 }, 1_000 + labelLifetime, true, synced), false, "never read: the catalogue load reads them");
});

test("labels read again unchanged keep their object and write the phone's copy at most once per safety cycle", () => {
  // Measured with scripts/perf/h2.cjs: each label read (every 120 s on «الرئيسية») wrote 390 KB to the vault and gave the
  // grid a new object although nothing had changed but `checked_at`.
  const old = { checked_at: "2026-12-19T10:00:00Z", products: { p1: { mode: "auto", state: "available" } }, multi_provinces: ["r1"] };
  const same = { checked_at: "2026-12-19T10:02:00Z", products: { p1: { mode: "auto", state: "available" } }, multi_provinces: ["r1"] };
  const kept = settleLabels(old, same, 0, 2 * MIN);
  assert.equal(kept.labels.products, old.products, "the products keep their identity, so the grid does not recompute");
  assert.equal(kept.labels.checked_at, same.checked_at, "the age shown follows the newest read");
  assert.equal(kept.write, false, "nothing changed: no 390 KB write");
  assert.equal(settleLabels(old, same, 0, LABELS_COPY_EVERY).write, true, "the copy on the phone is refreshed once per safety cycle");
  const changed = { ...same, products: { p1: { mode: "auto", state: "unavailable" } } };
  assert.deepEqual(settleLabels(old, changed, 0, MIN), { labels: changed, write: true }, "a changed label is written at once");
  assert.deepEqual(settleLabels(old, { ...same, multi_provinces: [] }, 0, MIN).write, true);
  assert.deepEqual(settleLabels(undefined, same, 0, MIN), { labels: same, write: true }, "the first read is written");
  assert.deepEqual(settleLabels(null, same, 0, MIN), { labels: same, write: true });
  // The label catalogue that availabilityService runs applies it (driven with stubs in label-catalogue.test.ts).
  assert.match(read("live/storefront/labelCatalogue.ts"), /settleLabels\(deps\.labels\.get\(\), next, savedAt, at\)/);
});
