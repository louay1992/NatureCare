import type { InboxItem } from "./data.ts";
import { followUpsToday } from "./reminders.ts";

export type Focus = "all" | "today" | "decision";

function rank(item: InboxItem, now: number) {
  const follow = "follow_up" in item && item.follow_up;
  if (follow && (follow.state === "due" || Date.parse(follow.due_at) <= now)) return 0;
  if (item.kind === "join_request") return 1;
  if (followUpsToday([item], now)) return 2;
  if (item.kind === "late_order" || item.kind === "pricing") return follow ? 4 : 3;
  return 5;
}

/** Never promote an admin decision or a scheduled deputy term to an approval action. */
export function tasks(items: InboxItem[], now: number, focus: Focus) {
  const decisions = items.filter((x) => x.kind === "join_request").length;
  const today = followUpsToday(items, now);
  const current = focus === "today" && !today || focus === "decision" && !decisions ? "all" : focus;
  const rows = items.filter((item) => current === "all" || (current === "decision" ? item.kind === "join_request" : followUpsToday([item], now) > 0));
  rows.sort((a, b) => rank(a, now) - rank(b, now) || b.age_hours - a.age_hours);
  return { rows, decisions, today, current };
}

export function growthLabel(value: number, previous: number) {
  if (!previous) return value ? "أول مبيعات مقارنة بالفترة السابقة" : "لا مبيعات في الفترتين";
  if (value === previous) return "دون تغيير";
  const delta = Math.abs((value - previous) / previous * 100);
  return (value > previous ? "ارتفاع " : "انخفاض ") + (delta < 0.1 ? "أقل من 0.1" : Number(delta.toFixed(1))) + "%";
}
