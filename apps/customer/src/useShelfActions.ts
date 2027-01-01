// What a card's buttons do, the same on every shelf: add at once (one petal, one count), ask for the option first, the
// quantity in place, and a removal that can be taken back. The functions keep their identity while the cart changes, so
// one tap never draws every card again.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@naturecare/ui/src/Toast";
import { lineFor, lineKey, orderLimit, type CartLine } from "./cart";
import { catalogOf, isCatalogProduct } from "./catalog";
import { arDigits, productsTaken } from "./format";
import type { OpenStore } from "./model";
import { useFlightCart, usePetal } from "./Petal";
import type { CardActions } from "./ProductCard";
import type { CartApi } from "./useCart";

/** How long a removal can be taken back (ms), counted again from each one. */
const UNDO_MS = 6000;
/** What she took out a moment ago, all of it together: its words and the way back. */
export type Undo = { text: string; back: () => void };

/** `store` is null until it is read: nothing on screen can move the cart before that. Several removals in a row are one
 *  piece of news with one «تراجع» for them all: inside the open cart it stands above the total (CartSheet.tsx), where it
 *  covers nothing; anywhere else it is one toast, renewed in place. */
export function useCartMoves(store: OpenStore | null, cart: CartApi, cartOpen = false) {
  const toast = useToast();
  const { fly } = usePetal();
  useFlightCart(store?.store.code, cart.cart.lines);
  const latest = useRef({ store, cart: cart.cart, cartOpen });
  useEffect(() => { latest.current = { store, cart: cart.cart, cartOpen }; });
  const { dispatch } = cart;
  const [taken, setTaken] = useState<{ line: CartLine; at: number; name: string }[]>([]);
  const out = useRef(taken), clock = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), card = useRef(0);
  const hold = useCallback((next: typeof taken) => {
    out.current = next;
    setTaken(next);
    clearTimeout(clock.current);
    if (next.length) clock.current = setTimeout(() => { out.current = []; setTaken([]); }, UNDO_MS);
  }, []);
  useEffect(() => () => clearTimeout(clock.current), []);
  const back = useCallback(() => {
    // The last one out goes in first, so each finds the place it left.
    for (const { line, at } of [...out.current].reverse()) dispatch({ type: "restore", line, at });
    hold([]);
  }, [dispatch, hold]);
  // The cart opens over a toast that says the same: the words move into it. Closed, or in another store, they are done with.
  const code = store?.store.code;
  useEffect(() => { if (cartOpen) toast.dismiss(card.current); return () => { if (cartOpen) hold([]); }; }, [cartOpen, toast, hold]);
  useEffect(() => () => hold([]), [code, hold]);
  const text = taken.length === 1 ? `أزلنا ${taken[0].name}` : `أزلنا ${productsTaken(taken.length)} من السلة`;
  const undo = useMemo<Undo | null>(() => (cartOpen && taken.length ? { text, back } : null), [cartOpen, taken.length, text, back]);
  const moves = useMemo(() => {
    const shortName = (id: string) => arDigits((latest.current.store && catalogOf(latest.current.store.products).byId.get(id)?.parts.short) || "المنتج");
    /** Takes a line out, with «تراجع» for a few seconds. */
    const remove = (key: string) => {
      const { lines } = latest.current.cart, at = lines.findIndex((l) => lineKey(l) === key);
      if (at < 0) return;
      const line = lines[at];
      dispatch({ type: "remove", key });
      const all = [...out.current, { line, at, name: shortName(line.product_id) }];
      hold(all);
      if (latest.current.cartOpen) return;
      card.current = toast.show({ key: "taken", title: all.length === 1 ? `أزلنا ${all[0].name}` : `أزلنا ${productsTaken(all.length)} من السلة`,
        meaning: "info", durationMs: UNDO_MS, action: { label: "تراجع", onPress: back } });
    };
    return {
      remove,
      /** Answers whether it was added. */
      add: (id: string, option: string | null, qty: number, from: unknown) => {
        const { store: now } = latest.current, product = now?.products.find((p) => p.id === id);
        if (!product?.available || !isCatalogProduct(product)) return false;
        if (product.options.length && !product.options.some((o) => o.id === option && o.available)) return false;
        const max = orderLimit(product, option);
        const have = latest.current.cart.lines.find(l => l.product_id === id && l.option_id === option)?.qty ?? 0;
        if (!Number.isSafeInteger(qty) || qty < 1 || qty + have > max) {
          toast.show({ title: "لا يمكن إضافة هذه الكمية. راجع الكمية المتاحة.", meaning: "info" });
          return false;
        }
        const line = now && product && lineFor(now, product, option, qty);
        if (!line) return false;
        // The petal first: the count on the bag must already be waiting for it.
        fly(from, undefined, { key: lineKey(line), qty: have + qty, image: line.image });
        dispatch({ type: "add", line, max });
        return true;
      },
      set: (key: string, qty: number, id: string, from?: unknown) => {
        if (qty < 1) { remove(key); return; }
        const product = latest.current.store?.products.find((p) => p.id === id);
        const line = latest.current.cart.lines.find(l => lineKey(l) === key);
        if (!product || !line) return;
        const max = orderLimit(product, line.option_id);
        if (qty > max && qty >= line.qty) {
          toast.show({ title: "تجاوزت الكمية المتاحة لهذا الخيار", meaning: "info" });
          return;
        }
        if (from && qty > line.qty) fly(from, undefined, {key,qty,image:line.image});
        dispatch({ type: "set", key, qty, max: Math.max(max, qty) });
      },
    };
  }, [dispatch, toast, fly, hold, back]);
  return { moves, undo };
}
export type CartMoves = ReturnType<typeof useCartMoves>["moves"];

export function useShelfActions({ moves, open, choose, ask, save }: {
  moves: CartMoves; open: (id: string, option?: string) => void; choose: (id: string) => void; ask?: (id: string, option?: string) => void; save: (id: string, option?: string) => void;
}): CardActions {
  const now = useRef({ moves, open, choose, ask, save });
  useEffect(() => { now.current = { moves, open, choose, ask, save }; });
  const canAsk = !!ask;
  return useMemo(() => ({
    open: (id, option) => now.current.open(id, option), choose: (id) => now.current.choose(id), save: (id, option) => now.current.save(id, option),
    add: (id, from) => { now.current.moves.add(id, null, 1, from); },
    set: (id, qty, from) => now.current.moves.set(lineKey({ product_id: id, option_id: null }), qty, id, from),
    ...(canAsk ? { ask: (id: string, option?: string) => now.current.ask?.(id, option) } : {}),
  }), [canAsk]);
}

/** Pieces in the cart by product, every option together. */
export function useInCart(cart: CartApi) {
  const { lines } = cart.cart;
  return useMemo(() => {
    const out = new Map<string, number>();
    for (const l of lines) out.set(l.product_id, (out.get(l.product_id) ?? 0) + l.qty);
    return out;
  }, [lines]);
}
