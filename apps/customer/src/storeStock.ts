// The guest read contains public purchase limits only. They are specific to one
// area and store revision. Never persist them with the reusable store copy.
import { cleanProductName } from "../../../packages/naturecare-ui/src/productName.ts";
import { catalogLimit } from "./cart.ts";
import type { OpenStore, StockTerms, StoreProduct, StoreRead } from "./model.ts";

export type StockRead =
  | { status: "ok"; revision: number; area: string; limits: Record<string, number>; terms?: Record<string, StockTerms> }
  | { status: "no_coverage" };

export function publicProduct(product: StoreProduct) {
  const name = cleanProductName(product.name);
  const deals = product.deals?.map(d => d.gift_name ? { ...d, gift_name: cleanProductName(d.gift_name) } : d);
  return name === product.name && !deals ? product : { ...product, name, ...(deals ? { deals } : {}) };
}

export function publicNames<T extends StoreRead>(read: T): T {
  return read.status === "open" ? { ...read, products: read.products.map(publicProduct) } : read;
}

/** A missing line may have been hidden during the read. It is not evidence of zero stock.
 * Refuse the mismatched response and allow the next catalogue refresh to reconcile it. */
export function atDestination(store: OpenStore, area: string, answer: StockRead): OpenStore | null {
  if (!answer || answer.status !== "ok" || answer.area !== area || answer.revision !== store.store.revision ||
      !answer.limits || typeof answer.limits !== "object" || Array.isArray(answer.limits)) return null;
  const limits = answer.limits;
  const products: StoreProduct[] = [];
  for (const p of store.products) {
    if (p.is_demo || p.price == null) { products.push(p); continue; }
    const cap = catalogLimit(p);
    const valid = (id: string) => Object.hasOwn(limits, id) && Number.isSafeInteger(limits[id]) && limits[id] >= 0 && limits[id] <= cap;
    if (p.options.length ? !p.options.every(o => valid(o.id)) : !valid(p.id)) return null;
    const options = p.options.map(o => ({ ...o, order_limit: limits[o.id], available: limits[o.id] > 0 }));
    const limit = options.length ? Math.max(...options.map(o => o.order_limit)) : limits[p.id];
    products.push({ ...p, options, order_limit: limit, available: limit > 0 });
  }
  return { ...store, products, stockArea: area, stockTerms: answer.terms };
}
