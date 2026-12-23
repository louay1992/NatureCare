// The cart's own corner of the device's storage, apart from any other NatureCare app on the same device or domain.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { attemptAfterSignOut, lostAmong, readAttempt, type LostAttempt } from "./checkout";

const PREFIX = "naturecare.customer.";

export const cartStorageKey = (code: string) => `${PREFIX}cart.${code}`;
/** An order sent from this store whose answer has not come (checkout.ts, SentAttempt). */
const ATTEMPT = `${PREFIX}attempt.`;
export const attemptStorageKey = (code: string) => ATTEMPT + code;

export async function load(key: string): Promise<string | null> {
  try { return await AsyncStorage.getItem(key); } catch { return null; }
}

export async function save(key: string, value: string) {
  try { await AsyncStorage.setItem(key, value); } catch { /* full or blocked storage: the cart lives on in memory */ }
}

export async function forget(key: string) {
  try { await AsyncStorage.removeItem(key); } catch { /* storage blocked: nothing was kept */ }
}

/** The unanswered order to ask her about before anything leaves (checkout.ts, lostAmong), as the device holds it now:
 *  another tab, or an earlier visit, may have sent one since this page opened. */
export async function lostAttempt(code: string, phone: string, user: string | null, reorder?: string): Promise<LostAttempt | null> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(ATTEMPT));
    const kept = await Promise.all(keys.map(async (k) => ({ code: k.slice(ATTEMPT.length), raw: await load(k) })));
    return lostAmong(kept, code, phone, user, reorder);
  } catch { return null; }
}

/** An attempt that has its answer: only itself leaves the device, never one that took its place. */
export async function forgetAttempt(code: string, key: string, phone: string, user: string | null) {
  if (readAttempt(await load(attemptStorageKey(code)), code, phone, user)?.key === key) await forget(attemptStorageKey(code));
}

/** Signing out leaves nothing of her account on the device: every store's cart goes (the next person starts empty, and
 *  her carts wait on her account), and so does what was kept of her orders. An order still unanswered leaves only what
 *  asking about it takes (checkout.ts, attemptAfterSignOut). */
export async function forgetCarts(user: string | null) {
  try {
    const keys = await AsyncStorage.getAllKeys();
    for (const key of keys.filter((k) => k.startsWith(ATTEMPT))) {
      const bare = attemptAfterSignOut(await load(key), user);
      await (bare ? save(key, bare) : forget(key));
    }
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(`${PREFIX}cart.`) || k.startsWith(`${PREFIX}orders.`)));
  } catch { /* storage blocked: nothing kept to forget */ }
}
