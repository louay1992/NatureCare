// «توفير الزبونة بالعروض» (owner, 8 December 2026): the customer's usual price of every piece she receives, less what she
// pays for those pieces after the offers, before the fees. The kit's customerSavings holds the rule; this file gives it
// the cart's lines, predicted from the catalogue the way the server will quote them, and the review's quote, so both
// screens count the same benefits once each:
//  - a bundle («باقة») first: every whole set at its parts' prices with her profit, against their regular prices;
//  - a free-piece offer at its condition: 1+1 and 2+1 sell their paid pieces at the regular price (no discount) and the
//    free pieces at 0, worth the same usual price; a gift keeps its product's discount and brings its gift at 0, worth the
//    gift's catalogue price;
//  - a half-price piece («2+1 بنصف السعر»): the paid pieces at the regular price, the reduced ones at the offer's rate;
//  - otherwise the discount, if any; a line sold without the offer («إزالة العرض») saves nothing.
// Tested in apps/marketer/tests/savings.test.ts.
import type { Catalog, Item } from "../model.ts";
import { comboSets, dealPieces, readCombos } from "../../../../../packages/naturecare-ui/src/deals.ts";
import { customerSavings, type SavingsLine } from "../../../../../packages/naturecare-ui/src/savings.ts";
import { cartFree } from "./freeOffers.ts";
import { productHalf } from "./dealOffers.ts";
import { liveOffer } from "./offers.ts";
import { productIndex } from "./options.ts";

const cents = (n: number) => Math.round(n * 100) / 100;

/** The customer's usual unit price of a product in the catalogue (its regular price while a discount runs), without a
 *  marketer's profit: the worth of a gift or a basket gift no line of the order sells. */
export function catalogRegular(catalog: Catalog, now = Date.now()) {
  const byId = productIndex(catalog);
  return (productId: string) => {
    const product = byId.get(productId);
    return product ? liveOffer(product, now)?.regular ?? product.price : undefined;
  };
}

/** The cart's lines as the server will price them, for customerSavings. */
export function cartSavingLines(items: readonly Item[], catalog: Catalog, now = Date.now()): SavingsLine[] {
  const byId = productIndex(catalog);
  const lines: SavingsLine[] = [];
  const left = new Map<string, number>();
  for (const item of items) if (item.offer !== false) left.set(item.product_id, (left.get(item.product_id) ?? 0) + item.qty);
  const profitOf = (productId: string) => items.find((item) => item.product_id === productId)?.profit ?? 0;
  for (const combo of readCombos(catalog.combos, now)) {
    const avail = [...left].map(([product_id, qty]) => ({ product_id, qty }));
    const sets = Math.min(comboSets(combo, avail), combo.remaining ?? Infinity);
    if (!(sets > 0)) continue;
    for (const part of combo.parts) {
      const profit = profitOf(part.product_id);
      left.set(part.product_id, (left.get(part.product_id) ?? 0) - part.qty * sets);
      lines.push({ product_id: part.product_id, qty: part.qty * sets, unit_price: cents(part.price + profit),
        offer: { kind: "combo", role: "combo", regular_unit_price: cents(part.regular_price + profit) } });
    }
  }
  for (const item of items) {
    const product = byId.get(item.product_id);
    if (!product) continue;
    let qty = item.qty;
    if (item.offer !== false) {
      qty = Math.min(qty, left.get(item.product_id) ?? 0);
      left.set(item.product_id, (left.get(item.product_id) ?? 0) - qty);
    }
    if (!(qty > 0)) continue;
    const regular = cents((liveOffer(product, now)?.regular ?? product.price) + item.profit);
    const price = cents(product.price + item.profit);
    const sold = { ...item, qty };
    const free = cartFree(product, sold, now);
    if (free?.line && free.free > 0) {
      lines.push({ product_id: product.id, qty, unit_price: free.bundle ? regular : price, offer: { role: "paid", regular_unit_price: regular } });
      lines.push({ product_id: free.line.product_id, qty: free.line.qty, unit_price: 0, offer: { role: "free" } });
      continue;
    }
    const half = item.offer === false ? undefined : productHalf(product, now);
    const reduced = half ? dealPieces(half, qty) : 0;
    if (half && reduced > 0) {
      const base = liveOffer(product, now)?.regular ?? product.price;
      // A team rounds the discounted unit independently. Discounting its rounded regular price
      // a second time can give a different result. Personal sales keep the usual calculation.
      const reducedBase = half.team_price ?? base * (1 - half.discount_value / 100);
      lines.push({ product_id: product.id, qty: qty - reduced, unit_price: regular, offer: { role: "paid", regular_unit_price: regular } });
      lines.push({ product_id: product.id, qty: reduced, unit_price: cents(reducedBase + item.profit),
        offer: { role: "half", regular_unit_price: regular } });
      continue;
    }
    lines.push({ product_id: product.id, qty, unit_price: item.offer === false ? regular : price, offer: { regular_unit_price: regular } });
  }
  return lines;
}

/** The cart's estimate of what the customer saves on the offers (the basket tier's discount comes with the review). */
export const cartSavingsOf = (items: readonly Item[], catalog: Catalog, now = Date.now()) =>
  customerSavings(cartSavingLines(items, catalog, now), { regularOf: catalogRegular(catalog, now) });

/** The review's saving, from the server's quote: its lines and the basket tier's order discount (free delivery is a fee). */
export function quoteSavings(q: { items: readonly SavingsLine[]; discount?: number | null; delivery_discount?: number | null }, catalog: Catalog, now = Date.now()) {
  return customerSavings(q.items, { regularOf: catalogRegular(catalog, now), orderDiscount: q.discount ?? 0 });
}
