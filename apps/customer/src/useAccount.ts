// Her account in one store: whether she is signed in, the store her account is linked to, and her cart kept in step
// between this device and her account. Signing in from a store links her to it only when she has no store yet; another
// seller's link never moves her (she is shown where she belongs and may switch on purpose). Signing out leaves nothing of
// her account on the device, and takes this browser's order notifications off her account and out of the browser.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountError, hasSession, inTime, linkStore, personLeft, readSession, saveCart, signOut as endSession, storedUser, type Session, type StoreLine } from "./account";
import type { Cart } from "./cart";
import { orderLeaves, syncCart, type Sent } from "./cartSync";
import { canOrder } from "./config";
import { push } from "./push";
import type { OpenStore } from "./model";
import { cartKept, forgetCarts, inTurn, lostAttempt } from "./storage";
import type { CartApi } from "./useCart";
import { forgetNotices, refreshNotices } from "./noticeStore";
import { forgetOrders } from "./useOrders";
import { forgetDrafts } from "./useReorder";

export type AccountState =
  | { phase: "off" }
  | { phase: "checking" }
  | { phase: "guest" }
  /** `user`: her account's id. */
  | { phase: "ready"; session: Session; user: string; /** When it was asked for. */ at: number }
  | { phase: "failed"; message: string };

export function useAccount(code: string, store: OpenStore | null, cart: CartApi) {
  const [state, setState] = useState<AccountState>(canOrder() ? { phase: "checking" } : { phase: "off" });
  // Counts the people of this page: what one of them filled in never waits for the next (App's checkout starts over).
  const [person, setPerson] = useState(0);
  const owner = useRef<string | null>(null);
  const { dispatch } = cart;
  /** Whoever was here is not any more: what this page holds of her goes. */
  const leave = useCallback(() => {
    if (owner.current) { forgetDrafts(); forgetOrders(); setPerson((n) => n + 1); }
    owner.current = null;
    personLeft();
    forgetNotices();
    setState({ phase: "guest" });
  }, []);
  /** `quiet`: what is on screen stays when it cannot be read. */
  const load = useCallback(async (quiet = false) => {
    try {
      const user = await storedUser();
      if (!user) { leave(); return null; }
      const at = Date.now(), session = await readSession(code);
      const now = await storedUser();
      if (now !== user) { if (!now) leave(); return null; }
      owner.current = user;
      setState({ phase: "ready", session, user, at });
      return session;
    } catch (error) {
      if (error instanceof AccountError && /CUSTOMER_REQUIRED/.test(error.code)) {
        await push.forget();
        await endSession();
        leave();
        return null;
      }
      if (!quiet) setState({ phase: "failed", message: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }, [code, leave]);

  useEffect(() => {
    if (!canOrder()) return;
    let alive = true;
    void hasSession().then((yes) => {
      if (!alive) return;
      if (yes) void load(); else leave();
    });
    return () => { alive = false; };
  }, [load, leave]);

  /** After signing in from this store: link her to it when her account has no store yet. */
  const signedIn = useCallback(async () => {
    const session = await load();
    void refreshNotices();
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

  /** This browser's notifications go first, while her session can still tell the server (src/push.web.ts forget): the
   *  next person on this device gets none of hers, and is asked for a yes of his own. */
  const signOut = useCallback(async () => {
    await push.forget();
    await endSession();
    await forgetCarts();
    dispatch({ type: "clear" });
    leave();
  }, [dispatch, leave]);

  /** After her order: its lines leave her cart at once, and what she added or changed since stays. Her account, which the
   *  server took them out of too, is then read again. `sent` without lines (kept over a sign-out) leaves that to the
   *  reading. Returns the cart that is left. */
  const ordered = useCallback(async (user: string, sent: Sent): Promise<Cart> => {
    const left = await orderLeaves(cartKept(code, user), sent);
    if (sent.lines) dispatch({ type: "replace", cart: left });
    void load(true);
    return left;
  }, [code, dispatch, load]);

  // Her account's cart and the device's meet when her account is read, and every change she makes goes to her account.
  const ready = state.phase === "ready" && state.session.relation === "linked" && state.session.link?.status === "open" ? state : null;
  const met = useRef<typeof ready>(null);
  useEffect(() => {
    if (!ready || !store || !cart.loaded) return;
    const { user, session, at } = ready, fresh = met.current !== ready;
    met.current = ready;
    const sync = () => void inTurn(code, () => syncCart({
      ...cartKept(code, user),
      // Someone else signed in from another tab: this cart is not theirs to save.
      hers: async () => await storedUser() === user,
      unseen: async () => { const sent = await lostAttempt(code, user); return sent?.code === code ? sent : null; },
      read: async () => (await inTime(readSession(code))).cart,
      save: (items, revision) => inTime(saveCart(code, items, revision)),
      moved: (error) => error instanceof AccountError && /CART_REVISION/.test(error.code),
      show: (next) => { if (owner.current === user) dispatch({ type: "replace", cart: next }); },
    }, store, fresh ? { ...session.cart, at } : undefined)).catch(() => undefined);
    if (fresh) { sync(); return; }
    const timer = setTimeout(sync, 600);
    return () => clearTimeout(timer);
  }, [ready, store, cart.cart, cart.loaded, code, dispatch]);

  return useMemo(() => ({ state, person, signedIn, switchHere, signOut, ordered, reload: load }), [state, person, signedIn, switchHere, signOut, ordered, load]);
}
export type AccountApi = ReturnType<typeof useAccount>;
export type { StoreLine };
