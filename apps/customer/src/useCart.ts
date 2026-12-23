// The cart of one store on this device: read back on the first visit, kept in step with the store as it is now, and
// saved after every change, so closing the page and opening the link again finds it as it was.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { cartReducer, emptyCart, readCart, reconcile, type Cart, type CartAction, type CartChange } from "./cart";
import type { OpenStore } from "./model";
import { onOtherTab } from "./device";
import { cartStorageKey, load, save } from "./storage";

export function useCart(code: string, store: OpenStore | null) {
  const [cart, dispatch] = useReducer((c: Cart, a: CartAction) => cartReducer(c, a), code, emptyCart);
  const [loaded, setLoaded] = useState(false);
  const [changes, setChanges] = useState<CartChange[]>([]);
  const [soldOut, setSoldOut] = useState<string[]>([]);
  const reconciledFor = useRef<OpenStore | null>(null);

  // The device's cart as this tab last read or wrote it, and the cart that was read (it is not written back). What another
  // tab wrote is not written back once put to this tab's prices either: two tabs would answer each other without end.
  const known = useRef<string | null>(null);
  const read = useRef<Cart | null>(null);
  const others = useRef(false);

  useEffect(() => {
    // The store screen is keyed by its code, so this reads once per store, and again when another tab changed the cart
    // (ordered it, or signed her out): this tab goes on from there, never over it.
    let alive = true, first = true;
    const take = () => void load(cartStorageKey(code)).then((raw) => {
      if (!alive || (!first && raw === known.current)) return;
      others.current = !first;
      first = false;
      known.current = raw;
      read.current = readCart(raw, code);
      dispatch({ type: "replace", cart: read.current });
      reconciledFor.current = null;
      setLoaded(true);
    });
    take();
    const stop = onOtherTab(cartStorageKey(code), take);
    return () => { alive = false; stop(); };
  }, [code]);

  // Once both the saved cart and the store are here, and again whenever the store is read afresh.
  useEffect(() => {
    if (!loaded || !store || reconciledFor.current === store) return;
    reconciledFor.current = store;
    const result = reconcile(cart, store);
    if (others.current) read.current = result.cart;
    if (result.cart !== cart) dispatch({ type: "replace", cart: result.cart });
    setChanges(result.changes);
    setSoldOut(result.soldOut);
  }, [loaded, store, cart]);

  useEffect(() => {
    if (!loaded || cart === read.current) return;
    known.current = JSON.stringify(cart);
    void save(cartStorageKey(code), known.current);
  }, [cart, code, loaded]);

  const dismissChanges = useCallback(() => setChanges([]), []);
  /** Whether this cart is as another tab left it: that tab saves it to her account, not this one. */
  const followed = useCallback((of: Cart) => others.current && of === read.current, []);
  return useMemo(() => ({ cart, dispatch, loaded, changes, soldOut, dismissChanges, followed }), [cart, loaded, changes, soldOut, dismissChanges, followed]);
}
export type CartApi = ReturnType<typeof useCart>;
