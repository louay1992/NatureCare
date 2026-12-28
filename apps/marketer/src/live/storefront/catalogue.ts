import { digits, type Catalog, type Place, type Product } from "../model.ts";
import { byOffer, expiredDiscount, offerOrder } from "./offers.ts";
import { cardAmounts } from "./cardPresentation.ts";
import { optionWords } from "./options.ts";

export type Sort = "default" | "new" | "popular" | "offers" | "low" | "high" | "name";
export type CatalogueDisplay = { view: "grid" | "list"; sort: Sort };
export type CatalogueFilters = { priceBase?: "piece" | "customer"; immediate?: boolean; onlyFavorites: boolean; minimum?: number; maximum?: number };

export const defaultDisplay: CatalogueDisplay = { view: "grid", sort: "default" };
export const defaultFilters: CatalogueFilters = { onlyFavorites: false };
export const sorts: { key: Sort; label: string }[] = [
  { key: "default", label: "ترتيب الكتالوج" },
  { key: "new", label: "الأحدث" },
  { key: "popular", label: "الأكثر طلباً" },
  // Time-limited discounts (phase 2): the live offers first, the soonest ending first.
  { key: "offers", label: "العروض أولاً" },
  { key: "low", label: "الأقل سعراً" },
  { key: "high", label: "الأعلى سعراً" },
  { key: "name", label: "اسم المنتج" },
];

// The automatic rankings (docs/offers-variants-plan.ar.md, phase 1; commerce_catalog since 20261207010000). The server
// sends a place among «الأكثر طلباً» and a «new» flag, never sales figures. An older cached catalogue has neither, and
// anything malformed counts as no ranking: nothing is then tagged, sorted ahead or offered.
/** The product's place among «الأكثر طلباً» (1 = the most ordered), or undefined when it has none. */
export const popularRank = (product: Product): number | undefined => {
  const rank = product.popular_rank;
  return typeof rank === "number" && Number.isSafeInteger(rank) && rank > 0 ? rank : undefined;
};
/** First published within the administration's «وصل حديثاً» window. */
export const isFresh = (product: Product) => product.fresh === true;

/** The sorts the sheet offers: a ranking or offers sort only when the catalogue holds it, and always the one in use. */
export function sortsFor(catalog: Catalog, current: Sort, now = Date.now()) {
  const holds = {
    new: catalog.products.some(isFresh), popular: catalog.products.some((item) => popularRank(item) != null),
    offers: catalog.products.some((item) => offerOrder(item, now) !== undefined),
  } as const;
  return sorts.filter(({ key }) => key === current || !(key === "new" || key === "popular" || key === "offers") || holds[key]);
}

export type RankingTag = { kind: "popular" | "new"; label: string; tone: "gold" | "brand"; rank?: number; accessibilityLabel: string };
const places = ["الأولى", "الثانية", "الثالثة"];
/** A card's tags, the best seller (gold) before «جديد» (green). The place shows for the first three only. A compact row
 * shows one tag, and the best seller wins; a rail leaves out the tag its own title already says. */
export function rankingTags(product: Product, { compact = false, omit }: { compact?: boolean; omit?: RankingTag["kind"] } = {}): RankingTag[] {
  const tags: RankingTag[] = [];
  const rank = popularRank(product);
  if (rank != null && omit !== "popular") {
    tags.push(rank <= places.length
      ? { kind: "popular", label: "الأكثر طلباً", tone: "gold", rank, accessibilityLabel: `الأكثر طلباً، المرتبة ${places[rank - 1]}` }
      : { kind: "popular", label: "الأكثر طلباً", tone: "gold", accessibilityLabel: "من الأكثر طلباً" });
  }
  if (isFresh(product) && omit !== "new") tags.push({ kind: "new", label: "جديد", tone: "brand", accessibilityLabel: "منتج جديد" });
  return compact ? tags.slice(0, 1) : tags;
}

/** A stable reorder by `key`, smallest first; products with the same key keep the catalogue's order. */
function stableBy(items: Product[], key: (product: Product) => number) {
  return items.map((product, index) => ({ product, index, key: key(product) }))
    .sort((a, b) => a.key - b.key || a.index - b.index).map((entry) => entry.product);
}
/** «الأحدث»: the new products first. */
export const byFresh = (items: Product[]) => stableBy(items, (product) =>
  isFresh(product) ? product.fresh_rank ?? Number.MAX_SAFE_INTEGER - 1 : Number.MAX_SAFE_INTEGER);
/** A visit from the new arrivals rail is a filter. The ordinary «الأحدث» sort keeps the entire catalogue. */
export function arrivalsOnly(catalog: Catalog): Catalog {
  return { ...catalog, products: byFresh(catalog.products.filter(isFresh)) };
}
/** «الأكثر طلباً»: the ranked products by place, then the rest. */
export const byRank = (items: Product[]) => stableBy(items, (product) => popularRank(product) ?? Number.MAX_SAFE_INTEGER);

export const fold = (value: string) => digits(value).toLowerCase()
  .replace(/[ً-ٰٟـ]/g, "").replace(/[أإآ]/g, "ا")
  .replace(/ى/g, "ي").replace(/ة/g, "ه").trim();

export const filterCount = (filter: CatalogueFilters) =>
  Number(filter.onlyFavorites) + Number(!!filter.immediate) + Number(filter.minimum != null || filter.maximum != null);

// Reuse Arabic normalization across successive keystrokes. Catalogues
// replace product objects on refresh, so old search documents can be collected.
const searchText = new WeakMap<Product, string>();
export function catalogueResults(catalog: Catalog, category: string, query: string, filter: CatalogueFilters, sort: Sort,
  favorites: ReadonlySet<string>, now = Date.now(), quote?: (product: Product) => { unavailable?: boolean }, profits?: Readonly<Record<string,number>>): Product[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  function matches(product: Product) {
    if (!terms.length) return true;
    // A family is found by its options' values too («500 مل», «وردي»).
    let haystack = searchText.get(product);
    if (haystack === undefined) {
      haystack = fold([product.name, product.description, product.summary, ...(product.tags ?? []), ...optionWords(product)].filter(Boolean).join(" "));
      searchText.set(product, haystack);
    }
    return terms.every((term) => haystack.includes(term));
  }
  const hasPriceFilter = filter.minimum != null || filter.maximum != null;
  // An unpriced product remains searchable for review. A cost must never
  // qualify as a sale price, or outrank one in either price ordering.
  const price = (p: Product) => filter.priceBase === "customer" && profits && !quote
    ? cardAmounts(p,profits[p.id],now)?.customer : p.price;
  const unavailable = (product: Product) => quote?.(product).unavailable || expiredDiscount(product, now) || price(product) == null;
  const matching = catalog.products.filter((product) =>
    (!category || product.category_id === category) &&
    (!filter.onlyFavorites || favorites.has(product.id)) &&
    (!hasPriceFilter || !unavailable(product)) &&
    (filter.minimum == null || price(product)! >= filter.minimum) &&
    (filter.maximum == null || price(product)! <= filter.maximum) &&
    matches(product),
  );
  if (sort === "new") return byFresh(matching);
  if (sort === "popular") return byRank(matching);
  if (sort === "offers") return byOffer(matching, now);
  if (sort === "low") return stableBy(matching, (product) => unavailable(product) ? Infinity : price(product)!);
  if (sort === "high") return stableBy(matching, (product) => unavailable(product) ? Infinity : -price(product)!);
  if (sort === "name") matching.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  return matching;
}

export function priceBound(raw: string) {
  const value = digits(raw.trim());
  if (!value) return undefined;
  if (!/^\d+(?:\.\d{1,2})?$/.test(value) || !Number.isSafeInteger(Math.round(Number(value) * 100))) {
    throw new Error("أدخلي سعراً صالحاً بالليرة السورية.");
  }
  return Number(value);
}

export function categoryCover(place: Place) {
  const uri = (place as Place & { image_url?: string }).image_url;
  return typeof uri === "string" && uri.startsWith("https://") ? uri : undefined;
}
