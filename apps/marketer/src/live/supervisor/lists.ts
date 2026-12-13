// The supervisor's lists as pure rules (findings NC355-05 and 06): paging to the end and the team's capacity bar.
import { PAGE } from "./client.ts";

/** The offset of the next page, or null once the last page came back shorter than a page. */
export function nextOffset(rows: readonly unknown[], lastPageSize: number, size = PAGE): number | null {
  return lastPageSize < size ? null : rows.length;
}

/** The list with a further page, each row once (a row that moved between pages is not shown twice). */
export function mergeRows<T extends { id: string }>(rows: readonly T[], page: readonly T[]): T[] {
  const seen = new Set(rows.map((r) => r.id));
  return [...rows, ...page.filter((r) => !seen.has(r.id))];
}

const arabicDigits = (n: number) => String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);

/**
 * The cap counts active (approved) members only, as the server does (team_capacity_guard); pending requests show apart.
 * The warning is the server's threshold (`capacity_warn`, a number of active members), not a flag.
 */
export function capacityView(team: { active_members: number; pending_members: number; capacity: number; capacity_warn: number }) {
  const active = Number(team.active_members) || 0;
  const capacity = Math.max(Number(team.capacity) || 0, 1);
  const pending = Number(team.pending_members) || 0;
  return {
    label: `${active} / ${capacity}`,
    ratio: Math.min(1, active / capacity),
    warn: active >= (Number(team.capacity_warn) || capacity),
    full: active >= capacity,
    pending: pending > 0 ? `${arabicDigits(pending)} بانتظار قراركِ` : "",
  };
}

/**
 * NC355-54: when «فريقي» reads the team-wide totals again (her session: active members against the capacity, and the
 * pending badge). "first" on the first visit and when she switches team while on it; "return" each time she comes back
 * to it; "none" while she stays or while it is hidden. Her explicit refresh reads them too. The member list's counts
 * follow its filter and search and never stand in for them.
 */
export function totalsRead(was: { active: boolean; team: string } | undefined, now: { active: boolean; team: string }): "first" | "return" | "none" {
  if (!now.active) return "none";
  if (!was || was.team !== now.team) return "first";
  return was.active ? "none" : "return";
}

/** The team-wide totals the list is compared with (NC355-55). */
export function totalsSig(team: { id: string; active_members: number; pending_members: number }): string {
  return `${team.id}:${Number(team.active_members) || 0}:${Number(team.pending_members) || 0}`;
}

/**
 * NC355-55: whether the member list (with the pages she loaded) is read again after the totals read on her return. It is
 * when they changed since she came back (a member moved to another team, joined or asked to join), keeping her filter
 * and search; an unchanged return keeps the list as it was.
 */
export function listAfterTotals(before: string | undefined, after: string): boolean {
  return before !== undefined && before !== after;
}
