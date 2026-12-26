import { cents } from "../model.ts";
import { pinMode, type PricingBook, type PricingRow } from "./pricing.ts";

/** What the read-only page of a team's product says: its price, its pin, and why it is stopped. */
export function productPricing(book: PricingBook, row: PricingRow, hidden: boolean) {
  const mode = pinMode(book, row), locked = mode != null;
  const categoryLocked = book.locked_categories.includes(row.category_id);
  // An amount may stay pinned when it is no longer valid at today's cost: it is shown, never turned into a price.
  const pinned = mode === "amount" && !hidden ? row.pinned_amount ?? null : null;
  const profit = row.before == null || hidden ? null : cents(row.before - row.base);
  const rate = profit == null || !(row.base > 0) ? null : Math.round(profit / row.base * 1000) / 10;
  const pin = mode === "amount" ? "مبلغ ثابت" : "نسبة ثابتة";
  const lockNote = !locked ? "" : row.locked && categoryLocked ? `${pin} لهذا المنتج، والتصنيف مثبّت أيضاً. لا يشمله التسعير حتى تفكّي التثبيتين.`
    : row.locked ? `${pin} لهذا المنتج. لا يشمله التسعير حتى تفكّي تثبيته.` : `${pin} ضمن هذا التصنيف. لا يشمله التسعير حتى تفكّي تثبيت التصنيف.`;
  const problem = row.before != null ? "" : !locked ? "السعر موقوف لأن الهامش خارج حدود الإدارة. طبّقي نسباً جديدة من «ساعدني»."
    : pinned != null && !Number.isInteger(cents(row.base + pinned)) ? "السعر موقوف. ربحكِ المثبّت مع سعر الإدارة الحالي يعطي سعر مسوّقة فيه كسر ليرة."
      : "السعر موقوف. التثبيت غير صالح بسعر الإدارة أو الحدود الحالية.";
  return { locked, categoryLocked, lockNote, pinned, profit, rate, problem };
}
