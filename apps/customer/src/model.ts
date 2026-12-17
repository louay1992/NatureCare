// What the guest read (public.customer_store) returns, and the pure work the store screens do with it: search in Arabic,
// sort, the sections in her order, and the price a customer sees on a card. Prices here are display prices: the price
// of an order is always the server's (stage 3), and the cart says so.
import { foldArabic } from "../../../packages/naturecare-ui/src/place.ts";
import { SECTION_TITLES, type ShowcaseCover, type ShowcaseSectionKey } from "../../../packages/naturecare-ui/src/showcase.ts";
import type { SortKey } from "./route.ts";

export type Media = { kind: string; url: string; alt?: string; thumb?: string | null; frames?: string[] };
export type StoreOption = { id: string; value: string; swatch?: string | null; price: number; available: boolean; media: Media[] };
export type CompanyOffer = { id: string; title?: string; discount_type?: string; discount_value?: number; ends_at?: string | null };
/** NatureCare's other offers on a product (20261217140000): a free piece, a gift, the next pieces at a lower price, free delivery. */
export type StoreDeal = {
  id: string; kind: "bundle" | "gift" | "multibuy" | "delivery"; title: string; buy_qty?: number; get_qty?: number;
  gift_name?: string; discount_value?: number; ends_at?: string | null;
};
export type StoreProduct = {
  id: string; name: string; category_id?: string | null; unit?: string | null; media: Media[];
  summary?: string | null; description?: string | null; usage?: string | null; ingredients?: string | null;
  warnings?: string | null; tags: string[]; fresh?: boolean | null; popular_rank?: number | null; max_order_qty?: number | null;
  option_name?: string | null; price: number | null; regular_price?: number | null; available: boolean;
  offer?: CompanyOffer | null; options: StoreOption[];
  /** Absent on a server before 20261217140000. */
  deals?: StoreDeal[];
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
};
export type OpenStore = {
  status: "open"; store: StoreIdentity; sections: ShowcaseSectionKey[]; pins: { id: string; note: string }[]; picks: string[];
  collections: { id: string; name: string; product_ids: string[] }[]; routines: StoreRoutine[]; category_order: string[];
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
export function cardPrice(store: Pick<OpenStore, "offers">, product: StoreProduct, now = Date.now()): { price: number | null; was: number | null; offer: string | null } {
  if (product.price == null) return { price: null, was: null, offer: null };
  const mine = storeOfferOn(store, product.id, now);
  if (mine?.kind === "discount") {
    const price = afterDiscount(product.price, mine);
    const label = mine.discount_type === "percent" ? `خصم ${mine.discount_value}%` : "خصم";
    return { price, was: product.price, offer: label };
  }
  if (mine?.kind === "bundle") return { price: product.price, was: null, offer: `${mine.buy_qty ?? 1}+1` };
  if (mine?.kind === "gift") return { price: product.price, was: null, offer: "هدية" };
  const regular = product.regular_price != null && product.regular_price > product.price ? product.regular_price : null;
  const deal = liveDeals(product, now)[0];
  return { price: product.price, was: regular, offer: regular ? "عرض" : deal ? dealLabel(deal) : null };
}

/** NatureCare's other offers on a product that hold now. */
export const liveDeals = (product: Pick<StoreProduct, "deals">, now = Date.now()) =>
  (product.deals ?? []).filter((d) => !d.ends_at || Date.parse(d.ends_at) > now);

const pieces = (n: number | undefined) => (n ?? 1) === 1 ? "قطعة" : String(n);

/** A few words for a card. */
export function dealLabel(d: StoreDeal): string {
  if (d.kind === "bundle") return `${d.buy_qty ?? 1}+${d.get_qty ?? 1}`;
  if (d.kind === "gift") return "هدية";
  if (d.kind === "multibuy") return `${d.buy_qty ?? 1}+${d.get_qty ?? 1} بخصم ${d.discount_value ?? 0}%`;
  return "توصيل مجاني";
}

/** One line on the product page. */
export function dealLine(d: StoreDeal): string {
  const get = d.get_qty ?? 1;
  if (d.kind === "bundle") return `${get === 1 ? "قطعة مجانية" : `${get} قطع مجانية`} مع كل ${pieces(d.buy_qty)}`;
  if (d.kind === "gift") return `${d.gift_name ?? "هدية"} هدية مع كل ${pieces(d.buy_qty)}`;
  if (d.kind === "multibuy") return `اشترِ ${d.buy_qty ?? 1} و${get === 1 ? "القطعة التالية" : `${get} قطع تالية`} بخصم ${d.discount_value ?? 0}%`;
  return "توصيل مجاني لطلبك مع هذا المنتج";
}

/** The price of one option of a product, after her discount. */
export function optionPrice(store: Pick<OpenStore, "offers">, product: StoreProduct, option: StoreOption | undefined, now = Date.now()) {
  const base = option?.price ?? product.price;
  if (base == null) return null;
  return afterDiscount(base, storeOfferOn(store, product.id, now));
}

/** Sorted for the customer's choice. «featured» keeps her order (the catalogue's, which she arranged around). */
export function sortProducts(products: StoreProduct[], sort: SortKey | undefined, store?: Pick<OpenStore, "offers">) {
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
  | { key: string; kind: "picks" | "collections" | "offers" | "categories"; title: string; ids: string[] }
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
      for (const c of store.collections) out.push({ key: "collection:" + c.id, kind, title: c.name, ids: keep(c.product_ids) });
    } else if (kind === "offers") {
      const ids = store.products.filter((p) => storeOfferOn(store, p.id) || (p.regular_price != null && p.price != null && p.regular_price > p.price)).map((p) => p.id);
      out.push({ key: "offers", kind, title: SECTION_TITLES.offers, ids });
    } else {
      for (const c of categories) {
        out.push({ key: "category:" + c.id, kind, title: c.name, ids: store.products.filter((p) => p.category_id === c.id).map((p) => p.id) });
      }
    }
  }
  return out.filter((s) => s.ids.length >= (s.kind === "routines" ? 2 : 1));
}

/** The first picture of a product (or of an option, when one is chosen), for a card or a line in the cart. */
export function pictureOf(product: StoreProduct, option?: StoreOption) {
  const pick = (media: Media[]) => {
    const m = media.find((x) => x.kind === "image" || x.kind === "panorama") ?? media.find((x) => x.kind === "video" && x.thumb)
      ?? media.find((x) => x.kind === "spin360");
    return m ? (m.kind === "spin360" ? m.frames?.[0] : m.kind === "video" ? m.thumb ?? undefined : m.url) : undefined;
  };
  return (option && pick(option.media)) || pick(product.media);
}

/** «من 10:00 إلى 22:00». */
export const replyHoursText = (hours: StoreIdentity["reply_hours"]) => (hours?.from && hours?.to ? `ترد من ${hours.from} إلى ${hours.to}` : "");
