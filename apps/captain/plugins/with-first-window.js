const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { withAndroidStyles, withDangerousMod } = require("expo/config-plugins");

// Android draws its clock and its own keys over the first window of a start too, before the app can say what they stand on
// (src/ui: usePhoneBars): dark on the white paper of the day, light on the night's.
const PAPER = "captain_light_window", ITEMS = { "android:windowLightStatusBar": "23", "android:windowLightNavigationBar": "27" };
const paper = (light) => `<resources>\n  <bool name="${PAPER}">${light}</bool>\n</resources>\n`;

function mark(styles) {
  const { resources } = styles;
  resources.$ = { "xmlns:tools": "http://schemas.android.com/tools", ...resources.$ };
  for (const name of ["AppTheme", "Theme.App.SplashScreen"]) {
    const style = resources.style.find((one) => one.$.name === name);
    if (!style) throw Error("Review the captain's first window before marking it: no style " + name);
    style.item = [...(style.item ?? []).filter((item) => !(item.$.name in ITEMS)),
      ...Object.entries(ITEMS).map(([item, api]) => ({ $: { name: item, "tools:targetApi": api }, _: "@bool/" + PAPER }))];
  }
  return styles;
}
module.exports = (config) => withDangerousMod(withAndroidStyles(config, (mod) => {
  mod.modResults = mark(mod.modResults);
  return mod;
}), ["android", (mod) => {
  for (const [folder, light] of [["values", true], ["values-night", false]]) {
    const values = join(mod.modRequest.platformProjectRoot, "app/src/main/res", folder);
    mkdirSync(values, { recursive: true });
    writeFileSync(join(values, "bools.xml"), paper(light));
  }
  return mod;
}]);
module.exports.mark = mark;
