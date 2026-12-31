// The first window of a start is Android's own: the closed flower on white paper, or on the night's, before anything of the app runs. It has to
// look like the page that follows it, and to stay until that page stands under it: a start showed the flower, then nothing at all, then the app.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const load = createRequire(import.meta.url), text = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("the clock and the phone's keys can be seen over the first window", () => {
  const { mark } = load("../plugins/with-first-window.js");
  const item = (name: string, value: string) => ({ $: { name }, _: value });
  const styles = { resources: { $: {}, style: [
    { $: { name: "AppTheme", parent: "Theme.AppCompat.DayNight.NoActionBar" }, item: [item("android:statusBarColor", "@android:color/transparent"), item("android:windowLightStatusBar", "false")] },
    { $: { name: "Theme.App.SplashScreen", parent: "Theme.SplashScreen" }, item: [item("postSplashScreenTheme", "@style/AppTheme")] },
  ] } };
  // What is written twice stands once: Expo writes the project again before every build.
  for (const { $: { name }, item: items } of mark(mark(styles)).resources.style) {
    for (const marks of ["android:windowLightStatusBar", "android:windowLightNavigationBar"])
      assert.deepEqual(items.filter((one: { $: { name: string } }) => one.$.name === marks).map((one: { _: string }) => one._), ["@bool/captain_light_window"], `${name}: ${marks}`);
  }
  assert.equal(styles.resources.style[0].item[0]._, "@android:color/transparent");
  assert.throws(() => mark({ resources: { style: [] } }), /first window/);
  // Expo runs the last of its plugins first, and the one of the flower writes the style of the first window anew.
  const plugins = load("../app.config.js").expo.plugins.map((plugin: string | [string]) => (Array.isArray(plugin) ? plugin[0] : plugin));
  assert.ok(plugins.includes("./plugins/with-first-window.js"));
  assert.ok(plugins.indexOf("./plugins/with-first-window.js") < plugins.indexOf("expo-splash-screen"));
});

test("the first window leaves when a page stands under it", () => {
  assert.match(text("ui/CaptainApp.tsx"), /ref=\{root\}\s+onLayout=\{liftFirstWindow\}/);
  // Also when what stands there is the page of a fault: without it the flower would never leave.
  assert.match(text("ui/CrashPage.tsx"), /useEffect\(liftFirstWindow, \[\]\)/);
  for (const page of ["ui/CaptainApp.tsx", "ui/CrashPage.tsx"]) assert.doesNotMatch(text(page), /expo-splash-screen/, page);
});
