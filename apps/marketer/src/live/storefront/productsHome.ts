// The entry of the «المنتجات» tab (owner's catalogue brief, 5 December 2026): one banner, a row of category circles,
// a named section and a two-column grid. Everything shown comes from the catalogue as the server sends it: categories
// in their position order, products in the catalogue's order, and the administration's published collections.
import type { Catalog, Collection, Place, Product } from "../model.ts";
import { fold } from "./catalogue.ts";

/** Only secure web addresses are drawn (the same rule as the rest of the catalogue). */
const safeUrl = (uri: unknown): uri is string => typeof uri === "string" && uri.startsWith("https://");

const firstImage = (product: Product) => product.media.find((media) => media.kind === "image" && safeUrl(media.url));
/** The card's picture: the small copy when the server made one, else the full picture. */
export const cardImage = (product: Product) => {
  const cover = firstImage(product);
  return cover ? (safeUrl(cover.thumb) ? cover.thumb! : cover.url) : undefined;
};
/** The full picture (the banner draws it large). */
export const fullImage = (product: Product) => firstImage(product)?.url;

export type CategoryCircle = { id: string; name: string; image?: string; count: number };

/** The first four categories in catalogue order, then «المزيد» when there are more. A category chosen beyond the first
 * four (from the directory) takes the fourth place, so the active one is always in the row. */
export function categoryRow(catalog: Catalog, selected: string, visible = 4): { items: CategoryCircle[]; more: boolean } {
  const counts = new Map<string, { count: number; image?: string }>();
  for (const product of catalog.products) {
    const known = counts.get(product.category_id);
    counts.set(product.category_id, { count: (known?.count ?? 0) + 1, image: known?.image ?? cardImage(product) });
  }
  const circle = (place: Place): CategoryCircle => ({
    id: place.id, name: place.name, count: counts.get(place.id)?.count ?? 0,
    image: (safeUrl(place.image_url ?? undefined) ? place.image_url! : undefined) ?? counts.get(place.id)?.image,
  });
  const places = catalog.categories;
  const head = places.slice(0, visible);
  const chosen = places.findIndex((place) => place.id === selected);
  if (chosen >= visible) head[visible - 1] = places[chosen];
  return { items: head.map(circle), more: places.length > visible };
}

const collectionItems = (catalog: Catalog, collection: Collection) => {
  const byId = new Map(catalog.products.map((product) => [product.id, product]));
  return collection.product_ids.map((id) => byId.get(id)).filter((item): item is Product => !!item);
};
/** The first published collection that still has a product she can sell (the server sends them in its own order). */
const featured = (catalog: Catalog) => (catalog.collections ?? []).find((item) => collectionItems(catalog, item).length > 0);

export type HomeBanner = {
  kind: "collection" | "product"; id: string; title: string; body?: string; image?: string; action: string; eyebrow: string;
};

/** What the banner shows, and what its button opens: the administration's collection (its cover, else its first
 * product's picture), else a real product with a picture under its own name. Nothing is invented. */
export function homeBanner(catalog: Catalog): HomeBanner | undefined {
  const collection = featured(catalog);
  if (collection) {
    const items = collectionItems(catalog, collection);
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
 * «الأكثر طلباً» is never used: the catalogue carries no sales ranking. */
export function sectionTitle(catalog: Catalog, category: string): { title: string; collection?: string } {
  if (category) return { title: catalog.categories.find((place) => place.id === category)?.name ?? "المنتجات", collection: undefined };
  const collection = featured(catalog);
  return collection ? { title: collection.name, collection: collection.id } : { title: "المنتجات", collection: undefined };
}

/** The grid under the title, in the catalogue's order. A search inside a category stays in it; a search at the entry
 * looks through the whole catalogue (past the collection the title names), by name, text, tags or category. */
export function homeProducts(catalog: Catalog, category: string, query: string): Product[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const { collection } = sectionTitle(catalog, category);
  const chosen = collection && !terms.length ? (catalog.collections ?? []).find((item) => item.id === collection) : undefined;
  const base = category ? catalog.products.filter((item) => item.category_id === category)
    : chosen ? collectionItems(catalog, chosen) : catalog.products;
  if (!terms.length) return base;
  const names = new Map(catalog.categories.map((place) => [place.id, place.name]));
  return base.filter((item) => {
    const haystack = fold([item.name, item.description, item.summary, names.get(item.category_id), ...(item.tags ?? [])].filter(Boolean).join(" "));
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
