// app.json stays the single source of the app's identity (name, package, version, build number).
// This file only adds Firebase for push notifications when the public client file for THIS package exists.
// Register an Android app "net.naturecare.marketer" in the existing Firebase project (naturecare-a7173) and save
// its google-services.json as firebase-client.public.json next to this file (it holds no secret).
const fs = require("node:fs");
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");

module.exports = ({ config }) => {
  const preview = process.env.EXPO_PUBLIC_MARKETER_PREVIEW === "1";
  const sharedPreview = process.env.NATURECARE_SHARED_PREVIEW === "1";
  if (sharedPreview && !preview) throw Error("Shared web preview must use the isolated marketer variant.");
  // The production marketer web (web.nature-care.net, served under /marketer) uses the production backend only.
  const marketerWeb = process.env.NATURECARE_MARKETER_WEB === "1";
  if (marketerWeb && (preview || sharedPreview || process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1"))
    throw Error("The production marketer web is its own variant: no preview, shared preview or acceptance build.");
  // Google on the production web returns to https://web.nature-care.net/, which must first be in Supabase Auth's Redirect
  // URLs (otherwise GoTrue sends her to the Site URL and she never comes back). Off until the owner adds it, then built
  // with NATURECARE_MARKETER_GOOGLE_WEB=1 (docs/google-sign-in.ar.md).
  const googleWebRedirect = marketerWeb && process.env.NATURECARE_MARKETER_GOOGLE_WEB === "1";
  if (preview) config = require("./build/preview-config.cjs")(config, process.env);
  // «مشرفة NatureCare» (owner's brief, section 6): the same source under the supervisor's own identity and session.
  const supervisor = process.env.EXPO_PUBLIC_APP_VARIANT === "supervisor";
  if (process.env.EXPO_PUBLIC_APP_VARIANT && !supervisor) throw Error("Unknown app variant: " + process.env.EXPO_PUBLIC_APP_VARIANT);
  if (supervisor) config = require("./build/supervisor-config.cjs")(config, process.env);
  const ota = !!process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL;
  if (ota) config = require("./build/supervisor-ota.cjs").supervisorOta(config, process.env);
  const teamPreview = ota && config.extra.supervisorUpdateEnvironment === "preview";
  const google = process.env.GOOGLE_SERVICES_FILE || path.join(__dirname, teamPreview ? "firebase-supervisor-preview.public.json" :
    preview ? "firebase-preview.public.json" : supervisor ? "firebase-supervisor.public.json" : "firebase-client.public.json");
  if (ota && !teamPreview && !fs.existsSync(google)) throw Error("Supervisor production OTA requires its own Firebase client.");
  if (preview && !fs.existsSync(google)) throw Error("Preview needs its own Firebase Android configuration for net.naturecare.marketer.preview; never reuse the production client.");
  let firebaseConfigured = false;
  if (fs.existsSync(google)) {
    const firebase = JSON.parse(fs.readFileSync(google, "utf8"));
    if (
      firebase.project_info?.project_id !== "naturecare-a7173" ||
      !firebase.client?.some((c) => c.client_info?.android_client_info?.package_name === config.android.package)
    )
      throw Error("Firebase must be the NatureCare project with an Android app for " + config.android.package);
    if (preview && !isDeepStrictEqual(firebase, JSON.parse(fs.readFileSync(path.join(__dirname, "firebase-preview.public.json"), "utf8"))))
      throw Error("Preview Firebase must match the reviewed public client file.");
    firebaseConfigured = true;
  }
  // Only an acceptance build that talks to the local stack over plain HTTP allows cleartext traffic.
  const acceptance = process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1";
  return {
    ...config,
    updates: preview || ota ? config.updates : { enabled: false },
    name: acceptance ? config.name + " (قبول)" : config.name,
    plugins: [...(config.plugins || []), ["../../packages/diagnostics-native/plugin.cjs", {url:process.env.EXPO_PUBLIC_SUPABASE_URL, key:process.env.EXPO_PUBLIC_SUPABASE_KEY, environment:preview || teamPreview?"preview":acceptance?"acceptance":"production"}], "../../packages/diagnostics-native/gwp-asan.cjs", ["expo-build-properties", { android: { usesCleartextTraffic: acceptance } }]],
    android: { ...config.android, ...(firebaseConfigured ? { googleServicesFile: google } : {}) },
    extra: { ...config.extra, firebaseConfigured, appVariant: supervisor ? "supervisor" : "marketer", marketerPreview: preview, sharedSalesWeb: marketerWeb || sharedPreview, marketerWeb, googleWebRedirect, sourceCommit: preview || ota ? undefined : process.env.EXPO_PUBLIC_SOURCE_COMMIT },
    // tsconfig "paths" only give TypeScript the shared kit's React types; Metro resolves "@naturecare/ui" itself (metro.config.js).
    experiments: { ...config.experiments, tsconfigPaths: false, ...(sharedPreview || marketerWeb ? { baseUrl: "/marketer" } : {}) },
  };
};
