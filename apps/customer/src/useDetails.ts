// The words of one product (what it is, how to use it, what is in it, what to mind) and all its pictures. A store read
// whole already carries them; a light read (customer_store_light) leaves them out, and the page asks for that one product
// when it is opened. What was read stays for the visit.
import { useCallback, useEffect, useState } from "react";
import { readProduct } from "./api";
import type { StoreProduct } from "./model";

const held = new Map<string, StoreProduct>();
export const isWhole = (p: StoreProduct) => p.description !== undefined || p.media_count === undefined;
export type Details = { product: StoreProduct; phase: "ready" | "loading" | "failed"; retry: () => void };

export function useDetails(code: string, product: StoreProduct): Details {
  const key = `${code}|${product.id}`;
  const whole = isWhole(product);
  const [state, setState] = useState<{ key: string; phase: "loading" | "failed"; n: number }>({ key, phase: "loading", n: 0 });
  const now = state.key === key ? state : { key, phase: "loading" as const, n: 0 };
  const [, drawn] = useState(0);
  useEffect(() => {
    if (whole || held.has(key)) return;
    const controller = new AbortController();
    void readProduct(code, product.id, controller.signal).then((p) => {
      if (controller.signal.aborted) return;
      if (p) held.set(key, p);
      if (p) drawn((n) => n + 1); else setState({ key, phase: "failed", n: 0 });
    }, () => { if (!controller.signal.aborted) setState({ key, phase: "failed", n: 0 }); });
    return () => controller.abort();
  }, [code, key, product.id, whole, now.n]);
  const retry = useCallback(() => setState((s) => ({ key, phase: "loading", n: s.n + 1 })), [key]);
  const read = held.get(key);
  // The price, the offers and what is on sale stay the store's own (the cart reads them); only the words and pictures are added.
  if (whole || !read) return { product, phase: whole ? "ready" : now.phase, retry };
  const options = product.options.map((o) => ({ ...o, media: read.options.find((x) => x.id === o.id)?.media ?? o.media }));
  return { phase: "ready", retry, product: { ...product, description: read.description, usage: read.usage, ingredients: read.ingredients, warnings: read.warnings, media: read.media.length ? read.media : product.media, options } };
}
