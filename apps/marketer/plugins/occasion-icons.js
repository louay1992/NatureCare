// Occasion launcher icons. Android reads the launcher icon from the signed APK only, so the occasion icons ship
// inside the app (assets/icons, drawn by scripts/occasion-icons.py) and the console chooses which one is shown.
// Each icon is an <activity-alias> of MainActivity; exactly one alias is enabled at a time. The default alias
// carries the regular icon. MainActivity keeps its other intent filters and stays exported, so explicit starts
// ("am start -n <package>/.MainActivity") keep working. src/live/BrandLogo.tsx switches aliases through the
// local module modules/marketer-icon.
const fs = require("node:fs");
const path = require("node:path");
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

// Every icon drawn into assets/icons ships; src/live/occasion-icons.ts lists the same ids for the app.
const icons = fs.readdirSync(path.join(__dirname, "../assets/icons"))
  .filter((file) => /^[a-z][a-z0-9]*\.png$/.test(file)).map((file) => file.slice(0, -4)).sort();
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const suffix = (id) => (id === "default" ? "Default" : id[0].toUpperCase() + id.slice(1));
const named = (key) => (node) => node.$?.["android:name"] === key;

function addOccasionAliases(manifest, ids = icons) {
  const app = manifest.manifest.application[0];
  const main = (app.activity || []).find(named(".MainActivity"));
  if (!main) throw Error("occasion icons: .MainActivity is missing from AndroidManifest.xml");
  const isLauncher = (filter) => (filter.action || []).some(named("android.intent.action.MAIN")) &&
    (filter.category || []).some(named("android.intent.category.LAUNCHER"));
  main["intent-filter"] = (main["intent-filter"] || []).filter((filter) => !isLauncher(filter));
  main.$["android:exported"] = "true";
  const alias = (id, icon, round, enabled) => ({
    $: {
      "android:name": ".MainActivity" + suffix(id), "android:targetActivity": ".MainActivity",
      "android:enabled": String(enabled), "android:exported": "true", "android:icon": icon, "android:roundIcon": round,
    },
    "intent-filter": [{
      action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
      category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }],
    }],
  });
  app["activity-alias"] = [
    ...(app["activity-alias"] || []).filter((node) => !String(node.$?.["android:name"]).startsWith(".MainActivity")),
    alias("default", "@mipmap/ic_launcher", "@mipmap/ic_launcher_round", true),
    ...ids.map((id) => alias(id, `@mipmap/ic_launcher_${id}`, `@mipmap/ic_launcher_${id}`, false)),
  ];
  return manifest;
}

async function writeIconResources(projectRoot, ids = icons) {
  const { generateImageAsync } = require("@expo/image-utils");
  const res = path.join(projectRoot, "android/app/src/main/res");
  const image = async (src, size) => (await generateImageAsync({ projectRoot, cacheType: "occasion-icons" },
    { src: path.join(projectRoot, "assets/icons", src), width: size, height: size, resizeMode: "cover", backgroundColor: "transparent" })).source;
  for (const id of ids) {
    for (const [density, scale] of Object.entries(densities)) {
      const dir = path.join(res, "mipmap-" + density);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `ic_launcher_${id}.png`), await image(`${id}.png`, 48 * scale));
      fs.writeFileSync(path.join(dir, `ic_launcher_${id}_foreground.png`), await image(`${id}-foreground.png`, 108 * scale));
      fs.writeFileSync(path.join(dir, `ic_launcher_${id}_background.png`), await image(`${id}-background.png`, 108 * scale));
    }
    const any = path.join(res, "mipmap-anydpi-v26");
    fs.mkdirSync(any, { recursive: true });
    fs.writeFileSync(path.join(any, `ic_launcher_${id}.xml`), `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@mipmap/ic_launcher_${id}_background"/>
  <foreground android:drawable="@mipmap/ic_launcher_${id}_foreground"/>
</adaptive-icon>
`);
  }
}

module.exports = (config) => {
  config = withAndroidManifest(config, (mod) => { addOccasionAliases(mod.modResults); return mod; });
  return withDangerousMod(config, ["android", async (mod) => { await writeIconResources(mod.modRequest.projectRoot); return mod; }]);
};
module.exports.addOccasionAliases = addOccasionAliases;
module.exports.suffix = suffix;
