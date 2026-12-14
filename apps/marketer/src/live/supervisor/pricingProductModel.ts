import { formatMoney } from "../../design/format.ts";
import { cents } from "../model.ts";
import { amountRange, pinMode, priceAt, profitAt, readAmount, strategies, suggestedRate, targetRate, unitsForSameProfit,
  type PricingBook, type PricingPlan, type PricingRow } from "./pricing.ts";

// A typed amount and every suggestion are in SYP per piece. Only the server translates an amount into a rate.
export function productPricing(book: PricingBook, row: PricingRow, state: { draft?: string; hidden: boolean; busy: boolean }) {
  const { hidden, busy } = state;
  const mode = pinMode(book, row);
  const locked = mode != null;
  const categoryLocked = book.locked_categories.includes(row.category_id);
  const editable = !locked && !hidden;
  const draft = editable ? state.draft : undefined;
  const pinned = mode === "amount" && !hidden ? row.pinned_amount ?? null : null;
  const current = row.before == null || hidden ? null : cents(row.before - row.base);
  const raw = draft ?? String(current ?? pinned ?? "");
  const pin = mode === "amount" ? "مبلغ ثابت" : "نسبة ثابتة";
  const lockNote = !locked ? "" : row.locked && categoryLocked
    ? `${pin} لهذا المنتج، والتصنيف مثبّت أيضاً. فكّي تثبيت المنتج والتصنيف لتعديل الربح يدوياً.`
    : row.locked ? `${pin} لهذا المنتج. فكّي تثبيت المنتج لتعديل الربح.`
    : `${pin} ضمن هذا التصنيف. فكّي تثبيت التصنيف لتعديل الربح.`;
  const range = amountRange(row.base, book);
  const possible = row.base > 0 && range.min <= range.max;
  const whole = Number.isInteger(row.base);
  const hint = !editable || !possible ? undefined : range.min === range.max ? `الربح المتاح ${formatMoney(range.min)}`
    : `من ${formatMoney(range.min)} إلى ${formatMoney(range.max)}، ${whole ? "بلا كسور" : "بزيادة ليرة كل مرة"}`;
  // Rounding an allowed percentage to a whole selling price can put the realised profit outside
  // the exact bounds for manually entered amounts. Preserve that existing price until she edits.
  const amount = draft == null ? current : readAmount(raw, row.base, book);
  // An amount may be saved but no longer valid at today's cost. Keep it visible to its owner
  // without inventing a selling price for a product the server has blocked.
  const unit = amount == null ? null : draft == null ? row.before : cents(row.base + amount);
  const difference = unit != null && row.before != null ? cents(unit - row.before) : null;
  const changed = draft != null && (amount == null || amount !== current);
  const needed = changed && amount != null && current != null ? unitsForSameProfit(current, amount) : null;
  const enabled = editable && possible && !busy;
  const plan: PricingPlan | null = enabled && amount != null && changed ? { kind: "amount", product: row.id, amount } : null;
  const mayReset = editable && row.custom;
  const teamPrice = mayReset && row.base > 0 && book.margin >= book.min && book.margin <= book.max ? priceAt(row.base, book.margin) : null;
  const inherited = teamPrice != null && teamPrice >= row.base && teamPrice <= 9999999999 ? teamPrice : null;
  const reset: PricingPlan | null = inherited != null && !busy ? { kind: "inherit", product: row.id } : null;
  // Band rules belong to a category or the team. A single product has only the three SYP suggestions.
  const choices = !editable || !possible ? [] : strategies.map(({ key, title }) => {
    // Rounding a percentage at the lower or upper limit can give a forbidden manual amount.
    const target = targetRate(row.base, key);
    const rate = suggestedRate(row.base, key, book);
    const suggested = profitAt(row.base, rate);
    const value = Math.max(range.min, Math.min(range.max, suggested));
    const note = target < rate || suggested < value ? "رُفع الاقتراح إلى الحدّ الأدنى المسموح."
      : target > rate || suggested > value ? "خُفّض الاقتراح إلى الحدّ الأعلى المسموح." : "";
    return { key, title, value, note };
  });
  const problem = locked && row.before == null ? pinned != null && !Number.isInteger(cents(row.base + pinned))
    ? "السعر موقوف. ربحكِ المثبّت مع سعر الإدارة الحالي يعطي سعر مسوّقة فيه كسر ليرة."
    : "السعر موقوف. التثبيت غير صالح بسعر الإدارة أو الحدود الحالية."
    : hidden || locked ? "" : !possible ? "لا يوجد ربح ضمن الحدود يجعل سعر المسوّقة بالليرات الكاملة."
    : draft == null && current == null ? "السعر موقوف. اختاري ربحاً ضمن الحدود."
    : amount != null ? "" : whole ? "أدخلي ربحاً بالليرات الكاملة ضمن الحدود."
    : `أدخلي ربحاً يجعل سعر المسوّقة بلا كسور، مثل ${formatMoney(range.min)}.`;
  return { locked, categoryLocked, lockNote, pinned, enabled, possible, range, whole, hint, problem, raw, amount, unit, changed, difference, needed, choices, plan,
    mayReset, inherited, reset };
}
