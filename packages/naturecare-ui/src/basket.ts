// Basket-value gifts (docs/offers-basket.ar.md, phase 6; server 20261207060000, 20261207130000). Each tier is an offer
// of kind «basket» with one gift or several: once the lines without an offer reach `min_total` at the console prices,
// the order may take `get_qty` pieces of one of its gifts free. Since 7 December 2026 (owner) the gift is her choice:
// the order offers the gifts of every tier it reaches («قيمة السلة مؤهلة للحصول على هدية مجانية مميزة»), each from the
// highest tier that lists it, and only the gift she picks joins it (an item {"basket_gift": product} sent with the
// others, withBasketGift); without a pick there is no gift. One gift per order. The catalogues send the live tiers
// (`basket_offers`, lowest first, each with its `gifts`); every quote of a channel sends `basket` ({counted_total,
// reached, next with missing, gifts, chosen, dropped}) while a tier is live; an order's counted lines carry role
// «basket» and the gift its own line (role «free», kind «basket», no for_product). The amounts are the console prices, as the server returns them: the apps never work them
// out from their own prices (a marketer's price carries her supervisor's margin, which differs by product).
// Since 8 December 2026 (owner, 20261208130000) the gift is for orders without offers: a quote on an order with any
// other offer sends `blocked` (the offers that keep the gift away) and offers nothing, and a pick on it is dropped.
// Pure rules, tested in apps/marketer/tests/basket.test.ts and apps/captain/tests/basket.test.ts.

/** One gift of a tier, on sale. */
export type BasketGift = { product_id: string; name: string; image: string | null };

/** A live tier, as the catalogues send it: its first gift (gift_product_id, gift_name, gift_image) and all of them, in the
 *  administration's order. `remaining`: gift pieces left of the whole tier (null: no limit). */
export type BasketTier = {
  id: string; title: string; description: string; min_total: number; get_qty: number;
  gift_product_id: string; gift_name: string; gift_image: string | null; gifts: BasketGift[];
  starts_at?: string; ends_at: string | null; remaining: number | null;
};

/** A tier as a quote names it (no picture, no limit left). */
export type BasketStep = { id: string; title: string; min_total: number; get_qty: number; gift_product_id: string; gift_name: string };

/** A gift the basket may pick: the gift with the tier that offers it (the highest reached tier that lists it). */
export type BasketChoice = { tier_id: string; title: string; min_total: number; get_qty: number; product_id: string; name: string; image: string | null };

/** Where a basket stands on a quote: the console value of its counted lines, the tier reached (or null), the next tier
 *  with what it still misses (or null at the highest), the gifts it may pick (highest tier first), the gift picked
 *  (product id, or null) and whether a pick was dropped (no reached tier offers it any more). */
export type BasketProgress = {
  counted_total: number; reached: BasketStep | null; next: (BasketStep & { missing: number }) | null;
  gifts: BasketChoice[]; chosen: string | null; dropped: boolean;
  /** The offers in this order that keep the gift away (20261208130000: the gift is for orders without offers, owner
   *  8 December 2026). While any is listed the order is offered no gift: no tier reached or ahead, no gifts, no pick. */
  blocked: { id: string; title: string }[];
};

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

function readGift(raw: unknown): BasketGift | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  return text(o.product_id) && text(o.name) ? { product_id: text(o.product_id), name: text(o.name), image: text(o.image) || null } : null;
}

function readChoice(raw: unknown): BasketChoice | null {
  const gift = readGift(raw);
  if (!gift) return null;
  const o = raw as Record<string, unknown>;
  const min = amount(o.min_total), get = count(o.get_qty);
  if (!text(o.tier_id) || min == null || !(min > 0) || !get) return null;
  return { tier_id: text(o.tier_id), title: text(o.title) || "هدية السلة", min_total: min, get_qty: get, ...gift };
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
    const image = text(o.gift_image) || null;
    // An older server sends the single gift only.
    const listed = Array.isArray(o.gifts) ? o.gifts.map(readGift).filter((g): g is BasketGift => !!g) : [];
    const gifts = listed.length ? listed : [{ product_id: step.gift_product_id, name: step.gift_name, image }];
    return [{ ...step, description: text(o.description), gift_image: image, gifts,
      ...(instant(o.starts_at) ? { starts_at: instant(o.starts_at)! } : {}), ends_at: ends, remaining: left }];
  }).sort((a, b) => a.min_total - b.min_total);
}

/** A quote's `basket`, or undefined when no tier is live (or an edit's quote, which skips it). An order with offers comes
 *  back with the offers that keep the gift away (`blocked`) and nothing else to offer. */
export function readBasket(raw: unknown): BasketProgress | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const counted = amount(o.counted_total);
  if (counted == null) return undefined;
  const blocked = Array.isArray(o.blocked) ? o.blocked.flatMap((c) => {
    const x = c && typeof c === "object" ? c as Record<string, unknown> : {};
    return text(x.id) && text(x.title) ? [{ id: text(x.id), title: text(x.title) }] : [];
  }) : [];
  if (blocked.length) return { counted_total: counted, reached: null, next: null, gifts: [], chosen: null, dropped: o.dropped === true, blocked };
  const reached = readStep(o.reached);
  const nextStep = readStep(o.next);
  const missing = amount((o.next as Record<string, unknown> | null)?.missing);
  const next = nextStep && missing != null && missing > 0 ? { ...nextStep, missing } : null;
  if (!reached && !next) return undefined;
  const gifts = reached && Array.isArray(o.gifts) ? o.gifts.map(readChoice).filter((g): g is BasketChoice => !!g) : [];
  return { counted_total: counted, reached, next, gifts, chosen: text(o.chosen) || null, dropped: o.dropped === true, blocked: [] };
}

/** The gifts a basket worth `counted` may pick, as the server's basket_progress lists them: those of every tier it
 *  reaches, each from the highest tier that lists it, the highest tier first. */
export function basketChoices(tiers: readonly BasketTier[], counted: number): BasketChoice[] {
  const seen = new Set<string>();
  return [...tiers].filter((t) => t.min_total <= counted).sort((a, b) => b.min_total - a.min_total).flatMap((t) =>
    t.gifts.flatMap((g) => {
      if (seen.has(g.product_id)) return [];
      seen.add(g.product_id);
      return [{ tier_id: t.id, title: t.title, min_total: t.min_total, get_qty: t.get_qty, ...g }];
    }));
}

/** The items as every channel sends them: the gift she picked joins as an item {"basket_gift": product id}. */
export function withBasketGift<T>(items: readonly T[], gift?: string | null): (T | { basket_gift: string })[] {
  return gift ? [...items, { basket_gift: gift }] : [...items];
}

/** Why a quote dropped the gift picked: the order now holds other offers, or no reached tier offers it any more. */
export function basketDroppedText(progress: Pick<BasketProgress, "blocked"> | null | undefined, voice: BasketVoice = "her") {
  const copy = basketOfferCopy(voice);
  return progress?.blocked.length ? copy.droppedByOffers : copy.dropped;
}

/** The gift picked on a quote, as a choice (its tier and picture), or null. */
export function basketChosen(progress: Pick<BasketProgress, "gifts" | "chosen"> | null | undefined) {
  return progress?.chosen ? progress.gifts.find((g) => g.product_id === progress.chosen) ?? null : null;
}

/** Where a basket worth `counted` (console prices of its lines) stands among the tiers: the server's basket_progress, for
 *  the one sale with no quote before it is sent (the captain's private sale, whose catalogue prices are the console
 *  prices the server counts). `blocked`: the offers in the cart, which keep the gift away. The answer after the sale is
 *  the server's word. */
export function basketProgressFor(tiers: readonly BasketTier[], counted: number, blocked: readonly { id: string; title: string }[] = []): BasketProgress | undefined {
  if (!tiers.length || !Number.isFinite(counted)) return undefined;
  const total = Math.max(0, Math.round(counted * 100) / 100);
  if (blocked.length) return { counted_total: total, reached: null, next: null, gifts: [], chosen: null, dropped: false, blocked: [...blocked] };
  const step = (t: BasketTier): BasketStep => ({ id: t.id, title: t.title, min_total: t.min_total, get_qty: t.get_qty, gift_product_id: t.gift_product_id, gift_name: t.gift_name });
  const reached = [...tiers].reverse().find((t) => t.min_total <= total);
  const next = tiers.find((t) => t.min_total > total);
  return { counted_total: total, reached: reached ? step(reached) : null,
    next: next ? { ...step(next), missing: Math.round((next.min_total - total) * 100) / 100 } : null,
    gifts: basketChoices(tiers, total), chosen: null, dropped: false, blocked: [] };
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
function giftsWord(n: number) { return n === 2 ? "هديتين" : n <= 10 ? `${n} هدايا` : `${n} هدية`; }
/** The gift in words: «زيت الأرغان», «قطعتان من زيت الأرغان». */
export function basketGift(step: Pick<BasketStep, "get_qty" | "gift_name">) {
  return step.get_qty > 1 ? `${pieces(step.get_qty)} من ${step.gift_name}` : step.gift_name;
}

/** A tier's gifts in words: its gift when it has one, else the choice: «هدية تُختار من 3 هدايا», «قطعتان من هدية تُختار من هديتين». */
export function basketGiftsText(tier: Pick<BasketTier, "get_qty" | "gift_name" | "gifts">) {
  if (tier.gifts.length <= 1) return basketGift(tier);
  const one = `هدية تُختار من ${giftsWord(tier.gifts.length)}`;
  return tier.get_qty > 1 ? `${pieces(tier.get_qty)} من ${one}` : one;
}

/** The owner's words for a basket that can still reach a gift: «بقي 100,000 ل.س للحصول على هدية مجانية مميزة». The same
 *  for her and for the captain (it names no one). */
export function basketMissingText(next: { missing: number }, money: (n: number) => string, _voice: BasketVoice = "her") {
  return `بقي ${money(next.missing)} للحصول على هدية مجانية مميزة`;
}

/** The owner's words for a basket that reached a tier: «قيمة السلة مؤهلة للحصول على هدية مجانية مميزة». */
export const basketEligibleText = "قيمة السلة مؤهلة للحصول على هدية مجانية مميزة";
/** The tier reached, as the bar says it (the gift is her choice: the bar names no gift). */
export function basketReachedText(_reached?: unknown, _voice: BasketVoice = "her") {
  return basketEligibleText;
}

/** The bar's main line: toward the first tier, or eligible; with a tier reached and a higher one ahead, what reaches it
 *  («بقي 180,000 ل.س لهدية مجانية أكبر»). */
export function basketHeadline(progress: Pick<BasketProgress, "next" | "reached">, money: (n: number) => string, voice: BasketVoice = "her") {
  const { next, reached } = progress;
  if (!next) return reached ? basketReachedText(reached, voice) : "";
  if (!reached) return basketMissingText(next, money, voice);
  return `بقي ${money(next.missing)} لهدية مجانية أكبر`;
}

/** Before she confirms an order with no free piece: what still reaches the first gift (null once a tier is reached: the
 *  suggestion card speaks then, or when the order already holds a free piece). */
export function basketNudge(progress: BasketProgress | null | undefined, hasFree: boolean) {
  return !hasFree && progress && !progress.reached && progress.next ? progress.next : null;
}

/** The suggestion and the gift list in the order's review (and the captain's sale). */
export function basketOfferCopy(voice: BasketVoice = "her") {
  const her = voice === "her";
  return {
    title: basketEligibleText,
    add: her ? "أضيفي هدية" : "أضف هدية",
    addHint: "يفتح قائمة الهدايا المؤهلة",
    change: "تغيير الهدية",
    remove: "إزالة الهدية",
    removeHint: "لا يتغير سعر الطلب",
    pickerTitle: her ? "اختاري هدية" : "اختر هدية",
    pickerNote: "هدية واحدة للطلب، تُضاف بقيمة 0 ولا تغيّر سعره.",
    picked: "مضافة",
    dropped: her ? "لم تعد الهدية المختارة ضمن هدايا هذه السلة، فأُزيلت. اختاري هدية أخرى." : "لم تعد الهدية المختارة ضمن هدايا هذه السلة، فأُزيلت. اختر هدية أخرى.",
    /** A pick dropped because the order now holds another offer (20261208130000). */
    droppedByOffers: "أُزيلت هدية السلة: لا تُجمع مع العروض التي في هذا الطلب.",
  };
}

/** Under the suggestion's title: what she picks from, or the gift picked. */
export function basketOfferLine(gifts: readonly Pick<BasketChoice, "name" | "get_qty">[], chosen: Pick<BasketChoice, "name" | "get_qty"> | null, zero: string, voice: BasketVoice = "her") {
  if (chosen) return `هديتك: ${basketGift({ get_qty: chosen.get_qty, gift_name: chosen.name })} بقيمة ${zero}`;
  if (gifts.length === 1) return `${basketGift({ get_qty: gifts[0].get_qty, gift_name: gifts[0].name })} بقيمة ${zero}`;
  return voice === "her" ? `اختاري هدية من ${giftsWord(gifts.length)}، بقيمة ${zero}` : `اختر هدية من ${giftsWord(gifts.length)}، بقيمة ${zero}`;
}

/** Which prices a threshold counts: the board's in customer orders and the captain's sale, the buyer's own in the balance
 *  purchase (20261207140000: a marketer's supervisor price, the administration's price for the others). */
export type BasketBasis = "board" | "buyer";
export const basketPriceWord = (basis: BasketBasis = "board") => (basis === "buyer" ? "بسعر شرائك" : "بأسعار اللوحة");

/** Under the bar: «350,000 من 500,000 ل.س بأسعار اللوحة». */
export function basketCountedText(progress: Pick<BasketProgress, "counted_total" | "next" | "reached">, money: (n: number) => string, basis: BasketBasis = "board") {
  const target = progress.next?.min_total ?? progress.reached?.min_total;
  if (target == null) return "";
  return `${money(progress.counted_total)} من ${money(target)} ${basketPriceWord(basis)}`;
}

/** The owner's rule (8 December 2026, 20261208130000): the basket gift never combines with another offer, so it is
 *  offered only to orders without offers. */
export const basketNote = "هدية السلة لا تُجمع مع العروض: تظهر للسلة التي ليس فيها منتج عليه عرض.";

/** Instead of the gift, on an order with offers: the offers that keep it away. The same for her and for the captain. */
export function basketBlockedText(blocked: readonly { title: string }[]) {
  if (!blocked.length) return "";
  const names = blocked.length === 1 ? `«${blocked[0].title}»`
    : `${blocked.slice(0, -1).map((b) => `«${b.title}»`).join("، ")} و«${blocked[blocked.length - 1].title}»`;
  return `هدية السلة لا تُجمع مع أي عرض آخر، وفي هذا الطلب ${blocked.length === 1 ? "عرض" : "عروض"} ${names}.`;
}
/** The blocked card's title. */
export const basketBlockedTitle = "لا هدية سلة مع العروض";

/** The cart's word on a tier before any quote: «زيت الأرغان هدية عند بلوغ المنتجات 500,000 ل.س بأسعار اللوحة». */
export function basketTierText(tier: Pick<BasketTier, "min_total" | "get_qty" | "gift_name"> & { gifts?: BasketGift[] }, money: (n: number) => string, basis: BasketBasis = "board") {
  const at = `عند بلوغ المنتجات ${money(tier.min_total)} ${basketPriceWord(basis)}`;
  return (tier.gifts?.length ?? 0) > 1 ? `${basketGiftsText({ ...tier, gifts: tier.gifts! })} ${at}` : `${basketGift(tier)} هدية ${at}`;
}

/** The gift's picture, from the catalogue's tiers: the gift itself in any tier's list, else (an older catalogue) the tier
 *  of the same id or the same first gift. The quote sends none. */
export function basketGiftImage(tiers: readonly (Pick<BasketTier, "id" | "gift_product_id" | "gift_image"> & { gifts?: readonly BasketGift[] })[], step: Pick<BasketStep, "id" | "gift_product_id"> | null | undefined) {
  if (!step) return null;
  for (const t of tiers) {
    const gift = t.gifts?.find((g) => g.product_id === step.gift_product_id);
    if (gift) return gift.image;
  }
  return (tiers.find((t) => t.id === step.id) ?? tiers.find((t) => t.gift_product_id === step.gift_product_id))?.gift_image ?? null;
}

/** What a screen reader hears for the bar. */
export function basketSpoken(progress: BasketProgress, money: (n: number) => string, voice: BasketVoice = "her", basis: BasketBasis = "board") {
  return [basketHeadline(progress, money, voice), basketCountedText(progress, money, basis), basketNote].filter(Boolean).join("، ");
}

/** Under a basket gift in «تعديل المنتجات»: the server keeps it while its counted lines stay at the tier's value, and an
 *  added product takes no gift and is not counted. */
export function basketEditNote(minTotal: number | undefined, money: (n: number) => string, voice: BasketVoice = "her") {
  const at = minTotal != null && Number.isFinite(minTotal) ? ` (${money(minTotal)} بأسعار اللوحة)` : "";
  return voice === "her"
    ? `تبقى هدية السلة ما بقيت قيمة منتجاتها المحسوبة عند حدها${at}؛ لإزالة الهدية أزيلي منتجاتها كلها. المنتج المضاف بالتعديل لا يدخل في الحد.`
    : `تبقى هدية السلة ما بقيت قيمة منتجاتها المحسوبة عند حدها${at}؛ لإزالة الهدية أزل منتجاتها كلها. المنتج المضاف بالتعديل لا يدخل في الحد.`;
}
