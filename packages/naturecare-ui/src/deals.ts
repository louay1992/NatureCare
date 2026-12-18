// The owner's new offers (8 December 2026; server 20261208110000 and 20261208120000) as both apps read and say them. The
// server prices every one; the apps only read what it sends:
//   * the half-price piece: a product's `deal_offer` (kind «multibuy»): in every group of buy_qty + get_qty pieces,
//     get_qty sell reduced; the order's lines are the full-price pieces (role «paid») and the reduced ones (role «half»);
//   * the bundle: the catalogue's `combos`, each with its parts at the buyer's prices, the bundle price and the saving;
//     every whole set in an order sells at the bundle price (role «combo»);
//   * free delivery for a product: a product's `delivery_offer`; the quote's order offer then has scope «product»;
//   * the 24-hour offer: the catalogue's `daily_deals` ({live, next}), today's from Damascus midnight to the next;
//   * a clearance: a product offer of style «clearance» with the pieces left and the governorates where it is found;
//   * the basket gift, offered only to orders without offers: the quote's `basket.blocked` names the offers that keep it away.
// Pure rules, tested in apps/marketer/tests/deals.test.ts.

export type DealOffer = {
  id: string; title: string; description: string; buy_qty: number; get_qty: number; discount_value: number;
  ends_at: string | null; max_per_order: number | null; remaining: number | null;
  /** Reduced unit price before personal profit, supplied only for sales through a team. */
  team_price?: number;
};
export type DeliveryOffer = { id: string; title: string; ends_at: string | null };
export type ComboPart = { product_id: string; name: string; image: string | null; qty: number; price: number; regular_price: number };
export type Combo = {
  id: string; title: string; description: string; price: number; regular_price: number; saving: number;
  ends_at: string | null; remaining: number | null; parts: ComboPart[];
};
export type DailyLive = {
  id: string; title: string; description: string; product_id: string; name: string; image: string | null;
  discount_type: "percent" | "amount"; discount_value: number; ends_at: string; total_limit: number | null; remaining: number | null;
};
export type DailyNext = { id: string; title: string; product_id: string; name: string; image: string | null; starts_at: string };
export type DailyDeals = { live: DailyLive | null; next: DailyNext | null };
export type OfferStyle = { style: "regular" | "daily" | "clearance"; remaining: number | null; total_limit: number | null; provinces: string[] };
export type Voice = "her" | "him";

const LRI = "⁦", PDI = "⁩";
const num = (value: unknown) => (typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN);
const whole = (value: unknown) => { const n = num(value); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const left = (value: unknown) => { const n = num(value); return Number.isSafeInteger(n) && n >= 0 ? n : null; };
const amount = (value: unknown) => { const n = num(value); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; };
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const instant = (value: unknown) => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null);
const ended = (end: string | null, now: number) => end != null && Date.parse(end) <= now;
const record = (raw: unknown) => (raw && typeof raw === "object" ? raw as Record<string, unknown> : null);

// Arabic counts agree with the noun: 1 and 2 take the noun alone, 3 to 10 the plural, 11 and above the singular.
const piecesAcc = (k: number) => (k === 1 ? "قطعة" : k === 2 ? "قطعتين" : k <= 10 ? `${k} قطع` : `${k} قطعة`);
const piecesNom = (k: number) => (k === 1 ? "قطعة واحدة" : k === 2 ? "قطعتان" : k <= 10 ? `${k} قطع` : `${k} قطعة`);
const ordinals = ["", "الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة"];

// ---- The half-price piece ----------------------------------------------------------------------------------------------
/** The product's `deal_offer`, or undefined when it is missing, not whole or over (an older server sends none). */
export function readDealOffer(raw: unknown, now = Date.now()): DealOffer | undefined {
  const o = record(raw);
  if (!o || o.kind !== "multibuy") return undefined;
  const buy = whole(o.buy_qty), get = whole(o.get_qty), value = num(o.discount_value);
  if (!text(o.id) || !text(o.title) || !buy || !get || !(value >= 1 && value <= 90)) return undefined;
  const end = instant(o.ends_at);
  if (ended(end, now)) return undefined;
  const teamPrice = whole(o.team_price);
  return { id: text(o.id), title: text(o.title), description: text(o.description), buy_qty: buy, get_qty: get, discount_value: value,
    ends_at: end, max_per_order: whole(o.max_per_order), remaining: left(o.remaining),
    ...(teamPrice != null ? { team_price: teamPrice } : {}) };
}

/** «بنصف السعر» or «بخصم 30%». */
export const halfWords = (o: Pick<DealOffer, "discount_value">) => (o.discount_value === 50 ? "بنصف السعر" : `بخصم ${o.discount_value}%`);

/** The tag: «2+1 بنصف السعر» (the counts one left-to-right run). */
export const dealLabel = (o: DealOffer) => `${LRI}${o.buy_qty}+${o.get_qty}${PDI} ${halfWords(o)}`;

/** The terms in words: «اشترِ قطعتين وخذ الثالثة بنصف السعر», or for several reduced pieces «كل 5 قطع: 3 بسعرها وقطعتان …». */
export function dealTerms(o: DealOffer) {
  const at = o.buy_qty + 1;
  if (o.get_qty === 1 && at < ordinals.length) return `اشترِ ${piecesAcc(o.buy_qty)} وخذ ${ordinals[at]} ${halfWords(o)}`;
  const nom = (k: number) => (k === 1 ? "قطعة" : k === 2 ? "قطعتان" : String(k));
  return `كل ${piecesAcc(o.buy_qty + o.get_qty)}: ${nom(o.buy_qty)} بسعرها و${nom(o.get_qty)} ${halfWords(o)}`;
}

/** How many of `qty` pieces sell reduced: get_qty in every whole group, within the per-order limit and what is left. */
export function dealPieces(o: Pick<DealOffer, "buy_qty" | "get_qty" | "max_per_order" | "remaining">, qty: number) {
  const q = Math.max(0, Math.floor(qty));
  let n = Math.floor(q / (o.buy_qty + o.get_qty)) * o.get_qty;
  if (o.max_per_order != null) n = Math.min(n, o.max_per_order);
  if (o.remaining != null) n = Math.min(n, o.remaining);
  return n;
}

/** What more pieces would bring: the pieces missing to close the current group and the reduced pieces it adds (null on a
 *  whole group, an empty line, or when the offer's limits would add nothing). */
export function dealNext(o: DealOffer, qty: number): { missing: number; gain: number } | null {
  const q = Math.max(0, Math.floor(qty)), group = o.buy_qty + o.get_qty, rest = q % group;
  if (q === 0 || rest === 0) return null;
  const missing = group - rest, gain = dealPieces(o, q + missing) - dealPieces(o, q);
  return gain > 0 ? { missing, gain } : null;
}

/** Under the stepper: what the line already takes reduced, else what closes the group. */
export function dealHint(o: DealOffer, qty: number, voice: Voice = "her") {
  const next = dealNext(o, qty), now = dealPieces(o, qty);
  if (next) {
    const add = voice === "her" ? "أضيفي" : "أضف";
    const what = o.get_qty === 1 && o.buy_qty + 1 < ordinals.length ? ordinals[o.buy_qty + 1] : piecesAcc(next.gain);
    return `${add} ${next.missing === 1 ? "قطعة واحدة" : piecesAcc(next.missing)} لتأخذ ${what} ${halfWords(o)}`;
  }
  return now > 0 ? `${piecesNom(now)} ${halfWords(o)} في هذا الطلب` : "";
}

/** The line has reached the offer: its quantity closes a whole group (or more pieces would add nothing) and takes at
 *  least one reduced piece, exactly when dealHint says «… في هذا الطلب». The seller's nudge lights once when it turns true. */
export function dealReached(o: DealOffer, qty: number) {
  return dealNext(o, qty) == null && dealPieces(o, qty) > 0;
}

// ---- Lines -------------------------------------------------------------------------------------------------------------
/** A line's tag for the reduced piece («نصف السعر» or «−30%») and a bundle's line («باقة»); undefined otherwise. */
export function dealLineTag(raw: unknown): { label: string; spoken: string } | undefined {
  const o = record(raw);
  if (!o || !text(o.title)) return undefined;
  if (o.kind === "multibuy" && o.role === "half") {
    const value = num(o.discount_value);
    return { label: value === 50 ? "نصف السعر" : `${LRI}−${value}%${PDI}`, spoken: `قطعة ${value === 50 ? "بنصف السعر" : `بخصم ${value} بالمئة`} بعرض «${text(o.title)}»` };
  }
  if (o.kind === "combo" && o.role === "combo") return { label: "باقة", spoken: `من الباقة «${text(o.title)}»` };
  return undefined;
}

/** A reduced piece's or a bundle line's regular unit price (the server's `regular_unit_price`), to strike beside it. */
export function dealLineRegular(raw: unknown): number | undefined {
  if (!dealLineTag(raw)) return undefined;
  return amount(record(raw)!.regular_unit_price) ?? undefined;
}

const roleOf = (line: { offer?: unknown }) => text(record(line.offer)?.role);

/** The lines an edit names: never a free piece nor a reduced piece (the server keeps them with their product and shrinks
 *  them), and a bundle's line only when its product has no line sold apart (the server keeps the bundle with it). */
export function editableLines<T extends { product_id?: string | null; offer?: unknown }>(lines: readonly T[]): T[] {
  const apart = new Set(lines.filter((l) => !["free", "half", "combo"].includes(roleOf(l))).map((l) => l.product_id));
  return lines.filter((l) => {
    const role = roleOf(l);
    if (role === "free" || role === "half") return false;
    return role !== "combo" || !apart.has(l.product_id);
  });
}

/** The lines an edit shows without a stepper: the reduced pieces and a bundle's lines beside their product. */
export function followingLines<T extends { product_id?: string | null; offer?: unknown }>(lines: readonly T[]): T[] {
  const kept = new Set(editableLines(lines));
  return lines.filter((l) => !kept.has(l) && roleOf(l) !== "free");
}

// ---- Free delivery for a product -------------------------------------------------------------------------------------------
export function readDeliveryOffer(raw: unknown, now = Date.now()): DeliveryOffer | undefined {
  const o = record(raw);
  if (!o || !text(o.id) || !text(o.title)) return undefined;
  const end = instant(o.ends_at);
  return ended(end, now) ? undefined : { id: text(o.id), title: text(o.title), ends_at: end };
}
export const deliveryLabel = "توصيل مجاني";
export const deliveryNote = () => "توصيل مجاني لكل طلب زبون فيه هذا المنتج";

// ---- The bundle --------------------------------------------------------------------------------------------------------
function readPart(raw: unknown): ComboPart | null {
  const o = record(raw);
  if (!o) return null;
  const qty = whole(o.qty), price = amount(o.price), regular = amount(o.regular_price);
  return text(o.product_id) && text(o.name) && qty && price != null && regular != null
    ? { product_id: text(o.product_id), name: text(o.name), image: text(o.image) || null, qty, price, regular_price: regular } : null;
}

/** The catalogue's bundles on sale now, each whole (two products or more, a price below its parts). */
export function readCombos(raw: unknown, now = Date.now()): Combo[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const o = record(item);
    if (!o || !text(o.id) || !text(o.title) || !Array.isArray(o.parts)) return [];
    const parts = o.parts.map(readPart);
    const price = amount(o.price), regular = amount(o.regular_price), end = instant(o.ends_at), remaining = left(o.remaining);
    if (parts.length < 2 || parts.some((p) => !p) || price == null || regular == null || !(regular > price) || ended(end, now) || remaining === 0) return [];
    return [{ id: text(o.id), title: text(o.title), description: text(o.description), price, regular_price: regular,
      saving: Math.round((regular - price) * 100) / 100, ends_at: end, remaining, parts: parts as ComboPart[] }];
  });
}
export const comboSavingRate = (c: Pick<Combo, "saving" | "regular_price">) => Math.round((c.saving / c.regular_price) * 100);
/** «ماء الورد + زيت الأرغان ×2». */
export const comboPartsText = (c: Pick<Combo, "parts">) => c.parts.map((p) => (p.qty > 1 ? `${p.name} ×${p.qty}` : p.name)).join(" + ");
/** What `sets` bundles add to the cart. */
export const comboItems = (c: Pick<Combo, "parts">, sets = 1) => c.parts.map((p) => ({ product_id: p.product_id, qty: p.qty * sets }));
/** How many whole bundles the cart's quantities hold. */
export function comboSets(c: Pick<Combo, "parts">, items: readonly { product_id: string; qty: number }[]) {
  const qty = new Map<string, number>();
  for (const item of items) qty.set(item.product_id, (qty.get(item.product_id) ?? 0) + item.qty);
  return Math.min(...c.parts.map((p) => Math.floor((qty.get(p.product_id) ?? 0) / p.qty)));
}

// ---- The 24-hour offer --------------------------------------------------------------------------------------------------
export function readDailyDeals(raw: unknown, now = Date.now()): DailyDeals {
  const o = record(raw);
  const l = record(o?.live), n = record(o?.next);
  const value = num(l?.discount_value), end = instant(l?.ends_at);
  const live: DailyLive | null = l && text(l.id) && text(l.product_id) && text(l.name) && end && !ended(end, now) && value > 0
    && (l.discount_type === "percent" || l.discount_type === "amount")
    ? { id: text(l.id), title: text(l.title), description: text(l.description), product_id: text(l.product_id), name: text(l.name), image: text(l.image) || null,
      discount_type: l.discount_type, discount_value: value, ends_at: end, total_limit: whole(l.total_limit), remaining: left(l.remaining) }
    : null;
  const start = instant(n?.starts_at);
  const next: DailyNext | null = n && text(n.id) && text(n.product_id) && text(n.name) && start
    ? { id: text(n.id), title: text(n.title), product_id: text(n.product_id), name: text(n.name), image: text(n.image) || null, starts_at: start } : null;
  return { live, next: live ? next : null };
}

const counted = (k: number, one: string, two: string, few: string, many: string) => (k === 1 ? one : k === 2 ? two : k <= 10 ? `${k} ${few}` : `${k} ${many}`);
const pad = (k: number) => String(k).padStart(2, "0");

/** The countdown to the end of today's offer: «05:15:09» (one left-to-right run is the caller's), what a screen reader
 *  says (to the minute), and when to look again (every second until it ends). */
export function dailyClock(endsAt: string | null | undefined, now: number) {
  const end = typeof endsAt === "string" ? Date.parse(endsAt) : Number.NaN;
  const rest = Number.isFinite(end) ? Math.max(0, Math.floor((end - now) / 1000)) : 0;
  if (rest <= 0) return { text: "00:00:00", spoken: "انتهى عرض اليوم", ended: true, tick: null as number | null };
  const h = Math.floor(rest / 3600), m = Math.floor((rest % 3600) / 60), s = rest % 60;
  const words = [h ? counted(h, "ساعة", "ساعتين", "ساعات", "ساعة") : "", m ? counted(m, "دقيقة", "دقيقتين", "دقائق", "دقيقة") : ""].filter(Boolean);
  return { text: `${pad(h)}:${pad(m)}:${pad(s)}`, spoken: `ينتهي عرض اليوم بعد ${words.length ? words.join(" و") : "أقل من دقيقة"}`, ended: false, tick: 1000 as number | null };
}
export const dailyNextText = (next: Pick<DailyNext, "name">) => `غداً: ${next.name}`;

// ---- A clearance -------------------------------------------------------------------------------------------------------
export function readOfferStyle(raw: unknown): OfferStyle {
  const o = record(raw);
  const style = o?.style === "daily" || o?.style === "clearance" ? o.style : "regular";
  return { style, remaining: left(o?.remaining), total_limit: whole(o?.total_limit),
    provinces: Array.isArray(o?.provinces) ? (o!.provinces as unknown[]).map(text).filter(Boolean) : [] };
}
/** «باقي 12 قطعة» (the owner's words), «بقيت قطعتان», «نفدت الكمية». */
export function clearanceLeftText(remaining: number) {
  if (remaining <= 0) return "نفدت الكمية";
  if (remaining === 1) return "بقيت قطعة واحدة";
  if (remaining === 2) return "بقيت قطعتان";
  return remaining <= 10 ? `باقي ${remaining} قطع` : `باقي ${remaining} قطعة`;
}
/** «متوفر في دمشق، حلب واللاذقية»; nothing without governorates (shown only: the price applies everywhere). */
export function provincesText(names: readonly string[]) {
  if (!names.length) return "";
  if (names.length === 1) return `متوفر في ${names[0]}`;
  return `متوفر في ${names.slice(0, -1).join("، ")} و${names[names.length - 1]}`;
}

