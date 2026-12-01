// Preview identity and OTA selection. Production continues to read app.json.
module.exports = function previewConfig(config, env) {
  const project = require("../preview-project.json");
  const source = require("../app.json").expo;
  const backend = require("../../../scripts/shared-preview-config.cjs").loadPreview();
  const url = env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = env.EXPO_PUBLIC_SUPABASE_KEY?.trim();
  if (url !== backend.supabaseUrl || key !== backend.supabaseAnonKey)
    throw Error("Preview requires the reviewed isolated Supabase project and its public key.");
  if (env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1") throw Error("Phone preview and emulator-only acceptance are separate build variants.");
  if ((env.MARKETER_PREVIEW_EXPO_PROJECT_ID && env.MARKETER_PREVIEW_EXPO_PROJECT_ID !== project.projectId) ||
      (env.MARKETER_PREVIEW_EXPO_OWNER && env.MARKETER_PREVIEW_EXPO_OWNER !== project.owner))
    throw Error("Preview cannot override its reviewed Expo project or owner.");
  if (env.MARKETER_PREVIEW_BUILD_NUMBER && env.MARKETER_PREVIEW_BUILD_NUMBER !== String(source.android.versionCode))
    throw Error("Preview build number must match the reviewed source; reserve a new source version before changing it.");
  return {
    ...config,
    version: source.version,
    name: "معاينة مسوّقة NatureCare",
    slug: project.slug,
    scheme: "naturecare-marketer-preview",
    owner: project.owner,
    android: { ...config.android, package: "net.naturecare.marketer.preview", versionCode: source.android.versionCode },
    ios: { ...config.ios, bundleIdentifier: "net.naturecare.marketer.preview" },
    runtimeVersion: { policy: "fingerprint" },
    updates: {
      enabled: true,
      codeSigningCertificate: "./certs/preview-ota.pem",
      codeSigningMetadata: { keyid: "marketer-preview-20261201", alg: "rsa-v1_5-sha256" },
      url: "https://u.expo.dev/" + project.projectId,
      requestHeaders: { "expo-channel-name": "marketer-preview" },
      // Fetch/apply are deliberate actions in PreviewTools, never a reload in the middle of a transaction.
      checkAutomatically: "NEVER",
    },
    extra: { ...config.extra, eas: { projectId: project.projectId } },
  };
};
