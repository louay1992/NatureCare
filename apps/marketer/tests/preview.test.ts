import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveServer } from "../src/live/config.ts";
import { PreviewController, type PreviewDriver } from "../src/live/preview/controller.ts";
const require = createRequire(import.meta.url);
const base = JSON.parse(readFileSync(new URL("../app.json", import.meta.url), "utf8")).expo;
const previewConfig = require("../build/preview-config.cjs");
const backend = require("../../../config/shared-preview.public.json");
const project = require("../preview-project.json");
const url = backend.supabaseUrl;
const key = backend.supabaseAnonKey;
const env = { EXPO_PUBLIC_MARKETER_PREVIEW: "1", EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_KEY: key, MARKETER_PREVIEW_EXPO_PROJECT_ID: project.projectId };

test("preview cannot fall back to production at build time or at runtime", () => {
  for (const settings of [
    { ...env, EXPO_PUBLIC_SUPABASE_URL: "" },
    { ...env, EXPO_PUBLIC_SUPABASE_KEY: "" },
    { ...env, EXPO_PUBLIC_SUPABASE_URL: "https://kppfaheorfkpifihjcpw.supabase.co" },
    { ...env, EXPO_PUBLIC_SUPABASE_URL: "http://abcdefghijklmnopqrst.supabase.co" },
    { ...env, EXPO_PUBLIC_SUPABASE_KEY: "sb_secret_ABCDEFGHIJKLMNOPQRSTUVWX" },
    { ...env, EXPO_PUBLIC_ACCEPTANCE_LOCAL: "1" },
  ]) {
    assert.throws(() => previewConfig(base, settings));
    assert.throws(() => resolveServer(settings));
  }
  assert.throws(() => previewConfig(base, { ...env, MARKETER_PREVIEW_EXPO_PROJECT_ID: "not-a-project-id" }));
  assert.throws(() => previewConfig(base, { ...env, MARKETER_PREVIEW_EXPO_PROJECT_ID: "12345678-1234-1234-1234-123456789012" }));
  assert.throws(() => previewConfig(base, { ...env, MARKETER_PREVIEW_EXPO_OWNER: "unreviewed-owner" }));
  assert.throws(() => previewConfig(base, { ...env, EXPO_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co" }));
  assert.throws(() => previewConfig(base, { ...env, EXPO_PUBLIC_SUPABASE_KEY: "sb_publishable_ABCDEFGHIJKLMNOPQRSTUVWX" }));
  const server = resolveServer(env);
  assert.equal(server.production, false);
  assert.equal(server.url, url);
  assert.match(server.sessionKey, /-preview-/);
  assert.notEqual(server.sessionKey, resolveServer({ EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_KEY: key }).sessionKey);
});

test("preview keeps the source version but has an isolated identity, feed and native compatibility", () => {
  const config = previewConfig(base, env);
  assert.equal(config.version, base.version);
  assert.equal(config.android.versionCode, base.android.versionCode);
  assert.equal(config.android.package, "net.naturecare.marketer.preview");
  assert.notEqual(config.scheme, base.scheme);
  assert.equal(config.updates.requestHeaders["expo-channel-name"], "marketer-preview");
  assert.equal(config.updates.checkAutomatically, "NEVER");
  assert.equal(config.updates.codeSigningCertificate, "./certs/preview-ota.pem");
  assert.deepEqual(config.updates.codeSigningMetadata, { keyid: "marketer-preview-20261201", alg: "rsa-v1_5-sha256" });
  assert.deepEqual(config.runtimeVersion, { policy: "fingerprint" });
  assert.equal(base.android.package, "net.naturecare.marketer");
  assert.equal(previewConfig(base, { ...env, MARKETER_PREVIEW_BUILD_NUMBER: String(base.android.versionCode) }).android.versionCode, base.android.versionCode);
  assert.throws(() => previewConfig(base, { ...env, MARKETER_PREVIEW_BUILD_NUMBER: String(base.android.versionCode + 1) }));
  assert.throws(() => previewConfig(base, { ...env, MARKETER_PREVIEW_BUILD_NUMBER: "-1" }));
});

test("the owner-created Expo project is pinned without requiring a personal API token", () => {
  const config = previewConfig(base, { ...env, MARKETER_PREVIEW_EXPO_PROJECT_ID: "" });
  assert.equal(config.extra.eas.projectId, "65234e7b-9d0b-4d9d-b3c1-f68b2b71dee4");
  assert.equal(config.owner, "louaydars-team");
  assert.equal(config.slug, "louay-darweesh");
});

test("the actual Expo config refuses production Firebase in a preview", () => {
  const dir = mkdtempSync(join(tmpdir(), "marketer-preview-"));
  const google = join(dir, "firebase.json");
  const saved = { ...process.env };
  try {
    Object.assign(process.env, env, { GOOGLE_SERVICES_FILE: google });
    const config = require("../app.config.js");
    assert.throws(() => config({ config: base }), /own Firebase/);
    const firebase = (name: string) => JSON.stringify({ project_info: { project_id: "naturecare-a7173" }, client: [{ client_info: { android_client_info: { package_name: name } } }] });
    writeFileSync(google, firebase("net.naturecare.marketer"));
    assert.throws(() => config({ config: base }), /Firebase/);
    writeFileSync(google, firebase("net.naturecare.marketer.preview"));
    assert.throws(() => config({ config: base }), /reviewed public client/);
    writeFileSync(google, readFileSync(new URL("../firebase-preview.public.json", import.meta.url), "utf8"));
    const preview = config({ config: base });
    assert.equal(preview.extra.firebaseConfigured, true);
    assert.equal(preview.android.package, "net.naturecare.marketer.preview");
    process.env.EXPO_PUBLIC_SOURCE_COMMIT = "a".repeat(40);
    const first = config({ config: base });
    process.env.EXPO_PUBLIC_SOURCE_COMMIT = "b".repeat(40);
    assert.deepEqual(config({ config: base }).extra, first.extra, "JS source revisions must not change fingerprinted preview config");
    assert.equal(first.extra.sourceCommit, undefined);
    assert.equal(first.plugins.find((plugin: unknown[]) => Array.isArray(plugin) && String(plugin[0]).includes("diagnostics-native"))[1].environment, "preview");

    delete process.env.EXPO_PUBLIC_MARKETER_PREVIEW;
    writeFileSync(google, firebase("net.naturecare.marketer"));
    const production = config({ config: base });
    assert.equal(production.android.package, base.android.package);
    assert.equal(production.scheme, base.scheme);
    assert.deepEqual(production.updates, { enabled: false });
  } finally {
    for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
    Object.assign(process.env, saved);
    rmSync(dir, { recursive: true, force: true });
  }
});

function driver(patch: Partial<PreviewDriver> = {}) {
  let reloads = 0;
  return { get reloads() { return reloads; }, value: {
    enabled: () => true,
    check: async () => ({ isAvailable: true }),
    fetch: async () => ({ isNew: true }),
    reload: async () => { reloads++; },
    ...patch,
  } };
}
test("download never reloads; only a separate ready-state action can restart", async () => {
  const d = driver(), c = new PreviewController(d.value);
  await c.restart();
  assert.equal(d.reloads, 0);
  await c.check();
  assert.equal(c.snapshot().phase, "ready");
  assert.equal(d.reloads, 0);
  await c.restart();
  assert.equal(d.reloads, 1);
});
test("rapid checks share one operation; failures can be retried", async () => {
  let checks = 0;
  let release!: () => void;
  const waiting = new Promise<void>((done) => { release = done; });
  const d = driver({ check: async () => { checks++; await waiting; return { isAvailable: true }; }, fetch: async () => { throw Error("offline"); } });
  const c = new PreviewController(d.value);
  const first = c.check();
  await c.check();
  assert.equal(checks, 1);
  release(); await first;
  assert.equal(c.snapshot().phase, "error");
  await c.restart();
  assert.equal(d.reloads, 0);
  await c.check();
  assert.equal(checks, 2);
});
test("no-update, failed fetch and disabled runtimes never offer an apply action", async () => {
  for (const [patch, expected] of [
    [{ enabled: () => false }, "error"],
    [{ check: async () => ({ isAvailable: false }) }, "current"],
    [{ fetch: async () => ({ isNew: false }) }, "error"],
  ] as const) {
    const d = driver(patch), c = new PreviewController(d.value);
    await c.check(); await c.restart();
    assert.equal(c.snapshot().phase, expected);
    assert.equal(d.reloads, 0);
  }
});
test("rollback directives prepare a controlled return to the embedded build", async () => {
  const d = driver({ check: async () => ({ isAvailable: false, isRollBackToEmbedded: true }), fetch: async () => ({ isNew: false, isRollBackToEmbedded: true }) });
  const c = new PreviewController(d.value);
  await c.check();
  assert.equal(c.snapshot().phase, "ready");
  assert.equal(d.reloads, 0);
});
