import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldAnnounce, skeletonSheen } from "../../../packages/naturecare-ui/src/skeletonRules.ts";
import { cachedWorkspaceUsable, finishPart, idleParts, roleConfirmed, startParts } from "../src/live/workspaceLoad.ts";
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

test("the copy kept on the phone opens the workspace only for an approved account with a live session", () => {
  const now = Date.UTC(2026, 11, 7);
  const kept = { at: now - 60_000, snapshot: { profile: { membership: "approved", must_change_password: false } } };
  assert.equal(cachedWorkspaceUsable(kept, now / 1000 + 600, now), true);
  assert.equal(cachedWorkspaceUsable(kept, now / 1000 - 1, now), false, "an expired session");
  assert.equal(cachedWorkspaceUsable(null, now / 1000 + 600, now), false);
  assert.equal(cachedWorkspaceUsable({ ...kept, snapshot: { profile: { membership: "pending" } } }, now / 1000 + 600, now), false);
  assert.equal(cachedWorkspaceUsable({ ...kept, snapshot: { profile: { membership: "approved", must_change_password: true } } }, now / 1000 + 600, now), false);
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
