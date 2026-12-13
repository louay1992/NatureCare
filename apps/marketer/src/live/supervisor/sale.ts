// «طلب جديد» as pure rules the screen and its tests share: her profit per piece as she types it, and the lines sent.
import { rawAmountText } from "../screens/wallet/amountInput.ts";

export type SaleLine = { product_id: string; qty: number; profit: number };

/**
 * Her profit per piece as typed (Arabic, Persian or Latin digits, two decimals at most, as the ceiling itself can carry),
 * from 0 up to the product's ceiling.
 */
export function profitFromText(text: string, cap: number): number {
  const value = Number(rawAmountText(text)) || 0;
  return Math.min(Math.max(0, Number(cap) || 0), Math.max(0, value));
}

/** The lines she chose, exactly as the quote and the submission receive them. */
export function saleItems(lines: Record<string, SaleLine>): SaleLine[] {
  return Object.values(lines).filter((l) => l.qty > 0).map((l) => ({ product_id: l.product_id, qty: l.qty, profit: l.profit }));
}

/**
 * What the empty product list says: "none" when there is nothing to sell at all (not a search miss), "miss" when her
 * search matched none of the products, null when products are shown.
 */
export function saleEmpty(total: number, query: string): "none" | "miss" | null {
  if (total === 0) return "none";
  return query.trim() ? "miss" : null;
}

/**
 * The team her sale is priced on, as the server says it: the catalogue's team, then the quote's. The team selected in the
 * session never names it. "moved" when the quote came back on another team than the catalogue she chose from, so the
 * review must be renewed on the new team before she confirms.
 */
export function saleTeam(catalog: { team_id: string; team: string }, quote?: { team_id?: string; team?: string }): { name: string; moved: boolean } {
  if (!quote?.team_id) return { name: catalog.team, moved: false };
  return { name: quote.team ?? catalog.team, moved: !!catalog.team_id && quote.team_id !== catalog.team_id };
}

/**
 * What a refused submission asks of her (NC355-42): "review" when the server refused the quote as changed (its prices,
 * delivery or the team it was priced on), so the old review is cleared and she quotes again; "retry" otherwise, where the
 * review stays and sending again with the same request id returns the order if the first send was recorded.
 */
export function saleRejection(error: string): "review" | "retry" {
  return /^تغيّر/.test(error.trim()) ? "review" : "retry";
}
