import { cents } from "../model.ts";
import { isProtected, priceAt, pricingExamples, readAmount, ruleRate, validBands,
  type PricingBook, type PricingChange, type PricingPlan, type PricingPreview, type PricingRow } from "./pricing.ts";

export function priceDirection(change: Pick<PricingChange, "before" | "after" | "protected">) {
  if (change.protected) return "pinned";
  if (change.before === change.after) return "same";
  if (change.before == null || change.after == null) return "new";
  return change.after > change.before ? "up" : "down";
}

// Only show a confirmation for the entire requested scope, including the pins kept by the server.
// The preview revision belongs to the reviewed plan, not to the underlying book. Never replace it.
export function reviewedPrices(book: PricingBook, plan: PricingPlan, preview: PricingPreview) {
  const counts = { all: 0, up: 0, down: 0, same: 0, pinned: 0, new: 0, custom: 0 };
  const rows: { product: PricingRow; change: PricingChange }[] = [];
  const invalid = { rows, counts, valid: false };
  if (!book.team_id || preview.team_id !== book.team_id || !preview.revision || !preview.rows.length ||
      (plan.kind === "bands" && !validBands(plan.rates, book)) ||
      (plan.kind === "percent" && !(plan.rate >= book.min && plan.rate <= book.max &&
        Math.round(plan.rate * 100) / 100 === plan.rate))) return invalid;
  const scope = "category" in plan ? pricingExamples(book, plan.category ?? "", plan) : null;
  if (scope?.blocked || preview.rows.length !== (scope ? scope.unlocked + scope.pinned : 1)) return invalid;
  const index = new Map(book.products.map(p => [p.id, p]));
  const select = plan.kind === "strategy" || plan.kind === "bands" ? plan : null;
  for (const change of preview.rows) {
    const row = change && index.get(change.id);
    if (!row || !index.delete(row.id) || row.before !== change.before ||
        !Number.isFinite(change.margin) || isProtected(book, row) !== change.protected ||
        ("product" in plan && (plan.product !== row.id || change.protected)) ||
        ("category" in plan && plan.category !== null && plan.category !== row.category_id) ||
        (select?.coreOnly && (row.base < 1500 || row.base > 2000)) ||
        (plan.kind === "bands" && row.base <= 0)) return invalid;
    if (change.protected) {
      // A pinned amount may be suspended after a base-price change. Do not invent a sale price.
      if (change.after !== row.before || change.margin !== row.margin) return invalid;
    } else {
      const after = change.after;
      if (after == null || !Number.isInteger(after) || after < row.base || after > 9999999999 ||
          change.margin < book.min || change.margin > book.max ||
          (select?.lowerOnly && (row.before == null || after >= row.before))) return invalid;
      if (plan.kind === "amount") {
        // The server stores the exact SYP choice as a percentage rounded to 12 decimal places.
        if (readAmount(String(plan.amount), row.base, book) !== plan.amount ||
            cents(after - row.base) !== plan.amount || Math.abs(change.margin - 100 * plan.amount / row.base) > 1e-12) return invalid;
      } else {
        const rate = plan.kind === "inherit" ? book.margin : ruleRate(row.base, plan, book);
        if ((plan.kind === "inherit" && !row.custom) || rate !== change.margin || after !== priceAt(row.base, rate)) return invalid;
      }
      if (row.custom) counts.custom++;
    }
    counts[priceDirection(change)]++;
    counts.all++;
    rows.push({ product: row, change });
  }
  return { rows, counts, valid: true };
}
