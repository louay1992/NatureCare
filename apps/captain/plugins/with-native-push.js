const { withAndroidManifest } = require("expo/config-plugins");

module.exports = (config) => withAndroidManifest(config, (c) => {
  c.modResults.manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
  const app = c.modResults.manifest.application[0];
  app.service = (app.service || []).filter((s) =>
    !["expo.modules.notifications.service.ExpoFirebaseMessagingService",
      "net.naturecare.captain.installer.CaptainPushService"].includes(s.$["android:name"]));
  app.service.push({ $: {
    "android:name": "expo.modules.notifications.service.ExpoFirebaseMessagingService",
    "tools:node": "remove",
  } });
  app.service.push({
    $: { "android:name": "net.naturecare.captain.installer.CaptainPushService", "android:exported": "false" },
    "intent-filter": [{ action: [{ $: { "android:name": "com.google.firebase.MESSAGING_EVENT" } }] }],
  });
  return c;
});
