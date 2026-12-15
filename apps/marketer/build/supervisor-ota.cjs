// The APK build and the update export both evaluate this file. No ambient Expo project ID,
// launch URL or channel override can opt an existing app into the supervisor's update feed.
const { IDENTITY } = require("./supervisor-config.cjs");
const previewProjects = [require("../preview-project.json"), require("../../captain/preview-project.json")];
const { loadPreview } = require("../../../scripts/shared-preview-config.cjs");

function supervisorOta(config, env, pin = require("../supervisor-ota.json")) {
  const channel = env.EXPO_PUBLIC_SUPERVISOR_CHANNEL;
  if (!channel) return config;
  const preview = channel === "supervisor-preview";
  const environment = preview ? "preview" : "production";
  if ((!preview && channel !== "supervisor-production") ||
      env.EXPO_PUBLIC_APP_VARIANT !== "supervisor" || config.android?.package !== IDENTITY.package ||
      env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" || env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" ||
      env.NATURECARE_MARKETER_WEB === "1" || env.NATURECARE_SHARED_PREVIEW === "1" ||
      (env.EAS_BUILD_PROFILE && env.EAS_BUILD_PROFILE !== channel) ||
      (env.EAS_BUILD_PLATFORM && env.EAS_BUILD_PLATFORM !== "android"))
    throw Error("Supervisor OTA needs its own Android variant and channel, separate from acceptance and web.");

  if (pin.owner !== "louaydars-team" || pin.slug !== IDENTITY.slug ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(pin.projectId || "") ||
      previewProjects.some(p => p.projectId === pin.projectId) ||
      (config.extra?.eas?.projectId && config.extra.eas.projectId !== pin.projectId) ||
      (env.EAS_PROJECT_ID && env.EAS_PROJECT_ID !== pin.projectId))
    throw Error("Supervisor OTA requires a reviewed, dedicated Expo project in supervisor-ota.json.");

  // Preview always uses the audited sandbox and its own app storage. Production uses config.ts's
  // built-in constants only. Neither an unconfigured preview nor a stray override may change servers.
  if (preview) {
    const backend = loadPreview();
    if (env.EXPO_PUBLIC_SUPABASE_URL !== backend.supabaseUrl || env.EXPO_PUBLIC_SUPABASE_KEY !== backend.supabaseAnonKey)
      throw Error("Supervisor OTA preview requires the reviewed isolated server and public key.");
  } else if (env.EXPO_PUBLIC_SUPABASE_URL || env.EXPO_PUBLIC_SUPABASE_KEY) {
    throw Error("Supervisor production OTA must use the built-in production server.");
  }

  const pkg = preview ? IDENTITY.package + ".preview" : IDENTITY.package;
  return {
    ...config,
    name: preview ? "معاينة مشرفة NatureCare" : IDENTITY.name,
    scheme: preview ? IDENTITY.scheme + "-preview" : IDENTITY.scheme,
    android: { ...config.android, package: pkg },
    ios: { ...config.ios, bundleIdentifier: pkg },
    owner: pin.owner, slug: pin.slug,
    runtimeVersion: { policy: "fingerprint" },
    updates: {
      enabled: true, url: "https://u.expo.dev/" + pin.projectId,
      requestHeaders: { "expo-channel-name": channel },
      // Always start on the cached or embedded app. The next cold launch can use the completed
      // download. A foreground resume MUST NOT restart a payment, checkout, or conversation.
      checkAutomatically: "ON_LOAD", fallbackToCacheTimeout: 0, useEmbeddedUpdate: true,
    },
    extra: { ...config.extra, supervisorUpdateEnvironment: environment, eas: { projectId: pin.projectId } },
  };
}

module.exports = { supervisorOta };
