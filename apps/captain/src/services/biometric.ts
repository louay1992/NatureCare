// Saved login with the device's biometrics (design reference v1.7, section 2): an opt-in for this device only.
// The marker is stored with requireAuthentication, so reading it shows the system prompt, and Android invalidates it when
// the enrolled fingerprints change. Logout, an account switch or disabling it removes both entries.
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const LOCKED = "nc-captain-biometric",
  OWNER = "nc-captain-biometric-owner";
const guarded = (prompt: string): SecureStore.SecureStoreOptions => ({
  requireAuthentication: true,
  authenticationPrompt: prompt,
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
});

export type Unlock = "ok" | "cancelled" | "changed";

export const biometric = {
  /** A device that can show a strong biometric prompt with enrolled fingerprints or face. */
  available(): boolean {
    if (Platform.OS === "web") return false;
    try {
      return SecureStore.canUseBiometricAuthentication();
    } catch {
      return false;
    }
  },
  /** The account this device saved its login for, without prompting. */
  async owner(): Promise<string | null> {
    if (Platform.OS === "web") return null;
    return SecureStore.getItemAsync(OWNER).catch(() => null);
  },
  /** Turning it on needs a successful prompt; a cancelled prompt leaves it off. */
  async enable(owner: string) {
    await SecureStore.setItemAsync(LOCKED, owner, guarded("أكّد بصمتك لحفظ الدخول على هذا الجهاز"));
    await SecureStore.setItemAsync(OWNER, owner, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  async disable() {
    await Promise.all([SecureStore.deleteItemAsync(LOCKED).catch(() => {}), SecureStore.deleteItemAsync(OWNER).catch(() => {})]);
  },
  /** Shows the system prompt. "changed" means the saved login no longer opens (fingerprints changed or another account). */
  async unlock(owner: string): Promise<Unlock> {
    try {
      const value = await SecureStore.getItemAsync(LOCKED, guarded("افتح كابتن NatureCare"));
      if (value === owner) return "ok";
      return "changed";
    } catch (e) {
      const text = String((e as Error)?.message || e).toLowerCase();
      // Only a key Android invalidated (new fingerprints) is final; a cancel, timeout or lockout can be tried again.
      return /invalidated|permanently|keypermanentlyinvalidated|could not decrypt|unable to decrypt/.test(text) ? "changed" : "cancelled";
    }
  },
};
