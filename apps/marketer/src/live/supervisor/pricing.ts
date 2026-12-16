// The pricing book is always scoped to one supervised team. Price inputs do not
// enter saved personal profits or the cart. Only server-reviewed rows are applied.
import type { Catalog } from "../model";
import type { Rpc } from "./client";
import { latinDigits } from "./register.ts";

export type Strategy = "boost" | "fast" | "balanced";
export type Preset = "high" | "balanced" | "smart";
type Options = { coreOnly?: boolean; lowerOnly?: boolean };
export type BandRule = Options & { kind: "bands"; preset: Preset | "custom"; rates: number[] };
export type PricingRule = { kind: "percent"; rate: number } | (Options & { kind: "strategy"; strategy: Strategy }) | BandRule;
export type PricingPlan = (PricingRule & { category: string | null })
  | { kind: "amount"; product: string; amount: number }
  | { kind: "inherit"; product: string };
export type PricingTemplate = { id: string; category: string | null; name: string; rule: PricingRule };
export type PinMode = "rate" | "amount";
export type PricingPreference =
  | { kind: "product" | "category"; id: string; locked: boolean; mode?: PinMode }
  | { kind: "save"; category: string | null; name: string; rule: PricingRule }
  | { kind: "delete"; id: string };
export type PricingRow = {
  id: string; name: string; category_id: string; category: string; family: boolean;
  base: number; margin: number; before: number | null; custom: boolean; locked: boolean; pin_mode?: PinMode | null; pinned_amount?: number | null;
};
export type PricingBook = {
  team_id: string; team: string; min: number; max: number; margin: number; revision: string;
  presets?: Record<Preset, number[]>; products: PricingRow[]; locked_categories: string[]; category_modes?: Record<string, PinMode>; templates: PricingTemplate[]; catalog: Catalog;
};
export type PricingChange = { id: string; margin: number; before: number | null; after: number | null; protected: boolean };
export type PricingPreview = { team_id: string; revision: string; rows: PricingChange[] };
/** What her members' customers will pay under a plan (supervisor_price_impact, 20261216090000): from the published
 *  version of each active showcase, and apart («draft») from the profits saved for each member's next publish. */
export type PriceImpactRow = {
  id: string; before: number | null; after: number | null; members: number; withdrawn: number; partial: number;
  customer_before: { min: number; max: number }; customer_after: { min: number; max: number } | null; rise: number | null; warn: boolean;
};
export type PriceImpactSummary = {
  products: number; members: number; rising: number; withdrawn: number; withdrawn_members: number; partial: number;
};
export type PriceImpact = {
  warn: number; products: PriceImpactRow[]; summary: PriceImpactSummary;
  draft: { products: PriceImpactRow[]; summary: PriceImpactSummary };
};
type Bounds = Pick<PricingBook, "min" | "max">;

export const strategies: readonly { key: Strategy; title: string; caption: string }[] = [
  { key: "balanced", title: "توازن", caption: "للتسعير اليومي. يخفّ الهامش تدريجياً مع ارتفاع سعر المنتج." },
  { key: "boost", title: "تنشيط البيع", caption: "تمنحين المسوّقة مجالاً أوسع لتقديم سعر منافس مقابل ربح أقل للقطعة." },
  { key: "fast", title: "البيع السريع", caption: "أقل سعر بين الخطط. جرّبيه على المنتجات بطيئة البيع وراقبي ربحكِ الإجمالي." },
];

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

// Right-inclusive bands, with no gaps even for fractional administration prices.
export function bandIndex(base: number): number {
  return Math.min(5, Math.max(0, Math.ceil(cents(base) / 100000) - 1));
}

export function validBands(rates: unknown, limits: Bounds): rates is number[] {
  return Array.isArray(rates) && rates.length === bandLabels.length &&
    bandLabels.every((_, i) => Number.isFinite(rates[i]) && cents(rates[i]) / 100 === rates[i] &&
      rates[i] >= limits.min && rates[i] <= limits.max);
}

// A saved package is a snapshot, never a pointer to future admin choices.
export function savedBandRule(rule: BandRule, book: PricingBook): BandRule {
  if (rule.preset === "custom") return rule;
  const current = book.presets?.[rule.preset];
  return current && current.every((rate, i) => rate === rule.rates[i]) ? rule : { ...rule, preset: "custom" };
}

export function ruleRate(base: number, rule: PricingRule, limits: Bounds) {
  if (rule.kind === "percent") return rule.rate;
  if (rule.kind === "bands") return rule.rates[bandIndex(base)];
  return suggestedRate(base, rule.strategy, limits);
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

export function readAmount(raw: string, base: number, limits: Bounds): number | null {
  const clean = latinDigits(raw.trim()).replace(/[٫,]/g, ".");
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(clean) || !(base > 0)) return null;
  const amount = Number(clean);
  const { min, max } = amountRange(base, limits);
  return Number.isSafeInteger(cents(amount)) && (cents(amount) + cents(base)) % 100 === 0 && amount >= min && amount <= max ? amount : null;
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

// Basis points at real price anchors (in cents). Two additional knots in the
// 1,500–2,000 band avoid a single flat rate for most of the catalogue. Keep six
// decimal places until the price calculation to avoid distorting the curve
// before rounding the final marketer price to a whole lira.
const anchors = [30000, 100000, 150000, 200000, 300000, 600000];
const rates: Record<Strategy, number[]> = {
  balanced: [1200, 1100, 1040, 960, 900, 800],
  boost: [1000, 900, 840, 760, 700, 600],
  fast: [800, 725, 680, 620, 575, 500],
};

export function targetRate(base: number, strategy: Strategy): number {
  const x = Math.max(anchors[0], Math.min(anchors[anchors.length - 1], cents(base)));
  let i = 0;
  while (x > anchors[i + 1]) i++;
  const width = anchors[i + 1] - anchors[i];
  const r = rates[strategy];
  const weighted = r[i] * (anchors[i + 1] - x) + r[i + 1] * (x - anchors[i]);
  return Math.round(weighted * 10000 / width) / 1000000;
}
export function suggestedRate(base: number, strategy: Strategy, limits: Bounds): number {
  return Math.max(limits.min, Math.min(limits.max, targetRate(base, strategy)));
}

function verify<T extends { team_id: string; revision: string }>(team: string, result: T): T {
  if (!team || result?.team_id !== team || !result.revision) throw new Error("تعذّر التحقق من فريق التسعير. حدّثي الأسعار.");
  return result;
}

function checkedBook(team: string, data: PricingBook) {
  const book = verify(team, data);
  if (!Array.isArray(book.products) || !Array.isArray(book.templates) || !Array.isArray(book.locked_categories)
      || !Array.isArray(book.catalog?.products) || !Array.isArray(book.catalog.categories)
      || !Number.isFinite(book.min) || !Number.isFinite(book.max) || book.min > book.max) {
    throw new Error("تعذّر تحميل معرض التسعير كاملاً. حدّثي الأسعار.");
  }
  return { ...book, templates: book.templates.map(t => t.rule.kind === "bands"
    ? { ...t, rule: savedBandRule(t.rule, book) } : t) };
}
function checkedPreview(team: string, data: PricingPreview) {
  const preview = verify(team, data);
  if (!Array.isArray(preview.rows)) throw new Error("لم تكتمل مراجعة الأسعار. حاولي مجدداً.");
  if (!preview.rows.length) throw new Error("لا توجد منتجات مطابقة لشروط هذه الخطة. راجعي اختياراتكِ.");
  return preview;
}

export function pricingService(rpc: Rpc) {
  return {
    book: async (team: string) => checkedBook(team, await rpc<PricingBook>("supervisor_pricing_book", { p_team: team })),
    preference: async (book: PricingBook, change: PricingPreference) =>
      checkedBook(book.team_id, await rpc<PricingBook>("supervisor_pricing_preference",
        { p_team: book.team_id, p_change: change, p_revision: book.revision })),
    preview: async (book: PricingBook, plan: PricingPlan) =>
      checkedPreview(book.team_id, await rpc<PricingPreview>("supervisor_price_plan",
        { p_team: book.team_id, p_plan: plan, p_revision: book.revision })),
    /** Read before she confirms: the same plan on the same book, against her members' saved profits. */
    impact: (book: PricingBook, plan: PricingPlan) =>
      rpc<PriceImpact>("supervisor_price_impact", { p_team: book.team_id, p_plan: plan, p_revision: book.revision }),
    apply: async (preview: PricingPreview, plan: PricingPlan) =>
      checkedBook(preview.team_id, await rpc<PricingBook>("supervisor_price_apply",
        { p_team: preview.team_id, p_plan: plan, p_revision: preview.revision })),
  };
}

/** Unit economics, not a forecast. Always round UP to a whole sale. */
export function unitsForSameProfit(previous: number, proposed: number, sold = 10): number | null {
  const prior = cents(previous), next = cents(proposed);
  if (prior <= 0 || next <= 0 || !Number.isSafeInteger(prior * sold) || sold < 1) return null;
  return Math.ceil(prior * sold / next);
}

/** Show her actual price range in the active scope, without counting family
 * variants more than once or illustrating a change with a protected item. */
export function pricingExamples(book: PricingBook, category: string, rule?: PricingRule | null) {
  const plan = rule?.kind === "strategy" || rule?.kind === "bands" ? rule : null;
  const all = book.products.filter((row) => (!category || row.category_id === category) && (plan?.kind !== "bands" || row.base > 0));
  const core = all.filter((row) => row.base >= 1500 && row.base <= 2000);
  const scope = plan?.coreOnly ? core : all;
  const free = scope.filter((row) => !isProtected(book, row));
  let blocked = 0;
  const open = free.filter(row => {
    if (!rule) return true;
    const unit = priceAt(row.base, ruleRate(row.base, rule, book));
    if (unit < row.base || unit > 9999999999) {
      // A reductions-only preview skips unquotable rows. Otherwise the server
      // rejects the entire write to avoid a partially updated category.
      if (!plan?.lowerOnly) blocked++;
      return false;
    }
    return !plan?.lowerOnly || (row.before != null && unit < row.before);
  }).sort((a, b) => a.base - b.base);
  const distinct = open.filter((row, index) => !index || row.base !== open[index - 1].base);
  // Pick a real example near the centre of the concentrated band.
  const centre = distinct.length > 3 ? distinct.slice(1, -1).reduce((a, b) =>
    Math.abs(a.base - 1750) < Math.abs(b.base - 1750) ? a : b) : null;
  const samples = centre ? [distinct[0], centre, distinct[distinct.length - 1]] : distinct;
  const clamped = plan?.kind === "strategy" ? open.filter((row) => targetRate(row.base, plan.strategy) !== suggestedRate(row.base, plan.strategy, book)).length : 0;
  return { samples, unlocked: open.length, custom: open.filter(row => row.custom).length, pinned: scope.length - free.length, coreCount: core.length, total: all.length,
    excluded: free.length - open.length - blocked, clamped, blocked };
}

export function pinMode(book: PricingBook, row: PricingRow): PinMode | null {
  return isProtected(book, row) ? row.pin_mode ?? (row.locked ? "rate" : book.category_modes?.[row.category_id] ?? "rate") : null;
}

// A step down in rate can cause an inversion at a band boundary. Compare
// actual team products (including unchanged pins), not hypothetical endpoints.
// Ignore inversions that already existed unless the plan makes them worse.
export function bandInversion(book: PricingBook, category: string, rule: BandRule) {
  const edges = bandLabels.map(() => ({
    low: undefined as Point | undefined, high: undefined as Point | undefined,
  }));
  type Point = { row: PricingRow; price: number };
  for (const row of book.products) {
    if (category && row.category_id !== category) continue;
    const i = bandIndex(row.base);
    const proposed = priceAt(row.base, rule.rates[i]);
    const keep = isProtected(book, row) || (rule.coreOnly && (row.base < 1500 || row.base > 2000)) ||
      (rule.lowerOnly && (row.before == null || row.before <= proposed));
    const price = keep ? row.before : proposed;
    if (price == null || price < row.base) continue;
    const e = edges[i];
    if (!e.low || price < e.low.price) e.low = { row, price };
    if (!e.high || price > e.high.price) e.high = { row, price };
  }
  let earlier: Point | undefined;
  for (const { low, high } of edges) {
    if (low && earlier && low.price < earlier.price &&
        (earlier.row.before == null || low.row.before == null || earlier.price - low.price > earlier.row.before - low.row.before)) {
      return { earlier, later: low };
    }
    if (high && (!earlier || high.price > earlier.price)) earlier = high;
  }
  return null;
}
