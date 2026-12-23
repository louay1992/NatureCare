// One store's cart, on her device and on her account. What the server last confirmed is kept beside the cart on the device,
// for every tab of it: whichever tab saves next compares with that, so a change one tab could not save is saved by the
// other, and a line is only taken for removed elsewhere when her account really held it. No screen and no network of its own.
import { emptyCart, lineKey, storedCart, type Cart } from "./cart.ts";
import { cartFromServer, leftAfter, meetCart, mergeCarts, sameItems, serverItems, type SentAttempt, type ServerItem } from "./checkout.ts";
import type { OpenStore } from "./model.ts";

export type AccountCart = { items: ServerItem[]; revision: number };
export type Sent = Pick<SentAttempt, "lines" | "reorder" | "held">;
/** What her account held when the server last said so, what was sent since without an answer (it may have been saved), and
 *  the orders placed since it was last read. */
type Met = AccountCart & { user: string; sent?: ServerItem[][]; placed?: (Sent & { at: number })[] };
/** Her account as read from the server, asked for at `at`. */
export type AccountRead = AccountCart & { at: number };

/** The device and the account of one person, for one store. */
export type CartShelf = {
  user: string; code: string;
  cart(): Promise<string | null>; putCart(raw: string): Promise<void>;
  met(): Promise<string | null>; putMet(raw: string): Promise<void>;
  /** Whether the device is still hers: nothing is written under the next person. */
  hers(): Promise<boolean>;
  /** Her order from this store that she has not seen placed yet. */
  unseen(): Promise<Sent | null>;
  read(): Promise<AccountCart>;
  /** Refuses with `moved` when her account was saved from elsewhere since that revision. */
  save(items: ServerItem[], revision: number): Promise<AccountCart>;
  moved(error: unknown): boolean;
  now(): number;
  /** Reading what is kept and writing it back is one step: nothing else of this page writes between. */
  hold<T>(step: () => Promise<T>): Promise<T>;
  show(cart: Cart): void;
};

const SENT_KEPT = 20;
function readMet(raw: string | null, user: string): Met | null {
  try {
    const met = JSON.parse(raw || "null") as Met | null;
    return met?.user === user && Array.isArray(met.items) && Number.isInteger(met.revision) ? met : null;
  } catch { return null; }
}
/** With no readable cart on the device there is nothing to compare: her account's comes as it is. */
const heldNow = async (shelf: CartShelf) => {
  const cart = storedCart(await shelf.cart(), shelf.code);
  return { cart, met: cart && readMet(await shelf.met(), shelf.user) };
};

const meet = (shelf: CartShelf, store: OpenStore, server: AccountRead) => shelf.hold(async () => {
  const unseen = await shelf.unseen(), { cart, met } = await heldNow(shelf);
  let next: Cart;
  if (!cart) next = cartFromServer(shelf.code, server.items, store);
  else if (!met) next = mergeCarts(cart, server.items, store);
  else {
    const there = byLine(server.items), went = new Set([unseen, ...(met.placed ?? [])].flatMap((sent) => sent?.lines ?? []).map(lineKey));
    const base = byLine(met.items);
    for (const key of new Set([...base.keys(), ...there.keys()])) {
      const now = there.get(key);
      // The server takes a whole line out with its order. On the device it leaves once she is shown the order placed
      // (orderLeaves): one still there is not told of yet, or hers since.
      if (!now && went.has(key)) { base.delete(key); continue; }
      // As this device sent it: a save whose answer was lost did land, so it is no one else's change.
      if (met.sent?.some((items) => byLine(items).get(key)?.qty === now?.qty)) { if (now) base.set(key, now); else base.delete(key); }
    }
    next = meetCart(cart, server.items, [...base.values()], store);
  }
  if (!await shelf.hers()) return false;
  await shelf.putMet(JSON.stringify({ user: shelf.user, revision: server.revision, items: server.items,
    ...after(met?.placed?.filter((o) => o.at >= server.at)) } satisfies Met));
  if (next !== cart) { await shelf.putCart(JSON.stringify(next)); shelf.show(next); }
  return true;
});
/** An order placed after her account was asked for may not be in that answer: it is kept for the next one. */
const after = (placed?: Met["placed"]) => (placed?.length ? { placed } : {});
const readNow = async (shelf: CartShelf): Promise<AccountRead> => { const at = shelf.now(); return { ...await shelf.read(), at }; };
const keyOf = (item: ServerItem) => lineKey({ product_id: item.product_id, option_id: item.option_id ?? null });
const byLine = (items: readonly ServerItem[]) => new Map(items.map((item) => [keyOf(item), item]));

/** Brings the two together: what changed on her account comes to the device, and what the device holds goes to her account.
 *  One at a time on a device (storage.ts, inTurn). `server`: her account as it was just read. Without an
 *  answer it stops; the next change, tab or visit goes on from what is known. */
export async function syncCart(shelf: CartShelf, store: OpenStore, server?: AccountRead) {
  if (!await shelf.hers()) return;
  if (server) {
    const { met } = await heldNow(shelf);
    // One read before the last save says nothing new.
    if ((!met || server.revision > met.revision) && !await meet(shelf, store, server)) return;
  }
  for (let turn = 0; turn < 5; turn++) {
    const going = await shelf.hold(async () => {
      const { cart, met } = await heldNow(shelf);
      // Nothing to compare with, or an order since took lines out of it: her account is read first.
      if (!cart || !met || met.placed?.length) return "unknown";
      const items = serverItems(cart);
      // Even back at what was last confirmed, a save without an answer may have landed since: this one settles it.
      if (sameItems(items, met.items) && !met.sent?.length) return null;
      if (!met.sent?.some((sent) => sameItems(sent, items))) await shelf.putMet(JSON.stringify({ ...met, sent: [...(met.sent ?? []), items].slice(-SENT_KEPT) } satisfies Met));
      return { items, revision: met.revision };
    });
    if (!going) return;
    if (going === "unknown") { if (!await meet(shelf, store, await readNow(shelf))) return; continue; }
    try {
      const saved = await shelf.save(going.items, going.revision);
      await shelf.hold(async () => {
        const met = readMet(await shelf.met(), shelf.user);
        // Gone from the device meanwhile: she signed out, even if she is back since. The cart there now was never compared
        // with this answer, and an empty one would be taken for hers emptied.
        if (!met || !await shelf.hers()) return;
        await shelf.putMet(JSON.stringify({ user: shelf.user, revision: saved.revision, items: saved.items, ...after(met.placed) } satisfies Met));
      });
    } catch (error) {
      if (!shelf.moved(error)) throw error;
      if (!await meet(shelf, store, await readNow(shelf))) return;
    }
  }
}

/** Her order was placed: its lines leave the device's cart, as the server took them out of her account's, and what she added
 *  or changed since stays. Kept for the next meeting of the two, whichever tab it falls to. Returns the cart that is left. */
export const orderLeaves = (shelf: Omit<CartShelf, "hers" | "unseen" | "read" | "save" | "moved" | "show">, sent: Sent): Promise<Cart> => shelf.hold(async () => {
  const cart = storedCart(await shelf.cart(), shelf.code);
  // Nothing kept (she signed out meanwhile): nothing to put right.
  if (!cart || !sent.lines) return cart ?? emptyCart(shelf.code);
  const next = leftAfter(cart, sent), met = readMet(await shelf.met(), shelf.user);
  await shelf.putCart(JSON.stringify(next));
  if (met) await shelf.putMet(JSON.stringify({ ...met, placed: [...(met.placed ?? []), { lines: sent.lines, reorder: sent.reorder, held: sent.held, at: shelf.now() }] } satisfies Met));
  return next;
});
