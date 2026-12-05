import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { metaLoginManifest } = require("../plugins/meta-login.js");
const app = require("../app.json");

type Node = { $: Record<string, string> };
const manifest = () => ({ manifest: { $: {}, "uses-permission": [{ $: { "android:name": "android.permission.INTERNET" } }],
  application: [{ activity: [{ $: { "android:name": ".MainActivity" } }], "meta-data": [] as Node[] }] } });
const names = (nodes: Node[], node = "remove") => nodes.filter((n) => n.$["tools:node"] === node).map((n) => n.$["android:name"]);

test("the Facebook SDK only opens the consent screen: no auto start, app events, advertiser ID or browser login", () => {
  const out = metaLoginManifest(manifest()).manifest;
  const application = out.application[0];
  assert.deepEqual(application["meta-data"].map((m: Node) => [m.$["android:name"], m.$["android:value"]]), [
    ["com.facebook.sdk.AutoInitEnabled", "false"],
    ["com.facebook.sdk.AutoLogAppEventsEnabled", "false"],
    ["com.facebook.sdk.AdvertiserIDCollectionEnabled", "false"],
  ]);
  assert.deepEqual(names(application.provider), ["com.facebook.internal.FacebookInitProvider"]);
  assert.deepEqual(names(application.activity), ["com.facebook.CustomTabMainActivity", "com.facebook.CustomTabActivity"]);
  assert.ok(names(out["uses-permission"]).includes("com.google.android.gms.permission.AD_ID"));
  assert.ok(out["uses-permission"].some((p: Node) => p.$["android:name"] === "android.permission.INTERNET" && !p.$["tools:node"]));
  assert.equal(application.activity[0].$["android:name"], ".MainActivity");
});

test("running the plugin twice adds nothing", () => {
  const twice = metaLoginManifest(metaLoginManifest(manifest())).manifest;
  assert.equal(twice.application[0]["meta-data"].length, 3);
  assert.equal(twice.application[0].activity.length, 3);
  assert.equal(twice["uses-permission"].length, 6);
});

test("the app config applies the plugin", () => {
  assert.ok(app.expo.plugins.includes("./plugins/meta-login.js"));
});
