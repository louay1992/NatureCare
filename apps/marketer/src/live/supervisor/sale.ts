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
 * What a refused quote or submission asks of her. "ceiling" (NC355-43): a profit is above its product's ceiling, which a
 * lower administration price lowers; she corrects it on the products step. "review" (NC355-42): the quote changed (its
 * prices, delivery or the team it was priced on), so the old review is cleared and she quotes again. "retry" otherwise:
 * the review stays, and sending again with the same request id returns the order if the first send was recorded.
 */
export function saleRejection(error: string): "ceiling" | "review" | "retry" {
  const text = error.trim();
  if (text.includes("يتجاوز السقف")) return "ceiling";
  return /^تغيّر/.test(text) ? "review" : "retry";
}

/** The chosen lines whose profit per piece is above their product's ceiling, as the catalogue now says (NC355-43). */
export function overCeiling(lines: Record<string, SaleLine>, products: { id: string; max_profit: number }[]): string[] {
  const cap = new Map(products.map((p) => [p.id, Number(p.max_profit)]));
  return Object.values(lines).filter((l) => l.qty > 0 && cap.has(l.product_id) && l.profit > (cap.get(l.product_id) ?? 0)).map((l) => l.product_id);
}

/**
 * Whether the catalogue on screen may be sold from (NC355-44). `spent` names the catalogue that was on screen when the
 * server refused a quote as changed or above a ceiling ("" if none was); it stays unusable, even when a reload fails and
 * leaves it on screen, until a new read of the catalogue answers (`page` names the one on screen).
 */
export function saleCatalogReady(spent: string | undefined, page: string | undefined): boolean {
  return spent === undefined || (page !== undefined && page !== spent);
}

/**
 * What a quote that answered means for the screen (NC355-45). On the catalogue's team it opens the review. On another
 * team (her primary team moved) the catalogue on screen is spent until a new read answers, like a refused quote
 * (NC355-44), and she is told which team the prices now come from without claiming they were already updated.
 */
export function saleQuoted(catalog: { team_id: string; team: string }, quote: { team_id?: string; team?: string },
  page: string | undefined): { kind: "review" } | { kind: "moved"; spent: string; error: string } {
  if (!saleTeam(catalog, quote).moved) return { kind: "review" };
  return { kind: "moved", spent: page ?? "",
    error: `تغيّر فريقكِ الأساسي إلى ${quote.team ?? "فريق آخر"}. نقرأ أسعاره وسقوفه؛ راجعي الطلب حين تظهر.` };
}

/** The team the header names: none while the catalogue on screen is spent (NC355-45), else as `saleTeam` says. */
export function saleHeading(catalog: { team_id: string; team: string }, quote: { team_id?: string; team?: string } | undefined,
  fresh: boolean): string {
  return fresh ? saleTeam(catalog, quote).name : "";
}
