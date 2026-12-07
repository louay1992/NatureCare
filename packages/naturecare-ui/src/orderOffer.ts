// The order discount and free delivery of a basket tier on customer orders (docs/offers-basket.ar.md, stage C2; server
// 20261207150000). Since 7 December 2026 (owner) a basket tier may take a discount off a customer order and waive its
// delivery, as in the balance purchase. The catalogues send the live tiers of the customer channel (`order_offers`,
// lowest first); a quote and an order carry `discount` and `delivery_discount` (what the tier took off the products and
// the captain's delivery; the company bears both), `offer` (the tier) and, on a quote without a picked gift,
// `offer_next` (the next tier with what the counted lines still miss). The threshold counts the console prices of the
// lines without another offer, so the amounts are always the server's: the apps never work them out. `total` is
// already net of both. A shipping company's fee is never waived (the free delivery is the captain's delivery).
// Pure rules, tested in apps/marketer/tests/order-offer.test.ts and apps/captain/tests/order-offer.test.ts.

export type OrderOfferKind = "amount" | "percent" | "none";
/** A live tier as the catalogues send it. */
export type OrderTier = { id: string; title: string; min_total: number; kind: OrderOfferKind; value: number; free_delivery: boolean; ends_at: string | null };
/** The tier an order or a quote took, with what it took off. */
export type OrderOffer = { id: string; title: string; min: number; kind: OrderOfferKind; value: number; free_delivery: boolean };
/** The next tier on a quote and what the counted lines still miss to reach it. */
export type OrderOfferNext = { id: string; title: string; min_total: number; missing: number; kind: OrderOfferKind; value: number; free_delivery: boolean };
/** What an order or a quote shows: its offer, the discount and the waived delivery (0 without them). */
export type OrderOfferMoney = { offer: OrderOffer | null; discount: number; delivery_discount: number };

const num = (value: unknown) => (typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN);
const amount = (value: unknown) => { const n = num(value); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; };
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const kindOf = (value: unknown): OrderOfferKind => (value === "amount" || value === "percent" ? value : "none");
const record = (raw: unknown) => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null);

/** A tier's benefit is something to show: a positive discount or the free delivery. */
const gives = (kind: OrderOfferKind, value: number, free: boolean) => (kind !== "none" && value > 0) || free;

/** The catalogue's live tiers, lowest first (an older server sends none); a tier ended on the phone's clock is left out. */
export function readOrderTiers(raw: unknown, now = Date.now()): OrderTier[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const o = record(entry);
    if (!o) return [];
    const min = amount(o.min_total), kind = kindOf(o.discount_type), value = amount(o.discount_value) ?? 0, free = o.free_delivery === true;
    const ends = typeof o.ends_at === "string" && Number.isFinite(Date.parse(o.ends_at)) ? o.ends_at : null;
    if (!text(o.id) || min == null || !(min > 0) || !gives(kind, value, free) || (ends && Date.parse(ends) <= now)) return [];
    return [{ id: text(o.id), title: text(o.title) || "عرض السلة", min_total: min, kind, value, free_delivery: free, ends_at: ends }];
  }).sort((a, b) => a.min_total - b.min_total);
}

/** The offer, the discount and the waived delivery of an order or a quote (an older server sends none of them). */
export function readOrderOffer(source: unknown): OrderOfferMoney {
  const s = record(source);
  const o = record(s?.offer);
  const discount = amount(s?.discount) ?? 0, delivery = amount(s?.delivery_discount) ?? 0;
  const offer = o && text(o.id) ? { id: text(o.id), title: text(o.title) || text(o.label) || "عرض السلة", min: amount(o.min) ?? 0,
    kind: kindOf(o.kind), value: amount(o.value) ?? 0, free_delivery: o.free_delivery === true } : null;
  return { offer, discount: offer ? discount : 0, delivery_discount: offer ? delivery : 0 };
}

/** The quote's next tier, or null (none, or the server did not send one). */
export function readOrderOfferNext(raw: unknown): OrderOfferNext | null {
  const o = record(raw);
  if (!o) return null;
  const min = amount(o.min_total), missing = amount(o.missing), kind = kindOf(o.discount_type), value = amount(o.discount_value) ?? 0, free = o.free_delivery === true;
  if (!text(o.id) || min == null || missing == null || !(missing > 0) || !gives(kind, value, free)) return null;
  return { id: text(o.id), title: text(o.title) || "عرض السلة", min_total: min, missing, kind, value, free_delivery: free };
}

/** «خصم 10%», «خصم 5,000 ل.س», «توصيل مجاني», or both joined. */
export function orderOfferBenefit(tier: { kind: OrderOfferKind; value: number; free_delivery: boolean }, money: (n: number) => string) {
  const parts: string[] = [];
  if (tier.kind === "percent" && tier.value > 0) parts.push(`خصم ${tier.value}%`);
  if (tier.kind === "amount" && tier.value > 0) parts.push(`خصم ${money(tier.value)}`);
  if (tier.free_delivery) parts.push("توصيل مجاني");
  return parts.join(" + ");
}

/** A tier's condition, in the console prices the threshold counts. */
export function orderTierText(tier: Pick<OrderTier, "min_total">, money: (n: number) => string) {
  return `عند بلوغ المنتجات ${money(tier.min_total)} بأسعار اللوحة`;
}

/** What still reaches the next tier: «بقي 100 للحصول على خصم 10% + توصيل مجاني». */
export function orderOfferNextText(next: Pick<OrderOfferNext, "missing" | "kind" | "value" | "free_delivery">, money: (n: number) => string) {
  return `بقي ${money(next.missing)} للحصول على ${orderOfferBenefit(next, money)}`;
}

/** The rows an order or a quote adds under its delivery fee: the discount with the tier's title, then the waived delivery. */
export function orderOfferRows(money: OrderOfferMoney): { key: "discount" | "delivery"; label: string; amount: number }[] {
  if (!money.offer) return [];
  const rows: { key: "discount" | "delivery"; label: string; amount: number }[] = [];
  if (money.discount > 0) rows.push({ key: "discount", label: `عرض الإدارة · ${money.offer.title}`, amount: money.discount });
  if (money.delivery_discount > 0) rows.push({ key: "delivery", label: "توصيل مجاني (عرض الإدارة)", amount: money.delivery_discount });
  return rows;
}

/** What the customer saved with the tier (0 without one). */
export const orderOfferSaved = (money: OrderOfferMoney) => money.discount + money.delivery_discount;

/** The rule the screens repeat under the tiers: offer products do not count, and the company bears the offer (the
 *  marketer keeps her profit and the captain his wage; the captain's own sale keeps his profit). */
export function orderOfferNote(voice: "her" | "him" = "her") {
  return `منتجات العروض الأخرى لا تُحسب في الحد. تتحمّل الإدارة الخصم والتوصيل المجاني، ${voice === "her" ? "ويبقى ربحك وأجرة الكابتن كما هما" : "وتبقى أجرتك وربحك كما هما"}.`;
}
