import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";

const require = createRequire(import.meta.url);
const { addOccasionAliases } = require("../plugins/occasion-icons.js");
import { occasionIcons as icons } from "../src/domain/occasion-icons.ts";
const shipped = (require("node:fs").readdirSync(new URL("../assets/icons", import.meta.url)) as string[])
  .filter((file) => /^[a-z][a-z0-9]*\.png$/.test(file)).map((file) => file.slice(0, -4)).sort();

const node = (name: string) => ({ $: { "android:name": name } });
const manifest = () => ({ manifest: { application: [{ activity: [{
  $: { "android:name": ".MainActivity", "android:exported": "true" },
  "intent-filter": [
    { action: [node("android.intent.action.MAIN")], category: [node("android.intent.category.LAUNCHER")] },
    { action: [node("android.intent.action.VIEW")], category: [node("android.intent.category.DEFAULT")], data: [{ $: { "android:scheme": "naturecare-captain" } }] },
  ],
}] }] } });

test("each shipped icon is a disabled launcher alias; only the regular icon is enabled", () => {
  const app = addOccasionAliases(manifest(), icons.map((icon) => icon.id)).manifest.application[0];
  const main = app.activity[0];
  assert.equal(main["intent-filter"].length, 1, "MainActivity keeps the link filter and loses the launcher filter");
  assert.equal(main["intent-filter"][0].action[0].$["android:name"], "android.intent.action.VIEW");
  assert.equal(main.$["android:exported"], "true", "explicit starts of .MainActivity keep working");
  const aliases = app["activity-alias"].map((a: { $: Record<string, string> }) => [a.$["android:name"], a.$["android:enabled"], a.$["android:icon"], a.$["android:targetActivity"]]);
  assert.equal(app["activity-alias"][0].$["android:roundIcon"], "@mipmap/ic_launcher", "the captain ships no round launcher icon");
  assert.deepEqual(aliases, [
    [".MainActivityDefault", "true", "@mipmap/ic_launcher", ".MainActivity"],
    [".MainActivityRamadan", "false", "@mipmap/ic_launcher_ramadan", ".MainActivity"],
    [".MainActivityEid", "false", "@mipmap/ic_launcher_eid", ".MainActivity"],
    [".MainActivityMothers", "false", "@mipmap/ic_launcher_mothers", ".MainActivity"],
    [".MainActivityNewyear", "false", "@mipmap/ic_launcher_newyear", ".MainActivity"],
  ]);
  const ids = icons.map((icon) => icon.id);
  assert.equal(addOccasionAliases(addOccasionAliases(manifest(), ids), ids).manifest.application[0]["activity-alias"].length, 5, "running twice adds nothing");
});

test("every shipped icon has its legacy, adaptive and console preview images", () => {
  assert.deepEqual(icons.map((icon) => icon.id).sort(), shipped, "the app lists exactly the icons the APK ships");
  for (const { id } of icons) {
    for (const file of [`${id}.png`, `${id}-foreground.png`, `${id}-background.png`])
      assert.ok(existsSync(new URL(`../assets/icons/${file}`, import.meta.url)), file);
    assert.ok(existsSync(new URL(`../../../console-assets/captain-icon-${id}.png`, import.meta.url)), "console preview " + id);
  }
});
