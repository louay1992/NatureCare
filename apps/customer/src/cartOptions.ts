// A variant switch is one cart write, even if it combines two existing lines.
// Preview, application and undo all refer to the same immutable cart snapshot.
import { lineFor, lineKey, orderLimit, type Cart, type CartAction, type CartLine } from "./cart.ts";
import { shipsTo } from "./catalog.ts";
import type { OpenStore } from "./model.ts";
import { lineOffers } from "./lineOffers.ts";
import { quoteCart } from "./cartQuote.ts";

export type SwitchPlan = {
  before: Cart; after: Cart; from: CartLine; to: CartLine; existingQty: number;
};
export type SwitchResult = { error: "unavailable" | "unchanged" } | { error: "limit"; qty: number; max: number } | { plan: SwitchPlan };

export function planSwitch(cart: Cart, store: OpenStore, key: string, optionId: string, now = Date.now()): SwitchResult {
  const from = cart.lines.find((l) => lineKey(l) === key);
  const product = from && store.products.find((p) => p.id === from.product_id);
  const option = product?.options.find((o) => o.id === optionId);
  if (!from || !product?.available || !option?.available || cart.code !== store.store.code) return { error: "unavailable" };
  if (from.option_id === optionId) return { error: "unchanged" };
  const existing = cart.lines.find((l) => l.product_id === from.product_id && l.option_id === optionId);
  const existingQty = existing?.qty ?? 0, qty = from.qty + existingQty, max = orderLimit(product, optionId);
  if (qty > max) return { error: "limit", qty, max };
  const to = lineFor(store, product, optionId, qty, now);
  if (!to) return { error: "unavailable" };
  const lines = cart.lines.filter((l) => !existing || l !== from).map((l) => l === (existing ?? from) ? to : l);
  return { plan: { from, to, existingQty, before: cart, after: { ...cart, lines, updated_at: now } } };
}

export function switchAction(plan: SwitchPlan, undo = false, now = Date.now()): CartAction {
  return undo
    ? { type: "replace", expected: plan.after, cart: { ...plan.before, updated_at: now } }
    : { type: "replace", expected: plan.before, cart: plan.after };
}

/** A restricted product must not contribute to any total, free delivery or threshold. Keep the line visible
 *  until the customer explicitly removes it or changes the address. */
export function cartSummary(cart: Cart, soldOut: string[], store: OpenStore, province?: string, fee?: number | null, shipping = false) {
  const products = new Map(store.products.map((p) => [p.id, p]));
  const blocked = new Set<string>(), excluded = new Set(soldOut);
  const count = new Map<string, number>(), last = new Map<string, string>();
  const estimate = () => quoteCart(store, { ...cart, lines: cart.lines.filter(l => !excluded.has(lineKey(l))) },
    fee ?? 0, 0, Date.now(), shipping);
  let saved = 0;
  for (const line of cart.lines) {
    const key = lineKey(line), product = products.get(line.product_id);
    if (!product || !shipsTo(product, province) || (store.stockArea && line.qty > orderLimit(product, line.option_id))) {
      blocked.add(key);
      excluded.add(key);
    }
  }
  let quote = estimate();
  if (quote.blocked.length) {
    for (const key of quote.blocked) { blocked.add(key); excluded.add(key); }
    quote = estimate();
  }
  for (const line of cart.lines) {
    const key = lineKey(line);
    if (excluded.has(key)) continue;
    count.set(line.product_id, (count.get(line.product_id) ?? 0) + line.qty);
    last.set(line.product_id, key);
    const product = products.get(line.product_id)!;
    const offers = lineOffers(store, product, line.option_id, shipping);
    saved += offers.reduce((sum, offer) => sum + line.qty * (offer.perPiece ?? 0), 0);
  }
  const { subtotal, discount, free, gifts } = quote;
  return { blocked, threshold: quote.threshold, pending: quote.pending, excluded: [...excluded], count, last, products, subtotal, discount,
    total: Math.round((subtotal - discount) * 100) / 100, saved: Math.round((saved + discount) * 100) / 100, free, gifts };
}
