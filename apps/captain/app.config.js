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
const quickPreview = process.env.CAPTAIN_QUICK_PREVIEW === "1";
const previewProject = require("./preview-project.json");
const deployPreview = sharedPreview && process.env.CAPTAIN_WEB_DEPLOY_PREVIEW === "1"
  ? require("../../scripts/shared-preview-config.cjs").loadDeployPreview() : null;
if (process.env.CAPTAIN_WEB_DEPLOY_PREVIEW === "1" && !deployPreview)
  throw Error("Captain web review requires an isolated deploy preview");
const delivery = sharedPreview || quickPreview
  ? require("../../scripts/shared-preview-config.cjs").loadPreview()
  : scope.DELIVERY_CONFIG;
let acceptanceConfig;
// A visual acceptance export can only reach a local, disposable API. Production never reads this override.
if (process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" && process.env.CAPTAIN_ACCEPTANCE_API_URL) {
  const endpoint = new URL(process.env.CAPTAIN_ACCEPTANCE_API_URL);
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || process.env.CAPTAIN_PREVIEW !== "1")
    throw Error("Acceptance APIs must be loopback endpoints in a separate preview");
  acceptanceConfig = { supabaseUrl: endpoint.origin, supabaseAnonKey: "sb_publishable_peer_acceptance_local_only" };
}
if (!delivery?.supabaseUrl?.startsWith("https://") || !delivery.supabaseAnonKey)
  throw Error("Missing shared public backend configuration");
const google =
  process.env.GOOGLE_SERVICES_FILE ||
  path.join(__dirname, "firebase-client.public.json");
const preview = quickPreview || sharedPreview || process.env.CAPTAIN_PREVIEW === "1";
const productionWeb = process.env.CAPTAIN_WEB_PRODUCTION === "1";
if (productionWeb && (preview || process.env.CONTEXT !== "production"))
  throw Error("Captain web requires an isolated production export");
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
    name: quickPreview ? "كابتن NatureCare — معاينة" : preview ? "NatureCare Captain Preview" : "كابتن NatureCare",
    slug: quickPreview ? previewProject.slug : "naturecare-captain",
    ...(quickPreview ? {owner:previewProject.owner} : {}),
    version: quickPreview ? previewProject.version : preview ? "4.1.97" : "4.1.8",
    orientation: "default",
    scheme: sharedPreview || quickPreview ? "naturecare-captain-preview" : "naturecare-captain",
    icon: "./assets/captain-512.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,
    android: {
      package: "net.naturecare.delivery.captain" + (preview ? ".preview" : ""),
      versionCode: quickPreview ? previewProject.versionCode : preview ? 40197 : 40108,
      allowBackup: false,
      ...(firebaseConfigured
        ? { googleServicesFile: google }
        : {}),
      permissions: ["POST_NOTIFICATIONS", "REQUEST_INSTALL_PACKAGES", "CAMERA"],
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
            ...(!preview ? [{
              scheme: "https",
              host: "applications.nature-care.net",
              pathPrefix: "/captain",
            }] : []),
          ],
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    },
    ios: {
      bundleIdentifier: "net.naturecare.delivery.captain" + (preview ? ".preview" : ""),
      supportsTablet: true,
    },
    plugins: [
      ["expo-audio", { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false, enableBackgroundRecording: false }],
      ["../../packages/diagnostics-native/plugin.cjs", {url:delivery.supabaseUrl,key:delivery.supabaseAnonKey,environment:acceptance?"acceptance":preview?"preview":"production"}],
      "../../packages/diagnostics-native/gwp-asan.cjs",
      "expo-router",
      "expo-font",
      "./plugins/with-first-window.js",
      [
        "expo-splash-screen",
        {
          // The first frame of the opening (src/ui/Opening.tsx): the closed flower in the middle of white paper, or of the night's.
          backgroundColor: "#FFFFFF",
          image: "./assets/splash.png",
          imageWidth: 190,
          dark: { backgroundColor: "#0A120D", image: "./assets/splash-night.png" },
        },
      ],
      "./plugins/with-release-signing.js",
      "./plugins/with-layout-direction.js",
      "./plugins/with-private-recents.js",
      "./plugins/with-latest-link.js",
      "./plugins/with-native-push.js",
      "./plugins/occasion-icons.js",
      "expo-secure-store",
      "expo-sharing",
      // Product barcodes are read with the camera (stock search, stock invoices). No microphone: nothing is recorded.
      [
        "expo-camera",
        {
          cameraPermission: "يستخدم كابتن NatureCare الكاميرا لقراءة باركود المنتجات فقط.",
          microphonePermission: false,
          recordAudioAndroid: false,
          barcodeScannerEnabled: true,
        },
      ],
      [
        "expo-notifications",
        { icon: "./assets/notification-icon.png", color: "#2563eb", defaultChannel: "delivery_updates" },
      ],
    ],
    runtimeVersion: { policy: "fingerprint" },
    updates: quickPreview && previewProject.projectId
      ? {
          enabled: true,
          url: "https://u.expo.dev/" + previewProject.projectId,
          checkAutomatically: "NEVER",
          fallbackToCacheTimeout: 0,
          requestHeaders: { "expo-channel-name": previewProject.channel },
        }
      : { enabled: false },
    extra: {
      sourceCommit:quickPreview ? undefined : process.env.EXPO_PUBLIC_SOURCE_COMMIT,
      ...(quickPreview && previewProject.projectId ? {eas:{projectId:previewProject.projectId}} : {}),
      delivery: {
        ...delivery,
        ...deployPreview,
        ...acceptanceConfig,
        // This deployment has its own package and release feed. The shared
        // applications domain currently serves the older app.hhyyw packages.
        downloadOrigin: deployPreview?.appOrigin ?? delivery.appOrigin,
        preview,
        ...(quickPreview ? {quickPreview:true,previewChannel:previewProject.channel} : {}),
        firebaseConfigured,
      },
    },
    web: { bundler: "metro", name: "كابتن NatureCare" },
    // tsconfig "paths" only give TypeScript the shared kit's React types; Metro resolves "@naturecare/ui" itself (metro.config.js).
    experiments: { reactCompiler: false, tsconfigPaths: false,
      ...(productionWeb || deployPreview ? { baseUrl: "/captain-app" } : sharedPreview ? { baseUrl: "/captain" } : {}) },
  },
};
