// What the page of the incentives draws and says from the server's summary (the approved design, 29 December 2026). Nothing here decides an
// entitlement: the amounts of a cycle are the server's own, and what the late orders would bring is an estimate by its formula, said as one.
import { countAr, type CountForms } from "./arabic.ts";
import type { IncentiveHome, IncentiveSummary, Tier } from "./incentives.ts";
import { simulateLate } from "./round-review.ts";

const FIRST = 0.15, LAST = 0.94;
const share = (tier: Tier) => Number(tier.min);
/** Where each tier's mark stands on the track, 0…1: evenly, so four thresholds close to each other keep room for their words. */
export function trackMarks(tiers: Tier[]) {
  return tiers.map((tier, i) => ({ key: tier.key, name: tier.name, percent: tier.min_percent, at: tiers.length === 1 ? 0.55 : FIRST + (i * (LAST - FIRST)) / (tiers.length - 1) }));
}
/** How far the track is filled by a ratio: exactly to a tier's mark at its threshold, and in its share between two of them. */
export function trackAt(ratio: number | null | undefined, tiers: Tier[]) {
  const r = Math.max(0, Math.min(1, Number(ratio) || 0));
  if (!tiers.length || !r) return 0;
  const marks = trackMarks(tiers), start = Math.max(0, share(tiers[0]) - 0.1);
  const steps = [[start, 0], ...tiers.map((tier, i) => [share(tier), marks[i].at]), [1, 1]];
  if (r <= start) return 0;
  for (let i = 1; i < steps.length; i++) {
    const [from, x] = steps[i - 1], [to, y] = steps[i];
    if (r <= to) return to > from ? x + ((r - from) / (to - from)) * (y - x) : y;
  }
  return 1;
}

/** An estimate only: `n` of his late orders delivered, everything else as it is now. The amount follows the server's formula. */
export function afterLate(sm: Pick<IncentiveSummary, "denominator" | "late" | "delivered">, tiers: Tier[], input: number) {
  const { n, ratio, tier } = simulateLate(sm, tiers, input);
  return { n, ratio, tier, amount: tier ? Number(tier.per_order) * (sm.delivered + n) + Number(tier.bonus) : 0 };
}

const LATE: CountForms = { one: "طلباً متأخراً واحداً", two: "طلبين متأخرين", few: "طلبات متأخرة", many: "طلباً متأخراً" };
const COUNTED: CountForms = { one: "طلب محتسب واحد", two: "طلبان محتسبان", few: "طلبات محتسبة", many: "طلباً محتسباً" };
const DAYS: CountForms = { one: "يوم واحد", two: "يومان", few: "أيام", many: "يوماً" };
export const ordersIn = (n: number) => countAr(n, COUNTED);
export const lateOrders = (n: number) => countAr(n, LATE);
/** The step to the next tier: so many late orders when they are enough, otherwise only where it begins. */
export function untilNext(sm: IncentiveSummary): { tier: Tier; late: number; title: string } | null {
  if (!sm.next_tier) return null;
  const late = sm.next_reachable && sm.needed_next && sm.needed_next > 0 ? sm.needed_next : 0;
  return { tier: sm.next_tier, late, title: late ? `سلّم ${lateOrders(late)} تبلغ ${sm.next_tier.name}` : `الباقة التالية ${sm.next_tier.name}، من \u2066${sm.next_tier.min_percent}%\u2069` };
}
/** Whole days left in a running cycle, counted up. */
export function daysLeft(ends: string, now: number) {
  const days = Math.ceil((Date.parse(ends) - now) / 86_400_000);
  return !Number.isFinite(days) || days <= 1 ? "آخر يوم" : "بقي " + countAr(days, DAYS);
}

/** What became of a finished cycle's amount: still an estimate, approved, paid in part, or his. */
export function cycleLead(home: IncentiveHome): { label: string; value: number; left: number; kind: "estimate" | "approved" | "part" | "deducted" | "paid" } {
  const { state, statement, ledger, summary } = home;
  if (!statement || !ledger || (state !== "approved" && state !== "paid"))
    return { label: state === "review" ? "تراجعه الإدارة" : "ينتظر مراجعة الإدارة", value: Number(statement?.amount ?? summary?.expected ?? 0), left: 0, kind: "estimate" };
  const left = Number(ledger.remaining), fromCustody = ledger.payments.length > 0 && ledger.payments.every((p) => p.reference === CUSTODY);
  if (state === "paid") return { label: "صار لك", value: Number(ledger.paid), left, kind: fromCustody ? "deducted" : "paid" };
  if (Number(ledger.paid) > 0) return { label: "صار لك جزء منه", value: Number(ledger.paid), left, kind: "part" };
  return { label: "اعتمدته الإدارة", value: Number(ledger.entitled), left, kind: "approved" };
}
/** The reference the server writes on an incentive paid by deducting it from his custody. */
export const CUSTODY = "خصم من العهدة";
const HOURS: CountForms = { one: "ساعة", two: "ساعتين", few: "ساعات", many: "ساعة" };
const LONG: CountForms = { one: "يوم", two: "يومين", few: "أيام", many: "يوماً" };
/** «متأخر منذ 28 ساعة»; null while its time has not come. */
export function lateFor(due: string | null | undefined, now: number) {
  const hours = due ? (now - Date.parse(due)) / 3600_000 : NaN;
  if (!(hours >= 0)) return null;
  return "متأخر منذ " + (hours < 1 ? "أقل من ساعة" : hours < 48 ? countAr(Math.floor(hours), HOURS) : countAr(Math.floor(hours / 24), LONG));
}
