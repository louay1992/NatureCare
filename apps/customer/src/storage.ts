// The cart's own corner of the device's storage, apart from any other NatureCare app on the same device or domain.
import AsyncStorage from "@react-native-async-storage/async-storage";

const PREFIX = "naturecare.customer.";

export const cartStorageKey = (code: string) => `${PREFIX}cart.${code}`;
/** An order sent from this store whose answer has not come (checkout.ts, SentAttempt). */
export const attemptStorageKey = (code: string) => `${PREFIX}attempt.${code}`;

export async function load(key: string): Promise<string | null> {
  try { return await AsyncStorage.getItem(key); } catch { return null; }
}

export async function save(key: string, value: string) {
  try { await AsyncStorage.setItem(key, value); } catch { /* full or blocked storage: the cart lives on in memory */ }
}

export async function forget(key: string) {
  try { await AsyncStorage.removeItem(key); } catch { /* storage blocked: nothing was kept */ }
}

/** Signing out leaves nothing of her account on the device: every store's cart goes (the next person starts empty, and
 *  her carts wait on her account), and so does what was kept of her orders. */
export async function forgetCarts() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(`${PREFIX}cart.`) || k.startsWith(`${PREFIX}attempt.`) || k.startsWith(`${PREFIX}orders.`)));
  } catch { /* storage blocked: nothing kept to forget */ }
}
