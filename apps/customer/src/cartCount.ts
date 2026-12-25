// How many pieces are in a store's cart, for the bottom bar, which is drawn on pages that do not hold the cart itself
// («طلباتي»). The store's page says it as it changes (useCart); elsewhere it is read once from the device.
import { useEffect, useSyncExternalStore } from "react";
import { cartCount, readCart } from "./cart";
import { cartStorageKey, load } from "./storage";

const counts = new Map<string, number>();
const listeners = new Set<() => void>();
export function sayCount(code: string, count: number) {
  if (counts.get(code) === count) return;
  counts.set(code, count);
  listeners.forEach((fn) => fn());
}
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function useCartCount(code: string | null) {
  useEffect(() => {
    if (code && !counts.has(code)) void load(cartStorageKey(code)).then((raw) => { if (!counts.has(code)) sayCount(code, cartCount(readCart(raw, code))); });
  }, [code]);
  return useSyncExternalStore(subscribe, () => (code ? counts.get(code) ?? 0 : 0), () => 0);
}
