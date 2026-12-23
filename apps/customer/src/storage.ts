// The cart's own corner of the device's storage, apart from any other NatureCare app on the same device or domain.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { answeredAttempt, attemptAfterSignOut, keepAttempt, lostAmong, readAttempt, type LostAttempt, type SentAttempt } from "./checkout";

const PREFIX = "naturecare.customer.";

export const cartStorageKey = (code: string) => `${PREFIX}cart.${code}`;
/** An order sent from this store by this account that she has not seen placed yet (checkout.ts, SentAttempt): one place for
 *  each account, so the next person's order never takes it. */
const ATTEMPT = `${PREFIX}attempt.`;
const slot = (code: string, user: string) => `${ATTEMPT}${code}.${user}`;

export async function load(key: string): Promise<string | null> {
  try { return await AsyncStorage.getItem(key); } catch { return null; }
}

export async function save(key: string, value: string) {
  try { await AsyncStorage.setItem(key, value); } catch { /* full or blocked storage: the cart lives on in memory */ }
}

export async function forget(key: string) {
  try { await AsyncStorage.removeItem(key); } catch { /* storage blocked: nothing was kept */ }
}

/** One page of this device at a time (its tabs share the attempts and the cart), where the browser can hold the others back.
 *  A browser hands what one tab wrote to the others a moment later, so the next tab waits that long too: let in at once,
 *  it would not see the attempt just written, and would send a second order. The answer itself does not wait. */
const SEEN_BY_OTHERS_MS = 500;
export const alone = <T,>(work: () => Promise<T>): Promise<T> =>
  typeof navigator !== "undefined" && navigator.locks
    ? new Promise<T>((resolve, reject) => {
      navigator.locks.request("naturecare.customer.order", async () => {
        await work().then(resolve, reject);
        await new Promise((next) => setTimeout(next, SEEN_BY_OTHERS_MS));
      }).catch(reject);
    })
    : work();
export const saveAttempt = (code: string, user: string, attempt: SentAttempt) => save(slot(code, user), keepAttempt(code, user, attempt));
/** The unseen order to ask her about before anything leaves (checkout.ts, lostAmong), as the device holds it now: another
 *  tab, or an earlier visit, may have sent one since this page opened. */
export async function lostAttempt(code: string, user: string, known?: string): Promise<LostAttempt | null> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(ATTEMPT));
    return lostAmong(await Promise.all(keys.map(load)), code, user, known);
  } catch { return null; }
}
/** An attempt whose answer reached her: only itself leaves the device, never one that took its place. */
export async function forgetAttempt(code: string, user: string, key: string) {
  if (readAttempt(await load(slot(code, user)), user)?.key === key) await forget(slot(code, user));
}
/** Its order came after she had left the page: it stays, to be shown to her before another. */
export async function answerAttempt(code: string, user: string, key: string, order: string) {
  const next = answeredAttempt(await load(slot(code, user)), user, key, order);
  if (next) await save(slot(code, user), next);
}

/** Signing out leaves nothing of her account on the device: every store's cart goes (the next person starts empty, and
 *  her carts wait on her account), and so does what was kept of her orders. An order she has not seen placed leaves only
 *  what asking about it takes (checkout.ts, attemptAfterSignOut). */
export async function forgetCarts() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    for (const key of keys.filter((k) => k.startsWith(ATTEMPT))) {
      const bare = attemptAfterSignOut(await load(key));
      await (bare ? save(key, bare) : forget(key));
    }
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(`${PREFIX}cart.`) || k.startsWith(`${PREFIX}orders.`)));
  } catch { /* storage blocked: nothing kept to forget */ }
}
