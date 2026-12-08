import assert from "node:assert/strict";
import { test } from "node:test";
import { installationReport, webDeviceInfo } from "../src/live/installationReport.ts";

test("Android keeps its released report; the web reports its platform, derived build and deploy commit", () => {
  const config = { version: "1.4.2", android: { versionCode: 10402 }, extra: { sourceCommit: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678" } };
  assert.deepEqual(installationReport("android", config), { rpc: "marketer_report_installation", params: { p_version: "1.4.2", p_build: 10402 } });
  assert.deepEqual(installationReport("web", config), { rpc: "marketer_report_installation",
    params: { p_version: "1.4.2", p_build: 10402, p_platform: "web", p_commit: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678" } });
  // A web build without android config or commit still reports, with the build derived from its version.
  assert.deepEqual(installationReport("web", { version: "2.0.13" }), { rpc: "marketer_report_installation",
    params: { p_version: "2.0.13", p_build: 20013, p_platform: "web", p_commit: null } });
  assert.equal(installationReport("web", { version: "2.0.13", extra: { sourceCommit: "dev" } })?.params.p_commit, null);
  assert.equal(installationReport("ios", config), null);
  assert.equal(installationReport("android", { version: "1.4.2" }), null);
  assert.equal(installationReport("web", { version: "beta" }), null);
});

test("web diagnostics name the phone system and browser, never the full user agent", () => {
  assert.deepEqual(webDeviceInfo("Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1", true),
    { os: "ios-18.2", model: "iphone-safari-standalone" });
  assert.deepEqual(webDeviceInfo("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", false),
    { os: "android-14", model: "android-chrome" });
  assert.deepEqual(webDeviceInfo("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0", false),
    { os: "windows", model: "desktop-edge" });
  assert.deepEqual(webDeviceInfo("", false), { os: "web", model: "web-browser" });
});
