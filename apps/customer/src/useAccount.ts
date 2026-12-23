// Her account in one store: whether she is signed in, the store her account is linked to, and her cart kept in step
// between this device and her account. Signing in from a store links her to it only when she has no store yet; another
// seller's link never moves her (she is shown where she belongs and may switch on purpose). Signing out leaves nothing of
// her account on the device.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountError, hasSession, linkStore, readSession, saveCart, sessionUser, signOut as endSession, type Session, type StoreLine } from "./account";
import { cartFromServer, mergeCarts, serverItems, type ServerItem } from "./checkout";
import { readCart, type Cart, type CartAction } from "./cart";
import { canOrder } from "./config";
import type { OpenStore } from "./model";
import { cartStorageKey, forgetCarts, load as read } from "./storage";
import type { CartApi } from "./useCart";
import { forgetOrders } from "./useOrders";
import { forgetDrafts } from "./useReorder";

export type AccountState =
  | { phase: "off" }
  | { phase: "checking" }
  | { phase: "guest" }
  /** `user`: her account's id. */
  | { phase: "ready"; session: Session; user: string }
  | { phase: "failed"; message: string };

const same = (a: readonly ServerItem[], b: readonly ServerItem[]) =>
  a.length === b.length && a.every((x, i) => x.product_id === b[i].product_id && (x.option_id ?? null) === (b[i].option_id ?? null) && x.qty === b[i].qty);

export function useAccount(code: string, store: OpenStore | null, cart: CartApi) {
  const [state, setState] = useState<AccountState>(canOrder() ? { phase: "checking" } : { phase: "off" });
  // Counts the people of this page: what one of them filled in never waits for the next (App's checkout starts over).
  const [person, setPerson] = useState(0);
  const owner = useRef<string | null>(null);
  const revision = useRef(0);
  const savedItems = useRef<ServerItem[]>([]);
  const merged = useRef(false);

  const { dispatch } = cart;
  const latest = useRef(cart.cart);
  useEffect(() => { latest.current = cart.cart; });
  /** Whoever was here is not any more: what this page holds of her goes. */
  const leave = useCallback(() => {
    owner.current = null;
    forgetDrafts(); forgetOrders();
    setPerson((n) => n + 1);
  }, []);
  const load = useCallback(async () => {
    try {
      const user = await sessionUser();
      // Another tab signed her out, or someone else in: this page starts over for whoever is here now.
      if (owner.current && owner.current !== user) {
        dispatch({ type: "replace", cart: readCart(await read(cartStorageKey(code)), code) });
        leave();
      }
      if (!user) { setState({ phase: "guest" }); return null; }
      const session = await readSession(code);
      owner.current = user;
      revision.current = session.cart.revision;
      savedItems.current = session.cart.items;
      merged.current = false;
      setState({ phase: "ready", session, user });
      return session;
    } catch (error) {
      if (error instanceof AccountError && /CUSTOMER_REQUIRED/.test(error.code)) {
        await endSession();
        setState({ phase: "guest" });
        return null;
      }
      setState({ phase: "failed", message: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }, [code, dispatch, leave]);

  useEffect(() => {
    if (!canOrder()) return;
    let alive = true;
    void hasSession().then((yes) => {
      if (!alive) return;
      if (yes) void load(); else setState({ phase: "guest" });
    });
    return () => { alive = false; };
  }, [load]);

  /** After signing in from this store: link her to it when her account has no store yet. */
  const signedIn = useCallback(async () => {
    const session = await load();
    if (session?.relation === "none" && session.requested?.status === "open") {
      await linkStore(code, false);
      await load();
    }
  }, [code, load]);

  /** Move her account to this store, on her explicit choice. Her cart at the old store stays there. */
  const switchHere = useCallback(async () => {
    const answer = await linkStore(code, true);
    if (!answer.ok) throw new AccountError(answer.code, "تعذّر نقل حسابك إلى هذا المعرض الآن.");
    await load();
  }, [code, load]);

  const signOut = useCallback(async () => {
    await endSession();
    await forgetCarts();
    dispatch({ type: "clear" });
    revision.current = 0; savedItems.current = []; merged.current = false;
    setState({ phase: "guest" });
    leave();
  }, [dispatch, leave]);

  /** After her order: the server took the ordered lines out of her account's cart and moved its revision on. The device
   * takes that cart and revision as they are, so nothing is saved over it with the old revision. `without` takes
   * its lines out of her cart when she may have edited it before this order was known to have arrived: the rest of it, up
   * to that moment, stays and goes to her account. */
  const ordered = useCallback(async (without?: (cart: Cart) => Cart) => {
    const left = (): CartAction => (without ? { type: "replace", cart: without(latest.current) } : { type: "clear" });
    try {
      const session = await readSession(code);
      revision.current = session.cart.revision;
      savedItems.current = session.cart.items;
      merged.current = true;
      cart.dispatch(store && !without ? { type: "replace", cart: { ...cartFromServer(code, session.cart.items, store), ...(cart.cart.aside ? { aside: cart.cart.aside } : {}) } } : left());
      setState((s) => (s.phase === "ready" ? { ...s, session } : s));
    } catch {
      // Unread: the next session read meets whatever the server kept.
      merged.current = true;
      savedItems.current = [];
      cart.dispatch(left());
      void load();
    }
  }, [code, store, cart, load]);

  // Her account's cart meets the device's once per session read, then every change goes to her account.
  const ready = state.phase === "ready" && state.session.relation === "linked" && state.session.link?.status === "open" ? state.session : null;
  useEffect(() => {
    if (!ready || !store || !cart.loaded || merged.current) return;
    merged.current = true;
    const next = cart.cart.lines.length || cart.cart.aside?.length ? mergeCarts(cart.cart, ready.cart.items, store) : cartFromServer(code, ready.cart.items, store);
    if (next !== cart.cart) cart.dispatch({ type: "replace", cart: next });
  }, [ready, store, cart, code]);

  useEffect(() => {
    if (!ready || !merged.current || !cart.loaded) return;
    const items = serverItems(cart.cart);
    if (same(items, savedItems.current)) return;
    const timer = setTimeout(() => {
      void sessionUser().then((user) => {
        // Someone else signed in from another tab: this cart is not theirs to save.
        if (user !== owner.current) { void load(); return; }
        return saveCart(code, items, revision.current).then((saved) => { revision.current = saved.revision; savedItems.current = saved.items; });
      }).catch((error) => {
        // Another device saved since: read her account's cart again and meet it.
        if (error instanceof AccountError && /CART_REVISION/.test(error.code)) void load();
      });
    }, 600);
    return () => clearTimeout(timer);
  }, [ready, cart.cart, cart.loaded, code, load]);

  return useMemo(() => ({ state, person, signedIn, switchHere, signOut, ordered, reload: load }), [state, person, signedIn, switchHere, signOut, ordered, load]);
}
export type AccountApi = ReturnType<typeof useAccount>;
export type { StoreLine };
