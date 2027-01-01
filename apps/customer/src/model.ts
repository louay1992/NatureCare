// What the guest read (public.customer_store) returns, and the pure work the store screens do with it: search in Arabic,
// sort, the sections in her order, and the price a customer sees on a card. Prices here are display prices: the price
// of an order is always the server's (stage 3), and the cart says so.
import { foldArabic } from "../../../packages/naturecare-ui/src/place.ts";
import { SECTION_TITLES, type ShowcaseCover, type ShowcaseSectionKey } from "../../../packages/naturecare-ui/src/showcase.ts";
import { deliveryPitch, discountPitch, freePitch, halfPitch, offerNudge, type NudgeOffer, type OfferNudge, type OfferPitch } from "../../../packages/naturecare-ui/src/offerPitch.ts";
import { freePieces } from "../../../packages/naturecare-ui/src/freeOffer.ts";
import { dealPieces, type DealOffer } from "../../../packages/naturecare-ui/src/deals.ts";
import { arDigits, money } from "./format.ts";
import type { SortKey } from "./route.ts";

export type Media = { kind: string; url: string; alt?: string; thumb?: string | null; frames?: string[] };
export type StoreOption = { order_limit?: number; id: string; value: string; swatch?: string | null; price: number; available: boolean; media: Media[] };
export type CompanyOffer = { id: string; title?: string; discount_type?: string; discount_value?: number; ends_at?: string | null };
/** NatureCare's other offers on a product (20261217140000): a free piece, a gift, the next pieces at a lower price, free delivery. */
export type StoreDeal = {
  id: string; kind: "bundle" | "gift" | "multibuy" | "delivery"; title: string; buy_qty?: number; get_qty?: number;
  gift_name?: string; gift_product_id?: string; discount_value?: number; ends_at?: string | null;
};
export type StoreProduct = {
  /** Explicit catalog flag. Older public store reads have no flag. */
  is_demo?: boolean;
  /** Local view only. Published SKU purchase limit after area and gift verification. */
  order_limit?: number;
  id: string; name: string; category_id?: string | null; unit?: string | null; media: Media[];
  summary?: string | null; description?: string | null; usage?: string | null; ingredients?: string | null;
  warnings?: string | null; tags: string[]; fresh?: boolean | null; popular_rank?: number | null; max_order_qty?: number | null;
  option_name?: string | null; price: number | null; regular_price?: number | null; available: boolean;
  offer?: CompanyOffer | null; options: StoreOption[];
  /** Absent on a server before 20261217140000. */
  deals?: StoreDeal[];
  /** How many pictures and videos it has: only in a light read, which carries the first and no long texts (useDetails.ts). */
  media_count?: number;
  /** Changes with text, warnings or product and option media on newer light stores. */
  dv?: string;
};
export type StoreOffer = {
  id: string; kind: "discount" | "bundle" | "gift"; product_id: string; discount_type?: "percent" | "amount";
  discount_value?: number; buy_qty?: number; gift_product_id?: string; gift_qty?: number; ends_at?: string; offer_price?: number; pieces?: number;
};
export type StoreRoutine = { id: string; name: string; note?: string; steps: { product_id: string; label: string }[] };
export type StoreIdentity = {
  code: string; display_name: string; bio?: string | null; welcome?: string | null; cover: ShowcaseCover;
  reply_hours?: { from?: string; to?: string } | null; photo?: string | null; cover_photo?: string | null; revision: number;
  published_at?: string | null;
  /** A conversation with this store's seller can be opened now (20261227102000). Absent: an older server, so no way in. */
  chat?: boolean;
};
/** Only the final public unit prices and the qualifying pieces for this purchase. */
export type StockTerms = Partial<Record<"multibuy" | "bundle" | "gift",
  { id: string; pieces: number; ordinary?: number; reduced?: number; gift?: string }>>;
export type OpenStore = {
  /** Valid only for the active parameters, never persisted in the guest cache. */
  stockArea?: string;
  stockTerms?: Record<string, StockTerms>;
  studio?: import("../../../packages/naturecare-ui/src/studio").Storefront;
  status: "open"; store: StoreIdentity; sections: ShowcaseSectionKey[]; pins: { id: string; note: string }[]; picks: string[];
  collections: { id: string; name: string; product_ids: string[]; cover?: string }[]; routines: StoreRoutine[]; category_order: string[];
  categories: { id: string; name: string; image_url?: string | null }[]; products: StoreProduct[]; offers: StoreOffer[];
  /** NatureCare's live thresholds for customers (20261217130000); absent on an older server. */
  thresholds?: StoreThreshold[];
};
/** A customer threshold as the store read gives it: from `min`, a discount (kind/value) and or free delivery. */
export type StoreThreshold = { title: string; min: number; kind: "percent" | "amount" | "none"; value: number; free_delivery: boolean };
export type StoreRead =
  | OpenStore
  | { status: "paused"; store: { code: string; display_name: string } }
  | { status: "closed" }
  | { status: "not_found" };

/** The search key of a text: no diacritics, the forms of alef, yeh and teh marbuta read alike, lower case Latin. */
export function searchKey(text: string) {
  return foldArabic(text).folded.toLowerCase();
}

/** The products a search keeps: every word must appear in the name, the summary, the tags or an option's value. */
export function searchProducts(products: StoreProduct[], query: string) {
  const words = searchKey(query).split(" ").filter(Boolean);
  if (!words.length) return products;
  return products.filter((p) => {
    const hay = searchKey([p.name, p.summary ?? "", ...p.tags, ...p.options.map((o) => o.value)].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

/** Her offer on a product that holds now (one per product: the server checks there is at most one). */
export const storeOfferOn = (store: Pick<OpenStore, "offers">, id: string, now = Date.now()) =>
  store.offers.find((o) => o.product_id === id && (!o.ends_at || Date.parse(o.ends_at) > now));

/** A price after her discount, as the server cuts it (a percent is rounded to the piastre, as showcase_cut does). */
export function afterDiscount(price: number, offer: Pick<StoreOffer, "kind" | "discount_type" | "discount_value"> | undefined) {
  if (!offer || offer.kind !== "discount") return price;
  const cut = offer.discount_type === "percent" ? Math.round(price * (offer.discount_value ?? 0)) / 100 : offer.discount_value ?? 0;
  return Math.max(0, price - cut);
}

/** What a card shows: the price now (the lowest option's), what it was before an offer, and a few words on the offer. */
export function cardPrice(store: Pick<OpenStore, "offers" | "products">, product: StoreProduct, now = Date.now()): { price: number | null; was: number | null; offer: string | null } {
  if (product.price == null) return { price: null, was: null, offer: null };
  const mine = storeOfferOn(store, product.id, now);
  const first = productOffers(store, product, now)[0];
  if (mine?.kind === "discount") return { price: afterDiscount(product.price, mine), was: product.price, offer: first?.label ?? null };
  const regular = !mine && product.regular_price != null && product.regular_price > product.price ? product.regular_price : null;
  return { price: product.price, was: regular, offer: first?.label ?? null };
}

/** NatureCare's other offers on a product that hold now. */
export const liveDeals = (product: Pick<StoreProduct, "deals">, now = Date.now()) =>
  (product.deals ?? []).filter((d) => !d.ends_at || Date.parse(d.ends_at) > now);

/**
 * Every offer on a product as the customer reads it (the owner, 17 December 2026): its tag, the terms under the price,
 * what it is worth, and how it speaks to her as she chooses a quantity. Her own offer first, then NatureCare's discount,
 * then NatureCare's other offers. All figures in the store's Arabic-Indic digits.
 */
export type ProductOffer = OfferPitch & {
  key: string; source: "own" | "company" | StoreDeal["kind"]; saving?: string; ends_at?: string | null;
  /** What the offer says for a quantity, and what one counted piece of it saves (src/model.ts offerProgress). */
  nudge?: NudgeOffer; perPiece?: number; perFree?: number;
};

/** The store's digits for the offer's own figures; a product's name between «» stays as the catalogue writes it. */
const arOutside = (text: string) => text.split(/(«[^»]*»)/).map((part, i) => (i % 2 ? part : arDigits(part))).join("");
const ar = (p: OfferPitch): OfferPitch => ({ ...p, label: arOutside(p.label), spoken: arOutside(p.spoken), terms: arOutside(p.terms) });

export function productOffers(store: Pick<OpenStore, "offers" | "products">, product: StoreProduct, now = Date.now()): ProductOffer[] {
  if (product.price == null) return [];
  const out: ProductOffer[] = [];
  const price = product.price;
  const mine = storeOfferOn(store, product.id, now);
  if (mine?.kind === "discount") {
    const cut = Math.round((price - afterDiscount(price, mine)) * 100) / 100;
    out.push({ ...ar(discountPitch(mine, cut, money)), key: "own", source: "own", ends_at: mine.ends_at, perPiece: cut });
  } else if (mine?.kind === "bundle") {
    const offer = { kind: "bundle" as const, buy_qty: mine.buy_qty ?? 1, get_qty: 1, gift_name: "" };
    out.push({ ...ar(freePitch(offer)), key: "own", source: "own", saving: `توفّر ${money(price)}`, ends_at: mine.ends_at, nudge: offer, perFree: price });
  } else if (mine?.kind === "gift") {
    const gift = store.products.find((p) => p.id === mine.gift_product_id);
    const offer = { kind: "gift" as const, buy_qty: mine.buy_qty ?? 1, get_qty: mine.gift_qty ?? 1, gift_name: gift?.name ?? "هدية" };
    out.push({ ...ar(freePitch(offer)), key: "own", source: "own", saving: gift?.price != null ? `قيمة الهدية ${money(gift.price * offer.get_qty)}` : undefined,
      ends_at: mine.ends_at, nudge: offer, perFree: gift?.price ?? 0 });
  } else if (product.regular_price != null && product.regular_price > price) {
    const cut = Math.round((product.regular_price - price) * 100) / 100;
    const size = product.offer?.discount_type ? product.offer
      : { discount_type: "percent", discount_value: Math.round((cut / product.regular_price) * 100) };
    out.push({ ...ar(discountPitch(size, cut, money)), key: "company", source: "company", ends_at: product.offer?.ends_at, perPiece: cut });
  }
  for (const d of liveDeals(product, now)) {
    if (d.kind === "bundle" || d.kind === "gift") {
      const offer = { kind: d.kind, buy_qty: d.buy_qty ?? 1, get_qty: d.get_qty ?? 1, gift_name: d.gift_name ?? "هدية" };
      const gift = d.kind === "gift" ? store.products.find((p) => p.name === d.gift_name) : product;
      out.push({ ...ar(freePitch(offer)), key: d.id, source: d.kind, ends_at: d.ends_at, nudge: offer, perFree: gift?.price ?? 0,
        saving: d.kind === "bundle" ? `توفّر ${money(price * offer.get_qty)}` : gift?.price != null ? `قيمة الهدية ${money(gift.price * offer.get_qty)}` : undefined });
    } else if (d.kind === "multibuy") {
      const offer = { kind: "half" as const, buy_qty: d.buy_qty ?? 1, get_qty: d.get_qty ?? 1, discount_value: d.discount_value ?? 0 };
      out.push({ ...ar(halfPitch(offer)), key: d.id, source: d.kind, ends_at: d.ends_at, nudge: offer, perFree: Math.round(price * offer.discount_value) / 100 });
    } else if (d.kind === "delivery") out.push({ ...deliveryPitch, key: d.id, source: d.kind, ends_at: d.ends_at });
  }
  return out;
}

/** For `qty` pieces of a product: what its offer says to her, and what her offers save her on them. */
export function offerProgress(store: Pick<OpenStore, "offers" | "products">, product: StoreProduct, qty: number, now = Date.now()): { nudge: OfferNudge | null; saving: number } {
  let nudge: OfferNudge | null = null, saving = 0;
  for (const o of productOffers(store, product, now)) {
    if (o.perPiece) saving += o.perPiece * Math.max(0, qty);
    if (!o.nudge) continue;
    const said = offerNudge(o.nudge, qty);
    if (said && !nudge) nudge = { ...said, text: arOutside(said.text) };
    const pieces = o.nudge.kind === "half" ? dealPieces(o.nudge as unknown as DealOffer, qty) : freePieces(o.nudge, qty);
    saving += pieces * (o.perFree ?? 0);
  }
  // Whole liras, as the store's prices read: the meter never shows a fraction the receipt will round away.
  return { nudge, saving: Math.round(saving) };
}

/** The price of one option of a product, after her discount. */
export function optionPrice(store: Pick<OpenStore, "offers">, product: StoreProduct, option: StoreOption | undefined, now = Date.now()) {
  const base = option?.price ?? product.price;
  if (base == null) return null;
  return afterDiscount(base, storeOfferOn(store, product.id, now));
}

/** Sorted for the customer's choice. «featured» keeps her order (the catalogue's, which she arranged around). */
export function sortProducts(products: StoreProduct[], sort: SortKey | undefined, store?: Pick<OpenStore, "offers" | "products">) {
  if (!sort || sort === "featured") return products;
  const price = (p: StoreProduct) => (store ? cardPrice(store, p).price : p.price) ?? Number.POSITIVE_INFINITY;
  const list = [...products];
  if (sort === "price_asc") list.sort((a, b) => price(a) - price(b));
  else if (sort === "price_desc") list.sort((a, b) => (price(b) === Infinity ? -Infinity : price(b)) - (price(a) === Infinity ? -Infinity : price(a)));
  else list.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  return list;
}

export const SORT_LABELS: Record<SortKey, string> = {
  featured: "ترتيب المعرض", price_asc: "الأقل سعراً", price_desc: "الأعلى سعراً", name: "الاسم",
};

export type Section =
  | { key: string; kind: "picks" | "collections" | "offers" | "categories"; title: string; ids: string[]; cover?: string }
  | { key: string; kind: "routines"; title: string; ids: string[]; routine: StoreRoutine };

/** Her sections in her order, as a customer gets them: every product in a section is one the store shows, and an empty
 *  section is not drawn. Categories follow her order first, then the catalogue's. */
export function storeSections(store: OpenStore): Section[] {
  const shown = new Set(store.products.map((p) => p.id));
  const keep = (ids: string[]) => ids.filter((id) => shown.has(id));
  const rank = new Map(store.category_order.map((id, i) => [id, i]));
  const categories = store.categories.map((c, i) => ({ c, i }))
    .sort((a, b) => (rank.get(a.c.id) ?? 1e6 + a.i) - (rank.get(b.c.id) ?? 1e6 + b.i)).map((x) => x.c);
  const out: Section[] = [];
  for (const kind of store.sections) {
    if (kind === "picks") out.push({ key: "picks", kind, title: SECTION_TITLES.picks, ids: keep(store.picks) });
    else if (kind === "routines") {
      for (const r of store.routines) out.push({ key: "routine:" + r.id, kind, title: r.name, ids: keep(r.steps.map((s) => s.product_id)), routine: r });
    } else if (kind === "collections") {
      for (const c of store.collections) out.push({ key: "collection:" + c.id, kind, title: c.name, ids: keep(c.product_ids), ...(c.cover && shown.has(c.cover) ? { cover: c.cover } : {}) });
    } else if (kind === "offers") {
      // Every product with an offer running for her: her seller's, NatureCare's discount, or NatureCare's other offers.
      const ids = store.products.filter((p) => productOffers(store, p).length > 0).map((p) => p.id);
      out.push({ key: "offers", kind, title: SECTION_TITLES.offers, ids });
    } else {
      for (const c of categories) {
        out.push({ key: "category:" + c.id, kind, title: c.name, ids: store.products.filter((p) => p.category_id === c.id).map((p) => p.id) });
      }
    }
  }
  return out.filter((s) => s.ids.length >= (s.kind === "routines" ? 2 : 1));
}

/** The small copy of a picture (480 pixels, WebP), or the picture itself when it has none. */
export const smallOf = (m: Media) => m.thumb || m.url;

/** The first picture of a product (or of an option, when one is chosen), for a card or a line in the cart. */
export function pictureOf(product: StoreProduct, option?: StoreOption) {
  const pick = (media: Media[]) => {
    const m = media.find((x) => x.kind === "image" || x.kind === "panorama") ?? media.find((x) => x.kind === "video" && x.thumb)
      ?? media.find((x) => x.kind === "spin360");
    return m ? (m.kind === "spin360" ? m.frames?.[0] : m.kind === "video" ? m.thumb ?? undefined : smallOf(m)) : undefined;
  };
  return (option && pick(option.media)) || pick(product.media);
}

/** «من 10:00 إلى 22:00». */
const clock = (at: string) => { const [h, m] = at.split(":").map(Number); return Number.isFinite(h) ? `${arDigits(`${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}`)} ${h % 24 < 12 ? "ص" : "م"}` : at; };
/** «الرد من ٨ ص إلى ٥:٣٠ م». */
export const replyHoursText = (hours: StoreIdentity["reply_hours"]) => (hours?.from && hours?.to ? `الرد من ${clock(hours.from)} إلى ${clock(hours.to)}` : "");
