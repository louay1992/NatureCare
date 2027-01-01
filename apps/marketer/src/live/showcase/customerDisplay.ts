// Read-only storefront projection used by the gallery, its product sheet and both preview bridges.
// Never change catalogue objects. The pricing editor still needs every SKU, including rejected ones.
import type { Catalog, Product, ProductOption } from "../model";
import { cleanProductName } from "../../../../../packages/naturecare-ui/src/productName.ts";
import { holdingOffers, previewOffer, type ShowcaseOffer, type ShowcaseDraft, type ShowcaseLine, type ShowcaseOfferCheck, type ShowcaseStore } from "../../../../../packages/naturecare-ui/src/showcase.ts";

export function displayCatalog(catalog: Catalog): Catalog {
  const products = catalog.products.map(p => {
    const name = cleanProductName(p.family?.name || p.name);
    const family = p.family && { ...p.family, name };
    const options = p.options?.map(o => ({ ...o, name: name + " · " + o.option_value }));
    return !family && !options && name === p.name ? p : { ...p, name, family, options };
  });
  return { ...catalog, products };
}

const priced = (p: number | null): p is number => p != null && Number.isFinite(p) && p >= 0;

// The family representative can be the only option without a price. Use the cheapest
// admitted option for the card as store_card does, never the first member's profit.
export function displayLine(line: ShowcaseLine, card: Product) {
  const admitted = new Map<string, number>();
  if (!card.options?.length) {
    return !line.skus.length && priced(line.customer_price) ? { line, admitted } : null;
  }
  const available = new Set(card.options.map(o => o.id));
  const rows = line.skus.length ? line.skus : [{ ...line, ok: card.options.length === 1 }];
  let lowest: ShowcaseLine | null = null;
  for (const row of rows) {
    if (!row.ok || !available.has(row.id) || !priced(row.customer_price)) continue;
    admitted.set(row.id, row.customer_price);
    if (!lowest || row.customer_price < lowest.customer_price!) {
      lowest = { ...line, price: row.price, customer_price: row.customer_price, profit: row.profit };
    }
  }
  return lowest ? { line: lowest, admitted } : null;
}

export function displayOptions(options: ProductOption[], line: ShowcaseLine, editing: boolean) {
  if (editing) return options;
  return options.filter(o => line.skus.length
    ? line.skus.some(s => s.id === o.id && s.ok && priced(s.customer_price))
    : options.length === 1 && o.id === line.id && priced(line.customer_price));
}

// A family card has a minimum price. A selected variant must use its own price and
// profit for the discount, even when the user changes to a costlier colour or size.
export function selectedPrice(line: ShowcaseLine, optionId: string, offer?: ShowcaseOffer) {
  const sku = line.skus.find(o => o.id === optionId);
  if (line.skus.length && !sku) return null;
  const selected = sku ? { ...line, price: sku.price, customer_price: sku.customer_price, profit: sku.profit } : line;
  return offer?.kind === "discount" ? previewOffer(offer, selected).offer_price ?? selected.customer_price : selected.customer_price;
}

// A formerly valid check can still be on the screen during a save. Draft copies, paused,
// expired and withdrawn gifts must never displace the live offer of the original product.
export function displayOffers(draft: ShowcaseDraft, checks: ShowcaseOfferCheck[], shown: ReadonlySet<string>, now: number) {
  return holdingOffers(draft, checks).filter(o =>
    !o.paused && !o.draft && (!o.ends_at || Date.parse(o.ends_at) > now)
    && shown.has(o.product_id)
    && (o.kind !== "gift" || !!o.gift_product_id && shown.has(o.gift_product_id)));
}

export type CustomerThreshold = { title: string; min: number; kind: "amount" | "percent" | "none"; value: number; free_delivery: boolean };
export type PreviewSource = Pick<ShowcaseStore, "code" | "status" | "published_revision">;

export function publicPreviewKey(store: PreviewSource | undefined) {
  return store?.status === "active" && store.published_revision > 0 && /^[A-Z0-9]{5,12}$/.test(store.code)
    ? store.code + ":" + store.published_revision : null;
}

// Seller basket tiers are a different programme. Forward only public customer thresholds from
// this open store and this exact published revision; no seller identity, photos or tokens.
export function readCustomerThresholds(value: unknown, expected: string): CustomerThreshold[] | undefined {
  if (!value || typeof value !== "object") return;
  const { status, store, thresholds } = value as { status?: string; store?: { code?: string; revision?: number }; thresholds?: unknown };
  if (status !== "open" || !store?.code || store.code + ":" + store.revision !== expected || !Array.isArray(thresholds)) return;
  const result: CustomerThreshold[] = [];
  for (const tier of thresholds) {
    if (!tier || typeof tier !== "object") return;
    const { title, min, kind, value, free_delivery } = tier;
    if (typeof title !== "string" || !title.trim() || !Number.isFinite(min) || min <= 0 || typeof free_delivery !== "boolean"
      || !Number.isFinite(value) || value < 0 || (kind !== "none" && kind !== "amount" && kind !== "percent")
      || (kind === "percent" && value > 100) || (kind === "none" && (value !== 0 || !free_delivery))) return;
    result.push({ title, min, kind, value, free_delivery });
  }
  return result.sort((a, b) => a.min - b.min);
}
