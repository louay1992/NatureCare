import assert from "node:assert/strict";
import test from "node:test";
import { channelState, chosenIdentity, groupChannels, keepSaved, readRecord, recordLifetime, selectionKeys, serverAnswer, type ConnectRecord } from "../src/live/ads/connectFlow.ts";

const page = { key: "facebook:223456789", platform: "facebook" as const, name: "NatureCare Official" };
const other = { key: "facebook:323456789", platform: "facebook" as const, name: "صفحة ثانية" };
const linked = { key: "instagram:17841400000000001", platform: "instagram" as const, name: "@naturecare", pageKey: page.key };
const loose = { key: "instagram:17841400000000002", platform: "instagram" as const, name: "@alone" };

test("each Page carries the Instagram account linked to it, and one confirmation saves both", () => {
  const { groups, loose: rest } = groupChannels([linked, other, loose, page]);
  assert.deepEqual(groups.map((group) => [group.page.key, group.instagram?.key]), [[other.key, undefined], [page.key, linked.key]]);
  assert.deepEqual(rest.map((asset) => asset.key), [loose.key]);
  assert.deepEqual(selectionKeys(groups[1]), [page.key, linked.key]);
  assert.deepEqual(selectionKeys(groups[0]), [other.key], "a Page without Instagram is saved alone");
});

test("only a token-shaped answer reaches the server; cancel, missing app and errors never send one", () => {
  assert.deepEqual(serverAnswer({ status: "success", accessToken: "EAAB" + "x".repeat(40) }), { send: { result: "token", accessToken: "EAAB" + "x".repeat(40) } });
  assert.deepEqual(serverAnswer({ status: "success", accessToken: "short" }), { failed: true });
  assert.deepEqual(serverAnswer({ status: "success", accessToken: "x".repeat(20) + " <script>" }), { failed: true });
  assert.deepEqual(serverAnswer({ status: "cancelled" }), { send: { result: "cancelled" } });
  assert.deepEqual(serverAnswer({ status: "unavailable", reason: "app_switch_disabled" }), { unavailable: "app_switch_disabled" });
  assert.deepEqual(serverAnswer({ status: "unavailable" }), { unavailable: "facebook_app_missing" });
  assert.deepEqual(serverAnswer({ status: "error", message: "x" }), { failed: true });
  assert.deepEqual(serverAnswer(null), { failed: true });
});

test("the return point survives the trip to Facebook for her only, and expires before the server attempt", () => {
  const now = Date.now();
  const record: ConnectRecord = { owner: "u1", attemptId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", platform: "instagram",
    origin: { kind: "compose", draftId: "6ec0bd7f-11c0-43da-975e-2a8ad9ebae0b", key: "k", step: 0 }, startedAt: now - 1000, phase: "consent" };
  assert.deepEqual(readRecord(JSON.stringify(record), "u1", now), record);
  assert.equal(readRecord(JSON.stringify(record), "u2", now), null, "another account never resumes it");
  assert.equal(readRecord(JSON.stringify(record), "u1", now + recordLifetime), null);
  assert.equal(readRecord(JSON.stringify({ ...record, origin: { kind: "compose", draftId: "../x", key: "k", step: 0 } }), "u1", now), null);
  assert.equal(readRecord(JSON.stringify({ ...record, phase: "token" }), "u1", now), null);
  assert.equal(readRecord("{", "u1", now), null);
  assert.deepEqual(readRecord(JSON.stringify({ ...record, origin: { kind: "tab", tab: "pages" } }), "u1", now)?.origin, { kind: "tab", tab: "pages" });
});

test("«جاهزة للإعلان» only after the server confirmed; the wizard chooses the channel she asked for", () => {
  assert.equal(channelState("verified"), "ready");
  assert.equal(channelState("pending"), "waiting");
  const saved = [{ key: page.key, pageId: "p1" }, { key: linked.key, pageId: "p2" }];
  assert.equal(chosenIdentity("instagram", saved), "p2");
  assert.equal(chosenIdentity("facebook", saved), "p1");
  assert.equal(chosenIdentity("instagram", [saved[0]]), "p1", "without Instagram the Page is chosen");
});

test("after «تحقّقي من الربط» the wizard chooses the Page she saved last, and keeps the earlier saves", () => {
  const first = [{ key: "facebook:P", pageId: "P" }];
  const second = [{ key: "facebook:Q", pageId: "Q" }, { key: "instagram:Q2", pageId: "Q" }];
  const kept = keepSaved(keepSaved([], first), second);
  assert.deepEqual(kept.map((entry) => entry.key), ["facebook:Q", "instagram:Q2", "facebook:P"]);
  assert.equal(chosenIdentity("facebook", kept), "Q");
  // Saving the same channel again moves it to the front once, without a duplicate.
  assert.deepEqual(keepSaved(kept, first).map((entry) => entry.key), ["facebook:P", "facebook:Q", "instagram:Q2"]);
});
