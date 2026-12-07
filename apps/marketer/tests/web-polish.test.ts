// The marketer web build (web.nature-care.net) beside the phone apps: what the browser cannot do is said and designed,
// never a dead control or a silent difference (owner's quality bar, 7 December 2026).
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const src = new URL("../src/", import.meta.url).pathname;
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.tsx?$/.test(name) ? [full] : [];
  });
}

test("only the shared helper asks whether a screen reader is on (react-native-web always answers «on»)", () => {
  // The helper reports «off» on the web, so the home carousel and the other timed motion keep playing in the browser;
  // controls.tsx only moves the focus with the answer and is guarded on the web itself.
  const askers = files(src).filter((file) => readFileSync(file, "utf8").includes("isScreenReaderEnabled("))
    .map((file) => file.slice(src.length)).sort();
  assert.deepEqual(askers, ["design/screenReader.ts", "live/storefront/controls.tsx"]);
  const helper = readFileSync(join(src, "design/screenReader.ts"), "utf8");
  assert.match(helper, /os === "web"\) return/, "the web never asks");
});

test("Meta connect in the browser leads with adding by link, and names Android only to an Android visitor", async () => {
  const { connectReadiness, mentionsAndroidApp } = await import("../src/live/ads/connectFlow.ts");
  const ready = { available: true, app: true };
  // The browser: no Facebook app login can run (owner's decision: never a browser OAuth), whatever the server says.
  assert.equal(connectReadiness(ready, false, false, "web"), "web");
  assert.equal(connectReadiness(undefined, false, false, "web"), "web", "nothing to wait for in the browser");
  assert.equal(connectReadiness({ available: false, app: false }, false, false, "web"), "web");
  // The browser review journey stands in for the Facebook app (metaApp.ts): it keeps the phone's path.
  assert.equal(connectReadiness(ready, true, true, "web"), "ready");
  // The phones, unchanged.
  assert.equal(connectReadiness(undefined, true, true, "android"), "checking");
  assert.equal(connectReadiness(ready, false, false, "ios"), "build");
  assert.equal(connectReadiness(ready, true, false, "android"), "facebook_missing");
  assert.equal(connectReadiness(ready, true, true, "android"), "ready");
  assert.equal(mentionsAndroidApp("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36"), true);
  assert.equal(mentionsAndroidApp("Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1"), false);
  assert.equal(mentionsAndroidApp("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.1 Safari/605.1.15"), false);
  assert.equal(mentionsAndroidApp(undefined), false);
});
