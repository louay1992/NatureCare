// A variant switch is one cart write, even if it combines two existing lines.
// Preview, application and undo all refer to the same immutable cart snapshot.
import { lineFor, lineKey, maxQty, type Cart, type CartAction, type CartLine } from "./cart.ts";
import { shipsTo } from "./catalog.ts";
import { offerProgress, productOffers, type OpenStore } from "./model.ts";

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
  const existingQty = existing?.qty ?? 0, qty = from.qty + existingQty, max = maxQty(product);
  if (qty > max) return { error: "limit", qty, max };
  const to = lineFor(store, product, optionId, qty);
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
export function cartSummary(cart: Cart, soldOut: string[], store: OpenStore, province?: string) {
  const products = new Map(store.products.map((p) => [p.id, p]));
  const blocked = new Set<string>(), excluded = new Set(soldOut);
  const count = new Map<string, number>(), last = new Map<string, string>();
  let total = 0, saved = 0, free = false;
  for (const line of cart.lines) {
    const key = lineKey(line), product = products.get(line.product_id);
    if (!product || !shipsTo(product, province)) {
      blocked.add(key);
      excluded.add(key);
    }
    if (excluded.has(key)) continue;
    total += line.price * line.qty;
    count.set(line.product_id, (count.get(line.product_id) ?? 0) + line.qty);
    last.set(line.product_id, key);
  }
  for (const [id, qty] of count) {
    const product = products.get(id)!;
    saved += offerProgress(store, product, qty).saving;
    if (productOffers(store, product).some((o) => o.source === "delivery")) free = true;
  }
  return { blocked, excluded: [...excluded], count, last, products, total, saved, free };
}
