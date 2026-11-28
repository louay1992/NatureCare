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
const PREFIX = "nc-marketer-v2:";
let keyFlight: Promise<AESEncryptionKey> | undefined;
async function encryptionKey() {
  if (!keyFlight)
    keyFlight = (async () => {
      const raw =
        Platform.OS === "web"
          ? sessionStorage.getItem(PREFIX + "key")
          : await SecureStore.getItemAsync("nc-marketer-key");
      if (raw) return AESEncryptionKey.import(raw, "hex");
      const key = await AESEncryptionKey.generate();
      const hex = await key.encoded("hex");
      if (Platform.OS === "web") sessionStorage.setItem(PREFIX + "key", hex);
      else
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
export const vault = {
  async set(key: string, value: unknown) {
    const text = JSON.stringify({ key, value });
    if (text.length > 6 * 1024 * 1024) throw Error("حجم النسخة المحلية كبير");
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
    const keyMaterial = await encryptionKey();
    try {
      const plain = await aesDecryptAsync(
        AESSealedData.fromCombined(raw),
        keyMaterial,
      );
      const result = JSON.parse(Buffer.from(plain).toString("utf8"));
      return result.key === key ? (result.value as T) : null;
    } catch {
      throw Error("تعذرت قراءة البيانات المحفوظة بأمان.");
    }
  },
  async remove(key: string) {
    await AsyncStorage.removeItem(PREFIX + key);
  },
};
