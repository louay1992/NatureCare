const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../..");
const scope = {};
vm.runInNewContext(
  fs.readFileSync(path.join(root, "app-config.js"), "utf8"),
  scope,
);
const sharedPreview = process.env.NATURECARE_SHARED_PREVIEW === "1";
const delivery = sharedPreview
  ? require("../../scripts/shared-preview-config.cjs").loadPreview()
  : scope.DELIVERY_CONFIG;
if (!delivery?.supabaseUrl?.startsWith("https://") || !delivery.supabaseAnonKey)
  throw Error("Missing shared public backend configuration");
const google =
  process.env.GOOGLE_SERVICES_FILE ||
  path.join(__dirname, "firebase-client.public.json");
const preview = sharedPreview || process.env.CAPTAIN_PREVIEW === "1";
const acceptance = process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1";
const firebaseConfigured = !preview && fs.existsSync(google);
if (firebaseConfigured) {
  const firebase = JSON.parse(fs.readFileSync(google, "utf8"));
  if (
    firebase.project_info?.project_id !== "naturecare-a7173" ||
    !firebase.client?.some(
      (c) => c.client_info?.android_client_info?.package_name === "net.naturecare.delivery.captain",
    )
  ) throw Error("Firebase must match the existing NatureCare captain application");
}
if (process.env.CAPTAIN_REQUIRE_FIREBASE === "1" && !firebaseConfigured)
  throw Error("Production captain builds require the existing Firebase configuration");
module.exports = {
  expo: {
    name: preview ? "NatureCare Captain Preview" : "كابتن NatureCare",
    slug: "naturecare-captain",
    version: "3.5.3",
    orientation: "default",
    scheme: sharedPreview ? "naturecare-captain-preview" : "naturecare-captain",
    icon: "./assets/captain-512.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,
    android: {
      package: "net.naturecare.delivery.captain" + (preview ? ".preview" : ""),
      versionCode: 35003,
      allowBackup: false,
      ...(firebaseConfigured
        ? { googleServicesFile: google }
        : {}),
      permissions: ["POST_NOTIFICATIONS", "REQUEST_INSTALL_PACKAGES"],
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: true,
          data: [
            {
              scheme: "https",
              host: new URL(delivery.appOrigin).host,
              pathPrefix: "/captain",
            },
            {
              scheme: "https",
              host: "applications.nature-care.net",
              pathPrefix: "/captain",
            },
          ],
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    },
    ios: {
      bundleIdentifier: "net.naturecare.delivery.captain",
      supportsTablet: true,
    },
    plugins: [
      ["../../packages/diagnostics-native/plugin.cjs", {url:delivery.supabaseUrl,key:delivery.supabaseAnonKey,environment:acceptance?"acceptance":preview?"preview":"production"}],
      "expo-router",
      "expo-font",
      [
        "expo-splash-screen",
        {
          backgroundColor: "#16483A",
          image: "./assets/captain-192.png",
          imageWidth: 92,
        },
      ],
      "./plugins/with-release-signing.js",
      "./plugins/with-layout-direction.js",
      "./plugins/with-native-push.js",
      "expo-secure-store",
      "expo-sharing",
      [
        "expo-notifications",
        { icon: "./assets/notification-icon.png", color: "#2563eb", defaultChannel: "delivery_updates" },
      ],
    ],
    runtimeVersion: { policy: "fingerprint" },
    updates: !sharedPreview && process.env.CAPTAIN_OTA_URL
      ? { url: process.env.CAPTAIN_OTA_URL, checkAutomatically: "ON_LOAD" }
      : { enabled: false },
    extra: {
      sourceCommit:process.env.EXPO_PUBLIC_SOURCE_COMMIT,
      delivery: {
        ...delivery,
        // This deployment has its own package and release feed. The shared
        // applications domain currently serves the older app.hhyyw packages.
        downloadOrigin: delivery.appOrigin,
        preview,
        firebaseConfigured,
      },
    },
    web: { bundler: "metro", name: "كابتن NatureCare" },
    experiments: { reactCompiler: false, ...(sharedPreview ? {baseUrl:"/captain"} : {}) },
  },
};
