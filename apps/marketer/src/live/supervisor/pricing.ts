// The pricing book is always scoped to one supervised team. Its prices never enter saved personal profits or the cart;
// what changes them is in ../pricing (the server prices every row again).
import type { Catalog } from "../model";

export const strategies = ["balanced", "boost", "fast"] as const;
export type Strategy = typeof strategies[number];
export type Preset = "high" | "balanced" | "smart";
type Options = { coreOnly?: boolean; lowerOnly?: boolean };
export type BandRule = Options & { kind: "bands"; preset: Preset | "custom"; rates: number[] };
export type PricingRule = { kind: "percent"; rate: number } | (Options & { kind: "strategy"; strategy: Strategy }) | BandRule;
export type PricingTemplate = { id: string; category: string | null; name: string; rule: PricingRule };
export type PinMode = "rate" | "amount";
export type PinChange = { kind: "product" | "category"; id: string; locked: boolean; mode?: PinMode };
export type PricingRow = {
  id: string; name: string; category_id: string; category: string; family: boolean;
  base: number; margin: number; before: number | null; custom: boolean; locked: boolean; pin_mode?: PinMode | null; pinned_amount?: number | null;
};
export type PricingBook = {
  team_id: string; team: string; min: number; max: number; margin: number; revision: string;
  presets?: Record<Preset, number[]>; products: PricingRow[]; locked_categories: string[]; category_modes?: Record<string, PinMode>; templates: PricingTemplate[]; catalog: Catalog;
};
type Bounds = Pick<PricingBook, "min" | "max">;

export function isProtected(book: PricingBook, row: PricingRow): boolean {
  return row.locked || book.locked_categories.includes(row.category_id);
}

export const presetLabels: Record<BandRule["preset"], string> = {
  high: "عالي", balanced: "متوازن", smart: "ذكي", custom: "مخصّص",
};
export const bandLabels = [
  "حتى 1,000", "فوق 1,000 حتى 2,000", "فوق 2,000 حتى 3,000",
  "فوق 3,000 حتى 4,000", "فوق 4,000 حتى 5,000", "فوق 5,000",
] as const;
const cents = (n: number) => Math.round(n * 100);

// A saved package is a snapshot, never a pointer to future admin choices.
export function savedBandRule(rule: BandRule, book: PricingBook): BandRule {
  if (rule.preset === "custom") return rule;
  const current = book.presets?.[rule.preset];
  return current && current.every((rate, i) => rate === rule.rates[i]) ? rule : { ...rule, preset: "custom" };
}

// The amount must be exact and lead to a whole unit price. When the base
// contains cents the amount can have a fraction that complements those cents.
export function amountRange(base: number, limits: Bounds) {
  const b = cents(base);
  return {
    min: (Math.ceil(b * (10000 + cents(limits.min)) / 1000000) * 100 - b) / 100,
    max: (Math.min(9999999999, Math.floor(b * (10000 + cents(limits.max)) / 1000000)) * 100 - b) / 100,
  };
}

// Round the actual per-unit team price once, with ties going up. Do not
// round a percentage profit to cents first: 10.499 must still round down.
// Use exact integer arithmetic on exceptional high values and stored rates.
export function priceAt(base: number, rate: number): number {
  const b = cents(base), micro = Math.round(rate * 1000000);
  const gross = b * (100000000 + micro);
  if (Number.isSafeInteger(gross) && micro / 1000000 === rate) return Math.round(gross / 10000000000);
  const scale = BigInt("100000000000000");
  const scaledRate = BigInt(Math.round(rate * 1000000000000));
  return Number((BigInt(b) * (scale + scaledRate) + BigInt(50) * scale) / (BigInt(100) * scale));
}

export function profitAt(base: number, rate: number): number {
  return (priceAt(base, rate) * 100 - cents(base)) / 100;
}

export function pinMode(book: PricingBook, row: PricingRow): PinMode | null {
  return isProtected(book, row) ? row.pin_mode ?? (row.locked ? "rate" : book.category_modes?.[row.category_id] ?? "rate") : null;
}
