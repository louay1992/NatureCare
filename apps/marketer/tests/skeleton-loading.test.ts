import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldAnnounce, skeletonSheen } from "../../../packages/naturecare-ui/src/skeletonRules.ts";
import { cachedWorkspaceUsable, createWorkspaceRequests, fillParts, finishPart, idleParts, roleConfirmed, startParts, workspaceSessionId } from "../src/live/workspaceLoad.ts";
import { productLink } from "../src/live/productLink.ts";

// Loading templates: the shimmer's tone per theme, one announcement per wait, and the staged load of the workspace
// (profile first, then the catalogue and the orders, each on its own).

test("the shimmer is a soft white band: brighter on light surfaces, faint on dark ones", () => {
  const light = skeletonSheen(true);
  const dark = skeletonSheen(false);
  assert.equal(light[0], "rgba(255,255,255,0)");
  assert.equal(light[2], "rgba(255,255,255,0)");
  assert.match(light[1], /0\.55\)$/);
  assert.match(dark[1], /0\.07\)$/);
});

test("a screen reader hears that a region is loading once, not once per template", () => {
  assert.equal(shouldAnnounce("جارٍ تحميل الطلبات", 10_000), true);
  assert.equal(shouldAnnounce("جارٍ تحميل الطلبات", 10_500), false, "the same wait, a second template");
  assert.equal(shouldAnnounce("جارٍ تحميل المنتج", 10_600), true, "another region");
  assert.equal(shouldAnnounce("جارٍ تحميل الطلبات", 13_000), true, "a later wait");
});

test("the first load waits on both parts; a part already on screen never goes back to a template", () => {
  assert.deepEqual(startParts({ catalog: false, orders: false }), { catalog: { loading: true }, orders: { loading: true }, refreshing: [] });
  assert.deepEqual(startParts({ catalog: true, orders: false }), { catalog: { loading: false }, orders: { loading: true }, refreshing: [] });
  assert.deepEqual(startParts({ catalog: true, orders: true }, true), { catalog: { loading: false }, orders: { loading: false }, refreshing: ["catalog", "orders"] },
    "opened with the copy kept on the phone: the data stays, with a light refresh indicator");
});

test("each part lands on its own, and a failed part keeps its message for its own region", () => {
  let parts = startParts({ catalog: false, orders: false });
  parts = finishPart(parts, "orders");
  assert.deepEqual(parts.orders, { loading: false });
  assert.equal(parts.catalog.loading, true, "the catalogue is still on its way");
  parts = finishPart(parts, "catalog", "تعذّر تحميل المنتجات.");
  assert.deepEqual(parts.catalog, { loading: false, error: "تعذّر تحميل المنتجات." });
  assert.deepEqual(startParts({ catalog: false, orders: true }).catalog, { loading: true }, "a retry clears the message");
});

test("the refresh indicator stays until both parts have answered", () => {
  let parts = startParts({ catalog: true, orders: true }, true);
  parts = finishPart(parts, "catalog");
  assert.deepEqual(parts.refreshing, ["orders"]);
  parts = finishPart(parts, "orders", "تعذّر تحديث الطلبات.");
  assert.deepEqual(parts.refreshing, []);
  assert.equal(parts.orders.error, undefined, "a part already on screen keeps its data; the shell reports the failed refresh beside it");
  assert.deepEqual(idleParts, { catalog: { loading: false }, orders: { loading: false }, refreshing: [] });
});

test("the workspace copy requires an approved account, a live session and verified access", () => {
  const now = Date.UTC(2026, 11, 7);
  const kept = { at: now - 60_000, sessionId: "verified", snapshot: { profile: { membership: "approved", must_change_password: false } } };
  const session = { id: "verified", expiresAt: now / 1000 + 600, verified: false };
  assert.equal(cachedWorkspaceUsable(kept, session, now), true, "the same verified session is temporarily offline");
  assert.equal(cachedWorkspaceUsable(kept, { ...session, id: "new" }, now), false);
  assert.equal(cachedWorkspaceUsable(kept, { ...session, id: "new", verified: true }, now), true);
  assert.equal(cachedWorkspaceUsable({ ...kept, sessionId: undefined }, session, now), false, "older copies require a live check");
  assert.equal(cachedWorkspaceUsable({ ...kept, sessionId: undefined }, { ...session, verified: true }, now), true);
  assert.equal(cachedWorkspaceUsable(kept, { ...session, expiresAt: now / 1000 - 1 }, now), false, "an expired session");
  assert.equal(cachedWorkspaceUsable(null, session, now), false);
  assert.equal(cachedWorkspaceUsable({ ...kept, snapshot: { profile: { membership: "pending" } } }, session, now), false);
  assert.equal(cachedWorkspaceUsable({ ...kept, snapshot: { profile: { membership: "approved", must_change_password: true } } }, session, now), false);
});

test("a refreshed access token retains its workspace session identity", () => {
  const token = (session_id: unknown, exp: number) => `header.${Buffer.from(JSON.stringify({ session_id, exp })).toString("base64url")}.signature`;
  assert.equal(workspaceSessionId(token("s1", 100)), workspaceSessionId(token("s1", 200)));
  assert.notEqual(workspaceSessionId(token("s1", 100)), workspaceSessionId(token("s2", 100)));
  for (const value of [undefined, "broken", "header.invalid.signature", token(null, 100)]) assert.equal(workspaceSessionId(value), undefined);
});

test("automatic refreshes share a workspace request and an explicit refresh replaces obsolete work", async () => {
  const loads = createWorkspaceRequests();
  const started: AbortSignal[] = [];
  const first = loads.run((signal) => {
    started.push(signal);
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(Error("aborted")), { once: true }));
  });
  await Promise.resolve();
  assert.equal(loads.run(async () => assert.fail("duplicate background request"), true), first);
  const second = loads.run(async (signal) => { started.push(signal); });
  assert.equal(started[0].aborted, true);
  assert.equal(loads.run(async () => assert.fail("duplicate replacement"), true), second);
  await Promise.all([first, second]);
  assert.equal(started.length, 2);
  assert.equal(started[1].aborted, false);
});

test("ending a session cancels its workspace load without joining a later session", async () => {
  const loads = createWorkspaceRequests();
  const old = loads.run(async () => assert.fail("load started for the ended session"));
  loads.cancel();
  const latest = loads.run(async () => {});
  await assert.rejects(old, { name: "AbortError" });
  await latest;
});

test("a wait retry runs beside the loads: it joins one in flight, never becomes one, and any new load or the end cancels it", async () => {
  const loads = createWorkspaceRequests();
  assert.equal(loads.busy(), false);
  // A load in flight reads the catalogue too: the retry joins it rather than asking again.
  const first = loads.run(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
  assert.equal(loads.busy(), true);
  assert.equal(loads.side(async () => assert.fail("a second catalogue read beside the load")), first);
  await first;
  assert.equal(loads.busy(), false);
  // Alone, the retry is not a load: an automatic reload meanwhile is not joined to it (it would lose its session,
  // profile and orders), it starts its own and cancels the retry, which it covers.
  const signals: AbortSignal[] = [];
  const retry = loads.side((signal) => { signals.push(signal); return new Promise<void>((_, reject) => signal.addEventListener("abort", () => reject(Object.assign(Error("cancelled"), { name: "AbortError" })), { once: true })); });
  await Promise.resolve();
  assert.equal(loads.busy(), false, "a retry is never the active load");
  let reloaded = false;
  const next = loads.run(async () => { reloaded = true; }, true);
  await next;
  assert.equal(reloaded, true, "the automatic reload ran in full");
  assert.equal(signals[0].aborted, true);
  await assert.rejects(retry, { name: "AbortError" });
  // A sign-out (cancel) stops a retry too.
  const late: AbortSignal[] = [];
  const again = loads.side((signal) => { late.push(signal); return new Promise<void>((_, reject) => signal.addEventListener("abort", () => reject(Error("cancelled")), { once: true })); });
  await Promise.resolve();
  loads.cancel();
  assert.equal(late[0].aborted, true);
  await assert.rejects(again);
});

test("a product link opens that product: web query, path, or the app's scheme", () => {
  const id = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
  assert.equal(productLink(`https://marketer.naturecare.app/?product=${id}`), id);
  assert.equal(productLink(`https://marketer.naturecare.app/product/${id}`), id);
  assert.equal(productLink(`naturecare-marketer://product/${id}`), id);
  assert.equal(productLink(`https://marketer.naturecare.app/?product=${id.toUpperCase()}`), id, "kept in one case");
  assert.equal(productLink("https://marketer.naturecare.app/?product=not-an-id"), null);
  assert.equal(productLink("https://marketer.naturecare.app/orders"), null);
  assert.equal(productLink(""), null);
  assert.equal(productLink(null), null);
});

test("the copy kept on the phone never opens a section of a role the server has not confirmed in this run", () => {
  assert.equal(roleConfirmed(undefined, "u1", "supervisor"), false, "opened from the kept copy: the server has not answered yet");
  assert.equal(roleConfirmed({ owner: "u1", role: "manager" }, "u1", "supervisor"), false, "the kept copy names an older role");
  assert.equal(roleConfirmed({ owner: "u2", role: "supervisor" }, "u1", "supervisor"), false, "another account's answer");
  assert.equal(roleConfirmed({ owner: "u1", role: "supervisor" }, "u1", "supervisor"), true);
});

test("the supervisor's «إعلاناتي» asks the server only once her role is confirmed", async () => {
  const { readFileSync } = await import("node:fs");
  const app = readFileSync(new URL("../src/live/App.tsx", import.meta.url), "utf8");
  assert.match(app, /canRequestAds=\{roleConfirmed\(confirmedRole, session\.user\.id, "supervisor"\)\}/);
  assert.match(app, /setConfirmedRole\(\{ owner: user, role: profile\.role \}\)/);
});

test("the copy kept on the phone, read after her profile, fills only the parts the server has not answered", () => {
  const waiting = startParts({ catalog: false, orders: false });
  const both = fillParts(waiting, { catalog: false, orders: false });
  assert.deepEqual(both, { catalog: { loading: false }, orders: { loading: false }, refreshing: ["catalog", "orders"] });
  assert.deepEqual(finishPart(finishPart(both, "orders"), "catalog"), idleParts);
  assert.deepEqual(fillParts(finishPart(waiting, "orders"), { catalog: false, orders: true }),
    { catalog: { loading: false }, orders: { loading: false }, refreshing: ["catalog"] }, "an answered part is left alone");
  assert.deepEqual(fillParts(finishPart(waiting, "orders", "x"), { catalog: false, orders: false }),
    { catalog: { loading: false }, orders: { loading: false }, refreshing: ["catalog"] }, "a failed part shows the copy, not an endless refresh");
});

test("a kept copy that lands after the connection was lost starts the offline mode, as one that landed before", async () => {
  const { readFileSync } = await import("node:fs");
  const app = readFileSync(new URL("../src/live/App.tsx", import.meta.url), "utf8");
  const load = app.slice(app.indexOf("// The copy kept on the phone may be read after her profile answered"), app.indexOf("const reload = useCallback("));
  // The reads end first: the loss is remembered for the copy still being read; the copy lands first: its time is shown now.
  assert.match(load, /if \(connectionLost\) setCachedAt\(kept\.at\);/);
  assert.match(load, /if \(problem instanceof ServerError && problem\.connection\) \{\s*connectionLost = true;\s*const kept = onScreen\(\)\.kept;\s*if \(kept !== undefined\) setCachedAt\(kept\);/);
});
