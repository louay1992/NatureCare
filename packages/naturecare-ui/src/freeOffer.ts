// Free-piece offers (docs/offers-free-pieces.ar.md, phase 5; server 20261207050000): «1+1», «2+1» (bundle: the same
// product free) and «هدية» (gift: another product free). The server adds the free pieces to every quote and order as
// their own lines at price zero (role «free», with the product that brought them in `for_product`), stamps the paid
// pieces of a bundle «paid» (a normal sale: no discount, the usual price, profit, shares and points; owner, 7 December
// 2026) and the product that brings a gift «trigger». Both apps
// only read what it sends and say it the same way: the tag, the terms, the free pieces a quantity brings, the hint
// below the condition, the message when they arrive, and the limits. Pure rules, tested in
// apps/marketer/tests/free-offers.test.ts and apps/captain/tests/free-offers.test.ts.

export type FreeOfferKind = "bundle" | "gift";

/** The catalogue's free-piece offer (commerce_catalog's `free_offer`). `max_per_order` is the most free pieces one order
 *  takes, `remaining` the free pieces left of the whole offer (null: no limit). The paid pieces of a bundle and the
 *  product that brings a gift keep the product's own price (20261207120000). */
export type FreeOffer = {
  id: string; kind: FreeOfferKind; title: string; description: string; buy_qty: number; get_qty: number;
  gift_product_id: string | null; gift_name: string; starts_at?: string; ends_at: string | null;
  max_per_order: number | null; remaining: number | null;
};

/** «basket» (phase 6, 20261207060000): a line counted toward a basket gift tier; the gift itself is «free» of kind
 *  «basket». */
export type FreeRole = "paid" | "free" | "trigger" | "basket";

/** What a quoted or sold line keeps of a free-piece offer (quote lines, order_items.offer). A basket tier's lines have
 *  no condition per product: `buy_qty` is 0, `min_total` the tier's threshold at the console prices, and the gift has no
 *  `for_product` (the whole basket brought it). */
export type FreeLineOffer = {
  id: string; kind: FreeOfferKind | "basket"; role: FreeRole; title: string; buy_qty: number; get_qty: number;
  gift_product_id: string | null; gift_name: string; ends_at: string | null; regular_unit_price?: number; for_product?: string;
  min_total?: number;
  /** The free pieces this line brought were removed from the order (server 20261207110000): it keeps its price, and no
   *  condition binds it any more. */
  gift_removed?: true;
  /** A seller's own showcase offer (server 20261216150000): her profit pays for the free piece, not NatureCare. */
  seller?: true;
};

/** Who the words speak to: the marketer (a woman, about her customer) or the captain (a man, about his customer). */
export type FreeVoice = "her" | "him";

const LRI = "⁦", PDI = "⁩";
const num = (value: unknown) => (typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN);
const count = (value: unknown) => { const n = num(value); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const instant = (value: unknown) => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null);
const kindOf = (value: unknown): FreeOfferKind | null => (value === "bundle" || value === "gift" ? value : null);

// ---- Reading what the server sent ----------------------------------------------------------------------------------------
/** The catalogue's free offer, or undefined when it is missing or not whole (an older server sends none). */
export function readFreeOffer(raw: unknown): FreeOffer | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const kind = kindOf(o.kind), buy = count(o.buy_qty), get = count(o.get_qty);
  if (!kind || !buy || !get || !text(o.id) || !text(o.title)) return undefined;
  const gift = text(o.gift_name);
  if (kind === "gift" && !gift) return undefined;
  const remaining = num(o.remaining);
  return {
    id: text(o.id), kind, title: text(o.title), description: text(o.description), buy_qty: buy, get_qty: get,
    gift_product_id: text(o.gift_product_id) || null, gift_name: gift, ...(instant(o.starts_at) ? { starts_at: instant(o.starts_at)! } : {}),
    ends_at: instant(o.ends_at), max_per_order: count(o.max_per_order),
    remaining: Number.isSafeInteger(remaining) && remaining >= 0 ? remaining : null,
  };
}

/** The free offer while it runs on the phone's clock (the next quote is the server's word on it). */
export function liveFreeOffer(raw: unknown, now = Date.now()): FreeOffer | undefined {
  const offer = readFreeOffer(raw);
  if (!offer || (offer.ends_at && Date.parse(offer.ends_at) <= now) || offer.remaining === 0) return undefined;
  return offer;
}

/** A line's free-piece offer, or undefined (a discount, no offer, or an older server). */
export function readFreeLineOffer(raw: unknown): FreeLineOffer | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  if (o.kind === "basket" || (o.kind === "reward" && text(o.reward_voucher))) return readBasketLine(o);
  // A seller's own offer stores its free piece as «seller_bundle»/«seller_gift» with her offer's id (20261216150000).
  const seller = o.kind === "seller_bundle" || o.kind === "seller_gift";
  const kind = seller ? kindOf(String(o.kind).slice(7)) : kindOf(o.kind), buy = count(o.buy_qty), get = count(o.get_qty);
  const role = o.role === "paid" || o.role === "free" || o.role === "trigger" ? o.role : null;
  const id = text(seller ? o.seller_offer_id : o.id);
  if (!kind || !role || !buy || !get || !id || !text(o.title)) return undefined;
  const regular = num(o.regular_unit_price);
  return {
    id, kind, role, title: text(o.title), buy_qty: buy, get_qty: get, gift_product_id: text(o.gift_product_id) || null,
    gift_name: text(o.gift_name), ends_at: instant(o.ends_at), ...(Number.isFinite(regular) && regular >= 0 ? { regular_unit_price: regular } : {}),
    ...(text(o.for_product) ? { for_product: text(o.for_product) } : {}),
    ...(o.gift_removed === true ? { gift_removed: true as const } : {}),
    ...(seller ? { seller: true as const } : {}),
  };
}

/** A basket tier's line: a counted line (role «basket») or its gift (role «free», with how many and which product). */
function readBasketLine(o: Record<string, unknown>): FreeLineOffer | undefined {
  const role = o.role === "basket" || o.role === "free" ? o.role : null;
  const min = num(o.min_total), get = count(o.get_qty), regular = num(o.regular_unit_price);
  if (!role || !text(o.id) || !(Number.isFinite(min) && min > 0) || (role === "free" && !get)) return undefined;
  return {
    id: text(o.id), kind: "basket", role, title: text(o.title) || "هدية السلة", buy_qty: 0, get_qty: get ?? 0,
    gift_product_id: text(o.gift_product_id) || null, gift_name: text(o.gift_name), ends_at: null, min_total: min,
    ...(Number.isFinite(regular) && regular >= 0 ? { regular_unit_price: regular } : {}),
    ...(o.gift_removed === true ? { gift_removed: true as const } : {}),
  };
}

/** A free piece's line (role «free»): never sent back in an order's items; the server makes it. */
export const isFreeLine = (line: { offer?: unknown }) => readFreeLineOffer(line.offer)?.role === "free";

/** The least an edit may leave of a sold line: the offer's condition on the paid pieces of a bundle and on the product
 *  that brings a gift (the server refuses less; to drop the offer the whole product is removed), never more than the line
 *  holds; 1 for any other line (a basket's counted lines are bound by the tier's value, which the server checks). */
export function freeEditMin(line: { qty: number | string; offer?: unknown }) {
  const offer = readFreeLineOffer(line.offer);
  const qty = Number(line.qty);
  return offer && !offer.gift_removed && (offer.role === "paid" || offer.role === "trigger") && offer.buy_qty > 0 ? Math.max(1, Math.min(qty, offer.buy_qty)) : 1;
}

/** The lines an order's items are made of: everything but the free pieces (an edit names these, the server follows). */
export function soldLines<T extends { offer?: unknown }>(lines: readonly T[]): T[] {
  return lines.filter((line) => !isFreeLine(line));
}

// ---- Words -------------------------------------------------------------------------------------------------------------
// Latin digits, as both apps print counts. Arabic numbers agree with the noun: 1 and 2 take the noun alone (and the
// dual), 3 to 10 the plural, 11 and above the singular.
const n = (k: number) => String(k);
/** After «مع كل» (genitive) and after a verb (accusative): «قطعة»، «قطعتين»، «3 قطع»، «11 قطعة». */
function piecesAcc(k: number) { return k === 1 ? "قطعة" : k === 2 ? "قطعتين" : k <= 10 ? `${n(k)} قطع` : `${n(k)} قطعة`; }
/** As the subject: «قطعة»، «قطعتان»، «3 قطع»، «11 قطعة». */
function piecesNom(k: number) { return k === 1 ? "قطعة" : k === 2 ? "قطعتان" : k <= 10 ? `${n(k)} قطع` : `${n(k)} قطعة`; }
function freeNom(k: number) { return k === 1 ? "قطعة مجانية" : k === 2 ? "قطعتان مجانيتان" : k <= 10 ? `${n(k)} قطع مجانية` : `${n(k)} قطعة مجانية`; }
function freeAcc(k: number) { return k === 1 ? "قطعة مجانية" : k === 2 ? "قطعتين مجانيتين" : k <= 10 ? `${n(k)} قطع مجانية` : `${n(k)} قطعة مجانية`; }

type Terms = Pick<FreeOffer, "kind" | "buy_qty" | "get_qty" | "gift_name">;

/** The tag's word: «1+1»، «2+1» (one left-to-right run, so it reads the same inside an Arabic line) or «معه هدية»: on a
 *  product's card «هدية» alone read as if that product were free (the owner, 17 December 2026). */
export function freeOfferLabel(offer: Pick<FreeOffer, "kind" | "buy_qty" | "get_qty">) {
  return offer.kind === "bundle" ? `${LRI}${n(offer.buy_qty)}+${n(offer.get_qty)}${PDI}` : "معه هدية";
}

const ordinals = ["", "الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة"];

/** The terms in one sentence a customer reads at a glance: «اشترِ قطعتين وخذ الثالثة مجاناً», or for several free pieces
 *  «مع كل 3 قطع، قطعتان مجانيتان من المنتج نفسه»; a gift «مع كل قطعة، «ماء الورد» هدية مجانية». */
export function freeTerms(offer: Terms) {
  const each = `مع كل ${piecesAcc(offer.buy_qty)}، `;
  if (offer.kind === "bundle") {
    const at = offer.buy_qty + 1;
    if (offer.get_qty === 1 && at < ordinals.length) return `اشترِ ${piecesAcc(offer.buy_qty)} وخذ ${ordinals[at]} مجاناً`;
    return `${each}${freeNom(offer.get_qty)} من المنتج نفسه`;
  }
  return `${each}${offer.get_qty === 1 ? `«${offer.gift_name}»` : `${piecesNom(offer.get_qty)} من «${offer.gift_name}»`} هدية مجانية`;
}

/** What a screen reader says for the tag. */
export function freeOfferSpoken(offer: Terms) {
  return offer.kind === "bundle" ? `عرض ${n(offer.buy_qty)} زائد ${n(offer.get_qty)}، ${freeTerms(offer)}` : `عرض هدية، ${freeTerms(offer)}`;
}

// ---- Counting ------------------------------------------------------------------------------------------------------------
type Counted = Pick<FreeOffer, "buy_qty" | "get_qty"> & Partial<Pick<FreeOffer, "max_per_order" | "remaining">>;
const uncapped = (offer: Counted, qty: number) => (Number.isSafeInteger(qty) && qty >= offer.buy_qty ? Math.floor(qty / offer.buy_qty) * offer.get_qty : 0);

/** The free pieces a paid quantity brings, within the offer's limits (the server's free_pieces). */
export function freePieces(offer: Counted, qty: number) {
  return Math.max(0, Math.min(uncapped(offer, qty), offer.max_per_order ?? Infinity, offer.remaining ?? Infinity));
}

/** What bounds the free pieces at this quantity, when something does. */
export function freeCap(offer: Counted, qty: number): "order" | "remaining" | null {
  const raw = uncapped(offer, qty);
  if (offer.remaining != null && raw > offer.remaining && (offer.max_per_order == null || offer.remaining <= offer.max_per_order)) return "remaining";
  if (offer.max_per_order != null && raw > offer.max_per_order) return "order";
  return null;
}

/** The paid pieces still missing for more free pieces, and how many more they bring; null when no more come (the offer's
 *  limits are reached, or a whole set is already in: a 1+1 never asks for more). */
export function freeNext(offer: Counted, qty: number): { missing: number; gain: number } | null {
  const free = freePieces(offer, qty);
  if (free > 0 && qty % offer.buy_qty === 0) return null;
  const target = (Math.floor(Math.max(0, qty) / offer.buy_qty) + 1) * offer.buy_qty;
  const gain = freePieces(offer, target) - free;
  return gain > 0 ? { missing: target - Math.max(0, qty), gain } : null;
}

/** Below the condition (or part way to the next set): «أضيفي قطعة لتحصل الزبونة على قطعة مجانية بعرض 1+1». */
export function freeHint(offer: Terms & Counted, qty: number, voice: FreeVoice = "her") {
  const next = freeNext(offer, qty);
  if (!next) return null;
  const more = freePieces(offer, qty) > 0;
  const add = voice === "her" ? `أضيفي ${piecesAcc(next.missing)} لتحصل الزبونة على` : `أضف ${piecesAcc(next.missing)} ليحصل الزبون على`;
  if (offer.kind === "bundle") {
    const what = next.gain === 1 ? (more ? "قطعة مجانية أخرى" : "قطعة مجانية") : freeAcc(next.gain);
    return `${add} ${what} بعرض ${freeOfferLabel(offer)}`;
  }
  const gift = next.gain === 1 ? (more ? `قطعة أخرى من «${offer.gift_name}»` : `«${offer.gift_name}»`) : `${piecesAcc(next.gain)} من «${offer.gift_name}»`;
  return `${add} ${gift} هدية`;
}

/** When the free pieces arrive (or grow): «أُضيفت قطعة مجانية بعرض 1+1»، «أُضيفت قطعتان من «ماء الورد» هدية». */
export function freeAddedMessage(offer: Terms, pieces: number) {
  if (!(pieces > 0)) return "";
  if (offer.kind === "bundle") return `أُضيفت ${freeNom(pieces)} بعرض ${freeOfferLabel(offer)}`;
  return `أُضيفت ${piecesNom(pieces)} من «${offer.gift_name}» هدية`;
}

/** The gift window's words (owner, 7 December 2026): as soon as the product that brings a gift reaches the cart, «منتج
 *  «زيت الأرغان» الذي أضفتِه للسلة مؤهل للحصول على منتج «ماء الورد» بشكل مجاني», with «إضافة للسلة» and «تجاهل العرض»;
 *  then the confirmation of either choice. `pieces`: the free pieces the line brings now. */
export function giftPromptCopy(offer: Pick<FreeOffer, "title" | "gift_name">, paidName: string, pieces: number, voice: FreeVoice = "her") {
  const one = pieces <= 1;
  const gift = `«${offer.gift_name}»`;
  return {
    eyebrow: "هدية مجانية",
    title: one ? `${gift} مجاناً` : `${piecesNom(pieces)} من ${gift} مجاناً`,
    body: `منتج «${paidName}» الذي ${voice === "her" ? "أضفتِه" : "أضفتَه"} للسلة مؤهل للحصول على ${one ? `منتج ${gift}` : `${piecesAcc(pieces)} من ${gift}`} بشكل مجاني.`,
    note: "الهدية بلا ربح ولا نقاط.",
    add: "إضافة للسلة",
    ignore: "تجاهل العرض",
    addHint: "تُضاف الهدية إلى الطلب بلا مقابل",
    ignoreHint: "يبقى المنتج في السلة بسعره العادي، بلا هدية",
    /** Closing the window keeps the gift (the offer applies by itself): only «تجاهل العرض» leaves it out. */
    close: "إغلاق مع إبقاء الهدية",
    added: `أُضيفت ${one ? gift : `${piecesNom(pieces)} من ${gift}`} هدية إلى السلة`,
    ignored: `${voice === "her" ? "تجاهلتِ" : "تجاهلتَ"} عرض الهدية`,
    ignoredBody: `يبقى «${paidName}» في السلة بسعره العادي، بلا هدية.`,
  };
}

/** Why the free pieces stop growing: «حد العرض 4 قطع مجانية في الطلب الواحد» or «بقي من العرض قطعتان مجانيتان فقط». */
export function freeLimitNote(offer: Counted, qty: number) {
  const cap = freeCap(offer, qty);
  if (cap === "order") return `حد العرض ${freeNom(offer.max_per_order!)} في الطلب الواحد`;
  if (cap === "remaining") return `بقي من العرض ${freeNom(offer.remaining!)} فقط`;
  return "";
}

/** «بقي 7 قطع مجانية من العرض» when 20 free pieces or fewer are left of the whole offer. */
export function freeRemainingHint(remaining: number | null | undefined) {
  return remaining != null && Number.isSafeInteger(remaining) && remaining > 0 && remaining <= 20 ? `بقي ${freeNom(remaining)} من العرض` : null;
}

/** The product page's per-order limit: «حتى 4 قطع مجانية في الطلب الواحد». */
export function freePerOrderLabel(max: number) {
  return `حتى ${freeNom(max)} في الطلب الواحد`;
}

// ---- A line's tag ----------------------------------------------------------------------------------------------------
export type FreeRoleTag = { label: string; spoken: string; tone: "gold" | "brand" | "attention" };

/** A line's tag by its role: the paid pieces of a bundle «1+1 · العنوان»، the product that brings a gift «يجلب هدية ·
 *  العنوان»، a free piece «هدية» (a bundle's, a gift offer's or a basket's). */
export function freeRoleTag(offer: FreeLineOffer): FreeRoleTag {
  // The gift this line brought was removed (the captain's «إزالة الهدية» or the administration's edit).
  if (offer.gift_removed && offer.role !== "free") {
    return offer.kind === "basket"
      ? { label: "أُزيلت هدية السلة", spoken: `أُزيلت هدية السلة «${offer.title}» من الطلب`, tone: "attention" }
      : { label: `أُزيلت الهدية · ${offer.title}`, spoken: `أُزيلت القطع المجانية من عرض «${offer.title}»`, tone: "attention" };
  }
  if (offer.kind === "basket") {
    return offer.role === "free" ? { label: "هدية", spoken: `هدية السلة «${offer.title}»، مجاناً`, tone: "gold" }
      : { label: "ضمن هدية السلة", spoken: `محسوب في حد هدية السلة «${offer.title}»`, tone: "brand" };
  }
  // Every free piece carries the same gold «هدية» tag, whatever the offer (owner, 7 December 2026); its note says which.
  if (offer.role === "free") return { label: "هدية", spoken: `هدية مجانية بعرض «${offer.title}»`, tone: "gold" };
  if (offer.role === "trigger") return { label: `يجلب هدية · ${offer.title}`, spoken: `يجلب هدية بعرض «${offer.title}»`, tone: "gold" };
  const label = freeOfferLabel({ kind: offer.kind, buy_qty: offer.buy_qty, get_qty: offer.get_qty });
  const plain = label.replace(/[⁦⁩]/g, "");
  return { label: offer.title.includes(plain) ? offer.title : `${label} · ${offer.title}`, spoken: `قطع مدفوعة في عرض «${offer.title}»`, tone: "gold" };
}

/** Under a free line, which offer brought it: «بعرض «1+1 ماء الورد»», «بعرض 1+1 · «عرض الصيف»» (a bundle always names
 *  its 1+1 or 2+1), «هدية مع زيت الأرغان» or «هدية السلة «هدية 300»». */
export function freeLineNote(offer: Pick<FreeLineOffer, "kind" | "title" | "buy_qty" | "get_qty">, forName?: string) {
  if (offer.kind === "basket") return `هدية السلة «${offer.title}»`;
  if (offer.kind === "gift") return forName ? `هدية مع ${forName}` : `هدية بعرض «${offer.title}»`;
  const label = freeOfferLabel({ kind: "bundle", buy_qty: offer.buy_qty, get_qty: offer.get_qty });
  return offer.title.includes(label.replace(/[⁦⁩]/g, "")) ? `بعرض «${offer.title}»` : `بعرض ${label} · «${offer.title}»`;
}

/** The free lines of a quote or an order, each with the name of the product that brought it (from the same lines). */
export function freeLinesOf<T extends { product_id?: string; name: string; qty: number; offer?: unknown }>(lines: readonly T[]) {
  const names = new Map<string, string>();
  for (const line of lines) if (line.product_id && !isFreeLine(line)) names.set(line.product_id, line.name);
  return lines.flatMap((line) => {
    const offer = readFreeLineOffer(line.offer);
    if (offer?.role !== "free") return [];
    const forName = offer.for_product ? names.get(offer.for_product) : undefined;
    const message = offer.kind === "basket" ? `أُضيفت هدية السلة: ${line.name}` : freeAddedMessage(offer as FreeLineOffer & { kind: FreeOfferKind }, line.qty);
    return [{ line, offer, forName, note: freeLineNote(offer, forName), message }];
  });
}
