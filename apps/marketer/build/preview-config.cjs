// Preview identity and OTA selection. Production continues to read app.json.
module.exports = function previewConfig(config, env) {
  const project = require("../preview-project.json");
  const url = env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = env.EXPO_PUBLIC_SUPABASE_KEY?.trim();
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url || "") || url === "https://kppfaheorfkpifihjcpw.supabase.co")
    throw Error("Preview requires a separate HTTPS NatureCare acceptance Supabase project; production is forbidden.");
  if (!/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key || "")) throw Error("Preview needs the acceptance project's public sb_publishable key.");
  if (env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1") throw Error("Phone preview and emulator-only acceptance are separate build variants.");
  const projectId = env.MARKETER_PREVIEW_EXPO_PROJECT_ID?.trim() || project.projectId;
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(projectId || ""))
    throw Error("Set MARKETER_PREVIEW_EXPO_PROJECT_ID to the real Expo preview project's UUID.");
  const buildNumber = Number(env.MARKETER_PREVIEW_BUILD_NUMBER || config.android.versionCode);
  if (!Number.isInteger(buildNumber) || buildNumber < 1 || buildNumber > 2100000000) throw Error("Preview build number must be a positive Android versionCode.");
  return {
    ...config,
    name: "معاينة مسوّقة NatureCare",
    slug: project.slug,
    scheme: "naturecare-marketer-preview",
    owner: env.MARKETER_PREVIEW_EXPO_OWNER || project.owner,
    android: { ...config.android, package: "net.naturecare.marketer.preview", versionCode: buildNumber },
    ios: { ...config.ios, bundleIdentifier: "net.naturecare.marketer.preview" },
    runtimeVersion: { policy: "fingerprint" },
    updates: {
      enabled: true,
      url: "https://u.expo.dev/" + projectId,
      requestHeaders: { "expo-channel-name": "marketer-preview" },
      // Fetch/apply are deliberate actions in PreviewTools, never a reload in the middle of a transaction.
      checkAutomatically: "NEVER",
    },
    extra: { ...config.extra, eas: { projectId } },
  };
};
