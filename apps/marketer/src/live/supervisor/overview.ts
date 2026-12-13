import { formatMoney } from "../../design/format.ts";
import type { HomeFigures, MemberFilter, MembersPage, SupervisorTeam } from "./data.ts";

export const shownMoney = (value: number, hidden: boolean) => hidden ? "••••" : formatMoney(value);

/** These are independent server counts. An older order delivered this week can make delivered > created.
 * The current estimate can include a delivery awaiting payment, so it is shown with earnings, not the open count. */
export function orderFigures(f: HomeFigures, hidden: boolean) {
  return [
    { key: "created", label: "طلبات الفريق", count: f.created_count, note: shownMoney(f.created_value, hidden) },
    { key: "delivered", label: "المسلّمة", count: f.delivered_count, note: shownMoney(f.delivered_value, hidden) },
    { key: "open", label: "مفتوحة الآن", count: f.open_count, note: "كل الفترات" },
  ] as const;
}

/** All visible and spoken amounts share the same mask. A drum cannot draw a minus sign, and long figures and
 * enlarged type need the fitting text treatment. These use the exact same amount as the spoken description. */
export function heroAmount(value: number, hidden: boolean, available: number, scale: number) {
  const text = shownMoney(value, hidden);
  const roll = !hidden && value >= 0 && scale <= 1.3 && text.length * 22 * scale <= available;
  return { text, roll };
}

/** A search result only describes its search. Invite from a confirmed empty team; otherwise lead straight
 * to the pending requests, suspended members, the original list or a refresh if counts disagree. */
export function emptyMembers(filter: MemberFilter, search: string, counts: MembersPage["counts"] | undefined,
  team: Pick<SupervisorTeam, "active_members" | "pending_members">, stale: boolean) {
  if (search.trim()) return "search";
  if (filter !== "all") return "filters";
  if (!counts || stale) return "refresh";
  if (counts.pending > 0) return "pending";
  if (counts.suspended > 0) return "suspended";
  if (counts.all === 0 && counts.pending === 0 && counts.suspended === 0 &&
    Number(team.active_members) === 0 && Number(team.pending_members) === 0) return "invite";
  return "refresh";
}
