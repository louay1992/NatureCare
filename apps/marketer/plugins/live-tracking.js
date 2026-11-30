const { withAndroidManifest } = require("expo/config-plugins");
function trackingManifest(manifest) {
  manifest.manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
  const app = manifest.manifest.application[0];
  const name = "net.naturecare.marketer.tracking.MarketerPushService";
  app.service = (app.service || []).filter((s) => ![name, "expo.modules.notifications.service.ExpoFirebaseMessagingService"].includes(s.$["android:name"]));
  app.service.push({ $: { "android:name": "expo.modules.notifications.service.ExpoFirebaseMessagingService", "tools:node": "remove" } });
  app.service.push({ $: { "android:name": name, "android:exported": "false" },
    "intent-filter": [{ action: [{ $: { "android:name": "com.google.firebase.MESSAGING_EVENT" } }] }] });
  return manifest;
}
module.exports = (config) => withAndroidManifest(config, (mod) => { trackingManifest(mod.modResults); return mod; });
module.exports.trackingManifest = trackingManifest;
