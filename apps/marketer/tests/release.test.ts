import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (file: string) =>
  readFileSync(new URL("../" + file, import.meta.url), "utf8");
const app = JSON.parse(read("app.json")).expo;
const pkg = JSON.parse(read("package.json"));
const lock = JSON.parse(read("package-lock.json"));
const workflow = readFileSync(
  new URL("../../../.github/workflows/marketer-apk.yml", import.meta.url),
  "utf8",
);
const [major, minor, patch] = String(app.version).split(".").map(Number);
// The build pipeline only discovers a version mismatch after a half-hour native build, so check it here.
test("the app, package and lock files agree on one version", () => {
  assert.match(app.version, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.version, app.version);
  assert.equal(lock.version, app.version);
  assert.equal(lock.packages[""].version, app.version);
});
test("the Android build number rises with the version so an upgrade is possible", () => {
  assert.equal(app.android.versionCode, major * 10000 + minor * 100 + patch);
});
test("the build workflow checks the same version, build number and artifact name", () => {
  assert.ok(
    workflow.includes(
      `package: name='net.naturecare.marketer' versionCode='${app.android.versionCode}' versionName='${app.version}'`,
    ),
    "the workflow verifies the package, build number and version of the built APK",
  );
  assert.ok(
    workflow.includes(`NatureCare-Marketer-${app.version}-candidate.apk`),
  );
  assert.ok(
    workflow.includes(`name: NatureCare-Marketer-${app.version}-candidate`),
  );
  assert.equal(app.android.package, "net.naturecare.marketer");
});

test("the preview workflow reviews the same build number as app.json", () => {
  // The protected Expo preview job pins the reviewed build number; a version bump that leaves it behind is refused
  // only after the publish starts (2 December 2026), so check it with the other version gates.
  const preview = readFileSync(new URL("../../../.github/workflows/marketer-preview.yml", import.meta.url), "utf8");
  assert.match(preview, new RegExp(`MARKETER_PREVIEW_BUILD_NUMBER: '${app.android.versionCode}'`));
});
