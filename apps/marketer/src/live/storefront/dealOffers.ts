// The owner's new offers in the storefront (8 December 2026; server 20261208110000 and 20261208120000). The kit reads
// and words them (packages/naturecare-ui/src/deals.ts); this file finds them on a product or a family's card:
//  - the half-price piece (`deal_offer`) and free delivery (`delivery_offer`): the product's own, else the first
//    option's that has one (a family's card shows what one of its options has, as with the free pieces);
//  - a clearance: a style of the product's discount (`offer.style`), with the pieces left and the governorates.
import type { Item, Product } from "../model.ts";
import {
  readDealOffer, readDeliveryOffer, readOfferStyle, type Combo, type DealOffer, type DeliveryOffer, type OfferStyle,
} from "../../../../../packages/naturecare-ui/src/deals.ts";
import { expiredDiscount } from "./offers.ts";
import { familyOptions, optionAvailable } from "./options.ts";

type Offered = Pick<Product, "deal_offer" | "delivery_offer" | "offer">;

/** The product's half-price offer while it runs. */
export function productHalf(product: Offered, now = Date.now()): DealOffer | undefined {
  const offer = readDealOffer(product.deal_offer, now);
  return offer?.remaining === 0 ? undefined : offer;
}
/** The product's free delivery while it runs. */
export const productDelivery = (product: Offered, now = Date.now()): DeliveryOffer | undefined => readDeliveryOffer(product.delivery_offer, now);

/** A card's half-price offer: the product's own, else the first option's. */
export function cardHalf(product: Product, now = Date.now()) {
  return productHalf(product, now) ?? familyOptions(product).filter(optionAvailable).map((option) => productHalf(option, now)).find(Boolean);
}
/** A card's free delivery: the product's own, else the first option's. */
export function cardDelivery(product: Product, now = Date.now()) {
  return productDelivery(product, now) ?? familyOptions(product).filter(optionAvailable).map((option) => productDelivery(option, now)).find(Boolean);
}

/** The clearance of a product's discount, with the pieces left; undefined for any other discount. */
export function clearanceOf(product: Pick<Product, "offer">, now = Date.now()): (OfferStyle & { remaining: number }) | undefined {
  const style = readOfferStyle(product.offer);
  return !expiredDiscount(product, now) && style.style === "clearance" && style.remaining != null ? { ...style, remaining: style.remaining } : undefined;
}
/** Whether the product's discount is today's 24-hour offer. */
export const isDaily = (product: Pick<Product, "offer">) => readOfferStyle(product.offer).style === "daily";

/** The cart with one more set of a bundle: each part's pieces added to its line (her profit kept, else the profit she
 *  last chose for it, else none), a new line at the end. Undefined when a part is no longer in the catalogue. The server
 *  prices every whole set at the bundle price; the cart only holds the pieces. */
export function addCombo(cart: readonly Item[], combo: Pick<Combo, "parts">, known: (id: string) => boolean, profits: Record<string, number> = {}): Item[] | undefined {
  if (!combo.parts.length || combo.parts.some((part) => !known(part.product_id))) return undefined;
  const next = cart.map((line) => {
    const part = combo.parts.find((p) => p.product_id === line.product_id);
    return part ? { ...line, qty: line.qty + part.qty } : line;
  });
  for (const part of combo.parts) {
    if (!cart.some((line) => line.product_id === part.product_id)) next.push({ product_id: part.product_id, qty: part.qty, profit: profits[part.product_id] ?? 0 });
  }
  return next;
}
