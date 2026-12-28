// The product page's price card (owner's brief, 7 December 2026): «سعر المنتج + ربحك = سعر الزبون», one row read right
// to left. The figures come from the same rules as the cart and the order review (purchasePreview / linePreview: the
// product's price for her, the cap, the rounding to cents), so the card, the action bar, the cart and the review always
// agree for the same inputs. Pure, tested in tests/product-details.test.ts.
import { formatMoney } from "../../design/format.ts";
import { cents, digits, type Product } from "../model.ts";
import { purchasePreview } from "./pricing.ts";

export type PriceEquation = {
  /** The product's price for her, before her profit: the price the line sells at (the regular price for a paid bundle
   *  or a line sold without its offer). */
  base: number;
  /** Her profit for one piece; null while the field is empty, unreadable or above the cap. */
  profit: number | null;
  /** The customer's price for one piece; null whenever the profit is not valid (the card shows «—»). */
  unit: number | null;
  /** The customer's price for every piece (unit × quantity), before delivery. */
  total: number | null;
  /** Why there is no price (next to the field), or "". */
  problem: string;
};

/** `line` is the screen's own preview when it has one (linePreview: a bundle's unit uses the regular price); without
 *  it the plain rule applies. */
export function priceEquation(product: Product, qty: number, typed: string,
  line?: { unit?: number; profit?: number; total?: number; problem?: string }): PriceEquation {
  const plain = purchasePreview(product, qty, typed);
  const unit = line?.unit ?? plain.unit;
  const profit = line?.profit ?? plain.line?.profit;
  if (unit == null || profit == null) return { base: product.price, profit: null, unit: null, total: null, problem: line?.problem || plain.problem || "" };
  return { base: cents(unit - profit), profit, unit, total: line?.total ?? cents(unit * qty), problem: "" };
}

/** What a screen reader hears for the whole row: every amount named and whole, with its currency. */
export function equationLabel(e: PriceEquation) {
  const base = `سعر المنتج ${formatMoney(e.base)}`;
  if (e.unit == null || e.profit == null) return `${base}، زائد ربحك غير محدد، سعر الزبون غير متاح حتى يصح الربح`;
  return `${base}، زائد ربحك ${formatMoney(e.profit)}، يساوي سعر الزبون ${formatMoney(e.unit)} للقطعة`;
}

// Reverse entry is a price for ONE paid piece. Keep the distinction between an
// invalid input (empty profit, which blocks submission) and a valid zero.
export function profitForTarget(raw: string, base: number, ceiling: number): string {
  let text = digits(raw.trim()).replace("،", ".");
  if (/^\d{1,3}(?:[,٬ ]\d{3})+(?:\.\d{0,2})?$/.test(text)) text = text.replace(/[,٬ ]/g, "");
  else if (/^\d+,\d{1,2}$/.test(text)) text = text.replace(",", ".");
  if (!/^\d+(?:\.\d{0,2})?$/.test(text)) return "";
  const price = Math.round(Number(text) * 100);
  const delta = price - Math.round(base * 100);
  return Number.isSafeInteger(price) && delta >= 0 && delta / 100 <= ceiling ? String(delta / 100) : "";
}

export function equivalentPieces(profit: number, qty: number, balanced: number) {
  const target = Math.round(profit * 100) * qty;
  const each = Math.round(balanced * 100);
  if (!Number.isSafeInteger(target) || !Number.isSafeInteger(each) || target <= 0 || each <= 0) return null;
  const count = Math.ceil(target / each);
  const total = count * each;
  if (!Number.isSafeInteger(total)) return null;
  return { count, target: target / 100, total: total / 100, extra: (total - target) / 100 };
}
