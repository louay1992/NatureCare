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
 * NC355-54: whether «فريقي» reads the team-wide totals again (her session: active members against the capacity, and the
 * pending badge). They are read each time the tab comes into view, and on her explicit refresh, so members who joined or
 * asked to join after she signed in show in the bar and the badge. The member list's counts follow its filter and search
 * and never stand in for them.
 */
export function totalsOnView(was: boolean | undefined, now: boolean): boolean {
  return now && was !== true;
}
