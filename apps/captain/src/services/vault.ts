import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import {
  AESEncryptionKey,
  AESSealedData,
  aesEncryptAsync,
  aesDecryptAsync,
} from "expo-crypto";
import { Buffer } from "buffer";
import { browserVault } from "./browserVault";
import { native } from "./native";
import { config } from "./config";
import { legacySession } from "../domain/legacy";
const PREFIX = config.sessionNamespace ? config.sessionNamespace + ":captain:" : "nc-captain-v2:";
const KEY_NAME = config.sessionNamespace ? config.sessionNamespace + "-captain-key" : "nc-captain-key";
const persistent = Platform.OS === "web" && !config.preview &&
  globalThis.location?.origin === "https://captain.nature-care.net"
  ? browserVault(PREFIX + "key") : null;
export const sharedBrowserVault = persistent !== null;
let keyFlight: Promise<AESEncryptionKey> | undefined;
async function encryptionKey() {
  if (!keyFlight)
    keyFlight = (async () => {
      const raw =
        Platform.OS === "web"
          ? sessionStorage.getItem(PREFIX + "key")
          : await SecureStore.getItemAsync(KEY_NAME);
      if (raw) return AESEncryptionKey.import(raw, "hex");
      const key = await AESEncryptionKey.generate();
      const hex = await key.encoded("hex");
      if (Platform.OS === "web") sessionStorage.setItem(PREFIX + "key", hex);
      else
        await SecureStore.setItemAsync(KEY_NAME, hex, {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        });
      return key;
    })().catch((e) => {
      keyFlight = undefined;
      throw e;
    });
  return keyFlight;
}
// Only ciphertext enters AsyncStorage. Bind the envelope to its logical key.
export const vault = {
  async set(key: string, value: unknown) {
    const text = JSON.stringify({ key, value });
    if (text.length > 6 * 1024 * 1024) throw Error("حجم النسخة المحلية كبير");
    if (persistent) {
      await AsyncStorage.setItem(PREFIX + key, await persistent.seal(text));
      return;
    }
    const sealed = await aesEncryptAsync(
      new Uint8Array(Buffer.from(text, "utf8")),
      await encryptionKey(),
    );
    await AsyncStorage.setItem(
      PREFIX + key,
      Buffer.from(await sealed.combined()).toString("base64"),
    );
  },
  async get<T>(key: string): Promise<T | null> {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return null;
    if (persistent) {
      const text = await persistent.read(raw);
      if (!text) return null;
      const result = JSON.parse(text);
      return result.key === key ? (result.value as T) : null;
    }
    const keyMaterial = await encryptionKey();
    try {
      const plain = await aesDecryptAsync(
        AESSealedData.fromCombined(raw),
        keyMaterial,
      );
      const result = JSON.parse(Buffer.from(plain).toString("utf8"));
      return result.key === key ? (result.value as T) : null;
    } catch {
      await AsyncStorage.removeItem(PREFIX + key);
      return null;
    }
  },
  async remove(key: string) {
    await AsyncStorage.removeItem(PREFIX + key);
  },
  async clearAccount(owner: string) {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(
      keys.filter((k) => k.startsWith(PREFIX + "private:" + owner + ":")),
    );
  },
};
let migration: Promise<void> | undefined;
async function migrateLegacySession() {
  if (
    !native || config.preview ||
    (await vault.get("legacy-migrated")) ||
    (await vault.get("logged-out"))
  )
    return;
  if (!migration)
    migration = (async () => {
      const old = await native.legacyState();
      if (!old.read) return;
      if (old.signedOut) {
        await vault.set("logged-out", true);
        await native.clearPushBinding();
      } else if (old.session) {
        const session = legacySession(old, config.supabaseUrl);
        if (session) await vault.set("auth:sb-captain-native-auth", session);
      }
      // Keep the old localStorage untouched, even after a successful import.
      await vault.set("legacy-migrated", true);
    })()
      .catch(() => {})
      .finally(() => {
        migration = undefined;
      });
  await migration;
}
export const authStorage = {
  getItem: async (key: string) => {
    if (await vault.get("logged-out")) return null;
    let value = await vault.get<string>("auth:" + key);
    if (!value && key === "sb-captain-native-auth") {
      await migrateLegacySession();
      if (await vault.get("logged-out")) return null;
      value = await vault.get<string>("auth:" + key);
    }
    return value;
  },
  setItem: async (key: string, value: string) => {
    if (key === "sb-captain-native-auth")
      await vault.set("legacy-migrated", true);
    await vault.set("auth:" + key, value);
  },
  removeItem: async (key: string) => {
    if (key === "sb-captain-native-auth")
      await vault.set("legacy-migrated", true);
    await vault.remove("auth:" + key);
  },
  async clear() {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(
      keys.filter((k) => k.startsWith(PREFIX + "auth:")),
    );
  },
};
