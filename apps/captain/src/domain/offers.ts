// Time-limited discounts in the captain app (docs/offers-variants-plan.ar.md, phase 2; server 20261207020000). The
// server prices every offer: captain_catalog's admin_price is already the discounted price, regular_admin_price the
// price without it, and a marketer product's price, regular_price and lower max_profit follow the same rule. The app only
// reads what was sent, with the kit's shared rules, and stops drawing an offer the moment it ends on the phone's clock.
import { offerQtyLimit, readLineOffer, readOffer, type PublicOffer } from "../../../../packages/naturecare-ui/src/offer.ts";
import { money } from "./model.ts";
import type { CatalogProduct, Item, Order } from "./types.ts";

export type ProductOffer = { offer: PublicOffer; regular?: number };

/** The product's offer while it runs, with the regular administration price when it is above today's. */
export function productOffer(p: Pick<CatalogProduct, "admin_price" | "regular_admin_price" | "offer">, now = Date.now()): ProductOffer | undefined {
  const offer = readOffer(p.offer);
  if (!offer || (offer.ends_at && Date.parse(offer.ends_at) <= now)) return undefined;
  const regular = Number(p.regular_admin_price);
  return Number.isFinite(regular) && regular > Number(p.admin_price) ? { offer, regular } : { offer };
}

/** The most a private sale may take of a product: what is in stock, its limit, and a live offer's limits. */
export function privateQtyMax(p: CatalogProduct, now = Date.now()) {
  const limit = offerQtyLimit({ max_order_qty: p.max_order_qty || null, offer: productOffer(p, now)?.offer });
  return Math.max(0, Math.min(Number(p.available) || 0, limit.max));
}

/** What the customer saves on the basket: Σ (regular − offer price) × quantity over the offer lines. */
export function cartSavings(lines: readonly { product: CatalogProduct; qty: number }[], now = Date.now()) {
  let total = 0;
  for (const line of lines) {
    const deal = productOffer(line.product, now);
    if (deal?.regular != null) total += (deal.regular - Number(line.product.admin_price)) * line.qty;
  }
  return Math.round(total * 100) / 100;
}

/** One added unit on an order, with the regular price struck when an offer lowers it, and why a marketer's saved profit
 *  is missing on an offer product (the server sends none above the offer's lower cap). */
export function addedOfferPrice(order: Order, p: CatalogProduct, now = Date.now()): { unit: number | null; regular: number | undefined; note: string } {
  const deal = productOffer(p, now);
  if (order.order_source !== "marketer_app") return { unit: Number(p.admin_price), regular: deal?.regular, note: "" };
  const m = p.marketer;
  if (!m) return { unit: null, regular: undefined, note: "" };
  if (m.saved_profit == null) {
    return { unit: null, regular: undefined, note: deal ? `ربح المسوّقة المحفوظ غير محدد أو أعلى من سقف العرض (${money(m.max_profit, "")})؛ تحدده عند موافقتها.` : "" };
  }
  const unit = Number(m.price) + Number(m.saved_profit);
  const regularBase = Number(m.regular_price);
  const regular = deal && Number.isFinite(regularBase) && regularBase > Number(m.price) ? regularBase + Number(m.saved_profit) : undefined;
  return { unit, regular, note: "" };
}

/** The offer an order line was sold with, or undefined. */
export const itemOffer = (item: Pick<Item, "offer">) => readLineOffer(item.offer);

/** The most an order line may reach in «تعديل المنتجات» under a live offer (captain_catalog(p_order)): the server's limit
 *  for a line leaves that line's own pieces out of «remaining», so it is min(max per order, remaining + its pieces), and
 *  the product's own limit. Null when no live offer limits it (the server still checks everything on save). */
export function editQtyMax(p: CatalogProduct | undefined, ownQty: number, now = Date.now()): number | null {
  const offer = p ? productOffer(p, now)?.offer : undefined;
  if (!p || !offer || (offer.max_per_order == null && offer.remaining == null)) return null;
  const caps = [offer.max_per_order, offer.remaining == null ? null : offer.remaining + Math.max(0, ownQty), p.max_order_qty || null]
    .filter((n): n is number => n != null && Number.isFinite(n));
  return Math.max(0, Math.min(...caps));
}
