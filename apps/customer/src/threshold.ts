// The customers' own thresholds (server 20261217130000; docs/customer-app-plan.ar.md, ق5 and ق17), as the cart shows them
// before any quote: an estimate on the lines that carry no offer at all (hers or NatureCare's), without the delivery.
// The quote is the measure; the bar only tells her how far she is and what she would get.
import { cardPrice, type OpenStore, type StoreThreshold } from "./model.ts";
import { lineKey, type Cart } from "./cart.ts";
import { money } from "./format.ts";

export type ThresholdProgress = { counted: number; excluded: number; reached: StoreThreshold | null; next: { threshold: StoreThreshold; missing: number } | null };

/** What a threshold gives on a counted amount (delivery counts for a little, so it wins a tie, never more). */
const worth = (t: StoreThreshold, counted: number) =>
  (t.kind === "percent" ? Math.round((counted * t.value) / 100) : t.kind === "amount" ? Math.min(t.value, counted) : 0) + (t.free_delivery ? 0.5 : 0);

export function thresholdProgress(cart: Cart, soldOut: string[], store: Pick<OpenStore, "products" | "offers" | "thresholds">, now = Date.now()): ThresholdProgress {
  const byId = new Map(store.products.map((p) => [p.id, p]));
  let counted = 0, excluded = 0;
  for (const l of cart.lines) {
    if (soldOut.includes(lineKey(l))) continue;
    const p = byId.get(l.product_id);
    if (!p || cardPrice(store, p, now).offer) { excluded++; continue; }
    counted += l.price * l.qty;
  }
  const list = store.thresholds ?? [];
  const reached = list.filter((t) => t.min <= counted).sort((a, b) => worth(b, counted) - worth(a, counted) || b.min - a.min)[0] ?? null;
  const have = reached ? worth(reached, counted) : 0;
  const ahead = list.filter((t) => t.min > counted && worth(t, t.min) > have).sort((a, b) => a.min - b.min)[0];
  return { counted, excluded, reached, next: ahead ? { threshold: ahead, missing: ahead.min - counted } : null };
}

export function thresholdBenefit(t: StoreThreshold): string {
  const parts: string[] = [];
  // The same digits as the amounts beside it (money() writes Arabic-Indic): «خصم ١٠٪».
  if (t.kind === "percent") parts.push(`خصم ${Number(t.value).toLocaleString("ar-SY")}٪`);
  else if (t.kind === "amount") parts.push(`خصم ${money(t.value)}`);
  if (t.free_delivery) parts.push("توصيل مجاني");
  return parts.join(" و");
}
export const thresholdNextText = (n: { threshold: StoreThreshold; missing: number }) =>
  `أضف منتجات بقيمة ${money(n.missing)} لتحصل على ${thresholdBenefit(n.threshold)}.`;
export const thresholdReachedText = (t: StoreThreshold) => `سلتك تستحق ${thresholdBenefit(t)}، ويُطبَّق عند تأكيد الطلب.`;
export const THRESHOLD_EXCLUDED = "المنتجات التي عليها عرض لا تُحسب في العتبة.";
