// «أسعاري»: what needs her eye, from the same prices the server holds. One row per product, never per option.
import type { Catalog, Product } from "../model.ts";
import { savedBeforeOffer, sellerUnits, type SellerDesk } from "./desk.ts";

export type Group = "waiting" | "pinned" | "high" | "priced";
export type PricedRow = { card: Product; ids: string[]; pinned: boolean; low: number | null; high: number | null; from: number; to: number };

export function priceGroups(d: SellerDesk, catalog: Pick<Catalog, "products">): Record<Group, PricedRow[]> {
  const cards = new Map(catalog.products.map(p => [p.id, p])), rows = new Map<string, PricedRow & { missing: boolean; alarm: boolean }>();
  for (const u of sellerUnits(catalog, d.guidance)) {
    if (!u.available || savedBeforeOffer(d, u)) continue;
    const [amount = null, pinned = false] = d.prefs[u.id] ?? [];
    // A saved zero is her choice, not a missing price: it stays out of «بحاجة لتسعير» and is listed as priced.
    const row = rows.get(u.card) ?? { card: cards.get(u.card)!, ids: [], pinned: false, low: null, high: null, from: u.price, to: u.price, missing: false, alarm: false };
    rows.set(u.card, row);
    row.from = Math.min(row.from, u.price); row.to = Math.max(row.to, u.price);
    if (amount === null) { row.missing = true; continue; }
    row.ids.push(u.id);
    row.low = Math.min(row.low ?? amount, amount); row.high = Math.max(row.high ?? amount, amount);
    if (pinned) row.pinned = true;
    if (amount > u.cap || u.high(amount)) row.alarm = true;
  }
  const all = [...rows.values()];
  return { waiting: all.filter(r => r.missing), pinned: all.filter(r => r.pinned), high: all.filter(r => r.alarm), priced: all.filter(r => !r.missing) };
}
