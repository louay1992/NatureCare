import { formatAmount, formatMoney, isolateLtr } from "../../design/format.ts";
import { cents, lineFor, type Product } from "../model.ts";

export type PriceDisplay = "piece" | "customer";

export const priceDisplayLabels: Record<PriceDisplay, string> = {
  // «+ ربحك حتى» is kept on one line (no-break spaces), so «حتى» never wraps onto a line of its own.
  piece: "سعر القطعة +\u00A0ربحك\u00A0حتى",
  customer: "سعر الزبون من – إلى",
};

export function customerPriceRange(product: Pick<Product, "price" | "max_profit">) {
  const low = cents(product.price);
  const high = cents(product.price + product.max_profit);
  if (high === low) return formatMoney(low);
  return isolateLtr(`${formatAmount(low)} – ${formatAmount(high)}`) + " ل.س";
}

/** The price block of a card as two lines, from one rule for every card: the amount (bold) with its short label, and
 * the note about her profit. A saved profit counts only while it is a valid amount within today's cap (zero included);
 * a stale one asks for a review. Hidden amounts hide the piece price and every profit, as the catalogue always did. */
export function priceLines(product: Pick<Product, "price" | "max_profit">, display: PriceDisplay, hideAmounts: boolean, remembered?: number) {
  const saved = remembered != null;
  const stale = saved && (!Number.isFinite(remembered) || remembered < 0 || remembered > product.max_profit);
  const valid = saved && !stale;
  if (display === "customer") {
    return {
      label: "سعر الزبون",
      amount: valid ? formatMoney(cents(product.price + remembered)) : customerPriceRange(product),
      note: !saved ? "" : hideAmounts ? "ربحك مخفي" : stale ? "راجعي الربح المحفوظ" : `ربحك المحفوظ ${formatMoney(remembered)}`,
      noteTone: (stale && !hideAmounts ? "warning" : "success") as NoteTone,
    };
  }
  if (hideAmounts) return { label: "", amount: "السعر مخفي", note: "+ ربح ••••", noteTone: "soft" as NoteTone };
  return {
    label: valid ? "للزبون" : "قبل ربحك",
    amount: formatMoney(valid ? cents(product.price + remembered) : product.price),
    note: stale ? "راجعي الربح المحفوظ" : valid ? `+ ربحك ${formatMoney(remembered)}` : `+ ربح حتى ${formatMoney(product.max_profit)}`,
    noteTone: (stale ? "warning" : "success") as NoteTone,
  };
}
type NoteTone = "success" | "warning" | "soft";

export function profitChoices(maximum: number, remembered?: number) {
  const choices = [
    { key: "zero", label: "بلا ربح", amount: 0, disabled: false },
    { key: "half", label: "نصف السقف", amount: Math.round(Math.round(maximum * 100) / 2) / 100, disabled: false },
    { key: "maximum", label: "السقف كاملاً", amount: maximum, disabled: false },
  ];
  if (remembered != null) {
    choices.push({ key: "saved", label: "ربحي المحفوظ", amount: remembered, disabled: remembered > maximum });
  }
  return choices;
}

// A missing or invalid amount has no price preview. A typed or saved zero is a real choice.
export function purchasePreview(product: Product, quantity: number, amount: string) {
  try {
    const line = lineFor(product, String(quantity), amount);
    const unit = cents(product.price + line.profit);
    return { line, unit, total: cents(unit * line.qty), problem: "" };
  } catch (error) {
    return { problem: (error as Error).message };
  }
}
