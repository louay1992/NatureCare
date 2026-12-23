import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LAUNCH_COPY_MS, launchCopy, readableOffline } from "../src/domain/model.ts";
import type { Snapshot } from "../src/domain/types.ts";

// A launch opens on the phone's own copy, read-only, while the full load reads (docs/captain-realtime-performance.ar.md).
const now = Date.parse("2026-12-24T07:00:00Z"), hour = 3600_000;
const captain = { id: "c1", name: "محمد", active: true, warehouse_id: "w1" } as Snapshot["captain"];
const access = (at: number, over = {}) => ({ schema: 1, allowed: true, configured: false, checked_at: new Date(at).toISOString(), ...over }) as Snapshot["subscription"];
const saved = (age: number, over: Partial<Snapshot> = {}) => ({ owner: "u1", captain, orders: [{ id: "o1", captain_id: "c1" }], stock: [], payments: [], balance: { balance: 100 },
  settings: {}, prices: [], notifications: [], subscription: access(now - age), savedAt: now - age, tokenUntil: now - age + hour, ...over }) as unknown as Snapshot;
const confirmed = { owner: "u1", captain: { ...captain, name: "محمد الجديد" }, subscription: access(now), tokenUntil: now + hour };

test("last night's copy opens the morning launch with the access of now and names its own time", () => {
  const copy = launchCopy(saved(10 * hour), confirmed, now);
  assert.ok(copy);
  assert.equal(copy.keptAt, now - 10 * hour, "the time its lists were last confirmed");
  assert.equal(copy.savedAt, now);
  assert.equal(copy.captain.name, "محمد الجديد", "the captain as the server has him now");
  assert.equal(readableOffline(copy, "u1", now), true);
  assert.equal(copy.orders.length, 1);
});

test("the copy keeps its first time when it is shown again before any load", () => {
  assert.equal(launchCopy(saved(hour, { keptAt: now - 5 * hour }), confirmed, now)?.keptAt, now - 5 * hour);
});

test("another account, captain or warehouse, a foreign order, an old copy or a clock moved back waits for the server", () => {
  assert.equal(launchCopy(saved(hour, { owner: "u2" }), confirmed, now), null);
  assert.equal(launchCopy(saved(hour, { captain: { ...captain, id: "c2" } }), confirmed, now), null);
  assert.equal(launchCopy(saved(hour, { captain: { ...captain, warehouse_id: "w2" } }), confirmed, now), null);
  assert.equal(launchCopy(saved(hour, { orders: [{ id: "o9", captain_id: "c2" }] as Snapshot["orders"] }), confirmed, now), null);
  assert.equal(launchCopy(saved(LAUNCH_COPY_MS + 1), confirmed, now), null);
  assert.equal(launchCopy(saved(-hour), confirmed, now), null);
});

test("a stopped subscription, an inactive captain or a finished session never opens the copy", () => {
  assert.equal(launchCopy(saved(hour), { ...confirmed, subscription: access(now, { allowed: false }) }, now), null);
  assert.equal(launchCopy(saved(hour), { ...confirmed, captain: { ...captain, active: false } }, now), null);
  assert.equal(launchCopy(saved(hour), { ...confirmed, tokenUntil: now - 1 }, now), null);
});

// React Native cannot run here: the hook's order of steps is checked in its source, and in a browser by hand.
const hook = readFileSync(new URL("../src/services/useCaptain.ts", import.meta.url), "utf8");
test("the copy opens only after the access and the captain are confirmed, and never over the server's data", () => {
  const steps = ["await api.access()", "await api.profile(session)", "void openCopy(session, captain, subscription)", "await api.load(session, captain, subscription)", "landed = true;"];
  const at = steps.map((step) => hook.lastIndexOf(step, hook.indexOf("const latest = await client.auth.getSession()")));
  assert.ok(at.every((x) => x > 0), JSON.stringify(at));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.match(hook, /const wanted = \(\) => !landed && !current\.current && !blocked\.current/);
  assert.match(hook, /setReadonly\(true\);\s*setError\(""\);\s*setStopped\(null\);\s*setOpening\(true\);\s*assign\(copy\);/);
});
test("the live channel never starts from the phone's copy, so the 20 s refresh keeps asking until a full load lands", () => {
  assert.match(hook, /const captainId = snapshot && snapshot\.keptAt === undefined \? snapshot\.captain\.id : undefined;/);
  assert.match(hook, /const memory = phoneCopy\.current \?\? current\.current;/, "a failed load judges the copy by its own lease");
});
test("a full load that failed over confirmed data unlocks by itself once the server answers", () => {
  assert.match(hook, /if \(unconfirmed\.current && online\.current && s && scope && liveRef\.current\.canRead\(scope\)\) void renewLeaseRef\.current\(\);/);
});
