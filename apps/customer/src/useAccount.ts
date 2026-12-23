// Her account in one store: whether she is signed in, the store her account is linked to, and her cart kept in step
// between this device and her account. Signing in from a store links her to it only when she has no store yet; another
// seller's link never moves her (she is shown where she belongs and may switch on purpose). Signing out leaves nothing of
// her account on the device.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountError, hasSession, linkStore, readSession, saveCart, signOut as endSession, storedUser, type Session, type StoreLine } from "./account";
import { cartFromServer, mergeCarts, serverItems, type ServerItem } from "./checkout";
import type { Cart, CartAction } from "./cart";
import { canOrder } from "./config";
import type { OpenStore } from "./model";
import { forgetCarts } from "./storage";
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
  const load = useCallback(async () => {
    try {
      const user = await storedUser();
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
  }, [code]);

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
    owner.current = null;
    forgetDrafts(); forgetOrders();
    setState({ phase: "guest" });
    setPerson((n) => n + 1);
  }, [dispatch]);

  /** After her order: the server took the ordered lines out of her account's cart and moved its revision on, so its cart
   *  and revision are read again and nothing is saved over them with the old one. `without` takes the order's lines out of
   *  her cart, and what she added since stays. `now`: she has just been shown it placed, so they leave at once, and what
   *  her account holds besides joins; otherwise she may have edited her cart since, and the device's is the later word. */
  const ordered = useCallback(async (without?: (cart: Cart) => Cart, now = false) => {
    const left = (): CartAction => (without ? { type: "replace", cart: without(latest.current) } : { type: "clear" });
    if (now) dispatch(left());
    try {
      const session = await readSession(code);
      revision.current = session.cart.revision;
      savedItems.current = session.cart.items;
      merged.current = true;
      const saved = store && cartFromServer(code, session.cart.items, store);
      if (now && saved && without) dispatch({ type: "replace", cart: mergeCarts(latest.current, serverItems(without(saved)), store) });
      else if (!now) dispatch(saved && !without ? { type: "replace", cart: { ...saved, ...(latest.current.aside ? { aside: latest.current.aside } : {}) } } : left());
      setState((s) => (s.phase === "ready" ? { ...s, session } : s));
    } catch {
      // Unread: the next session read meets whatever the server kept.
      merged.current = true;
      savedItems.current = [];
      if (!now) dispatch(left());
      void load();
    }
  }, [code, store, dispatch, load]);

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
      void storedUser().then((user) => {
        // Someone else signed in from another tab: this cart is not theirs to save.
        if (user !== owner.current) return;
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
