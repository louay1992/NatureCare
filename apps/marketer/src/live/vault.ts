import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import {
  AESEncryptionKey,
  AESSealedData,
  aesEncryptAsync,
  aesDecryptAsync,
} from "expo-crypto";
import { Buffer } from "buffer";
import { isSnapshot } from "./cataloguePages";
import { persistSnapshot, restoreSnapshot, forgetSnapshot } from "./snapshotStore";
import { diagnostics } from "../diagnostics";
import { criticalEntry, openOrForget, VAULT_LIMIT } from "./vaultCore";
// The phone's vault: the key in SecureStore, the sealed entries in AsyncStorage. The browser has its own vault
// (vault.web.ts, picked by Metro): a WebCrypto key that cannot be exported, kept in IndexedDB.
const PREFIX = "nc-marketer-v2:";
let keyFlight: Promise<AESEncryptionKey> | undefined;
async function encryptionKey() {
  if (!keyFlight)
    keyFlight = (async () => {
      const raw = await SecureStore.getItemAsync("nc-marketer-key");
      if (raw) return AESEncryptionKey.import(raw, "hex");
      const key = await AESEncryptionKey.generate();
      const hex = await key.encoded("hex");
      await SecureStore.setItemAsync("nc-marketer-key", hex, {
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
async function seal(key: string, value: unknown) {
  const text = JSON.stringify({ key, value });
  if (text.length > VAULT_LIMIT) throw Error("حجم النسخة المحلية كبير");
  const sealed = await aesEncryptAsync(new Uint8Array(Buffer.from(text, "utf8")), await encryptionKey());
  return Buffer.from(await sealed.combined()).toString("base64");
}
async function openPage(key: string, raw: string) {
  const plain = await aesDecryptAsync(AESSealedData.fromCombined(raw), await encryptionKey());
  const result = JSON.parse(Buffer.from(plain).toString("utf8"));
  if (result.key !== key) throw Error("snapshot_mismatch");
  return result.value;
}
export const vault = {
  async set(key: string, value: unknown) {
    if (isSnapshot(key)) {
      await persistSnapshot(key, value, seal);
      await AsyncStorage.removeItem(PREFIX + key);
      return;
    }
    await AsyncStorage.setItem(PREFIX + key, await seal(key, value));
  },
  async get<T>(key: string): Promise<T | null> {
    if (isSnapshot(key)) {
      const next = await restoreSnapshot<T>(key, openPage);
      if (next != null) return next;
    }
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return null;
    // A key the device cannot give right now is not a reason to drop her data, so it is read outside the guard.
    // An entry this key cannot open is forgotten and read as "nothing saved" (vaultCore.openOrForget).
    const keyMaterial = await encryptionKey();
    return openOrForget<T>(async () => {
      const plain = await aesDecryptAsync(
        AESSealedData.fromCombined(raw),
        keyMaterial,
      );
      const result = JSON.parse(Buffer.from(plain).toString("utf8"));
      if (result.key !== key) throw Error("unreadable");
      return result.value as T;
    }, () => {
      // A lost order or money draft is told to diagnostics (by its kind only), so a loss is never silent.
      const kind = criticalEntry(key);
      if (kind) try { diagnostics.capture(Error("vault_entry_lost"), { category: "vault", operation: kind, cause: "unreadable" }); } catch { /* never blocks */ }
      return AsyncStorage.removeItem(PREFIX + key);
    });
  },
  async remove(key: string) {
    if (isSnapshot(key)) await forgetSnapshot(key).catch(() => {});
    await AsyncStorage.removeItem(PREFIX + key);
  },
};

/** The browser's earlier vault left unreadable entries behind (vault.web.ts); the phone never did. */
export async function legacyVaultCleared(): Promise<string[]> {
  return [];
}

/** The phone's vault always outlives the app (vault.web.ts can fall back to memory in a browser that refuses storage). */
export async function vaultIsEphemeral(): Promise<boolean> {
  return false;
}

/** The browser is asked to keep its storage (vault.web.ts); the phone's storage is already the app's own. */
export async function requestDurableStorage(): Promise<boolean> {
  return true;
}
