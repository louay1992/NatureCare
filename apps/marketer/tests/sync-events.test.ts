// Owner decisions of 19 December 2026 (performance plan §5, option A of item 5): no fixed 60 s background cycle. The
// marketer app syncs on events (opening, a return after 60 s away, the connection coming back, pull to refresh and
// «إعادة المحاولة», an arriving notification) plus one safety cycle every 15 minutes ±20%, only while the app is in the
// foreground. No periodic full catalogue reload at all: the catalogue is read on first entry, pull to refresh,
// «إعادة المحاولة», an offer boundary and a role change, until the catalogue delta lands. The side panels have no timers
// of their own. NetInfo (connection events only, no reachability polling) replaces the 15 s offline probe. A silent push
// `access_revoked` brings the existing rejection screen at once.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import * as sync from "../src/live/workspaceSync.ts";
import { syncDelay } from "../../../packages/naturecare-ui/src/syncScheduler.ts";
import { connectionChange, createConnectionWatch, NETINFO_CONFIG, readingOnline } from "../src/live/connectionState.ts";
import { labelLifetime } from "../src/live/storefront/availabilityRefresh.ts";

const MIN = 60_000;
const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const pkg = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const { SYNC_INTERVAL, RESUME_MIN_AWAY, ORDERS_FULL_EVERY, LABELS_COPY_EVERY, planWorkspaceRead, lanesAfterSync, initialLanes, resumeSyncDue, labelsDue, settleLabels } = sync;

test("the safety cycle is 15 minutes ±20%, backing off to 30 minutes on failure", () => {
  assert.deepEqual(SYNC_INTERVAL, { base: 15 * MIN, max: 30 * MIN, jitter: 0.2, onlineDelay: 5_000 });
  assert.equal(syncDelay(0, SYNC_INTERVAL, () => 0), 12 * MIN);
  assert.equal(syncDelay(0, SYNC_INTERVAL, () => 1), 18 * MIN);
  assert.deepEqual([0, 1, 2, 5].map((f) => syncDelay(f, SYNC_INTERVAL, () => 0.5)), [15 * MIN, 30 * MIN, 30 * MIN, 30 * MIN]);
  assert.equal(RESUME_MIN_AWAY, MIN);
});

test("there is no catalogue max age, no offline probe and no side-lane timers any more", () => {
  for (const name of ["CATALOGUE_MAX_AGE", "OFFLINE_PROBE", "SIDE_LANE_EVERY", "CLUB_EVERY", "labelsWait"])
    assert.equal(name in sync, false, name + " is gone");
  const source = read("live/workspaceSync.ts");
  assert.ok(!/CATALOGUE_MAX_AGE|OFFLINE_PROBE|SIDE_LANE_EVERY|CLUB_EVERY/.test(source));
});

test("a light sync never reads the catalogue on its own, however old it is", () => {
  const shown = { catalog: true, orders: true };
  const plan = (now: number, request: object = { light: true }) =>
    planWorkspaceRead(request, { cursors: { ordersAt: 0 }, shown, hasSnapshot: true }, now);
  for (const age of [15 * MIN, 60 * MIN, 24 * 60 * MIN, 30 * 24 * 60 * MIN]) assert.equal(plan(age).catalogue, "sync", age + " ms old");
  // An offer boundary asks for it; pull to refresh, «إعادة المحاولة», first entry and a role change are full reads.
  assert.equal(plan(MIN, { light: true, catalogue: true }).catalogue, "read");
  assert.equal(plan(MIN, {}).catalogue, "read");
  assert.equal(plan(MIN, { keepSnapshot: true }).catalogue, "read");
  assert.equal(planWorkspaceRead({ light: true }, { cursors: {}, shown, hasSnapshot: true }, MIN).catalogue, "sync",
    "no cursor is no reason to read it: the shown catalogue came from a full read");
  // The full order history: once an hour at most from a light sync (the safety cycle reads the first page).
  assert.equal(ORDERS_FULL_EVERY, 60 * MIN);
  assert.equal(plan(16 * MIN).orders, "page");
  assert.equal(plan(ORDERS_FULL_EVERY).orders, "full");
});

test("every sync, light or full, refreshes every side panel: they have no timers of their own", () => {
  const start = initialLanes(0);
  assert.deepEqual(lanesAfterSync(start, { kind: "light" }, 9), { ordersAt: 9, noticesAt: 9, walletAt: 9, clubAt: 9 });
  assert.deepEqual(lanesAfterSync(start, { kind: "full" }, 9), { ordersAt: 9, noticesAt: 9, walletAt: 9, clubAt: 9 });
  assert.deepEqual(lanesAfterSync(start, { kind: "lanes", lanes: ["club"] }, 9), { ...start, clubAt: 9 }, "a lane alone moves nothing else");
  // An hour idle in front: four safety cycles, so four reads of each panel (it was 12 wallet and 6 club reads an hour).
  let lanes = start, wallet = 0;
  for (let t = 15 * MIN; t <= 60 * MIN; t += 15 * MIN) { const next = lanesAfterSync(lanes, { kind: "light" }, t); if (next.walletAt !== lanes.walletAt) wallet++; lanes = next; }
  assert.equal(wallet, 4);
  // No hook keeps a 5- or 10-minute timer of its own for these panels.
  for (const file of ["live/overview.ts", "live/programme.ts", "live/Shell.tsx"]) assert.ok(!/5 \* 60_000|10 \* 60_000|300_000|600_000/.test(read(file)), file);
});

test("returning to the app syncs after 60 s away, or when the last sync is a whole cycle old", () => {
  assert.equal(resumeSyncDue({ leftAt: 0, now: 5_000, lastSyncAt: 0 }), false);
  assert.equal(resumeSyncDue({ leftAt: 0, now: RESUME_MIN_AWAY, lastSyncAt: 0 }), true);
  // Back after 5 s with the last sync 2 minutes old: nothing (it synced every time before, once the last sync was 60 s old).
  assert.equal(resumeSyncDue({ leftAt: 2 * MIN, now: 2 * MIN + 5_000, lastSyncAt: 0 }), false);
  // A run of short trips cannot starve the safety cycle: once the last sync is a cycle old, a return syncs.
  assert.equal(resumeSyncDue({ leftAt: 15 * MIN, now: 15 * MIN + 5_000, lastSyncAt: 0 }), true);
  assert.equal(resumeSyncDue({ leftAt: 0, now: 5_000, lastSyncAt: undefined }), true, "never synced");
  assert.equal(resumeSyncDue({ leftAt: undefined, now: 5_000, lastSyncAt: 0 }), false, "never left");
});

test("a return after 60 s away is an event for every panel too: its sync moves every lane and the labels", () => {
  // App.tsx runs the return's light sync (it owns the gate); the shell hears that it landed (`resumedAt`) and moves every
  // lane and the time of the last sync, as for its own syncs, so the side panels and the labels read with it.
  const app = read("live/App.tsx");
  assert.match(app, /reload\(\{ background: true, light: true \}\)\.then\(\(\) => setResumedAt\(Date\.now\(\)\)\)/);
  assert.match(app, /resumedAt=\{resumedAt\}/);
  const shell = read("live/Shell.tsx");
  const landed = shell.slice(shell.indexOf("// The return's light sync landed"), shell.indexOf("// The return's light sync landed") + 900);
  assert.ok(landed.length > 0, "the shell follows the return's sync");
  assert.match(landed, /lanesAfterSync\(current, \{ kind: "light" \}, resumedAt\)/);
  assert.match(landed, /setSyncedNow\(resumedAt\)/);
  // Followed while rendering (as `seenOrders`), not in an effect: CI's lint rejects a setState straight in an effect.
  assert.match(landed, /if \(resumedAt !== undefined && resumedAt !== seenResume\) \{ setSeenResume\(resumedAt\);/);
});

test("the availability labels follow the syncs and the screen opening, never a timer of their own", () => {
  const status = { at: 10 * MIN, loading: false, failures: 0 };
  // A sync (or the screen opening) after the labels were read, and they are older than their lifetime: read them.
  assert.equal(labelsDue(status, 10 * MIN + labelLifetime, true, 10 * MIN + 1), true);
  assert.equal(labelsDue(status, 10 * MIN + labelLifetime - 1, true, 10 * MIN + 1), false, "younger than their lifetime");
  assert.equal(labelsDue(status, 60 * MIN, true, 10 * MIN), false, "no sync since they were read: no read, however old");
  assert.equal(labelsDue(status, 60 * MIN, false, 59 * MIN), false, "not visible");
  assert.equal(labelsDue({ ...status, loading: true }, 60 * MIN, true, 59 * MIN), false);
  assert.equal(labelsDue({ ...status, failures: 1 }, 60 * MIN, true, 59 * MIN), false, "a failure has its own retry");
  assert.equal(labelsDue({ ...status, at: 0 }, 60 * MIN, true, 59 * MIN), false, "never read: the catalogue reads them");
  // The copy on the phone is rewritten at most once per safety cycle when nothing but `checked_at` moved.
  assert.equal(LABELS_COPY_EVERY, SYNC_INTERVAL.base);
  const old = { checked_at: "a", products: { p: 1 }, multi_provinces: [] };
  assert.equal(settleLabels(old, { ...old, checked_at: "b" }, 0, LABELS_COPY_EVERY - 1).write, false);
  assert.equal(settleLabels(old, { ...old, checked_at: "b" }, 0, LABELS_COPY_EVERY).write, true);
  // Shell: no setTimeout for the labels, and they are read when a sync lands or their screen opens.
  const shell = read("live/Shell.tsx");
  const labels = shell.slice(shell.indexOf("const labelStatus = useLabelRefresh();"), shell.indexOf("// The staged load (workspaceLoad.ts)"));
  assert.ok(labels.includes("labelsDue(") && labels.includes("syncedNow"), "the labels follow the last sync");
  assert.ok(!labels.includes("setTimeout("), "no label timer");
});

test("connection events: lost and regained from NetInfo or the browser, without reachability polling", () => {
  assert.equal(connectionChange(undefined, true), null, "the first reading online is no event");
  assert.equal(connectionChange(undefined, false), "lost", "opened without a connection");
  assert.equal(connectionChange(true, false), "lost");
  assert.equal(connectionChange(false, true), "regained");
  assert.equal(connectionChange(true, true), null);
  assert.equal(connectionChange(false, false), null);
  const events: string[] = [];
  const feed = createConnectionWatch((change) => events.push(change));
  for (const reading of [true, null, true, false, null, false, true, true]) feed(reading);
  assert.deepEqual(events, ["lost", "regained"], "unknown readings are skipped; wifi → mobile data is no event");
  // NetInfo readings: Android's own validation (no request from the app); a network it has not validated is checked once
  // rather than declared lost (sync-review.test.ts); iOS without NetInfo's probe trusts isConnected.
  assert.equal(readingOnline({ isConnected: false, isInternetReachable: null }, "android"), false);
  assert.equal(readingOnline({ isConnected: true, isInternetReachable: false }, "android"), "unverified");
  assert.equal(readingOnline({ isConnected: true, isInternetReachable: true }, "android"), true);
  assert.equal(readingOnline({ isConnected: true, isInternetReachable: null }, "android"), true);
  assert.equal(readingOnline({ isConnected: null, isInternetReachable: null }, "android"), null);
  assert.equal(readingOnline({ isConnected: true, isInternetReachable: false }, "ios"), true);
  // No hidden periodic connectivity check: NetInfo's own HTTP reachability probe is off.
  assert.equal(NETINFO_CONFIG.reachabilityShouldRun(), false);
  assert.equal(NETINFO_CONFIG.useNativeReachability, true);
  assert.equal(NETINFO_CONFIG.shouldFetchWiFiSSID, false);
  const wiring = read("live/connection.ts");
  assert.match(wiring, /NetInfo\.configure\(NETINFO_CONFIG\)/);
  assert.match(wiring, /NetInfo\.addEventListener\(/);
  assert.ok(!/NetInfo\.fetch\(|NetInfo\.refresh\(|setInterval\(|setTimeout\(/.test(wiring), "events only");
  assert.match(wiring, /addEventListener\("online"/);
  assert.match(wiring, /addEventListener\("offline"/);
  // The same NetInfo as the captain app (apps/captain/package.json, 12.0.1 on 19 December 2026). The version is written
  // here rather than read from the captain app, so the marketer checks do not have to rerun on every captain change.
  const marketer = JSON.parse(pkg("package.json"));
  assert.equal(marketer.dependencies["@react-native-community/netinfo"], "12.0.1");
});

test("Shell: one safety cycle in the foreground on every tab, woken by the connection, and no offline probe", () => {
  const shell = read("live/Shell.tsx");
  const cycles = shell.match(/createSyncScheduler\(\{ \.\.\.([A-Z_]+),/g) ?? [];
  assert.deepEqual(cycles.map((c) => c.split("...")[1].replace(",", "")).sort(), ["SEND_CONFIRMATION", "SYNC_INTERVAL"]);
  const cycle = shell.slice(shell.indexOf("const cycle = createSyncScheduler("), shell.indexOf("// A notification syncs only its lane"));
  assert.ok(!/tab !== "orders"|\[offline, tab\]/.test(cycle), "not only on «الرئيسية» and «طلباتي»");
  assert.ok(cycle.includes("watchConnection("), "the connection events wake it");
  assert.match(cycle, /regained: \(\) => \{ if \(mounted\.current\) setNetDown\(false\); cycle\.online\(\); \}/);
  assert.match(cycle, /lost: \(\) =>/);
  assert.match(cycle, /else cycle\.hide\(\)/, "nothing runs while the app is hidden");
  assert.ok(!/OFFLINE_PROBE|const probe = createSyncScheduler/.test(shell));
});

test("access_revoked: a silent push reaches the shell and syncs at once through the session check", () => {
  const shell = read("live/Shell.tsx");
  const listener = shell.slice(shell.indexOf("notifications.listenDestinations("), shell.indexOf("// Back: the phone's button"));
  assert.match(listener, /\(\) => accessRevoked\(\)/, "the third handler is the revocation");
  assert.match(shell, /const accessRevoked = useCallback\(\(\) => \{ void syncRef\.current\(\{ background: false \}\)/);
  const push = read("live/push.ts");
  assert.match(push, /listenDestinations\(onOpen: \(target: NotificationDestination\) => void, onReceived: \(target\?: NotificationDestination\) => void, onRevoked\?: \(\) => void\)/);
  assert.match(push, /tracking\.listen\(onOpen, onReceived, onRevoked\)/);
  assert.match(push, /push\.acceptedSignal\(/, "an expo-delivered signal is checked against the binding too");
  const tracking = read("live/tracking.ts");
  assert.match(tracking, /event\?\.kind === "access_revoked"/);
  assert.match(tracking, /marketer_enable_access_signal/, "an installation that understands the signal says so");
  const service = pkg("modules/marketer-tracking/android/src/main/java/net/naturecare/marketer/tracking/MarketerPushService.kt");
  const revoked = service.slice(service.indexOf('"access_revoked"'));
  assert.ok(revoked.length > 0 && revoked.indexOf("MarketerTrackingModule.revoked()") < revoked.indexOf("TrackingPresentation"),
    "the signal shows no notification");
});
