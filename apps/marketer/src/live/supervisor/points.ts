// «نقاطي ومستواي»: her level, the lines of her points, what each reward asks of her, and the list of her sales page after
// page. Pure, no React.
//
// Her level is the club tier her points of the last `level_days` reach, by the rule a marketer's rank follows
// (rank/rank.ts). The server sends the tiers without the benefits written for marketers, so none is promised to her.
import { formatDay, pointsCount } from "../../design/format.ts";
import { rankOf, type Rank } from "../rank/rank.ts";
import type { PointRow, PointsReward, SupervisorPoints } from "./data";

export const POINT_STATES: Record<PointRow["state"], { word: string; tone: "brand" | "soft" | "warning" | "danger" }> = {
  waiting: { word: "في الطريق", tone: "soft" },
  active: { word: "أُضيفت", tone: "brand" },
  partly_returned: { word: "رُدّ جزء منها", tone: "warning" },
  returned: { word: "رُدّت", tone: "danger" },
  expired: { word: "انتهت صلاحيتها", tone: "soft" },
};

/** Her tier, the next one and the way to it; null when the club has no tiers. */
export function pointsLevel(p: Pick<SupervisorPoints, "tiers" | "level_points" | "level_days">): Rank | null {
  return rankOf({ tiers: (p.tiers ?? []).map((t) => ({ ...t, benefits: "" })), level_points: p.level_points, level_days: p.level_days });
}

const n = (x: unknown) => Math.max(0, Math.round(Number(x) || 0));

/** One sale's points, as the line under its number, with what she redeemed from it. */
export function pointRowLine(r: PointRow): string {
  const used = n(r.used);
  switch (r.state) {
    case "waiting": return `${pointsCount(n(r.points))} بعد التسليم`;
    case "partly_returned": return `${pointsCount(n(r.points))}، ورُدّ منها ${pointsCount(n(r.returned))} مع المرتجع${used ? `، واستبدلتِ منها ${pointsCount(used)}` : ""}`;
    case "returned": return `رُدّت ${pointsCount(n(r.earned))} مع المرتجع`;
    case "expired": return `انتهت صلاحية ${pointsCount(n(r.points))}`;
    default: return `${pointsCount(n(r.points))}${used ? `، استبدلتِ منها ${pointsCount(used)}` : ""}`;
  }
}

/** Points redeemed from sales that came back since: paid first by her next points (the club rule for marketers). */
export function pointsDebt(p: Pick<SupervisorPoints, "debt">): string {
  const debt = n(p.debt);
  return debt ? `رُدّت قطع من مبيعات استبدلتِ نقاطها، فبقي عليكِ ${pointsCount(debt)} تُخصم من نقاطكِ القادمة أولاً.` : "";
}

export type RewardState = { k: "ready" } | { k: "short"; missing: number } | { k: "sold_out" } | { k: "closed" };
/** What a reward asks of her now: a store voucher is not for her account; then stock; then her available points. */
export function rewardState(p: Pick<SupervisorPoints, "available">, r: Pick<PointsReward, "eligible" | "quantity" | "points"> & Partial<PointsReward>): RewardState {
  if (!r.eligible) return { k: "closed" };
  if (Number(r.quantity) <= 0) return { k: "sold_out" };
  const missing = n(r.points) - n(p.available);
  return missing > 0 ? { k: "short", missing } : { k: "ready" };
}

/** Her sales on screen: the first page with its totals, and the later pages that joined it (review NC355-118). */
export type PointsList = { head: SupervisorPoints; rows: PointRow[]; done: boolean };
const totals = (p: SupervisorPoints) => [p.count, p.available, p.expected, p.used, p.debt, p.level_points].map((x) => Number(x ?? 0)).join("|");
const merge = (rows: readonly PointRow[], page: readonly PointRow[]) => {
  const seen = new Set(rows.map((r) => r.order_id));
  return [...rows, ...page.filter((r) => !seen.has(r.order_id) && seen.add(r.order_id))];
};
export function startPoints(head: SupervisorPoints): PointsList {
  const rows = merge([], head.rows);
  return { head, rows, done: rows.length === 0 || rows.length >= Number(head.count) };
}
/** A later page joins only while her totals are the same; otherwise her points changed between pages (a sale cancelled,
 * delivered or returned) and the list is read again from the top, rows and totals together: "drift". A page that adds
 * no row ends the list, so an exhausted cursor never offers more. */
export function nextPoints(list: PointsList, page: SupervisorPoints): PointsList | "drift" {
  if (totals(page) !== totals(list.head)) return "drift";
  const rows = merge(list.rows, page.rows);
  return { head: list.head, rows, done: rows.length === list.rows.length || rows.length >= Number(list.head.count) };
}
export const pointsLeft = (list: PointsList) => (list.done ? 0 : Math.max(0, Number(list.head.count) - list.rows.length));

/** When her points end. Each credit keeps the end fixed when it was earned (NC355-117), so the rule for new points and
 * the ends of earlier ones are said apart: switching the validity off never hides an end already on her points. */
export function pointsExpiry(p: SupervisorPoints): string {
  const rule = p.validity_days == null ? "النقاط التي تكسبينها الآن لا تنتهي صلاحيتها"
    : `تبقى كل نقطة تكسبينها الآن ${p.validity_days} يوماً بعد تسليم طلبها`;
  if (Number(p.expiring) > 0 && p.next_expiry) return `تنتهي ${pointsCount(Number(p.expiring))} خلال 30 يوماً، أقربها في ${formatDay(p.next_expiry)}. ${rule}.`;
  if (p.next_expiry) return `${rule}، ولنقاطكِ السابقة تواريخها، أقربها في ${formatDay(p.next_expiry)}.`;
  return p.validity_days == null ? "نقاطكِ لا تنتهي صلاحيتها حالياً." : `${rule}.`;
}
