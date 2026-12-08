const { withAndroidManifest } = require("expo/config-plugins");

// Saving a product's picture or video on her phone (owner's brief, 7 December 2026) only ever adds a file to the
// gallery; the app never reads it. expo-media-library's own plugin declares every storage and media permission, so this
// one, run after it, keeps only what saving needs:
// - WRITE_EXTERNAL_STORAGE up to Android 9 (API 28), the last version where adding a file to the gallery needs it.
//   From Android 10 the app adds its own files to MediaStore without any permission.
// - Every reading permission removed: READ_EXTERNAL_STORAGE, the Android 13+ READ_MEDIA_* trio, Android 14's partial
//   access and the photos' location.
// - The legacy storage flag dropped: it only changes how the app reads shared storage on Android 10.
const WRITE = "android.permission.WRITE_EXTERNAL_STORAGE";
const removed = [
  "android.permission.READ_EXTERNAL_STORAGE",
  "android.permission.READ_MEDIA_IMAGES",
  "android.permission.READ_MEDIA_VIDEO",
  "android.permission.READ_MEDIA_AUDIO",
  "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
  "android.permission.ACCESS_MEDIA_LOCATION",
];

function saveMediaManifest(manifest) {
  const root = manifest.manifest;
  root.$ = root.$ || {};
  root.$["xmlns:tools"] = "http://schemas.android.com/tools";
  const kept = (root["uses-permission"] || []).filter((p) => p.$["android:name"] !== WRITE && !removed.includes(p.$["android:name"]));
  kept.push({ $: { "android:name": WRITE, "android:maxSdkVersion": "28", "tools:replace": "android:maxSdkVersion" } });
  for (const name of removed) kept.push({ $: { "android:name": name, "tools:node": "remove" } });
  root["uses-permission"] = kept;
  const app = root.application && root.application[0];
  if (app && app.$) delete app.$["android:requestLegacyExternalStorage"];
  return manifest;
}

module.exports = (config) => withAndroidManifest(config, (mod) => { saveMediaManifest(mod.modResults); return mod; });
module.exports.saveMediaManifest = saveMediaManifest;
