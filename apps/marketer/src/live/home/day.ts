// Pure projections of the same orders and statement already loaded in the signed-in storefront.
// A projection has no persistence, no synthetic order transitions and no access to a payment API.
import { cents, orderProfit, type Order } from "../model.ts";
import type { WalletStatement } from "../storefront/walletRecords.ts";
import { damascusDay, goalPace, movingStatuses } from "../storefront/homeStage.ts";
import { deliveriesCount } from "../storefront/orderToolbar.ts";

export function daySummary(orders: Order[], statement: WalletStatement | null | undefined, goal: number | null, now: number) {
  const day = damascusDay(now);
  const today = (iso?: string | null) => {
    const at = Date.parse(iso ?? "");
    return Number.isFinite(at) && damascusDay(at) === day;
  };
  const delivered = orders.filter(o => o.status === "delivered" && today(o.delivered_at ?? o.status_at));
  // A delivery is not necessarily a posted profit (e.g. settlement with a carrier). Only count posted profits.
  // A supervisor's statement may also contain team shares. This screen reports her own sales only: the server records a
  // supervisor's own sale as `supervisor_sale`. A return takes its profit back, an exchange adds its difference.
  const entries = statement?.entries ?? [];
  const sales = entries.filter(e => {
    const role = (e as { role?: string | null }).role;
    return ["order_profit", "order_return", "exchange_profit"].includes(e.kind) && (!role || role === "marketer" || role === "supervisor_sale");
  });
  const credits = sales.filter(e => today(e.at));
  const posted = new Set(sales.filter(e => e.kind === "order_profit").map(e => e.order_no).filter(n => n != null));
  // The statement endpoint returns the newest 300 entries. Do not present a partial day's sum as final.
  const partial = entries.length >= 300 && today(entries[entries.length - 1]?.at);
  const recorded = statement && !partial ? cents(credits.reduce((total, e) => total + e.amount, 0)) : null;
  const current = orders.filter(o => !["delivered", "returned", "cancelled"].includes(o.status));
  const moving = current.filter(o => movingStatuses.includes(o.status));
  // Exclude already posted entries during a mismatched orders / statement refresh.
  const eligible = current.filter(o => !posted.has(o.order_no)).map(order => ({ order, amount: orderProfit(order).profit }));
  const expected = cents(eligible.reduce((total, line) => total + line.amount, 0));
  return { day, moving, delivered, recorded, partial, credits, eligible, expected, pace: goal ? goalPace(orders, goal, now) : null };
}

export type DaySummary = ReturnType<typeof daySummary>;
export function projected(day: DaySummary, selection: ReadonlySet<string>) {
  if (day.recorded == null) return null;
  return cents(day.recorded + day.eligible.reduce((sum, { order, amount }) => sum + (selection.has(order.id) ? amount : 0), 0));
}

export function goalPlan(remaining: number, daysLeft: number, estimate: number, eligible: number) {
  const count = Math.max(1, daysLeft);
  const predicted = Math.max(0, Math.min(remaining, eligible, estimate));
  const rest = remaining - predicted;
  const each = Math.floor(rest / count);
  const days = Array.from({ length: count }, (_, i) => each + Number(i < rest % count));
  return { predicted, rest, days };
}

/** Where her pace leads, in one sentence. Before the month's first delivery there is no pace to speak of. */
export function paceLine(pace: { delivered: number; forecast: number; reached: boolean }) {
  if (pace.reached) return "حقّقتِ هدفك لهذا الشهر.";
  if (pace.delivered <= 0 || pace.forecast <= 0) return "لم يُسجّل لكِ تسليم هذا الشهر بعد.";
  return "على وتيرتكِ الحالية، نحو " + deliveriesCount(pace.forecast) + " بنهاية الشهر.";
}
