// Local verification only. The runtime on an existing APK must be supplied by the
// reviewed binary record, not another invocation of the JS export on this checkout.
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { IDENTITY } = require("./supervisor-config.cjs");

function verifySupervisorUpdate(config, pin, channel, runtime, installed) {
  const preview = channel === "supervisor-preview";
  const updates = config.updates;
  if ((!preview && channel !== "supervisor-production") ||
      config.extra?.appVariant !== "supervisor" || config.owner !== pin.owner || config.slug !== pin.slug ||
      config.extra?.supervisorUpdateEnvironment !== (preview ? "preview" : "production") ||
      config.android?.package !== IDENTITY.package + (preview ? ".preview" : "") ||
      !pin.projectId || pin.projectId !== config.extra?.eas?.projectId ||
      updates?.url !== "https://u.expo.dev/" + pin.projectId ||
      updates.requestHeaders?.["expo-channel-name"] !== channel ||
      updates.enabled !== true || updates.useEmbeddedUpdate !== true || updates.disableAntiBrickingMeasures ||
      updates.checkAutomatically !== "ON_LOAD" || updates.fallbackToCacheTimeout !== 0 ||
      (config.android?.runtimeVersion ?? config.runtimeVersion)?.policy !== "fingerprint")
    throw Error("The resolved environment is not the selected supervisor OTA configuration.");
  if (!/^[a-f0-9]{40,64}$/.test(runtime || "") || (installed !== "--candidate" && installed !== runtime))
    throw Error("The Android runtime does not match. Review a new APK before sending an update.");
  return { channel, package: config.android.package, version: config.version, runtime, candidateOnly: installed === "--candidate" };
}

if (require.main === module) {
  const cwd = path.join(__dirname, "..");
  const [channel, installed] = process.argv.slice(2);
  if (!channel || !installed || channel !== process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL)
    throw Error("Select the configured supervisor channel and a recorded Android runtime or --candidate.");
  process.env.EXPO_NO_DOTENV = "1";
  process.env.EXPO_NO_TELEMETRY = "1";
  const { exp } = require("expo/config").getConfig(cwd, { isPublicConfig: true });
  const result = execFileSync(process.execPath, [path.join(cwd, "node_modules/expo-updates/bin/cli.js"),
    "runtimeversion:resolve", "--platform", "android"], { cwd, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  const { runtimeVersion } = JSON.parse(result);
  console.log(JSON.stringify(verifySupervisorUpdate(exp, require("../supervisor-ota.json"), channel, runtimeVersion, installed)));
}

module.exports = { verifySupervisorUpdate };
