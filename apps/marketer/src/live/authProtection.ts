import AsyncStorage from "@react-native-async-storage/async-storage";
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { Buffer } from "buffer";
import { vault } from "./vault";

const cryptoOptions = {
  requireAuthentication: true,
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  authenticationPrompt: "تحقّقي ببصمتك للدخول إلى NatureCare",
};
let unlockedKey: AESEncryptionKey | undefined;
let writes: Promise<unknown> = Promise.resolve();

function serial<T>(action: () => Promise<T>): Promise<T> {
  const task = writes.then(action);
  writes = task.catch(() => {});
  return task;
}
const marker = (key: string) => `${key}.biometry`;
const sealedName = (key: string) => `${key}.sealed`;

export async function hasBiometricLogin(key: string) {
  return Platform.OS !== "web" && (await AsyncStorage.getItem(marker(key))) === "1";
}
export async function canRememberLogin() {
  return Platform.OS !== "web" &&
    await LocalAuthentication.getEnrolledLevelAsync() === LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG;
}

async function seal(key: string, value: string, secret: AESEncryptionKey) {
  const envelope = JSON.stringify({ key, value });
  const payload = await aesEncryptAsync(new Uint8Array(Buffer.from(envelope, "utf8")), secret);
  await AsyncStorage.setItem(sealedName(key), Buffer.from(await payload.combined()).toString("base64"));
}
async function unseal(key: string, secret: AESEncryptionKey) {
  const data = await AsyncStorage.getItem(sealedName(key));
  if (!data) return null;
  try {
    const opened = await aesDecryptAsync(AESSealedData.fromCombined(data), secret);
    const result = JSON.parse(Buffer.from(opened).toString("utf8"));
    return result.key === key && typeof result.value === "string" ? result.value as string : null;
  } catch { return null; }
}

export const authStorage = {
  getItem: (key: string) => serial(async () => {
    if (!await hasBiometricLogin(key)) return vault.get<string>(key);
    return unlockedKey ? unseal(key, unlockedKey) : null;
  }),
  setItem: (key: string, value: string) => serial(async () => {
    if (!await hasBiometricLogin(key)) return vault.set(key, value);
    if (!unlockedKey) throw Error("افتحي الدخول بالبصمة أولاً.");
    await seal(key, value, unlockedKey);
  }),
  removeItem: (key: string) => serial(async () => {
    await vault.remove(key);
    if (await hasBiometricLogin(key)) await clearBiometricLogin(key);
  }),
};
async function clearBiometricLogin(key: string) {
  unlockedKey = undefined;
  await AsyncStorage.multiRemove([sealedName(key), marker(key)]);
  await SecureStore.deleteItemAsync(marker(key)).catch(() => {});
}

export function enableBiometricLogin(key: string, session: string) {
  return serial(async () => {
    if (!await canRememberLogin()) throw Error("فعّلي بصمة قوية من إعدادات الجهاز أولاً.");
    const secret = await AESEncryptionKey.generate();
    await SecureStore.setItemAsync(marker(key), await secret.encoded("hex"), cryptoOptions);
    await seal(key, session, secret);
    await vault.remove(key);
    await AsyncStorage.setItem(marker(key), "1");
    unlockedKey = secret;
  });
}
export function disableBiometricLogin(key: string, session?: string) {
  return serial(async () => {
    if (Platform.OS === "web" || !await hasBiometricLogin(key)) return;
    if (session) await vault.set(key, session);
    await clearBiometricLogin(key);
  });
}
export async function unlockBiometricLogin(key: string) {
  const hex = await SecureStore.getItemAsync(marker(key), cryptoOptions);
  if (!hex) throw Error("انتهى حفظ الدخول بالبصمة. ادخلي بكلمة المرور.");
  const secret = await AESEncryptionKey.import(hex, "hex");
  const value = await unseal(key, secret);
  if (!value) throw Error("انتهى حفظ الدخول بالبصمة. ادخلي بكلمة المرور.");
  const tokens = JSON.parse(value) as { access_token: string; refresh_token: string };
  if (!tokens.access_token || !tokens.refresh_token) throw Error("الجلسة المحفوظة غير متاحة.");
  unlockedKey = secret;
  return tokens;
}
export function clearUnlock() {
  unlockedKey = undefined;
}

export type LocalLocks = { app: boolean; wallet: boolean; payout: boolean };
export const noLocks = { app: false, wallet: false, payout: false };
/** Web reviews only: the browser has no device locks, so a review stands in the payout lock (the one lock that leaves
 *  the web build usable) with `window.__naturecareLocksReview = { payout: true }`, set before she signs in. Unset
 *  (always, outside a review), no locks, as before. It can only add a lock, never remove one; never on the phone. */
export function webReviewLocks(): LocalLocks {
  if (Platform.OS !== "web") return noLocks;
  const review = (globalThis as unknown as { __naturecareLocksReview?: { payout?: unknown } }).__naturecareLocksReview;
  return { ...noLocks, payout: review?.payout === true };
}
export async function confirmOnDevice(reason: string) {
  if (Platform.OS === "web") return false;
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: reason,
    cancelLabel: "إلغاء",
    fallbackLabel: "استخدام رمز الجهاز",
    disableDeviceFallback: false,
    biometricsSecurityLevel: "strong",
  });
  return result.success;
}
