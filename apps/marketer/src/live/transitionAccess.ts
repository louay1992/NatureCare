import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { requestRpc, server } from "./api";
import { appVariant } from "./variant";


export const channel = Platform.OS === "web" ? "web" : appVariant;
const key = server.sessionKey + ".used-sales-app." + channel;
let entered = false;

export async function transitionEnabled(proof?: string, signal?: AbortSignal) {
  const result = await requestRpc("sales_login_mode", { p_channel: channel, p_device: proof ?? null }, signal);
  return !result.error && result.data === true;
}

// The device keeps one presentation bit only, never the number, role or credentials.
export function completedEntry() {
  entered = true;
  void AsyncStorage.setItem(key, "1").catch(() => {});
  void requestRpc("transition_entered").catch(() => {});
}

export async function firstScreen(signal: AbortSignal) {
  const [enabled, returning] = await Promise.all([
    transitionEnabled(undefined, signal), AsyncStorage.getItem(key).catch(() => null),
  ]);
  return { enabled, smart: enabled && !entered && !returning };
}
