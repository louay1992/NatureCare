import { lineFor, type Item, type Product } from "../model.ts";
import { expiredDiscount } from "../storefront/offers.ts";
import { keepOfferChoice } from "../storefront/freeOffers.ts";
import { familyOptions } from "../storefront/options.ts";
import type { AvailabilityCatalogue } from "../storefront/availability.ts";

// Fast sale is a shortcut for the same paid line. An option, a different
// negotiated price or a destination check must go through the editor.
export function directSale(p: Product, profit: number | undefined, previous: Item | undefined, availability?: AvailabilityCatalogue | null, now = Date.now()) {
  const label = availability?.products[p.id];
  return !familyOptions(p).length && !p.family && !expiredDiscount(p, now)
    && profit != null && Number.isFinite(profit) && profit >= 0 && profit <= p.max_profit
    && (!previous || (previous.product_id === p.id && previous.profit === profit && !previous.wait))
    && (!label || (!label.blocked && label.visibility !== "hide" && label.state === "available"));
}

export function changePaid(p: Product, profit: number, previous: Item | undefined, delta: number, now = Date.now()) {
  if (delta !== 1 && delta !== -1) throw Error("راجعي الكمية المطلوبة.");
  const qty = (previous?.qty ?? 0) + delta;
  if (previous && qty === 0) return null;
  const line = lineFor(p, String(qty), String(profit), now);
  return previous ? keepOfferChoice(previous, line) : line;
}
