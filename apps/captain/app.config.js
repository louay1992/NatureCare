const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../..");
const scope = {};
vm.runInNewContext(
  fs.readFileSync(path.join(root, "app-config.js"), "utf8"),
  scope,
);
const delivery = scope.DELIVERY_CONFIG;
if (!delivery?.supabaseUrl?.startsWith("https://") || !delivery.supabaseAnonKey)
  throw Error("Missing shared public backend configuration");
const google =
  process.env.GOOGLE_SERVICES_FILE ||
  path.join(root, "android/app/google-services.json");
const preview = process.env.CAPTAIN_PREVIEW === "1";
module.exports = {
  expo: {
    name: preview ? "NatureCare Captain Preview" : "كابتن NatureCare",
    slug: "naturecare-captain",
    version: "2.0.0",
    orientation: "default",
    scheme: "naturecare-captain",
    icon: "./assets/captain-512.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,
    android: {
      package: "net.naturecare.delivery.captain" + (preview ? ".preview" : ""),
      versionCode: 20000,
      allowBackup: false,
      ...(!preview && fs.existsSync(google)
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
      "expo-router",
      "expo-font",
      [
        "expo-splash-screen",
        {
          backgroundColor: "#1e3a8a",
          image: "./assets/captain-192.png",
          imageWidth: 92,
        },
      ],
      "./plugins/with-release-signing.js",
      "./plugins/with-layout-direction.js",
      "expo-secure-store",
      "expo-sharing",
      [
        "expo-notifications",
        { icon: "./assets/notification-icon.png", color: "#2563eb" },
      ],
    ],
    runtimeVersion: { policy: "fingerprint" },
    updates: process.env.CAPTAIN_OTA_URL
      ? { url: process.env.CAPTAIN_OTA_URL, checkAutomatically: "ON_LOAD" }
      : { enabled: false },
    extra: {
      delivery: {
        ...delivery,
        downloadOrigin: "https://applications.nature-care.net",
        preview,
        firebaseConfigured: !preview && fs.existsSync(google),
      },
    },
    web: { bundler: "metro", name: "كابتن NatureCare" },
    experiments: { reactCompiler: false },
  },
};
