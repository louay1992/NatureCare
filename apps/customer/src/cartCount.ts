// What the bottom bar counts, which is drawn on pages that hold neither the cart nor the conversation («طلباتي»): the
// pieces in a store's cart (its page says it as it changes; elsewhere it is read once from the device), and the
// messages she has not read, only while the store's page is there to know.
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

const news = new Map<string, number>();
export function sayNews(code: string, unread: number) {
  if ((news.get(code) ?? 0) === unread) return;
  news.set(code, unread);
  listeners.forEach((fn) => fn());
}
export const useNews = (code: string | null) => useSyncExternalStore(subscribe, () => (code ? news.get(code) ?? 0 : 0), () => 0);
