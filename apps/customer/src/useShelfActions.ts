// What a card's buttons do, the same on every shelf: add at once (one petal, one count), ask for the option first, the
// quantity in place, and a removal that can be taken back. The functions keep their identity while the cart changes, so
// one tap never draws every card again.
import { useEffect, useMemo, useRef } from "react";
import { useToast } from "@naturecare/ui/src/Toast";
import { lineFor, lineKey, maxQty } from "./cart";
import { catalogOf } from "./catalog";
import { arDigits } from "./format";
import type { OpenStore } from "./model";
import { usePetal } from "./Petal";
import type { CardActions } from "./ProductCard";
import type { CartApi } from "./useCart";

/** `store` is null until it is read: nothing on screen can move the cart before that. */
export function useCartMoves(store: OpenStore | null, cart: CartApi) {
  const toast = useToast();
  const { fly } = usePetal();
  const latest = useRef({ store, cart: cart.cart });
  useEffect(() => { latest.current = { store, cart: cart.cart }; });
  const { dispatch } = cart;
  return useMemo(() => {
    const shortName = (id: string) => arDigits((latest.current.store && catalogOf(latest.current.store.products).byId.get(id)?.parts.short) || "المنتج");
    /** Takes a line out, with «تراجع» for a few seconds. */
    const remove = (key: string) => {
      const { lines } = latest.current.cart, at = lines.findIndex((l) => lineKey(l) === key);
      if (at < 0) return;
      const line = lines[at];
      dispatch({ type: "remove", key });
      toast.show({ title: `أزلنا ${shortName(line.product_id)}`, meaning: "info", durationMs: 6000, action: { label: "تراجع", onPress: () => dispatch({ type: "restore", line, at }) } });
    };
    return {
      remove,
      /** Answers whether it was added. */
      add: (id: string, option: string | null, qty: number, from: unknown) => {
        const { store: now } = latest.current, product = now?.products.find((p) => p.id === id);
        const line = now && product && lineFor(now, product, option, qty);
        if (!line) return false;
        // The petal first: the count on the bag must already be waiting for it.
        fly(from);
        dispatch({ type: "add", line, max: maxQty(product) });
        return true;
      },
      set: (key: string, qty: number, id: string) => {
        if (qty < 1) { remove(key); return; }
        const product = latest.current.store?.products.find((p) => p.id === id);
        dispatch({ type: "set", key, qty, max: product ? maxQty(product) : 20 });
      },
    };
  }, [dispatch, toast, fly]);
}
export type CartMoves = ReturnType<typeof useCartMoves>;

export function useShelfActions({ moves, open, choose, ask, save }: {
  moves: CartMoves; open: (id: string) => void; choose: (id: string) => void; ask?: (id: string) => void; save: (id: string) => void;
}): CardActions {
  const now = useRef({ moves, open, choose, ask, save });
  useEffect(() => { now.current = { moves, open, choose, ask, save }; });
  const canAsk = !!ask;
  return useMemo(() => ({
    open: (id) => now.current.open(id), choose: (id) => now.current.choose(id), save: (id) => now.current.save(id),
    add: (id, from) => { now.current.moves.add(id, null, 1, from); },
    set: (id, qty) => now.current.moves.set(lineKey({ product_id: id, option_id: null }), qty, id),
    ...(canAsk ? { ask: (id: string) => now.current.ask?.(id) } : {}),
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
