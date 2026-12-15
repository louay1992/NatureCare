import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { resolveServer } from "../src/live/config.ts";
import { automaticSupervisorUpdates, supervisorUpdateStatus } from "../src/live/updates/supervisorUpdates.ts";

const require = createRequire(import.meta.url);
const base = require("../app.json").expo;
const pin = require("../supervisor-ota.json");
const resolve = require("../app.config.js");
const { supervisorOta } = require("../build/supervisor-ota.cjs");
const { verifySupervisorUpdate } = require("../build/check-supervisor-ota.cjs");
const backend = require("../../../config/shared-preview.public.json");
const live = { EXPO_PUBLIC_APP_VARIANT: "supervisor", EXPO_PUBLIC_SUPERVISOR_CHANNEL: "supervisor-production" };
const preview = { ...live, EXPO_PUBLIC_SUPERVISOR_CHANNEL: "supervisor-preview",
  EXPO_PUBLIC_SUPABASE_URL: backend.supabaseUrl, EXPO_PUBLIC_SUPABASE_KEY: backend.supabaseAnonKey };
const supervisor = require("../build/supervisor-config.cjs")(base, live);

// Exercise the same config Expo loads without a network or project, and restore the object after every test.
function config(env: Record<string, string>, projectId: string | null = randomUUID()) {
  const saved = process.env;
  const previous = pin.projectId;
  try {
    process.env = { ...env } as NodeJS.ProcessEnv;
    pin.projectId = projectId;
    return resolve({ config: base });
  } finally { pin.projectId = previous; process.env = saved; }
}

test("the release candidate targets the supervisor team's reviewed project and channel", () => {
  assert.equal(pin.projectId, "52f741db-aece-442a-8780-3eb15cf7792a");
  const actual = config(live, pin.projectId);
  assert.equal(actual.updates.url, "https://u.expo.dev/" + pin.projectId);
  assert.equal(actual.updates.requestHeaders["expo-channel-name"], "supervisor-production");
  assert.notEqual(actual.extra.eas.projectId, require("../preview-project.json").projectId);
  assert.notEqual(actual.extra.eas.projectId, require("../../captain/preview-project.json").projectId);
});

test("unconfigured APKs are unchanged and requests for an unreviewed supervisor project fail closed", () => {
  assert.deepEqual(config({ EXPO_PUBLIC_APP_VARIANT: "supervisor" }).updates, { enabled: false });
  assert.deepEqual(config({}).updates, { enabled: false });
  for (const id of [null, " ", "not-a-project", require("../preview-project.json").projectId, require("../../captain/preview-project.json").projectId])
    assert.throws(() => config(live, id), /dedicated Expo project/);
  const review = { ...pin, projectId: randomUUID() };
  assert.throws(() => supervisorOta(supervisor, live, { ...review, owner: "foreign" }));
  assert.throws(() => supervisorOta(supervisor, live, { ...review, slug: "marketer" }));
  assert.throws(() => config({ ...live, EAS_PROJECT_ID: randomUUID() }), /dedicated Expo project/);
  assert.throws(() => config({ ...live, EAS_BUILD_PROFILE: "supervisor-preview" }));
});

test("supervisor automatic updates and package identities are separate for each server", () => {
  const projectId = randomUUID();
  for (const env of [preview, live]) {
    const isPreview = env === preview;
    const c = config({ ...env, EXPO_PUBLIC_SOURCE_COMMIT: "a".repeat(40) }, projectId);
    assert.equal(c.owner, "louaydars-team");
    assert.equal(c.slug, "naturecare-supervisor");
    assert.equal(c.android.package, "net.naturecare.supervisor" + (isPreview ? ".preview" : ""));
    assert.equal(c.scheme, "naturecare-supervisor" + (isPreview ? "-preview" : ""));
    assert.equal(c.extra.appVariant, "supervisor");
    assert.equal(c.extra.eas.projectId, projectId);
    assert.equal(c.extra.sourceCommit, undefined, "a JS revision cannot change the native fingerprint");
    assert.deepEqual(c.runtimeVersion, { policy: "fingerprint" });
    assert.equal(c.updates.url, "https://u.expo.dev/" + projectId);
    assert.equal(c.updates.requestHeaders["expo-channel-name"], env.EXPO_PUBLIC_SUPERVISOR_CHANNEL);
    assert.equal(c.updates.checkAutomatically, "ON_LOAD");
    assert.equal(c.updates.useEmbeddedUpdate, true);
    assert.equal(c.updates.fallbackToCacheTimeout, 0);
    const diagnostic = c.plugins.find((item: unknown) => Array.isArray(item) && String(item[0]).includes("diagnostics-native"));
    assert.equal(diagnostic[1].environment, isPreview ? "preview" : "production");
    if (isPreview) assert.doesNotMatch(c.android.googleServicesFile ?? "", /firebase-supervisor\.public/);
    const server = resolveServer(env);
    assert.equal(server.production, !isPreview);
    assert.equal(server.sessionKey, isPreview ? "naturecare-supervisor-session-preview-" + backend.projectRef : "naturecare-supervisor-session");
  }
});

test("a missing or crossed preview backend cannot turn into production, even when JS resolves it", () => {
  for (const bad of [
    { ...live, EXPO_PUBLIC_APP_VARIANT: "marketer" },
    { ...live, EXPO_PUBLIC_SUPERVISOR_CHANNEL: "marketer-preview" },
    { ...live, EXPO_PUBLIC_ACCEPTANCE_LOCAL: "1" },
    { ...preview, EXPO_PUBLIC_MARKETER_PREVIEW: "1" },
    { ...preview, EXPO_PUBLIC_SUPABASE_KEY: "" },
    { ...preview, EXPO_PUBLIC_SUPABASE_URL: resolveServer({}).url },
    { ...preview, EXPO_PUBLIC_SUPERVISOR_CHANNEL: "supervisor-production" },
  ]) {
    assert.throws(() => config(bad));
    assert.throws(() => resolveServer(bad));
  }
  assert.throws(() => config({ ...preview, EXPO_PUBLIC_SUPABASE_KEY: "sb_publishable_wrong" }));
  assert.throws(() => config({ ...preview, EXPO_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co" }));
});

test("release preflight checks the actual target channel, embedded fallback and recorded APK runtime", () => {
  const projectId = randomUUID();
  const c = config(live, projectId);
  const runtime = "b".repeat(40);
  const verify = (cfg = c, target = live.EXPO_PUBLIC_SUPERVISOR_CHANNEL, installed = runtime) =>
    verifySupervisorUpdate(cfg, { ...pin, projectId }, target, runtime, installed);
  assert.equal(verify().candidateOnly, false);
  assert.equal(verify(c, live.EXPO_PUBLIC_SUPERVISOR_CHANNEL, "--candidate").candidateOnly, true);
  assert.throws(() => verify(c, preview.EXPO_PUBLIC_SUPERVISOR_CHANNEL));
  assert.throws(() => verify(c, live.EXPO_PUBLIC_SUPERVISOR_CHANNEL, "c".repeat(40)), /runtime/);
  for (const change of [{ enabled: false }, { disableAntiBrickingMeasures: true }, { useEmbeddedUpdate: false },
    { fallbackToCacheTimeout: 500 }, { url: "https://example.invalid" }, { checkAutomatically: "NEVER" }])
    assert.throws(() => verify({ ...c, updates: { ...c.updates, ...change } }));
});

test("automatic interface update status belongs to the right APK, channel, app and environment", () => {
  const channel = live.EXPO_PUBLIC_SUPERVISOR_CHANNEL;
  assert.equal(automaticSupervisorUpdates("supervisor", true, true, channel, channel), true);
  assert.equal(automaticSupervisorUpdates("supervisor", false, true, channel, channel), false);
  assert.equal(automaticSupervisorUpdates("supervisor", true, false, channel, channel), false);
  assert.equal(automaticSupervisorUpdates("supervisor", true, true, null, channel), false);
  assert.equal(automaticSupervisorUpdates("marketer", true, true, channel, channel), false);
  assert.equal(automaticSupervisorUpdates("supervisor", false, true, "supervisor-preview", "supervisor-preview"), true);
  assert.equal(automaticSupervisorUpdates("supervisor", false, true, "supervisor-preview", channel), false);
});

test("update states do not assume success, confuse recovery with an update, or ask for a mid-session reload", () => {
  assert.equal(supervisorUpdateStatus({}, false, false).phase, "idle");
  assert.equal(supervisorUpdateStatus({ isChecking: true }, false, false).phase, "checking");
  assert.equal(supervisorUpdateStatus({ isDownloading: true, downloadProgress: 0.6 }, false, false).progress, 0.6);
  assert.equal(supervisorUpdateStatus({ isDownloading: true, downloadProgress: NaN }, false, false).progress, undefined);
  assert.equal(supervisorUpdateStatus({ lastCheckForUpdateTimeSinceRestart: new Date() }, false, false).phase, "current");
  assert.equal(supervisorUpdateStatus({ checkError: Error("offline") }, false, false).phase, "error");
  assert.equal(supervisorUpdateStatus({ downloadError: Error("offline") }, false, false).phase, "error");
  assert.equal(supervisorUpdateStatus({}, true, false).phase, "fallback");
  assert.match(supervisorUpdateStatus({ isUpdatePending: true }, false, true).text, /المضمّنة/);
  assert.match(supervisorUpdateStatus({ isUpdatePending: true }, false, false).text, /إنهاء عملكِ/);
});
