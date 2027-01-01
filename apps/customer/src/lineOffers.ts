import { freeNext, freePieces } from "../../../packages/naturecare-ui/src/freeOffer.ts";
import { dealNext, dealPieces, type DealOffer } from "../../../packages/naturecare-ui/src/deals.ts";
import { orderLimit } from "./cart.ts";
import { productOffers, type OpenStore, type ProductOffer, type StoreProduct } from "./model.ts";

export type LineOfferView = ProductOffer & { cap?: number; limit?: number; deferred?: boolean };

/** Offers and caps apply to one SKU. A tile with several options can describe an
 * offer but cannot claim a gift by adding together different colors. */
export function lineOffers(store: OpenStore, p: StoreProduct, optionId?: string | null, shipping = false, now = Date.now()): LineOfferView[] {
  const option = p.options.find(o => o.id === optionId);
  const terms = store.stockTerms?.[option?.id ?? p.id];
  const selected = option ? { ...p, price: option.price, regular_price: undefined } : p;
  const limit = orderLimit(p, optionId);
  return productOffers(store, selected, now).filter(o => !(shipping && o.source === "delivery")).map(o => {
    const item: LineOfferView = { ...o, limit };
    const source = o.source;
    if (source !== "multibuy" && source !== "bundle" && source !== "gift") return item;
    const term = terms?.[source];
    const known = term?.id === o.key && Number.isSafeInteger(term.pieces) && term.pieces >= 0;
    if (known) item.cap = term.pieces;
    if (source === "multibuy") {
      item.deferred = !(known && term.ordinary != null && term.reduced != null && term.ordinary >= term.reduced && term.reduced >= 0);
      item.perFree = item.deferred ? 0 : term!.ordinary! - term!.reduced!;
    }
    if (source === "gift") {
      const id = known ? term.gift : p.deals?.find(d => d.id === o.key)?.gift_product_id;
      item.perFree = id ? store.products.find(product => product.id === id)?.price ?? 0 : 0;
      if (!item.perFree) item.saving = undefined;
    }
    return item;
  });
}

/** Keep the steps, claim, savings and motion on the same qualifying quantity. */
export function earned(o: LineOfferView, qty: number) {
  const rule = o.nudge, half = rule?.kind === "half";
  const limit = o.limit ?? Infinity;
  const active = qty <= limit && !o.deferred;
  const counted = active ? qty : 0;
  const max_per_order = o.cap ?? null;
  const deal: DealOffer | null = half
    ? { id: o.key, title: o.label, description: o.terms, ends_at: o.ends_at ?? null, max_per_order, remaining: null, ...rule }
    : null;
  const free = rule && { ...rule, max_per_order };
  const reached = deal ? dealPieces(deal, counted) : free ? freePieces(free, counted) : 0;
  const more = deal ? dealNext(deal, counted) : free ? freeNext(free, counted) : null;
  const next = active && more && qty + more.missing <= limit ? more : null;
  const goal = rule ? rule.buy_qty + (half ? rule.get_qty : 0) : 0;
  const possible = active && goal <= limit && o.cap !== 0;
  const filled = next ? goal - next.missing : reached ? goal : 0;
  const saving = active ? (o.perPiece ?? 0) * counted + reached * (o.perFree ?? 0) : 0;
  return { goal, filled, reached, next, possible, saving, won: !!(reached || (!rule && counted)) };
}
