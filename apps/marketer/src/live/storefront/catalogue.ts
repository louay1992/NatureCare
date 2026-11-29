import { digits, type Catalog, type Place, type Product } from "../model.ts";

export type Sort = "default" | "low" | "high" | "name";
export type CatalogueDisplay = { view: "grid" | "list"; sort: Sort };
export type CatalogueFilters = { onlyFavorites: boolean; minimum?: number; maximum?: number };

export const defaultDisplay: CatalogueDisplay = { view: "grid", sort: "default" };
export const defaultFilters: CatalogueFilters = { onlyFavorites: false };
export const sorts: { key: Sort; label: string }[] = [
  { key: "default", label: "ترتيب الكتالوج" },
  { key: "low", label: "الأقل سعراً" },
  { key: "high", label: "الأعلى سعراً" },
  { key: "name", label: "اسم المنتج" },
];

export const fold = (value: string) => digits(value).toLowerCase()
  .replace(/[ً-ٰٟـ]/g, "").replace(/[أإآ]/g, "ا")
  .replace(/ى/g, "ي").replace(/ة/g, "ه").trim();

export const filterCount = (filter: CatalogueFilters) =>
  Number(filter.onlyFavorites) + Number(filter.minimum != null || filter.maximum != null);

export function catalogueResults(catalog: Catalog, category: string, query: string, filter: CatalogueFilters, sort: Sort, favorites: ReadonlySet<string>): Product[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  function matches(product: Product) {
    if (!terms.length) return true;
    const haystack = fold([product.name, product.description, product.summary, ...(product.tags ?? [])].filter(Boolean).join(" "));
    return terms.every((term) => haystack.includes(term));
  }
  const matching = catalog.products.filter((product) =>
    (!category || product.category_id === category) &&
    (!filter.onlyFavorites || favorites.has(product.id)) &&
    (filter.minimum == null || product.price >= filter.minimum) &&
    (filter.maximum == null || product.price <= filter.maximum) &&
    matches(product),
  );
  if (sort === "low") matching.sort((a, b) => a.price - b.price);
  if (sort === "high") matching.sort((a, b) => b.price - a.price);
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
