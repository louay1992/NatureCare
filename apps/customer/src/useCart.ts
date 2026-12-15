// The cart of one store on this device: read back on the first visit, kept in step with the store as it is now, and
// saved after every change, so closing the page and opening the link again finds it as it was.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { cartReducer, emptyCart, readCart, reconcile, type Cart, type CartAction, type CartChange } from "./cart";
import type { OpenStore } from "./model";
import { cartStorageKey, load, save } from "./storage";

export function useCart(code: string, store: OpenStore | null) {
  const [cart, dispatch] = useReducer((c: Cart, a: CartAction) => cartReducer(c, a), code, emptyCart);
  const [loaded, setLoaded] = useState(false);
  const [changes, setChanges] = useState<CartChange[]>([]);
  const [soldOut, setSoldOut] = useState<string[]>([]);
  const reconciledFor = useRef<OpenStore | null>(null);

  useEffect(() => {
    // The store screen is keyed by its code, so this reads once per store.
    let alive = true;
    void load(cartStorageKey(code)).then((raw) => {
      if (!alive) return;
      dispatch({ type: "replace", cart: readCart(raw, code) });
      reconciledFor.current = null;
      setLoaded(true);
    });
    return () => { alive = false; };
  }, [code]);

  // Once both the saved cart and the store are here, and again whenever the store is read afresh.
  useEffect(() => {
    if (!loaded || !store || reconciledFor.current === store) return;
    reconciledFor.current = store;
    const result = reconcile(cart, store);
    if (result.cart !== cart) dispatch({ type: "replace", cart: result.cart });
    setChanges(result.changes);
    setSoldOut(result.soldOut);
  }, [loaded, store, cart]);

  useEffect(() => {
    if (loaded) void save(cartStorageKey(code), JSON.stringify(cart));
  }, [cart, code, loaded]);

  const dismissChanges = useCallback(() => setChanges([]), []);
  return useMemo(() => ({ cart, dispatch, loaded, changes, soldOut, dismissChanges }), [cart, loaded, changes, soldOut, dismissChanges]);
}
export type CartApi = ReturnType<typeof useCart>;
