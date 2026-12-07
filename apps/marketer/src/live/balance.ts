import type { Item } from "./model";
import type { PersonalContext } from "./personalOrders";
import { formatMoney } from "../design/format.ts";

// Messages the owner asked for, word for word.
export const balanceNotice = "سيتم خصم ثمن هذا الطلب من رصيدك المالي.";
export const balanceShort = "لا يمكن إتمام طلبك، رصيدك الحالي لا يكفي لإتمام الطلب.";

// Management offers for purchases paid from the balance, from the offers engine (20261207140000). Two kinds: a basket tier
// on the order amount (a discount and/or free delivery from a minimum) and a quantity discount on a product (per piece or a
// percentage, from a quantity of it). The engine's stacking rule: a line carrying another offer (a time-limited discount, a
// free piece or a reached quantity discount) does not count toward the tier, whose discount is taken off the counted lines
// only. The server is authoritative; this mirror only lets the screens show the offer before the review.
export type Offer = {
  label?: string; scope?: "order" | "product"; kind: "amount" | "percent" | "none"; value: number; free_delivery: boolean;
  min?: number; product_id?: string; product_name?: string; min_qty?: number;
  // Only on the offers the server applied to a quote: what each one took off.
  discount?: number; delivery_discount?: number;
};
export type AppliedOffer = { offer: Offer; discount: number; deliveryDiscount: number };
// `offered`: the product carries another offer of its own (a time-limited discount or a free piece).
export type OfferLine = { product_id: string; qty: number; price: number; offered?: boolean };

export const isProductOffer = (offer: Offer) => offer.scope === "product";
export function offerBenefit(offer: Offer) {
  const parts: string[] = [];
  if (offer.kind === "amount") parts.push(`خصم ${formatMoney(offer.value)}${isProductOffer(offer) ? " عن كل قطعة" : ""}`);
  if (offer.kind === "percent") parts.push(isProductOffer(offer) ? `خصم ${offer.value}% على ثمن المنتج` : `خصم ${offer.value}%`);
  if (offer.free_delivery) parts.push("توصيل مجاني");
  return parts.join(" + ");
}
export function offerCondition(offer: Offer, hidden = false) {
  if (isProductOffer(offer)) return `عند شراء ${offer.min_qty} قطعة فأكثر من ${offer.product_name ?? "المنتج"}`;
  return `عند شراء ${hidden ? "مبلغ" : formatMoney(Number(offer.min))} فأكثر`;
}
const sameOffer = (a: Offer, b: Offer) => isProductOffer(a) === isProductOffer(b) && (isProductOffer(a) ? a.product_id === b.product_id && a.min_qty === b.min_qty : Number(a.min) === Number(b.min));
export const sameTier = sameOffer;

export function bestOffer(offers: Offer[] | undefined, items: number, fee: number | null): AppliedOffer | undefined {
  let best: (AppliedOffer & { score: number }) | undefined;
  for (const offer of offers ?? []) {
    if (isProductOffer(offer) || Number(offer.min) > items) continue;
    const discount = offer.kind === "amount" ? Math.min(Number(offer.value), items) : offer.kind === "percent" ? Math.round((items * Number(offer.value)) / 100) : 0;
    const deliveryDiscount = offer.free_delivery ? fee ?? 0 : 0;
    // Before the area is chosen the waived delivery has no value yet: it still counts as a benefit of the tier.
    const score = discount + (offer.free_delivery ? (fee ?? 1) : 0);
    if (score <= 0) continue;
    if (!best || score > best.score || (score === best.score && Number(offer.min) > Number(best.offer.min))) best = { offer, discount, deliveryDiscount, score };
  }
  return best && { offer: best.offer, discount: best.discount, deliveryDiscount: best.deliveryDiscount };
}
/** Each line's quantity discount, then the order tier on the lines without an offer; free delivery comes from the tier. */
export function applyOffers(offers: Offer[] | undefined, lines: OfferLine[], fee: number | null) {
  const items = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  const products: AppliedOffer[] = [];
  let counted = 0;
  let productDiscount = 0;
  for (const line of lines) {
    let best: (AppliedOffer & { score: number }) | undefined;
    for (const offer of offers ?? []) {
      if (!isProductOffer(offer) || offer.product_id !== line.product_id || Number(offer.min_qty) > line.qty) continue;
      const pd = offer.kind === "amount" ? Number(offer.value) * line.qty : offer.kind === "percent" ? Math.round((line.price * line.qty * Number(offer.value)) / 100) : 0;
      if (pd <= 0) continue;
      if (!best || pd > best.score || (pd === best.score && Number(offer.min_qty) > Number(best.offer.min_qty))) best = { offer, discount: pd, deliveryDiscount: 0, score: pd };
    }
    if (best) { productDiscount += best.discount; products.push({ offer: best.offer, discount: best.discount, deliveryDiscount: 0 }); }
    else if (!line.offered) counted += line.price * line.qty;
  }
  const order = bestOffer(offers, counted, fee);
  const discount = Math.min(productDiscount + (order?.discount ?? 0), items);
  return { items, counted, discount, deliveryDiscount: order?.deliveryDiscount ?? 0, applied: order ? [order, ...products] : products };
}
/** The first order tier above the current basket, so the screen can say how much more reaches it. */
export function nextOffer(offers: Offer[] | undefined, items: number) {
  return [...(offers ?? [])].filter((offer) => !isProductOffer(offer) && Number(offer.min) > items).sort((a, b) => Number(a.min) - Number(b.min))[0];
}

/** The cart's lines at the buyer's prices, each marked when its product carries an offer of its own. */
export function offerLines(products: PersonalContext["products"], cart: Pick<Item, "product_id" | "qty">[]): OfferLine[] {
  return cart.map((line) => {
    const product = products.find((p) => p.id === line.product_id);
    return { product_id: line.product_id, qty: line.qty, price: product?.price ?? 0, offered: !!product?.offer };
  });
}
/** Instant check against the role prices the server returned with the context (the server re-checks at review and submit). */
export function balanceEstimate(context: Pick<PersonalContext, "available" | "products" | "areas" | "offers">, cart: Pick<Item, "product_id" | "qty">[], area: string) {
  const lines = offerLines(context.products, cart);
  const fee = area ? context.areas.find((a) => a.id === area)?.delivery_fee ?? null : null;
  const { items, counted, discount, deliveryDiscount, applied } = applyOffers(context.offers, lines, fee);
  const total = items + (fee ?? 0) - discount - deliveryDiscount;
  return { items, counted, fee, total, applied, discount, deliveryDiscount, next: nextOffer(context.offers, counted), available: context.available, short: total > context.available, remaining: context.available - total };
}
