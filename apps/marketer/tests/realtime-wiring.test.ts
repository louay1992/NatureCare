// The marketer app's Realtime wiring (spec 1.4, C1.8): the client's socket retries with the shared jittered back-off, the
// rooms use #493's connection watch (no new native module), and the web update check is event-driven with a 6 h cycle on
// the shared sync scheduler instead of a 30-minute interval.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WEB_CHECK } from "../src/live/updates/webCheck.ts";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const kit = (path: string) => readFileSync(new URL("../../../packages/naturecare-ui/src/" + path, import.meta.url), "utf8");

test("the supabase client's socket retries with the kit's jittered back-off; the heartbeat stays the default", () => {
  const api = read("live/api.ts");
  assert.match(api, /realtime: liveRealtimeOptions\(\)/);
  assert.doesNotMatch(api, /heartbeatIntervalMs/);
});

test("the rooms' transport and network: the app's client, and the connection watch of the sync scheduler", () => {
  const wiring = read("live/realtime.ts");
  assert.match(wiring, /createSupabaseTransport\(/);
  assert.match(wiring, /networkFromWatch\(watchConnection\)/);
  assert.doesNotMatch(wiring, /setInterval|setTimeout/, "events only");
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const natives = Object.keys(pkg.dependencies).filter((name) => /netinfo|realtime|websocket/i.test(name));
  assert.deepEqual(natives, ["@react-native-community/netinfo"], "no native module beyond #493's NetInfo");
});

test("the web update check: open, return to the app, the connection back, a new worker, and a 6 h cycle", () => {
  assert.equal(WEB_CHECK.gapMs, 10 * 60_000);
  assert.deepEqual(WEB_CHECK.cycle, { base: 6 * 3_600_000, max: 6 * 3_600_000, jitter: 0.1, onlineDelay: 5_000 });
  const updates = read("live/updates/Updates.tsx");
  assert.doesNotMatch(updates, /setInterval/);
  assert.doesNotMatch(updates, /30 \* 60 \* 1000/);
  assert.match(updates, /createSyncScheduler\(\{ \.\.\.WEB_CHECK\.cycle/);
  assert.match(updates, /onWorkerUpdate\(/);
  assert.match(updates, /watchConnection\(/);
  assert.match(updates, /AppState\.addEventListener\("change"/);
});

test("the kit hook passes the legacy period and lets a host hide a peer's dots when her message lands", () => {
  const hook = kit("live/useLiveChannel.ts");
  assert.match(hook, /legacyMs/);
  assert.match(hook, /peerSpoke/);
});
