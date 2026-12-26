// The entry of the «المنتجات» tab (owner's catalogue brief, 5 December 2026): one banner, a row of category circles,
// a named section and a two-column grid. Everything shown comes from the catalogue as the server sends it: categories
// in their position order, products in the catalogue's order, and the administration's published collections.
import type { Catalog, Place, Product } from "../model.ts";
import { byRank, fold, isFresh, popularRank, type Sort } from "./catalogue.ts";
import { offerProducts } from "./offers.ts";

/** Only secure web addresses are drawn (the same rule as the rest of the catalogue). */
const safeUrl = (uri: unknown): uri is string => typeof uri === "string" && uri.startsWith("https://");

const firstImage = (product: Product) => product.media.find((media) => media.kind === "image" && safeUrl(media.url));
/** The card's picture: the small copy when the server made one, else the full picture. */
export const cardImage = (product: Product) => {
  const cover = firstImage(product);
  return cover ? (safeUrl(cover.thumb) ? cover.thumb! : cover.url) : undefined;
};
// The uploader scales the long side to 480. Never enlarge a thumbnail to cover a dense tile.
export function previewUrl(product: Product, widthPx: number, heightPx: number, cover: boolean) {
  const media = firstImage(product);
  if (!media || !safeUrl(media.thumb ?? undefined) || !media.width || !media.height) return undefined;
  const scale = (cover ? Math.max : Math.min)(widthPx / media.width, heightPx / media.height);
  return scale * Math.max(media.width, media.height) <= 480 ? media.thumb! : undefined;
}

/** The full picture (the banner draws it large). */
export const fullImage = (product: Product) => firstImage(product)?.url;

// The shortcut rail deliberately uses the first product, even when it has no photo.
export function categorySummary<T extends { category_id: string }>(products: readonly T[]) {
  const summaries = new Map<string, { first: T; count: number }>();
  for (const product of products) {
    const id = product.category_id;
    const existing = summaries.get(id);
    if (existing) existing.count++;
    else summaries.set(id, { first: product, count: 1 });
  }
  return summaries;
}

export type CategoryCircle = { id: string; name: string; image?: string; count: number };

/** Keep server order and counts for the rail, search chips and directory. */
export function categoryRow(catalog: Catalog) {
  const counts = categorySummary(catalog.products);
  const items: CategoryCircle[] = catalog.categories.map(place => ({
    id: place.id, name: place.name, count: counts.get(place.id)?.count ?? 0,
    image: safeUrl(place.image_url) ? place.image_url : undefined,
  }));
  return { items };
}

export function illustration(name: string) {
  const text = fold(name);
  if (/تنظيف|تقشير|غسول/.test(text)) return "cleanse";
  if (/سيروم/.test(text)) return "serum";
  if (/مجموعات|روتين/.test(text)) return "set";
  if (/الجسم/.test(text)) return "body";
  if (/الخاصه|الحميمه/.test(text)) return "private";
  if (/الصحه|العافيه/.test(text)) return "health";
  const mark = categoryMark(name);
  return mark === "skin" ? "cream" : mark;
}

// Each immutable catalogue gets one index. A replacement releases the old
// rows and their folded search strings when its last screen is gone.
const indexes = new WeakMap<Catalog, ReturnType<typeof indexProducts>>();
function indexProducts(catalog: Catalog) {
  const byId = new Map<string, Product>();
  const groups = new Map<string, Product[]>();
  for (const p of catalog.products) {
    byId.set(p.id, p);
    const group = groups.get(p.category_id);
    if (group) group.push(p); else groups.set(p.category_id, [p]);
  }
  const names = new Map(catalog.categories.map(c => [c.id, c.name]));
  const words = new Map<Product, string>();
  const collection = catalog.collections?.find(c => c.product_ids.some(id => byId.has(id)));
  const featuredItems = collection?.product_ids.map(id => byId.get(id)).filter((p): p is Product => !!p);
  return { groups, collection, featuredItems, search(p: Product) {
    let value = words.get(p);
    if (value === undefined) {
      value = fold([p.name, p.description, p.summary, names.get(p.category_id), ...(p.tags ?? [])].filter(Boolean).join(" "));
      words.set(p, value);
    }
    return value;
  } };
}
function indexFor(catalog: Catalog) {
  let value = indexes.get(catalog);
  if (!value) { value = indexProducts(catalog); indexes.set(catalog, value); }
  return value;
}

export type HomeBanner = {
  kind: "collection" | "product"; id: string; title: string; body?: string; image?: string; action: string; eyebrow: string;
};

/** What the banner shows, and what its button opens: the administration's collection (its cover, else its first
 * product's picture), else a real product with a picture under its own name. Nothing is invented. */
export function homeBanner(catalog: Catalog): HomeBanner | undefined {
  const { collection } = indexFor(catalog);
  if (collection) {
    const items = indexFor(catalog).featuredItems ?? [];
    const cover = safeUrl(collection.cover ?? undefined) ? collection.cover! : items.map(fullImage).find(Boolean);
    return { kind: "collection", id: collection.id, title: collection.name, body: collection.description?.trim() || undefined, image: cover,
      action: "اكتشفي المجموعة", eyebrow: collection.kind === "campaign" ? "حملة" : "مختارات" };
  }
  const product = catalog.products.find((item) => fullImage(item));
  if (!product) return undefined;
  const category = catalog.categories.find((place) => place.id === product.category_id)?.name;
  return { kind: "product", id: product.id, title: product.name, body: product.summary?.trim() || undefined, image: fullImage(product),
    action: "عرض المنتج", eyebrow: category ?? "من الكتالوج" };
}

/** The section's name says what the grid holds: the chosen category, the administration's collection, or the catalogue.
 * «الأكثر طلباً» and «وصل حديثاً» are never its name: they are the rails above it (homeRails), from the server's ranking. */
export function sectionTitle(catalog: Catalog, category: string): { title: string; collection?: string } {
  if (category) return { title: catalog.categories.find((place) => place.id === category)?.name ?? "المنتجات", collection: undefined };
  const { collection } = indexFor(catalog);
  return collection ? { title: collection.name, collection: collection.id } : { title: "المنتجات", collection: undefined };
}

/** Server-ranked families, preserving catalogue order with older servers. */
export const newArrivals = (catalog: Catalog) => catalog.products.filter(isFresh)
  .sort((a, b) => (a.fresh_rank ?? Number.MAX_SAFE_INTEGER) - (b.fresh_rank ?? Number.MAX_SAFE_INTEGER));
/** «الأكثر طلباً»: the ranked products by their place, the most ordered first. */
export const bestSellers = (catalog: Catalog) => byRank(catalog.products.filter((product) => popularRank(product) != null));

/** «آخر 30 يوماً»: the window a ranking covers, counted in Arabic, or nothing when the catalogue does not say. */
export function rankingWindow(days: number | undefined): string | undefined {
  if (typeof days !== "number" || !Number.isSafeInteger(days) || days < 1) return undefined;
  if (days === 1) return "آخر يوم";
  if (days === 2) return "آخر يومين";
  const last = days % 100;
  return `آخر ${days} ${last >= 3 && last <= 10 ? "أيام" : last >= 11 ? "يوماً" : "يوم"}`;
}

/** «own»: a rail of the marketer's own showcase (her picks or a collection of hers, showcaseGalleryModel), told apart by `id`. */
/** `routine`: one of her routines in the customer showcase, drawn by the showcase itself as numbered steps (ProductsHome's
 *  `ownBlock`), not as a row of cards. */
export type HomeRail = { key: "offers" | "new" | "popular" | "own" | "routine"; id?: string; title: string; sort: Sort; items: Product[]; total: number; window?: string;
  /** The product whose photo is the cover of her collection. */
  cover?: Product };
/** The entry's rails above its grid, «عروض محدودة» (phase 2, the soonest ending first), then «وصل حديثاً» and
 * «الأكثر طلباً», each a preview of at most `limit` products whose «عرض الكل» opens the full list in its own sort. A rail
 * with nothing in it is left out (no empty placeholder). */
/** The id an own rail's «عرض الكل» opens in the full list (its products as a collection of the gallery's catalogue). */
export const railCollection = (key: string) => `showcase:${key}`;

export function homeRails(catalog: Catalog, limit = 10, now = Date.now()): HomeRail[] {
  const rails: HomeRail[] = [];
  const offers = offerProducts(catalog, now);
  if (offers.length) rails.push({ key: "offers", title: "عروض محدودة", sort: "offers", items: offers.slice(0, limit), total: offers.length });
  const fresh = newArrivals(catalog);
  if (fresh.length) rails.push({ key: "new", title: "وصل حديثاً", sort: "new", items: fresh.slice(0, limit), total: fresh.length, window: rankingWindow(catalog.rankings?.new_days) });
  const popular = bestSellers(catalog);
  if (popular.length) rails.push({ key: "popular", title: "الأكثر طلباً", sort: "popular", items: popular.slice(0, limit), total: popular.length, window: rankingWindow(catalog.rankings?.popular_days) });
  return rails;
}

/** A rail card's width: as many whole cards as the grid has columns, and part of the next at the edge, so the row reads
 * as one to swipe (with one grid column, one card and a clear part of the next). */
export function railCardWidth(width: number, columns: number, gutter: number, gap = 10) {
  const shown = columns === 1 ? 1.6 : columns + 0.4;
  return Math.floor((width - gutter * 2 - gap * Math.floor(shown)) / shown);
}

/** The two edge fades of the home tab's «من الكتالوج» rail: `moved` once she has swiped away from the first product (the
 * fade at the right), `more` while products remain beyond the left edge. The rail reports its offset about 30 times a
 * second while she swipes, and keeping that number in state re-rendered the whole home screen (KPIs, task cards, follow
 * rows) at that rate, for two booleans that flip about once a gesture. So the offset stays in a ref and only these flags
 * are state: the same object comes back while neither flips, and React skips the render (as toolbarFlags does for the
 * orders list). Web reports RTL offsets as negative numbers, so only the distance counts. */
export type RailEdges = { moved: boolean; more: boolean };

export function railEdges(prev: RailEdges, offset: number, width: number, content: number): RailEdges {
  const travelled = Math.abs(offset);
  const moved = travelled > 1, more = content > width + 1 && travelled < content - width - 1;
  return prev.moved === moved && prev.more === more ? prev : { moved, more };
}

/** The rails' first arrival, one wave (choreograph): the cards rise into place from the right, in reading order, with
 * shrinking gaps (45, 35, 25ms) so it reads as a wave rather than a queue; only the first four move apart and the rest
 * arrive with the fourth. Each later card travels less and settles sooner; the second rail starts one stagger behind the
 * first and rises less. Kit tokens (motion.ts): duration.enter for the lead, duration.stagger between steps. */
export function railEntrance(rail: number, card: number, enter = 280, stagger = 45) {
  const steps = [0, 1, 1.78, 2.33];
  const step = Math.min(card, steps.length - 1);
  return { delay: Math.round((rail + steps[step]) * stagger), duration: enter - step * 20, rise: (rail ? 8 : 10) - step };
}

/** The grid under the title, in the catalogue's order. A search inside a category stays in it; a search at the entry
 * looks through the whole catalogue (past the collection the title names), by name, text, tags or category. */
export function homeProducts(catalog: Catalog, category: string, query: string): Product[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const index = indexFor(catalog);
  const base = category ? index.groups.get(category) ?? [] : (!terms.length && index.featuredItems) || catalog.products;
  if (!terms.length) return base;
  return base.filter((item) => {
    const haystack = index.search(item);
    return terms.every((term) => haystack.includes(term));
  });
}

/** Where the search field looks: every product at the entry, the chosen category's products inside it. */
export function searchScope(catalog: Catalog, category: string): { kind: "catalogue" | "category"; placeholder: string } {
  if (!category) return { kind: "catalogue", placeholder: "ابحثي عن منتج" };
  const name = catalog.categories.find((place) => place.id === category)?.name;
  return { kind: "category", placeholder: name ? `ابحثي في ${name}` : "ابحثي في المنتجات" };
}

/** Packaging photos are mostly tall or square: they are contained over a soft copy of themselves, so the label is never
 * cut. Only a clearly wide picture fills the frame. Unknown sizes are treated as packaging. */
export function imageFit(size: { width?: number | null; height?: number | null }): "contain" | "cover" {
  const { width, height } = size;
  if (!width || !height || width <= 0 || height <= 0) return "contain";
  return width / height >= 1.25 ? "cover" : "contain";
}

/** The entry's sizes for this window. The banner sits close to both edges at about 1.6:1, but never taller than a quarter
 * of the window, so on a 390 × 844 phone the banner, the circles and the first two cards with their buttons are all in
 * view before scrolling. A wide window (a foldable opened) keeps it a banner rather than a strip. One column on a very
 * narrow window or at large text. */
export function homeLayout(width: number, height: number, fontScale: number) {
  const columns = width < 340 || fontScale > 1.25 ? 1 : width >= 900 ? 4 : width >= 650 ? 3 : 2;
  const gutter = width <= 360 ? 10 : width >= 600 ? 16 : 12;
  const inner = width - gutter * 2;
  const banner = Math.round(width >= 600 ? Math.min(inner / 2.6, 280, Math.max(140, height * 0.3)) : Math.min(inner / 1.6, Math.max(150, height * 0.25)));
  const circle = Math.round(Math.min(72, Math.max(52, width * 0.155)));
  return { columns, gutter, banner, circle };
}

/** The entry's search also names the categories whose name holds every word typed (accents and letter forms folded). */
export function matchCategories(catalog: Catalog, query: string): Place[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return catalog.categories.filter((place) => terms.every((term) => fold(place.name).includes(term)));
}

export type CategoryMark = "slim" | "teeth" | "supplements" | "makeup" | "sun" | "skin" | "hair" | "leaf";
const marks: [CategoryMark, string[]][] = [
  ["slim", ["تنحيف", "رشاقه", "وزن"]], ["teeth", ["اسنان", "الفم"]], ["supplements", ["متممات", "فيتامين", "غذائي"]],
  ["makeup", ["مكياج", "تجميل"]], ["sun", ["شمس", "واقي"]], ["skin", ["بشره", "سيروم", "وجه"]], ["hair", ["شعر"]],
];
/** The mark drawn in a category's circle when neither the category nor its products have a picture. */
export function categoryMark(name: string): CategoryMark {
  const folded = fold(name);
  return marks.find(([, words]) => words.some((word) => folded.includes(word)))?.[0] ?? "leaf";
}
