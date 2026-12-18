// Time-limited discounts (docs/offers-variants-plan.ar.md, phase 2; server: docs/offers-engine.ar.md). The server prices
// every offer and is the only one that applies it; both apps read what it sends and say it the same way: the discount
// («−20%», «خصم 10,000»), how long it lasts, how many pieces are left, how many one order may take, what the customer
// saved, and the offers that ended between two quotes. Pure rules, tested in apps/marketer/tests/offers.test.ts.

export type DiscountType = "percent" | "amount";
export type OfferDiscount = { discount_type: DiscountType; discount_value: number };

/** The offer as the catalogues send it (commerce_catalog, personal_order_context, captain_catalog): never a price of
 *  the administration. `ends_at` null: until the administration stops it. `remaining` null: no limit on the whole offer. */
export type PublicOffer = OfferDiscount & {
  id: string; kind: string; title: string; description: string; starts_at?: string; ends_at: string | null;
  max_per_order: number | null; remaining: number | null;
};

/** What a sold or quoted line keeps of its offer (order_items.offer through the app's own reads, and the quotes). The
 *  regular unit price is the line's price without the offer (her profit included on a marketer line). */
export type LineOffer = OfferDiscount & {
  id: string; kind: string; role?: string; title: string; ends_at: string | null;
  regular_unit_price?: number; regular_price?: number; regular_admin_price?: number; admin_price?: number;
};

const LRI = "⁦", PDI = "⁩";
const num = (value: unknown) => (typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN);
const whole = (value: unknown) => { const n = num(value); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const instant = (value: unknown) => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null);

/** Grouped Latin digits, as both apps print money («1,250,000.5»). */
export function grouped(value: number) {
  const fixed = Math.abs(value).toFixed(2).replace(/\.?0+$/, "");
  const [int, frac] = fixed.split(".");
  return (value < 0 ? "-" : "") + int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? "." + frac : "");
}

/** The tag's words: «−20%» (one left-to-right run, so the minus stays in front in an Arabic line) or «خصم 10,000». */
export function discountLabel(offer: OfferDiscount, { short = false }: { short?: boolean } = {}) {
  const value = num(offer.discount_value);
  if (offer.discount_type === "percent" && Number.isFinite(value)) return `${LRI}−${grouped(value)}%${PDI}`;
  // A narrow place (the pill under a compact row's thumbnail) takes the amount as a minus, like the percent.
  if (offer.discount_type === "amount" && Number.isFinite(value)) return short ? `${LRI}−${grouped(value)}${PDI}` : `خصم ${grouped(value)}`;
  return "عرض";
}
/** What a screen reader says for the tag. */
export function discountSpoken(offer: OfferDiscount) {
  const value = num(offer.discount_value);
  if (offer.discount_type === "percent" && Number.isFinite(value)) return `خصم ${grouped(value)} بالمئة`;
  if (offer.discount_type === "amount" && Number.isFinite(value)) return `خصم ${grouped(value)} ليرة`;
  return "عرض";
}

/** The catalogue's offer, or undefined when it is missing or not whole (an older server sends none). */
export function readOffer(raw: unknown): PublicOffer | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const value = num(o.discount_value);
  if (!text(o.id) || !text(o.title) || (o.discount_type !== "percent" && o.discount_type !== "amount") || !(value > 0)) return undefined;
  const remaining = num(o.remaining);
  return {
    id: text(o.id), kind: text(o.kind) || "discount", title: text(o.title), description: text(o.description),
    discount_type: o.discount_type, discount_value: value, ...(instant(o.starts_at) ? { starts_at: instant(o.starts_at)! } : {}),
    ends_at: instant(o.ends_at), max_per_order: whole(o.max_per_order), remaining: Number.isSafeInteger(remaining) && remaining >= 0 ? remaining : null,
  };
}

/** A line's offer, or undefined when the line was sold without one. */
export function readLineOffer(raw: unknown): LineOffer | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  // A half-price offer's lines (20261208120000) carry its percent too, but they are read by ./deals (dealLineTag): its
  // full-price pieces have no discount, and its reduced piece has its own tag.
  if (o.kind === "multibuy") return undefined;
  const value = num(o.discount_value);
  if (!text(o.id) || !text(o.title) || (o.discount_type !== "percent" && o.discount_type !== "amount") || !(value > 0)) return undefined;
  const money = (key: string) => { const n = num(o[key]); return Number.isFinite(n) && n >= 0 ? { [key]: n } : {}; };
  return {
    id: text(o.id), kind: text(o.kind) || "discount", ...(text(o.role) ? { role: text(o.role) } : {}), title: text(o.title),
    discount_type: o.discount_type, discount_value: value, ends_at: instant(o.ends_at),
    ...money("regular_unit_price"), ...money("regular_price"), ...money("regular_admin_price"), ...money("admin_price"),
  };
}

// ---- How long it lasts -------------------------------------------------------------------------------------------------
/** `short`: the words for a narrow card, beside a clock icon («5 س 20 د», «حتى الخميس»). */
export type Countdown = { text: string; short: string; spoken: string; kind: "hours" | "days" | "date" | "ended"; urgent: boolean };

const HOUR = 3_600_000, MINUTE = 60_000;
const weekdays = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const months = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const counted = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;
const dayNumber = (time: number) => { const d = new Date(time); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000); };

/** «ينتهي خلال 5 س 20 د» under 72 hours (urgent under 24), «حتى الخميس» within the coming six days, a date after that;
 *  null when the offer has no end (it runs until stopped). Counted on the phone's clock, in its own time zone. */
export function offerCountdown(endsAt: string | null | undefined, now: number): Countdown | null {
  const end = typeof endsAt === "string" ? Date.parse(endsAt) : Number.NaN;
  if (!Number.isFinite(end)) return null;
  const left = end - now;
  if (left <= 0) return { text: "انتهى العرض", short: "انتهى", spoken: "انتهى العرض", kind: "ended", urgent: true };
  if (left < 72 * HOUR) {
    const hours = Math.floor(left / HOUR), minutes = Math.floor((left % HOUR) / MINUTE);
    const short = hours === 0 && minutes === 0 ? "أقل من دقيقة" : [hours ? `${hours} س` : "", minutes ? `${minutes} د` : ""].filter(Boolean).join(" ");
    const spokenParts = [hours ? counted(hours, "ساعة", "ساعتين", "ساعات", "ساعة") : "", minutes ? counted(minutes, "دقيقة", "دقيقتين", "دقائق", "دقيقة") : ""].filter(Boolean);
    return { text: `ينتهي خلال ${short}`, short, spoken: `ينتهي العرض خلال ${spokenParts.length ? spokenParts.join(" و") : "أقل من دقيقة"}`, kind: "hours", urgent: left < 24 * HOUR };
  }
  const date = new Date(end);
  const days = dayNumber(end) - dayNumber(now);
  if (days >= 1 && days <= 6) {
    const day = weekdays[date.getDay()];
    return { text: `حتى ${day}`, short: `حتى ${day}`, spoken: `ينتهي العرض يوم ${day}`, kind: "days", urgent: false };
  }
  const year = date.getFullYear() !== new Date(now).getFullYear() ? ` ${date.getFullYear()}` : "";
  const day = `${date.getDate()} ${months[date.getMonth()]}${year}`;
  // A narrow card cannot hold a month's name: there it reads «حتى 17/1» (with the year only when it is not this one).
  const short = `حتى ${date.getDate()}/${date.getMonth() + 1}${year ? `/${date.getFullYear()}` : ""}`;
  return { text: `حتى ${day}`, short, spoken: `ينتهي العرض في ${day}`, kind: "date", urgent: false };
}

/** When to look again: just after the countdown's minute changes under 72 hours, else in a minute; null when it never
 *  changes (no end, or ended). Never sooner than a quarter of a second, never every second. */
export function countdownTick(endsAt: string | null | undefined, now: number): number | null {
  const end = typeof endsAt === "string" ? Date.parse(endsAt) : Number.NaN;
  if (!Number.isFinite(end) || end <= now) return null;
  const left = end - now;
  if (left >= 72 * HOUR) return MINUTE;
  return (left % MINUTE || MINUTE) + 250;
}

// ---- Pieces --------------------------------------------------------------------------------------------------------------
/** «بقي 7 قطع» when 20 pieces or fewer are left of the whole offer; nothing above, or without a limit. */
export function remainingHint(remaining: number | null | undefined): string | null {
  if (typeof remaining !== "number" || !Number.isSafeInteger(remaining) || remaining < 1 || remaining > 20) return null;
  if (remaining === 1) return "بقيت قطعة واحدة";
  if (remaining === 2) return "بقيت قطعتان";
  return remaining <= 10 ? `بقي ${remaining} قطع` : `بقي ${remaining} قطعة`;
}

/** «حتى 3 قطع في الطلب الواحد». */
export function perOrderLabel(n: number) {
  if (n === 1) return "قطعة واحدة في الطلب الواحد";
  if (n === 2) return "قطعتان في الطلب الواحد";
  return `حتى ${n} ${n <= 10 ? "قطع" : "قطعة"} في الطلب الواحد`;
}

/** The most one order may take: the product's own limit, the offer's per-order limit and the pieces left of the offer,
 *  whichever is smallest, and which of them it is (for the words under the stepper). */
export function offerQtyLimit(product: { max_order_qty?: number | null; offer?: { max_per_order?: number | null; remaining?: number | null } | null }) {
  let limit = { max: product.max_order_qty ?? 10000, by: "product" as "product" | "offer" | "remaining" };
  const perOrder = product.offer?.max_per_order, remaining = product.offer?.remaining;
  if (typeof perOrder === "number" && perOrder >= 1 && perOrder < limit.max) limit = { max: perOrder, by: "offer" };
  if (typeof remaining === "number" && remaining >= 1 && remaining < limit.max) limit = { max: remaining, by: "remaining" };
  return limit;
}

// ---- Money ---------------------------------------------------------------------------------------------------------------
const cents = (n: number) => Math.round(n * 100) / 100;

/** What the customer saves on a quote: Σ (regular unit price − offer unit price) × quantity over the offer lines. */
export function offerSavings(lines: readonly { qty: number; unit_price: number; offer?: { regular_unit_price?: number } | null }[]) {
  let total = 0;
  for (const line of lines) {
    const regular = num(line.offer?.regular_unit_price), unit = num(line.unit_price), qty = num(line.qty);
    if (Number.isFinite(regular) && Number.isFinite(unit) && Number.isFinite(qty) && regular > unit) total += (regular - unit) * qty;
  }
  return cents(total);
}

/** A saved profit kept for later orders may be above an offer's lower cap: the field starts at the cap, and says why. */
export function clampSavedProfit(saved: number | null | undefined, cap: number): { amount: number | null; clamped: boolean } {
  if (typeof saved !== "number" || !Number.isFinite(saved) || saved < 0) return { amount: null, clamped: false };
  return saved > cap ? { amount: cap, clamped: true } : { amount: saved, clamped: false };
}

// ---- Between two quotes --------------------------------------------------------------------------------------------------
type QuotedLine = { product_id?: string; name: string; offer?: { title?: string } | null };
export type EndedOffer = { product_id?: string; name: string; title: string };

/** The lines that had an offer in the previous quote and come back without one (the offer ended, was stopped or ran out
 *  between the two). Only products in both quotes count: a product taken out of the cart did not lose its offer. */
export function endedOffers(before: readonly QuotedLine[] | null | undefined, after: readonly QuotedLine[]): EndedOffer[] {
  if (!before) return [];
  const key = (line: QuotedLine) => line.product_id ?? line.name;
  const now = new Map(after.map((line) => [key(line), line]));
  const out: EndedOffer[] = [];
  for (const line of before) {
    const title = text(line.offer?.title);
    const next = now.get(key(line));
    if (title && next && !text(next.offer?.title)) out.push({ ...(line.product_id ? { product_id: line.product_id } : {}), name: line.name, title });
  }
  return out;
}

/** «انتهى عرض «عرض الشتاء»؛ عاد السعر العادي.», each offer named once. */
export function endedMessage(ended: readonly EndedOffer[]): string {
  const titles = [...new Set(ended.map((item) => item.title))].map((title) => `«${title}»`);
  if (!titles.length) return "";
  if (titles.length === 1) return `انتهى عرض ${titles[0]}؛ عاد السعر العادي.`;
  if (titles.length === 2) return `انتهى عرضا ${titles.join(" و")}؛ عادت الأسعار العادية.`;
  return `انتهت عروض ${titles.join(" و")}؛ عادت الأسعار العادية.`;
}

// ---- Colour --------------------------------------------------------------------------------------------------------------
function luminance(color: string): number | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color.trim());
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color.trim());
  let channels: number[] | null = null;
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split("").map((c) => c + c).join("") : hex[1].slice(0, 6);
    channels = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else if (rgb) channels = [rgb[1], rgb[2], rgb[3]].map(Number);
  if (!channels) return null;
  const [r, g, b] = channels.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** Of two inks, the one that reads better on `fill` (the themes' accents run from pale yellow to graphite). */
export function readableInk(fill: string, dark: string, light: string) {
  const f = luminance(fill), d = luminance(dark), l = luminance(light);
  if (f == null || d == null || l == null) return dark;
  return contrast(f, d) >= contrast(f, l) ? dark : light;
}
