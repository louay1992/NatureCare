// Device-only reconciliation. Nothing here changes the custody ledger or the stock count.
import { ascii, followupStatuses } from "./model.ts";
import type { Order, Stock } from "./types.ts";
import type { RoundSummary, Followup } from "./operations34.ts";
import type { IncentiveSummary, Tier } from "./incentives.ts";

export function actualCount(input: string, units = false) {
  const clean = ascii(input.trim()).replace(/٫/g,".").replace(/٬/g,",");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(clean) || (units && clean.includes("."))) return null;
  const n = Number(clean.replace(/,/g, ""));
  return n <= 999999999999 ? n : null;
}
export function cashGap(text: string, closing: number) {
  const cash = actualCount(text);
  return cash === null || !Number.isFinite(closing) ? null : (Math.round(cash * 100) - Math.round(closing * 100)) / 100;
}

export function followupReview(summary: Pick<RoundSummary,"postponed"|"delivered"|"returns">, orders: Order[], followups: Followup[]) {
  const covered = new Set([...summary.postponed, ...summary.delivered, ...summary.returns].map(o => o.order_id));
  const open = new Set(followups.filter(f => f.status === "open").map(f => f.order_id));
  return orders.filter(o => !covered.has(o.id) && (followupStatuses.includes(o.status) ||
    (open.has(o.id) && ["assigned","new","in_delivery"].includes(o.status))));
}

type Count = { count: number; expected: number };
export type Counts = Record<string, Count>;
export function stockReview(stock: Stock[], counts: Counts) {
  const rows = stock.filter(s => s.product_id && Number.isFinite(s.qty));
  const reviewed = rows.filter(s => Object.hasOwn(counts,s.product_id!));
  const stale = reviewed.filter(s => counts[s.product_id!].expected !== s.qty);
  const gaps = reviewed.filter(s => counts[s.product_id!].expected === s.qty && counts[s.product_id!].count !== s.qty);
  return { rows, reviewed, stale, gaps };
}

// A simulation only: a late order already contributes to the denominator. The server alone determines entitlements.
export function simulateLate(sm: Pick<IncentiveSummary,"denominator"|"late"|"delivered">, tiers: Tier[], input: number) {
  const n = Math.min(sm.late, Math.max(Math.trunc(input), 0));
  const ratio = sm.denominator ? (sm.delivered + n) / sm.denominator : 0;
  const tier = tiers.reduce<Tier | null>((best,t) => t.min <= ratio && (!best || t.min > best.min) ? t : best,null);
  return { n, ratio, tier };
}
