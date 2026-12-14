import type { InboxItem } from "./data.ts";
import { followUpsToday } from "./reminders.ts";

export type Focus = "all" | "today" | "decision";

type DueItem = Extract<InboxItem, { kind: "pricing" | "late_order" }> & { follow_up: { id: string } };
function dueNow(item: InboxItem, now: number): item is DueItem {
  return "follow_up" in item && !!item.follow_up &&
    (item.follow_up.state === "due" || Date.parse(item.follow_up.due_at) <= now);
}

function rank(item: InboxItem, now: number) {
  const follow = "follow_up" in item && item.follow_up;
  if (dueNow(item, now)) return 0;
  if (item.kind === "join_request") return 1;
  if (followUpsToday([item], now)) return 2;
  if (item.kind === "late_order" || item.kind === "pricing") return follow ? 4 : 3;
  return 5;
}

/** Never promote an admin decision or a scheduled deputy term to an approval action. */
export function tasks(items: InboxItem[], now: number, focus: Focus, selected?: string) {
  const decisions = items.filter((x) => x.kind === "join_request").length;
  const today = followUpsToday(items, now);
  const current = focus === "today" && !today || focus === "decision" && !decisions ? "all" : focus;
  const rows = items.filter((item) => current === "all" || (current === "decision" ? item.kind === "join_request" : followUpsToday([item], now) > 0));
  rows.sort((a, b) => rank(a, now) - rank(b, now) || b.age_hours - a.age_hours);
  // Let her move directly between all due follow-ups, keeping the rail in place.
  const due = rows.filter((item): item is DueItem => dueNow(item, now));
  const index = selected ? due.findIndex(item => item.follow_up.id === selected) : -1;
  if (index > 0) rows.unshift(...rows.splice(index, 1));
  return { rows, decisions, today, current, due };
}

export function growthLabel(value: number, previous: number) {
  if (!previous) return value ? "أول مبيعات مقارنة بالفترة السابقة" : "لا مبيعات في الفترتين";
  if (value === previous) return "دون تغيير";
  const delta = Math.abs((value - previous) / previous * 100);
  return (value > previous ? "ارتفاع " : "انخفاض ") + (delta < 0.1 ? "أقل من 0.1" : Number(delta.toFixed(1))) + "%";
}
