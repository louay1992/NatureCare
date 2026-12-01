import type { Item } from "./model";
import type { PersonalContext } from "./personalOrders";
import { formatMoney } from "../design/format";

// Messages the owner asked for, word for word.
export const balanceNotice = "سيتم خصم ثمن هذا الطلب من رصيدك المالي.";
export const balanceShort = "لا يمكن إتمام طلبك، رصيدك الحالي لا يكفي لإتمام الطلب.";

// Management offers for purchases paid from the balance: from a minimum purchase, a fixed discount, a percentage and/or
// free delivery. The server applies the best tier the basket reaches (largest benefit, then the higher threshold) and
// is authoritative; this mirror only lets the screens show the offer before the review.
export type Offer = { label?: string; min: number; kind: "amount" | "percent" | "none"; value: number; free_delivery: boolean };
export type AppliedOffer = { offer: Offer; discount: number; deliveryDiscount: number };

export function offerBenefit(offer: Offer) {
  const parts: string[] = [];
  if (offer.kind === "amount") parts.push(`خصم ${formatMoney(offer.value)}`);
  if (offer.kind === "percent") parts.push(`خصم ${offer.value}%`);
  if (offer.free_delivery) parts.push("توصيل مجاني");
  return parts.join(" + ");
}
export function bestOffer(offers: Offer[] | undefined, items: number, fee: number | null): AppliedOffer | undefined {
  let best: (AppliedOffer & { score: number }) | undefined;
  for (const offer of offers ?? []) {
    if (Number(offer.min) > items) continue;
    const discount = offer.kind === "amount" ? Math.min(Number(offer.value), items - 1) : offer.kind === "percent" ? Math.round((items * Number(offer.value)) / 100) : 0;
    const deliveryDiscount = offer.free_delivery ? fee ?? 0 : 0;
    // Before the area is chosen the waived delivery has no value yet: it still counts as a benefit of the tier.
    const score = discount + (offer.free_delivery ? (fee ?? 1) : 0);
    if (score <= 0) continue;
    if (!best || score > best.score || (score === best.score && Number(offer.min) > Number(best.offer.min))) best = { offer, discount, deliveryDiscount, score };
  }
  return best && { offer: best.offer, discount: best.discount, deliveryDiscount: best.deliveryDiscount };
}
/** The first tier above the current basket, so the screen can say how much more reaches it. */
export function nextOffer(offers: Offer[] | undefined, items: number) {
  return [...(offers ?? [])].filter((offer) => Number(offer.min) > items).sort((a, b) => Number(a.min) - Number(b.min))[0];
}

/** Instant check against the role prices the server returned with the context (the server re-checks at review and submit). */
export function balanceEstimate(context: Pick<PersonalContext, "available" | "products" | "areas" | "offers">, cart: Pick<Item, "product_id" | "qty">[], area: string) {
  const items = cart.reduce((sum, line) => sum + (context.products.find((p) => p.id === line.product_id)?.price ?? 0) * line.qty, 0);
  const fee = area ? context.areas.find((a) => a.id === area)?.delivery_fee ?? null : null;
  const applied = bestOffer(context.offers, items, fee);
  const discount = applied?.discount ?? 0;
  const deliveryDiscount = applied?.deliveryDiscount ?? 0;
  const total = items + (fee ?? 0) - discount - deliveryDiscount;
  return { items, fee, total, applied, discount, deliveryDiscount, next: nextOffer(context.offers, items), available: context.available, short: total > context.available, remaining: context.available - total };
}
