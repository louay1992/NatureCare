// Time-limited discounts in the storefront (docs/offers-variants-plan.ar.md, phase 2; server 20261207020000). The
// server prices every offer: `price` is already the discounted price, `regular_price` the price without it and
// `max_profit` the lower cap. The app only reads what was sent, with the shared rules of the kit, and stops drawing an
// offer the moment it ends on the phone's clock (the next quote is the server's word on it).
import type { Catalog, Item, Product } from "../model.ts";
import { clampSavedProfit, offerQtyLimit, perOrderLabel, readOffer, remainingHint, type PublicOffer } from "../../../../../packages/naturecare-ui/src/offer.ts";
import { liveFreeOffer } from "../../../../../packages/naturecare-ui/src/freeOffer.ts";
import { readDealOffer, readDeliveryOffer } from "../../../../../packages/naturecare-ui/src/deals.ts";
import { suggestedCap } from "./suggestedProfit.ts";
import { formatMoney } from "../../design/format.ts";
import { familyOptions, optionAvailable, productIndex } from "./options.ts";

const cents = (n: number) => Math.round(n * 100) / 100;

export type LiveOffer = { offer: PublicOffer; regular?: number };

export const priceRefreshMessage = "السعر بحاجة إلى تحديث";

/** An expired discount in a cached catalogue still carries its old price and profit ceiling. */
export function expiredDiscount(product: Pick<Product, "offer">, now = Date.now()) {
  const offer = readOffer(product.offer);
  return offer?.ends_at && Date.parse(offer.ends_at) <= now ? offer : undefined;
}

/** The product's offer while it runs, with its regular price when that is above today's price (else nothing is struck,
 *  but the tag still says the discount the server applied). */
export function liveOffer(product: Pick<Product, "price"> & { offer?: unknown; regular_price?: number | null }, now = Date.now()): LiveOffer | undefined {
  const offer = readOffer(product.offer);
  if (!offer) return undefined;
  if (offer.ends_at && Date.parse(offer.ends_at) <= now) return undefined;
  const regular = typeof product.regular_price === "number" && Number.isFinite(product.regular_price) && product.regular_price > product.price
    ? product.regular_price : undefined;
  return regular == null ? { offer } : { offer, regular };
}

function productOffers(product: Product, now: number) {
  const half = readDealOffer(product.deal_offer, now);
  return [liveOffer(product, now)?.offer, liveFreeOffer(product.free_offer, now),
    half?.remaining === 0 ? undefined : half, readDeliveryOffer(product.delivery_offer, now)];
}

/** Undefined means no active offer; Infinity means at least one active offer without a deadline. */
export function offerOrder(product: Product, now = Date.now()): number | undefined {
  let end: number | undefined;
  for (const item of [product, ...familyOptions(product).filter(optionAvailable)]) {
    for (const offer of productOffers(item, now)) {
      // Her own offer in her showcase's preview (showcaseGalleryModel ownFreeOffer, id «own:…») has its own rail «عروضي».
      if (offer && !String(offer.id).startsWith("own:")) end = Math.min(end ?? Infinity, offer.ends_at ? Date.parse(offer.ends_at) : Infinity);
    }
  }
  return end;
}

/** «عروض محدودة»: the products on a live offer, the soonest ending first, those without an end last, each group in
 *  the catalogue's order. */
export function offerProducts(catalog: Catalog, now = Date.now()) {
  return catalog.products.map((product, index) => ({ product, index, end: offerOrder(product, now) }))
    .filter((entry): entry is typeof entry & { end: number } => entry.end !== undefined)
    .sort((a, b) => (a.end === b.end ? a.index - b.index : a.end - b.end))
    .map((entry) => entry.product);
}

/** The next end can change the rail or remove one of several badges on a card. */
export function nextOfferEnd(catalog: Catalog, now = Date.now()): number | undefined {
  const end = catalog.products.reduce((next, product) => Math.min(next, offerOrder(product, now) ?? Infinity), Infinity);
  return Number.isFinite(end) ? end : undefined;
}

/** Refresh each expired price snapshot once, even when a server reply still contains the same expired offer. */
export function expiredPriceKeys(catalog: Catalog, now = Date.now()) {
  return new Set(catalog.products.flatMap((card) => [card, ...familyOptions(card)].flatMap((product) => {
    const offer = expiredDiscount(product, now);
    return offer ? [JSON.stringify([product.id, offer.id, offer.ends_at])] : [];
  })));
}

/** «العروض أولاً»: the live offers first (soonest ending first), then the rest in the catalogue's order. */
export function byOffer(items: Product[], now = Date.now()) {
  const offers = offerProducts({ products: items, categories: [], provinces: [], areas: [] }, now);
  const chosen = new Set(offers.map((item) => item.id));
  return [...offers, ...items.filter((item) => !chosen.has(item.id))];
}

/** The stepper's maximum and what sets it (an ended offer no longer does). */
export function offerQty(product: Product, now = Date.now()) {
  const live = liveOffer(product, now);
  return offerQtyLimit({ max_order_qty: product.max_order_qty, offer: live?.offer });
}

/** The words under the stepper when the offer bounds the quantity. */
export function offerLimitNote(limit: { max: number; by: "product" | "offer" | "remaining" }) {
  if (limit.by === "offer") return `حد العرض: ${perOrderLabel(limit.max)}`;
  if (limit.by === "remaining") {
    const left = remainingHint(limit.max);
    return left ? `${left} من العرض` : `بقي ${limit.max} قطعة من العرض`;
  }
  return "";
}

/** The profit field's first amount on an offer product: a saved profit above the offer's lower cap starts at the cap,
 *  with the reason. Without an offer the usual rule applies (nothing here). */
export function offerPrefill(product: Product, remembered: number | undefined, now = Date.now()): { amount: number | null; note: string } {
  if (!liveOffer(product, now)) return { amount: null, note: "" };
  const { amount, clamped } = clampSavedProfit(remembered, product.max_profit);
  if (!clamped) return { amount, note: "" };
  const limit = suggestedCap(product);
  return { amount: limit, note: `خُفّض ربحك المحفوظ إلى سقف العرض ${formatMoney(limit)}` };
}

/** The cart's estimate of what the customer saves before the server quotes: Σ (regular − offer price) × quantity. */
export function cartOfferSavings(items: readonly Pick<Item, "product_id" | "qty">[], catalog: Catalog, now = Date.now()) {
  // A family's option is its own product (options.ts).
  const byId = productIndex(catalog);
  let total = 0;
  for (const item of items) {
    const product = byId.get(item.product_id);
    const live = product && liveOffer(product, now);
    if (product && live?.regular != null) total += (live.regular - product.price) * item.qty;
  }
  return cents(total);
}
