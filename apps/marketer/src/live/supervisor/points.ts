// «نقاطي ومستواي»: her level and the lines of her points, in her words. Pure, no React.
//
// Her level is the club tier her points of the last `level_days` reach, by the rule a marketer's rank follows
// (rank/rank.ts). The server sends the tiers without the benefits written for marketers, so none is promised to her.
import { formatDay, pointsCount } from "../../design/format.ts";
import { rankOf, type Rank } from "../rank/rank.ts";
import type { PointRow, SupervisorPoints } from "./data";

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

/** One sale's points, as the line under its number. */
export function pointRowLine(r: PointRow): string {
  const n = (x: unknown) => Math.max(0, Math.round(Number(x) || 0));
  switch (r.state) {
    case "waiting": return `${pointsCount(n(r.points))} بعد التسليم`;
    case "partly_returned": return `${pointsCount(n(r.points))}، ورُدّ منها ${pointsCount(n(r.returned))} مع المرتجع`;
    case "returned": return `رُدّت ${pointsCount(n(r.earned))} مع المرتجع`;
    case "expired": return `انتهت صلاحية ${pointsCount(n(r.points))}`;
    default: return pointsCount(n(r.points));
  }
}

/** When her points end: only when the club sets a validity, and the nearest end within 30 days when there is one. */
export function pointsExpiry(p: SupervisorPoints): string {
  if (p.validity_days == null) return "نقاطكِ لا تنتهي صلاحيتها حالياً.";
  if (Number(p.expiring) > 0 && p.next_expiry) return `تنتهي ${pointsCount(Number(p.expiring))} خلال 30 يوماً، أقربها في ${formatDay(p.next_expiry)}.`;
  return `تبقى كل نقطة ${p.validity_days} يوماً بعد تسليم طلبها.`;
}
