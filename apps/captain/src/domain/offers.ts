// Time-limited discounts in the captain app (docs/offers-variants-plan.ar.md, phase 2; server 20261207020000). The
// server prices every offer: captain_catalog's admin_price is already the discounted price, regular_admin_price the
// price without it, and a marketer product's price, regular_price and lower max_profit follow the same rule. The app only
// reads what was sent, with the kit's shared rules, and stops drawing an offer the moment it ends on the phone's clock.
import { offerQtyLimit, readLineOffer, readOffer, type PublicOffer } from "../../../../packages/naturecare-ui/src/offer.ts";
import {
  freeAddedMessage, freeEditMin, freeHint, freeLimitNote, freeLineNote, freePieces, liveFreeOffer, readFreeLineOffer, type FreeLineOffer, type FreeOffer,
} from "../../../../packages/naturecare-ui/src/freeOffer.ts";
import { basketProgressFor, type BasketProgress, type BasketTier } from "../../../../packages/naturecare-ui/src/basket.ts";
import { readOrderOffer, type OrderOfferNext, type OrderTier } from "../../../../packages/naturecare-ui/src/orderOffer.ts";
import { dealLineTag, followingLines, readDeliveryOffer, readOfferStyle } from "../../../../packages/naturecare-ui/src/deals.ts";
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
    // A bundle at its condition takes the discount's place (phase 5): no discount saved on it.
    if (deal?.regular != null && !saleLine(line.product, line.qty, 0, now).bundle) total += (deal.regular - Number(line.product.admin_price)) * line.qty;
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

// ---- Free-piece offers (phase 5, server 20261207050000) -----------------------------------------------------------------
// The server adds the free pieces to every order as their own lines at price zero (role «free», `for_product` the product
// that brought them), stamps a bundle's paid pieces «paid» (a normal sale: no discount, the usual profit, shares and
// points; owner, 7 December 2026) and the product that brings a gift «trigger». An edit sends the sold lines only: the server makes the free pieces follow (sync_free_lines).

/** A line's free-piece offer (its role), or undefined. */
export const itemFree = (item: Pick<Item, "offer">): FreeLineOffer | undefined => readFreeLineOffer(item.offer);
/** A free piece's line: never sent in an edit, never priced. */
export const isFreeItem = (item: Pick<Item, "offer">) => itemFree(item)?.role === "free";

/** Under a free line: «بعرض «1+1 ماء الورد»» or «هدية مع زيت الأرغان» (the product that brought it, by its full name). */
export function freeItemNote(order: Pick<Order, "order_items">, item: Item) {
  const offer = itemFree(item);
  if (offer?.role !== "free") return "";
  const by = order.order_items.find((i) => i.product_id === offer.for_product && !isFreeItem(i));
  return freeLineNote(offer, by?.products?.name);
}

/** The least an edit may leave of a line that brings free pieces: the offer's condition (the server refuses less; to drop
 *  the offer the whole product is removed). 1 for any other line. */
export function editMin(item: Pick<Item, "offer" | "qty">) {
  return freeEditMin(item);
}


/** The product's free offer in the private sale (captain_catalog sends it since 20261207070000). */
export const saleFree = (p: Pick<CatalogProduct, "free_offer">, now = Date.now()): FreeOffer | undefined => liveFreeOffer(p.free_offer, now);

/** A private sale line with its free offer: the free pieces it brings, the hint below the condition, the limit, the
 *  arrival message, and the price: a bundle at its condition sells at the regular console price (the server drops the
 *  discount on it) with his profit, as a normal sale. */
export function saleLine(p: CatalogProduct, qty: number, profit: number, now = Date.now(), giftPicked = false) {
  // A picked basket gift cancels every other offer (owner, 8 December 2026): no free pieces, the regular console price.
  const offer = giftPicked ? undefined : saleFree(p, now);
  const pieces = offer ? freePieces(offer, qty) : 0;
  const bundle = offer?.kind === "bundle" && pieces > 0;
  const unit = bundle || giftPicked ? regularPrice(p) : Number(p.admin_price);
  return {
    offer, pieces, bundle, unit, profit,
    hint: offer ? freeHint(offer, qty, "him") : null,
    limit: offer ? freeLimitNote(offer, qty) : "",
    message: offer ? freeAddedMessage(offer, pieces) : "",
    line: offer && pieces > 0 ? { product_id: offer.kind === "gift" ? offer.gift_product_id ?? "" : p.id, name: offer.kind === "gift" ? offer.gift_name : p.name, qty: pieces } : null,
  };
}

/** The console value a private sale counts toward a basket gift (phase 6, captain_sale_submit): its lines without an
 *  offer, at the catalogue's price (the console price on such a line). A live discount, a bundle at its condition and a
 *  product bringing its gift are not counted. */
export function saleCounted(lines: readonly { product: CatalogProduct; qty: number }[], now = Date.now()) {
  const total = lines.reduce((sum, l) => (productOffer(l.product, now) || saleLine(l.product, l.qty, 0, now).pieces > 0 ? sum : sum + Number(l.product.admin_price) * l.qty), 0);
  return Math.round(total * 100) / 100;
}

/** A product's regular console price: the price without its discount. */
const regularPrice = (p: Pick<CatalogProduct, "admin_price" | "regular_admin_price">) => {
  const regular = Number(p.regular_admin_price);
  return Number.isFinite(regular) && regular > 0 ? regular : Number(p.admin_price);
};

/** The console value a private sale counts toward a basket gift (owner, 8 December 2026; captain_sale_submit since
 *  20261208100000): every line at its regular console price, since picking the gift sells every line at that price. */
export function saleGiftCounted(lines: readonly { product: CatalogProduct; qty: number }[]) {
  return Math.round(lines.reduce((sum, l) => sum + regularPrice(l.product) * l.qty, 0) * 100) / 100;
}

/** The offers a basket gift would cancel in the private cart, each once in the order of their first line: a free-piece
 *  offer at its condition, else a live discount. */
export function saleCancels(lines: readonly { product: CatalogProduct; qty: number }[], now = Date.now()) {
  const out: { id: string; title: string }[] = [];
  for (const l of lines) {
    const sale = saleLine(l.product, l.qty, 0, now);
    const offer = sale.pieces > 0 && sale.offer ? sale.offer : productOffer(l.product, now)?.offer;
    if (offer && !out.some((o) => o.id === offer.id)) out.push({ id: offer.id, title: offer.title });
  }
  return out;
}

/** Where the private cart stands toward the basket gift tiers (captain_catalog's basket_offers), before the sale is
 *  sent, with the offers a gift would cancel: the server counts the same lines at the same prices, and its answer after
 *  the sale is its word. */
export function saleBasket(lines: readonly { product: CatalogProduct; qty: number }[], tiers: readonly BasketTier[], now = Date.now()): BasketProgress | undefined {
  const progress = lines.length ? basketProgressFor(tiers, saleGiftCounted(lines)) : undefined;
  return progress && { ...progress, cancels: saleCancels(lines, now) };
}

const tierDiscount = (tier: Pick<OrderTier, "kind" | "value">, counted: number) =>
  tier.kind === "amount" ? Math.min(tier.value, counted) : tier.kind === "percent" ? Math.round((counted * tier.value) / 100) : 0;

/** The basket tier's order discount on the private sale (stage C2; captain_catalog's order_offers), before the sale is
 *  sent: the server counts the same lines at the same console prices. With a basket gift picked, only the gift's tier
 *  applies; otherwise the reached tier with the largest discount. A private sale has no delivery, so a free delivery
 *  gives nothing here. The total and what he owes both drop by the discount; his profit stays. */
export function saleOrderOffer(lines: readonly { product: CatalogProduct; qty: number }[], tiers: readonly OrderTier[], giftTier: string | null = null, now = Date.now()) {
  if (!lines.length) return null;
  // With a gift picked no line keeps an offer, so every line counts at its regular price.
  const counted = giftTier ? saleGiftCounted(lines) : saleCounted(lines, now);
  let best: { tier: OrderTier; discount: number } | null = null;
  for (const tier of tiers) {
    if (tier.min_total > counted || (giftTier && tier.id !== giftTier)) continue;
    const discount = tierDiscount(tier, counted);
    if (discount > 0 && (!best || discount > best.discount || (discount === best.discount && tier.min_total > best.tier.min_total))) best = { tier, discount };
  }
  return best;
}

/** The next tier that would take more off the private sale, with what its lines still miss (null with a gift picked). */
export function saleOrderNext(lines: readonly { product: CatalogProduct; qty: number }[], tiers: readonly OrderTier[], giftTier: string | null = null, now = Date.now()): OrderOfferNext | null {
  if (!lines.length || giftTier) return null;
  const counted = saleCounted(lines, now);
  const current = saleOrderOffer(lines, tiers, null, now)?.discount ?? 0;
  const next = tiers.find((tier) => tier.min_total > counted && tierDiscount(tier, tier.min_total) > current);
  return next ? { id: next.id, title: next.title, min_total: next.min_total, missing: Math.round((next.min_total - counted) * 100) / 100, kind: next.kind, value: next.value,
    free_delivery: false } : null;
}

/** The basket tier on an order (stage C2) in one line for the card and the details: «عرض الإدارة «خصم 400»: خصم 50 ل.س +
 *  توصيل مجاني (7 ل.س)», or null without one. */
export function orderOfferLine(o: Pick<Order, "discount" | "delivery_discount" | "offer">, currency: string) {
  const t = readOrderOffer(o);
  if (!t.offer || t.discount + t.delivery_discount <= 0) return null;
  const parts = [t.discount > 0 ? `خصم ${money(t.discount, currency)}` : "", t.delivery_discount > 0 ? `توصيل مجاني (${money(t.delivery_discount, currency)})` : ""];
  return `عرض الإدارة «${t.offer.title}»: ${parts.filter(Boolean).join(" + ")}`;
}

/** Who bears the tier, for the delivery and the receipt: his wage stays the delivery fee, paid by the company. */
export function orderOfferWage(o: Pick<Order, "discount" | "delivery_discount" | "offer" | "delivery_fee">, currency: string) {
  const t = readOrderOffer(o);
  if (!t.offer) return null;
  if (t.delivery_discount > 0) return `التوصيل مجاني للزبون بعرض الإدارة، وأجرتك ${money(o.delivery_fee, currency)} تدفعها الإدارة: تُخصم من المستحق عليك.`;
  return t.discount > 0 ? "الخصم على حساب الإدارة: تحصّل المبلغ بعد الخصم، ويُخصم من المستحق عليك، وأجرتك كما هي." : null;
}

// ---- The owner's new offers (8 December 2026; server 20261208110000 and 20261208120000) ---------------------------------
// An order's lines: the half-price offer's full-price pieces (role «paid») and reduced pieces (role «half»), and a
// bundle's lines (role «combo»). An edit names the full-price pieces only; the server keeps the reduced piece and a
// bundle's line beside its product with them (followItems, shown read-only).

/** A reduced piece's or a bundle line's tag («نصف السعر», «باقة»), or undefined. */
export const itemDeal = (item: Pick<Item, "offer">) => dealLineTag(item.offer);
/** The lines that follow their product in an edit: the reduced pieces and a bundle's lines beside a line sold apart. */
export const followItems = (order: Pick<Order, "order_items">) => followingLines(order.order_items.filter((i) => !isFreeItem(i)));

/** The product's free delivery while it runs (for any customer order with it, private sales included). */
export const productDelivery = (p: Pick<CatalogProduct, "delivery_offer">, now = Date.now()) => readDeliveryOffer(p.delivery_offer, now);
/** A clearance discount with its pieces left and the governorates where it is found; undefined for any other. */
export function productClearance(p: Pick<CatalogProduct, "offer">) {
  const style = readOfferStyle(p.offer);
  return style.style === "clearance" && style.remaining != null ? { ...style, remaining: style.remaining } : undefined;
}
