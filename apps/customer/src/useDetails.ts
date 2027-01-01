// A full store already carries the product details. Light stores recheck one product when opened,
// on a new details revision, on return, when back online and every five minutes while visible.
import { useCallback, useEffect } from "react";
import { activeRead } from "./activeRead";
import { readProduct } from "./api";
import type { StoreProduct } from "./model";
import { useActiveRead } from "./useActiveRead";

class MissingProduct extends Error {}
const details = activeRead<StoreProduct>(error => !(error instanceof MissingProduct) && (error as { kind?: string } | null)?.kind === "offline");
export const isWhole = (p: StoreProduct) => p.description !== undefined || p.media_count === undefined;
export type Details = { product: StoreProduct; phase: "ready" | "loading" | "failed"; retry: () => void; stale?: boolean };

export function useDetails(code: string, product: StoreProduct, refreshStore?: () => void): Details {
  const { id, dv } = product;
  const key = isWhole(product) ? null : JSON.stringify([code, id, dv]);
  const fetch = useCallback(async (signal: AbortSignal) => {
    const value = await readProduct(code, id, signal);
    if (!value || value.id !== id) throw new MissingProduct();
    return value;
  }, [code, id]);
  const { state, retry } = useActiveRead(details, key, fetch, 5 * 60_000);
  // A withdrawal or a changed set of variants belongs to the catalogue too. Refresh it without
  // borrowing a price or availability from the detached product response.
  const changed = state.phase === "failed" ? state.error instanceof MissingProduct
    : state.phase === "ready" && (state.value.options.length !== product.options.length ||
      state.value.options.some((option, i) => {
        const card = product.options[i];
        return card?.id !== option.id || card.value !== option.value || (card.swatch ?? null) !== (option.swatch ?? null);
      }));
  useEffect(() => { if (changed) refreshStore?.(); }, [changed, refreshStore]);
  if (!key || state.phase !== "ready") return { product, phase: key ? state.phase : "ready", retry };
  const read = state.value;
  // Prices, offers and availability belong to the catalogue and cart. An empty gallery is a removal.
  const options = product.options.map(o => ({ ...o, media: read.options.find(x => x.id === o.id)?.media ?? [] }));
  return { phase: "ready", retry, stale: state.stale, product: { ...product, description: read.description, usage: read.usage,
    ingredients: read.ingredients, warnings: read.warnings, media: read.media, options } };
}
