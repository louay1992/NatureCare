// The light workspace sync (performance plan, PR 2): a background sync reads her session, her profile and the first page
// of her orders, and reads the catalogue only when it is older than its max age, on pull to refresh or «إعادة المحاولة»,
// and at an offer boundary. Each part of the screen follows its own lane (orders, notices, wallet, club) instead of one
// `updatedAt` that re-read everything every 30 s. The decisions are pure (workspaceSync.ts) and App/Shell carry them out;
// a small simulation below replays App's reads with them and counts the calls.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  CATALOGUE_MAX_AGE, CLUB_EVERY, ORDERS_FULL_EVERY, SIDE_LANE_EVERY, afterWorkspaceRead, createSyncCursors, initialLanes, installationDue,
  installationKey, labelsWait, lanesAfterSync, notificationSync, ordersLaneChanged, planWorkspaceRead, settleLabels, unchangedWorkspace, utcDay,
  type ReadPlan, type SyncCursors,
} from "../src/live/workspaceSync.ts";
import { labelLifetime } from "../src/live/storefront/availabilityRefresh.ts";
import type { Order } from "../src/live/model.ts";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const MIN = 60_000;
const shown = { catalog: true, orders: true };

test("the plan: only a light sync of a workspace already on screen can keep the catalogue", () => {
  const fresh: SyncCursors = { catalogueAt: 0, ordersAt: 0 };
  const light = { light: true };
  const on = (cursors: SyncCursors, now: number, request: object = light, state = shown, hasSnapshot = true) =>
    planWorkspaceRead(request, { cursors, shown: state, hasSnapshot }, now);
  assert.deepEqual(on(fresh, 5 * MIN), { catalogue: "keep", orders: "page" });
  assert.deepEqual(on(fresh, CATALOGUE_MAX_AGE - 1), { catalogue: "keep", orders: "full" }, "the full history is read again every 10 minutes");
  assert.deepEqual(on(fresh, ORDERS_FULL_EVERY - 1), { catalogue: "keep", orders: "page" });
  assert.deepEqual(on(fresh, CATALOGUE_MAX_AGE), { catalogue: "read", orders: "full" });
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
  // No cursor yet, or a clock that went back: read.
  assert.deepEqual(on({}, 1), { catalogue: "read", orders: "full" });
  assert.deepEqual(on({ catalogueAt: 10 * MIN, ordersAt: 10 * MIN }, 5 * MIN), { catalogue: "read", orders: "full" });
});

test("the cursors move only for a part that was read and arrived", () => {
  const plan: ReadPlan = { catalogue: "read", orders: "full" };
  assert.deepEqual(afterWorkspaceRead({}, plan, { catalogue: true, orders: true }, 7), { catalogueAt: 7, ordersAt: 7 });
  assert.deepEqual(afterWorkspaceRead({ catalogueAt: 1, ordersAt: 2 }, plan, { catalogue: false, orders: true }, 7), { catalogueAt: 1, ordersAt: 7 });
  assert.deepEqual(afterWorkspaceRead({ catalogueAt: 1, ordersAt: 2 }, { catalogue: "keep", orders: "page" }, { catalogue: true, orders: true }, 7),
    { catalogueAt: 1, ordersAt: 2 }, "a kept catalogue and a first page move nothing");
});

/** App's light reload, replayed with the same decisions: the reads it makes per sync. */
function simulator() {
  const calls: string[] = [];
  let cursors: SyncCursors = {};
  let onScreen = { catalog: false, orders: false };
  const sync = (now: number, request: { light?: boolean; catalogue?: boolean } = {}) => {
    calls.push("marketer_session_check", "staff_my_profile");
    const plan = planWorkspaceRead(request, { cursors, shown: onScreen, hasSnapshot: onScreen.catalog }, now);
    if (plan.catalogue === "read") calls.push("commerce_catalog");
    calls.push(plan.orders === "full" ? "marketer_order_window(all)" : "marketer_order_window(first)");
    cursors = afterWorkspaceRead(cursors, plan, { catalogue: true, orders: true }, now);
    onScreen = { catalog: true, orders: true };
  };
  return { calls, sync, count: (name: string) => calls.filter((c) => c === name).length };
}

test("a light sync makes no catalogue call while the catalogue is younger than its max age", () => {
  const s = simulator();
  s.sync(0);
  assert.equal(s.count("commerce_catalog"), 1, "first entry reads it");
  // An hour on «الرئيسية» with a sync every 60 s.
  for (let t = MIN; t < CATALOGUE_MAX_AGE; t += MIN) s.sync(t, { light: true });
  assert.equal(s.count("commerce_catalog"), 1);
  assert.equal(s.count("marketer_order_window(all)"), 2, "first entry and the 10-minute full re-read");
});

test("the max age, pull to refresh and an offer boundary each trigger exactly one catalogue call", () => {
  const s = simulator();
  s.sync(0);
  for (let t = MIN; t <= CATALOGUE_MAX_AGE; t += MIN) s.sync(t, { light: true });
  assert.equal(s.count("commerce_catalog"), 2, "the 15-minute sync reads it once");
  s.sync(CATALOGUE_MAX_AGE + MIN, { light: true });
  assert.equal(s.count("commerce_catalog"), 2, "and not again on the next sync");
  s.sync(CATALOGUE_MAX_AGE + 2 * MIN);
  assert.equal(s.count("commerce_catalog"), 3, "pull to refresh");
  s.sync(CATALOGUE_MAX_AGE + 3 * MIN, { light: true });
  assert.equal(s.count("commerce_catalog"), 3);
  s.sync(CATALOGUE_MAX_AGE + 4 * MIN, { light: true, catalogue: true });
  assert.equal(s.count("commerce_catalog"), 4, "an offer boundary");
  s.sync(CATALOGUE_MAX_AGE + 5 * MIN, { light: true });
  assert.equal(s.count("commerce_catalog"), 4);
});

test("lanes: a light sync re-reads the notices; wallet, orders' side reads and the club only when due; a full one everything", () => {
  const start = initialLanes(0);
  assert.deepEqual(start, { ordersAt: 0, noticesAt: 0, walletAt: 0, clubAt: 0 });
  const tick = lanesAfterSync(start, { kind: "light" }, MIN);
  assert.deepEqual(tick, { ordersAt: 0, noticesAt: MIN, walletAt: 0, clubAt: 0 });
  assert.deepEqual(lanesAfterSync(tick, { kind: "light" }, SIDE_LANE_EVERY), { ordersAt: SIDE_LANE_EVERY, noticesAt: SIDE_LANE_EVERY, walletAt: SIDE_LANE_EVERY, clubAt: 0 });
  assert.equal(lanesAfterSync(start, { kind: "light" }, CLUB_EVERY).clubAt, CLUB_EVERY);
  assert.deepEqual(lanesAfterSync(start, { kind: "full" }, 9), { ordersAt: 9, noticesAt: 9, walletAt: 9, clubAt: 9 });
  assert.deepEqual(lanesAfterSync(start, { kind: "light", lanes: ["wallet"] }, 9), { ordersAt: 0, noticesAt: 9, walletAt: 9, clubAt: 0 });
  assert.deepEqual(lanesAfterSync(start, { kind: "lanes", lanes: ["club"] }, 9), { ordersAt: 0, noticesAt: 0, walletAt: 0, clubAt: 9 }, "a lane alone moves nothing else");
  assert.deepEqual(ordersLaneChanged(tick, 77), { ...tick, ordersAt: 77 });
  // Ten minutes idle on «الرئيسية»: 10 notice reads, 2 wallet reads, 1 club read (was 20 of each).
  let lanes = initialLanes(0);
  const moved = { noticesAt: 0, walletAt: 0, clubAt: 0, ordersAt: 0 };
  for (let t = MIN; t <= 10 * MIN; t += MIN) {
    const next = lanesAfterSync(lanes, { kind: "light" }, t);
    for (const k of Object.keys(moved) as (keyof typeof moved)[]) if (next[k] !== lanes[k]) moved[k]++;
    lanes = next;
  }
  assert.deepEqual(moved, { noticesAt: 10, walletAt: 2, clubAt: 1, ordersAt: 2 });
});

test("a notification touches only its lane", () => {
  assert.deepEqual(notificationSync({ kind: "order", id: "x" }), { workspace: true, lanes: ["notices"] });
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
  const check = body.indexOf("await sessionCheck(signal)");
  const profile = body.indexOf("await service.profile(signal)");
  const plan = body.indexOf("planWorkspaceRead(");
  assert.ok(check > 0 && profile > check && plan > profile, "session check, then profile, then the light plan");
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
  cursors.update("a", { catalogueAt: 5, ordersAt: 6 });
  await cursors.markInstalled("a", { key: "k", day: "2026-12-19" });
  assert.deepEqual(cursors.current("a"), { catalogueAt: 5, ordersAt: 6, installed: { key: "k", day: "2026-12-19" } });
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
  const labels = read("live/storefront/availabilityService.ts");
  assert.match(labels, /export function forgetAvailabilityCatalogue\(\)/);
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
  cursors.update("a", { catalogueAt: 7 });
  assert.deepEqual(await cursors.load("a"), { installed: { key: "k", day: "2026-12-19" }, catalogueAt: 7 });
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

test("the availability labels reload when their lifetime passed and «المنتجات» or «الرئيسية» is visible", () => {
  const status = { at: 1_000, loading: false, failures: 0 };
  assert.equal(labelsWait(status, 1_000, true), labelLifetime);
  assert.equal(labelsWait(status, 1_000 + labelLifetime, true), 0);
  assert.equal(labelsWait(status, 1_000 + labelLifetime + 5, true), 0);
  assert.equal(labelsWait(status, 1_000, false), null, "not visible: no timer");
  assert.equal(labelsWait({ ...status, loading: true }, 1_000, true), null, "a read in flight");
  assert.equal(labelsWait({ ...status, failures: 1 }, 1_000, true), null, "a failure has its own retry (useLabelRetry)");
  assert.equal(labelsWait({ ...status, at: 0 }, 1_000, true), null, "never read: the catalogue load reads them");
});

test("labels read again unchanged keep their object and write the phone's copy at most once per catalogue max age", () => {
  // Measured with scripts/perf/h2.cjs: each label read (every 120 s on «الرئيسية») wrote 390 KB to the vault and gave the
  // grid a new object although nothing had changed but `checked_at`.
  const old = { checked_at: "2026-12-19T10:00:00Z", products: { p1: { mode: "auto", state: "available" } }, multi_provinces: ["r1"] };
  const same = { checked_at: "2026-12-19T10:02:00Z", products: { p1: { mode: "auto", state: "available" } }, multi_provinces: ["r1"] };
  const kept = settleLabels(old, same, 0, 2 * MIN);
  assert.equal(kept.labels.products, old.products, "the products keep their identity, so the grid does not recompute");
  assert.equal(kept.labels.checked_at, same.checked_at, "the age shown follows the newest read");
  assert.equal(kept.write, false, "nothing changed: no 390 KB write");
  assert.equal(settleLabels(old, same, 0, CATALOGUE_MAX_AGE).write, true, "the copy on the phone is refreshed once per max age");
  const changed = { ...same, products: { p1: { mode: "auto", state: "unavailable" } } };
  assert.deepEqual(settleLabels(old, changed, 0, MIN), { labels: changed, write: true }, "a changed label is written at once");
  assert.deepEqual(settleLabels(old, { ...same, multi_provinces: [] }, 0, MIN).write, true);
  assert.deepEqual(settleLabels(undefined, same, 0, MIN), { labels: same, write: true }, "the first read is written");
  assert.deepEqual(settleLabels(null, same, 0, MIN), { labels: same, write: true });
  // availabilityService applies it.
  const service = read("live/storefront/availabilityService.ts");
  assert.match(service, /settleLabels\(labels\.get\(\), next, labelsSavedAt, now\)/);
});
