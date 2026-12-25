// The cart's own corner of the device's storage, apart from any other NatureCare app on the same device or domain.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { CartShelf } from "./cartSync";
import { answeredAttempt, attemptAfterSignOut, keepAttempt, lostAmong, readAttempt, type LostAttempt, type SentAttempt } from "./checkout";

const PREFIX = "naturecare.customer.";

/** What she is writing to a store's seller and what left without an answer: one place for each account («guest» before she
 *  signs in), so nobody finds another's words. */
export const chatStorageKey = (code: string, who: string) => `${PREFIX}chat.${code}.${who}`;
export const cartStorageKey = (code: string) => `${PREFIX}cart.${code}`;
/** An order sent from this store by this account that she has not seen placed yet (checkout.ts, SentAttempt): one place for
 *  each account, so the next person's order never takes it. */
const ATTEMPT = `${PREFIX}attempt.`;
const slot = (code: string, user: string) => `${ATTEMPT}${code}.${user}`;

/** What a full or blocked storage would not take, for as long as this page is open. */
const unkept = new Map<string, string>();
export async function load(key: string): Promise<string | null> {
  const here = unkept.get(key);
  if (here !== undefined) return here;
  try { return await AsyncStorage.getItem(key); } catch { return null; }
}

export async function save(key: string, value: string) {
  try { await AsyncStorage.setItem(key, value); unkept.delete(key); } catch { unkept.set(key, value); }
}

export async function forget(key: string) {
  unkept.delete(key);
  try { await AsyncStorage.removeItem(key); } catch { /* storage blocked: nothing was kept */ }
}

/** One page of this device at a time (its tabs share the attempts and the cart), where the browser can hold the others back.
 *  A browser hands what one tab wrote to the others a moment later, so the next tab waits that long too: let in at once,
 *  it would not see the attempt just written, and would send a second order. The answer itself does not wait. */
const SEEN_BY_OTHERS_MS = 500;
const oneTab = <T,>(name: string, work: () => Promise<T>): Promise<T> =>
  typeof navigator !== "undefined" && navigator.locks
    ? new Promise<T>((resolve, reject) => {
      navigator.locks.request(name, async () => {
        await work().then(resolve, reject);
        await new Promise((next) => setTimeout(next, SEEN_BY_OTHERS_MS));
      }).catch(reject);
    })
    : work();
export const alone = <T,>(work: () => Promise<T>) => oneTab(`${PREFIX}order`, work);

/** One after another on this page. */
function queue() {
  let last: Promise<unknown> = Promise.resolve();
  return <T,>(work: () => Promise<T>): Promise<T> => { const mine = last.then(work); last = mine.catch(() => undefined); return mine; };
}
const syncs = queue(), steps = queue();
/** Her cart meets her account's one sync at a time on this device (cartSync.ts), apart from the orders: a slow save never
 *  holds a confirmation back. */
export const inTurn = <T,>(code: string, work: () => Promise<T>) => syncs(() => oneTab(`${PREFIX}cart.${code}`, work));

const ACCOUNT = ".account";
/** Someone signs in: the carts here were not hers until now, and are compared with her account from the start. */
export async function forgetAccounts() {
  try { for (const key of await AsyncStorage.getAllKeys()) if (key.startsWith(`${PREFIX}cart.`) && key.endsWith(ACCOUNT)) await forget(key); } catch { /* storage blocked: nothing kept */ }
}

/** One store's cart as this device keeps it, and beside it what her account was last known to hold (cartSync.ts). */
export function cartKept(code: string, user: string): Pick<CartShelf, "user" | "code" | "cart" | "putCart" | "met" | "putMet" | "now" | "hold"> {
  const cart = cartStorageKey(code), met = cart + ACCOUNT;
  // Never newer on the device than the cart beside it: a product the storage had no room for would read as one she removed.
  const putMet = async (raw: string) => { if (unkept.has(cart)) unkept.set(met, raw); else await save(met, raw); };
  return { user, code, cart: () => load(cart), putCart: (raw) => save(cart, raw), met: () => load(met), putMet, now: Date.now, hold: steps };
}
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
 *  her carts wait on her account), and so do what was kept of her orders and notifications and every message not sent yet. An order she has not seen placed leaves only
 *  what asking about it takes (checkout.ts, attemptAfterSignOut). */
export const forgetCarts = () => steps(async () => {
  try {
    const keys = await AsyncStorage.getAllKeys();
    for (const key of keys.filter((k) => k.startsWith(ATTEMPT))) {
      const bare = attemptAfterSignOut(await load(key));
      await (bare ? save(key, bare) : forget(key));
    }
    const hers = (key: string) => ["cart.", "orders.", "chat.", "notices."].some((part) => key.startsWith(PREFIX + part));
    for (const key of [...unkept.keys()]) if (hers(key)) unkept.delete(key);
    await AsyncStorage.multiRemove(keys.filter(hers));
  } catch { /* storage blocked: nothing kept to forget */ }
});
