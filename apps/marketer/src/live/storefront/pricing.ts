import { formatAmount, formatMoney, isolateLtr } from "../../design/format.ts";
import { cents, lineFor, type Product } from "../model.ts";
import { suggestedCap } from "./suggestedProfit.ts";
import { liveOffer } from "./offers.ts";

export type PriceDisplay = "piece" | "customer";

export const priceDisplayLabels: Record<PriceDisplay, string> = {
  // «+ ربحك حتى» is kept on one line (no-break spaces), so «حتى» never wraps onto a line of its own.
  piece: "سعر القطعة +\u00A0ربحك\u00A0حتى",
  customer: "سعر الزبون من – إلى",
};

export function customerPriceRange(product: Pick<Product, "price" | "max_profit" | "open_profit">) {
  const low = cents(product.price);
  if (product.open_profit) return "من " + formatMoney(low);
  const high = cents(product.price + suggestedCap(product));
  if (high === low) return formatMoney(low);
  return isolateLtr(`${formatAmount(low)} – ${formatAmount(high)}`) + " ل.س";
}

/** The price block of a card as two lines, from one rule for every card: the amount (bold) with its short label, and
 * the note about her profit. A saved profit counts only while it is a valid amount within today's cap (zero included);
 * a stale one asks for a review. Hidden amounts hide the piece price and every profit, as the catalogue always did. */
export function priceLines(product: Pick<Product, "price" | "max_profit" | "open_profit">, display: PriceDisplay, hideAmounts: boolean, remembered?: number) {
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
    note: stale ? "راجعي الربح المحفوظ" : valid ? `+ ربحك ${formatMoney(remembered)}` : product.open_profit ? "ربح مفتوح" : `+ ربح حتى ${formatMoney(suggestedCap(product))}`,
    noteTone: (stale ? "warning" : "success") as NoteTone,
  };
}
type NoteTone = "success" | "warning" | "soft";

/** The struck regular price beside a card's amount (priceLines), as a bare number: the same price without the offer, her
 *  valid saved profit included when the amount includes it. A customer range strikes nothing (the tag says the discount),
 *  and hidden amounts hide it with the piece price. */
export function offerPriceLines(product: Product, display: PriceDisplay, hideAmounts: boolean, remembered?: number, now = Date.now()): { regular?: string } {
  const regular = liveOffer(product, now)?.regular;
  if (regular == null) return { regular: undefined };
  const valid = remembered != null && Number.isFinite(remembered) && remembered >= 0 && remembered <= product.max_profit;
  if (display === "customer") return { regular: valid ? formatAmount(cents(regular + remembered!)) : undefined };
  if (hideAmounts) return { regular: undefined };
  return { regular: formatAmount(valid ? cents(regular + remembered!) : regular) };
}

export function profitChoices(maximum: number, remembered?: number, unitPrice?: number, open = false) {
  const whole = unitPrice != null && Number.isInteger(unitPrice);
  const limit = unitPrice == null ? maximum : suggestedCap({ price: unitPrice, max_profit: maximum });
  const half = whole ? Math.min(limit, Math.round(maximum / 2)) : Math.round(Math.round(maximum * 100) / 2) / 100;
  const choices = [
    { key: "zero", label: "بلا ربح", amount: 0, disabled: false },
    { key: "half", label: "نصف السقف", amount: half, disabled: false },
    { key: "maximum", label: "السقف كاملاً", amount: limit, disabled: false },
  ];
  if (remembered != null) {
    choices.push({ key: "saved", label: "ربحي المحفوظ", amount: remembered, disabled: remembered > maximum });
  }
  return open ? choices.filter(c => c.key !== "maximum" && c.key !== "half") : choices;
}

// A missing or invalid amount has no price preview. A typed or saved zero is a real choice.
export function purchasePreview(product: Product, quantity: number, amount: string, now = Date.now()) {
  try {
    const line = lineFor(product, String(quantity), amount, now);
    const unit = cents(product.price + line.profit);
    return { line, unit, total: cents(unit * line.qty), problem: "" };
  } catch (error) {
    return { problem: (error as Error).message };
  }
}
