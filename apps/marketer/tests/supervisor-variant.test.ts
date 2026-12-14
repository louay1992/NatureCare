import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveServer } from "../src/live/config.ts";

const app = path.dirname(fileURLToPath(new URL("../package.json", import.meta.url)));
// The app's configuration as Expo evaluates it, in a child process with only the variables given.
function resolved(env: Record<string, string>) {
  const out = execFileSync(process.execPath, ["-e", "process.stdout.write(JSON.stringify(require('./app.config.js')({config:require('./app.json').expo})))"],
    { cwd: app, env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf8" });
  return JSON.parse(out);
}

test("the supervisor app is its own package, name, version, icon and scheme, built from the marketer source", () => {
  const c = resolved({ EXPO_PUBLIC_APP_VARIANT: "supervisor" });
  assert.equal(c.name, "مشرفة NatureCare");
  assert.equal(c.android.package, "net.naturecare.supervisor");
  assert.equal(c.ios.bundleIdentifier, "net.naturecare.supervisor");
  assert.equal(c.version, "1.1.1");
  assert.equal(c.android.versionCode, 10101);
  assert.equal(c.scheme, "naturecare-supervisor");
  assert.equal(c.extra.appVariant, "supervisor");
  assert.equal(c.updates.enabled, false);
  for (const file of [c.icon, c.android.adaptiveIcon.foregroundImage, c.android.adaptiveIcon.backgroundImage]) {
    assert.match(file, /assets\/supervisor\//);
    assert.ok(existsSync(path.join(app, file)), file);
  }
  const splash = c.plugins.find((p: unknown) => Array.isArray(p) && p[0] === "expo-splash-screen");
  assert.match(splash[1].image, /supervisor-splash\.png$/);
  const notifications = c.plugins.find((p: unknown) => Array.isArray(p) && p[0] === "expo-notifications");
  assert.match(notifications[1].icon, /supervisor-notification\.png$/);
  // Push from its own Firebase client (the owner's, committed as firebase-supervisor.public.json), never the marketer's.
  assert.equal(c.extra.firebaseConfigured, true);
  assert.equal(path.basename(c.android.googleServicesFile), "firebase-supervisor.public.json");
  const committed = JSON.parse(readFileSync(path.join(app, "firebase-supervisor.public.json"), "utf8"));
  assert.equal(committed.project_info.project_id, "naturecare-a7173");
  assert.deepEqual(committed.client.map((x: { client_info: { android_client_info: { package_name: string } } }) => x.client_info.android_client_info.package_name),
    ["net.naturecare.supervisor"], "only the supervisor's client, none of the project's other apps");
});

// NC355-96: absent, matching and mismatched clients, each on its own, so the committed file never decides the outcome.
test("the supervisor's Firebase client: off when absent, on when it names its package, refused when it does not", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "supervisor-firebase-"));
  const client = (pkg: string, project = "naturecare-a7173") => {
    const file = path.join(dir, `${project}-${pkg}.json`);
    writeFileSync(file, JSON.stringify({ project_info: { project_id: project },
      client: [{ client_info: { mobilesdk_app_id: "1:0:android:0", android_client_info: { package_name: pkg } } }] }));
    return file;
  };
  const supervisor = (file: string) => resolved({ EXPO_PUBLIC_APP_VARIANT: "supervisor", GOOGLE_SERVICES_FILE: file });
  const absent = supervisor(path.join(dir, "missing.json"));
  assert.equal(absent.extra.firebaseConfigured, false, "absent: push stays off");
  assert.equal(absent.android.googleServicesFile, undefined);
  const matching = supervisor(client("net.naturecare.supervisor"));
  assert.equal(matching.extra.firebaseConfigured, true, "matching: push on");
  assert.match(matching.android.googleServicesFile, /net\.naturecare\.supervisor\.json$/);
  assert.throws(() => supervisor(client("net.naturecare.marketer")), /Android app for net\.naturecare\.supervisor/, "the marketer's client is refused");
  assert.throws(() => supervisor(client("net.naturecare.supervisor", "another-project")), /NatureCare project/, "another project is refused");
});

test("the marketer app is unchanged, and the supervisor variant refuses the marketer's preview and web builds", () => {
  const m = resolved({});
  assert.equal(m.android.package, "net.naturecare.marketer");
  assert.equal(m.extra.appVariant, "marketer");
  assert.throws(() => resolved({ EXPO_PUBLIC_APP_VARIANT: "captain" }), /Unknown app variant/);
  assert.throws(() => resolved({ EXPO_PUBLIC_APP_VARIANT: "supervisor", NATURECARE_MARKETER_WEB: "1" }));
  const acceptance = resolved({ EXPO_PUBLIC_APP_VARIANT: "supervisor", EXPO_PUBLIC_ACCEPTANCE_LOCAL: "1",
    EXPO_PUBLIC_SUPABASE_URL: "http://10.0.2.2:54321", EXPO_PUBLIC_SUPABASE_KEY: "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH" });
  assert.equal(acceptance.name, "مشرفة NatureCare (قبول)");
  assert.equal(acceptance.android.package, "net.naturecare.supervisor");
});

test("the supervisor app keeps its own session on every server", () => {
  assert.equal(resolveServer({}).sessionKey, "naturecare-marketer-session");
  assert.equal(resolveServer({ EXPO_PUBLIC_APP_VARIANT: "supervisor" }).sessionKey, "naturecare-supervisor-session");
  const local = { EXPO_PUBLIC_ACCEPTANCE_LOCAL: "1", EXPO_PUBLIC_SUPABASE_URL: "http://10.0.2.2:54321", EXPO_PUBLIC_SUPABASE_KEY: "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH" };
  assert.equal(resolveServer({ ...local, EXPO_PUBLIC_APP_VARIANT: "supervisor" }).sessionKey, "naturecare-supervisor-session-local-acceptance");
  assert.equal(resolveServer(local).sessionKey, "naturecare-marketer-session-local-acceptance");
});
