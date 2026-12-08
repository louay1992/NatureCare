// Tells the server which build this device runs (captain_report_app), so management sees each captain's app version
// (owner batch, 2 December 2026). The device id is a random id kept on the device; no hardware identifier is sent.
// At most one report every 30 minutes per app run, plus one at once for a new account; failures are silent and the
// next foreground retries.
import { Platform } from "react-native";
import * as Application from "expo-application";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { client } from "./api";
import { config } from "./config";

const KEY = "nc-captain-device-id";
const EVERY_MS = 30 * 60_000;
let last = { owner: "", at: 0 };
let flight: Promise<void> | null = null;

export async function deviceId() {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  if (saved && /^[0-9a-f-]{36}$/i.test(saved)) return saved;
  const made = Crypto.randomUUID();
  await AsyncStorage.setItem(KEY, made).catch(() => undefined);
  return made;
}

// Android carries its versionCode; a web export has none, so it uses the same scheme the releases follow
// (3.6.0 → 36000, 3.6.91 → 36091).
const codeOf = (version: string) => {
  const [major, minor, patch] = version.split(".").map(Number);
  return [major, minor, patch].every(Number.isSafeInteger) ? major * 10000 + minor * 1000 + patch : 0;
};

export function appBuild() {
  const constants = (Platform.constants || {}) as { Brand?: string; Model?: string; Release?: string };
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? "0";
  return {
    version,
    code: Number(Application.nativeBuildVersion ?? Constants.expoConfig?.android?.versionCode ?? codeOf(version)),
    channel: config.supabaseAnonKey.includes("acceptance") ? "acceptance" : config.preview ? "preview" : "production",
    platform: Platform.OS === "android" || Platform.OS === "ios" ? Platform.OS : "web",
    os: Platform.OS === "android" ? constants.Release ?? String(Platform.Version) : String(Platform.Version ?? ""),
    model: [constants.Brand, constants.Model].filter(Boolean).join(" ").slice(0, 64) || null,
  };
}

export function reportAppVersion(owner: string | undefined) {
  if (!owner || flight || (last.owner === owner && Date.now() - last.at < EVERY_MS)) return;
  flight = (async () => {
    const build = appBuild();
    if (!Number.isSafeInteger(build.code) || build.code < 1) return;
    const { error } = await client.rpc("captain_report_app", {
      p_device: await deviceId(), p_version: build.version, p_code: build.code, p_channel: build.channel,
      p_platform: build.platform, p_os: build.os, p_model: build.model,
    });
    if (!error) last = { owner, at: Date.now() };
  })().catch(() => undefined).finally(() => { flight = null; });
}
