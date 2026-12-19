import type { Catalog, Product } from "../model.ts";
import type { Change } from "./personalPricePlan.ts";

export type Band = [number | null, number, number];
export type Rules = { revision: number; enabled: boolean; bands: Band[]; skip: string[]; categories: string[]; open: string[] };
export type Evidence = { bases?: Record<string, [number, number]>; ranges?: Record<string, [number, number, number, number]> };
export type Grade = "normal" | "high" | "veryHigh";
export const grades = { normal: "ضمن النطاق", high: "ربح مرتفع", veryHigh: "سعر مرتفع جداً" };
type Unit = Pick<Product, "id" | "category_id" | "price">;

// Missing policy is never permission to open a ceiling. Pre-index once per
// catalogue, including the category of lines received without a category id.
export function policy(catalog?: Pick<Catalog, "price_guidance" | "products">) {
  const doc = catalog?.price_guidance;
  const ids = new Set(doc?.skip ?? []), categories = new Set(doc?.categories ?? []), open = new Set(doc?.open ?? []);
  if (categories.size) for (const p of catalog?.products ?? []) if (categories.has(p.category_id)) {
    ids.add(p.id);
    for (const option of p.options ?? []) ids.add(option.id);
  }
  return { bands: doc?.enabled ? doc.bands : [], revision: doc?.revision, ids, categories, open };
}
export type Policy = ReturnType<typeof policy>;

export function flagOpenPrices(catalog: Catalog): Catalog {
  if (!catalog.price_guidance?.open?.length) return catalog;
  const open = new Set(catalog.price_guidance.open);
  return { ...catalog, products: catalog.products.map(p => ({
    ...p, open_profit: open.has(p.id),
    ...(p.options ? { options: p.options.map(o => ({ ...o, open_profit: open.has(o.id) })) } : {}),
  })) };
}

// Compare integer cents and basis points, not a rounded percentage. The first
// boundary is inclusive, and a suggestion can never raise the original profit.
export function assess(rules: Policy, product: Unit, profit?: number | null) {
  const base = Math.round(product.price * 100);
  if (profit == null || !Number.isFinite(profit) || profit < 0 || !Number.isSafeInteger(base) || base <= 0 ||
      rules.ids.has(product.id) || rules.categories.has(product.category_id)) return null;
  const band = rules.bands.find(([end]) => end == null || base <= Math.round(end * 100));
  if (!band) return null;
  const amount = Math.round(profit * 100);
  const threshold = (rate: number) => {
    const bp = Math.round(rate * 100);
    const n = base * bp;
    return Number.isSafeInteger(n) ? Math.floor(n / 10000) : Number(BigInt(base) * BigInt(bp) / BigInt(10000));
  };
  const low = threshold(band[1]);
  const grade: Grade = amount > threshold(band[2]) ? "veryHigh" : amount > low ? "high" : "normal";
  const proposed = Math.min(amount, base % 100 ? low : Math.floor(low / 100) * 100);
  return { grade, amount: amount / 100, total: (base + amount) / 100, proposed: proposed / 100,
    target: (base + proposed) / 100, gap: (amount - proposed) / 100, rate: Math.round(amount * 10000 / base) / 100,
    multiple: amount > base ? Math.round((base + amount) * 100 / base) / 100 : null };
}
export type Advice = NonNullable<ReturnType<typeof assess>>;

export function equivalentSales(current: number, proposed: number, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 9999 || proposed <= 0) return null;
  return Math.ceil(Math.round(current * 100) * count / Math.round(proposed * 100));
}

export type Decision = "keep" | "improve" | "skip";
type Row = { name: string; change: Change; capped: boolean };
export function batchAdvice(rules: Policy, rows: Row[], decision: Decision) {
  const counts = { normal: 0, high: 0, veryHigh: 0, exempt: 0 };
  const applied: Change[] = [];
  const reviewed = rows.map(row => {
    const c = row.change;
    const advice = assess(rules, { ...c, category_id: "" }, c.amount);
    counts[advice?.grade ?? "exempt"]++;
    const flagged = !!advice && advice.grade !== "normal";
    const amount = flagged && decision === "improve" ? advice.proposed : c.amount;
    const omit = (flagged && decision === "skip") || amount === c.previous;
    if (!omit) applied.push({ ...c, amount });
    return { ...row, advice, flagged, amount, omit };
  });
  return { reviewed, applied, counts, replacements: applied.filter(r => r.previous != null).length };
}

export function auditPrices(rules: Policy, products: Product[], saved: Record<string, number>, evidence?: Evidence) {
  return products.flatMap(product => {
    const amount = saved[product.id];
    if (amount == null) return [];
    const before = evidence?.bases?.[product.id];
    const changed = !!before && before[1] === amount && before[0] !== product.price;
    const stale = amount > product.max_profit;
    const advice = assess(rules, product, amount);
    const high = !!advice && advice.grade !== "normal";
    return [{ product, amount, before: changed ? before[0] : null, stale, advice, high, changed }];
  });
}
