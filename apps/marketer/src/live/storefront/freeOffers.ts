// Free-piece offers in the storefront (docs/offers-free-pieces.ar.md, phase 5; server 20261207050000). The catalogue
// sends `free_offer` on a product with a «1+1», «2+1» or «هدية» offer; the quote adds the free pieces as their own lines
// at price zero. Before the quote, the cart predicts them from the catalogue with the kit's rules (the server's word comes
// with the review). The owner's rules the app follows:
//  - the offer is added by itself, with a clear message; below the condition a hint says what is missing;
//  - she may remove the offer («إزالة العرض»: the item goes with `offer: false`, and the line sells at its regular price
//    with her profit) and bring it back («إعادة العرض»);
//  - the paid pieces of a bundle sell at the console price (`free_offer.unit_price`) with no profit for her, and a free
//    piece never earns a profit; a gift's product keeps its own price and her profit; no points on an offer product;
//  - free lines are never sent in the order's items: the server makes them.
import type { Catalog, Item, Product } from "../model.ts";
import {
  freeAddedMessage, freeHint, freeLimitNote, freeLinesOf, freePieces, isFreeLine, liveFreeOffer, readFreeLineOffer, type FreeOffer,
} from "../../../../../packages/naturecare-ui/src/freeOffer.ts";
import { liveOffer } from "./offers.ts";
import { productIndex } from "./options.ts";
import { purchasePreview } from "./pricing.ts";

const cents = (n: number) => Math.round(n * 100) / 100;

/** The product's free offer while it runs (an older server sends none). */
export function productFree(product: Pick<Product, "free_offer">, now = Date.now()): FreeOffer | undefined {
  return liveFreeOffer(product.free_offer, now);
}

/** The free pieces a cart line brings, as the cart predicts them before the server quotes. */
export type CartFree = {
  offer: FreeOffer;
  /** She removed the offer from this line («إزالة العرض»). */
  removed: boolean;
  /** Free pieces the line brings now (0 below the condition or once removed). */
  free: number;
  /** A bundle at its condition: the paid pieces sell at the console price, with no profit for her. */
  bundle: boolean;
  /** «أضيفي قطعة لتحصل الزبونة على قطعة مجانية بعرض 1+1», or null. */
  hint: string | null;
  /** «حد العرض 4 قطع مجانية في الطلب الواحد», or "". */
  limit: string;
  /** «أُضيفت قطعة مجانية بعرض 1+1», or "". */
  message: string;
  /** The free line the server will add: the same product (an option by its full name) or the gift. */
  line: { product_id: string; name: string; qty: number } | null;
};

export function cartFree(product: Pick<Product, "id" | "name" | "free_offer">, item: Pick<Item, "qty" | "offer">, now = Date.now()): CartFree | undefined {
  const offer = productFree(product, now);
  if (!offer) return undefined;
  const removed = item.offer === false;
  const free = removed ? 0 : freePieces(offer, item.qty);
  const gift = offer.kind === "gift";
  return {
    offer, removed, free, bundle: !gift && free > 0,
    hint: removed ? null : freeHint(offer, item.qty, "her"),
    limit: removed ? "" : freeLimitNote(offer, item.qty),
    message: freeAddedMessage(offer, free),
    line: free > 0 ? { product_id: gift ? offer.gift_product_id ?? "" : product.id, name: gift ? offer.gift_name : product.name, qty: free } : null,
  };
}

/** A line's estimate with its free offer: purchasePreview's checks, then the price the server will use. At a bundle's
 *  condition the unit is the console price and her profit is 0 (the profit she typed stays on the item, for the day
 *  she removes the offer or goes below the condition). A removed offer sells at the regular price (no discount either). */
export function linePreview(product: Product, qty: number, amount: string, removed = false, now = Date.now()) {
  const base = purchasePreview(product, qty, amount);
  if (!base.line) return { problem: base.problem, free: undefined as CartFree | undefined };
  const line: Item = removed ? { ...base.line, offer: false } : base.line;
  const free = cartFree(product, line, now);
  if (free?.bundle) {
    const unit = cents(free.offer.unit_price ?? product.price);
    return { line, unit, total: cents(unit * qty), profit: 0, problem: "", free };
  }
  if (removed) {
    const unit = cents((liveOffer(product, now)?.regular ?? product.price) + base.line.profit);
    return { line, unit, total: cents(unit * qty), profit: base.line.profit, problem: "", free };
  }
  return { line, unit: base.unit, total: base.total, profit: base.line.profit, problem: "", free };
}

/** «إزالة العرض»: the line sells at its regular price, with her profit. */
export const removeOffer = (item: Item): Item => ({ ...item, offer: false });
/** «إعادة العرض»: the server applies the offer again. */
export function restoreOffer(item: Item): Item {
  const next = { ...item };
  delete next.offer;
  return next;
}
/** A line saved again from the product page keeps her choice to sell it without the offer. */
export const keepOfferChoice = (current: Pick<Item, "offer"> | undefined, next: Item): Item => (current?.offer === false ? removeOffer(next) : next);

/** The quote split in two: the lines she sells, then the free lines the server added (each with its product's name). */
export function quoteParts<T extends { product_id?: string; name: string; qty: number; offer?: unknown }>(items: readonly T[]) {
  return { sold: items.filter((line) => !isFreeLine(line)), free: freeLinesOf(items) };
}

/** The free offers the catalogue promised that the quote did not apply (ended, stopped or spent in between): named in
 *  the same notice as the discounts that ended. */
export function endedFree(cart: readonly Item[], catalog: Catalog, quoted: readonly { offer?: unknown }[], now = Date.now()) {
  const byId = productIndex(catalog);
  const brought = new Set(quoted.flatMap((line) => {
    const offer = readFreeLineOffer(line.offer);
    return offer?.role === "free" && offer.for_product ? [offer.for_product] : [];
  }));
  return cart.flatMap((item) => {
    const product = byId.get(item.product_id);
    const free = product && cartFree(product, item, now);
    return product && free?.free && !brought.has(product.id) ? [{ product_id: product.id, name: product.name, title: free.offer.title }] : [];
  });
}

/** The lines a new quote compares for ended discounts: a free offer below its condition or removed by her is not an
 *  ended offer (endedFree says when one really ended). */
export function discountLines<T extends { product_id?: string; offer?: unknown }>(before: readonly T[] | null, cart: readonly Pick<Item, "product_id" | "offer">[]) {
  if (!before) return null;
  const removed = new Set(cart.filter((item) => item.offer === false).map((item) => item.product_id));
  return before.filter((line) => !readFreeLineOffer(line.offer) && !(line.product_id && removed.has(line.product_id)));
}

/** The cart's estimate of what the customer saves on discounts: a line on a bundle or sold without the offer takes no
 *  discount (the server's rule), so it saves nothing here. */
export function cartSavings(items: readonly Pick<Item, "product_id" | "qty" | "offer">[], catalog: Catalog, now = Date.now()) {
  const byId = productIndex(catalog);
  let total = 0;
  for (const item of items) {
    const product = byId.get(item.product_id);
    const live = product && liveOffer(product, now);
    if (!product || live?.regular == null || item.offer === false || cartFree(product, item, now)?.bundle) continue;
    total += (live.regular - product.price) * item.qty;
  }
  return cents(total);
}
