import { availabilityBadge } from "../../../../../packages/naturecare-ui/src/availability.ts";
import { freeOfferLabel, freePieces } from "../../../../../packages/naturecare-ui/src/freeOffer.ts";
import { dealLabel } from "../../../../../packages/naturecare-ui/src/deals.ts";
import { cents, lineFor, type Catalog, type Item, type Product, type ProductOption } from "../model.ts";
import type { AvailabilityCatalogue, CheckLine } from "../storefront/availability.ts";
import { byRank } from "../storefront/catalogue.ts";
import { cardAmounts } from "../storefront/cardPresentation.ts";
import { productDelivery, productHalf } from "../storefront/dealOffers.ts";
import { cartFree, productFree } from "../storefront/freeOffers.ts";
import { expiredDiscount, liveOffer, offerQty, priceRefreshMessage } from "../storefront/offers.ts";
import { familyOptions, optionAvailable, productIndex } from "../storefront/options.ts";
import { cartSavingLines } from "../storefront/savings.ts";

export type Labels = AvailabilityCatalogue | null | undefined;
export type Profits = Readonly<Record<string, number>>;

// Resolve each option to its own stock, amount and id. Never match a family
// placeholder, a hidden item or a stale object from a previous catalogue.
export function choices(catalog: Catalog, labels: Labels) {
  const index = productIndex(catalog);
  for (const [id, product] of index) {
    if (labels?.products[id]?.visibility === "hide" || (product.family && !("option_value" in product))) index.delete(id);
  }
  return index;
}

export function availability(p: Product, labels: Labels, line?: CheckLine) {
  const label = labels?.products[p.id];
  const badge = availabilityBadge(label);
  if (!optionAvailable(p as ProductOption) || label?.state === "out" && !label.on_request)
    return { problem: "نفدت الكمية" };
  if (label?.visibility === "hide" || label?.blocked || badge?.blocked || label?.state === "soon")
    return { problem: "غير متاح للطلب" };
  if (line) {
    switch (line.state) {
      case "blocked": case "hidden": case "unavailable": case "no_coverage":
        return { problem: "غير متاح هنا" };
      case "on_request": return { hint: "بانتظار التوريد" };
      case "needs_area": return { hint: "حسب المنطقة" };
      case "immediate": return {};
    }
  }
  if (label?.on_request) return { hint: "بانتظار التوريد" };
  if (label?.state === "unavailable") return { problem: "غير متاح للطلب" };
  return label?.state === "available" ? {} : { hint: "حسب العنوان" };
}

/** Before delivery and order-level discounts. Includes the server's team
 * rounding, bundles, removed offers, paid and discounted pieces. */
export function subtotal(lines: Item[], products: Product[], now: number, combos?: unknown) {
  const amounts = cartSavingLines(lines, { products, combos, categories: [], provinces: [], areas: [] }, now);
  return cents(amounts.reduce((sum, line) => sum + line.qty * line.unit_price, 0));
}

function perk(p: Product, paid: number, now: number) {
  const free = cartFree(p, { qty: paid }, now);
  if (free?.free) return free.bundle ? `${paid} مدفوعة + ${free.free} هدية` : `${free.free} هدية · ${free.offer.gift_name}`;
  if (free) return free.offer.kind === "bundle" && free.offer.buy_qty === 2 && free.offer.get_qty === 1
    ? "الثالثة هدية" : freeOfferLabel(free.offer);
  const half = productHalf(p, now);
  if (half) return dealLabel(half);
  if (liveOffer(p, now)) return "السعر بعد الخصم";
  return productDelivery(p, now) ? "توصيل مجاني" : "";
}

/** The requested count includes same-item gifts only. A complimentary
 * different product never reduces how many units of this one she needs. */
export function comparison(p: Product, wanted: number, saved: number | undefined, now: number) {
  const free = productFree(p, now);
  let paid = wanted;
  if (free?.kind === "bundle" && Number.isSafeInteger(wanted) && wanted <= 9) {
    while (paid > 1 && paid - 1 + freePieces(free, paid - 1) >= wanted) paid--;
  }
  const units = paid + (free?.kind === "bundle" ? freePieces(free, paid) : 0);
  const benefit = perk(p, paid, now);
  const amounts = cardAmounts(p, saved, now);
  if (expiredDiscount(p, now)) return { problem: priceRefreshMessage, benefit, units, paid };
  if (paid > offerQty(p, now).max) return { problem: "فوق حدّ الطلب", benefit, units, paid };
  if (amounts?.profit == null) return { problem: "السعر غير محدّد", benefit, units, paid };
  try {
    const line = lineFor(p, String(paid), String(amounts.profit), now);
    return { paid, units, benefit, total: subtotal([line], [p], now), profit: cents(paid * line.profit) };
  } catch {
    return { problem: "يلزم التحقّق", benefit, units, paid };
  }
}

export function pairFor(catalog: Catalog, index: Map<string, Product>, profits: Profits, labels: Labels, now: number,
  seed?: Product, results?: Product[]) {
  const ids = new Set<string>();
  for (const p of results ?? byRank(catalog.products)) {
    const options = familyOptions(p);
    for (const option of options.length ? options : [p]) ids.add(option.id);
  }
  for (const id of index.keys()) ids.add(id);
  const list = [...ids].flatMap(id => index.get(id) ?? []);
  const ready = (p: Product) => !availability(p, labels).problem && cardAmounts(p, profits[p.id], now)?.profit != null;
  const first = (seed && index.get(seed.id)) ?? list.find(ready) ?? list[0];
  const rest = list.filter(p => p !== first);
  const different = (p: Product) => !first?.family || p.family?.id !== first.family.id;
  const other = (seed && rest.find(p => p.category_id === first?.category_id && different(p) && ready(p)))
    ?? rest.find(p => different(p) && ready(p)) ?? rest.find(ready) ?? rest[0];
  return [first?.id, other?.id] as const;
}
