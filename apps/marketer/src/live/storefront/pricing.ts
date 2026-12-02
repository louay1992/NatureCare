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
