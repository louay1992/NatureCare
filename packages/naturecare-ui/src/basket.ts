// Basket-value gifts (docs/offers-basket.ar.md, phase 6; server 20261207060000). Each tier is an offer of kind
// «basket»: once the lines without an offer reach `min_total` at the console prices, the order takes `get_qty` pieces of
// the gift product free. The highest tier reached applies; one gift per order. The catalogues send the live tiers
// (`basket_offers`, lowest first); every quote of a channel sends `basket` ({counted_total, reached, next with missing})
// while a tier is live; an order's counted lines carry role «basket» and the gift its own line (role «free», kind
// «basket», no for_product). The amounts are the console prices, as the server returns them: the apps never work them
// out from their own prices (a marketer's price carries her supervisor's margin, which differs by product).
// Pure rules, tested in apps/marketer/tests/basket.test.ts and apps/captain/tests/basket.test.ts.

/** A live tier, as the catalogues send it. `remaining`: gift pieces left of the whole tier (null: no limit). */
export type BasketTier = {
  id: string; title: string; description: string; min_total: number; get_qty: number;
  gift_product_id: string; gift_name: string; gift_image: string | null;
  starts_at?: string; ends_at: string | null; remaining: number | null;
};

/** A tier as a quote names it (no picture, no limit left). */
export type BasketStep = { id: string; title: string; min_total: number; get_qty: number; gift_product_id: string; gift_name: string };

/** Where a basket stands on a quote: the console value of its counted lines, the tier reached (or null) and the next
 *  tier with what it still misses (or null at the highest). */
export type BasketProgress = { counted_total: number; reached: BasketStep | null; next: (BasketStep & { missing: number }) | null };

/** Who the words speak to: the marketer (a woman, about her customer) or the captain (a man, about his customer). */
export type BasketVoice = "her" | "him";

const num = (value: unknown) => (typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN);
const amount = (value: unknown) => { const n = num(value); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; };
const count = (value: unknown) => { const n = num(value); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const instant = (value: unknown) => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null);

function readStep(raw: unknown): BasketStep | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const min = amount(o.min_total), get = count(o.get_qty);
  if (!text(o.id) || min == null || !(min > 0) || !get || !text(o.gift_name) || !text(o.gift_product_id)) return null;
  return { id: text(o.id), title: text(o.title) || "هدية السلة", min_total: min, get_qty: get, gift_product_id: text(o.gift_product_id), gift_name: text(o.gift_name) };
}

// ---- Reading what the server sent ----------------------------------------------------------------------------------------
/** The catalogue's live tiers, lowest first (an older server sends none): a tier ended on the phone's clock or spent is
 *  left out (the next quote is the server's word on it). */
export function readBasketTiers(raw: unknown, now = Date.now()): BasketTier[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const step = readStep(entry);
    if (!step) return [];
    const o = entry as Record<string, unknown>;
    const ends = instant(o.ends_at), remaining = num(o.remaining);
    const left = Number.isSafeInteger(remaining) && remaining >= 0 ? remaining : null;
    if ((ends && Date.parse(ends) <= now) || left === 0) return [];
    return [{ ...step, description: text(o.description), gift_image: text(o.gift_image) || null,
      ...(instant(o.starts_at) ? { starts_at: instant(o.starts_at)! } : {}), ends_at: ends, remaining: left }];
  }).sort((a, b) => a.min_total - b.min_total);
}

/** A quote's `basket`, or undefined when no tier is live (or an edit's quote, which skips it). */
export function readBasket(raw: unknown): BasketProgress | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const counted = amount(o.counted_total);
  if (counted == null) return undefined;
  const reached = readStep(o.reached);
  const nextStep = readStep(o.next);
  const missing = amount((o.next as Record<string, unknown> | null)?.missing);
  const next = nextStep && missing != null && missing > 0 ? { ...nextStep, missing } : null;
  if (!reached && !next) return undefined;
  return { counted_total: counted, reached, next };
}

/** Where a basket worth `counted` (console prices of its lines without an offer) stands among the tiers: the server's
 *  basket_progress, for the one sale with no quote before it is sent (the captain's private sale, whose catalogue
 *  prices are the console prices the server counts). The answer after the sale is the server's word. */
export function basketProgressFor(tiers: readonly BasketTier[], counted: number): BasketProgress | undefined {
  if (!tiers.length || !Number.isFinite(counted)) return undefined;
  const total = Math.max(0, Math.round(counted * 100) / 100);
  const step = (t: BasketTier): BasketStep => ({ id: t.id, title: t.title, min_total: t.min_total, get_qty: t.get_qty, gift_product_id: t.gift_product_id, gift_name: t.gift_name });
  const reached = [...tiers].reverse().find((t) => t.min_total <= total);
  const next = tiers.find((t) => t.min_total > total);
  return { counted_total: total, reached: reached ? step(reached) : null,
    next: next ? { ...step(next), missing: Math.round((next.min_total - total) * 100) / 100 } : null };
}

// ---- The bar -------------------------------------------------------------------------------------------------------------
/** How full the bar is, 0–1: the counted value toward the next tier, full once the highest is reached. */
export function basketShare(progress: Pick<BasketProgress, "counted_total" | "next">) {
  if (!progress.next) return 1;
  const share = progress.counted_total / progress.next.min_total;
  return Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : 0;
}

// Arabic numbers agree with the noun: 1 and 2 the noun alone and the dual, 3 to 10 the plural, 11 and above the singular.
function pieces(k: number) { return k === 2 ? "قطعتان" : k <= 10 ? `${k} قطع` : `${k} قطعة`; }
/** The gift in words: «زيت الأرغان», «قطعتان من زيت الأرغان». */
export function basketGift(step: Pick<BasketStep, "get_qty" | "gift_name">) {
  return step.get_qty > 1 ? `${pieces(step.get_qty)} من ${step.gift_name}` : step.gift_name;
}

/** The bar's line toward the next tier: «بقي 150,000 ل.س لتحصلي على هدية: زيت الأرغان». */
export function basketMissingText(next: Pick<BasketStep, "get_qty" | "gift_name"> & { missing: number }, money: (n: number) => string, voice: BasketVoice = "her") {
  return voice === "her" ? `بقي ${money(next.missing)} لتحصلي على هدية: ${basketGift(next)}` : `بقي ${money(next.missing)} ليحصل الزبون على هدية: ${basketGift(next)}`;
}

/** The tier reached: «بلغتِ هدية السلة: زيت الأرغان» / «بلغ الطلب هدية السلة: زيت الأرغان». */
export function basketReachedText(reached: Pick<BasketStep, "get_qty" | "gift_name">, voice: BasketVoice = "her") {
  return voice === "her" ? `بلغتِ هدية السلة: ${basketGift(reached)}` : `بلغ الطلب هدية السلة: ${basketGift(reached)}`;
}

/** The bar's main line: toward the next tier, or the tier reached at the highest. With a tier reached and a higher one
 *  ahead, the next one leads («لهدية أكبر»), and the gift already in the order is its own line below. */
export function basketHeadline(progress: BasketProgress, money: (n: number) => string, voice: BasketVoice = "her") {
  const { next, reached } = progress;
  if (!next) return reached ? basketReachedText(reached, voice) : "";
  if (!reached) return basketMissingText(next, money, voice);
  return voice === "her" ? `بقي ${money(next.missing)} لهدية أكبر: ${basketGift(next)}` : `بقي ${money(next.missing)} ليحصل الزبون على هدية أكبر: ${basketGift(next)}`;
}

/** Under the bar: «350,000 من 500,000 ل.س بأسعار اللوحة». */
export function basketCountedText(progress: Pick<BasketProgress, "counted_total" | "next" | "reached">, money: (n: number) => string) {
  const target = progress.next?.min_total ?? progress.reached?.min_total;
  if (target == null) return "";
  return `${money(progress.counted_total)} من ${money(target)} بأسعار اللوحة`;
}

/** Why some lines are not in the count (the owner's rule: a basket gift combines with no other offer). */
export const basketNote = "منتجات العروض لا تُحسب في الحد.";

/** The cart's word on a tier before any quote: «زيت الأرغان هدية عند بلوغ المنتجات 500,000 ل.س بأسعار اللوحة». */
export function basketTierText(tier: Pick<BasketTier, "min_total" | "get_qty" | "gift_name">, money: (n: number) => string) {
  return `${basketGift(tier)} هدية عند بلوغ المنتجات ${money(tier.min_total)} بأسعار اللوحة`;
}

/** The gift's picture, from the catalogue's tier of the same id (or the same gift): the quote sends none. */
export function basketGiftImage(tiers: readonly Pick<BasketTier, "id" | "gift_product_id" | "gift_image">[], step: Pick<BasketStep, "id" | "gift_product_id"> | null | undefined) {
  if (!step) return null;
  return (tiers.find((t) => t.id === step.id) ?? tiers.find((t) => t.gift_product_id === step.gift_product_id))?.gift_image ?? null;
}

/** What a screen reader hears for the bar. */
export function basketSpoken(progress: BasketProgress, money: (n: number) => string, voice: BasketVoice = "her") {
  return [basketHeadline(progress, money, voice), basketCountedText(progress, money), basketNote].filter(Boolean).join("، ");
}

/** Under a basket gift in «تعديل المنتجات»: the server keeps it while its counted lines stay at the tier's value, and an
 *  added product takes no gift and is not counted. */
export function basketEditNote(minTotal: number | undefined, money: (n: number) => string, voice: BasketVoice = "her") {
  const at = minTotal != null && Number.isFinite(minTotal) ? ` (${money(minTotal)} بأسعار اللوحة)` : "";
  return voice === "her"
    ? `تبقى هدية السلة ما بقيت قيمة منتجاتها المحسوبة عند حدها${at}؛ لإزالة الهدية أزيلي منتجاتها كلها. المنتج المضاف بالتعديل لا يدخل في الحد.`
    : `تبقى هدية السلة ما بقيت قيمة منتجاتها المحسوبة عند حدها${at}؛ لإزالة الهدية أزل منتجاتها كلها. المنتج المضاف بالتعديل لا يدخل في الحد.`;
}
