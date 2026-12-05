const { withAndroidManifest } = require("expo/config-plugins");

// The Facebook SDK is in the app only to open Meta's consent screen inside the Facebook app. Everything else it ships
// with stays off: no automatic start, no app events, no advertiser ID, and no browser or Custom Tab login path.
const flags = ["com.facebook.sdk.AutoInitEnabled", "com.facebook.sdk.AutoLogAppEventsEnabled", "com.facebook.sdk.AdvertiserIDCollectionEnabled"];
const removedComponents = {
  provider: ["com.facebook.internal.FacebookInitProvider"],
  activity: ["com.facebook.CustomTabMainActivity", "com.facebook.CustomTabActivity"],
};
const removedPermissions = [
  "com.google.android.gms.permission.AD_ID",
  "android.permission.ACCESS_ADSERVICES_AD_ID",
  "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
  "android.permission.ACCESS_ADSERVICES_CUSTOM_AUDIENCE",
  "android.permission.ACCESS_ADSERVICES_TOPICS",
];

function metaLoginManifest(manifest) {
  const root = manifest.manifest;
  root.$["xmlns:tools"] = "http://schemas.android.com/tools";
  const app = root.application[0];
  app["meta-data"] = (app["meta-data"] || []).filter((m) => !flags.includes(m.$["android:name"]));
  for (const name of flags) app["meta-data"].push({ $: { "android:name": name, "android:value": "false" } });
  for (const [kind, names] of Object.entries(removedComponents)) {
    app[kind] = (app[kind] || []).filter((c) => !names.includes(c.$["android:name"]));
    for (const name of names) app[kind].push({ $: { "android:name": name, "tools:node": "remove" } });
  }
  root["uses-permission"] = (root["uses-permission"] || []).filter((p) => !removedPermissions.includes(p.$["android:name"]));
  for (const name of removedPermissions) root["uses-permission"].push({ $: { "android:name": name, "tools:node": "remove" } });
  return manifest;
}

module.exports = (config) => withAndroidManifest(config, (mod) => { metaLoginManifest(mod.modResults); return mod; });
module.exports.metaLoginManifest = metaLoginManifest;
